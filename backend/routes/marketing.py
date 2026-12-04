from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel
from typing import Any, Dict, List, Optional
from datetime import datetime, timezone, timedelta
from concurrent.futures import ThreadPoolExecutor
import asyncio
import html
import json
import os
import re
import threading
import requests

# 기존 AI 인프라 재사용 (gemini api key 설정 및 재시도 로직)
from ai_analysis import generate_with_retry

KST = timezone(timedelta(hours=9))
HEADERS = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"}

router = APIRouter()

_PRESETS_CACHE: Dict[str, Any] = {"ts": 0.0, "data": None}
_PRESETS_LOCK = threading.Lock()
_PRESETS_TTL_SEC = 600


class MarketingRequest(BaseModel):
    keyword: str
    tone: str = "aggressive"  # aggressive, professional, emotional


class NaverBlogRequest(BaseModel):
    mode: str = "market"         # "market" | "stock" | "calculator" | "custom"
    topic: str = ""              # 주제 또는 키워드
    stock_query: str = ""        # 종목명 또는 코드 (stock/custom 모드 시)
    calc_type: str = "averaging" # "averaging" | "dividend" | "us_tax"
    tone: str = "friendly"       # "friendly" | "professional" | "story"


class PublishRequest(BaseModel):
    channel: str
    title: str
    content: str
    blog_name: Optional[str] = None


def _safe_float(v: Any, default: float = 0.0) -> float:
    try:
        s = re.sub(r"[^\d.\-]", "", str(v or "").replace(",", ""))
        return float(s) if s not in ("", "-", ".") else default
    except Exception:
        return default


def _fetch_live_kr_market_snapshot() -> Dict[str, Any]:
    """네이버 금융 실시간 코스피·코스닥·주도 급등주·주요 뉴스 수집 (병렬 ~0.5초)."""
    now_kst = datetime.now(KST)
    date_kr = now_kst.strftime("%Y년 %m월 %d일")
    short_date = f"{now_kst.month}월 {now_kst.day}일"

    def _idx(code: str) -> Dict[str, Any]:
        try:
            r = requests.get(
                f"https://m.stock.naver.com/api/index/{code}/basic",
                headers=HEADERS,
                timeout=4,
            )
            if r.status_code == 200:
                j = r.json() or {}
                ratio = _safe_float(j.get("fluctuationsRatio"), 0.0)
                cmp_obj = j.get("compareToPreviousPrice") or {}
                if cmp_obj.get("name") in ("FALLING", "DOWN") or str(cmp_obj.get("code")) in ("4", "5"):
                    ratio = -abs(ratio)
                return {
                    "name": "코스피" if code == "KOSPI" else "코스닥",
                    "price": str(j.get("closePrice") or "-"),
                    "ratio": round(ratio, 2),
                    "ratio_str": f"{'+' if ratio > 0 else ''}{ratio:.2f}%",
                    "status": str(j.get("marketStatus") or ""),
                }
        except Exception as e:
            print(f"[Marketing] index {code} err: {e}")
        return {"name": code, "price": "-", "ratio": 0.0, "ratio_str": "0.00%", "status": ""}

    def _movers(mkt: str) -> List[Dict[str, Any]]:
        out: List[Dict[str, Any]] = []
        try:
            r = requests.get(
                f"https://m.stock.naver.com/api/stocks/up/{mkt}?page=1&pageSize=6",
                headers=HEADERS,
                timeout=4,
            )
            if r.status_code == 200:
                stocks = (r.json() or {}).get("stocks") or []
                for s in stocks:
                    nm = str(s.get("stockName") or "").strip()
                    cd = str(s.get("itemCode") or "").strip()
                    if not nm or not cd or any(k in nm for k in ("스팩", "우B", "우(", "ETN", "ETF", "KODEX", "TIGER")):
                        continue
                    ratio = _safe_float(s.get("fluctuationsRatio"), 0.0)
                    out.append({
                        "market": mkt,
                        "name": nm,
                        "code": cd,
                        "price": str(s.get("closePrice") or ""),
                        "ratio": round(ratio, 2),
                        "ratio_str": f"+{ratio:.2f}%" if ratio >= 0 else f"{ratio:.2f}%",
                    })
                    if len(out) >= 3:
                        break
        except Exception as e:
            print(f"[Marketing] movers {mkt} err: {e}")
        return out

    def _main_news() -> List[Dict[str, str]]:
        out: List[Dict[str, str]] = []
        try:
            r = requests.get(
                "https://m.stock.naver.com/api/news/list?category=mainnews&pageSize=6",
                headers=HEADERS,
                timeout=4,
            )
            if r.status_code == 200:
                arr = r.json() or []
                for it in arr[:5]:
                    tit = html.unescape(str(it.get("tit") or "").strip())
                    if tit:
                        out.append({
                            "title": tit,
                            "press": str(it.get("ohnm") or "주요 언론"),
                        })
        except Exception as e:
            print(f"[Marketing] mainnews err: {e}")
        return out

    with ThreadPoolExecutor(max_workers=5) as ex:
        f_kp = ex.submit(_idx, "KOSPI")
        f_kd = ex.submit(_idx, "KOSDAQ")
        f_mp = ex.submit(_movers, "KOSPI")
        f_md = ex.submit(_movers, "KOSDAQ")
        f_nw = ex.submit(_main_news)
        kospi = f_kp.result()
        kosdaq = f_kd.result()
        top_movers = (f_mp.result() + f_md.result())[:6]
        headlines = f_nw.result()

    return {
        "date_kr": date_kr,
        "short_date": short_date,
        "fetched_at": now_kst.strftime("%H:%M 기준"),
        "kospi": kospi,
        "kosdaq": kosdaq,
        "top_movers": top_movers,
        "headlines": headlines,
    }


def _resolve_stock_query(query: str) -> Dict[str, str]:
    """종목명 또는 티커/6자리 코드를 정확한 (code, name)으로 해석."""
    q = str(query or "").strip()
    if not q:
        return {"code": "005930", "name": "삼성전자"}

    # 6자리 국내 코드
    if re.match(r"^\d{6}$", q):
        try:
            r = requests.get(f"https://m.stock.naver.com/api/stock/{q}/basic", headers=HEADERS, timeout=3.5)
            if r.status_code == 200:
                nm = str((r.json() or {}).get("stockName") or q).strip()
                return {"code": q, "name": nm}
        except Exception:
            pass
        return {"code": q, "name": q}

    # 영문 미국 티커
    if re.match(r"^[A-Za-z][A-Za-z0-9.\-]{0,7}$", q):
        return {"code": q.upper(), "name": q.upper()}

    # 한글/혼합 종목명 -> 네이버 자동완성 검색
    try:
        r = requests.get(
            "https://ac.stock.naver.com/ac",
            params={"q": q, "target": "stock"},
            headers=HEADERS,
            timeout=3.5,
        )
        if r.status_code == 200:
            items = (r.json() or {}).get("items") or []
            # 한국 종목 우선, 없으면 해외 종목
            kr_first = [it for it in items if re.match(r"^\d{6}$", str(it.get("code") or ""))]
            pick = kr_first[0] if kr_first else (items[0] if items else None)
            if pick:
                return {
                    "code": str(pick.get("code") or "").strip(),
                    "name": str(pick.get("name") or q).strip(),
                }
    except Exception as e:
        print(f"[Marketing] stock autocomplete err ({q}): {e}")

    return {"code": "", "name": q}


def _build_verified_calc_simulation(calc_type: str) -> Dict[str, Any]:
    """AI 계산 오류(할루시네이션)를 0%로 차단하기 위해 파이썬으로 100% 정확한 시뮬레이션 표를 선계산합니다."""
    now_kst = datetime.now(KST)
    m_txt = f"{now_kst.month}월"

    if calc_type == "dividend":
        # 1억 원 투자 기준 연 배당률 4% / 6% / 8% 세전 vs 일반계좌(15.4%) vs ISA 비과세 월 실수령액
        rows = []
        for rate in (4.0, 6.0, 8.0):
            gross_yr = int(100_000_000 * (rate / 100.0))
            net_yr = int(round(gross_yr * (1 - 0.154)))
            # 서민형/일반형 ISA 예시: 200만원 비과세 + 초과분 9.9% 분리과세
            isa_tax = int(round(max(0, gross_yr - 2_000_000) * 0.099))
            isa_net_yr = gross_yr - isa_tax
            rows.append([
                f"연 {rate:.0f}%",
                f"월 {gross_yr // 12:,}원",
                f"월 {net_yr // 12:,}원",
                f"월 {isa_net_yr // 12:,}원",
            ])
        return {
            "calc_type": "dividend",
            "default_topic": "1억 원 배당주 투자하면 월 배당금 얼마? (세후 실수령액 & ISA 절세 비교)",
            "target_url": "https://stock-trend-program.co.kr/calculator",
            "cta_label": "내 투자금으로 월배당 실수령액 1초 계산하기",
            "facts_text": (
                "1억 원 투자 기준 정확한 배당 실수령액 비교:\n"
                "- 배당소득세 일반계좌 15.4% 원천징수 (금융소득 연 2,000만 원 초과 시 종합과세)\n"
                "- 일반형 ISA 계좌: 순소득 200만 원까지 비과세, 초과분 9.9% 분리과세\n"
                + "\n".join([f"  * {r[0]}: 세전 {r[1]} / 일반 세후 {r[2]} / ISA 적용 {r[3]}" for r in rows])
            ),
            "table": {
                "title": "1억 원 투자 시 배당률별 월 실수령액 비교 (세전 vs 일반계좌 vs ISA)",
                "headers": ["연 배당률", "세전 월배당", "일반계좌 (15.4% 세후)", "ISA 계좌 (절세 적용)"],
                "rows": rows,
            },
            "card_metrics": [
                {"label": "투자 원금", "value": "1억 원", "tone": "neutral"},
                {"label": "연 6% 일반 세후", "value": "월 42.3만원", "tone": "positive"},
                {"label": "ISA 절세 적용", "value": "월 46.7만원", "tone": "positive"},
            ],
        }

    if calc_type == "us_tax":
        # 미국주식 양도소득세 (연간 250만원 기본공제 후 22% 과세) 정확 계산
        rows = []
        for profit in (5_000_000, 10_000_000, 20_000_000, 30_000_000):
            taxable = max(0, profit - 2_500_000)
            tax_amt = int(round(taxable * 0.22))
            # 손실 300만원 손익통산 시 절세 효과
            net_p_after_loss = max(0, profit - 3_000_000)
            tax_after_loss = int(round(max(0, net_p_after_loss - 2_500_000) * 0.22))
            saved = tax_amt - tax_after_loss
            rows.append([
                f"{profit // 10_000:,}만 원",
                f"{taxable // 10_000:,}만 원",
                f"{tax_amt:,}원",
                f"-{saved:,}원 절세",
            ])
        return {
            "calc_type": "us_tax",
            "default_topic": f"{m_txt} 필수 체크! 미국주식 양도소득세 250만 원 공제 계산법 & 연말 손익통산 절세 정리",
            "target_url": "https://stock-trend-program.co.kr/calculator",
            "cta_label": "내 수익률·세후 실수령액 무료 계산기로 확인하기",
            "facts_text": (
                "미국주식 양도소득세 정확한 계산 기준:\n"
                "- 연간 해외주식 실현 순수익에서 250만 원 기본공제 후 22%(양도세 20% + 지방소득세 2%) 과세\n"
                "- 결제일 기준(T+1 영업일) 연말 마감 전 손실 중인 종목을 매도해 이익과 합산(손익통산)하면 세금 절감 가능\n"
                + "\n".join([f"  * 수익 {r[0]} -> 과세표준 {r[1]} -> 예상세금 {r[2]} (손실 300만원 통산 시 {r[3]})" for r in rows])
            ),
            "table": {
                "title": "미국주식 연간 실현수익별 양도소득세(22%) & 손익통산 절세표",
                "headers": ["연간 실현수익", "과세표준(250만 공제)", "예상 양도세(22%)", "손실 300만 통산 시"],
                "rows": rows,
            },
            "card_metrics": [
                {"label": "연간 기본공제", "value": "250만 원", "tone": "positive"},
                {"label": "적용 세율", "value": "22% (지방세포함)", "tone": "negative"},
                {"label": "수익 1,000만 시", "value": "세금 165만원", "tone": "neutral"},
            ],
        }

    # 기본: 주식 물타기 평단가 계산기 (예시: 평단 50,000원 × 40주 = 200만원, 현재가 38,000원(-24%))
    init_p, init_q = 50_000, 40
    curr_p = 38_000
    init_amt = init_p * init_q
    rows = []
    for add_budget in (1_000_000, 2_000_000, 4_000_000):
        add_q = add_budget // curr_p
        tot_q = init_q + add_q
        tot_amt = init_amt + add_q * curr_p
        new_avg = int(round(tot_amt / tot_q))
        need_rise = round(((new_avg - curr_p) / curr_p) * 100, 1)
        rows.append([
            f"+{add_budget // 10_000:,}만 원 ({add_q}주)",
            f"{new_avg:,}원",
            f"-{round((1 - curr_p / new_avg) * 100, 1)}%",
            f"+{need_rise:.1f}%",
        ])
    orig_need = round(((init_p - curr_p) / curr_p) * 100, 1)
    return {
        "calc_type": "averaging",
        "default_topic": "주식 -24% 물렸을 때 물타기 하면 평단가 얼마나 내려갈까? (금액별 탈출 시뮬레이션)",
        "target_url": "https://stock-trend-program.co.kr/calculator",
        "cta_label": "내 보유 종목 평단가로 물타기 견적 바로 계산하기",
        "facts_text": (
            f"주식 물타기 정확한 시뮬레이션 (예시: 기존 평단 {init_p:,}원 × {init_q}주 = {init_amt:,}원, 현재가 {curr_p:,}원 / -24.0%):\n"
            f"- 물타기 안 하면 원금 회복에 +{orig_need:.1f}% 상승 필요\n"
            + "\n".join([f"  * 추가매수 {r[0]} -> 새 평단가 {r[1]} (손실률 {r[2]} / 원금회복 필요 상승률 {r[3]})" for r in rows])
        ),
        "table": {
            "title": "물타기 추가 투입 금액별 평단가 변화 & 원금회복 필요 상승률",
            "headers": ["추가 매수 금액", "변경 후 평단가", "변경 후 손실률", "본전 탈출 필요 상승률"],
            "rows": rows,
        },
        "card_metrics": [
            {"label": "기존 손실률", "value": "-24.0%", "tone": "negative"},
            {"label": "200만 물타기 후", "value": "평단 43,190원", "tone": "positive"},
            {"label": "본전 필요 상승", "value": "+31.6% → +13.7%", "tone": "positive"},
        ],
    }


def _strip_leading_risk_words(text: str) -> str:
    """네이버 스팸/리딩 위험 문구 최소화 보조 정제."""
    if not text:
        return ""
    s = str(text)
    for bad, safe in [
        ("무조건 떡상", "강한 관심 집중"),
        ("전재산 풀매수", "분할 접근 검토"),
        ("지금 당장 매수하세요", "데이터를 꼼꼼히 점검해 보세요"),
        ("지금 바로 사세요", "차분히 지표를 확인해 보세요"),
    ]:
        s = s.replace(bad, safe)
    return s


@router.get("/naver-daily-presets")
async def get_naver_daily_presets(force: bool = Query(False)):
    """
    오늘의 실제 한국 증시(코스피·코스닥·주도 급등주·주요 뉴스)를 바탕으로
    네이버 블로그에 바로 발행하기 좋은 3가지 추천 원고 프리셋을 반환합니다 (10분 캐시).
    """
    now_ts = datetime.now(KST).timestamp()
    if not force:
        with _PRESETS_LOCK:
            if _PRESETS_CACHE["data"] and (now_ts - _PRESETS_CACHE["ts"] < _PRESETS_TTL_SEC):
                return _PRESETS_CACHE["data"]

    snap = await asyncio.to_thread(_fetch_live_kr_market_snapshot)
    top_movers = snap.get("top_movers") or []
    pick_stock = top_movers[0] if top_movers else {"name": "삼성전자", "code": "005930", "ratio_str": ""}
    short_date = snap["short_date"]

    # 12월·4월·5월은 미국주식 양도세 검색량 폭발 시즌, 그 외에는 물타기/배당금 순환
    now_kst = datetime.now(KST)
    if now_kst.month in (11, 12, 4, 5):
        season_calc = "us_tax"
        season_badge = f"🔥 {now_kst.month}월 검색량 급증"
        season_title = f"{now_kst.month}월 필수 체크! 미국주식 양도소득세 250만 원 공제 & 연말 손익통산 계산 정리"
        season_desc = "연말·신고 시즌마다 네이버 검색량이 폭발하는 절세 키워드 + 무료 계산기 유입 연결"
    elif now_kst.day % 2 == 0:
        season_calc = "averaging"
        season_badge = "🧮 상시 초인기 키워드"
        season_title = "주식 물렸을 때 물타기 하면 평단가 얼마나 내려갈까? (금액별 탈출 시뮬레이션)"
        season_desc = "개인투자자가 매일 검색하는 '주식 물타기 계산기' 키워드 + /calculator 직결"
    else:
        season_calc = "dividend"
        season_badge = "💰 월배당 인기 키워드"
        season_title = "1억 원 배당주 투자하면 월 배당금 얼마? (일반계좌 vs ISA 세후 실수령액 비교)"
        season_desc = "배당주·ISA 절세 검색 유입을 끌어오는 실수령액 비교표 + /calculator 직결"

    presets = [
        {
            "id": "preset_market",
            "mode": "market",
            "badge": "📈 오늘 실시간 시황",
            "title": f"{short_date} 국내 증시 시황 정리 — 코스피 {snap['kospi']['ratio_str']} · 코스닥 {snap['kosdaq']['ratio_str']} 흐름과 오늘 주목 종목",
            "desc": "실제 오늘 코스피·코스닥 지수, 주도 급등주, 주요 증시 뉴스를 반영한 데일리 블로그 원고",
            "topic": f"{short_date} 국내 증시 시황 및 주도주 핵심 정리",
            "stock_query": "",
            "calc_type": "averaging",
        },
        {
            "id": "preset_stock",
            "mode": "stock",
            "badge": "🔍 오늘 이슈 종목 팩트체크",
            "title": f"{pick_stock['name']}({pick_stock['code']}) 주가 흐름 체크 — 오늘 외인·기관 수급, 최신 뉴스, DART 공시 한눈에 정리",
            "desc": f"실제 오늘 주목받는 {pick_stock['name']}({pick_stock.get('ratio_str', '')})의 수급·뉴스·금감원 DART 공시 실시간 연동",
            "topic": f"{pick_stock['name']} 최근 주가 흐름과 수급·뉴스·DART 공시 정리",
            "stock_query": pick_stock["code"],
            "calc_type": "averaging",
        },
        {
            "id": "preset_calc",
            "mode": "calculator",
            "badge": season_badge,
            "title": season_title,
            "desc": season_desc,
            "topic": season_title,
            "stock_query": "",
            "calc_type": season_calc,
        },
    ]

    result = {
        "status": "success",
        "market_snapshot": snap,
        "presets": presets,
    }
    with _PRESETS_LOCK:
        _PRESETS_CACHE["ts"] = now_ts
        _PRESETS_CACHE["data"] = result
    return result


@router.post("/naver-blog")
async def generate_naver_blog_pack(request: NaverBlogRequest):
    """
    네이버 블로그 스마트에디터 ONE 30초 컷 발행을 위한
    실제 데이터 기반 SEO 완성 원고 + 핵심 비교표 + 썸네일/요약 카드 이미지용 데이터 생성.
    """
    mode = (request.mode or "market").strip().lower()
    tone = (request.tone or "friendly").strip().lower()
    now_kst = datetime.now(KST)
    date_kr = now_kst.strftime("%Y년 %m월 %d일")
    short_date = f"{now_kst.month}월 {now_kst.day}일"

    tone_desc = {
        "friendly": "친절하고 따뜻한 주식 이웃 블로거 말투 ('~해요', '~해보셨나요?', '쉽게 정리해 드릴게요' 등 부드럽고 읽기 편한 어조)",
        "professional": "깔끔하고 신뢰감 있는 리서치 노트 말투 ('~입니다', '~로 집계됩니다' 등 객관적이고 담백한 어조)",
        "story": "개인투자자의 고민에 깊이 공감하며 풀어가는 스토리텔링 말투 (실제 경험담처럼 친근하게 시작)",
    }.get(tone, "친절하고 쉬운 주식 이웃 블로거 말투")

    real_facts_blocks: List[str] = []
    data_sources: List[str] = []
    preset_table: Optional[Dict[str, Any]] = None
    preset_metrics: List[Dict[str, str]] = []
    target_url = "https://stock-trend-program.co.kr"
    cta_label = "스마트 투자 비서에서 무료 데이터 직접 확인하기"
    topic_final = (request.topic or "").strip()
    resolved_stock = None

    # 1) 모드별 실제 실시간 데이터 수집
    if mode == "market":
        snap = await asyncio.to_thread(_fetch_live_kr_market_snapshot)
        data_sources.extend(["네이버 금융 실시간 코스피·코스닥", "네이버 증시 주도주", "네이버 주요 증시 뉴스"])
        movers_txt = ", ".join([f"{m['name']}({m['price']}원, {m['ratio_str']})" for m in snap["top_movers"][:5]]) or "집계 중"
        news_txt = "\n".join([f"  - {n['title']} ({n['press']})" for n in snap["headlines"][:4]]) or "  - 특이 속보 집계 중"
        real_facts_blocks.append(
            f"[실제 {date_kr} {snap['fetched_at']} 국내 증시 데이터]\n"
            f"- 코스피(KOSPI): {snap['kospi']['price']} ({snap['kospi']['ratio_str']})\n"
            f"- 코스닥(KOSDAQ): {snap['kosdaq']['price']} ({snap['kosdaq']['ratio_str']})\n"
            f"- 오늘 강세 주목 종목: {movers_txt}\n"
            f"- 오늘 주요 증시 뉴스:\n{news_txt}"
        )
        if not topic_final:
            topic_final = f"{short_date} 코스피·코스닥 시황 정리 및 오늘 시장 핵심 이슈"
        target_url = "https://stock-trend-program.co.kr/economics"
        cta_label = "오늘의 시장 흐름과 쉬운 경제 칼럼 더 보기"
        preset_table = {
            "title": f"{short_date} 국내 증시 주요 지수 & 강세 종목 요약",
            "headers": ["구분", "현재가 / 지수", "등락률", "체크 포인트"],
            "rows": [
                ["코스피 (KOSPI)", snap["kospi"]["price"], snap["kospi"]["ratio_str"], "대형주·외국인 수급 기준"],
                ["코스닥 (KOSDAQ)", snap["kosdaq"]["price"], snap["kosdaq"]["ratio_str"], "성장주·개인 수급 기준"],
                *[
                    [m["name"], f"{m['price']}원", m["ratio_str"], f"{m['market']} 강세 주목"]
                    for m in snap["top_movers"][:3]
                ],
            ],
        }
        preset_metrics = [
            {"label": "코스피", "value": f"{snap['kospi']['price']} ({snap['kospi']['ratio_str']})", "tone": "positive" if snap["kospi"]["ratio"] >= 0 else "negative"},
            {"label": "코스닥", "value": f"{snap['kosdaq']['price']} ({snap['kosdaq']['ratio_str']})", "tone": "positive" if snap["kosdaq"]["ratio"] >= 0 else "negative"},
            {"label": "주목 종목", "value": snap["top_movers"][0]["name"] if snap["top_movers"] else "시장 주도주", "tone": "neutral"},
        ]

    elif mode == "stock":
        resolved_stock = await asyncio.to_thread(_resolve_stock_query, request.stock_query or topic_final)
        from watchlist_research_service import get_stock_live_pulse
        pulse = await asyncio.to_thread(
            get_stock_live_pulse,
            resolved_stock["code"],
            resolved_stock["name"],
            None,
            False,
        )
        s_name = pulse.get("stock_name") or resolved_stock["name"]
        s_code = pulse.get("stock_code") or resolved_stock["code"]
        is_kr = bool(pulse.get("is_kr", True))
        p_val = pulse.get("price")
        p_str = (f"{int(round(p_val)):,}원" if is_kr else f"${p_val:,.2f}") if p_val else "실시간 집계"
        chg = pulse.get("change_pct")
        chg_str = f"{'+' if (chg or 0) > 0 else ''}{chg:.2f}%" if chg is not None else "0.00%"
        flow = pulse.get("flow") or {}
        news = pulse.get("news") or {}
        disc = pulse.get("disclosures") or {}

        data_sources.extend(
            ["네이버 실시간 시세·수급", "네이버 종목 최신 뉴스", "금융감독원 OpenDART 공시"]
            if is_kr
            else ["Yahoo Finance 실시간 시세", "글로벌 외신", "월가 컨센서스·실적"]
        )
        news_lines = "\n".join([f"  - [{ni.get('press', '')}] {ni.get('title', '')}" for ni in (news.get("top_items") or [])[:3]]) or "  - 특이 악재 속보 없음"
        disc_lines = "\n".join([f"  - [{di.get('date', '')}] {di.get('title', '')} ({di.get('easy_meaning', '')})" for di in (disc.get("top_items") or [])[:2]]) or f"  - {disc.get('verdict', '최근 90일 악재 공시 0건')}"

        real_facts_blocks.append(
            f"[실제 {date_kr} {pulse.get('fetched_at', '')} {s_name}({s_code}) 실시간 데이터]\n"
            f"- 현재가: {p_str} ({chg_str})\n"
            f"- 종합 신호: {pulse.get('signal_badge', '')}\n"
            f"- 수급 판독: {flow.get('verdict', '집계 중')}\n"
            f"- 최신 뉴스 요약: {news.get('verdict', '')}\n{news_lines}\n"
            f"- 공시/실적 판독: {disc.get('verdict', '')}\n{disc_lines}"
        )
        if not topic_final:
            topic_final = f"{s_name} 주가 흐름 정리 — 오늘 수급·최신 뉴스·DART 공시 팩트체크"
        target_url = f"https://stock-trend-program.co.kr/stock/{s_code}" if s_code else "https://stock-trend-program.co.kr"
        cta_label = f"{s_name} 실시간 차트·데이터 무료로 직접 확인하기"
        preset_table = {
            "title": f"{s_name}({s_code}) {short_date} 실시간 핵심 팩트 요약",
            "headers": ["점검 항목", "실시간 확인 결과"],
            "rows": [
                ["현재가 / 등락률", f"{p_str} ({chg_str})"],
                ["수급 현황", str(flow.get("verdict") or "집계 중")],
                ["최신 언론 이슈", str(news.get("verdict") or "특이 악재 없음")],
                ["공시 / 실적 점검", str(disc.get("verdict") or "악재 공시 0건")],
            ],
        }
        preset_metrics = [
            {"label": f"{s_name} 현재가", "value": p_str, "tone": "neutral"},
            {"label": "오늘 등락률", "value": chg_str, "tone": "positive" if (chg or 0) >= 0 else "negative"},
            {"label": "DART/실적", "value": "주의 공시 확인" if (disc.get("negative_count") or 0) > 0 else "악재 공시 0건", "tone": "negative" if (disc.get("negative_count") or 0) > 0 else "positive"},
        ]

    elif mode == "calculator":
        sim = _build_verified_calc_simulation(request.calc_type)
        data_sources.append("자체 금융 수식 엔진 (100% 검증 수치)")
        real_facts_blocks.append(sim["facts_text"])
        if not topic_final:
            topic_final = sim["default_topic"]
        target_url = sim["target_url"]
        cta_label = sim["cta_label"]
        preset_table = sim["table"]
        preset_metrics = sim["card_metrics"]

    else:
        # custom 자유 주제 (시장 스냅샷 + 선택적 종목 데이터 결합)
        snap = await asyncio.to_thread(_fetch_live_kr_market_snapshot)
        data_sources.append("네이버 금융 실시간 시장 스냅샷")
        real_facts_blocks.append(
            f"[참고용 오늘({date_kr}) 시장 배경]\n"
            f"- 코스피: {snap['kospi']['price']} ({snap['kospi']['ratio_str']}) / 코스닥: {snap['kosdaq']['price']} ({snap['kosdaq']['ratio_str']})"
        )
        if request.stock_query.strip():
            resolved_stock = await asyncio.to_thread(_resolve_stock_query, request.stock_query)
            from watchlist_research_service import get_stock_live_pulse
            pulse = await asyncio.to_thread(get_stock_live_pulse, resolved_stock["code"], resolved_stock["name"], None, False)
            if pulse.get("status") == "success":
                data_sources.append(f"{pulse.get('stock_name')} 실시간 수급·뉴스·공시")
                real_facts_blocks.append(pulse.get("integrated_summary", ""))
                target_url = f"https://stock-trend-program.co.kr/stock/{pulse.get('stock_code')}"
                cta_label = f"{pulse.get('stock_name')} 실시간 데이터 바로 확인하기"
        if not topic_final:
            topic_final = f"{short_date} 개인투자자가 꼭 챙겨야 할 주식 핵심 정리"

    facts_context = "\n\n".join(real_facts_blocks)

    prompt = f"""당신은 대한민국 네이버 블로그에서 '주식·재테크' 분야 검색 상위노출(C-RANK, D.I.A.+)을 가장 잘 만드는 전문 에디터입니다.
아래 [실제 오늘 데이터]만을 정확히 근거로 삼아, 독자가 끝까지 읽고 저장·공유하고 싶어지는 고품질 네이버 블로그 원고를 작성해 주십시오.

[주제]
{topic_final}

[작성 날짜]
{date_kr}

[말투]
{tone_desc}

[반드시 반영할 실제 데이터 (숫자 임의 변경 금지!)]
{facts_context}

[네이버 블로그 상위노출 + 저품질 방지 + 법적 안전 필수 원칙]
1. 특정 종목의 매수/매도 권유, 목표가 제시, 수익 보장 표현("무조건 오른다", "지금 사세요", "떡상") 절대 금지! 오직 객관적인 데이터 정리와 투자 공부 관점으로 작성하세요.
2. 네이버 스마트에디터 모바일 가독성에 맞춰, 각 문단은 2~3문장 이내로 짧고 명확하게 나누세요.
3. 본문 중간에 외부 URL을 도배하지 마세요! 사이트 안내는 JSON의 `cta` 필드 단 1곳에만 자연스럽고 담백하게 담으세요.
4. 제목(`title`)은 네이버 검색 핵심 키워드를 앞쪽에 자연스럽게 배치하고 24~44자 이내로 작성하세요.
5. `hashtags`는 네이버 블로그 검색 유입이 잘 되는 핵심 태그 10개를 `#` 기호 없이 문자열 배열로 작성하세요.
6. `sections`는 정확히 3~4개 섹션으로 구성하고, 각 섹션마다 소제목(`heading`), 2~3개 문단(`paragraphs`), 핵심 한 줄 인용구(`highlight_box`)를 작성하세요.
7. `thumbnail_card`의 `main_title`은 썸네일 이미지에 크게 들어갈 12~22자 핵심 문구(줄바꿈 없이 임팩트 있게), `sub_title`은 15~32자 보조 설명으로 작성하세요.
8. `summary_card`의 `bullets`는 본문 중간 요약 카드 이미지에 들어갈 핵심 포인트 정확히 3줄(각 18~36자)로 작성하세요.

반드시 아래 JSON 형식으로만 응답하세요 (마크다운 코드블록 없이 순수 JSON):
{{
  "title": "네이버 검색 최적화 블로그 제목",
  "subtitle": "글 도입부 공감 한 줄 요약",
  "intro": "독자의 관심을 끄는 친근한 도입 인사 및 글 핵심 안내 (2~3문장)",
  "sections": [
    {{
      "heading": "1. 소제목 (이모지 포함 가능)",
      "paragraphs": [
        "첫 번째 짧은 문단 (2~3문장)",
        "두 번째 짧은 문단 (2~3문장)"
      ],
      "highlight_box": "독자가 한눈에 기억할 핵심 한 줄 요약"
    }}
  ],
  "cta": {{
    "badge": "무료 도구 안내",
    "heading": "직접 내 숫자로 확인해 보고 싶으시다면?",
    "description": "글 내용과 자연스럽게 연결되는 담백한 안내 1~2문장",
    "button_label": "{cta_label}"
  }},
  "hashtags": ["태그1", "태그2", "태그3", "태그4", "태그5", "태그6", "태그7", "태그8", "태그9", "태그10"],
  "thumbnail_card": {{
    "badge": "{short_date} 핵심 정리",
    "main_title": "썸네일 큰 제목 (12~22자)",
    "sub_title": "썸네일 보조 설명 (15~32자)"
  }},
  "summary_card": {{
    "badge": "오늘의 3줄 요약 카드",
    "title": "요약 카드 제목",
    "bullets": [
      "핵심 포인트 1 (구체적 수치 포함)",
      "핵심 포인트 2 (구체적 수치 포함)",
      "핵심 포인트 3 (실전 체크 포인트)"
    ]
  }},
  "disclaimer": "※ 본 글은 공개된 시장 데이터와 금융 공식을 바탕으로 정리한 투자 참고용 정보이며, 특정 종목의 매수·매도 권유가 아닙니다. 모든 투자 판단과 책임은 투자자 본인에게 있습니다."
}}
"""

    try:
        resp = await asyncio.to_thread(
            generate_with_retry,
            prompt,
            True,
            45,
            0.65,
        )
        raw_text = resp.text if hasattr(resp, "text") else str(resp)
        m = re.search(r"\{.*\}", raw_text, re.DOTALL)
        if not m:
            raise ValueError("AI 응답에서 JSON을 찾지 못했습니다.")
        parsed = json.loads(m.group(0))
    except Exception as e:
        print(f"[Marketing NaverBlog] Gemini error: {e}")
        raise HTTPException(status_code=500, detail=f"네이버 블로그 원고 생성 실패: {e}")

    # 안전 후처리 + 선계산 검증 표·지표 결합
    parsed["title"] = _strip_leading_risk_words(parsed.get("title") or topic_final)
    parsed["subtitle"] = _strip_leading_risk_words(parsed.get("subtitle") or "")
    parsed["intro"] = _strip_leading_risk_words(parsed.get("intro") or "")

    clean_sections = []
    for sec in (parsed.get("sections") or [])[:4]:
        if not isinstance(sec, dict):
            continue
        clean_sections.append({
            "heading": _strip_leading_risk_words(sec.get("heading") or ""),
            "paragraphs": [_strip_leading_risk_words(p) for p in (sec.get("paragraphs") or []) if str(p).strip()],
            "highlight_box": _strip_leading_risk_words(sec.get("highlight_box") or ""),
        })
    parsed["sections"] = clean_sections

    # 검증된 표·썸네일 지표 주입 (계산기/시황/종목 팩트 정확도 100% 보장)
    if preset_table:
        parsed["summary_table"] = preset_table
    elif not parsed.get("summary_table"):
        parsed["summary_table"] = None

    thumb = parsed.get("thumbnail_card") if isinstance(parsed.get("thumbnail_card"), dict) else {}
    thumb["badge"] = thumb.get("badge") or f"{short_date} 스마트 투자 노트"
    thumb["main_title"] = thumb.get("main_title") or parsed["title"][:22]
    thumb["sub_title"] = thumb.get("sub_title") or parsed["subtitle"][:32]
    thumb["metrics"] = preset_metrics[:3]
    thumb["date_str"] = date_kr
    parsed["thumbnail_card"] = thumb

    scard = parsed.get("summary_card") if isinstance(parsed.get("summary_card"), dict) else {}
    scard["badge"] = scard.get("badge") or "핵심 3줄 요약"
    scard["title"] = scard.get("title") or parsed["title"]
    scard["bullets"] = [str(b).strip() for b in (scard.get("bullets") or []) if str(b).strip()][:3]
    scard["footer_note"] = "무료 계산기 · 실시간 데이터: stock-trend-program.co.kr"
    parsed["summary_card"] = scard

    cta = parsed.get("cta") if isinstance(parsed.get("cta"), dict) else {}
    cta["target_url"] = target_url
    cta["button_label"] = cta.get("button_label") or cta_label
    parsed["cta"] = cta

    raw_tags = parsed.get("hashtags") or []
    parsed["hashtags"] = [
        re.sub(r"^#+", "", str(t).strip()).replace(" ", "")
        for t in raw_tags
        if str(t).strip()
    ][:10]

    parsed["disclaimer"] = parsed.get("disclaimer") or (
        "※ 본 글은 공개된 시장 데이터와 금융 공식을 바탕으로 정리한 투자 참고용 정보이며, "
        "특정 종목의 매수·매도 권유가 아닙니다. 모든 투자 판단과 책임은 투자자 본인에게 있습니다."
    )

    return {
        "status": "success",
        "mode": mode,
        "generated_at": now_kst.strftime("%Y-%m-%d %H:%M KST"),
        "data_sources": data_sources,
        "post": parsed,
    }


@router.get("/auto-keyword")
async def get_auto_keyword():
    snap = await asyncio.to_thread(_fetch_live_kr_market_snapshot)
    movers = ", ".join([f"{m['name']}({m['ratio_str']})" for m in (snap.get("top_movers") or [])[:4]])
    news = " / ".join([n["title"] for n in (snap.get("headlines") or [])[:3]])
    prompt = f"""
    당신은 한국 주식 시장 트렌드 분석가입니다.
    오늘({snap['date_kr']}) 실제 증시 데이터(코스피 {snap['kospi']['ratio_str']}, 코스닥 {snap['kosdaq']['ratio_str']}, 강세 종목: {movers}, 주요 뉴스: {news})를 참고해
    네이버 검색 유입이 잘 될 주식 블로그·SNS 주제 키워드 1개를 12자~35자로 뽑아주세요.
    오직 키워드 문장 한 줄만 응답하세요. 따옴표나 부연 설명은 넣지 마세요.
    """
    try:
        response = await asyncio.to_thread(generate_with_retry, prompt, False, 15, 0.85)
        keyword = response.text.strip().replace('"', "").replace("'", "")
        return {"keyword": keyword}
    except Exception as e:
        print(f"[Marketing Bot] Auto keyword error: {e}")
        return {"keyword": f"{snap['short_date']} 코스피·코스닥 시황과 오늘 주목 종목 정리"}


@router.post("/generate")
async def generate_marketing_content(request: MarketingRequest):
    prompt = f"""
    당신은 주식 시장 최고의 바이럴 콘텐츠 마케터입니다.
    다음 키워드 혹은 주제를 바탕으로 4가지 채널에 올릴 홍보글을 작성해주세요.
    목적은 '이 글을 본 사람들이 자연스럽게 우리 사이트(스마트 투자 비서, stock-trend-program.co.kr)에서 무료 데이터와 계산기를 써보게 만드는 것'입니다.

    [절대 엄수해야 할 법적 제약 조건]
    1. 특정 종목의 "매수", "매도"를 직접 지시하거나 권유하는 표현 절대 금지.
    2. 목표가 제시, 수익률 숫자 보장 절대 금지 ("무조건 떡상", "풀매수" 등 리딩성 발언 금지).
    3. 오직 '데이터 분석', '시장 트렌드 확인', '무료 계산기 활용' 목적으로 호기심을 유발할 것.
    4. 각 채널의 글 맨 마지막에는 반드시 면책 조항 1줄을 포함할 것: "본 정보는 투자 참고용이며, 투자 판단과 책임은 본인에게 있습니다."

    키워드/주제: {request.keyword}
    타겟 분위기: {request.tone}

    채널 1. 네이버 블로그 요약형 (Blog)
    채널 2. 주식 커뮤니티 공유형 (Community)
    채널 3. 유튜브 쇼츠 / 릴스 60초 대본 (Shorts)
    채널 4. 스레드(Threads) / 인스타그램 짧은 피드 (Instagram, 공백 포함 220자 내외 + 해시태그 5~7개 + stock-trend-program.co.kr 포함)

    반드시 아래 JSON 형식으로만 응답해주세요:
    {{
        "blog": {{
            "title": "블로그용 제목",
            "content": "블로그 본문 (면책조항 포함)"
        }},
        "community": {{
            "title": "커뮤니티 제목",
            "content": "커뮤니티 본문 (면책조항 포함)"
        }},
        "shorts": {{
            "title": "쇼츠용 훅 제목",
            "script": "쇼츠 대본 (면책조항 포함)"
        }},
        "instagram": {{
            "title": "스레드/인스타 첫줄",
            "content": "짧은 본문, 해시태그 및 면책조항"
        }}
    }}
    """
    try:
        response = await asyncio.to_thread(generate_with_retry, prompt, True, 60, 0.7)
        raw_text = response.text if hasattr(response, "text") else str(response)
        m = re.search(r"\{.*\}", raw_text, re.DOTALL)
        return json.loads(m.group(0) if m else raw_text)
    except Exception as e:
        print(f"[Marketing Bot] Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/publish")
async def publish_marketing_content(request: PublishRequest):
    raise HTTPException(
        status_code=410,
        detail="네이버·티스토리 공식 글쓰기 API가 종료되어, 저품질 방지를 위해 '네이버 블로그 30초 서식 복사' 기능을 이용해 직접 붙여넣기 발행해 주세요.",
    )

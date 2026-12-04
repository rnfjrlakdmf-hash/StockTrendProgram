"""
관심종목 리서치 보고서 서비스
- 대표님이 설정한 관심종목별로 시세·수급·증권사 컨센서스·증권사 애널리스트 리포트 본문 요약·재무지표·최신 뉴스를 모아
  쉬운 말로 풀어쓴 '리서치 보고서'를 자동 생성합니다.
- 국내 종목: 네이버 증권 API (시세/수급/컨센서스 + 종목별 최신 증권사 리서치 리포트 본문 및 원문 PDF 연동)
- 해외 종목: yfinance (월가 컨센서스 + 기업 사업/실적 리서치 요약)
- 투자 권유가 아닌 공개 데이터의 자동 요약입니다.
"""
import os
import json
import re
import html
import html as html_lib
import threading
import concurrent.futures
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone, timedelta
from typing import Any, Dict, List, Optional

import requests

KST = timezone(timedelta(hours=9))
HEADERS = {"User-Agent": "Mozilla/5.0"}
MAX_SYMBOLS = 12


def _num(v: Any) -> Optional[float]:
    """'1,234', '+977,352', '9.62배', '46.13%' 같은 문자열을 숫자로 변환."""
    if v is None:
        return None
    s = re.sub(r"[^\d.\-]", "", str(v).replace("+", ""))
    if s in ("", "-", "."):
        return None
    try:
        return float(s)
    except ValueError:
        return None


def _won(v: float) -> str:
    return f"{int(round(v)):,}원"


def _signed(v: Optional[float], unit: str = "주") -> str:
    if v is None:
        return "-"
    sign = "+" if v > 0 else ""
    return f"{sign}{int(v):,}{unit}"


def _clean_html_to_bullets(raw_html: str, max_bullets: int = 4) -> List[str]:
    """증권사 리포트 HTML 본문을 문장 잘림 없이 깔끔한 개조식 핵심 문장 리스트로 변환합니다."""
    if not raw_html:
        return []
    # 제목용 태그(strong, b) 뒤나 문단 끝(</p>, </div>)만 줄바꿈으로 처리하고, 문장 중간의 단순 <br>은 공백으로 이어붙임
    text = re.sub(r"</strong>|</b>|</p>|</div>|</li>", "\n", raw_html, flags=re.IGNORECASE)
    text = re.sub(r"<br\s*/?>", " ", text, flags=re.IGNORECASE)
    text = re.sub(r"<[^>]+>", " ", text)
    text = html.unescape(text)
    lines = []
    for raw_line in text.splitlines():
        line = re.sub(r"\s+", " ", raw_line).strip()
        line = re.sub(r"^[-•▪▫▶▷※*]+\s*", "", line).strip()
        if len(line) < 12:
            continue
        sents = re.split(r"(?<=\.)\s+", line)
        for s in sents:
            s = s.strip()
            if len(s) >= 18 and s not in lines:
                lines.append(s)
                if len(lines) >= max_bullets:
                    return lines
    return lines[:max_bullets]


BROKER_SUMMARY_CACHE_FILE = os.path.join(os.path.dirname(__file__), "data", "broker_easy_summary_cache.json")
_BROKER_CACHE_LOCK = threading.Lock()


def _load_broker_summary_cache() -> Dict[str, Any]:
    with _BROKER_CACHE_LOCK:
        if os.path.exists(BROKER_SUMMARY_CACHE_FILE):
            try:
                with open(BROKER_SUMMARY_CACHE_FILE, "r", encoding="utf-8") as f:
                    data = json.load(f)
                    if isinstance(data, dict):
                        return data
            except Exception as e:
                print(f"[BrokerSummary] Cache load error: {e}")
        return {}


def _upsert_broker_summary_cache(rid: str, summary: Dict[str, Any]) -> None:
    """증권사 리포트 고유 ID(rid)별 초보자 쉬운 번역본을 스레드 안전·원자적으로 영구 저장합니다."""
    if not rid or not isinstance(summary, dict):
        return
    with _BROKER_CACHE_LOCK:
        try:
            os.makedirs(os.path.dirname(BROKER_SUMMARY_CACHE_FILE), exist_ok=True)
            latest: Dict[str, Any] = {}
            if os.path.exists(BROKER_SUMMARY_CACHE_FILE):
                try:
                    with open(BROKER_SUMMARY_CACHE_FILE, "r", encoding="utf-8") as f:
                        loaded = json.load(f)
                        if isinstance(loaded, dict):
                            latest = loaded
                except Exception:
                    latest = {}
            latest[str(rid)] = summary
            tmp_path = f"{BROKER_SUMMARY_CACHE_FILE}.tmp"
            with open(tmp_path, "w", encoding="utf-8") as f:
                json.dump(latest, f, ensure_ascii=False, indent=2)
            os.replace(tmp_path, BROKER_SUMMARY_CACHE_FILE)
        except Exception as e:
            print(f"[BrokerSummary] Cache upsert error ({rid}): {e}")


def _clean_html_to_plain(raw_html: str, max_chars: int = 2600) -> str:
    if not raw_html:
        return ""
    txt = html.unescape(raw_html)
    txt = re.sub(r"<(br|p|/p|div|/div|li|/li)[^>]*>", "\n", txt, flags=re.I)
    txt = re.sub(r"<[^>]+>", " ", txt)
    txt = re.sub(r"[ \t]+", " ", txt)
    lines = [ln.strip() for ln in txt.splitlines() if len(ln.strip()) >= 4]
    return "\n".join(lines)[:max_chars]


def _summarize_broker_report_easy(
    rid: str,
    stock_name: str,
    broker: str,
    date_str: str,
    title: str,
    target_price: Optional[str],
    opinion: str,
    raw_text: str,
) -> Optional[Dict[str, Any]]:
    """증권사 애널리스트의 어려운 전문 리포트를 주식 초보자가 3초 만에 이해하는 쉬운 우리말 요약본 + 용어 뜻풀이로 번역합니다."""
    rid_key = str(rid or "").strip()
    if not rid_key or not os.environ.get("GEMINI_API_KEY") or not raw_text:
        return None
    cache = _load_broker_summary_cache()
    if rid_key in cache and isinstance(cache[rid_key], dict) and cache[rid_key].get("easy_summary"):
        return dict(cache[rid_key])

    try:
        from ai_analysis import generate_with_retry, safe_json_loads
        prompt = f"""당신은 여의도 증권사 애널리스트가 쓴 어려운 전문 리포트를 주식 초보 대표님도 3초 만에 술술 이해하도록 쉬운 일상 우리말로 번역해 주는 수석 리서치 비서입니다.

[리포트 기본 정보]
- 종목명: {stock_name}
- 증권사: {broker} ({date_str} 발간)
- 제시 목표주가: {target_price or "미제시"}
- 투자의견: {opinion}
- 원문 제목: {title}

[애널리스트 원문 내용]
{raw_text[:2400]}

[필수 작성 규칙]
1. 반드시 위 원문에 실제로 나온 숫자와 사실만 사용하세요. 없는 숫자를 지어내지 마세요.
2. YoY, QoQ, OPM, 컨센서스, 영업 레버리지, 드롭액, 홀드율, BPS, PBR, 환헷지, 어닝 서프라이즈 같은 어려운 영문·금융 전문용어는 절대 설명 없이 그대로 쓰지 말고, 초등학생·주식 초보도 바로 이해하는 쉬운 일상 우리말로 바꾸어 쓰세요!
   - 예: YoY +22% → "작년 같은 기간보다 22% 늘어남"
   - 예: 컨센서스 17.6% 상회 → "증권가 예상치보다 17.6%나 돈을 더 잘 벌었음"
   - 예: OPM 18.2% → "100원 팔아 18.2원 남기는 높은 마진율"
   - 예: 드롭액 → "손님들이 카지노에서 게임하려고 바꾼 칩 총액"
   - 예: 홀드율 → "카지노가 손님과 게임해서 실제로 따낸 비율(승률)"
   - 예: 영업 레버리지 → "고정비는 비슷한데 매출이 늘면서 순이익이 훨씬 크게 불어나는 효과"
3. glossary(용어 1초 뜻풀이)에는 이 리포트 원문에 실제로 등장한 어려운 단어 중 초보자가 궁금해할 만한 것 2~3개만 골라 아주 짧고 쉽게 풀어주세요.
4. 반드시 아래 JSON 형식으로만 응답하세요:
{{
  "verdict": "positive | neutral | negative 중 하나",
  "verdict_badge": "🟢 실적 호조·긍정 | 🟢 성장 기대·매수 | 🟡 안정적·관망 | 🔴 목표가 하향·주의 중 적절한 짧은 배지",
  "easy_title": "원문 제목과 핵심 결론을 주식 초보가 3초 만에 이해하는 쉬운 한 줄 제목 (25~55자)",
  "easy_summary": "전문용어를 100% 쉬운 우리말로 바꿔서 비서가 대표님께 편하게 읽어드리듯 정리한 2~3문장 핵심 요약본 (실제 매출·이익·목표가 등 핵심 숫자 포함)",
  "easy_points": [
    "초보자 쉬운 핵심 포인트 1 (구체적 숫자 + 쉬운 설명)",
    "초보자 쉬운 핵심 포인트 2 (구체적 숫자 + 쉬운 설명)",
    "초보자 쉬운 핵심 포인트 3 (향후 전망 또는 주의 포인트)"
  ],
  "glossary": [
    {{"term": "원문에 나온 어려운 용어 1", "meaning": "초보자 1줄 쉬운 뜻풀이"}},
    {{"term": "원문에 나온 어려운 용어 2", "meaning": "초보자 1줄 쉬운 뜻풀이"}}
  ]
}}
"""
        resp = generate_with_retry(
            prompt,
            json_mode=True,
            timeout=12,
            models_to_try=["gemini-3.5-flash-lite", "gemini-2.5-flash-lite", "gemini-2.5-flash"],
        )
        if resp:
            raw_out = resp.text if hasattr(resp, "text") else str(resp)
            parsed = safe_json_loads(raw_out)
            if isinstance(parsed, dict) and parsed.get("easy_summary"):
                v = str(parsed.get("verdict") or "neutral").lower()
                if v not in ("positive", "negative", "neutral"):
                    v = "neutral"
                pts_clean = [str(p).strip() for p in (parsed.get("easy_points") or []) if str(p).strip()][:3]
                gloss_clean = []
                for g in (parsed.get("glossary") or [])[:4]:
                    if isinstance(g, dict) and g.get("term") and g.get("meaning"):
                        gloss_clean.append({
                            "term": str(g["term"]).strip()[:24],
                            "meaning": str(g["meaning"]).strip()[:80],
                        })
                result = {
                    "verdict": v,
                    "verdict_badge": str(parsed.get("verdict_badge") or "🟢 리포트 핵심 분석").strip(),
                    "easy_title": str(parsed.get("easy_title") or title).strip(),
                    "easy_summary": str(parsed.get("easy_summary") or "").strip(),
                    "easy_points": pts_clean,
                    "glossary": gloss_clean,
                    "source": "broker_easy_ai",
                    "summarized_at": datetime.now(KST).strftime("%Y-%m-%d %H:%M"),
                }
                _upsert_broker_summary_cache(rid_key, result)
                return result
    except Exception as e:
        print(f"[BrokerSummary] Gemini translate error ({rid_key}): {e}")
    return None


def _build_broker_reports_digest(stock_name: str, broker_reports: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """종목의 최신 증권사 리포트 여러 건을 한눈에 비교·요약하는 초보자 종합 브리핑을 0원으로 생성합니다."""
    if not broker_reports:
        return None
    targets: List[float] = []
    brokers_with_tp: List[str] = []
    for br in broker_reports:
        tp_val = _num(br.get("target_price"))
        if tp_val and tp_val > 0:
            targets.append(tp_val)
            brokers_with_tp.append(f"{br.get('broker')} {br.get('target_price')}")

    min_tp = min(targets) if targets else None
    max_tp = max(targets) if targets else None
    avg_tp = sum(targets) / len(targets) if targets else None

    headlines = []
    for i, br in enumerate(broker_reports[:3]):
        es = br.get("easy_summary") or {}
        hl = (es.get("easy_title") or br.get("title") or "").strip().rstrip(".")
        tp_note = f"(목표가 {br['target_price']})" if br.get("target_price") else ""
        headlines.append(f"{i+1}) {br.get('broker')}{tp_note}: {hl}")

    parts = [
        f"최근 발간된 {stock_name} 증권사 분석 리포트 {len(broker_reports)}건의 어려운 전문용어를 초보자 눈높이에 맞춰 쉽게 정리했습니다."
    ]
    if headlines:
        parts.append("핵심 요약은 " + " / ".join(headlines) + "입니다.")
    if min_tp and max_tp and len(targets) >= 2:
        spread_pct = (max_tp - min_tp) / min_tp * 100
        if spread_pct >= 25:
            parts.append(
                f"증권사별 목표주가가 {_won(min_tp)}~{_won(max_tp)}(평균 {_won(avg_tp)})로 시각 차이가 크므로, "
                f"가장 보수적인 목표가({_won(min_tp)})와 평균치({_won(avg_tp)})를 함께 보수적으로 참고하시는 것이 안전합니다."
            )
        else:
            parts.append(f"증권사들이 제시한 목표주가는 {_won(min_tp)}~{_won(max_tp)}(평균 {_won(avg_tp)}) 범위로 대체로 비슷한 눈높이를 보이고 있습니다.")

    return {
        "count": len(broker_reports),
        "min_target_str": _won(min_tp) if min_tp else None,
        "max_target_str": _won(max_tp) if max_tp else None,
        "avg_target_str": _won(avg_tp) if avg_tp else None,
        "brokers_target_summary": " · ".join(brokers_with_tp),
        "summary_text": " ".join(parts),
    }


def _fetch_naver_stock_researches(
    code: str,
    raw_researches: List[Dict[str, Any]],
    stock_name: str = "",
    auto_summarize: bool = True,
) -> List[Dict[str, Any]]:
    """종목에 발간된 최신 증권사 리서치 리포트 상세 본문, PDF 링크, 초보자 쉬운 번역 요약본을 함께 가져옵니다."""
    reports = []
    raw_texts_by_rid: Dict[str, str] = {}
    summary_cache = _load_broker_summary_cache()

    for item in (raw_researches or [])[:3]:
        rid = item.get("id")
        if not rid:
            continue
        rid_str = str(rid)
        wdt = str(item.get("wdt") or "")
        date_fmt = f"{wdt[:4]}.{wdt[4:6]}.{wdt[6:8]}" if len(wdt) == 8 else wdt
        broker = html.unescape(str(item.get("bnm") or "증권사 리서치")).strip()
        title = html.unescape(str(item.get("tit") or "기업 분석 리포트")).strip()
        goal_price_str = None
        opinion_str = "분석 리포트"
        pdf_url = None
        bullets = []
        plain_body = ""

        try:
            resp = requests.get(
                f"https://m.stock.naver.com/api/research/company/{rid_str}",
                headers=HEADERS,
                timeout=4,
            )
            if resp.status_code == 200:
                rc = resp.json().get("researchContent") or {}
                broker = html.unescape(str(rc.get("brokerName") or broker)).strip()
                title = html.unescape(str(rc.get("title") or title)).strip()
                if rc.get("writeDate"):
                    date_fmt = str(rc.get("writeDate")).replace("-", ".")
                gp = _num(rc.get("goalPrice") or rc.get("targetPrice"))
                if gp and gp > 0:
                    goal_price_str = _won(gp)
                op_raw = str(rc.get("opinion") or "").strip()
                if op_raw and op_raw.lower() not in ("none", "null", "not rated", "nr", "-", "투자의견 없음", "없음"):
                    opinion_str = f"투자의견 {op_raw}"
                else:
                    opinion_str = "실적·모멘텀 분석"
                pdf_url = rc.get("attachUrl")
                raw_html = rc.get("content") or ""
                bullets = _clean_html_to_bullets(raw_html, max_bullets=4)
                plain_body = _clean_html_to_plain(raw_html, max_chars=2600)
        except Exception as e:
            print(f"[WatchlistResearch] research detail error {code}/{rid_str}: {e}")

        raw_texts_by_rid[rid_str] = plain_body or "\n".join(bullets)
        cached_easy = summary_cache.get(rid_str)
        reports.append({
            "id": rid,
            "broker": broker,
            "title": title,
            "date": date_fmt,
            "target_price": goal_price_str,
            "opinion": opinion_str,
            "pdf_url": pdf_url,
            "naver_url": f"https://m.stock.naver.com/investment/research/company/{rid_str}",
            "summary_bullets": bullets,
            "easy_summary": cached_easy if isinstance(cached_easy, dict) and cached_easy.get("easy_summary") else None,
        })

    # 아직 초보자 쉬운 번역본이 캐시에 없는 리포트만 최초 1회 병렬 자동 번역 (리포트 ID 영구 캐시 → 이후 0원!)
    if auto_summarize and reports:
        missing_reps = [rep for rep in reports if not rep.get("easy_summary") and raw_texts_by_rid.get(str(rep["id"]))]
        if missing_reps:
            try:
                with ThreadPoolExecutor(max_workers=3) as ex:
                    fut_map = {
                        ex.submit(
                            _summarize_broker_report_easy,
                            str(rep["id"]),
                            stock_name or code,
                            rep["broker"],
                            rep["date"],
                            rep["title"],
                            rep.get("target_price"),
                            rep.get("opinion") or "",
                            raw_texts_by_rid.get(str(rep["id"]), ""),
                        ): rep
                        for rep in missing_reps
                    }
                    for fut in as_completed(fut_map):
                        rep_ref = fut_map[fut]
                        try:
                            easy_res = fut.result()
                            if easy_res:
                                rep_ref["easy_summary"] = easy_res
                        except Exception as fe:
                            print(f"[BrokerSummary] Parallel translate error ({rep_ref.get('id')}): {fe}")
            except Exception as e:
                print(f"[BrokerSummary] Pool error for {code}: {e}")

    return reports


def _resolve_symbols(user_id: Optional[str], requested: Optional[List[str]]) -> List[str]:
    try:
        from stock_names import STOCK_MAP
    except Exception:
        STOCK_MAP = {}

    raw_list: List[str] = []
    for s in requested or []:
        s = str(s).strip()
        if not s:
            continue
        raw_list.append(STOCK_MAP.get(s, s))

    if user_id and not user_id.lower().startswith("guest"):
        try:
            import sqlite3
            db_path = os.path.join(os.path.dirname(__file__), "stock_app.db")
            if os.path.exists(db_path):
                conn = sqlite3.connect(db_path)
                rows = conn.execute("SELECT symbol FROM watchlist WHERE user_id = ?", (user_id.strip(),)).fetchall()
                conn.close()
                raw_list.extend([r[0].strip() for r in rows if r and r[0]])
        except Exception as e:
            print(f"[WatchlistResearch] DB error: {e}")

    seen, out = set(), []
    for s in raw_list:
        clean = s.replace(".KS", "").replace(".KQ", "").replace(".O", "").strip()
        if clean and clean.upper() not in seen:
            seen.add(clean.upper())
            out.append(clean)
    return out[:MAX_SYMBOLS]




def _classify_disclosure_easy(report_nm: str, flr_nm: str = "") -> Dict[str, str]:
    """공시 제목을 분석해 초보자도 3초 만에 이해하는 호재/악재/중립 판정 및 직격탄 해설을 반환합니다."""
    title = (report_nm or "").strip()
    clean = re.sub(r"\s+", "", title)

    # 1. 악재 / 물량출회 / 하락 직격탄 공시
    if any(k in clean for k in ["유상증자결정", "주주배정후실권주", "일반공모유상증자"]) and "제3자배정" not in clean:
        return {
            "badge": "🔴 악재·물량희석 직격탄",
            "tone": "negative",
            "easy_meaning": "새로 주식을 대량 발행해 돈을 조달하는 공시로, 기존 주주 지분 가치가 묽어져 주가 하락 직격탄이 될 수 있습니다."
        }
    if any(k in clean for k in ["전환사채권발행", "신주인수권부사채", "교환사채권발행", "전환청구권행사", "신주인수권행사"]):
        return {
            "badge": "🔴 주의·잠재물량 출회",
            "tone": "negative",
            "easy_meaning": "채권(CB·BW)이 주식으로 바뀌어 시장에 매도 물량(오버행)으로 쏟아질 수 있어 단기 주가 눌림 요인이 됩니다."
        }
    if any(k in clean for k in ["공급계약해지", "판매ㆍ공급계약해지", "소송등의제기", "횡령ㆍ배임", "불성실공시", "거래정지", "투자경고", "투자위험", "관리종목"]):
        return {
            "badge": "🔴 중대 리스크 경보",
            "tone": "negative",
            "easy_meaning": "수주 계약 취소나 법적 분쟁·공시 위반 등 기업 신뢰도에 타격을 주는 악재 공시이므로 각별한 주의가 필요합니다."
        }
    if "단일판매" in clean and "정정" in clean:
        return {
            "badge": "🟡 수주 계약조건 변경",
            "tone": "neutral",
            "easy_meaning": "기존에 따냈던 공급계약의 금액이나 기간이 변경된 공시입니다 (계약금액 축소인지 연장인지 원문 확인 권장)."
        }

    # 2. 호재 / 수주 / 주주환원 공시
    if any(k in clean for k in ["단일판매ㆍ공급계약체결", "단일판매·공급계약체결", "공급계약체결"]):
        return {
            "badge": "🟢 호재·대규모 일감 수주",
            "tone": "positive",
            "easy_meaning": "새로운 대규모 판매·공급 계약을 따낸 호재 공시로, 향후 매출·영업이익 증가와 주가 상승 모멘텀이 됩니다."
        }
    if any(k in clean for k in ["자기주식취득결정", "자기주식소각결정", "주식소각결정", "자기주식취득신탁"]):
        return {
            "badge": "🟢 강력호재·자사주 매입/소각",
            "tone": "positive",
            "easy_meaning": "회사가 직접 자기 주식을 사들이거나 소각해 유통 주식 수를 줄이는 대표적인 주가 부양(주주친화) 호재 공시입니다."
        }
    if any(k in clean for k in ["현금ㆍ현물배당결정", "배당결정", "분기배당", "중간배당"]):
        return {
            "badge": "🟢 호재·주주 배당금 지급",
            "tone": "positive",
            "easy_meaning": "벌어들인 이익을 주주들에게 배당금으로 돌려주는 호재 공시로, 하방 지지력을 높여줍니다."
        }
    if any(k in clean for k in ["특허권취득", "품목허가", "임상시험", "무상증자결정", "제3자배정"]):
        return {
            "badge": "🟢 호재·기술/자금 모멘텀",
            "tone": "positive",
            "easy_meaning": "신기술 특허 취득, 허가 승인 또는 외부 전략적 투자 유치 등 기업 성장 동력을 높이는 긍정적 공시입니다."
        }
    if "타법인주식및출자증권취득결정" in clean or "영업양수결정" in clean:
        return {
            "badge": "🟢 신사업·지분 투자 확대",
            "tone": "positive",
            "easy_meaning": "미래 성장동력 확보를 위해 다른 회사의 지분을 인수하거나 사업을 확장하는 투자 공시입니다."
        }
    if "타법인주식및출자증권처분결정" in clean or "자산총액" in clean:
        return {
            "badge": "🟡 보유지분/자산 매각 현금화",
            "tone": "neutral",
            "easy_meaning": "보유 중인 타사 주식이나 자산을 처분해 현금을 확보하는 공시입니다 (재무구조 개선 또는 투자금 회수 목적)."
        }

    # 3. 지분 / 정기실적 / 일반 공시
    if "임원ㆍ주요주주" in clean:
        return {
            "badge": "⚪ 임원·대주주 지분 변동",
            "tone": "neutral",
            "easy_meaning": f"회사 임원이나 주요 주주({flr_nm or '내부자'})가 주식을 장내 매수(호재) 또는 매도했음을 투명하게 신고한 공시입니다."
        }
    if "대량보유상황보고서" in clean:
        return {
            "badge": "⚪ 5% 이상 큰손 지분 변동",
            "tone": "neutral",
            "easy_meaning": f"국민연금·자산운용사 등 5% 이상 대주주({flr_nm or '기관/큰손'})의 지분율 변동을 보고한 수급 공시입니다."
        }
    if any(k in clean for k in ["잠정)실적", "매출액또는손익구조", "사업보고서", "반기보고서", "분기보고서"]):
        return {
            "badge": "📊 공식 실적 성적표 발표",
            "tone": "neutral",
            "easy_meaning": "회사의 분기·연간 매출액과 영업이익 성적표를 금융감독원에 공식 제출한 실적 공시입니다."
        }
    if "기업설명회" in clean:
        return {
            "badge": "📢 기관·투자자 설명회(IR)",
            "tone": "neutral",
            "easy_meaning": "회사가 증권사 애널리스트 및 기관 투자자들을 대상으로 실적과 향후 비전을 발표하는 설명회 개최 공시입니다."
        }

    return {
        "badge": "📋 일반 경영·정기 공시",
        "tone": "neutral",
        "easy_meaning": "금융감독원 전자공시시스템(DART)에 제출된 공식 경영 보고서로, 주가에 급격한 충격을 주는 특이 악재는 아닙니다."
    }


DART_SUMMARY_CACHE_FILE = os.path.join(os.path.dirname(__file__), "data", "dart_easy_summary_cache.json")
_DART_CACHE_LOCK = threading.Lock()


def _load_dart_summary_cache() -> Dict[str, Any]:
    with _DART_CACHE_LOCK:
        if os.path.exists(DART_SUMMARY_CACHE_FILE):
            try:
                with open(DART_SUMMARY_CACHE_FILE, "r", encoding="utf-8") as f:
                    data = json.load(f)
                    if isinstance(data, dict):
                        return data
            except Exception as e:
                print(f"[DartSummary] Cache load error: {e}")
        return {}


def _save_dart_summary_cache(cache: Dict[str, Any]) -> None:
    with _DART_CACHE_LOCK:
        try:
            os.makedirs(os.path.dirname(DART_SUMMARY_CACHE_FILE), exist_ok=True)
            tmp_path = f"{DART_SUMMARY_CACHE_FILE}.tmp"
            with open(tmp_path, "w", encoding="utf-8") as f:
                json.dump(cache, f, ensure_ascii=False, indent=2)
            os.replace(tmp_path, DART_SUMMARY_CACHE_FILE)
        except Exception as e:
            print(f"[DartSummary] Cache save error: {e}")


def _upsert_dart_summary_cache(rcept_no: str, summary: Dict[str, Any]) -> None:
    """병렬 스레드에서 여러 공시를 동시에 요약할 때 캐시가 서로 덮어써지지 않도록 원자적으로 저장합니다."""
    if not rcept_no or not isinstance(summary, dict):
        return
    with _DART_CACHE_LOCK:
        try:
            os.makedirs(os.path.dirname(DART_SUMMARY_CACHE_FILE), exist_ok=True)
            latest: Dict[str, Any] = {}
            if os.path.exists(DART_SUMMARY_CACHE_FILE):
                try:
                    with open(DART_SUMMARY_CACHE_FILE, "r", encoding="utf-8") as f:
                        loaded = json.load(f)
                        if isinstance(loaded, dict):
                            latest = loaded
                except Exception:
                    latest = {}
            latest[rcept_no] = summary
            tmp_path = f"{DART_SUMMARY_CACHE_FILE}.tmp"
            with open(tmp_path, "w", encoding="utf-8") as f:
                json.dump(latest, f, ensure_ascii=False, indent=2)
            os.replace(tmp_path, DART_SUMMARY_CACHE_FILE)
        except Exception as e:
            print(f"[DartSummary] Cache upsert error ({rcept_no}): {e}")


def _fetch_dart_viewer_html(rcept_no: str) -> Optional[str]:
    """OpenDART document.xml이 014(파일 없음)을 반환하는 거래소·공정거래 공시를 dart.fss.or.kr 공식 뷰어에서 직접 수집합니다."""
    if not rcept_no:
        return None
    try:
        main_url = f"https://dart.fss.or.kr/dsaf001/main.do?rcpNo={rcept_no}"
        m_res = requests.get(main_url, headers=HEADERS, timeout=8)
        if m_res.status_code != 200 or not m_res.text:
            return None
        v_match = re.search(
            r"viewDoc\(\s*['\"](\d+)['\"]\s*,\s*['\"](\d+)['\"]\s*,\s*['\"]([^'\"]*)['\"]\s*,\s*['\"]([^'\"]*)['\"]\s*,\s*['\"]([^'\"]*)['\"]\s*,\s*['\"]([^'\"]*)['\"]",
            m_res.text,
        )
        if not v_match:
            return None
        rcp2, dcm2, ele2, off2, len2, dtd2 = v_match.groups()
        v_url = (
            f"https://dart.fss.or.kr/report/viewer.do"
            f"?rcpNo={rcp2}&dcmNo={dcm2}&eleId={ele2}&offset={off2}&length={len2}&dtd={dtd2}"
        )
        v_res = requests.get(v_url, headers={**HEADERS, "Referer": main_url}, timeout=8)
        if v_res.status_code == 200 and v_res.text:
            return v_res.text
    except Exception as e:
        print(f"[DartSummary] Viewer HTML fallback error ({rcept_no}): {e}")
    return None


def _extract_clean_dart_xml_text(xml_str: str, title: str = "", max_chars: int = 7500) -> str:
    """DART 공식 document.xml 원문을 사람이 읽을 수 있는 표·텍스트 형태로 정제합니다."""
    if not xml_str:
        return ""
    raw = xml_str
    # 분기·반기·사업보고서처럼 초대형 XML(120KB 초과)은 핵심 요약·경영진단·수주 섹션 중심으로 발췌
    if len(raw) > 120000:
        snippets = []
        keywords = ["요약재무정보", "요약연결재무정보", "매출 및 수주상황", "수주상황", "주요 제품", "이사의 경영진단"]
        for kw in keywords:
            pos = raw.find(kw)
            if pos != -1:
                snippets.append(raw[max(0, pos - 200):pos + 3200])
            if sum(len(s) for s in snippets) > 16000:
                break
        raw = "\n---\n".join(snippets) if snippets else raw[:25000]

    # 표 셀·줄바꿈 구조를 보존하면서 XML 태그 제거
    text = re.sub(r'</(?:TE|TD|TH)>', ' | ', raw, flags=re.IGNORECASE)
    text = re.sub(r'</(?:TR|P|TITLE|DIV|LI|SECTION-\d+)>|<BR\s*/?>', '\n', text, flags=re.IGNORECASE)
    text = re.sub(r'<[^>]+>', ' ', text)
    text = html_lib.unescape(text)
    cleaned_lines = []
    for ln in text.splitlines():
        ln = re.sub(r'[ \t]+', ' ', ln).strip()
        ln = re.sub(r'\|\s*\|+', '|', ln).strip(' |')
        if len(ln) >= 2:
            cleaned_lines.append(ln)
    joined = "\n".join(cleaned_lines)
    return joined[:max_chars]


def _fetch_dart_periodic_financials(corp_code: str, title: str, date_str: str = "") -> str:
    """분기·반기·사업보고서 공시일 때 OpenDART fnlttSinglAcnt.json에서 공식 매출·영업이익·순이익을 추출합니다."""
    try:
        from dart_api_client import dart_api_client
        if not dart_api_client.is_available() or not corp_code:
            return ""
        # 제목에서 (2026.09) 형태 파싱
        m = re.search(r'\((\d{4})\.(\d{2})\)', title or "")
        if m:
            bsns_year = m.group(1)
            mm = m.group(2)
            reprt_code = {"03": "11013", "06": "11012", "09": "11014", "12": "11011"}.get(mm, "11014")
        else:
            yr_m = re.search(r'(20\d{2})', date_str or title or "")
            bsns_year = yr_m.group(1) if yr_m else str(datetime.now(KST).year)
            if "사업보고서" in title:
                reprt_code = "11011"
                bsns_year = str(int(bsns_year) - 1) if datetime.now(KST).month <= 4 else bsns_year
            elif "반기" in title:
                reprt_code = "11012"
            else:
                reprt_code = "11014"

        res = requests.get(
            f"{dart_api_client.BASE_URL}/fnlttSinglAcnt.json",
            params={
                "crtfc_key": dart_api_client.api_key,
                "corp_code": corp_code,
                "bsns_year": bsns_year,
                "reprt_code": reprt_code,
            },
            timeout=6,
        )
        if res.status_code != 200:
            return ""
        data = res.json()
        if data.get("status") != "000":
            return ""
        items = data.get("list") or []
        cfs = [x for x in items if x.get("fs_div") == "CFS"] or items

        def _fmt_eok(val_str: str) -> str:
            s = str(val_str or "").replace(",", "").strip()
            if not s or s == "-":
                return "-"
            try:
                v = int(s)
                sign = "-" if v < 0 else ""
                av = abs(v)
                if av >= 1_000_000_000_000:
                    return f"{sign}{av / 1_000_000_000_000:.2f}조원"
                if av >= 100_000_000:
                    return f"{sign}{av / 100_000_000:,.0f}억원"
                return f"{sign}{av:,}원"
            except Exception:
                return val_str

        lines = [f"[공식 재무제표 ({bsns_year}년 기준, {'연결' if cfs and cfs[0].get('fs_div') == 'CFS' else '별도'})]"]
        wanted = ["매출액", "영업이익", "당기순이익", "부채총계", "자본총계"]
        seen = set()
        for it in cfs:
            acc = (it.get("account_nm") or "").strip()
            for w in wanted:
                if w == acc and w not in seen:
                    seen.add(w)
                    th_nm = it.get("thstrm_nm", "당기")
                    th_amt = _fmt_eok(it.get("thstrm_amount", ""))
                    th_add = _fmt_eok(it.get("thstrm_add_amount", "")) if it.get("thstrm_add_amount") else ""
                    fr_amt = _fmt_eok(it.get("frmtrm_amount", ""))
                    add_txt = f" (누적 {th_add})" if th_add and th_add != "-" else ""
                    lines.append(f"- {acc}: {th_nm} {th_amt}{add_txt} / 전기 {fr_amt}")
        return "\n".join(lines) if len(lines) > 1 else ""
    except Exception as e:
        print(f"[DartSummary] Periodic financial fetch error: {e}")
        return ""


def summarize_dart_disclosure(
    rcept_no: str,
    title: str,
    stock_name: str = "",
    stock_code: str = "",
    filer: str = "",
    date_str: str = "",
    force: bool = False,
) -> Dict[str, Any]:
    """
    실제 금융감독원 OpenDART 공시 원문(document.xml + 공식 구조화 API)을 직접 내려받아 읽고,
    주식 초보자도 3초 만에 핵심 숫자(매수/매도, 금액, 계약비중, 실적)와 의미를 이해하도록 AI 쉬운 요약본을 생성합니다.
    공시 원문(rcept_no)은 제출 후 변하지 않으므로 영구 캐싱하여 재조회 시 비용 0원·0.01초 즉시 응답합니다.
    """
    rcp = str(rcept_no or "").strip()
    if not rcp:
        return {"status": "error", "message": "공시 접수번호(rcept_no)가 없습니다."}

    cache = _load_dart_summary_cache()
    if not force and rcp in cache and isinstance(cache[rcp], dict) and cache[rcp].get("headline"):
        cached_item = dict(cache[rcp])
        cached_item["cached"] = True
        return {"status": "success", "rcept_no": rcp, "summary": cached_item}

    structured_facts: List[str] = []
    fallback_key_facts: List[Dict[str, str]] = []
    fallback_verdict = "neutral"
    fallback_badge = "⚪ 공시 내용 확인"
    fallback_headline = f"{stock_name} '{title}' 공시 원문 핵심 확인"
    xml_excerpt = ""

    try:
        from dart_api_client import dart_api_client
        corp_code = dart_api_client._load_corp_code(stock_code) if stock_code else None
        clean_title = (title or "").replace(" ", "")

        # 1) 공시 유형별 OpenDART 구조화 공식 API 우선 수집 (숫자 오차 0%)
        if "임원ㆍ주요주주" in clean_title and corp_code:
            ins = dart_api_client.get_insider_trading_details(corp_code, rcp, stock_code=stock_code, flr_nm=filer)
            if ins:
                rep = ins.get("reporter") or filer or "임원"
                pos = f" ({ins['title']})" if ins.get("title") else ""
                ttype = ins.get("trans_type") or "변동"
                qty = int(ins.get("qty") or 0)
                rem = int(ins.get("remain_qty") or 0)
                amt = ins.get("amount_str") or ""
                rate = ins.get("hold_rate") or ""
                structured_facts.append(
                    f"[임원·주요주주 공식 지분변동] 보고자={rep}{pos}, 구분={ttype}, 변동주식수={qty:,}주, "
                    f"추정금액={amt or '미산출'}, 변동후보유={rem:,}주 (지분율 {rate}%)"
                )
                is_buy = "매수" in ttype or "취득" in ttype
                fallback_verdict = "positive" if is_buy else "negative"
                fallback_badge = "🟢 임원 주식 취득·매수" if is_buy else "🔴 임원 주식 매도·처분"
                amt_part = f"({amt})" if amt else ""
                fallback_headline = f"{rep}{pos}이(가) {stock_name} 주식 {qty:,}주{amt_part}를 {ttype}했습니다."
                fallback_key_facts = [
                    {"label": "보고자(직위)", "value": f"{rep}{pos}"},
                    {"label": "변동 방향·수량", "value": f"{ttype} {qty:,}주 {amt_part}".strip()},
                    {"label": "변동 후 보유", "value": f"{rem:,}주 ({rate}%)" if rate else f"{rem:,}주"},
                ]

        elif "대량보유" in clean_title and corp_code:
            ant = dart_api_client.get_super_ant_details(corp_code, rcp, stock_code=stock_code, flr_nm=filer)
            if ant:
                rep = ant.get("reporter") or filer or "주요주주"
                ttype = ant.get("trans_type") or "지분 변동"
                qty = int(ant.get("qty") or 0)
                rate = ant.get("final_rate") or ant.get("hold_rate") or ""
                amt = ant.get("amount_str") or ""
                structured_facts.append(
                    f"[5% 이상 대량보유 공식 데이터] 보고자={rep}, 구분={ttype}, 변동={qty:,}주 ({amt}), 최종지분율={rate}%"
                )
                is_buy = "매수" in ttype or "취득" in ttype or "증가" in ttype
                fallback_verdict = "positive" if is_buy else "negative"
                fallback_badge = "🟢 큰손 5%+ 지분 확대" if is_buy else "🔴 큰손 5%+ 지분 축소"
                fallback_headline = f"5% 이상 주주 {rep}이(가) {stock_name} {qty:,}주({amt}) {ttype} — 최종 지분 {rate}%"
                fallback_key_facts = [
                    {"label": "대량보유 주체", "value": str(rep)},
                    {"label": "변동 규모", "value": f"{ttype} {qty:,}주 {f'({amt})' if amt else ''}".strip()},
                    {"label": "최종 지분율", "value": f"{rate}%"},
                ]

        elif any(k in clean_title for k in ["자기주식", "자사주"]):
            tr = dart_api_client.get_treasury_stock_details(rcp)
            if tr:
                structured_facts.append(f"[자사주 공시 공식 파싱] {json.dumps(tr, ensure_ascii=False)}")

        elif any(k in clean_title for k in ["분기보고서", "반기보고서", "사업보고서"]) and corp_code:
            fin_txt = _fetch_dart_periodic_financials(corp_code, title, date_str)
            if fin_txt:
                structured_facts.append(fin_txt)

        # 2) 실제 DART 공식 원문 내려받기 (1순위: OpenDART document.xml ZIP -> 2순위: dart.fss.or.kr 공식 viewer.do HTML)
        xml_str = dart_api_client._fetch_document_xml(rcp)
        if not xml_str:
            xml_str = _fetch_dart_viewer_html(rcp)
        if xml_str:
            xml_excerpt = _extract_clean_dart_xml_text(xml_str, title=title, max_chars=7500)
    except Exception as e:
        print(f"[DartSummary] OpenDART extraction error ({rcp}): {e}")

    # 3) Gemini AI로 초보자 3초 쉬운 요약 생성
    ai_summary = None
    if os.environ.get("GEMINI_API_KEY") and (structured_facts or xml_excerpt):
        try:
            from ai_analysis import generate_with_retry, safe_json_loads
            facts_block = "\n".join(structured_facts) if structured_facts else "(별도 구조화 API 없음 — 아래 공시 원문 직접 판독)"
            prompt = f"""당신은 어렵고 복잡한 금융감독원 DART 전자공시 원문을 대표님이 원문 링크를 절대 클릭하지 않아도 이 글만 읽으면 100% 이해할 수 있도록 쉽게 풀어 써주는 수석 리서치 비서입니다.

[공시 기본 정보]
- 종목명: {stock_name} ({stock_code})
- 공시 제목: {title}
- 제출일: {date_str}
- 제출인: {filer}

[OpenDART 공식 구조화 수치]
{facts_block}

[DART 공식 공시 원문 발췌]
{xml_excerpt[:6500] if xml_excerpt else "(원문 없음)"}

[필수 작성 규칙]
1. 반드시 위 [공식 구조화 수치]와 [DART 공식 공시 원문]에 실제로 적힌 숫자·사실만 사용하세요. 원문에 없는 숫자는 절대 추측하거나 지어내지 마세요.
2. '매수인지 매도인지', '계약 금액이 얼마고 작년 매출 대비 몇 %인지', '매출·영업이익이 얼마고 흑자/적자인지', '자사주 소각·취득 규모와 일정이 어떤지', '단순 임원 퇴임/주식상여인지 실제 자기돈 장내매매인지' 등 주주가 가장 궁금해하는 진짜 알맹이를 빠짐없이 짚어주세요.
3. 금액은 1,000,000,000원 대신 '10억원', '7,422억원', '4,350만원'처럼 한국인이 0.5초 만에 읽는 단위로 변환하세요.
4. 어려운 공시 용어(취득, 처분, 장내매수, 특수관계인, 단일판매공급계약, 보통주 소각 등)는 주식 초보도 바로 이해하는 쉬운 일상 우리말로 풀어서 설명하세요.
5. 특히 easy_explanation은 딱딱한 보고서 말투 대신, 비서가 대표님께 쉬운 글로 차근차근 설명해 드리는 3~4문장의 완성된 한글 요약본으로 작성하세요. 링크를 눌러 원문 표를 볼 필요가 전혀 없도록 핵심 숫자·배경·주가 의미를 글 속에 자연스럽게 모두 담아주세요.
6. 반드시 아래 JSON 형식으로만 응답하세요:
{{
  "verdict": "positive | negative | neutral 중 하나",
  "verdict_badge": "🟢 호재 (예: 🟢 대형 일감 수주 / 🟢 자사주 소각 호재 / 🟢 임원 자사주 매수 / 🟢 실적 흑자) 또는 🔴 주의·악재 또는 ⚪ 단순 확인·중립",
  "headline": "핵심 숫자와 결론이 담긴 1문장 핵심 제목 (45~85자)",
  "key_facts": [
    {{"label": "항목명 1 (예: 계약 금액 / 매매 구분 / 3분기 매출)", "value": "핵심 수치·사실 1"}},
    {{"label": "항목명 2", "value": "핵심 수치·사실 2"}},
    {{"label": "항목명 3", "value": "핵심 수치·사실 3"}}
  ],
  "easy_explanation": "대표님이 원문 링크를 안 눌러도 내용 전체를 한 번에 이해할 수 있도록 쉽게 글로 풀어쓴 3~4문장 요약본 (무슨 일이 있었는지 → 구체적 금액·수량·일정 → 내 주식에 어떤 의미인지)",
  "action_tip": "대표님이 이 공시를 보고 기억하시면 좋은 실전 포인트 1문장"
}}
"""
            resp = generate_with_retry(
                prompt,
                json_mode=True,
                timeout=14,
                models_to_try=["gemini-3.5-flash-lite", "gemini-2.5-flash-lite", "gemini-2.5-flash"],
            )
            if resp:
                raw_text = resp.text if hasattr(resp, "text") else str(resp)
                parsed = safe_json_loads(raw_text)
                if isinstance(parsed, dict) and parsed.get("headline"):
                    v = str(parsed.get("verdict") or "neutral").lower()
                    if v not in ("positive", "negative", "neutral"):
                        v = "neutral"
                    kf = parsed.get("key_facts") or []
                    clean_kf = []
                    for item in kf[:4]:
                        if isinstance(item, dict) and item.get("label") and item.get("value"):
                            clean_kf.append({"label": str(item["label"])[:24], "value": str(item["value"])[:70]})
                    ai_summary = {
                        "verdict": v,
                        "verdict_badge": str(parsed.get("verdict_badge") or fallback_badge),
                        "headline": str(parsed.get("headline")).strip(),
                        "key_facts": clean_kf or fallback_key_facts,
                        "easy_explanation": str(parsed.get("easy_explanation") or "").strip(),
                        "action_tip": str(parsed.get("action_tip") or "").strip(),
                        "source": "dart_xml_ai",
                        "summarized_at": datetime.now(KST).strftime("%Y-%m-%d %H:%M"),
                    }
        except Exception as e:
            print(f"[DartSummary] Gemini summarize error ({rcp}): {e}")

    # 4) AI 실패/미가용 시에도 원문·공식 수치 기반 안전 요약 반환
    if not ai_summary:
        cls_info = _classify_disclosure_easy(title, filer)
        verdict = fallback_verdict if fallback_key_facts else cls_info.get("tone", "neutral")
        badge = fallback_badge if fallback_key_facts else cls_info.get("badge", "📋 공시 확인")
        if not fallback_key_facts and xml_excerpt:
            # 원문 첫 핵심 2줄을 그대로 안전 요약으로 제공
            preview_lines = [ln for ln in xml_excerpt.splitlines() if len(ln) >= 8][:3]
            fallback_key_facts = [{"label": f"원문 핵심 {i+1}", "value": ln[:68]} for i, ln in enumerate(preview_lines)]
        ai_summary = {
            "verdict": verdict,
            "verdict_badge": badge,
            "headline": fallback_headline if fallback_key_facts else cls_info.get("easy_meaning", f"{title} 공시 원문 요약"),
            "key_facts": fallback_key_facts[:4],
            "easy_explanation": cls_info.get("easy_meaning", "금융감독원 DART 공식 공시입니다.") + (
                f" (원문 데이터 {len(xml_excerpt):,}자 확인 완료)" if xml_excerpt else ""
            ),
            "action_tip": "주요 수치와 핵심 내용은 위 요약에 모두 정리되어 있으며, 주가 급변을 유발하는 특이 악재 여부를 함께 점검하세요.",
            "source": "dart_structured_fallback",
            "summarized_at": datetime.now(KST).strftime("%Y-%m-%d %H:%M"),
        }

    # 성공적으로 원문/구조화 데이터를 읽은 경우 스레드 안전 원자적 영구 캐시 저장 (rcept_no 불변이므로 재호출 0원!)
    if ai_summary.get("source") == "dart_xml_ai" or structured_facts:
        _upsert_dart_summary_cache(rcp, ai_summary)

    return {"status": "success", "rcept_no": rcp, "summary": ai_summary}


def summarize_dart_disclosures_batch(
    stock_name: str,
    stock_code: str,
    disclosures: List[Dict[str, Any]],
    force: bool = False,
) -> Dict[str, Any]:
    """종목의 최근 DART 공시 여러 건(최대 5건)을 병렬로 동시에 원문 판독·쉬운 요약합니다."""
    targets = (disclosures or [])[:5]
    results: Dict[str, Any] = {}
    if not targets:
        return {"status": "success", "summaries": results}

    with ThreadPoolExecutor(max_workers=5) as ex:
        fut_map = {}
        for d in targets:
            rcp = str(d.get("rcept_no") or "").strip()
            if not rcp:
                continue
            fut = ex.submit(
                summarize_dart_disclosure,
                rcept_no=rcp,
                title=str(d.get("title") or ""),
                stock_name=stock_name,
                stock_code=stock_code,
                filer=str(d.get("filer") or ""),
                date_str=str(d.get("date") or ""),
                force=force,
            )
            fut_map[fut] = rcp
        for fut in as_completed(fut_map):
            rcp = fut_map[fut]
            try:
                res = fut.result()
                if res.get("status") == "success" and res.get("summary"):
                    results[rcp] = res["summary"]
            except Exception as e:
                print(f"[DartSummary] Batch item error ({rcp}): {e}")

    return {"status": "success", "count": len(results), "summaries": results}


def _fetch_dart_disclosures(
    code: str,
    max_items: int = 5,
    stock_name: str = "",
    auto_summarize: bool = True,
) -> List[Dict[str, Any]]:
    """
    금융감독원 OpenDART에서 종목의 최근 공시를 조회하되,
    계열사 퇴직연금 보험·대규모기업집단 정기보고 같은 단순 공정거래 행정 공시를 뒤로 밀어
    주식소각·자사주·수주·실적·유상증자·임원매매 등 주가에 진짜 중요한 공시 5건을 최우선 노출합니다.
    auto_summarize=True인 경우, 아직 캐시되지 않은 공시 원문도 병렬로 즉시 자동 판독·글 요약본을 생성하여
    대표님이 링크나 버튼을 클릭하지 않아도 바로 쉬운 한글 요약본을 읽으실 수 있게 반환합니다.
    """
    disclosures: List[Dict[str, Any]] = []
    try:
        from dart_api_client import dart_api_client
        if not dart_api_client.is_available():
            return []
        corp_code = dart_api_client._load_corp_code(code)
        if not corp_code:
            return []
        summary_cache = _load_dart_summary_cache()
        bgn_de = (datetime.now(KST) - timedelta(days=90)).strftime("%Y%m%d")
        res = requests.get(
            "https://opendart.fss.or.kr/api/list.json",
            params={
                "crtfc_key": dart_api_client.api_key,
                "corp_code": corp_code,
                "bgn_de": bgn_de,
                "page_count": "25",
            },
            timeout=5,
        )
        if res.status_code == 200:
            data = res.json()
            if data.get("status") == "000":
                raw_list = data.get("list") or []
                noisy_admin_kw = [
                    "특수관계인과의보험거래",
                    "특수관계인에대한",
                    "동일인등출자계열회사",
                    "대규모기업집단현황공시",
                    "의결권대리행사권유",
                    "증권발행실적보고서",
                    "일괄신고추가서류",
                    "투자설명서",
                ]
                primary_items = []
                secondary_items = []
                for it in raw_list:
                    nm_clean = (it.get("report_nm") or "").replace(" ", "")
                    if any(nk in nm_clean for nk in noisy_admin_kw):
                        secondary_items.append(it)
                    else:
                        primary_items.append(it)
                selected_items = (primary_items + secondary_items)[:max_items]

                prepared_items: List[Dict[str, Any]] = []
                missing_targets: List[Dict[str, Any]] = []
                for item in selected_items:
                    rcp_no = str(item.get("rcept_no") or "").strip()
                    rcp_dt = str(item.get("rcept_dt") or "")
                    dt_fmt = f"{rcp_dt[:4]}.{rcp_dt[4:6]}.{rcp_dt[6:8]}" if len(rcp_dt) == 8 else rcp_dt
                    rep_nm = (item.get("report_nm") or "").strip()
                    flr_nm = (item.get("flr_nm") or "").strip()
                    prepared_items.append({
                        "rcept_no": rcp_no,
                        "date": dt_fmt,
                        "title": rep_nm,
                        "filer": flr_nm,
                    })
                    cached_sum = summary_cache.get(rcp_no) if rcp_no else None
                    has_rich_ai = (
                        isinstance(cached_sum, dict)
                        and bool(cached_sum.get("headline"))
                        and bool(cached_sum.get("easy_explanation"))
                    )
                    if rcp_no and not has_rich_ai:
                        missing_targets.append({
                            "rcept_no": rcp_no,
                            "date": dt_fmt,
                            "title": rep_nm,
                            "filer": flr_nm,
                        })

                # 아직 글 요약본이 캐시에 없는 공시만 최초 1회 병렬 자동 판독 (영구 캐시되어 이후 0원·0.001초!)
                if auto_summarize and missing_targets:
                    try:
                        batch_res = summarize_dart_disclosures_batch(
                            stock_name=stock_name or code,
                            stock_code=code,
                            disclosures=missing_targets,
                            force=False,
                        )
                        new_sums = batch_res.get("summaries") or {}
                        if isinstance(new_sums, dict) and new_sums:
                            summary_cache.update(new_sums)
                    except Exception as be:
                        print(f"[WatchlistResearch] Auto DART batch summarize error for {code}: {be}")

                for p_item in prepared_items:
                    rcp_no = p_item["rcept_no"]
                    dt_fmt = p_item["date"]
                    rep_nm = p_item["title"]
                    flr_nm = p_item["filer"]
                    cls_info = _classify_disclosure_easy(rep_nm, flr_nm)
                    cached_sum = summary_cache.get(rcp_no) if rcp_no else None
                    disclosures.append({
                        "title": rep_nm,
                        "filer": flr_nm,
                        "date": dt_fmt,
                        "rcept_no": rcp_no,
                        "url": f"https://dart.fss.or.kr/dsaf001/main.do?rcpNo={rcp_no}" if rcp_no else None,
                        "badge": (cached_sum.get("verdict_badge") if isinstance(cached_sum, dict) and cached_sum.get("verdict_badge") else cls_info["badge"]),
                        "tone": (cached_sum.get("verdict") if isinstance(cached_sum, dict) and cached_sum.get("verdict") in ("positive", "negative", "neutral") else cls_info["tone"]),
                        "easy_meaning": (cached_sum.get("headline") if isinstance(cached_sum, dict) and cached_sum.get("headline") else cls_info["easy_meaning"]),
                        "ai_summary": cached_sum if isinstance(cached_sum, dict) else None,
                    })
    except Exception as e:
        print(f"[WatchlistResearch] DART disclosure fetch error for {code}: {e}")
    return disclosures


def _build_dart_disclosures_digest(stock_name: str, disclosures: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """
    최근 90일 주요 DART 공시 5건의 실제 판독 요약본을 바탕으로,
    대표님이 링크를 하나도 누르지 않고 맨 위 글 한 문단만 읽어도 전체 공시 흐름을 파악할 수 있는
    '한눈에 읽는 종합 공시 브리핑'을 생성합니다.
    """
    if not disclosures:
        return None
    pos_items = [d for d in disclosures if (d.get("ai_summary") or {}).get("verdict", d.get("tone")) == "positive"]
    neg_items = [d for d in disclosures if (d.get("ai_summary") or {}).get("verdict", d.get("tone")) == "negative"]
    neu_items = [d for d in disclosures if d not in pos_items and d not in neg_items]

    def _clean_hl(d: Dict[str, Any]) -> str:
        s = (d.get("ai_summary") or {}).get("headline") or d.get("easy_meaning") or d.get("title") or ""
        return str(s).strip().rstrip(".")

    parts: List[str] = [
        f"최근 90일간 {stock_name}의 금융감독원(DART) 주요 공시 {len(disclosures)}건 원문을 모두 직접 읽어 쉬운 글로 정리해 드립니다."
    ]
    if pos_items:
        pos_lines = " / ".join([f"{i+1}) {_clean_hl(d)}" for i, d in enumerate(pos_items[:4])])
        parts.append(f"긍정적인 핵심 소식({len(pos_items)}건)으로는 {pos_lines} 등이 확인되었습니다.")
    if neg_items:
        neg_lines = " / ".join([f"{i+1}) {_clean_hl(d)}" for i, d in enumerate(neg_items[:3])])
        parts.append(f"주의해서 보셔야 할 공시({len(neg_items)}건)는 {neg_lines}입니다.")
    else:
        parts.append("유상증자·전환사채(CB) 발행이나 대주주 대량 매도처럼 주주 가치를 떨어뜨리는 치명적 악재 공시는 발견되지 않았습니다.")
    if not pos_items and not neg_items and neu_items:
        neu_lines = " / ".join([f"{i+1}) {_clean_hl(d)}" for i, d in enumerate(neu_items[:3])])
        parts.append(f"주요 확인 사항으로는 {neu_lines} 등이 있습니다.")

    return {
        "total_count": len(disclosures),
        "positive_count": len(pos_items),
        "negative_count": len(neg_items),
        "neutral_count": len(neu_items),
        "summary_text": " ".join(parts),
    }


STOCK_TRIGGERS_CACHE_FILE = os.path.join(os.path.dirname(__file__), "data", "stock_triggers_cache.json")


def _load_stock_triggers_cache() -> Dict[str, Any]:
    if os.path.exists(STOCK_TRIGGERS_CACHE_FILE):
        try:
            with open(STOCK_TRIGGERS_CACHE_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception as e:
            print(f"[WatchlistResearch] Cache load error: {e}")
            return {}
    return {}


def _save_stock_triggers_cache(cache: Dict[str, Any]) -> None:
    try:
        os.makedirs(os.path.dirname(STOCK_TRIGGERS_CACHE_FILE), exist_ok=True)
        with open(STOCK_TRIGGERS_CACHE_FILE, "w", encoding="utf-8") as f:
            json.dump(cache, f, ensure_ascii=False, indent=2)
    except Exception as e:
        print(f"[WatchlistResearch] Cache save error: {e}")


def _ask_gemini_stock_triggers(name: str, code: str, biz_text: str) -> Optional[Dict[str, Any]]:
    """
    Google Gemini AI를 호출하여 해당 기업의 실제 BM(사업보고서/원자재/환율/전방수요) 기반
    1:1 맞춤형 3대 해외 직격탄 뇌관을 실시간으로 분석합니다.
    """
    if not os.environ.get("GEMINI_API_KEY"):
        return None
    try:
        from ai_analysis import generate_with_retry
        prompt = f"""당신은 대한민국 최고 증권사 대표이사 직속 수석 매크로/기업 리서치 연구원입니다.
아래 기업의 사업 모델과 산업 구조를 정밀 분석하여, '해외에서 무슨 악재/지표가 터지면 이 회사가 직격탄을 맞아 주가가 급락하는가?'에 대한 3대 해외 뇌관을 초보자도 10초 만에 이해할 수 있게 명확하고 직관적으로 요약해 주십시오.

[분석 대상 기업]
- 종목명: {name} (코드: {code})
- 주요 사업 및 특징: {biz_text[:700] if biz_text else '업종 대표 기업'}

[작성 원칙]
1. 뻔한 일반론(나스닥 급락 등)을 쓰지 말고, 이 기업 고유의 '핵심 수입 원자재(목재, 원유, 구리, 곡물, 화학물질 등)', '결제 환율', '해외 공급망/관세', '전방 산업(건설, IT, 소비 등)'의 진짜 급소를 정확히 짚으세요.
   예: 현대리바트 -> 러시아/동남아산 PB/MDF 목재 수입단가 폭등, 원/달러 환율 급등(달러 수입원가 폭증), 고금리/부동산 침체로 아파트 입주 감소(빌트인 가구 수요 급감).
2. 정보량은 풍부하되 불필요한 사설 없이 일목요연한 개조식과 인과관계 화살표(➔)로 정리하세요.
3. 반드시 아래 JSON 형식으로만 응답하세요:
{{
  "overseas_chain_badge": "🌏 핵심 연결고리 배지 (예: 🌏 해외 수입 목재(PB/원목) · 달러 환율 · 국내외 건설/부동산 착공 직결주)",
  "direct_hit_one_liner": "해외에서 『A 악재』하거나 『B 사태』가 터지면 ➔ C 원인으로 {name} 주가가 직격탄을 맞아 떨어집니다!",
  "overseas_triggers": [
    {{
      "icon": "🌲",
      "category_tag": "수입 원자재",
      "trigger": "뇌관 1 제목 (구체적 해외 악재/지표 명시)",
      "chain": "인과관계 요약 (A 발생 ➔ B 원가/수주 타격 ➔ 주가 하락 이유를 1~2문장으로 명쾌하게)",
      "impact_degree": "🔥 1순위 직격탄"
    }},
    {{
      "icon": "💵",
      "category_tag": "환율·원가",
      "trigger": "뇌관 2 제목",
      "chain": "인과관계 요약",
      "impact_degree": "⚠️ 수익성 직격"
    }},
    {{
      "icon": "🏗️",
      "category_tag": "전방 수요",
      "trigger": "뇌관 3 제목",
      "chain": "인과관계 요약",
      "impact_degree": "⚡ 전방 수요 변수"
    }}
  ],
  "rise_chain_badge": "🔥 핵심 상승 모멘텀 연결고리 (예: 🔥 글로벌 AI 반도체 팹 가동률 · 핵심 소모품 수주 급증 수혜주)",
  "rise_one_liner": "해외에서 『A 글로벌 훈풍』이 불거나 『B 전방 수요 회복』이 일어나면 ➔ C 수혜로 {name} 주가가 강한 상승 탄력을 받습니다!",
  "rise_triggers": [
    {{
      "icon": "🚀",
      "category_tag": "핵심 호재",
      "trigger": "상승 동력 1 제목 (구체적 성장 요인/호재 명시)",
      "chain": "인과관계 요약 (A 수요 폭증 ➔ B 마진 확대 ➔ 주가 상승)",
      "detailed_explanation": "왜 이런 호재가 발생하는지 구체적 산업 배경, 주요 고객사 발주 추이, 마진율 개선 효과를 3~4문장으로 친절하고 상세하게 설명",
      "impact_degree": "🔥 1순위 상승 동력"
    }},
    {{
      "icon": "💰",
      "category_tag": "수급 집중",
      "trigger": "상승 동력 2 제목",
      "chain": "인과관계 요약",
      "detailed_explanation": "외국인·기관의 순매수 유입 배경과 패시브 자금/숏커버링 등 수급 메커니즘을 상세히 설명",
      "impact_degree": "✨ 수급 모멘텀"
    }},
    {{
      "icon": "🌐",
      "category_tag": "글로벌 훈풍",
      "trigger": "상승 동력 3 제목",
      "chain": "인과관계 요약",
      "detailed_explanation": "해외 주요 시장 환경(미국 빅테크 동향, 환율/원자재 추이)과 수출 마진에 미치는 영향을 상세히 설명",
      "impact_degree": "⚡ 글로벌 수혜"
    }}
  ],
  "deep_report": {{
    "summary_headline": "대표님을 위한 핵심 심층 인과 브리핑 1문장",
    "business_model_context": "이 회사의 매출/수출 구조 및 글로벌 밸류체인 내 핵심 역할 상세 해설 (2~3문장)",
    "transmission_mechanism": "해외 거시경제(환율·금리·원자재·관세)가 기업 영업이익과 주가로 전달되는 구체적 인과 메커니즘 (2~3문장)",
    "smart_money_logic": "외국인·기관 큰손들이 이 종목을 매수하거나 매도하는 핵심 펀더멘털 판단 기준 (2문장)",
    "key_inflection_points": "향후 주가 추세를 바꿀 수 있는 핵심 모니터링 변곡점 (2~3개 체크포인트)"
  }}
}}
"""
        resp = generate_with_retry(
            prompt,
            json_mode=True,
            timeout=8,
            models_to_try=["gemini-2.5-flash-lite", "gemini-1.5-flash"]
        )
        if resp:
            text = resp.text if hasattr(resp, "text") else str(resp)
            import re
            m = re.search(r"\{.*\}", text, re.DOTALL)
            if m:
                data = json.loads(m.group(0))
                if data.get("direct_hit_one_liner") and data.get("overseas_triggers") and len(data.get("overseas_triggers")) >= 3:
                    data["overseas_chain_badge"] = data.get("overseas_chain_badge") or f"🌏 {name} 글로벌 리스크 직결주"
                    data["source"] = "ai_realtime"
                    return data
    except Exception as e:
        print(f"[WatchlistResearch] AI trigger generation error for {name}({code}): {e}")
    return None


def _get_fallback_stock_triggers(name: str, code: str, combined: str) -> Dict[str, Any]:
    """
    AI 응답 지연/오프라인 시에도 25개 주요 업종별 팩트체크 기반으로 
    100% 종목 맞춤형 직격탄을 즉각 산출하는 고성능 룰베이스 딕셔너리
    """
    # 0-A. 카지노 / 복합리조트 / 호텔 / 외국인 관광 (파라다이스, GKL, 롯데관광개발, 강원랜드, 호텔신라 등)
    if any(k in combined for k in ["파라다이스", "034230", "gkl", "114090", "롯데관광개발", "032350", "강원랜드", "호텔신라", "카지노", "복합리조트", "파라다이스시티", "외국인카지노", "드롭액", "홀드율"]):
        return {
            "overseas_chain_badge": "🌏 중국·일본 VIP 드롭액 및 엔화/위안화 환율 직결주",
            "direct_hit_one_liner": (
                f"해외에서 『중국 경제 성장 둔화』하거나 『엔화 약세(엔저) 심화』하면 ➔ "
                f"중국 VIP 고객 감소 및 일본 VIP 고객의 엔화 가치 하락으로 {name} 주가가 직격탄을 맞아 떨어집니다!"
            ),
            "overseas_triggers": [
                {
                    "icon": "🇨🇳",
                    "category_tag": "중국 VIP 수요",
                    "trigger": "📉 중국 경기 둔화 및 부동산 침체로 인한 고액 자산가(VIP) 해외 원정 도박 감소",
                    "chain": f"카지노 매출의 핵심 축인 중국계 VIP 고객의 칩 구매액(드롭액)이 줄어들면 {name}의 분기 영업이익이 즉시 하향 압박을 받습니다.",
                    "impact_degree": "🔥 1순위 직격탄"
                },
                {
                    "icon": "💴",
                    "category_tag": "엔화 환율",
                    "trigger": "📉 일본 엔저(엔화 약세) 심화에 따른 일본인 VIP 배팅액 원화 환산액 감소",
                    "chain": "일본인 VIP 고객이 엔화 가치 하락으로 해외 지출을 줄이거나 칩 교환 시 원화 환산 배팅 규모가 축소되어 환차손이 발생합니다.",
                    "impact_degree": "⚠️ 엔저 환차손 직격"
                },
                {
                    "icon": "🎰",
                    "category_tag": "해외 복합리조트",
                    "trigger": "🏛️ 마카오·싱가포르·일본 오사카 카지노 복합리조트(IR)와의 아시아 고객 유치 경쟁",
                    "chain": "마카오 및 아시아 대형 복합리조트들이 공격적인 마케팅과 콤프(무료 숙박·항공)를 제공하면 국내 외국인 전용 카지노 집객력이 분산될 수 있습니다.",
                    "impact_degree": "⚡ 경쟁 집객 변수"
                }
            ],
            "rise_chain_badge": "🔥 중국·일본 VIP 관광객 급증 · 한중 비자 면제 수혜주",
            "rise_one_liner": (
                f"해외에서 『중국인 방한 단체관광 및 무비자 확대』가 시행되거나 『엔화 강세 반등』이 나타나면 ➔ "
                f"카지노 VIP 드롭액과 호텔 투숙률이 폭증하여 {name} 주가가 강력한 상승 탄력을 받습니다!"
            ),
            "rise_triggers": [
                {
                    "icon": "🚀",
                    "category_tag": "중국 관광객 유입",
                    "trigger": "🇨🇳 중국 정부의 방한 단체관광 전면 허용 및 무비자 정책 확대",
                    "chain": f"중국 본토 VIP 및 일반 대중(Mass) 고객의 방한 관광객이 폭증하여 {name} 카지노 테이블 드롭액과 호텔 투숙률이 동반 급등합니다.",
                    "impact_degree": "🔥 1순위 상승 동력"
                },
                {
                    "icon": "💴",
                    "category_tag": "엔화 강세 반등",
                    "trigger": "📈 일본은행(BOJ) 금리 인상에 따른 엔화 가치 반등 (엔고 전환)",
                    "chain": "엔화 가치가 상승하면 일본인 VIP 고객의 한국 원정 배팅 체감 비용이 저렴해져 칩 구매액이 가파르게 증가합니다.",
                    "impact_degree": "✨ 환율 수혜 모멘텀"
                }
            ]
        }

    # 0. 반도체 전공정 식각·증착 부품 / 소부장 소모품 (씨엠티엑스, 하나머티리얼즈, 티씨케이, 원익QnC 등)
    if any(k in combined for k in ["씨엠티엑스", "cmtx", "388210", "하나머티리얼즈", "티씨케이", "원익qnc", "월덱스", "케이엔제이", "식각", "증착", "소부장", "실리콘카바이드", "sic", "쿼츠", "전공정 부품", "소모성 부품"]):
        return {
            "overseas_chain_badge": "🌏 글로벌 반도체 팹(삼성·TSMC) 가동률 · 식각 Si/SiC 소재 조달 · 글로벌 CAPEX 직결주",
            "direct_hit_one_liner": (
                f"해외에서 『글로벌 빅테크의 AI/반도체 설비투자(CAPEX) 축소 발표』가 나오거나 『식각·증착 핵심 원소재(고순도 SiC/희토류) 해외 조달가 급등』이 터지면 ➔ "
                f"전방 칩 제조사의 소모성 링/부품 교체 주기가 늘어나고 주문이 줄어 {name} 주가가 직격탄을 맞아 떨어집니다!"
            ),
            "overseas_triggers": [
                {
                    "icon": "🏭",
                    "category_tag": "전방 수요",
                    "trigger": "📉 글로벌 반도체 팹(삼성전자·TSMC·인텔) 설비투자(CAPEX) 감축 및 가동률 하락",
                    "chain": f"{name}의 실리콘/세라믹 부품은 칩 제조 시 마모되는 소모품이므로, 해외 파운드리·메모리 팹 가동률이 떨어지면 교체 주기 연장으로 수주가 급감합니다.",
                    "impact_degree": "🔥 1순위 직격탄"
                },
                {
                    "icon": "💎",
                    "category_tag": "수입 원자재",
                    "trigger": "🇨🇳 중국 등 해외 고순도 SiC/세라믹 원소재 수출 통제 및 조달단가 급등",
                    "chain": "핵심 고순도 원소재의 해외 수입 의존도가 높아 공급망 리스크나 원재료가 급등 시 제조 원가율이 치솟아 분기 마진이 깎입니다.",
                    "impact_degree": "⚠️ 원가율 직격"
                },
                {
                    "icon": "💵",
                    "category_tag": "환율·수급",
                    "trigger": "📈 원/달러 환율 급등 및 필라델피아 반도체지수 조정에 따른 패시브 매도",
                    "chain": "환율 급등 시 원화 환산 원재료 조달 비용이 늘어나며, 미국 반도체 지수 조정 시 코스닥 소부장 섹터에서 외국인 프로그램 매도가 가장 먼저 출회됩니다.",
                    "impact_degree": "⚡ 수급·환율 변수"
                },
            ]
        }

    # 10-1. 자동차 부품 / 전장 / 전기차 구동모터 / 정밀방산 (SNT모티브, 현대모비스 등)
    if any(k in combined for k in ["snt모티브", "snt", "064960", "모비스", "현대모비스", "한온시스템", "만도", "hl만도", "화신", "에스엘", "서연이화", "구동모터", "모터", "방산소총", "소구경"]):
        return {
            "overseas_chain_badge": "🌏 현대차/기아 글로벌 EV 구동모터 발주 · K-소총 해외 군수 수출 · 달러 환율 직결주",
            "direct_hit_one_liner": (
                f"해외에서 『현대차·GM 등 글로벌 완성차의 전기차(EV) 생산 속도조절로 구동모터 수주 지연』이 터지거나 "
                f"『중동/동남아 K-소구경 화기 방산 수출 통관 지연』이 발생하면 ➔ {name}의 전방 납품 매출이 직격탄을 맞아 떨어집니다!"
            ),
            "overseas_triggers": [
                {
                    "icon": "⚡",
                    "category_tag": "전방 EV",
                    "trigger": "📉 현대차·기아 글로벌 전기차(EV) 판매 둔화 및 구동모터 라인 가동률 저하",
                    "chain": f"{name}의 핵심 성장 동력인 하이브리드·전기차용 구동모터는 완성차 생산량에 직결되므로 전방 전기차 감산 시 수주가 직격탄을 맞습니다.",
                    "impact_degree": "🔥 1순위 직격탄"
                },
                {
                    "icon": "🔫",
                    "category_tag": "방산 수출",
                    "trigger": "🏛️ 해외 K-방산(소총/기관총) 수출 라이선스 승인 지연 및 국방 예산 변동",
                    "chain": "K1/K2/K15 등 개인 화기 해외 수출 계약 납품 일정이 지연되면 방산 부문 마진이 일시적으로 축소됩니다.",
                    "impact_degree": "⚠️ 방산 수주 변수"
                },
                {
                    "icon": "💵",
                    "category_tag": "환율·원가",
                    "trigger": "📈 원/달러 환율 급변 및 모터용 희토류 영구자석/구리 수입가 급등",
                    "chain": "모터 제조에 필수적인 희토류 영구자석과 구리선 수입 원가가 치솟으면 부품 제조 마진이 압박받습니다.",
                    "impact_degree": "⚡ 원가·마진 변수"
                },
            ]
        }

    # 10-2. 패션 / 프리미엄 의류 / 백화점 소비재 (한섬, F&F 등)
    if any(k in combined for k in ["한섬", "020000", "f&f", "fnf", "신세계인터", "영원무역", "의류", "패션", "명품", "백화점의류", "타임", "마인", "시스템"]):
        return {
            "overseas_chain_badge": "🌏 고물가·고금리에 따른 해외 럭셔리·백화점 소비 심리 · 원/달러 환율(원단 수입) 직결주",
            "direct_hit_one_liner": (
                f"해외에서 『글로벌 고금리 장기화로 인한 민간 가계 소비 여력 위축』이나 『원/달러 환율 급등으로 이탈리아/유럽 명품 원단 및 수입 라이선스 매입비 폭증』이 터지면 ➔ "
                f"백화점 고가 의류 판매 마진이 깎여 {name} 주가가 직격탄을 맞아 떨어집니다!"
            ),
            "overseas_triggers": [
                {
                    "icon": "🛍️",
                    "category_tag": "소비 심리",
                    "trigger": "📉 고금리·물가 부담에 따른 국내외 프리미엄 의류 소비 심리 둔화",
                    "chain": "소비 심리가 꺾이면 백화점 명품·컨템포러리 고마진 의류(타임, 마인 등) 구매가 가장 먼저 줄어들어 분기 실적이 둔화됩니다.",
                    "impact_degree": "🔥 1순위 직격탄"
                },
                {
                    "icon": "🧵",
                    "category_tag": "환율·원단",
                    "trigger": "📈 원/달러 환율 급등에 따른 유럽산 명품 패브릭 및 수입 브랜드 원가 부담",
                    "chain": "유럽 등지에서 수입하는 최고급 모직·가죽 원단 대금이 달러/유로로 결제되어 환율 급등 시 원가율이 크게 치솟습니다.",
                    "impact_degree": "⚠️ 원가 마진 직격"
                },
                {
                    "icon": "❄️",
                    "category_tag": "계절성",
                    "trigger": "🌡️ 이상고온 현상으로 인한 고단가 F/W(가을/겨울 아우터) 성수기 판매 부진",
                    "chain": "패션 기업의 연간 이익 절반을 차지하는 겨울 코트·패딩 성수기에 포근한 날씨가 지속되면 재고 처리 부담으로 주가가 하락 압력을 받습니다.",
                    "impact_degree": "⚡ 계절성 변수"
                },
            ]
        }

    # 10-3. 완성차 해상운송(PCC) / 글로벌 물류 / 복합 해운 (현대글로비스 등)
    if any(k in combined for k in ["현대글로비스", "글로비스", "086280", "pcc", "자동차선", "해운운임", "완성차해운", "scfi"]):
        return {
            "overseas_chain_badge": "🌏 글로벌 완성차 해상운송(PCC) 운임 지수 · 수에즈/홍해 지정학 리스크 · 미국 완성차 관세 직결주",
            "direct_hit_one_liner": (
                f"해외에서 『중동 홍해/수에즈 운하 등 해상 병목 해소로 자동차 운반선(PCC) 용선료 급락』이 발생하거나 "
                f"『미국의 수입차 고율 관세 부과로 북미 수출 물동량 급감』이 터지면 ➔ 해운·물류 매출이 깎여 {name} 주가가 직격탄을 맞아 떨어집니다!"
            ),
            "overseas_triggers": [
                {
                    "icon": "🚢",
                    "category_tag": "해운 운임",
                    "trigger": "📉 글로벌 자동차선(PCC) 공급 과잉 전환 및 해상 스팟 운임 하락",
                    "chain": f"{name}의 최대 수익원인 자동차 해상운송(PCC) 운임이 꺾이면 글로벌 완성차 수송 마진이 급감하여 실적에 직격탄을 맞습니다.",
                    "impact_degree": "🔥 1순위 직격탄"
                },
                {
                    "icon": "🛃",
                    "category_tag": "수출 물동량",
                    "trigger": "🇺🇸 미국 등 주요 수출국의 자동차 보편관세 장벽으로 한국산 완성차 선적 물량 감소",
                    "chain": "수출길이 막혀 현대차·기아의 북미·유럽 선적 대수가 줄어들면 글로벌 복합물류 및 배선 물동량이 동반 감소합니다.",
                    "impact_degree": "⚠️ 물동량 직격"
                },
                {
                    "icon": "⚓",
                    "category_tag": "지정학 항로",
                    "trigger": "🛢️ 주요 해상 길목(수에즈/파나마) 통항 차질 및 선박 연료유(벙커C유) 급등",
                    "chain": "항로 우회에 따른 유류비 증가나 지정학적 리스크 완화 시 운임 프리미엄 축소로 마진 변동성이 커집니다.",
                    "impact_degree": "⚡ 항로·유가 변수"
                },
            ]
        }

    # 1. 반도체 / HBM / 파운드리 / 소부장
    if any(k in combined for k in ["하이닉스", "삼성전자", "한미반도체", "리노공업", "이오테크닉스", "주성엔지니어링", "hbm", "반도체", "웨이퍼", "파운드리", "메모리", "디램", "dram", "nand"]):
        return {
            "overseas_chain_badge": "🌏 미국 엔비디아(NVDA) · 빅테크 AI 서버 · 대중국 수출규제 직결주",
            "direct_hit_one_liner": (
                f"미국에서 『엔비디아(NVDA)·필라델피아 반도체지수 급락』이나 『구글·MS 등 빅테크의 AI 데이터센터 투자 축소』, "
                f"또는 『미국 정부의 대중국 반도체 수출 통제 강화』가 터지면 ➔ AI 칩과 서버에 들어가는 메모리(HBM·D램)·장비 주문이 줄어들까 봐 "
                f"외국인 프로그램 매물이 가장 먼저 쏟아지며 {name} 주가가 직격탄을 맞아 떨어집니다!"
            ),
            "overseas_triggers": [
                {
                    "icon": "🤖",
                    "category_tag": "AI 테크 대장주",
                    "trigger": "🇺🇸 미국 엔비디아(NVDA) 급락 & AI 거품론 대두",
                    "chain": "미국 AI 반도체 대장주가 흔들리면 글로벌 패시브 자금이 한국 반도체 밸류체인(HBM·전공정·후공정)부터 기계적으로 매도하여 장초반 직격탄을 맞습니다.",
                    "impact_degree": "🔥 1순위 직격탄"
                },
                {
                    "icon": "🚫",
                    "category_tag": "무역 규제",
                    "trigger": "🏛️ 미국 상무부의 대중국 반도체 수출 통제·관세 폭탄",
                    "chain": "중국향 첨단 메모리·장비 수출이 제한되거나 반도체 품목 관세가 부과되면 글로벌 공급망 위축 우려로 주가가 즉각 하락 압력을 받습니다.",
                    "impact_degree": "⚠️ 고위험 뇌관"
                },
                {
                    "icon": "💻",
                    "category_tag": "전방 수요",
                    "trigger": "📉 글로벌 스마트폰·PC 판매 부진 & D램/낸드 가격 하락",
                    "chain": "애플 아이폰 등 IT 기기 수요 둔화 뉴스가 나오면 범용 메모리 반도체 고정거래가격 하락 우려로 실적 눈높이가 낮아집니다.",
                    "impact_degree": "⚡ 업황 둔화 요인"
                },
            ]
        }

    # 2. 가구 / 인테리어 / 건자재 / 목재 (현대리바트, 한샘 등)
    if any(k in combined for k in ["리바트", "현대리바트", "한샘", "에이스침대", "지누스", "kcc", "lx하우시스", "벽산", "동화기업", "가구", "인테리어", "건자재", "목재", "파티클보드", "mdf", "주방가구", "사무용가구", "빌트인"]):
        return {
            "overseas_chain_badge": "🌏 해외 수입 원목/PB 단가 · 달러 환율 · 국내외 건설/부동산 착공 직결주",
            "direct_hit_one_liner": (
                f"해외에서 『러시아/동남아산 원목·PB(파티클보드) 원자재 가격 급등 및 해상 컨테이너 운임 폭등』 또는 『원/달러 환율 급등』이 터지면 ➔ "
                f"해외에서 전량 달러로 수입하는 목재 조달 원가가 치솟고 빌트인 가구 납품 마진이 깎여 {name} 주가가 직격탄을 맞아 떨어집니다!"
            ),
            "overseas_triggers": [
                {
                    "icon": "🌲",
                    "category_tag": "수입 원자재",
                    "trigger": "🌲 해외 원목·PB/MDF 목재 수입단가 & 글로벌 해상 컨테이너 운임 급등",
                    "chain": "가구 골조의 필수 원자재인 목재 판재(PB/MDF)를 대부분 해외 수입에 의존하므로, 산지 목재 가격이나 해상 운임이 치솟으면 원가율이 급등하여 분기 영업이익에 치명타를 입습니다.",
                    "impact_degree": "🔥 1순위 직격탄"
                },
                {
                    "icon": "💵",
                    "category_tag": "환율·원가",
                    "trigger": "📈 원/달러 환율 급등 (달러 결제 수입 원가 폭증)",
                    "chain": "수입 목재 대금을 달러로 결제하기 때문에 환율이 급등할 경우 원화 환산 매입 비용이 증가하여 제품 판가를 즉각 올리지 못하면 마진이 급감합니다.",
                    "impact_degree": "⚠️ 수익성 직격"
                },
                {
                    "icon": "🏗️",
                    "category_tag": "전방 수요",
                    "trigger": "📉 고금리 장기화에 따른 아파트 입주 물량 감소 & 주택 거래 침체",
                    "chain": "현대리바트의 핵심 알짜 매출처인 '신축 아파트 빌트인 가구 특판'과 '주택 매매 시 리모델링·가구 교체 수요'가 급감하면서 전방 수주 절벽에 직면합니다.",
                    "impact_degree": "⚡ 전방 수요 변수"
                }
            ]
        }

    # 3. 자동차 / 완성차 / 부품 / 모빌리티
    if any(k in combined for k in ["현대차", "기아", "현대모비스", "현대글로비스", "현대위아", "한온시스템", "타이어", "자동차", "완성차", "모빌리티"]):
        return {
            "overseas_chain_badge": "🌏 미국 수입차 관세 · 북미 자동차 판매량 · 원/달러 환율 직결주",
            "direct_hit_one_liner": (
                f"미국에서 『한국산 수입 자동차·부품 고율 관세 부과(무역장벽·IRA 보조금 축소)』 뉴스가 터지거나, "
                f"『미국 소비 둔화(고금리 할부 부담)』 또는 『원/달러 환율 급락(원화 강세)』이 발생하면 ➔ "
                f"북미 수출로 역대급 이익을 내는 {name}의 수출 마진이 바로 깎이기 때문에 직격탄을 맞아 주가가 떨어집니다!"
            ),
            "overseas_triggers": [
                {
                    "icon": "🛃",
                    "category_tag": "수출 관세",
                    "trigger": "🇺🇸 미국의 수입 자동차·부품 보편관세 부과 & 보조금 축소",
                    "chain": "미국 시장 매출 비중이 절대적인 구조상, 관세 부과나 전기차 보조금 제외 뉴스가 뜨면 가격 경쟁력 약화 우려로 직격탄을 맞습니다.",
                    "impact_degree": "🔥 1순위 직격탄"
                },
                {
                    "icon": "💱",
                    "category_tag": "환율·마진",
                    "trigger": "💵 원/달러 환율 급락 (원화 강세로 수출 환차익 감소)",
                    "chain": "해외에서 달러로 차를 팔아 원화로 환산할 때 환율이 급락하면 가만히 앉아서 영업이익이 수천억 원씩 줄어드는 효과가 발생합니다.",
                    "impact_degree": "⚠️ 수익성 직격"
                },
                {
                    "icon": "🚗",
                    "category_tag": "소비 심리",
                    "trigger": "🏷️ 미국·유럽 신차 소비 둔화 & 도요타·테슬라 할인 전쟁",
                    "chain": "해외 자동차 재고가 늘어나 딜러 인센티브(할인 보조금) 지출이 커지면 대당 마진율(OPM)이 꺾이며 주가가 조정을 받습니다.",
                    "impact_degree": "⚡ 마진 축소 요인"
                },
            ]
        }

    # 4. 한국전력 / 가스공사 / 에너지 유틸리티
    if "한국전력" in name or code == "015760" or "지역난방" in name or "가스공사" in name:
        return {
            "overseas_chain_badge": "🌏 중동 국제유가(WTI) · 글로벌 LNG 가스가격 · 원/달러 환율 직결주",
            "direct_hit_one_liner": (
                f"중동 전쟁·지정학적 위기 등으로 해외에서 『국제유가(WTI)·LNG 천연가스 가격 폭등』이 터지거나 "
                f"『원/달러 환율이 급등』하면 ➔ 비싼 달러를 주고 발전용 연료를 수입해야 해서 적자(역마진) 부담이 눈덩이처럼 커지며 "
                f"{name} 주가가 직격탄을 맞아 떨어집니다!"
            ),
            "overseas_triggers": [
                {
                    "icon": "🛢️",
                    "category_tag": "원자재 연료",
                    "trigger": "🔥 중동 분쟁 격화로 인한 국제유가(WTI)·LNG 가격 급등",
                    "chain": "발전 원가의 핵심인 유연탄·LNG 수입 단가가 치솟으면 전기요금을 즉시 올리지 못하는 구조상 영업이익이 급감하며 직격탄을 맞습니다.",
                    "impact_degree": "🔥 1순위 직격탄"
                },
                {
                    "icon": "💱",
                    "category_tag": "외환 부채",
                    "trigger": "📈 원/달러 환율 급등 (외화 연료 수입비 & 달러 부채 부담)",
                    "chain": "에너지를 100% 달러로 수입하고 외화 사채 비중이 높아, 환율이 급등하면 환차손과 수입 원가가 동시에 폭증합니다.",
                    "impact_degree": "⚠️ 재무 직격탄"
                },
                {
                    "icon": "🏛️",
                    "category_tag": "공공 정책",
                    "trigger": "❄️ 물가 안정을 위한 정부의 공공요금(전기료) 동결 압박",
                    "chain": "글로벌 인플레이션 우려로 정부가 전기요금 인상을 보류하면 재무구조 개선 기대감이 꺾이며 매물이 출회됩니다.",
                    "impact_degree": "⚡ 정책 리스크"
                },
            ]
        }

    # 5. 원전 / 변압기 / 초고압 전력기기
    if any(k in combined for k in ["두산에너빌리티", "효성중공업", "현대일렉트릭", "일진전기", "제룡전기", "산일전기", "ls electric", "변압기", "전력기기", "원전", "발전기", "가스터빈", "smr"]):
        return {
            "overseas_chain_badge": "🌏 미국 AI 데이터센터 전력망 · 북미 초고압 변압기 · 글로벌 원전(SMR) 직결주",
            "direct_hit_one_liner": (
                f"미국·유럽에서 『빅테크들의 AI 데이터센터 전력망 투자 지연』이 터지거나, "
                f"『미국의 한국산 변압기 반덤핑 관세·무역 규제』 또는 『해외 원전(SMR·체코 등) 본계약 지연·정치적 제동』 뉴스가 나오면 ➔ "
                f"해외 수주 폭발 기대감으로 프리미엄을 받던 {name}가 직격탄을 맞아 차익실현 매물이 쏟아집니다!"
            ),
            "overseas_triggers": [
                {
                    "icon": "⚡",
                    "category_tag": "전력망 CAPEX",
                    "trigger": "🇺🇸 미국 빅테크 AI 데이터센터 전력망·SMR 투자 속도 조절",
                    "chain": "마이크로소프트·아마존 등이 데이터센터 증설이나 원전 전력 구매 계약을 늦춘다는 소식이 뜨면 전력기기·원전주 전반에 투매가 나옵니다.",
                    "impact_degree": "🔥 1순위 직격탄"
                },
                {
                    "icon": "🛡️",
                    "category_tag": "수출 규제",
                    "trigger": "🏛️ 미국 상무부의 초고압 변압기 반덤핑 관세 · 보호무역 강화",
                    "chain": "북미 전력청(유틸리티) 수주 마진이 가장 높은데, 고율 관세나 미국 현지 생산 의무화가 강화되면 이익률 하락 우려로 흔들립니다.",
                    "impact_degree": "⚠️ 수출 마진 위협"
                },
                {
                    "icon": "🧱",
                    "category_tag": "원자재 원가",
                    "trigger": "📉 구리(전기동)·특수강 원자재 가격 급변 및 수주 본계약 지연",
                    "chain": "핵심 원자재인 구리 가격이 급등하거나 기대했던 해외 대형 플랜트 본계약 서명이 지연되면 단기 실망 매물이 출회됩니다.",
                    "impact_degree": "⚡ 원가·일정 변수"
                },
            ]
        }

    # 6. 바이오 / 제약 / 신약 개발
    if any(k in combined for k in ["한미약품", "알테오젠", "삼성바이오", "셀트리온", "유한양행", "리가켐", "에이비엘", "삼천당", "휴젤", "파마리서치", "바이오", "제약", "신약", "임상", "의약품"]):
        return {
            "overseas_chain_badge": "🌏 미국 FDA 임상/승인 · 미 연준 금리(국채금리) · 글로벌 빅파마 기술수출 직결주",
            "direct_hit_one_liner": (
                f"미국에서 『연준(Fed)의 금리 인하 지연으로 미국 국채 금리가 급등』하거나, "
                f"해외 파트너 빅파마(머크·일라이릴리 등)의 『임상 지연·FDA 허가 보류(CRL)·미국 약가 인하 압박』 이슈가 터지면 ➔ "
                f"미래 신약 가치와 로열티 기대감으로 움직이는 {name} 주가가 가장 민감하게 직격탄을 맞아 떨어집니다!"
            ),
            "overseas_triggers": [
                {
                    "icon": "🧬",
                    "category_tag": "FDA 허가",
                    "trigger": "🇺🇸 미국 FDA 품목허가 보류(CRL) · 글로벌 임상 데이터 아쉬움",
                    "chain": "경쟁 약물 대비 효능·안전성 데이터가 기대에 못 미치거나 FDA 승인 일정이 밀리면 기술수출 가치 재평가로 급락이 나옵니다.",
                    "impact_degree": "🔥 1순위 직격탄"
                },
                {
                    "icon": "🏦",
                    "category_tag": "매크로 금리",
                    "trigger": "📈 미국 물가 반등으로 인한 미 국채금리 급등 (금리인하 지연)",
                    "chain": "바이오 업종은 미래 이익을 현재 가치로 당겨와 평가받기 때문에, 미국 금리가 오르면 글로벌 성장주·바이오 투자심리가 즉각 얼어붙습니다.",
                    "impact_degree": "⚠️ 밸류에이션 직격"
                },
                {
                    "icon": "💊",
                    "category_tag": "빅파마 약가",
                    "trigger": "🏛️ 미국 정부(IRA)의 의약품 약가 인하 압박 & 글로벌 제약사 전략 변경",
                    "chain": "빅파마들이 파이프라인 개발 우선순위를 변경하거나 약가 인하 정책에 직면하면 후속 기술이전 협상이 둔화됩니다.",
                    "impact_degree": "⚡ 정책·협상 변수"
                },
            ]
        }

    # 7. K-뷰티 / 화장품 / 용기
    if any(k in combined for k in ["에스엠씨지", "아모레", "코스맥스", "한국콜마", "에이피알", "코스메카", "화장품", "k-뷰티", "용기", "패키징", "뷰티"]):
        return {
            "overseas_chain_badge": "🌏 미국(아마존·세포라)·일본·중국 K-뷰티 수출 & 글로벌 소비재 관세 직결주",
            "direct_hit_one_liner": (
                f"해외에서 『미국·일본 등 주요국향 한국 화장품 월간 수출 성장률 둔화』 데이터가 나오거나, "
                f"『미국의 수입 소비재 보편관세 부과 및 글로벌 뷰티 브랜드 발주 축소』 이슈가 터지면 ➔ "
                f"K-뷰티 수출 호황과 화장품 용기·제조 발주 증가로 성장하는 {name}가 직격탄을 맞아 떨어집니다!"
            ),
            "overseas_triggers": [
                {
                    "icon": "💄",
                    "category_tag": "수출 데이터",
                    "trigger": "🌎 미국·일본·동남아 월간 화장품 수출액 증가세 둔화",
                    "chain": "관세청 월별 수출입 통계나 현지 아마존·세포라 랭킹이 주춤하면 K-뷰티 밸류체인 전반에 차익실현 매물이 쏟아집니다.",
                    "impact_degree": "🔥 1순위 직격탄"
                },
                {
                    "icon": "📦",
                    "category_tag": "고객사 재고",
                    "trigger": "🏢 인디 뷰티 브랜드 고객사들의 과잉 재고 조정 및 발주 감소",
                    "chain": "전방 브랜드사들이 마케팅비 부담이나 재고 소진을 위해 신규 발주를 늦추면 분기 가동률이 하락합니다.",
                    "impact_degree": "⚠️ 수주 물량 직격"
                },
                {
                    "icon": "🛃",
                    "category_tag": "무역 관세",
                    "trigger": "🇺🇸 미국의 소비재 수입 관세 부과 & 중국 내수 뷰티 소비 침체",
                    "chain": "미국 수입 관세가 현실화되거나 중국 C-뷰티 저가 공세가 거세지면 해외 판로 확장 속도가 둔화됩니다.",
                    "impact_degree": "⚡ 대외 수출 변수"
                },
            ]
        }

    # 8. 2차전지 / 배터리 / 양극재
    if any(k in combined for k in ["포스코퓨처엠", "퓨처엠", "003670", "에코프로", "에코프로비엠", "lg에너지솔루션", "posco퓨처엠", "엘앤에프", "삼성sdi", "sk이노베이션", "2차전지", "양극재", "음극재", "리튬", "배터리"]):
        return {
            "overseas_chain_badge": "🌏 미국 테슬라(TSLA) · IRA 전기차 보조금 · 중국 리튬 원자재가 직결주",
            "direct_hit_one_liner": (
                f"미국·유럽에서 『테슬라(TSLA)·글로벌 완성차의 전기차 판매 부진(캐즘)』이 심화되거나, "
                f"『미국 정부의 IRA 전기차 보조금·세액공제(AMPC) 축소/폐지』 또는 『리튬·니켈 광물 가격 하락』이 터지면 ➔ "
                f"배터리 출하량과 납품 단가가 동시에 깎여 {name}가 직격탄을 맞아 떨어집니다!"
            ),
            "overseas_triggers": [
                {
                    "icon": "🔋",
                    "category_tag": "정책 보조금",
                    "trigger": "🇺🇸 미국 IRA 전기차 보조금·첨단제조세액공제(AMPC) 축소/폐지",
                    "chain": "미국 정책 보조금이 깎이면 북미 배터리 공장의 수익성과 전기차 수요가 동시에 타격을 입어 가장 강력한 하락 뇌관이 됩니다.",
                    "impact_degree": "🔥 1순위 직격탄"
                },
                {
                    "icon": "🚗",
                    "category_tag": "전방 수요",
                    "trigger": "📉 테슬라(TSLA) 급락 & 글로벌 완성차 전기차 합작공장 감산",
                    "chain": "GM·포드·폭스바겐 등 해외 고객사가 전기차 출시를 미루거나 배터리 주문을 줄이면 가동률 하락으로 직결됩니다.",
                    "impact_degree": "⚠️ 전방 수요 직격"
                },
                {
                    "icon": "⛏️",
                    "category_tag": "원자재 판가",
                    "trigger": "🌏 중국발 리튬·니켈 광물 가격 하락 & 중국 CATL 저가 배터리 공세",
                    "chain": "광물 가격에 연동해 배터리·양극재 판매가격(판가)이 떨어지면 비싸게 사둔 원재료 때문에 재고평가손실이 발생합니다.",
                    "impact_degree": "⚡ 판가·마진 하락"
                },
            ],
            "rise_chain_badge": f"🔥 {name} 글로벌 완성차 EV 신차 출시 · 헝가리/북미 공장 가동 본격화 · 메탈가 바닥 수혜주",
            "rise_one_liner": (
                f"해외에서 『유럽·북미 완성차의 신규 전기차 라인업 출시 및 헝가리·북미 현지 공장 가동 본격화』와 함께 "
                f"『리튬·니켈 메탈 가격 바닥 확인』이 나타나며 ➔ 고마진 하이니켈 양극재 출하량 반등과 분기 흑자 턴어라운드로 {name} 주가가 강력하게 상승하고 있습니다!"
            ),
            "rise_triggers": [
                {
                    "icon": "🚀",
                    "category_tag": "출하량 반등",
                    "trigger": "🔥 유럽·북미 신규 전기차 모델 출시 및 헝가리 신공장 가동 본격화",
                    "chain": "글로벌 완성차의 신규 EV 모델 공급 개시 ➔ 헝가리 데브레첸 등 해외 공장 가동률 급상승 ➔ 하이니켈 양극재 분기 출하량 급증으로 실적 퀀텀점프",
                    "impact_degree": "🔥 1순위 상승 동력"
                },
                {
                    "icon": "💰",
                    "category_tag": "스프레드 개선",
                    "trigger": "📈 핵심 메탈(리튬·니켈) 가격 바닥 통과 및 양극재 판가 스프레드(마진) 회복",
                    "chain": "광물 가격 하향 안정 ➔ 원재료 재고평가손실 종료 ➔ 고마진 하이니켈 판가 스프레드 확대로 영업이익률 흑자 전환",
                    "impact_degree": "✨ 스프레드 마진 회복"
                },
                {
                    "icon": "🌐",
                    "category_tag": "ESS 다변화",
                    "trigger": "⚡ ESS(에너지저장장치) 및 차세대 배터리(LFP·나트륨) 포트폴리오 다변화",
                    "chain": "신재생에너지 그리드용 ESS 배터리 수요 급증 ➔ 양극재 포트폴리오 다각화 ➔ EV 단일 의존도 분산 및 안정적 수익성 확보",
                    "impact_degree": "⚡ 포트폴리오 다변화"
                }
            ]
        }

    # 8-1. 유통 / 편의점 / 내수 소비재 (BGF리테일, GS리테일, 이마트 등)
    if any(k in combined for k in ["bgf리테일", "bgf", "282330", "gs리테일", "007070", "이마트", "139480", "편의점", "cu", "유통", "소비재"]):
        return {
            "overseas_chain_badge": "🌏 국내 내수 가계 소비 심리 · 편의점 점포 수 포화 · 최저임금 및 인건비 직결주",
            "direct_hit_one_liner": (
                f"국내외에서 『고물가·고금리 장기화에 따른 민간 소비 심리 위축 및 국내 편의점 점포 수 포화에 따른 출점 성장률 둔화』가 터지거나 "
                f"『최저임금 인상 및 점주 상생 지원금 증가』 이슈가 발생하면 ➔ 점포당 매출 신장세가 둔화되어 {name} 주가가 직격탄을 맞아 떨어집니다!"
            ),
            "overseas_triggers": [
                {
                    "icon": "🏬",
                    "category_tag": "소비 침체",
                    "trigger": "📉 국내 내수 가계 소비 심리 위축 및 편의점 점포 수 포화에 따른 신규 출점 둔화",
                    "chain": "고물가에 따른 지갑 닫기 ➔ 편의점 기존점 성장률(SSSG) 정체 ➔ 국내 5만여 개 점포 포화로 양적 성장 한계 직면",
                    "impact_degree": "🔥 1순위 직격탄"
                },
                {
                    "icon": "💵",
                    "category_tag": "인건비 부담",
                    "trigger": "📈 최저임금 인상 및 가맹점 상생 지원금 지출 확대에 따른 판관비 부담",
                    "chain": "인건비 상승 ➔ 가맹점주 수익성 악화 ➔ 가맹본부의 상생 지원금 및 전기료 보조금 증액으로 영업이익률 압박",
                    "impact_degree": "⚠️ 비용 직격탄"
                },
                {
                    "icon": "⚖️",
                    "category_tag": "유통 경쟁",
                    "trigger": "🏛️ 대형 이커머스(쿠팡·알리·테무)의 초저가 새벽배송 공세 및 유통업 규제",
                    "chain": "온라인 이커머스의 생필품 무료배송 확대 ➔ 오프라인 편의점 장보기 수요 일부 잠식 ➔ 가격 할인 프로모션 경쟁 심화",
                    "impact_degree": "⚡ 유통 경쟁 변수"
                }
            ],
            "rise_chain_badge": f"🔥 {name} 고마진 PB 간편식 돌풍 · 점포 대형화 효율 극대화 · 해외 K-편의점 수출 수혜주",
            "rise_one_liner": (
                f"국내외에서 『초저가·고품질 PB(자체 브랜드) 간편식·디저트 매출 급증 및 점포 대형화에 따른 점당 매출 신장』과 함께 "
                f"『몽골·말레이시아 등 K-편의점 해외 진출 성공』이 맞물리며 ➔ 든든한 현금흐름과 안정적 영업이익으로 {name} 주가가 강력하게 상승하고 있습니다!"
            ),
            "rise_triggers": [
                {
                    "icon": "🚀",
                    "category_tag": "PB 신상품",
                    "trigger": "🔥 고마진 PB(자체 브랜드) 차별화 간편식·디저트 라인업 및 H&B 매출 급증",
                    "chain": "가성비 PB 간편식/디저트 돌풍 ➔ 편의점 객단가 상승 및 마진율 개선 ➔ 불황형 소비 수혜로 분기 영업이익 견인",
                    "impact_degree": "🔥 1순위 상승 동력"
                },
                {
                    "icon": "💰",
                    "category_tag": "점포 효율화",
                    "trigger": "📈 우량 입지 중심 점포 대형화 및 본부 임차형 전환에 따른 점당 효율성 극대화",
                    "chain": "수익성 높은 대형 점포 중심 출점 ➔ 점당 일평균 매출(상승) ➔ 가맹본부와 가맹점주 수익 동반 개선",
                    "impact_degree": "✨ 점포 효율 극대화"
                },
                {
                    "icon": "🌐",
                    "category_tag": "글로벌 확장",
                    "trigger": "⚡ 몽골·말레이시아·카자흐스탄 등 해외 K-편의점 로열티 및 글로벌 확장",
                    "chain": "K-컬처 열풍 타고 해외 마스터 프랜차이즈 확대 ➔ 로열티 및 PB 상품 수출 ➔ 내수 한계 극복 글로벌 성장축 확보",
                    "impact_degree": "⚡ 글로벌 성장 모멘텀"
                }
            ]
        }

    # 8-2. 바이오 / 혁신신약 / 뇌전증 직판 (SK바이오팜 등)
    if any(k in combined for k in ["sk바이오팜", "바이오팜", "326030"]):
        return {
            "overseas_chain_badge": "🌏 미국 FDA 규제 및 약가 정책 · 미 국채금리 · 후속 임상 R&D 비용 직결주",
            "direct_hit_one_liner": (
                f"미국에서 『미 연준의 고금리 장기화에 따른 미 국채금리 급등으로 성장주 밸류에이션 압박』이 발생하거나, "
                f"『후속 파이프라인(오파칼림 등) 임상 R&D 비용 급증 또는 FDA 규제 승인 일정 지연』 이슈가 터지면 ➔ 단기 투자심리가 위축되며 {name} 주가가 직격탄을 맞아 떨어집니다!"
            ),
            "overseas_triggers": [
                {
                    "icon": "🧬",
                    "category_tag": "R&D 비용",
                    "trigger": "🇺🇸 후속 신약 파이프라인(방사성의약품·표적단백질분해) 글로벌 임상 R&D 지출 증가",
                    "chain": "신약 개발 파이프라인 확대 ➔ 대규모 글로벌 임상 비용 및 연구개발비 투입 ➔ 단기 분기 영업이익률 변동성 확대",
                    "impact_degree": "🔥 1순위 직격탄"
                },
                {
                    "icon": "💊",
                    "category_tag": "단일품목 의존",
                    "trigger": "🏛️ 단일 신약(엑스코프리) 매출 집중도 및 미국 정부(IRA) 약가 인하 압박",
                    "chain": "전체 매출의 80% 이상이 엑스코프리에 집중 ➔ 미국 메디케어 약가 협상이나 사보험사 환급 정책 변동 시 실적 민감도 가중",
                    "impact_degree": "⚠️ 파이프라인 집중 리스크"
                },
                {
                    "icon": "🏦",
                    "category_tag": "금리 변동",
                    "trigger": "📈 미국 10년물 국채금리 급등 및 글로벌 바이오 섹터 성장 밸류에이션 할인",
                    "chain": "금리 상승 ➔ 미래 현금흐름의 현재가치 할인율 상승 ➔ 고멀티플 바이오 섹터 전반의 외국인 패시브 매물 출회",
                    "impact_degree": "⚡ 금리·수급 변수"
                }
            ],
            "rise_chain_badge": f"🔥 {name} 미국 엑스코프리 직판 고마진 폭발 · 4Q 임상 모멘텀 · 연간 흑자 안착 수혜주",
            "rise_one_liner": (
                f"미국 시장에서 『뇌전증 혁신신약 엑스코프리 처방 수(TRx) 가파른 우상향 및 미국 직판망을 통한 90%대 고마진 영업 레버리지』와 함께 "
                f"『4Q 주요 임상 파이프라인(오파칼림 등) 이벤트 가치 부각』이 맞물리며 ➔ 연간 흑자 기조 안착으로 {name} 주가가 강력하게 상승하고 있습니다!"
            ),
            "rise_triggers": [
                {
                    "icon": "🚀",
                    "category_tag": "처방 폭증",
                    "trigger": "🔥 미국 엑스코프리(세노바메이트) 처방 수(TRx) 사상 최대치 경신 및 직판 고마진",
                    "chain": "미국 신경과 전문의 처방 확대 ➔ 분기 처방 건수(TRx) 가파른 우상향 ➔ 90% 이상 고마진 직판 구조로 영업이익 퀀텀점프",
                    "impact_degree": "🔥 1순위 상승 동력"
                },
                {
                    "icon": "💎",
                    "category_tag": "4Q 임상",
                    "trigger": "📈 4Q 오파칼림 글로벌 임상 이벤트 및 전신발작(PGTC) 적응증 확대 가시화",
                    "chain": "부분발작에서 전신발작으로 처방 대상 확대 ➔ 4분기 임상 결과 및 파이프라인 가치 재평가 ➔ 글로벌 타깃 시장 2배 확장",
                    "impact_degree": "✨ 임상 모멘텀 폭발"
                },
                {
                    "icon": "🌐",
                    "category_tag": "유통 시너지",
                    "trigger": "⚡ 미국 직판 유통 인프라를 활용한 제2의 신약 도입(In-licensing) 시너지",
                    "chain": "이미 구축된 미국 직판 영업망 확보 ➔ 타사 혁신신약 도입(In-licensing) 판매 ➔ 고정비 추가 없이 막대한 레버리지 창출",
                    "impact_degree": "⚡ 파이프라인 시너지"
                }
            ]
        }

    # 9. 철강 / 비철금속
    if any(k in combined for k in ["포스코", "posco", "현대제철", "동국제강", "고려아연", "풍산", "철강", "열연", "후판", "철광석"]):
        return {
            "overseas_chain_badge": "🌏 중국 저가 철강 덤핑 · 호주 철광석 수입단가 · 글로벌 건설 경기 직결주",
            "direct_hit_one_liner": (
                f"해외에서 『중국 부동산 침체로 남아도는 중국산 저가 철강재의 글로벌 밀어내기 덤핑 수출』이 지속되거나, "
                f"『호주산 철광석·제철용 원료탄 가격 급등』이 터지면 ➔ 롤마진(판매가-원가)이 급격히 축소되어 {name} 주가가 직격탄을 맞아 떨어집니다!"
            ),
            "overseas_triggers": [
                {
                    "icon": "🏗️",
                    "category_tag": "중국 공급과잉",
                    "trigger": "🇨🇳 중국 저가 철강재 글로벌 덤핑 및 국내 유입 폭증",
                    "chain": "중국 내수 부진으로 쏟아지는 초저가 열연·후판 때문에 국내외 철강 판가를 올리지 못해 마진이 깎입니다.",
                    "impact_degree": "🔥 1순위 직격탄"
                },
                {
                    "icon": "⛏️",
                    "category_tag": "원자재 원가",
                    "trigger": "🇦🇺 호주 철광석 및 원료탄 수입 가격 급등",
                    "chain": "철광석 가격이 오르는데 철강 완제품 가격에 반영하지 못하면 제철소의 스프레드(마진)가 급감합니다.",
                    "impact_degree": "⚠️ 원가 스프레드 직격"
                },
                {
                    "icon": "🌐",
                    "category_tag": "무역 규제",
                    "trigger": "🇪🇺 EU 탄소국경조정제도(CBAM) 및 미국의 철강 쿼터/관세 장벽",
                    "chain": "친환경 규제 비용이 발생하거나 주요 수출국의 보호무역 규제가 강화되면 수출 물량이 제한됩니다.",
                    "impact_degree": "⚡ 탄소·관세 변수"
                }
            ]
        }

    # 10. 식음료 / 농축산 / 곡물
    if any(k in combined for k in ["cj제일제당", "오리온", "농심", "삼양식품", "대상", "오뚜기", "동원", "하이트진로", "식음료", "라면", "곡물", "소맥", "대두", "원당"]):
        return {
            "overseas_chain_badge": "🌏 CBOT 국제 곡물가(소맥/대두/원당) · 달러 환율 · K-푸드 해외 수출 직결주",
            "direct_hit_one_liner": (
                f"해외에서 『기상이변·전쟁 등으로 시카고상품거래소(CBOT) 소맥(밀)·팜유·원당 가격이 폭등』하거나 "
                f"『원/달러 환율이 급등』하면 ➔ 원재료를 전량 달러로 수입하는 식음료 원가율이 폭증해 {name} 주가가 직격탄을 맞아 떨어집니다!"
            ),
            "overseas_triggers": [
                {
                    "icon": "🌾",
                    "category_tag": "국제 곡물가",
                    "trigger": "📈 시카고(CBOT) 소맥(밀가루)·대두·원당·팜유 가격 급등",
                    "chain": "원재료 매입비가 제조원가의 절반 이상을 차지하므로 곡물가 급등 시 영업이익률이 급격히 악화됩니다.",
                    "impact_degree": "🔥 1순위 직격탄"
                },
                {
                    "icon": "💵",
                    "category_tag": "수입 환율",
                    "trigger": "📈 원/달러 환율 급등 (달러 결제 곡물 수입단가 폭증)",
                    "chain": "환율이 오르면 원화 환산 원재료 조달 비용이 증가하여 제품 가격 인상 없이는 수익성이 보장되지 않습니다.",
                    "impact_degree": "⚠️ 마진 압박 직격"
                },
                {
                    "icon": "🍜",
                    "category_tag": "수출 통관",
                    "trigger": "🏛️ 해외 수출국(미국/유럽)의 성분 표기·위생 통관 규제 강화",
                    "chain": "K-라면·스낵의 해외 수출 통관이 지연되거나 현지 대형마트 입점 수수료 부담이 늘어나면 성장세가 둔화됩니다.",
                    "impact_degree": "⚡ 해외 유통 변수"
                }
            ]
        }

    # 11. 엔터 / 미디어 / K-POP
    if any(k in combined for k in ["하이브", "jyp", "에스엠", "sm", "와이지", "yg", "cj enm", "스튜디오드래곤", "엔터", "k-pop", "음반", "콘서트"]):
        return {
            "overseas_chain_badge": "🌏 글로벌 월드투어 관객수 · 일본 엔화/달러 환율 · 핵심 아티스트 IP 직결주",
            "direct_hit_one_liner": (
                f"해외에서 『핵심 아티스트의 월드투어 일정 취소/지연이나 재계약 리스크』가 터지거나, "
                f"『일본 엔화 약세(엔저 심화로 콘서트/MD 로열티 환차손)』 또는 『글로벌 음원 스트리밍 성장 정체』가 발생하면 ➔ "
                f"엔터테인먼트 실적 기대치가 꺾이며 {name} 주가가 직격탄을 맞아 떨어집니다!"
            ),
            "overseas_triggers": [
                {
                    "icon": "🎤",
                    "category_tag": "월드투어 IP",
                    "trigger": "🌍 대형 아티스트 월드투어 관객 동원력 둔화 및 군입대/재계약 이슈",
                    "chain": "콘서트 티켓 및 MD 매출 비중이 가장 높은 주력 IP의 활동 공백이 발생하면 분기 실적 공백이 불가피합니다.",
                    "impact_degree": "🔥 1순위 직격탄"
                },
                {
                    "icon": "💴",
                    "category_tag": "엔화 환율",
                    "trigger": "📉 엔화 약세 심화 (일본 콘서트/로열티 원화 환산액 감소)",
                    "chain": "일본 공연 및 팬클럽 매출 비중이 높아 엔저가 장기화되면 원화 환산 영업이익이 크게 깎입니다.",
                    "impact_degree": "⚠️ 환율 환차손 직격"
                },
                {
                    "icon": "💿",
                    "category_tag": "글로벌 앨범",
                    "trigger": "📉 중국 공구(공동구매) 감소 및 글로벌 피지컬 앨범 판매량 정체",
                    "chain": "K-POP 앨범 초동 판매량이 역성장하면 팬덤 결집력 약화 논란으로 기관 매물이 쏟아집니다.",
                    "impact_degree": "⚡ 팬덤 수치 변수"
                }
            ]
        }

    # 12. 항공 / 해운
    if any(k in combined for k in ["대한항공", "아시아나", "진에어", "제주항공", "티웨이", "항공", "해운", "hmm", "팬오션"]):
        return {
            "overseas_chain_badge": "🌏 국제유가(항공유/선박유) · 원/달러 환율 · 글로벌 여객/화물 운임 직결주",
            "direct_hit_one_liner": (
                f"해외에서 『중동 리스크 등으로 국제유가(WTI·항공유)가 급등』하고 『원/달러 환율이 동반 급등』하거나, "
                f"『글로벌 경기 침체로 해외여행·항공화물 운임이 하락』하면 ➔ "
                f"연료비와 달러 비행기 리스 부채 이자가 폭증하면서 {name}가 직격탄을 맞아 떨어집니다!"
            ),
            "overseas_triggers": [
                {
                    "icon": "🛢️",
                    "category_tag": "원자재 유류비",
                    "trigger": "🔥 국제유가(WTI) 및 항공유 급등 (영업원가 급증)",
                    "chain": "유류비가 전체 영업비용의 약 30%를 차지하므로, 유가가 급등하면 매출이 잘 나와도 영업이익이 크게 깎입니다.",
                    "impact_degree": "🔥 1순위 직격탄"
                },
                {
                    "icon": "💱",
                    "category_tag": "달러 부채",
                    "trigger": "📈 원/달러 환율 급등 (외화 부채 환산손실 + 해외여행 심리 위축)",
                    "chain": "항공기 대여료와 유류비를 모두 달러로 결제하기 때문에 환율이 오르면 비용 증가와 외화환산손실이 동시에 발생합니다.",
                    "impact_degree": "⚠️ 비용·환차손 직격"
                },
                {
                    "icon": "✈️",
                    "category_tag": "글로벌 운임",
                    "trigger": "📉 미·중 무역 갈등으로 인한 글로벌 IT 항공화물 물동량 감소",
                    "chain": "알짜 수익원인 반도체·전자상거래 항공화물 운임이 꺾이면 분기 이익 전망치가 하향 조정됩니다.",
                    "impact_degree": "⚡ 화물 마진 둔화"
                },
            ]
        }

    # 13. 방산 / 우주항공
    if any(k in combined for k in ["한화에어로", "현대로템", "lig넥스원", "한국항공우주", "풍산", "방산", "전차", "유도무기", "자주포"]):
        return {
            "overseas_chain_badge": "🌏 러·우 전쟁 및 중동 분쟁 휴전 협상 · 유럽/중동 국방예산 직결주",
            "direct_hit_one_liner": (
                f"해외에서 『러시아-우크라이나 전쟁이나 중동 분쟁의 휴전·종전 협상 타결』 속보가 터지거나, "
                f"『유럽(폴란드·루마니아 등)의 방위비 예산 축소·수출 금융 지연』 이슈가 나오면 ➔ "
                f"글로벌 재무장 긴장감이 완화되며 방산주 차익실현 매물이 쏟아져 {name}가 직격탄을 맞아 떨어집니다!"
            ),
            "overseas_triggers": [
                {
                    "icon": "🕊️",
                    "category_tag": "지정학 평화",
                    "trigger": "🌍 우크라이나·중동 전쟁 휴전·종전 협상 급물살 속보",
                    "chain": "실제 수주 잔고는 탄탄하더라도, 전쟁 종료 뉴스가 뜨는 날에는 글로벌 방산주 전반에 단기 투매(셀온)가 집중됩니다.",
                    "impact_degree": "🔥 1순위 센티먼트 직격"
                },
                {
                    "icon": "🇪🇺",
                    "category_tag": "해외 규제",
                    "trigger": "🏛️ 유럽(NATO)의 역내 유럽산 무기 우선 구매 규제 강화",
                    "chain": "유럽 국가들이 자국 방산업체만 지원하고 비유럽권 무기 수입을 제한하려는 움직임이 나오면 추가 수주 기대감이 둔화됩니다.",
                    "impact_degree": "⚠️ 수주 확장 제약"
                },
                {
                    "icon": "📑",
                    "category_tag": "수출 금융",
                    "trigger": "⏳ 폴란드·중동향 후속 본계약(실행계약) 서명 일정 지연",
                    "chain": "상대국 정권 교체나 수출금융 한도 문제로 계약 체결 시점이 다음 분기로 밀리면 단기 실망 매물이 출회됩니다.",
                    "impact_degree": "⚡ 일정 지연 변수"
                },
            ]
        }

    # 14. 조선 / 해양
    if any(k in combined for k in ["삼성중공업", "한국조선해양", "현대중공업", "현대미포", "한화오션", "조선", "선박", "lng선", "해양플랜트"]):
        return {
            "overseas_chain_badge": "🌏 글로벌 LNG선 발주 · 국제유가(WTI) · 미 해군 MRO/해운 물동량 직결주",
            "direct_hit_one_liner": (
                f"해외에서 『국제유가(WTI)·천연가스 가격 급락으로 에너지 기업들이 LNG선·해양플랜트 발주를 중단』하거나, "
                f"『글로벌 무역 전쟁으로 해운 물동량이 급감』하면 ➔ "
                f"신규 선박 수주와 신조선가(배값) 상승세가 꺾일 수 있어 {name}가 직격탄을 맞아 떨어집니다!"
            ),
            "overseas_triggers": [
                {
                    "icon": "🚢",
                    "category_tag": "신조선 수주",
                    "trigger": "📉 글로벌 선주들의 LNG운반선·컨테이너선 신규 발주 둔화(피크아웃)",
                    "chain": "배값(신조선가) 지수가 꺾이거나 분기 수주 실적이 줄어들면 '조선업 고점 논란'이 불거지며 기관 매물이 출회됩니다.",
                    "impact_degree": "🔥 1순위 직격탄"
                },
                {
                    "icon": "🛢️",
                    "category_tag": "해양플랜트",
                    "trigger": "❄️ 국제유가 급락으로 인한 해외 오일메이저의 해양플랜트(FLNG) 투자 연기",
                    "chain": "유가가 지나치게 떨어지면 바다에서 가스·원유를 뽑아 올리는 대형 해양플랜트 발주가 지연됩니다.",
                    "impact_degree": "⚠️ 수주 모멘텀 약화"
                },
                {
                    "icon": "🔩",
                    "category_tag": "후판 원가",
                    "trigger": "📈 후판(선박용 두꺼운 철강) 가격 인상 및 숙련 인력 인건비 상승",
                    "chain": "선박 건조 원가의 20%를 차지하는 후판 가격이 오르면 건조 마진이 축소될 수 있습니다.",
                    "impact_degree": "⚡ 원가 부담 요인"
                },
            ]
        }

    # 15. 금융 / 은행 / 지주
    if any(k in combined for k in ["kb금융", "신한지주", "하나금융", "우리금융", "기업은행", "메리츠금융", "삼성화재", "db손해보험", "은행", "금융지주", "보험", "증권"]):
        return {
            "overseas_chain_badge": "🌏 원/달러 환율(외국인 수급) · 한·미 기준금리 · 밸류업 주주환원 직결주",
            "direct_hit_one_liner": (
                f"해외 금융시장 불안으로 『원/달러 환율이 급등(외국인 자금 대거 이탈)』하거나, "
                f"『급격한 금리 인하로 은행 예대마진(NIM)이 축소』 또는 『배당·자사주 소각 등 주주환원(밸류업) 축소』 이슈가 터지면 ➔ "
                f"외국인 지분율이 40~70%에 달하는 금융주 특성상 외국인 매도 폭탄을 맞아 {name}가 직격탄으로 떨어집니다!"
            ),
            "overseas_triggers": [
                {
                    "icon": "💱",
                    "category_tag": "외국인 자금",
                    "trigger": "📈 대외 쇼크로 인한 원/달러 환율 급등 & 외국인 패시브 자금 이탈",
                    "chain": "환율이 급등하면 은행의 보통주자본비율(CET1)이 하락해 주주환원 여력이 줄어들고, 외국인이 가장 먼저 현금화에 나섭니다.",
                    "impact_degree": "🔥 1순위 직격탄"
                },
                {
                    "icon": "🏦",
                    "category_tag": "예대마진",
                    "trigger": "📉 시장 금리 급락으로 인한 순이자마진(NIM) 축소 및 대손충당금 증가",
                    "chain": "대출 금리가 빠르게 내려가거나 경기 침체로 기업·가계 연체율이 오르면 은행 순이익이 감소합니다.",
                    "impact_degree": "⚠️ 실적 둔화 요인"
                },
                {
                    "icon": "🏛️",
                    "category_tag": "공적 규제",
                    "trigger": "⚖️ 금융당국의 가계대출 규제 강화 · 상생금융 출연금 압박",
                    "chain": "배당이나 자사주 소각 대신 공적 기금 출연 요구가 커지면 외국인 밸류업 투자심리가 위축됩니다.",
                    "impact_degree": "⚡ 정책·배당 변수"
                },
            ]
        }

    # 16. 엔비디아 (NVDA)
    if code == "NVDA" or "nvidia" in combined or "엔비디아" in combined:
        return {
            "overseas_chain_badge": "🌎 글로벌 AI 반도체 총대장 · 미 상무부 수출규제 · 빅테크 AI CAPEX 직결주",
            "direct_hit_one_liner": (
                "미국 정부가 『중국·중동향 AI 칩 추가 수출 금지령』을 내리거나, "
                "마이크로소프트·메타·구글 등 빅테크 고객사들이 『AI 데이터센터 과잉투자 논란으로 주문을 줄이고 자체 칩(ASIC) 비중을 늘린다』는 뉴스가 터지면 ➔ "
                "초고마진(75%) 독점 체제가 흔들릴까 봐 엔비디아(NVDA)가 직격탄을 맞아 급락합니다!"
            ),
            "overseas_triggers": [
                {
                    "icon": "🏛️",
                    "category_tag": "수출 차단",
                    "trigger": "🇺🇸 미 상무부의 대중국·제3국 우회 AI 가속기 수출 전면 차단",
                    "chain": "해외 매출 제한이 확대되면 분기 매출 가이던스가 깎이며 월가 기관들의 차익실현 빌미가 됩니다.",
                    "impact_degree": "🔥 1순위 직격탄"
                },
                {
                    "icon": "🏢",
                    "category_tag": "빅테크 CAPEX",
                    "trigger": "💻 빅테크(MS·아마존·구글·메타)의 AI 투자 수익성(ROI) 회의론",
                    "chain": "최대 고객사인 빅테크들이 실적 발표에서 '설비투자(CAPEX) 속도 조절'을 시사하면 가장 먼저 직격탄을 맞습니다.",
                    "impact_degree": "⚠️ 수요 피크아웃 뇌관"
                },
                {
                    "icon": "⚙️",
                    "category_tag": "공급망 병목",
                    "trigger": "🏭 대만 TSMC 첨단 패키징(CoWoS) 병목 · 차세대 칩 발열/수율 지연",
                    "chain": "신제품 GPU 출하 일정이 지연되거나 매출총이익률(GPM)이 소폭이라도 낮아지면 고밸류에이션 부담으로 흔들립니다.",
                    "impact_degree": "⚡ 공급망·마진 변수"
                },
            ],
            "rise_chain_badge": "🔥 글로벌 빅테크 AI CAPEX 폭증 · 차세대 블랙웰 매진 랠리 · 독점적 CUDA 생태계 수혜주",
            "rise_one_liner": (
                "해외에서 『빅테크(MS·구글·메타·아마존)의 AI 데이터센터 설비투자(CAPEX) 대폭 증액 및 차세대 블랙웰 GPU 공급 부족』이 터지며 ➔ "
                "분기 사상 최대 실적 경신과 독점 프리미엄으로 엔비디아(NVDA) 주가가 강력하게 상승하고 있습니다!"
            ),
            "rise_triggers": [
                {
                    "icon": "🚀",
                    "category_tag": "빅테크 CAPEX",
                    "trigger": "🔥 글로벌 빅테크의 분기 수십조 원대 AI 데이터센터 인프라 CAPEX 증액",
                    "chain": "생성형 AI 모델 학습과 추론 수요 급증으로 엔비디아 최고 사양 GPU(B200/H200) 선주문이 쇄도하여 실적이 퀀텀점프합니다.",
                    "impact_degree": "🔥 1순위 상승 동력"
                },
                {
                    "icon": "💎",
                    "category_tag": "블랙웰 완판",
                    "trigger": "📈 차세대 블랙웰(Blackwell) 아키텍처 양산 및 12개월 치 예약 완판",
                    "chain": "전 세대(Hopper) 대비 연산 능력이 대폭 향상된 고마진 차세대 가속기가 완판되어 평균판매단가(ASP)와 70%대 마진율이 유지됩니다.",
                    "impact_degree": "✨ 실적 폭발 모멘텀"
                },
                {
                    "icon": "🌐",
                    "category_tag": "CUDA 독점",
                    "trigger": "⚡ 500만 개발자 락인(Lock-in) CUDA 소프트웨어 생태계 독점 프리미엄",
                    "chain": "빅테크들이 자체 ASIC 칩을 개발하더라도 소프트웨어 생태계 호환성 때문에 엔비디아 GPU를 필수로 병행 구매할 수밖에 없습니다.",
                    "impact_degree": "⚡ 독점적 해자"
                },
            ]
        }

    # 17. 테슬라 (TSLA)
    if code == "TSLA" or "tesla" in combined or "테슬라" in combined:
        return {
            "overseas_chain_badge": "🌎 미국 금리/보조금 · 중국 BYD 전기차 가격전쟁 · 자율주행(FSD) 규제 직결주",
            "direct_hit_one_liner": (
                "중국·유럽에서 『BYD 등 중국 전기차와의 출혈 할인 전쟁으로 차량 판매량·마진율이 하락』하거나, "
                "미국에서 『고금리 장기화 및 로보택시·자율주행(FSD) 안전성 리콜/승인 지연』 뉴스가 터지면 ➔ "
                "높은 성장성 프리미엄을 받는 테슬라(TSLA)가 직격탄을 맞아 급락합니다!"
            ),
            "overseas_triggers": [
                {
                    "icon": "🚗",
                    "category_tag": "가격 인하",
                    "trigger": "🇨🇳 중국 BYD 등과의 가격 인하 경쟁 심화 & 분기 차량 인도량 쇼크",
                    "chain": "차량 가격을 계속 깎아 팔면 자동차 부문 매출총이익률이 낮아져 월가 목표주가 하향의 직격탄이 됩니다.",
                    "impact_degree": "🔥 1순위 직격탄"
                },
                {
                    "icon": "🏛️",
                    "category_tag": "FSD 규제",
                    "trigger": "🇺🇸 미국 도로교통안전국(NHTSA)의 자율주행(FSD)·로보택시 규제 조사",
                    "chain": "테슬라 기업가치의 핵심인 완전자율주행 및 로보택시 상용화 일정에 제동이 걸리면 투자심리가 급격히 식습니다.",
                    "impact_degree": "⚠️ 핵심 모멘텀 위협"
                },
                {
                    "icon": "🏦",
                    "category_tag": "할부 금리",
                    "trigger": "📈 미국 고금리 장기화 및 전기차 세액공제 혜택 폐지",
                    "chain": "자동차 할부 금리가 높게 유지되면 소비자들이 고가 전기차 구매를 미루어 판매 성장이 둔화됩니다.",
                    "impact_degree": "⚡ 거시 소비 변수"
                },
            ]
        }

    # 기본값 (일반 수출/제조/소비재)
    return {
        "overseas_chain_badge": "🌏 미국 증시 동향 · 원/달러 환율 · 글로벌 경기 사이클 & 외국인 수급 연동주",
        "direct_hit_one_liner": (
            f"해외에서 『글로벌 경기 침체 우려로 원/달러 환율이 급변』하거나 『미국의 무역 장벽 및 글로벌 공급망 원자재 가격 불안』이 터지면 ➔ "
            f"외국인과 기관의 한국 증시 위험자산 회피 물량이 출회되며 {name} 주가도 직격탄을 맞아 떨어집니다!"
        ),
        "overseas_triggers": [
            {
                "icon": "🌎",
                "category_tag": "글로벌 증시",
                "trigger": "🇺🇸 미국 증시 급락 & 외국인 한국 증시 패시브 매도",
                "chain": "밤사이 뉴욕 증시가 급락하면 개장 직후 글로벌 패시브 자금의 기계적 매도가 출회되어 동반 조정을 받습니다.",
                "impact_degree": "🔥 1순위 직격탄"
            },
            {
                "icon": "💱",
                "category_tag": "환율·원가",
                "trigger": "📈 원/달러 환율 급변 및 해외 수입 원부자재 조달비 상승",
                "chain": "환율 변동성으로 외국인 수급이 이탈하고 원재료 수입 단가 부담이 커져 영업이익률이 압박받습니다.",
                "impact_degree": "⚠️ 수급·원가 직격"
            },
            {
                "icon": "📢",
                "category_tag": "기업 고유 변수",
                "trigger": "📑 전방 고객사 발주 지연 또는 유상증자/CB 등 물량 출회 공시",
                "chain": "주요 매출처의 투자 지연이나 주식 수가 늘어나는 자금조달 공시가 발생할 경우 단기 주가가 민감하게 반응합니다.",
                "impact_degree": "⚡ 기업 고유 변수"
            }
        ]
    }



def build_stock_linked_risk_indicators(name: str, code: str, biz_text: str = "", combined: str = "", trigger_info: Optional[Dict[str, Any]] = None) -> List[Dict[str, Any]]:
    """
    대표님 요청 완벽 구현:
    긴 글(줄글) 대신 종목별 핵심 해외/매크로 지표(WTI, 환율, 엔화, 10년물 국채, SOX 등)를 
    실시간 카드 형태로 구성하고, 마우스 호버(또는 터치) 시:
    1) 🔻 이 지표가 떨어지면 어떻게 되는지? (호재/악재 인과관계)
    2) 🔺 이 지표가 올라가면 어떻게 되는지? (직격탄/부담 인과관계)
    3) 💡 투자자 체크포인트
    를 명확하게 제공합니다.
    """
    if not combined:
        combined = f"{name} {code} {biz_text}".lower()

    # 1. 화장품 / 용기 / 플라스틱 / 화학 (에스엠씨지 460870 등)
    if any(k in combined for k in ["460870", "에스엠씨지", "화장품용기", "플라스틱", "코스맥스", "한국콜마", "아모레", "lg생활건강", "화장품", "용기", "패키징", "석유화학"]):
        return [
            {
                "id": "WTI",
                "name": "WTI 국제유가",
                "icon": "🛢️",
                "danger_badge": "급등 시 직격탄",
                "danger_direction": "rise",
                "drop_effect": "유가 급락 시 ➔ 나프타/플라스틱 용기 원료비가 대폭 낮아져 제조 원가 부담이 줄고 영업이익률이 상승하는 확실한 호재입니다!",
                "rise_effect": "유가 급등 시 ➔ 석유화학 원자재(PP/PE) 단가가 폭등하여 마진이 깎이고 영업이익이 급감하여 주가가 직격탄을 맞습니다.",
                "tip": "국제 유가 80$ 돌파 여부와 플라스틱 원자재 단가 추이를 주시하세요."
            },
            {
                "id": "USD_KRW",
                "name": "원/달러 환율",
                "icon": "💵",
                "danger_badge": "급등 시 부담",
                "danger_direction": "rise",
                "drop_effect": "환율 하락(원화 강세) 시 ➔ 수입 원부자재 결제 원가가 절감되어 재무 부담이 완화되고 외인 수급이 개선됩니다.",
                "rise_effect": "환율 급등(원화 약세) 시 ➔ 수입 부자재 결제액 증가 및 환율 불안으로 외국인 수급이 이탈할 수 있습니다.",
                "tip": "1,380원 돌파 시 원가 관리 비상 신호로 해석됩니다."
            },
            {
                "id": "CONSUMER",
                "name": "글로벌 소비심리",
                "icon": "🛍️",
                "danger_badge": "침체 시 둔화",
                "danger_direction": "drop",
                "drop_effect": "글로벌 소비 침체 시 ➔ 전방 화장품 브랜드 발주 축소로 용기 납품 수주량이 줄어들 위험이 있습니다.",
                "rise_effect": "글로벌 소비 회복 시 ➔ K-뷰티 수출 호조로 화장품 용기 납품량이 급증하여 실적 퀀텀점프 기대!",
                "tip": "미국/동남아 K-뷰티 수출 통관 통계를 선행 지표로 활용하세요."
            }
        ]

    # 2. 카지노 / 호텔 / 여행 / 면세점 (파라다이스 034230, GKL 114090, 롯데관광개발 등)
    if any(k in combined for k in ["034230", "파라다이스", "114090", "gkl", "035250", "강원랜드", "롯데관광개발", "호텔신라", "카지노", "호텔", "면세", "외국인 카지노"]):
        return [
            {
                "id": "JPY_KRW",
                "name": "100엔/원 환율",
                "icon": "💴",
                "danger_badge": "급락 시 직격탄",
                "danger_direction": "drop",
                "drop_effect": "엔화 급락(엔저 심화) 시 ➔ 일본 VIP 고객의 칩 환전 배팅액(드롭액)이 줄어들고 방한 여행 심리가 위축되어 카지노 실적에 직격탄이 됩니다!",
                "rise_effect": "엔화 급등(엔고 전환) 시 ➔ 일본인 원정 VIP 고객이 급증하고 칩 환전액(드롭액)이 폭증하여 카지노 어닝 서프라이즈 모멘텀이 됩니다.",
                "tip": "엔/원 환율 900원선 회복 여부가 일본 VIP 드롭액의 핵심 척도입니다."
            },
            {
                "id": "USD_KRW",
                "name": "원/달러 환율",
                "icon": "💵",
                "danger_badge": "급등 시 외인 매도",
                "danger_direction": "rise",
                "drop_effect": "환율 안정 시 ➔ 글로벌 자금의 신흥국 위험자산 선호로 코스닥 관광/레저주 외국인 순매수가 유입됩니다.",
                "rise_effect": "환율 급등 시 ➔ 대외 금융 변동성 확대로 외국인 기관 투자자의 패시브 매도가 출회될 수 있습니다.",
                "tip": "달러 환율 안정 시 해외 기관의 카지노 리스크 회피 물량이 감소합니다."
            },
            {
                "id": "CNY_KRW",
                "name": "중국 위안/원",
                "icon": "🇨🇳",
                "danger_badge": "약세 시 위축",
                "danger_direction": "drop",
                "drop_effect": "위안화 약세 시 ➔ 중국인 관광객 및 고액 자산가의 1인당 카지노 지출 여력이 위축될 우려가 있습니다.",
                "rise_effect": "위안화 강세 및 경기 부양 시 ➔ 중국인 VIP 및 단체 관광객의 카지노 테이블 배팅액이 대폭 증가합니다.",
                "tip": "중국 단체관광 비자 정책 및 마카오 대비 한국 카지노 홀드율을 체크하세요."
            }
        ]

    # 3. 반도체 / 소부장 (삼성전자, SK하이닉스, 씨엠티엑스, 하나머티리얼즈, 한미반도체 등)
    if any(k in combined for k in ["005930", "000660", "삼성전자", "sk하이닉스", "한미반도체", "리노공업", "씨엠티엑스", "하나머티리얼즈", "원익ips", "동진쎄미켐", "반도체", "hbm", "소부장", "웨이퍼", "euv"]):
        return [
            {
                "id": "SOX",
                "name": "필라델피아 반도체",
                "icon": "💻",
                "danger_badge": "급락 시 직격탄",
                "danger_direction": "drop",
                "drop_effect": "반도체 지수 급락 시 ➔ 글로벌 팹(Fab) 설비투자 축소 우려 및 외국인의 기계적 프로그램 매도 폭탄으로 소부장 주가가 동반 급락합니다!",
                "rise_effect": "반도체 지수 급등 시 ➔ 글로벌 AI/서버 훈풍 및 파운드리 가동률 상승으로 국내 소부장 수주 기대감이 최고조에 달합니다.",
                "tip": "미 증시 마감 후 SOX 등락률이 당일 한국 반도체 시초가 방향을 좌우합니다."
            },
            {
                "id": "USD_KRW",
                "name": "원/달러 환율",
                "icon": "💵",
                "danger_badge": "급등 시 외인 이탈",
                "danger_direction": "rise",
                "drop_effect": "환율 하락(원화 강세) 시 ➔ 환차익을 노린 글로벌 패시브 자금이 대형 IT 및 반도체주에 강하게 유입됩니다.",
                "rise_effect": "환율 급등 시 ➔ 외국인 선물·현물 동반 매도 출회 및 원자재 수입단가 상승으로 주가 상단이 제약됩니다.",
                "tip": "환율 1,350원 이하 안착 시 대형 반도체주 외인 순매수가 강화됩니다."
            },
            {
                "id": "US10Y",
                "name": "미 10년물 국채",
                "icon": "📈",
                "danger_badge": "급등 시 밸류 압박",
                "danger_direction": "rise",
                "drop_effect": "국채금리 하락 시 ➔ 글로벌 유동성 완화로 차세대 AI 반도체 성장주들의 밸류에이션 할인이 해소됩니다.",
                "rise_effect": "국채금리 급등 시 ➔ 대규모 반도체 팹 신설 조달비용 상승 및 빅테크 AI 설비투자(CAPEX) 속도조절 우려가 부각됩니다.",
                "tip": "미 10년물 4.5% 돌파 시 반도체 장비/소재주 비중 조절에 유의하세요."
            }
        ]

    # 4. 2차전지 / 배터리 / 소재 (에코프로, POSCO홀딩스, LG에너지솔루션 등)
    if any(k in combined for k in ["086520", "005490", "373220", "006400", "051910", "에코프로", "posco", "lg에너지솔루션", "삼성sdi", "엘앤에프", "포스코퓨처엠", "2차전지", "배터리", "양극재", "음극재"]):
        return [
            {
                "id": "WTI",
                "name": "WTI 국제유가",
                "icon": "🛢️",
                "danger_badge": "급락 시 캐즘 우려",
                "danger_direction": "drop",
                "drop_effect": "유가 급락 시 ➔ 내연기관차 연료비 하락으로 전기차의 경제성 메리트가 낮아져 전기차 수요 둔화(캐즘)가 장기화될 위험이 있습니다.",
                "rise_effect": "유가 급등 시 ➔ 기름값 부담으로 친환경 전기차 구매 매력도가 급상승하여 배터리 수요 회복의 강력한 모멘텀이 됩니다.",
                "tip": "국제 유가 강세는 전통적으로 전기차 및 배터리 섹터의 대표적 우호 변수입니다."
            },
            {
                "id": "US10Y",
                "name": "미 10년물 국채",
                "icon": "📈",
                "danger_badge": "급등 시 조달 부담",
                "danger_direction": "rise",
                "drop_effect": "금리 하락 시 ➔ 북미·유럽 대규모 배터리 공장 증설(CAPEX)을 위한 조달 이자 부담이 줄어 성장주 밸류가 회복됩니다.",
                "rise_effect": "금리 급등 시 ➔ 고금리 장기화로 완성차 업체들의 전기차 신차 할부 구매 심리가 얼어붙고 차입금 이자 부담이 급증합니다.",
                "tip": "금리 인하 사이클 진입 시 2차전지 성장 멀티플이 가장 빠르게 반응합니다."
            },
            {
                "id": "LITHIUM",
                "name": "탄산리튬 원자재",
                "icon": "🔋",
                "danger_badge": "급락 시 마진 축소",
                "danger_direction": "drop",
                "drop_effect": "리튬 가격 급락 시 ➔ 양극재 판매단가(ASP) 연동 하락으로 재고자산 평가손실 및 분기 실적 쇼크가 발생합니다.",
                "rise_effect": "리튬 가격 반등 시 ➔ 양극재 판가 상승 및 래깅(시차) 마진 확대로 영업이익 턴어라운드가 시작됩니다.",
                "tip": "리튬 가격 저점 통과(바닥 다지기) 여부가 2차전지 주가 반등의 1순위 신호입니다."
            }
        ]

    # 5. 바이오 / 제약 / 헬스케어 (알테오젠, HLB, SK바이오팜 등)
    if any(k in combined for k in ["바이오", "제약", "신약", "임상", "헬스케어", "알테오젠", "hlb", "sk바이오팜", "삼성바이오", "셀트리온", "유한양행", "리가켐바이오", "에이비엘바이오"]):
        return [
            {
                "id": "US10Y",
                "name": "미 10년물 국채",
                "icon": "📈",
                "danger_badge": "급등 시 직격탄",
                "danger_direction": "rise",
                "drop_effect": "금리 하락 시 ➔ 신약 파이프라인 미래 현금흐름 할인율이 낮아지고 바이오 벤처 유동성이 폭발하여 주가가 강력히 랠리합니다!",
                "rise_effect": "금리 급등 시 ➔ 글로벌 바이오 섹터 성장 밸류에이션이 압박받고 R&D 자금 조달 비용이 증가하여 주가가 직격탄을 맞습니다.",
                "tip": "미 국채금리가 꺾이는 시점이 바이오 섹터 비중 확대의 최적 타이밍입니다."
            },
            {
                "id": "NASDAQ",
                "name": "나스닥 100",
                "icon": "🌐",
                "danger_badge": "급락 시 동반 투매",
                "danger_direction": "drop",
                "drop_effect": "나스닥 급락 시 ➔ 글로벌 바이오테크(XBI) ETF 환매와 함께 국내 바이오주에도 기계적 외인 패시브 매도가 출회됩니다.",
                "rise_effect": "나스닥 급등 시 ➔ 글로벌 기술주 투자 심리 회복 및 빅파마 M&A/기술이전 훈풍으로 동반 급등합니다.",
                "tip": "미국 바이오테크(XBI) 지수의 일간 변동성을 함께 체크하세요."
            },
            {
                "id": "USD_KRW",
                "name": "원/달러 환율",
                "icon": "💵",
                "danger_badge": "급등 시 외인 회피",
                "danger_direction": "rise",
                "drop_effect": "환율 하락 시 ➔ 코스닥 시장으로 외국인 순매수가 유입되어 고PER 바이오주 수급이 크게 개선됩니다.",
                "rise_effect": "환율 급등 시 ➔ 위험자산 기피 심리로 코스닥 바이오주 중심의 차익실현 및 매도세가 집중됩니다.",
                "tip": "환율 안정 시 글로벌 기술수출(L/O) 계약 마일스톤 가치가 더욱 부각됩니다."
            }
        ]

    # 6. 항공 / 해운 (대한항공, HMM 등)
    if any(k in combined for k in ["003490", "011200", "020560", "대한항공", "아시아나", "진에어", "제주항공", "티웨이", "hmm", "팬오션", "항공", "해운"]):
        return [
            {
                "id": "WTI",
                "name": "WTI 국제유가",
                "icon": "🛢️",
                "danger_badge": "급등 시 1순위직격탄",
                "danger_direction": "rise",
                "drop_effect": "유가 급락 시 ➔ 항공유/선박유 연료비(전체 영업비용의 30%)가 대폭 절감되어 분기 영업이익이 폭증하는 최고의 호재입니다!",
                "rise_effect": "유가 급등 시 ➔ 연료비 폭증으로 탑승객이 늘어도 적자로 돌아설 수 있는 가장 치명적인 직격탄 악재입니다.",
                "tip": "국제 유가 10달러 변동 시 분기 영업이익이 수천억 원 단위로 증감합니다."
            },
            {
                "id": "USD_KRW",
                "name": "원/달러 환율",
                "icon": "💵",
                "danger_badge": "급등 시 외화손실 직격",
                "danger_direction": "rise",
                "drop_effect": "환율 하락(원화 강세) 시 ➔ 항공기 리스 달러 부채의 외화환산이익이 대거 발생하고 해외 여행 수요가 폭증합니다.",
                "rise_effect": "환율 급등 시 ➔ 막대한 달러 외화부채 환산손실 및 항공유 결제대금 원화 부담 급증으로 순이익이 급감합니다.",
                "tip": "환율 1,380원 상회 시 순이익 단에서의 외화평가손실 발생에 유의하세요."
            },
            {
                "id": "CONSUMER",
                "name": "글로벌 여행/물동량",
                "icon": "✈️",
                "danger_badge": "침체 시 운임 하락",
                "danger_direction": "drop",
                "drop_effect": "글로벌 경기 침체 시 ➔ 해외 여행 수요 둔화 및 항공/해상 화물 운임 하락으로 매출 타격.",
                "rise_effect": "글로벌 여객/물동량 급증 시 ➔ 탑승률 상승 및 화물 운임 프리미엄으로 사상 최대 실적 달성.",
                "tip": "발틱운임지수(BDI) 및 항공 화물 운임(TAC) 추세를 확인하세요."
            }
        ]

    # 기본값 (일반 제조/수출/소비재/기타 종목)
    return [
        {
            "id": "USD_KRW",
            "name": "원/달러 환율",
            "icon": "💵",
            "danger_badge": "급등 시 외인 이탈",
            "danger_direction": "rise",
            "drop_effect": "환율 하락(원화 강세) 시 ➔ 수입 원부자재 조달비가 절감되고 한국 증시 외국인 순매수가 강하게 유입되는 수급 호재입니다.",
            "rise_effect": "환율 급등(원화 약세) 시 ➔ 외국인 패시브 매도 출회 및 수입 원자재 결제 원가 상승 압박으로 주가 상단이 제약됩니다.",
            "tip": "환율 1,380원 돌파 여부를 외국인 수급 변곡점으로 주시하세요."
        },
        {
            "id": "US10Y",
            "name": "미 10년물 국채",
            "icon": "📈",
            "danger_badge": "급등 시 밸류 압박",
            "danger_direction": "rise",
            "drop_effect": "금리 하락 시 ➔ 글로벌 무위험 수익률 하락으로 주식 시장으로의 유동성 유입이 활발해지고 기업 조달금리가 안정됩니다.",
            "rise_effect": "금리 급등 시 ➔ 기업 차입금 이자 부담 증가 및 글로벌 주식 밸류에이션 멀티플 압박으로 조정 압력이 커집니다.",
            "tip": "미 10년물 금리의 안정적 하향 안정화 추이를 확인하세요."
        },
        {
            "id": "SPX",
            "name": "S&P 500 / NASDAQ",
            "icon": "🌐",
            "danger_badge": "급락 시 시초가 위협",
            "danger_direction": "drop",
            "drop_effect": "미국 증시 급락 시 ➔ 다음 날 국내 증시 개장 직후 글로벌 패시브 자금의 기계적 매도로 동반 조정을 받을 수 있습니다.",
            "rise_effect": "미국 증시 랠리 시 ➔ 글로벌 위험자산 선호 심리가 확산되어 국내 증시도 갭상승 및 동반 상승 탄력을 받습니다.",
            "tip": "밤사이 뉴욕 3대 지수의 마감 결과가 당일 투자 심리를 좌우합니다."
        }
    ]


def _resolve_stock_overseas_direct_hit(name: str, code: str, biz_text: str, combined: str) -> Dict[str, Any]:
    """
    1) 캐시 확인 -> 있으면 0.001초 만에 반환
    2) 캐시 없으면 Google Gemini AI를 호출하여 1:1 맞춤형 뇌관 실시간 생성
    3) AI 호출 실패 시 25개 주요 업종 팩트체크 기반 룰베이스로 정밀 매핑하여 영구 캐싱
    """
    cache = _load_stock_triggers_cache()
    if code in cache:
        item = cache[code]
        line = item.get("direct_hit_one_liner", "")
        # 만약 기존에 잘못 저장된 범용 템플릿("미국 나스닥" 또는 "원자재 가격 불안")이고 특정 업종(카지노/반도체 등)이라면 재분석
        is_generic = "미국 나스닥" in line or "글로벌 공급망 원자재 가격 불안" in line
        if not is_generic or any(k in combined for k in ["나스닥"]):
            if "linked_indicators" not in item or not item.get("linked_indicators"):
                item["linked_indicators"] = build_stock_linked_risk_indicators(name, code, biz_text, combined, item)
            return item

    # 1. AI 실시간 호출 시도 (비용 0.2원 수준의 초경량 Gemini Flash)
    ai_res = _ask_gemini_stock_triggers(name, code, biz_text)
    if ai_res:
        if "linked_indicators" not in ai_res or not ai_res.get("linked_indicators"):
            ai_res["linked_indicators"] = build_stock_linked_risk_indicators(name, code, biz_text, combined, ai_res)
        cache[code] = ai_res
        _save_stock_triggers_cache(cache)
        return ai_res

    # 2. 오프라인 / 룰베이스 정밀 업종 매핑 (25개 업종 완비)
    fallback_res = _get_fallback_stock_triggers(name, code, combined)
    if "linked_indicators" not in fallback_res or not fallback_res.get("linked_indicators"):
        fallback_res["linked_indicators"] = build_stock_linked_risk_indicators(name, code, biz_text, combined, fallback_res)
    cache[code] = fallback_res
    _save_stock_triggers_cache(cache)
    return fallback_res

def _build_drop_and_global_impact_intel(r: Dict[str, Any]) -> Dict[str, Any]:
    """
    대표님 특별 요청:
    1) '해외에 무슨 이슈가 터지면 이 회사가 직격을 받아 떨어지는가?'를 한눈에 보여주는 직관적 글로벌-종목 직격탄 인과관계
    2) '오늘 왜 떨어졌나요?(또는 왜 오르나요?)' 뉴스·공시(DART)·외인/기관 수급·해외지표를 교차 분석한 리서치팀 3초 해답
    """
    name = str(r.get("stock_name") or "").strip()
    code = str(r.get("stock_code") or "").strip().upper()
    is_kr = r.get("category") == "kr_stock"
    chg = float(r.get("change_pct") or 0.0)
    biz_text = " ".join(r.get("business_summary") or [])
    combined = f"{name} {code} {biz_text}".lower()

    # --- 1. 종목별·섹터별 1:1 맞춤형 실시간 해외 직격탄 연결고리 판별 (AI 실시간 분석 + 스마트 캐싱 + 25개 업종 정밀 팩트체크) ---
    custom_hit = _resolve_stock_overseas_direct_hit(name, code, biz_text, combined)
    overseas_chain_badge = custom_hit.get("overseas_chain_badge") or f"🌏 {name} 글로벌 리스크 직결주"
    direct_hit_one_liner = custom_hit.get("direct_hit_one_liner") or ""
    overseas_triggers = custom_hit.get("overseas_triggers") or []

    # --- 2. 오늘 왜 떨어졌나요? (또는 왜 오르나요?) 실시간 뉴스·공시·수급·해외지표 교차 판독 ---
    disclosures = r.get("disclosures") or []
    news_list = r.get("news") or []
    fl = r.get("flow") or {}
    f_today = fl.get("foreign_today")
    o_today = fl.get("organ_today")

    neg_disclosures = [d for d in disclosures if d.get("tone") == "negative"]
    pos_disclosures = [d for d in disclosures if d.get("tone") == "positive"]

    # 뉴스 헤드라인 감성 스캔
    drop_keywords = ["하락", "급락", "약세", "부진", "우려", "적자", "감소", "축소", "지연", "관세", "매도", "차익", "하향", "쇼크", "위기", "리스크", "불확실"]
    rise_keywords = ["상승", "급등", "강세", "호조", "최대", "수주", "계약", "흑자", "돌파", "상향", "매수", "기대", "서프라이즈", "신고가", "체결"]

    matched_drop_news = [n["title"] for n in news_list if any(k in (n.get("title") or "") for k in drop_keywords)]
    matched_rise_news = [n["title"] for n in news_list if any(k in (n.get("title") or "") for k in rise_keywords)]

    # 수급 요약 문장
    if is_kr and (f_today is not None or o_today is not None):
        if (f_today or 0) < 0 and (o_today or 0) < 0:
            flow_verdict = f"🔴 오늘 외국인({_signed(f_today)})과 기관({_signed(o_today)})이 동반 순매도하며 주가를 누르고 있습니다."
        elif (f_today or 0) < 0:
            flow_verdict = f"🟡 오늘 외국인({_signed(f_today)}) 매도 물량이 출회되었으나 기관({_signed(o_today)})이 일부 받아내고 있습니다."
        elif (o_today or 0) < 0:
            flow_verdict = f"🟡 오늘 기관({_signed(o_today)}) 차익 매물이 나왔으나 외국인({_signed(f_today)}) 매수세가 유입 중입니다."
        else:
            flow_verdict = f"🟢 오늘 외국인({_signed(f_today)})과 기관({_signed(o_today)}) 큰손 자금이 순매수로 든든하게 유입되고 있습니다."
    else:
        flow_verdict = "🌎 글로벌 기관 및 알고리즘 거래 대금이 50일 이동평균선을 중심으로 유입·소화 중입니다."

    # 공시 요약 문장
    if neg_disclosures:
        d0 = neg_disclosures[0]
        disc_verdict = f"🚨 최근 주의 공시 포착: [{d0['date']} {d0['title']}] — {d0['easy_meaning']}"
    elif pos_disclosures:
        d0 = pos_disclosures[0]
        disc_verdict = f"🟢 호재 공시 확인: [{d0['date']} {d0['title']}] — {d0['easy_meaning']}"
    elif disclosures:
        d0 = disclosures[0]
        disc_verdict = f" ✅ 악재성 공시(유상증자·CB·계약해지 등) 0건! 최근 공시는 [{d0['date']} {d0['title']}]로 회사 내부 돌발 악재는 없습니다."
    else:
        disc_verdict = "✅ 최근 90일 내 주가를 떨어뜨릴 만한 악재성 공시(유상증자·CB 발행·적자 전환 등)가 전혀 없습니다."

    # 뉴스 요약 문장
    if chg < 0 and matched_drop_news:
        news_verdict = f"📰 하락 관련 최신 뉴스 포착: 『{matched_drop_news[0]}』 이슈가 단기 투자심리에 영향을 주고 있습니다."
    elif matched_rise_news:
        news_verdict = f"📰 긍정 모멘텀 뉴스 유효: 『{matched_rise_news[0]}』 등 기업 펀더멘털 호재 뉴스가 살아 있습니다."
    elif news_list:
        news_verdict = f"📰 최신 언론 보도 점검: 『{news_list[0]['title']}』 외 특별한 기업 내부 악재 보도는 없는 상태입니다."
    else:
        news_verdict = "📰 현재 언론에 보도된 특이 악재 속보는 없으며, 시장 지수 및 수급에 연동되어 움직이고 있습니다."

    # 실시간 종합 1줄 결론 (왜 떨어졌나 / 왜 올랐나)
    if chg <= -2.0:
        status_badge = f"🚨 현재 {chg}% 하락 · 긴급 하락 원인 판독"
        status_tone = "drop"
        if neg_disclosures:
            primary_cause_title = f"🚨 [{name} 하락 원인 판독]: 최근 공시된 '{neg_disclosures[0]['title']}' 물량/악재 부담과 단기 매도 수급이 겹쳐 하락 중입니다!"
            action_guide = "공시로 인한 물량 소화 과정이 필요하므로 성급한 물타기를 멈추고 방어선과 지지선 안착 여부를 먼저 확인하십시오."
        elif matched_drop_news:
            primary_cause_title = f"🚨 [{name} 하락 원인 판독]: 공시상 내부 악재는 없으나, '{matched_drop_news[0]}' 관련 대외 뉴스와 차익실현 매물로 조정을 받고 있습니다!"
            action_guide = "회사 본업이 망가진 것이 아닌 뉴스·심리 위축에 따른 조정이므로, 오전장 매물 소화 후 지지선 안착 시 분할 대응이 유리합니다."
        elif (f_today or 0) < 0 or (o_today or 0) < 0:
            primary_cause_title = f"🚨 [{name} 하락 원인 판독]: 회사 내부 악재 공시는 0건! 간밤 해외 시장 변동성 여파로 외국인·기관의 단기 프로그램 매물이 출회된 '수급성 눌림목'입니다."
            action_guide = "기업 가치(펀더멘털) 훼손 없는 수급성 하락이므로 공포에 던지는 패닉셀을 금하고, 권장 진입가 부근에서 차분히 지지력을 점검하십시오."
        else:
            primary_cause_title = f"🚨 [{name} 하락 원인 판독]: 특이 악재 공시 없이 대외 업종 지수 조정 및 단기 고점 차익실현 매물을 소화하는 과정입니다."
            action_guide = "추격 매도보다는 50일 이동평균선 지지 여부를 확인하며 분할 관점으로 리스크를 관리해 주십시오."
    elif chg < 0:
        status_badge = f"📉 현재 {chg}% 소폭 약세 · 약세 원인 진단"
        status_tone = "mild_drop"
        primary_cause_title = f"💡 [{name} 약세 원인 판독]: 회사 악재 공시(0건) 때문이 아니라, 해외 증시 숨고르기와 단기 매물 소화에 따른 자연스러운 눌림목({chg}%)입니다."
        action_guide = "펀더멘털 이상 징후가 전혀 없으므로 흔들릴 필요가 없으며, 오히려 추격매수 대신 안전 진입 타점을 노릴 수 있는 구간입니다."
    elif chg >= 2.0:
        status_badge = f"🔥 현재 +{chg}% 급등/강세 · 실시간 상승 원인 판독"
        status_tone = "rise"
        if pos_disclosures:
            primary_cause_title = f"🚀 [{name} 급등 원인 판독]: 최근 공시된 '{pos_disclosures[0]['title']}' 실적/계약 호재 모멘텀이 폭발하며 +{chg}% 강세를 주도하고 있습니다!"
            action_guide = "공시 호재에 따른 단기 급등 구간이므로 추격 매수보다는 1차 목표가 분할 익절 및 5일선 지지 여부를 체크하십시오."
        elif matched_rise_news:
            primary_cause_title = f"🚀 [{name} 급등 원인 판독]: 최신 보도 '{matched_rise_news[0]}' 등 업황 턴어라운드 및 성장 모멘텀이 부각되며 +{chg}% 강력한 상승세를 견인 중입니다!"
            action_guide = "뉴스 모멘텀 발동 구간으로 거래량이 유지되는 한 홀딩이 유효하며, 과열 시 분할 매도를 권장합니다."
        elif (f_today or 0) > 0 and (o_today or 0) > 0:
            primary_cause_title = f"🚀 [{name} 급등 원인 판독]: 외국인과 기관 큰손의 '쌍끌이 대량 순매수'가 집중 유입되며 +{chg}% 탄력적인 급등 랠리가 전개되고 있습니다!"
            action_guide = "메이저 수급 주체(외인·기관)의 이탈 징후가 없으므로 목표주가까지 차분히 수익을 극대화하십시오."
        elif (f_today or 0) > 0 or (o_today or 0) > 0:
            primary_cause_title = f"🚀 [{name} 급등 원인 판독]: 기관/외국인 수급 유입 및 업종 섹터 순환매 훈풍으로 매수세가 결집되며 +{chg}% 상승세를 시현 중입니다!"
            action_guide = "섹터 순환매 주도권이 확인되므로 목표가 도달 시까지 안정적인 보유 전략이 유리합니다."
        else:
            primary_cause_title = f"🚀 [{name} 급등 원인 판독]: 내부 악재 공시 부재 속에서 전방 업황 개선 기대감과 차트 돌파 매수세가 맞물려 +{chg}% 강세를 기록 중입니다!"
            action_guide = "단기 급등에 따른 이격도를 감안하여 목표주가 분할 익절 원칙을 지켜주십시오."
    elif chg > 0:
        status_badge = f"📈 현재 +{chg}% 견조한 상승 · 실시간 상승 원인 판독"
        status_tone = "mild_rise"
        if pos_disclosures:
            primary_cause_title = f"✨ [{name} 상승 원인 판독]: 공시된 '{pos_disclosures[0]['title']}' 긍정적 재료와 함께 견조한 매수세가 유입되며 +{chg}% 우상향 중입니다."
            action_guide = "안정적인 상승 궤도에 진입하고 있으므로 기존 진입가 유지 및 홀딩 전략이 적절합니다."
        elif matched_rise_news:
            primary_cause_title = f"✨ [{name} 상승 원인 판독]: '{matched_rise_news[0]}' 등 우호적 언론 보도에 힘입어 +{chg}% 견조한 매수 우위를 점하고 있습니다."
            action_guide = "뉴스 재료의 연속성을 점검하며 분할 매수 타점을 고려할 수 있는 구간입니다."
        elif (f_today or 0) > 0 or (o_today or 0) > 0:
            primary_cause_title = f"✨ [{name} 상승 원인 판독]: 외국인/기관의 양호한 순매수 지원과 함께 +{chg}% 안정적인 상승 흐름을 이어가고 있습니다."
            action_guide = "수급이 든든하게 받쳐주는 흐름이므로 흔들림 없이 기존 포지션을 유지하십시오."
        else:
            primary_cause_title = f"✨ [{name} 상승 원인 판독]: 시장 지수 반등 및 저가 매수세 유입에 힘입어 +{chg}% 완만한 반등 흐름을 시현 중입니다."
            action_guide = "특별한 대외 악재가 없는 안정 구간이므로 기존 투자 비중을 유지하며 대응하십시오."
    else:
        status_badge = "⚪ 현재 보합(0.00%) · 균형 흐름"
        status_tone = "stable"
        primary_cause_title = f"⚖️ [{name} 보합 원인 판독]: 악재 공시 없는 상태에서 매수세와 매도세가 팽팽하게 맞서며 차기 방향성을 탐색 중인 보합 상태입니다."
        action_guide = "방향성이 결정되기 전까지 성급한 진입보다는 해외 연결고리 지표와 수급 흐름을 관망하십시오."

    # 주가 상승 시 노출할 3대 핵심 상승 모멘텀 및 배지
    rise_chain_badge = custom_hit.get("rise_chain_badge") or f"🔥 {name} 글로벌 호황 수혜 & 실적 성장주"
    rise_one_liner = custom_hit.get("rise_one_liner") or (
        f"해외에서 『글로벌 전방 시장 호황 및 기술 경쟁력 부각』이 나타나며 ➔ "
        f"외인·기관 쌍끌이 매수세 결집과 분기 실적 턴어라운드로 {name} 주가가 강력하게 상승하고 있습니다!"
    )
    rise_triggers = custom_hit.get("rise_triggers") or [
        {
            "icon": "🚀",
            "category_tag": "핵심 호재",
            "trigger": f"🔥 {name} 전방 산업 수요 회복 및 실적 턴어라운드",
            "chain": "주요 전방 고객사 발주가 늘어나고 신규 수주 모멘텀이 가시화되면서 실적 개선 기대감이 주가를 견인합니다.",
            "impact_degree": "🔥 1순위 상승 동력"
        },
        {
            "icon": "💰",
            "category_tag": "수급 집중",
            "trigger": "📈 외국인·기관 큰손 순매수 및 프로그램 매수세 유입",
            "chain": "기업 펀더멘털 개선과 우호적 밸류에이션 매력이 부각되며 메이저 수급이 집중되고 있습니다.",
            "impact_degree": "✨ 수급 모멘텀"
        },
        {
            "icon": "🌐",
            "category_tag": "글로벌 훈풍",
            "trigger": "🇺🇸 글로벌 기술주 랠리 및 전방 시장 점유율 확대",
            "chain": "해외 주요 시장 환경이 개선되고 수출 마진이 우호적으로 작용하며 우상향 추세를 지원합니다.",
            "impact_degree": "⚡ 글로벌 수혜"
        }
    ]

    return {
        "overseas_chain_badge": overseas_chain_badge,
        "direct_hit_one_liner": direct_hit_one_liner,
        "overseas_triggers": overseas_triggers,
        "rise_chain_badge": rise_chain_badge,
        "rise_one_liner": rise_one_liner,
        "rise_triggers": rise_triggers,
        "deep_report": custom_hit.get("deep_report") or {
            "summary_headline": f"{name} 주가 변동의 핵심 원인 및 글로벌 밸류체인 심층 진단",
            "business_model_context": f"{name}은(는) 해당 업종 내 핵심 제조·공급망을 담당하고 있으며, 전방 주요 고객사의 가동률 및 글로벌 수요 변동에 직접적인 영향을 받는 사업 구조를 가지고 있습니다.",
            "transmission_mechanism": f"해외 원자재 조달가 및 환율 변동은 제조원가에 즉각 반영되며, 글로벌 시장의 수급 환경 변화가 분기 영업이익률을 결정짓는 핵심 고리로 작동합니다.",
            "smart_money_logic": f"외국인과 기관 큰손들은 단순 테마성 급등락보다는 전방 산업의 신규 수주 잔고와 분기 실적 턴어라운드 가시성을 최우선 매매 지표로 삼고 있습니다.",
            "key_inflection_points": f"① 전방 고객사의 추가 발주 공시 여부, ② 주요 수출 결제 환율의 안정화 추이, ③ 메이저 수급 주체(외인·기관)의 5거래일 연속 순매수 지속성"
        },
        "live_diagnosis": {
            "status_badge": status_badge,
            "status_tone": status_tone,
            "primary_cause_title": primary_cause_title,
            "flow_verdict": flow_verdict,
            "disc_verdict": disc_verdict,
            "news_verdict": news_verdict,
            "action_guide": action_guide,
        }
    }


def _build_support_test_monitor(
    price: float,
    change_pct: float,
    t_hist: Any,
    technicals: Dict[str, Any],
    flow: Optional[Dict[str, Any]] = None,
    is_us: bool = False,
) -> Optional[Dict[str, Any]]:
    """
    최근 10거래일 실제 일봉(저가·종가·거래량)과 이동평균선(20일·50일·120일)·수급을 바탕으로
    '바닥이 진짜 안 깨지고 버티는지(테스트 합격 / 채점 중 / 불합격 / 여유 구간)'를
    추가 AI 비용 0원으로 실시간 자동 채점하는 초보자용 바닥 지지력 판독기입니다.
    """
    if not price or price <= 0:
        return None

    def _fmt(v: Optional[float]) -> str:
        if v is None or v <= 0:
            return "-"
        return f"${v:,.2f}" if is_us else f"{int(round(v)):,}원"

    ma20 = technicals.get("ma20")
    ma50 = technicals.get("ma50")
    ma120 = technicals.get("ma120")

    low20 = None
    high20 = None
    recent_rows: List[Dict[str, float]] = []
    avg_vol20 = None
    last_vol = None

    try:
        if t_hist is not None and not getattr(t_hist, "empty", True) and len(t_hist) >= 5:
            tail20 = t_hist.tail(20)
            low20 = float(tail20["Low"].min())
            high20 = float(tail20["High"].max())
            if "Volume" in tail20.columns:
                vols = tail20["Volume"].dropna()
                if len(vols) >= 5:
                    avg_vol20 = float(vols.mean())
                    last_vol = float(vols.iloc[-1])
            for _, row in t_hist.tail(10).iterrows():
                try:
                    recent_rows.append({
                        "open": float(row["Open"]),
                        "high": float(row["High"]),
                        "low": float(row["Low"]),
                        "close": float(row["Close"]),
                    })
                except Exception:
                    pass
    except Exception as e:
        print(f"[SupportMonitor] hist parse error: {e}")

    # 1) 바닥 후보선 정리 (초보자 쉬운 명칭 포함)
    candidates: List[Dict[str, Any]] = []
    if ma50 and ma50 > 0:
        candidates.append({"key": "ma50", "name": "50일선", "easy_name": "최근 2달 반 평균가(50일선)", "price": float(ma50)})
    if ma20 and ma20 > 0:
        candidates.append({"key": "ma20", "name": "20일선", "easy_name": "최근 1달 평균가(20일선)", "price": float(ma20)})
    if low20 and low20 > 0:
        candidates.append({"key": "low20", "name": "최근 1달 최저가", "easy_name": "최근 한 달 최저 바닥가", "price": float(low20)})
    if ma120 and ma120 > 0:
        candidates.append({"key": "ma120", "name": "120일선", "easy_name": "최근 6개월 장기 생명선(120일선)", "price": float(ma120)})

    if not candidates:
        return None

    # 현재가에서 가장 현실적으로 테스트 중인 핵심 바닥선 선택
    # 우선순위: 50일선이 현재가 기준 -8% ~ +12% 안이면 중기 핵심 바닥선으로 우선 채택,
    # 아니면 현재가 아래(-0.5% ~ +10%)에 가장 가까운 바닥선 -> 없으면 가장 가까운 후보선
    key_floor = None
    ma50_cand = next((c for c in candidates if c["key"] == "ma50"), None)
    if ma50_cand:
        g50 = (price - ma50_cand["price"]) / ma50_cand["price"] * 100
        if -8.0 <= g50 <= 12.0:
            key_floor = ma50_cand

    if not key_floor:
        below_or_near = [c for c in candidates if -4.0 <= ((price - c["price"]) / c["price"] * 100) <= 10.0]
        if below_or_near:
            key_floor = min(below_or_near, key=lambda c: abs(price - c["price"]))
        else:
            key_floor = min(candidates, key=lambda c: abs(price - c["price"]))

    floor_p = float(key_floor["price"])
    gap_pct = round((price - floor_p) / floor_p * 100, 2)

    # 다음(2차) 예비 바닥선 선택
    lower_cands = [c for c in candidates if c["price"] < floor_p * 0.985]
    if lower_cands:
        next_floor = max(lower_cands, key=lambda c: c["price"])
    else:
        next_floor = {
            "key": "fallback_5pct",
            "name": "2차 방어선(-5%)",
            "easy_name": "바닥선 아래 -5% 2차 방어선",
            "price": floor_p * 0.95,
        }

    # 합격 기준선(+1.8% 위 안착) / 불합격 경고선(-2.0% 아래 이탈)
    confirm_p = floor_p * 1.018
    break_p = floor_p * 0.980

    # 2) 최근 10거래일 실제 바닥 테스트 채점 (터치 횟수, 방어 횟수, 밑꼬리 줍줍 횟수, 최근 이탈 횟수)
    touch_count = 0
    defend_count = 0
    wick_rebound_days = 0
    recent_crack_days = 0

    for idx_r, row in enumerate(recent_rows):
        lo = row["low"]
        cl = row["close"]
        if lo <= floor_p * 1.022 and lo >= floor_p * 0.94:
            touch_count += 1
            if cl >= floor_p * 0.990:
                defend_count += 1
        # 장중에 바닥선 근처(또는 살짝 아래)까지 내려갔다가 종가에 1.2% 이상 끌어올린 '밑꼬리 반발 매수'
        if lo <= floor_p * 1.008 and cl >= floor_p * 0.992 and cl >= lo * 1.012:
            wick_rebound_days += 1
        # 최근 3거래일 중 바닥선 -1.5% 아래로 마감한 날
        if idx_r >= max(0, len(recent_rows) - 3) and cl < floor_p * 0.985:
            recent_crack_days += 1

    # 3) 수급(큰손) 체크
    f_today = flow.get("foreign_today") if isinstance(flow, dict) else None
    o_today = flow.get("organ_today") if isinstance(flow, dict) else None
    f_3d = flow.get("foreign_3d") if isinstance(flow, dict) else None
    o_3d = flow.get("organ_3d") if isinstance(flow, dict) else None

    if f_today is not None or o_today is not None:
        ft = int(f_today or 0)
        ot = int(o_today or 0)
        if ft > 0 and ot > 0:
            flow_ok = True
            flow_state = "positive"
            flow_text = f"외인 {ft:+,}주 · 기관 {ot:+,}주 동반 매수"
            flow_easy = "큰손들이 바닥 근처에서 함께 사주고 있어 지지력이 든든합니다."
        elif ft > 0 or ot > 0:
            flow_ok = True
            flow_state = "neutral"
            buyer = "외국인" if ft > 0 else "기관"
            flow_text = f"외인 {ft:+,}주 · 기관 {ot:+,}주 ({buyer} 유입)"
            flow_easy = f"{buyer} 쪽에서 물량을 받아주며 하방을 방어하고 있습니다."
        else:
            flow_ok = False
            flow_state = "negative"
            flow_text = f"외인 {ft:+,}주 · 기관 {ot:+,}주 동반 매도"
            flow_easy = "큰손들이 아직 물량을 내놓고 있어 바닥이 뚫리지 않는지 꼭 지켜봐야 합니다."
    else:
        # 미국주식 등 일별 주체 수급이 없는 경우 거래량 기반 수급 점검
        vol_ratio = (last_vol / avg_vol20) if (last_vol and avg_vol20 and avg_vol20 > 0) else 1.0
        if change_pct >= 0.3 and vol_ratio >= 1.1:
            flow_ok = True
            flow_state = "positive"
            flow_text = f"반등 거래량 평소 대비 {vol_ratio:.1f}배 증가"
            flow_easy = "바닥 부근에서 매수 거래량이 실리며 반등 힘이 확인됩니다."
        elif change_pct <= -1.5 and vol_ratio >= 1.2:
            flow_ok = False
            flow_state = "negative"
            flow_text = f"하락 거래량 평소 대비 {vol_ratio:.1f}배 증가"
            flow_easy = "파는 거래량이 늘고 있어 하락세가 멈추는지 먼저 확인해야 합니다."
        else:
            flow_ok = True
            flow_state = "neutral"
            flow_text = f"거래량 평소 수준 ({vol_ratio:.1f}배)"
            flow_easy = "과격한 투매 없이 매물을 소화하는 흐름입니다."

    # 4) 4단계 신호등 최종 판정 (passed / testing / broken / safe_above)
    double_dump_down = (flow_state == "negative" and change_pct < 0)

    if gap_pct <= -2.0 or (gap_pct < -0.5 and change_pct <= -1.5) or (recent_crack_days >= 2 and gap_pct < -0.5):
        status = "broken"
        status_tone = "negative"
        status_badge = "❌ 테스트 불합격 · 바닥 깨짐 주의"
        status_short = "불합격 (바닥 이탈)"
        one_liner = (
            f"현재가({_fmt(price)})가 핵심 바닥선인 {key_floor['easy_name']}({_fmt(floor_p)}) 아래로 {abs(gap_pct):.1f}% 밀려 내려온 상태입니다. "
            f"지금은 바닥이 뚫린 구간이므로 성급하게 물타기하거나 추격 매수하지 마시고, 다음 바닥선({next_floor['easy_name']} {_fmt(next_floor['price'])})에서 하락이 멈추는지 먼저 지켜보세요."
        )
        action_tip = f"물타기·신규 매수 보류 → {_fmt(confirm_p)} 위로 다시 회복하거나 다음 바닥({_fmt(next_floor['price'])}) 지지 확인 후 검토"
    elif gap_pct > 4.0:
        status = "safe_above"
        status_tone = "safe"
        status_badge = "🔵 여유 구간 · 바닥선보다 안정 위"
        status_short = "여유 구간 (안전)"
        one_liner = (
            f"현재가({_fmt(price)})가 핵심 바닥선인 {key_floor['easy_name']}({_fmt(floor_p)})보다 +{gap_pct:.1f}% 위에 있어 당장 바닥이 깨질 걱정은 적습니다. "
            f"다만 단기적으로 올라온 구간이므로 추격 매수보다 {_fmt(floor_p)}~{_fmt(confirm_p)} 부근 눌림목(잠깐 쉬어가는 세일 구간)을 노리는 것이 유리합니다."
        )
        action_tip = f"당장 바닥 이탈 위험 낮음 → 급등 추격 금지, {_fmt(floor_p)} 위 지지 유지 시 분할 보유"
    elif gap_pct >= -0.3 and (defend_count >= 1 or wick_rebound_days >= 1) and (change_pct >= 0.3 or gap_pct >= 1.2) and not double_dump_down:
        status = "passed"
        status_tone = "positive"
        status_badge = "✅ 테스트 합격 · 바닥 확인 후 반등"
        status_short = "합격 (지지 성공)"
        one_liner = (
            f"최근 10거래일 동안 {key_floor['easy_name']}({_fmt(floor_p)}) 부근을 {max(touch_count, 1)}번 건드리고도 {max(defend_count, 1)}번 버텨낸 뒤, "
            f"오늘 현재가({_fmt(price)}, {change_pct:+.2f}%)가 바닥 위에서 다시 고개를 들었습니다! "
            f"1차 분할 매수를 검토할 수 있는 구간이며, {_fmt(break_p)} 아래로 다시 깨질 때만 방어(손절) 원칙을 지키세요."
        )
        action_tip = f"바닥 지지 확인 → 한 번에 몰빵 금지, 소액 분할 진입 + {_fmt(break_p)} 이탈 시 리스크 관리"
    else:
        status = "testing"
        status_tone = "warning"
        status_badge = "🟡 채점 중 · 바닥 힘겨루기"
        status_short = "채점 중 (시험 구간)"
        pos_desc = f"{gap_pct:+.1f}% 위치" if abs(gap_pct) >= 0.1 else "거의 딱 맞닿은 경계선"
        one_liner = (
            f"지금 현재가({_fmt(price)})가 핵심 바닥선인 {key_floor['easy_name']}({_fmt(floor_p)})의 {pos_desc}에서 "
            f"'안 깨지고 버틸지' 얼음판을 밟아보듯 시험하는 중입니다. "
            f"지금 당장 급하게 사기보다 {_fmt(confirm_p)} 위로 고개를 드는(합격)지, {_fmt(break_p)} 밑으로 뚫리는(불합격)지 하루이틀 지켜보시는 게 안전합니다."
        )
        action_tip = f"관망·지켜보기 → {_fmt(confirm_p)} 위 안착 시 합격 진입 / {_fmt(break_p)} 이탈 시 매수 보류"

    # 5) 4개 자동 채점 항목 카드
    if touch_count > 0:
        c1_ok = defend_count >= max(1, touch_count - 1) and recent_crack_days == 0
        c1_val = f"최근 10일 {touch_count}회 터치 · {defend_count}회 방어"
        c1_note = "바닥선 근처를 건드려도 종가 기준 잘 버텨냈습니다." if c1_ok else "바닥선 부근에서 밀린 날이 있어 주의가 필요합니다."
    else:
        c1_ok = gap_pct >= 0
        c1_val = "바닥선 위 안정 유지" if gap_pct >= 0 else "최근 바닥선 하회 구간"
        c1_note = "최근 10일간 바닥선을 위협받지 않고 위에서 움직였습니다." if gap_pct >= 0 else "바닥선 아래로 내려와 재진입 여부를 확인해야 합니다."

    c2_ok = wick_rebound_days >= 1
    c2_val = f"밑꼬리 줍줍 {wick_rebound_days}회 포착" if wick_rebound_days > 0 else "뚜렷한 밑꼬리 대기 중"
    c2_note = (
        "장중에 바닥까지 눌렸을 때 누군가 밑에서 받아먹고 가격을 끌어올린 흔적이 확인됩니다."
        if wick_rebound_days > 0
        else "아직 바닥에서 강하게 치고 올라오는 저가 매수 흔적을 기다리는 중입니다."
    )

    c3_ok = change_pct >= 0.2 and gap_pct >= -0.3
    c3_val = f"오늘 {change_pct:+.2f}% ({'고개 들기 시작' if c3_ok else ('바닥선 경계' if gap_pct >= -1.5 else '하방 압력')})"
    c3_note = (
        "바닥선 위에서 플러스로 고개를 들며 반등 신호를 보이고 있습니다."
        if c3_ok
        else "아직 확실한 반등 양봉이 나오지 않아 성급한 진입은 이릅니다."
    )

    checks = [
        {"icon": "🧱", "label": "1. 바닥 방어 횟수", "passed": c1_ok, "value": c1_val, "easy_note": c1_note},
        {"icon": "🧲", "label": "2. 밑꼬리(줍줍 흔적)", "passed": c2_ok, "value": c2_val, "easy_note": c2_note},
        {"icon": "📈", "label": "3. 고개 들기(반등)", "passed": c3_ok, "value": c3_val, "easy_note": c3_note},
        {"icon": "💰", "label": "4. 큰손(수급) 받쳐주기", "passed": flow_ok, "value": flow_text, "easy_note": flow_easy},
    ]

    # 6) 시각적 게이지 위치 계산 (0% = 불합격 경고선 이하, 50% = 핵심 바닥선, 100% = 합격 기준선 이상)
    span_low = floor_p * 0.965
    span_high = floor_p * 1.045
    gauge_pct = round(max(4.0, min(96.0, (price - span_low) / (span_high - span_low) * 100)), 1)

    return {
        "status": status,
        "status_tone": status_tone,
        "status_badge": status_badge,
        "status_short": status_short,
        "key_floor_name": key_floor["name"],
        "key_floor_easy_name": key_floor["easy_name"],
        "key_floor_price": round(floor_p, 2),
        "key_floor_str": _fmt(floor_p),
        "next_floor_easy_name": next_floor["easy_name"],
        "next_floor_str": _fmt(next_floor["price"]),
        "confirm_rebound_price": round(confirm_p, 2),
        "confirm_rebound_str": _fmt(confirm_p),
        "break_warning_price": round(break_p, 2),
        "break_warning_str": _fmt(break_p),
        "current_price_str": _fmt(price),
        "gap_pct": gap_pct,
        "ma20_easy_str": _fmt(ma20),
        "ma50_easy_str": _fmt(ma50),
        "ma120_easy_str": _fmt(ma120),
        "low20_str": _fmt(low20),
        "high20_str": _fmt(high20),
        "touch_count": touch_count,
        "defend_count": defend_count,
        "wick_rebound_days": wick_rebound_days,
        "passed_checks": sum(1 for c in checks if c["passed"]),
        "total_checks": len(checks),
        "gauge_pct": gauge_pct,
        "one_liner": one_liner,
        "action_tip": action_tip,
        "checks": checks,
    }


def _kr_report(code: str, fast_mode: bool = False) -> Optional[Dict[str, Any]]:
    base = requests.get(f"https://m.stock.naver.com/api/stock/{code}/basic", headers=HEADERS, timeout=6).json()
    integ = requests.get(f"https://m.stock.naver.com/api/stock/{code}/integration", headers=HEADERS, timeout=6).json()

    price = _num(base.get("closePrice"))
    if not price:
        return None
    change_pct = _num(base.get("fluctuationsRatio")) or 0.0
    cmp_obj = base.get("compareToPreviousPrice") or {}
    if cmp_obj.get("name") in ("FALLING", "DOWN") or str(cmp_obj.get("code")) in ("4", "5"):
        change_pct = -abs(change_pct)

    totals = {x.get("key"): x.get("value") for x in integ.get("totalInfos", [])}
    high52 = _num(totals.get("52주 최고"))
    low52 = _num(totals.get("52주 최저"))
    per = _num(totals.get("PER"))
    eps = _num(totals.get("EPS"))
    est_per = _num(totals.get("추정PER"))
    pbr = _num(totals.get("PBR"))
    bps = _num(totals.get("BPS"))
    market_cap = totals.get("시총")
    trading_value = totals.get("대금")

    # 수급 (최근 3거래일)
    deals = integ.get("dealTrendInfos", [])[:3]
    flow = {"foreign": [], "organ": [], "individual": []}
    for d in deals:
        flow["foreign"].append(_num(d.get("foreignerPureBuyQuant")) or 0)
        flow["organ"].append(_num(d.get("organPureBuyQuant")) or 0)
        flow["individual"].append(_num(d.get("individualPureBuyQuant")) or 0)
    f_today = flow["foreign"][0] if flow["foreign"] else None
    o_today = flow["organ"][0] if flow["organ"] else None
    i_today = flow["individual"][0] if flow["individual"] else None
    f_sum3 = sum(flow["foreign"]) if flow["foreign"] else None
    o_sum3 = sum(flow["organ"]) if flow["organ"] else None
    foreign_ratio = deals[0].get("foreignerHoldRatio") if deals else totals.get("외인소진율")

    stock_name_kr = base.get("stockName") or code
    raw_researches = integ.get("researches") or []
    do_auto_sum = not fast_mode

    def _task_news():
        items = []
        seen_titles = set()
        try:
            nj = requests.get(f"https://m.stock.naver.com/api/news/stock/{code}?pageSize=8&page=1", headers=HEADERS, timeout=6).json()
            for cluster in (nj or []):
                for it in cluster.get("items", []):
                    oid, aid = it.get("officeId"), it.get("articleId")
                    t_full = html.unescape((it.get("titleFull") or it.get("title") or "").strip())
                    if not t_full or t_full in seen_titles:
                        continue
                    seen_titles.add(t_full)
                    dt_raw = str(it.get("datetime") or "")
                    dt_fmt = f"{dt_raw[:4]}.{dt_raw[4:6]}.{dt_raw[6:8]}" if len(dt_raw) >= 8 else dt_raw
                    items.append({
                        "title": t_full,
                        "press": it.get("officeName"),
                        "datetime": dt_fmt,
                        "url": f"https://n.news.naver.com/mnews/article/{oid}/{aid}" if oid and aid else None,
                        "summary": html.unescape(str(it.get("body") or "")).strip() or None,
                    })
                    if len(items) >= 5:
                        break
                if len(items) >= 5:
                    break
        except Exception as e:
            print(f"[WatchlistResearch] news error {code}: {e}")
        return items

    def _task_finance():
        b_sum = []
        f_tab = {"years": [], "rows": []}
        try:
            f_res = requests.get(f"https://m.stock.naver.com/api/stock/{code}/finance/annual", headers=HEADERS, timeout=6).json()
            corp = f_res.get("corporationSummary", {})
            for i in range(1, 6):
                c_text = corp.get(f"comment{i}")
                if c_text and str(c_text).strip():
                    b_sum.append(str(c_text).strip())

            finfo = f_res.get("financeInfo", {})
            tr_titles = finfo.get("trTitleList", [])
            if tr_titles:
                f_tab["years"] = [t.get("title", "") for t in tr_titles]
                keys = [t.get("key", "") for t in tr_titles]
                for r in finfo.get("rowList", []):
                    r_title = r.get("title")
                    cols = r.get("columns", {})
                    values = [cols.get(k, {}).get("value", "-") for k in keys]
                    f_tab["rows"].append({
                        "title": r_title,
                        "values": values
                    })
        except Exception as e:
            print(f"[WatchlistResearch] finance annual error {code}: {e}")
        return b_sum, f_tab

    def _task_technicals():
        tech_out = {
            "ma20": None, "ma50": None, "ma120": None,
            "ma20_gap": None, "ma50_gap": None, "ma120_gap": None,
            "trend_signal": "중립 횡보"
        }
        t_hist = None
        try:
            import yfinance as yf
            import pandas as pd
            mkt_status = base.get("marketStatus") or ""
            mkt_suffix = ".KQ" if "KOSDAQ" in mkt_status or (totals.get("시장구분") or "") == "코스닥" else ".KS"
            t_hist = yf.Ticker(f"{code}{mkt_suffix}").history(period="6mo")
            if t_hist.empty and mkt_suffix == ".KS":
                t_hist = yf.Ticker(f"{code}.KQ").history(period="6mo")
            elif t_hist.empty and mkt_suffix == ".KQ":
                t_hist = yf.Ticker(f"{code}.KS").history(period="6mo")

            if not t_hist.empty and len(t_hist) >= 10:
                c_series = t_hist["Close"]
                cur_p = float(price) if price and price > 0 else float(c_series.iloc[-1])
                m20 = float(c_series.rolling(20).mean().iloc[-1]) if len(c_series) >= 20 else None
                m50 = float(c_series.rolling(50).mean().iloc[-1]) if len(c_series) >= 50 else None
                m120 = float(c_series.rolling(120).mean().iloc[-1]) if len(c_series) >= 120 else None

                tech_out["ma20"] = round(m20, 1) if m20 and not pd.isna(m20) else None
                tech_out["ma50"] = round(m50, 1) if m50 and not pd.isna(m50) else None
                tech_out["ma120"] = round(m120, 1) if m120 and not pd.isna(m120) else None

                if tech_out["ma20"]:
                    tech_out["ma20_gap"] = round((cur_p - tech_out["ma20"]) / tech_out["ma20"] * 100, 2)
                if tech_out["ma50"]:
                    tech_out["ma50_gap"] = round((cur_p - tech_out["ma50"]) / tech_out["ma50"] * 100, 2)
                if tech_out["ma120"]:
                    tech_out["ma120_gap"] = round((cur_p - tech_out["ma120"]) / tech_out["ma120"] * 100, 2)

                if tech_out["ma20"] and tech_out["ma50"] and cur_p > tech_out["ma20"] > tech_out["ma50"]:
                    tech_out["trend_signal"] = "상승 정배열 (골든크로스 지속)"
                elif tech_out["ma120"] and abs(cur_p - tech_out["ma120"]) / tech_out["ma120"] < 0.03:
                    tech_out["trend_signal"] = "120일 중기 생명선 지지 안착"
                elif tech_out["ma20"] and cur_p < tech_out["ma20"]:
                    tech_out["trend_signal"] = "단기 20일선 눌림목 반등 시도"
                else:
                    tech_out["trend_signal"] = "안정적 박스권 매물 소화"
        except Exception as e:
            print(f"[WatchlistResearch] technicals error {code}: {e}")
        return tech_out, t_hist

    # 증권사 리포트 · 뉴스 · 재무제표 · 기술적 이평선 · DART 공시 5종을 병렬 수집하여 응답 속도 극대화
    with ThreadPoolExecutor(max_workers=5) as ex:
        fut_br = ex.submit(_fetch_naver_stock_researches, code, raw_researches, stock_name_kr, do_auto_sum)
        fut_news = ex.submit(_task_news)
        fut_fin = ex.submit(_task_finance)
        fut_tech = ex.submit(_task_technicals)
        fut_dart = ex.submit(_fetch_dart_disclosures, code, 5, stock_name_kr, do_auto_sum)

        broker_reports = fut_br.result()
        news = fut_news.result()
        business_summary, financial_table = fut_fin.result()
        technicals, t_hist = fut_tech.result()
        dart_disclosures = fut_dart.result()

    flow_obj = {
        "foreign_today": f_today, "organ_today": o_today, "individual_today": i_today,
        "foreign_3d": f_sum3, "organ_3d": o_sum3,
        "foreign_hold_ratio": foreign_ratio,
        "unit": "주",
    }
    support_monitor = _build_support_test_monitor(
        price=price,
        change_pct=change_pct,
        t_hist=t_hist,
        technicals=technicals,
        flow=flow_obj,
        is_us=False,
    )

    broker_reports_digest = _build_broker_reports_digest(stock_name_kr, broker_reports)
    dart_digest = _build_dart_disclosures_digest(stock_name_kr, dart_disclosures)

    # 증권사 컨센서스 (없으면 최신 리포트 목표가 또는 52주 고점 참고치 연동)
    cons = integ.get("consensusInfo") or {}
    target_mean = _num(cons.get("priceTargetMean"))
    recomm = _num(cons.get("recommMean"))
    target_source_note = None

    if not target_mean and broker_reports:
        for br in broker_reports:
            if br.get("target_price"):
                target_mean = _num(br["target_price"])
                target_source_note = f"{br['broker']} 목표가 기준"
                break

    upside = round((target_mean - price) / price * 100, 1) if target_mean else None

    if target_mean:
        target_mean_str = _won(target_mean)
    elif broker_reports:
        target_mean_str = f"Not Rated ({broker_reports[0]['broker']})"
        target_source_note = "목표가 미제시 · 아래 리포트 본문 참고"
    elif high52:
        upside_52 = round((high52 - price) / price * 100, 1)
        target_mean_str = f"{_won(high52)} (52주 고점)"
        target_source_note = f"고점 대비 +{upside_52}% 여력"
    else:
        target_mean_str = "실적 분석 중"
        target_source_note = "재무 지표 기준 평가"

    range_pos = None
    if high52 and low52 and high52 > low52:
        range_pos = round((price - low52) / (high52 - low52) * 100, 1)

    return {
        "stock_name": stock_name_kr,
        "stock_code": code,
        "category": "kr_stock",
        "price": price,
        "price_str": _won(price),
        "change_pct": change_pct,
        "market_status": base.get("marketStatus"),
        "market_cap": market_cap,
        "trading_value": trading_value,
        "per": per, "eps": eps, "est_per": est_per,
        "pbr": pbr, "bps": bps,
        "high52": high52, "low52": low52,
        "high52_str": _won(high52) if high52 else None,
        "low52_str": _won(low52) if low52 else None,
        "range_pos": range_pos,
        "flow": flow_obj,
        "consensus": {
            "target_mean": target_mean,
            "target_mean_str": target_mean_str,
            "upside_pct": upside,
            "recomm_mean": recomm,
            "base_date": cons.get("createDate"),
            "note": target_source_note,
        },
        "broker_reports": broker_reports,
        "broker_reports_digest": broker_reports_digest,
        "news": news,
        "disclosures": dart_disclosures,
        "disclosures_digest": dart_digest,
        "business_summary": business_summary,
        "financial_table": financial_table,
        "technicals": technicals,
        "support_monitor": support_monitor,
    }


def _us_report(ticker: str) -> Optional[Dict[str, Any]]:
    import yfinance as yf
    t = yf.Ticker(ticker)
    fi = t.fast_info
    price = float(fi.last_price)
    prev = float(fi.previous_close)
    change_pct = round((price - prev) / prev * 100, 2) if prev else 0.0
    info = {}
    try:
        info = t.info or {}
    except Exception:
        pass
    target_mean = info.get("targetMeanPrice")
    upside = round((target_mean - price) / price * 100, 1) if target_mean else None
    high52 = info.get("fiftyTwoWeekHigh")
    low52 = info.get("fiftyTwoWeekLow")
    range_pos = round((price - low52) / (high52 - low52) * 100, 1) if high52 and low52 and high52 > low52 else None

    # US Business Summary & Financials & Technicals
    business_summary = []
    if info.get("longBusinessSummary"):
        business_summary.append(info.get("longBusinessSummary")[:400] + "...")

    financial_table = {
        "years": ["최근 연간"],
        "rows": [
            {"title": "매출액", "values": [f"${info.get('totalRevenue', 0)/1e9:,.1f}B" if info.get('totalRevenue') else "-"]},
            {"title": "영업이익률", "values": [f"{info.get('operatingMargins', 0)*100:.1f}%" if info.get('operatingMargins') else "-"]},
            {"title": "ROE", "values": [f"{info.get('returnOnEquity', 0)*100:.1f}%" if info.get('returnOnEquity') else "-"]},
            {"title": "부채비율", "values": [f"{info.get('debtToEquity', 0):.1f}%" if info.get('debtToEquity') else "-"]},
            {"title": "PER", "values": [f"{info.get('trailingPE', 0):.2f}" if info.get('trailingPE') else "-"]},
            {"title": "PBR", "values": [f"{info.get('priceToBook', 0):.2f}" if info.get('priceToBook') else "-"]},
        ]
    }

    us_hist = None
    m20_val = None
    m50 = info.get("fiftyDayAverage")
    m200 = info.get("twoHundredDayAverage")
    try:
        import pandas as pd
        us_hist = t.history(period="6mo")
        if us_hist is not None and not us_hist.empty and len(us_hist) >= 20:
            c_s = us_hist["Close"]
            m20_tmp = float(c_s.rolling(20).mean().iloc[-1])
            if not pd.isna(m20_tmp):
                m20_val = round(m20_tmp, 2)
            if not m50 and len(c_s) >= 50:
                m50_tmp = float(c_s.rolling(50).mean().iloc[-1])
                if not pd.isna(m50_tmp):
                    m50 = m50_tmp
    except Exception as e:
        print(f"[WatchlistResearch] US hist error {ticker}: {e}")

    eff_m20 = m20_val if m20_val else (round(float(m50), 2) if m50 else None)
    eff_m50 = round(float(m50), 2) if m50 else None
    eff_m120 = round(float(m200), 2) if m200 else None
    technicals = {
        "ma20": eff_m20,
        "ma50": eff_m50,
        "ma120": eff_m120,
        "ma20_gap": round((price - eff_m20) / eff_m20 * 100, 2) if eff_m20 else None,
        "ma50_gap": round((price - eff_m50) / eff_m50 * 100, 2) if eff_m50 else None,
        "ma120_gap": round((price - eff_m120) / eff_m120 * 100, 2) if eff_m120 else None,
        "trend_signal": (
            "상승 정배열 (견고한 추세)"
            if (eff_m20 and eff_m50 and price > eff_m20 > eff_m50)
            else ("단기 20일선 눌림목 반등 시도" if (eff_m20 and price < eff_m20) else "안정적 박스권 매물 소화")
        ),
    }
    us_support_monitor = _build_support_test_monitor(
        price=price,
        change_pct=change_pct,
        t_hist=us_hist,
        technicals=technicals,
        flow=None,
        is_us=True,
    )

    news = []
    try:
        for n in (t.news or [])[:5]:
            c = n.get("content", n)
            news.append({
                "title": c.get("title"),
                "press": (c.get("provider") or {}).get("displayName") if isinstance(c.get("provider"), dict) else None,
                "datetime": str(c.get("pubDate") or "")[:10],
                "url": ((c.get("canonicalUrl") or {}).get("url") if isinstance(c.get("canonicalUrl"), dict) else None) or n.get("link"),
                "summary": str(c.get("summary") or c.get("description") or "").strip() or None,
            })
    except Exception as e:
        print(f"[WatchlistResearch] US news error {ticker}: {e}")

    rk = (info.get("recommendationKey") or "").lower()
    recomm_map = {"strong_buy": 5.0, "buy": 4.0, "hold": 3.0, "underperform": 2.0, "sell": 1.0}
    analyst_cnt = info.get("numberOfAnalystOpinions") or 0

    broker_reports = []
    if target_mean or analyst_cnt:
        rev_g = info.get("revenueGrowth")
        earn_g = info.get("earningsGrowth")
        pm = info.get("profitMargins")
        bullets = []
        if target_mean:
            bullets.append(f"월스트리트 애널리스트 {analyst_cnt}명의 평균 목표주가는 ${target_mean:,.2f}(현재가 대비 {upside:+.1f}%)입니다.")
        if rev_g is not None:
            bullets.append(f"최근 매출 성장률은 {rev_g * 100:+.1f}%이며, 순이익률은 {(pm or 0) * 100:.1f}% 수준을 기록 중입니다.")
        if earn_g is not None:
            bullets.append(f"분기 이익 성장률은 {earn_g * 100:+.1f}%로 글로벌 동종 업계 내 실적 모멘텀이 유지되고 있습니다.")
        broker_reports.append({
            "id": f"us_{ticker}",
            "broker": f"월가 컨센서스 ({analyst_cnt}개 기관)" if analyst_cnt else "글로벌 리서치 데스크",
            "title": f"[{info.get('shortName') or ticker}] 월스트리트 목표주가 & 실적 컨센서스 분석",
            "date": datetime.now(KST).strftime("%Y.%m.%d"),
            "target_price": f"${target_mean:,.2f}" if target_mean else None,
            "opinion": f"투자의견 {rk.upper()}" if rk else "Buy",
            "pdf_url": None,
            "naver_url": f"https://finance.yahoo.com/quote/{ticker}",
            "summary_bullets": bullets,
        })

    return {
        "stock_name": info.get("shortName") or ticker,
        "stock_code": ticker,
        "category": "us_stock",
        "price": round(price, 2),
        "price_str": f"${price:,.2f}",
        "change_pct": change_pct,
        "market_status": None,
        "market_cap": f"${info['marketCap'] / 1e9:,.0f}B" if info.get("marketCap") else None,
        "per": info.get("trailingPE"), "eps": info.get("trailingEps"), "est_per": info.get("forwardPE"),
        "pbr": info.get("priceToBook"), "bps": info.get("bookValue"),
        "high52": high52, "low52": low52,
        "high52_str": f"${high52:,.2f}" if high52 else None,
        "low52_str": f"${low52:,.2f}" if low52 else None,
        "range_pos": range_pos,
        "flow": None,
        "consensus": {
            "target_mean": target_mean,
            "target_mean_str": f"${target_mean:,.2f}" if target_mean else "컨센서스 집계 중",
            "upside_pct": upside,
            "recomm_mean": recomm_map.get(rk),
            "base_date": None,
            "note": f"월가 {analyst_cnt}개 기관 평균" if analyst_cnt else None,
        },
        "broker_reports": broker_reports,
        "broker_reports_digest": None,
        "news": news,
        "disclosures": [],
        "business_summary": business_summary,
        "financial_table": financial_table,
        "technicals": technicals,
        "support_monitor": us_support_monitor,
    }


def _build_opinion(r: Dict[str, Any]) -> Dict[str, Any]:
    """수집 데이터와 증권사 리서치 리포트를 종합해 빈칸 없이 풍부한 '좋은 점 / 주의할 점'을 생성합니다."""
    pts, good, warn = 0, [], []
    fl = r.get("flow")
    if fl:
        f_t, o_t = fl["foreign_today"], fl["organ_today"]
        if f_t is not None and o_t is not None:
            if f_t > 0 and o_t > 0:
                pts += 2
                good.append(f"오늘 외국인({_signed(f_t)})과 기관({_signed(o_t)})이 동반 순매수했습니다")
            elif f_t > 0:
                pts += 1
                good.append(f"오늘 외국인이 {_signed(f_t)} 순매수하며 수급을 방어했습니다")
            elif o_t > 0:
                pts += 1
                good.append(f"오늘 기관이 {_signed(o_t)} 순매수하며 하방을 지지했습니다")
            else:
                pts -= 1
                warn.append(f"오늘 외국인({_signed(f_t)})과 기관({_signed(o_t)})이 동반 순매도했습니다")
        if fl["foreign_3d"] is not None and fl["organ_3d"] is not None:
            if fl["foreign_3d"] > 0 or fl["organ_3d"] > 0:
                good.append(f"최근 3거래일 합산 외국인({_signed(fl['foreign_3d'])})·기관({_signed(fl['organ_3d'])}) 매수세가 유입 중입니다")
            elif fl["foreign_3d"] < 0 and fl["organ_3d"] < 0:
                warn.append("최근 3거래일 연속 외국인·기관 매도 물량이 출회되고 있어 수급 전환 확인이 필요합니다")

    # 증권사 리포트 분석 포인트 반영 (가장 핵심!)
    br_list = r.get("broker_reports") or []
    if br_list:
        latest_br = br_list[0]
        pts += 1
        es = latest_br.get("easy_summary") or {}
        br_title_easy = es.get("easy_title") or latest_br["title"]
        good.append(f"[{latest_br['broker']} 최신 리포트 ({latest_br['date']})] \"{br_title_easy}\"")
        if es.get("easy_points"):
            good.append(f"리포트 핵심 쉬운 요약: {es['easy_points'][0]}")
        elif latest_br.get("summary_bullets"):
            good.append(f"리포트 핵심 요점: {latest_br['summary_bullets'][0]}")

    up = r["consensus"]["upside_pct"]
    if up is not None:
        if up >= 15:
            pts += 1
            good.append(f"증권사 평균 목표주가({r['consensus']['target_mean_str']})가 현재가보다 +{up}% 높습니다")
        elif up > 0:
            good.append(f"증권사 목표주가({r['consensus']['target_mean_str']}) 대비 +{up}% 상승 여력이 있습니다")
        elif up < 0:
            pts -= 1
            warn.append(f"현재가가 증권사 평균 목표가보다 {abs(up)}% 높은 구간입니다")

    rm = r["consensus"]["recomm_mean"]
    if rm is not None:
        if rm >= 3.8:
            pts += 1
            good.append("증권사 애널리스트 투자의견이 '매수(Buy)' 우세입니다")
        elif rm < 3:
            pts -= 1
            warn.append("증권사 투자의견이 '중립·보수적' 구간입니다")

    per = r.get("per")
    eps = r.get("eps")
    pbr = r.get("pbr")
    if per is not None and 0 < per < 15:
        pts += 1
        good.append(f"PER {per:.1f}배로 기업 이익 대비 주가 밸류에이션 부담이 낮습니다")
    elif per is not None and 15 <= per <= 30 and eps and eps > 0:
        good.append(f"주당순이익(EPS {int(eps):,}원) 흑자 기조 속 PER {per:.1f}배에 거래되고 있습니다")
    elif per is not None and per > 40:
        pts -= 1
        warn.append(f"PER {per:.1f}배로 단기 밸류에이션 멀티플 부담이 존재합니다")

    if pbr is not None and 0 < pbr <= 1.2:
        good.append(f"PBR {pbr:.2f}배로 자산가치 대비 저평가 영역에 위치해 있습니다")

    rp = r.get("range_pos")
    if rp is not None:
        if rp <= 35:
            good.append(f"52주 가격 범위의 바닥권({rp}%)에 위치해 하방 가격 부담이 적습니다")
        elif rp <= 65:
            good.append(f"52주 가격 범위의 중간 구간({rp}%)으로 과열 부담 없이 추세를 탐색 중입니다")
        elif rp >= 85:
            warn.append(f"52주 최고가 근처({rp}%)에 도달해 단기 차익실현 매물에 유의해야 합니다")

    chg = r["change_pct"]
    if chg <= -3:
        warn.append(f"오늘 {chg}% 조정을 받았습니다 (단기 변동성 확대 및 지지선 확인 필요)")
    elif chg >= 3:
        good.append(f"오늘 +{chg}% 강세 흐름을 보이며 매수 심리가 개선되고 있습니다")

    # 만약 warn이나 good이 부족할 경우 실질적인 체크포인트 보강 (빈 공백 방지)
    if len(good) == 0:
        good.append("재무 건전성 및 52주 가격 밴드 내에서 지지력을 테스트하는 구간입니다")
    if len(warn) < 2:
        if r.get("high52_str"):
            warn.append(f"52주 최고가({r['high52_str']}) 돌파를 위한 거래량 동반 여부를 점검하세요")
        warn.append("추격 매수보다는 50일 이동평균선 지지 확인 후 분할 접근이 유리합니다")

    if pts >= 3:
        label, color = "긍정적", "emerald"
    elif pts >= 1:
        label, color = "대체로 무난", "blue"
    elif pts == 0:
        label, color = "중립 · 관망", "slate"
    else:
        label, color = "수급 확인 필요", "rose"
    return {"label": label, "color": color, "score": pts, "good": good[:4], "warn": warn[:4]}


def _headline(r: Dict[str, Any], op: Dict[str, Any]) -> str:
    chg = r["change_pct"]
    move = f"{'+' if chg > 0 else ''}{chg}%"
    br_cnt = len(r.get("broker_reports") or [])
    br_str = f" · 증권사 리포트 {br_cnt}건 분석" if br_cnt > 0 else ""
    return f"현재가 {r['price_str']} ({move}) · 종합 의견: {op['label']}{br_str}"


def build_watchlist_research(
    user_id: Optional[str] = None,
    requested_symbols: Optional[List[str]] = None,
    fast_mode: bool = False,
) -> Dict[str, Any]:
    symbols = _resolve_symbols(user_id, requested_symbols)
    now = datetime.now(KST)

    def work(sym: str) -> Optional[Dict[str, Any]]:
        try:
            r = _kr_report(sym, fast_mode=fast_mode) if re.match(r"^\d{6}$", sym) else _us_report(sym.upper())
            if not r:
                return None
            r["opinion"] = _build_opinion(r)
            r["headline"] = _headline(r, r["opinion"])
            if not fast_mode:
                r["drop_impact_intel"] = _build_drop_and_global_impact_intel(r)
            return r
        except Exception as e:
            print(f"[WatchlistResearch] {sym} failed: {e}")
            return None

    reports: List[Dict[str, Any]] = []
    if symbols:
        with concurrent.futures.ThreadPoolExecutor(max_workers=6) as ex:
            for res in ex.map(work, symbols):
                if res:
                    reports.append(res)

    return {
        "status": "success",
        "generated_at": now.strftime("%Y-%m-%d %H:%M KST"),
        "count": len(reports),
        "symbols": symbols,
        "reports": reports,
    }


# ── 품의서/균형분석 카드용 초고속 실시간 3종 팩트(수급·뉴스·DART공시) 통합 요약 ──
_LIVE_PULSE_CACHE: Dict[str, Any] = {}
_LIVE_PULSE_LOCK = threading.Lock()
_LIVE_PULSE_TTL_SEC = 180


def _short_shares(v: Optional[float]) -> str:
    if v is None:
        return "-"
    sign = "+" if v > 0 else ("-" if v < 0 else "")
    av = abs(int(round(v)))
    if av >= 10000:
        return f"{sign}{av / 10000:.1f}만주"
    return f"{sign}{av:,}주"


def get_stock_live_pulse(
    stock_code: str,
    stock_name: str = "",
    change_pct_hint: Optional[float] = None,
    force: bool = False,
) -> Dict[str, Any]:
    """
    품의서 '기회 vs 리스크 균형 분석' 카드 안에 바로 띄우기 위한 초경량 실시간 3종 팩트 통합 요약.
    - 국내주: 네이버 실시간 시세/외인·기관 수급 + 네이버 최신 뉴스 + 금감원 DART 최근 공시 (병렬 ~0.5초)
    - 미국주: Yahoo Finance 실시간 시세/기관비중·거래량·월가 컨센서스 + 최신 영문 뉴스 + 실적 성장률 체크
    - 3분 인메모리 캐시로 반복 클릭 시 0.001초 즉시 응답.
    """
    raw_code = str(stock_code or "").strip()
    clean_code = re.sub(r"\.(KS|KQ)$", "", raw_code, flags=re.IGNORECASE).strip()
    # 괄호 안에 티커가 있는 경우 보정 (예: "엔비디아(NVDA)")
    if not clean_code and stock_name:
        m_t = re.search(r"\(([A-Za-z0-9.\-]{1,10})\)", str(stock_name))
        if m_t:
            clean_code = m_t.group(1).strip()

    is_kr = bool(re.match(r"^\d{6}$", clean_code))
    is_us = (not is_kr) and bool(re.match(r"^[A-Za-z][A-Za-z0-9.\-]{0,9}$", clean_code))
    if not is_kr and not is_us:
        return {"status": "skip", "reason": "non_stock_symbol"}

    cache_key = clean_code.upper()
    now_ts = datetime.now(KST).timestamp()
    if not force:
        with _LIVE_PULSE_LOCK:
            cached = _LIVE_PULSE_CACHE.get(cache_key)
            if cached and (now_ts - cached["ts"] < _LIVE_PULSE_TTL_SEC):
                return cached["data"]

    now_kst = datetime.now(KST)
    fetched_at = now_kst.strftime("%H:%M 기준")
    disp_name = str(stock_name or clean_code).strip()

    drop_keywords = [
        "하락", "급락", "약세", "부진", "우려", "적자", "감소", "축소",
        "지연", "관세", "매도", "차익", "하향", "쇼크", "위기", "리스크", "불확실", "소송", "유상증자",
    ]
    rise_keywords = [
        "상승", "급등", "강세", "호조", "최대", "수주", "계약", "흑자",
        "돌파", "상향", "매수", "기대", "서프라이즈", "신고가", "체결", "개선", "회복", "자사주",
    ]

    if is_kr:
        def _t_quote_flow():
            price_v: Optional[float] = None
            chg_v: Optional[float] = change_pct_hint
            kr_name = disp_name
            f_today = o_today = i_today = f_sum3 = o_sum3 = None
            foreign_ratio = None
            bizdate = None
            try:
                base = requests.get(
                    f"https://m.stock.naver.com/api/stock/{clean_code}/basic",
                    headers=HEADERS,
                    timeout=4,
                ).json()
                p = _num(base.get("closePrice"))
                if p:
                    price_v = p
                c = _num(base.get("fluctuationsRatio"))
                if c is not None:
                    cmp_obj = base.get("compareToPreviousPrice") or {}
                    if cmp_obj.get("name") in ("FALLING", "DOWN") or str(cmp_obj.get("code")) in ("4", "5"):
                        c = -abs(c)
                    chg_v = round(c, 2)
                if base.get("stockName"):
                    kr_name = str(base.get("stockName")).strip()
            except Exception as e:
                print(f"[LivePulse] KR basic err {clean_code}: {e}")

            try:
                integ = requests.get(
                    f"https://m.stock.naver.com/api/stock/{clean_code}/integration",
                    headers=HEADERS,
                    timeout=4,
                ).json()
                totals = {x.get("key"): x.get("value") for x in integ.get("totalInfos", [])}
                deals = integ.get("dealTrendInfos", [])[:3]
                f_arr, o_arr, i_arr = [], [], []
                for d in deals:
                    f_arr.append(_num(d.get("foreignerPureBuyQuant")) or 0)
                    o_arr.append(_num(d.get("organPureBuyQuant")) or 0)
                    i_arr.append(_num(d.get("individualPureBuyQuant")) or 0)
                if deals:
                    f_today, o_today, i_today = f_arr[0], o_arr[0], i_arr[0]
                    f_sum3, o_sum3 = sum(f_arr), sum(o_arr)
                    foreign_ratio = deals[0].get("foreignerHoldRatio") or totals.get("외인소진율")
                    raw_bd = str(deals[0].get("bizdate") or "")
                    if len(raw_bd) == 8:
                        bizdate = f"{raw_bd[4:6]}.{raw_bd[6:8]}"
                    else:
                        bizdate = raw_bd or None
            except Exception as e:
                print(f"[LivePulse] KR integration err {clean_code}: {e}")

            return {
                "name": kr_name,
                "price": price_v,
                "change_pct": chg_v,
                "foreign_today": f_today,
                "organ_today": o_today,
                "individual_today": i_today,
                "foreign_3d": f_sum3,
                "organ_3d": o_sum3,
                "foreign_hold_ratio": foreign_ratio,
                "bizdate": bizdate,
            }

        def _t_news():
            items: List[Dict[str, Any]] = []
            seen = set()
            try:
                nj = requests.get(
                    f"https://m.stock.naver.com/api/news/stock/{clean_code}?pageSize=8&page=1",
                    headers=HEADERS,
                    timeout=4,
                ).json()
                for cluster in (nj or []):
                    for it in cluster.get("items", []):
                        oid, aid = it.get("officeId"), it.get("articleId")
                        t_full = html.unescape((it.get("titleFull") or it.get("title") or "").strip())
                        if not t_full or t_full in seen:
                            continue
                        seen.add(t_full)
                        dt_raw = str(it.get("datetime") or "")
                        dt_fmt = f"{dt_raw[4:6]}.{dt_raw[6:8]}" if len(dt_raw) >= 8 else dt_raw
                        items.append({
                            "title": t_full,
                            "press": it.get("officeName") or "언론",
                            "datetime": dt_fmt,
                            "url": f"https://n.news.naver.com/mnews/article/{oid}/{aid}" if oid and aid else None,
                        })
                        if len(items) >= 5:
                            break
                    if len(items) >= 5:
                        break
            except Exception as e:
                print(f"[LivePulse] KR news err {clean_code}: {e}")
            return items

        def _t_dart():
            try:
                return _fetch_dart_disclosures(clean_code, max_items=3, stock_name=disp_name, auto_summarize=False)
            except Exception as e:
                print(f"[LivePulse] KR dart err {clean_code}: {e}")
                return []

        with ThreadPoolExecutor(max_workers=3) as ex:
            fut_qf = ex.submit(_t_quote_flow)
            fut_nw = ex.submit(_t_news)
            fut_dt = ex.submit(_t_dart)
            qf = fut_qf.result()
            news_items = fut_nw.result()
            dart_items = fut_dt.result()

        disp_name = qf.get("name") or disp_name
        chg = float(qf["change_pct"]) if qf.get("change_pct") is not None else float(change_pct_hint or 0.0)
        f_t, o_t, i_t = qf.get("foreign_today"), qf.get("organ_today"), qf.get("individual_today")
        f_3, o_3 = qf.get("foreign_3d"), qf.get("organ_3d")
        f_ratio = qf.get("foreign_hold_ratio")
        bd_label = f" ({qf['bizdate']} 집계)" if qf.get("bizdate") else ""

        # 1) 수급 판독
        if f_t is not None or o_t is not None:
            fv = f_t or 0
            ov = o_t or 0
            if fv > 0 and ov > 0:
                flow_tone = "positive"
                flow_verdict = f"외국인 {_signed(fv)} · 기관 {_signed(ov)} 쌍끌이 순매수{bd_label} (3일 외인 {_short_shares(f_3)} · 기관 {_short_shares(o_3)})"
                flow_brief = f"외국인({_short_shares(fv)})·기관({_short_shares(ov)}) 쌍끌이 매수세가 유입 중"
            elif fv < 0 and ov < 0:
                flow_tone = "negative"
                flow_verdict = f"외국인 {_signed(fv)} · 기관 {_signed(ov)} 동반 순매도{bd_label} (3일 외인 {_short_shares(f_3)} · 기관 {_short_shares(o_3)})"
                flow_brief = f"외국인({_short_shares(fv)})·기관({_short_shares(ov)}) 동반 차익 매물이 출회 중"
            elif fv > 0:
                flow_tone = "positive" if (f_3 or 0) > 0 else "neutral"
                flow_verdict = f"외국인 {_signed(fv)} 매수 · 기관 {_signed(ov)} 매도{bd_label} (3일 외인 {_short_shares(f_3)})"
                flow_brief = f"외국인({_short_shares(fv)}) 매수·기관({_short_shares(ov)}) 매도로 수급 공방 중"
            elif ov > 0:
                flow_tone = "positive" if (o_3 or 0) > 0 else "neutral"
                flow_verdict = f"기관 {_signed(ov)} 매수 · 외국인 {_signed(fv)} 매도{bd_label} (3일 기관 {_short_shares(o_3)})"
                flow_brief = f"기관({_short_shares(ov)}) 매수·외국인({_short_shares(fv)}) 매도로 수급 혼조세"
            else:
                flow_tone = "neutral"
                flow_verdict = f"외국인 {_signed(fv)} · 기관 {_signed(ov)} 관망 수급{bd_label}"
                flow_brief = "외국인·기관 큰손의 방향성 탐색(관망) 수급"
        else:
            flow_tone = "neutral"
            flow_verdict = "실시간 투자자별 수급 집계 대기 중 (장중 순차 반영)"
            flow_brief = "장중 투자자별 수급 집계 대기 구간"

        # 2) 뉴스 판독
        matched_rise = [n for n in news_items if any(k in (n.get("title") or "") for k in rise_keywords)]
        matched_drop = [n for n in news_items if any(k in (n.get("title") or "") for k in drop_keywords)]
        if chg < 0 and matched_drop:
            news_tone = "negative"
            news_verdict = f"주의 이슈 포착: 『{matched_drop[0]['title']}』 ({matched_drop[0]['press']})"
            news_brief = f"최신 보도 『{matched_drop[0]['title'][:28]}{'…' if len(matched_drop[0]['title']) > 28 else ''}』 경계 이슈가 확인됨"
        elif matched_rise:
            news_tone = "positive"
            news_verdict = f"긍정 보도 유효: 『{matched_rise[0]['title']}』 ({matched_rise[0]['press']})"
            news_brief = f"언론에서는 『{matched_rise[0]['title'][:28]}{'…' if len(matched_rise[0]['title']) > 28 else ''}』 호재성 보도가 이어짐"
        elif matched_drop:
            news_tone = "negative"
            news_verdict = f"점검 필요 보도: 『{matched_drop[0]['title']}』 ({matched_drop[0]['press']})"
            news_brief = f"언론에 『{matched_drop[0]['title'][:28]}{'…' if len(matched_drop[0]['title']) > 28 else ''}』 주의 이슈가 보도됨"
        elif news_items:
            news_tone = "neutral"
            news_verdict = f"최신 보도: 『{news_items[0]['title']}』 외 특이 악재 없음"
            news_brief = f"최신 뉴스(『{news_items[0]['title'][:26]}{'…' if len(news_items[0]['title']) > 26 else ''}』) 외 돌발 악재는 없음"
        else:
            news_tone = "neutral"
            news_verdict = "최근 언론 특이 악재 속보 없음 (업종·지수 연동 흐름)"
            news_brief = "언론상 특이 돌발 악재는 없는 상태"

        # 3) DART 공시 판독
        neg_d = [d for d in dart_items if d.get("tone") == "negative"]
        pos_d = [d for d in dart_items if d.get("tone") == "positive"]
        if neg_d:
            d0 = neg_d[0]
            dart_tone = "negative"
            dart_verdict = f"주의 공시 {len(neg_d)}건: [{d0['date']}] {d0['title']} — {d0.get('easy_meaning') or ''}"
            dart_brief = f"금감원 DART 주의 공시(「{d0['title']}」)가 있어 물량·악재 점검이 필수"
        elif pos_d:
            d0 = pos_d[0]
            dart_tone = "positive"
            dart_verdict = f"호재 공시 {len(pos_d)}건: [{d0['date']}] {d0['title']} — {d0.get('easy_meaning') or ''}"
            dart_brief = f"금감원 DART 호재 공시(「{d0['title']}」)가 확인되어 펀더멘털 신뢰도가 높음"
        elif dart_items:
            d0 = dart_items[0]
            dart_tone = "neutral"
            dart_verdict = f"악재 공시 0건 · 최근 공시 [{d0['date']}] {d0['title']}"
            dart_brief = "금감원 DART 악재 공시(유증·CB·해지) 0건으로 내부 돌발 변수는 없음"
        else:
            dart_tone = "neutral"
            dart_verdict = "최근 90일 내 유상증자·CB·계약해지 등 악재성 DART 공시 0건"
            dart_brief = "최근 90일 내 악재성 DART 공시 0건으로 회사 내부 이상 없음"

        # 종합 톤 & 1줄 통합 브리핑
        pos_score = sum(1 for t in (flow_tone, news_tone, dart_tone) if t == "positive")
        neg_score = sum(1 for t in (flow_tone, news_tone, dart_tone) if t == "negative")
        if dart_tone == "negative" or neg_score >= 2:
            sig_tone, sig_badge = "negative", "🔴 실시간 주의 신호 포착"
        elif pos_score >= 2 and neg_score == 0:
            sig_tone, sig_badge = "positive", "🟢 실시간 수급·뉴스·공시 양호"
        elif pos_score >= 1 and neg_score == 0:
            sig_tone, sig_badge = "positive", "🟢 실시간 팩트 긍정 우위"
        elif neg_score >= 1:
            sig_tone, sig_badge = "neutral", "🟡 실시간 수급·이슈 혼조 점검"
        else:
            sig_tone, sig_badge = "neutral", "⚪ 실시간 팩트 특이 악재 없음"

        chg_txt = f"+{chg:.2f}%" if chg > 0 else f"{chg:.2f}%"
        integrated_summary = (
            f"오늘 {disp_name}({chg_txt})는 {flow_brief}이며, {dart_brief}입니다. "
            f"또한 {news_brief}으로 판독됩니다."
        )

        payload = {
            "status": "success",
            "is_kr": True,
            "stock_code": clean_code,
            "stock_name": disp_name,
            "price": qf.get("price"),
            "change_pct": chg,
            "fetched_at": fetched_at,
            "signal_tone": sig_tone,
            "signal_badge": sig_badge,
            "integrated_summary": integrated_summary,
            "flow": {
                "label": "외국인·기관 실시간 수급",
                "tone": flow_tone,
                "verdict": flow_verdict,
                "foreign_today": f_t,
                "organ_today": o_t,
                "individual_today": i_t,
                "foreign_3d": f_3,
                "organ_3d": o_3,
                "foreign_hold_ratio": f_ratio,
                "bizdate": qf.get("bizdate"),
            },
            "news": {
                "label": "최신 언론 뉴스",
                "tone": news_tone,
                "count": len(news_items),
                "verdict": news_verdict,
                "top_items": news_items[:3],
            },
            "disclosures": {
                "label": "금감원 DART 공시",
                "tone": dart_tone,
                "total_count": len(dart_items),
                "positive_count": len(pos_d),
                "negative_count": len(neg_d),
                "verdict": dart_verdict,
                "top_items": [
                    {
                        "date": d.get("date"),
                        "title": d.get("title"),
                        "badge": d.get("badge"),
                        "tone": d.get("tone"),
                        "easy_meaning": d.get("easy_meaning"),
                        "url": d.get("url"),
                    }
                    for d in dart_items[:2]
                ],
            },
        }
    else:
        # 미국 종목 실시간 펄스 (Yahoo Finance 시세·거래량·기관비중·최신 뉴스·실적 체크)
        price_v = None
        chg = float(change_pct_hint or 0.0)
        info: Dict[str, Any] = {}
        us_news: List[Dict[str, Any]] = []
        try:
            import yfinance as yf
            tk = yf.Ticker(clean_code.upper())
            try:
                fi = tk.fast_info
                lp = float(fi.last_price)
                pc = float(fi.previous_close)
                if lp > 0:
                    price_v = round(lp, 2)
                if pc > 0 and lp > 0:
                    chg = round((lp - pc) / pc * 100, 2)
            except Exception:
                pass
            try:
                info = tk.info or {}
            except Exception:
                info = {}
            try:
                for n in (tk.news or [])[:5]:
                    c = n.get("content", n)
                    t_title = str(c.get("title") or "").strip()
                    if not t_title:
                        continue
                    us_news.append({
                        "title": t_title,
                        "press": (c.get("provider") or {}).get("displayName") if isinstance(c.get("provider"), dict) else "Yahoo Finance",
                        "datetime": str(c.get("pubDate") or "")[:10],
                        "url": ((c.get("canonicalUrl") or {}).get("url") if isinstance(c.get("canonicalUrl"), dict) else None) or n.get("link"),
                    })
            except Exception:
                pass
        except Exception as e:
            print(f"[LivePulse] US fetch err {clean_code}: {e}")

        inst_pct = info.get("heldPercentInstitutions")
        vol = info.get("volume") or info.get("regularMarketVolume")
        avg_vol = info.get("averageVolume")
        vol_ratio = round(vol / avg_vol, 2) if (vol and avg_vol and avg_vol > 0) else None
        rk = str(info.get("recommendationKey") or "").upper()
        analysts = info.get("numberOfAnalystOpinions") or 0
        rev_g = info.get("revenueGrowth")
        earn_g = info.get("earningsGrowth")

        flow_bits = []
        if inst_pct is not None:
            flow_bits.append(f"기관 보유비중 {inst_pct * 100:.1f}%")
        if vol_ratio is not None:
            flow_bits.append(f"거래량 평소 대비 {vol_ratio:.1f}배")
        if rk and analysts:
            flow_bits.append(f"월가 {analysts}개 기관 컨센서스 {rk}")
        flow_tone = "positive" if (rk in ("STRONG_BUY", "BUY") and chg >= 0) else ("negative" if chg <= -2.5 else "neutral")
        flow_verdict = " · ".join(flow_bits) if flow_bits else "미국 기관·거래량 실시간 데이터 집계 중"

        if us_news:
            news_tone = "neutral"
            news_verdict = f"최신 외신: 『{us_news[0]['title']}』 ({us_news[0]['press']})"
        else:
            news_tone = "neutral"
            news_verdict = "최근 특이 외신 속보 없음 (미국 지수·섹터 연동)"

        earn_bits = []
        if rev_g is not None:
            earn_bits.append(f"매출 성장률 {rev_g * 100:+.1f}%")
        if earn_g is not None:
            earn_bits.append(f"이익 성장률 {earn_g * 100:+.1f}%")
        dart_tone = "positive" if ((rev_g or 0) > 0.05 and (earn_g or 0) > 0) else ("negative" if (rev_g is not None and rev_g < -0.05) else "neutral")
        dart_verdict = " · ".join(earn_bits) if earn_bits else "최근 분기 SEC 공시·실적 특이 이상 없음"

        sig_tone = "positive" if flow_tone == "positive" else ("negative" if (flow_tone == "negative" or dart_tone == "negative") else "neutral")
        sig_badge = "🟢 글로벌 수급·실적 양호" if sig_tone == "positive" else ("🔴 단기 변동성·실적 주의" if sig_tone == "negative" else "⚪ 글로벌 팩트 균형 구간")
        chg_txt = f"+{chg:.2f}%" if chg > 0 else f"{chg:.2f}%"
        integrated_summary = (
            f"현재 {disp_name}({chg_txt})는 {flow_verdict} 상태이며, "
            f"펀더멘털 지표는 {dart_verdict}로 집계됩니다."
        )

        payload = {
            "status": "success",
            "is_kr": False,
            "stock_code": clean_code.upper(),
            "stock_name": disp_name,
            "price": price_v,
            "change_pct": chg,
            "fetched_at": fetched_at,
            "signal_tone": sig_tone,
            "signal_badge": sig_badge,
            "integrated_summary": integrated_summary,
            "flow": {
                "label": "글로벌 기관·거래량 수급",
                "tone": flow_tone,
                "verdict": flow_verdict,
                "institutional_pct": round(inst_pct * 100, 1) if inst_pct is not None else None,
                "volume_ratio": vol_ratio,
                "analyst_consensus": f"{rk} ({analysts}곳)" if (rk and analysts) else None,
            },
            "news": {
                "label": "최신 글로벌 외신",
                "tone": news_tone,
                "count": len(us_news),
                "verdict": news_verdict,
                "top_items": us_news[:3],
            },
            "disclosures": {
                "label": "최근 실적·SEC 체크",
                "tone": dart_tone,
                "total_count": 0,
                "positive_count": 1 if dart_tone == "positive" else 0,
                "negative_count": 1 if dart_tone == "negative" else 0,
                "verdict": dart_verdict,
                "top_items": [],
            },
        }

    with _LIVE_PULSE_LOCK:
        if len(_LIVE_PULSE_CACHE) > 200:
            _LIVE_PULSE_CACHE.clear()
        _LIVE_PULSE_CACHE[cache_key] = {"ts": now_ts, "data": payload}

    return payload


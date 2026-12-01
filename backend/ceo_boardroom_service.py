# -*- coding: utf-8 -*-
"""
실시간 5인 임원 투자심의위원회 (Live Executive Boardroom Engine)
- 고정 대본(템플릿) 없이, 실제 오늘의 시세·외인/기관 수급·DART 공시 원문 요약·증권사 리포트·최신 뉴스·글로벌 매크로와
  대표이사의 직접 질문을 5인 임원(정유진 비서실장, 박진우 리서치부사장, 김도현 퀀트상무, 최서연 CRO, 이준호 글로벌이사)에게
  제공하여 1차 입장 발표 → 2차 임원 간 실명 반박·격론 → 4인 공개 표결 → 최종 결의안 도출을 실시간으로 수행합니다.
- 대표이사 추가 반론/질문 시 이전 회의 맥락을 이어받아 속개 회의(Follow-up Round)를 진행합니다.
"""
import os
import re
import json
import time
import threading
import concurrent.futures
from datetime import datetime, timezone, timedelta
from typing import Any, Dict, List, Optional, Tuple

import requests

KST = timezone(timedelta(hours=9))
HEADERS = {"User-Agent": "Mozilla/5.0"}
MEETING_CACHE_FILE = os.path.join(os.path.dirname(__file__), "data", "ceo_live_meetings_cache.json")
_MEETING_CACHE_LOCK = threading.Lock()

MACRO_KEYWORDS = [
    "전체 시장", "시장 전체", "오늘 장세", "오늘 증시", "코스피", "코스닥", "거시경제",
    "매크로", "모닝", "특보", "시황", "미국장", "나스닥", "환율", "유가",
]

KR_GLOBAL_ALIAS = {
    "엔비디아": "NVDA", "nvidia": "NVDA", "nvda": "NVDA",
    "테슬라": "TSLA", "tesla": "TSLA", "tsla": "TSLA",
    "애플": "AAPL", "apple": "AAPL", "aapl": "AAPL",
    "마이크로소프트": "MSFT", "msft": "MSFT",
    "구글": "GOOGL", "알파벳": "GOOGL", "googl": "GOOGL",
    "아마존": "AMZN", "amzn": "AMZN",
    "메타": "META", "meta": "META",
    "팔란티어": "PLTR", "pltr": "PLTR",
    "브로드컴": "AVGO", "avgo": "AVGO",
    "amd": "AMD", "tsmc": "TSM",
}


def _load_meeting_cache() -> Dict[str, Any]:
    with _MEETING_CACHE_LOCK:
        if os.path.exists(MEETING_CACHE_FILE):
            try:
                with open(MEETING_CACHE_FILE, "r", encoding="utf-8") as f:
                    data = json.load(f)
                    if isinstance(data, dict):
                        return data
            except Exception as e:
                print(f"[BoardroomLive] Cache load error: {e}")
        return {}


def _upsert_meeting_cache(cache_key: str, record: Dict[str, Any]) -> None:
    if not cache_key or not isinstance(record, dict):
        return
    with _MEETING_CACHE_LOCK:
        try:
            os.makedirs(os.path.dirname(MEETING_CACHE_FILE), exist_ok=True)
            latest: Dict[str, Any] = {}
            if os.path.exists(MEETING_CACHE_FILE):
                try:
                    with open(MEETING_CACHE_FILE, "r", encoding="utf-8") as f:
                        loaded = json.load(f)
                        if isinstance(loaded, dict):
                            latest = loaded
                except Exception:
                    latest = {}
            # 최근 40건만 유지 (디스크 비대화 방지)
            today_prefix = datetime.now(KST).strftime("%Y%m%d")
            pruned = {k: v for k, v in latest.items() if k.startswith(today_prefix)}
            pruned[cache_key] = record
            if len(pruned) > 40:
                keys = list(pruned.keys())[-40:]
                pruned = {k: pruned[k] for k in keys}
            tmp_path = f"{MEETING_CACHE_FILE}.tmp"
            with open(tmp_path, "w", encoding="utf-8") as f:
                json.dump(pruned, f, ensure_ascii=False, indent=2)
            os.replace(tmp_path, MEETING_CACHE_FILE)
        except Exception as e:
            print(f"[BoardroomLive] Cache save error: {e}")


def _fetch_live_macro_snapshot() -> Dict[str, Any]:
    """오늘 실제 글로벌 거시지표(나스닥 선물, 원/달러 환율, WTI 유가, 코스피, VIX)를 병렬 조회합니다."""
    import yfinance as yf

    tickers = [
        ("nq", "NQ=F", "나스닥100 선물", "pt"),
        ("fx", "USDKRW=X", "원/달러 환율", "원"),
        ("oil", "CL=F", "WTI 국제유가", "$"),
        ("kospi", "^KS11", "코스피 지수", "pt"),
        ("vix", "^VIX", "변동성(VIX)", ""),
    ]

    def _one(item: Tuple[str, str, str, str]) -> Tuple[str, Dict[str, Any]]:
        key, sym, label, unit = item
        try:
            fi = yf.Ticker(sym).fast_info
            last_p = float(fi.last_price)
            prev_p = float(fi.previous_close)
            chg = round((last_p - prev_p) / prev_p * 100, 2) if prev_p else 0.0
            if unit == "$":
                val_str = f"${last_p:,.2f}"
            elif unit == "원":
                val_str = f"{last_p:,.1f}원"
            elif unit == "pt":
                val_str = f"{last_p:,.1f}"
            else:
                val_str = f"{last_p:,.2f}"
            return key, {"label": label, "value": val_str, "change_pct": chg}
        except Exception:
            return key, {"label": label, "value": "집계 중", "change_pct": 0.0}

    snap: Dict[str, Any] = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as ex:
        for k, v in ex.map(_one, tickers):
            snap[k] = v
    return snap


def _resolve_target_symbol(target: str) -> Tuple[str, str]:
    """
    종목명·코드·시장 키워드를 정규화합니다.
    Returns (mode, symbol_or_label) where mode in ('stock', 'market').
    """
    raw = (target or "").strip()
    if not raw:
        return "market", "전체 시장 시황"

    low = raw.lower().replace(" ", "")
    if any(mk.replace(" ", "") in low for mk in MACRO_KEYWORDS):
        return "market", raw

    if raw.lower() in KR_GLOBAL_ALIAS:
        return "stock", KR_GLOBAL_ALIAS[raw.lower()]
    if low in KR_GLOBAL_ALIAS:
        return "stock", KR_GLOBAL_ALIAS[low]

    if re.match(r"^\d{6}$", raw):
        return "stock", raw
    if re.match(r"^[A-Za-z]{1,6}(\.[A-Za-z]{1,2})?$", raw):
        return "stock", raw.upper()

    # 괄호 안 코드 추출 예: "삼성중공업 (010140)" 또는 "알파벳(GOOGL)"
    m_code = re.search(r"\((\d{6}|[A-Za-z]{1,6})\)", raw)
    if m_code:
        return "stock", m_code.group(1).upper()

    try:
        from stock_names import STOCK_MAP
        if raw in STOCK_MAP:
            return "stock", STOCK_MAP[raw]
        for k, v in STOCK_MAP.items():
            if k.replace(" ", "") == low:
                return "stock", v
    except Exception:
        pass

    # 네이버 종목 자동완성으로 국내·해외 종목 코드 실시간 탐색
    try:
        r = requests.get(
            "https://ac.stock.naver.com/ac",
            params={"q": raw, "target": "stock"},
            headers=HEADERS,
            timeout=4,
        )
        if r.status_code == 200:
            items = r.json().get("items") or []
            for it in items:
                code = str(it.get("code") or "").strip()
                if re.match(r"^\d{6}$", code):
                    return "stock", code
            for it in items:
                code = str(it.get("code") or "").strip()
                if code:
                    return "stock", code.split(".")[0].upper()
    except Exception:
        pass

    return "stock", raw


def _gather_live_meeting_facts(target: str) -> Dict[str, Any]:
    """실제 임원회의 테이블 위에 올릴 오늘 실시간 팩트 묶음을 병렬 수집합니다."""
    mode, resolved = _resolve_target_symbol(target)

    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
        macro_fut = ex.submit(_fetch_live_macro_snapshot)
        report_fut = None
        if mode == "stock":
            from watchlist_research_service import build_watchlist_research
            report_fut = ex.submit(build_watchlist_research, None, [resolved], True)

        macro = macro_fut.result()
        stock_report = None
        if report_fut is not None:
            try:
                res = report_fut.result()
                reps = res.get("reports") or []
                if reps:
                    stock_report = reps[0]
            except Exception as e:
                print(f"[BoardroomLive] stock report fetch error ({resolved}): {e}")

    if not stock_report:
        # 전체 시장 모드 또는 종목 조회 실패 시 매크로 종합 회의
        return {
            "mode": "market",
            "target_name": target.strip() if target.strip() else "오늘 한국·미국 증시 종합",
            "target_code": "MARKET",
            "macro": macro,
            "stock_report": None,
            "fact_cards": [
                {
                    "label": macro["kospi"]["label"],
                    "value": macro["kospi"]["value"],
                    "sub": f"{macro['kospi']['change_pct']:+.2f}%",
                    "tone": "positive" if macro["kospi"]["change_pct"] >= 0 else "negative",
                },
                {
                    "label": macro["nq"]["label"],
                    "value": macro["nq"]["value"],
                    "sub": f"{macro['nq']['change_pct']:+.2f}%",
                    "tone": "positive" if macro["nq"]["change_pct"] >= 0 else "negative",
                },
                {
                    "label": macro["fx"]["label"],
                    "value": macro["fx"]["value"],
                    "sub": f"{macro['fx']['change_pct']:+.2f}%",
                    "tone": "negative" if macro["fx"]["change_pct"] >= 0.4 else "positive",
                },
                {
                    "label": macro["oil"]["label"],
                    "value": macro["oil"]["value"],
                    "sub": f"{macro['oil']['change_pct']:+.2f}% · VIX {macro['vix']['value']}",
                    "tone": "neutral",
                },
            ],
        }

    # 개별 종목 팩트 카드 4개 구성
    chg = float(stock_report.get("change_pct") or 0.0)
    cons = stock_report.get("consensus") or {}
    fl = stock_report.get("flow") or {}
    tech = stock_report.get("technicals") or {}
    discs = stock_report.get("disclosures") or []
    brs = stock_report.get("broker_reports") or []

    f_today = fl.get("foreign_today")
    o_today = fl.get("organ_today")
    if f_today is not None or o_today is not None:
        flow_val = f"외인 {int(f_today or 0):+,}주"
        flow_sub = f"기관 {int(o_today or 0):+,}주 · 3일 외인 {int(fl.get('foreign_3d') or 0):+,}주"
        flow_tone = "positive" if (f_today or 0) > 0 and (o_today or 0) >= 0 else ("negative" if (f_today or 0) < 0 and (o_today or 0) < 0 else "neutral")
    else:
        flow_val = f"52주 {stock_report.get('range_pos', '-')}%"
        flow_sub = f"{stock_report.get('low52_str') or '-'} ~ {stock_report.get('high52_str') or '-'}"
        flow_tone = "neutral"

    ma50_val = tech.get("ma50")
    ma50_str = (f"{int(round(ma50_val)):,}원" if stock_report.get("category") == "kr_stock" else f"${ma50_val:,.2f}") if ma50_val else "-"
    top_disc_title = discs[0].get("title") if discs else (f"증권사 리포트 {len(brs)}건" if brs else "특이 공시 없음")
    support_monitor = stock_report.get("support_monitor")

    if isinstance(support_monitor, dict) and support_monitor.get("status_short"):
        sm_tone = support_monitor.get("status_tone")
        card4 = {
            "label": "🛡️ 바닥 지지력 판독",
            "value": support_monitor.get("status_short"),
            "sub": f"{support_monitor.get('key_floor_name')} {support_monitor.get('key_floor_str')} · 체크 {support_monitor.get('passed_checks')}/{support_monitor.get('total_checks')}",
            "tone": "positive" if sm_tone in ("positive", "safe") else ("negative" if sm_tone == "negative" else "neutral"),
        }
    else:
        card4 = {
            "label": "50일선 · 최신 공시",
            "value": f"50일선 {ma50_str}",
            "sub": f"{tech.get('trend_signal') or ''} · {top_disc_title[:18]}",
            "tone": "neutral",
        }

    return {
        "mode": "stock",
        "target_name": stock_report.get("stock_name") or resolved,
        "target_code": stock_report.get("stock_code") or resolved,
        "macro": macro,
        "stock_report": stock_report,
        "support_monitor": support_monitor,
        "fact_cards": [
            {
                "label": "실시간 현재가",
                "value": stock_report.get("price_str") or "-",
                "sub": f"{chg:+.2f}% · 52주 하단대비 {stock_report.get('range_pos', '-')}%",
                "tone": "positive" if chg > 0 else ("negative" if chg < 0 else "neutral"),
            },
            {
                "label": "증권사 목표가",
                "value": cons.get("target_mean_str") or "집계 중",
                "sub": f"상승여력 {cons['upside_pct']:+.1f}%" if cons.get("upside_pct") is not None else f"리포트 {len(brs)}건",
                "tone": "positive" if (cons.get("upside_pct") or 0) > 10 else "neutral",
            },
            {
                "label": "오늘 수급 (큰손)",
                "value": flow_val,
                "sub": flow_sub,
                "tone": flow_tone,
            },
            card4,
        ],
    }


def _compute_user_holding_metrics(
    facts: Dict[str, Any],
    avg_buy_price: Optional[float],
    holding_qty: Optional[float],
    purchases: Optional[List[Dict[str, Any]]],
    capital_krw: int,
) -> Optional[Dict[str, Any]]:
    """
    대표님의 실제 매입 평단가·보유 수량·분할 매수 이력과 오늘 실시간 현재가를 비교해
    정확한 평가손익, 수익률, 본전 회복 필요 상승률, 추가 물타기 시 예상 평단가를 산출합니다.
    """
    clean_purchases: List[Dict[str, Any]] = []
    for p in purchases or []:
        if isinstance(p, dict):
            try:
                bp = float(p.get("buy_price") or 0)
                qt = float(p.get("quantity") or 0)
                if bp > 0 and qt > 0:
                    clean_purchases.append({
                        "buy_price": bp,
                        "quantity": qt,
                        "purchase_date": str(p.get("purchase_date") or "").strip(),
                    })
            except Exception:
                pass

    eff_avg = float(avg_buy_price or 0)
    eff_qty = float(holding_qty or 0)

    if eff_avg <= 0 and clean_purchases:
        tot_q = sum(p["quantity"] for p in clean_purchases)
        tot_cost = sum(p["buy_price"] * p["quantity"] for p in clean_purchases)
        if tot_q > 0:
            eff_avg = tot_cost / tot_q
            if eff_qty <= 0:
                eff_qty = tot_q

    if eff_avg <= 0:
        return None

    rep = facts.get("stock_report") or {}
    is_us = rep.get("category") == "us_stock"
    cur_price = float(rep.get("price") or 0)

    def _fmt_p(val: float) -> str:
        return f"${val:,.2f}" if is_us else f"{int(round(val)):,}원"

    pnl_pct = round(((cur_price - eff_avg) / eff_avg) * 100, 2) if cur_price > 0 else None
    breakeven_need_pct = round(((eff_avg - cur_price) / cur_price) * 100, 2) if (cur_price > 0 and cur_price < eff_avg) else 0.0

    invested_amt = eff_avg * eff_qty if eff_qty > 0 else 0.0
    eval_amt = cur_price * eff_qty if (eff_qty > 0 and cur_price > 0) else 0.0
    pnl_amt = eval_amt - invested_amt if (eff_qty > 0 and cur_price > 0) else None

    # 추가 물타기(대표님 기준금 capital_krw 투입 시) 시뮬레이션 (국내주식 기준)
    water_sim = None
    if not is_us and cur_price > 0 and eff_qty > 0 and capital_krw >= cur_price:
        add_shares = int(capital_krw // cur_price)
        if add_shares > 0:
            new_qty = eff_qty + add_shares
            new_avg = (invested_amt + add_shares * cur_price) / new_qty
            water_sim = {
                "add_shares": add_shares,
                "add_amount_str": f"{int(round(add_shares * cur_price)):,}원",
                "new_total_qty": new_qty,
                "new_avg_price": new_avg,
                "new_avg_price_str": _fmt_p(new_avg),
            }

    return {
        "is_us": is_us,
        "avg_buy_price": eff_avg,
        "avg_buy_price_str": _fmt_p(eff_avg),
        "holding_qty": eff_qty,
        "holding_qty_str": (f"{int(eff_qty):,}주" if eff_qty == int(eff_qty) else f"{eff_qty:,.2f}주") if eff_qty > 0 else "수량 미입력",
        "current_price": cur_price,
        "current_price_str": _fmt_p(cur_price) if cur_price > 0 else "-",
        "pnl_pct": pnl_pct,
        "pnl_pct_str": f"{pnl_pct:+.2f}%" if pnl_pct is not None else "-",
        "invested_amt_str": _fmt_p(invested_amt) if invested_amt > 0 else None,
        "eval_amt_str": _fmt_p(eval_amt) if eval_amt > 0 else None,
        "pnl_amt": pnl_amt,
        "pnl_amt_str": (f"+{_fmt_p(pnl_amt)}" if pnl_amt >= 0 else f"-{_fmt_p(abs(pnl_amt))}") if pnl_amt is not None else None,
        "breakeven_need_pct": breakeven_need_pct,
        "purchases": clean_purchases,
        "water_sim": water_sim,
    }


def _build_facts_prompt_text(
    facts: Dict[str, Any],
    capital_krw: int,
    user_holding: Optional[Dict[str, Any]] = None,
) -> str:
    macro = facts.get("macro") or {}
    macro_line = (
        f"코스피 {macro.get('kospi', {}).get('value')}({macro.get('kospi', {}).get('change_pct', 0):+.2f}%), "
        f"나스닥선물 {macro.get('nq', {}).get('value')}({macro.get('nq', {}).get('change_pct', 0):+.2f}%), "
        f"원/달러 환율 {macro.get('fx', {}).get('value')}({macro.get('fx', {}).get('change_pct', 0):+.2f}%), "
        f"WTI 유가 {macro.get('oil', {}).get('value')}({macro.get('oil', {}).get('change_pct', 0):+.2f}%), "
        f"VIX {macro.get('vix', {}).get('value')}"
    )

    rep = facts.get("stock_report")
    if not rep:
        return f"""[회의 대상] 전체 시장 및 글로벌 거시 시황
[오늘 실시간 거시지표] {macro_line}
[대표이사 1종목 투자 기준금] {capital_krw:,}원"""

    cons = rep.get("consensus") or {}
    fl = rep.get("flow") or {}
    tech = rep.get("technicals") or {}
    discs = rep.get("disclosures") or []
    brs = rep.get("broker_reports") or []
    news = rep.get("news") or []

    disc_lines = []
    for d in discs[:4]:
        ai_s = d.get("ai_summary") or {}
        hl = ai_s.get("headline") or d.get("easy_meaning") or d.get("title")
        badge = ai_s.get("verdict_badge") or d.get("badge") or ""
        disc_lines.append(f"- [{d.get('date')}] {d.get('title')} ({badge}): {hl}")
    disc_block = "\n".join(disc_lines) if disc_lines else "- 최근 90일 내 특이 공시 없음"

    br_lines = []
    for br in brs[:3]:
        es = br.get("easy_summary") or {}
        hl = es.get("easy_title") or br.get("title")
        sm = es.get("easy_summary") or (" / ".join(br.get("summary_bullets") or [])[:160])
        br_lines.append(f"- {br.get('broker')}({br.get('date')}, 목표가 {br.get('target_price') or '미제시'}): {hl} — {sm}")
    br_block = "\n".join(br_lines) if br_lines else "- 최근 증권사 리포트 없음"

    news_lines = [f"- {n.get('title')} ({n.get('press')}, {n.get('datetime')})" for n in news[:5]]
    news_block = "\n".join(news_lines) if news_lines else "- 최신 뉴스 없음"

    fin_table = rep.get("financial_table") or {}
    fin_lines = []
    if fin_table.get("years") and fin_table.get("rows"):
        yrs = "/".join(fin_table["years"][-3:])
        for row in fin_table["rows"]:
            if row.get("title") in ("매출액", "영업이익", "영업이익률", "부채비율", "ROE"):
                vals = "/".join((row.get("values") or [])[-3:])
                fin_lines.append(f"- {row['title']}({yrs}): {vals}")
    fin_block = "\n".join(fin_lines) if fin_lines else "- 재무 요약 생략"

    holding_block = ""
    if user_holding:
        h_lines = [
            f"- 대표이사 실제 매입 평단가: {user_holding['avg_buy_price_str']} (현재가 {user_holding['current_price_str']} 대비 수익률 {user_holding['pnl_pct_str']})",
            f"- 보유 수량: {user_holding['holding_qty_str']}"
            + (f" | 투자원금: {user_holding['invested_amt_str']} | 현재 평가금액: {user_holding['eval_amt_str']} | 평가손익: {user_holding['pnl_amt_str']}" if user_holding.get("invested_amt_str") else ""),
        ]
        if (user_holding.get("breakeven_need_pct") or 0) > 0:
            h_lines.append(f"- 본전(평단가) 회복까지 필요한 추가 상승률: +{user_holding['breakeven_need_pct']}%")
        ws = user_holding.get("water_sim")
        if ws:
            h_lines.append(
                f"- [물타기 시뮬레이션] 지금 {ws['add_amount_str']}({ws['add_shares']}주) 추가 매수 시 예상 새 평단가: {ws['new_avg_price_str']} (총 {int(ws['new_total_qty']) if ws['new_total_qty'] == int(ws['new_total_qty']) else ws['new_total_qty']}주)"
            )
        if user_holding.get("purchases"):
            p_desc = ", ".join(
                f"{p['purchase_date'] or '매수'} {int(round(p['buy_price'])):,}원×{p['quantity']}주"
                if not user_holding["is_us"]
                else f"{p['purchase_date'] or '매수'} ${p['buy_price']:,.2f}×{p['quantity']}주"
                for p in user_holding["purchases"][:5]
            )
            h_lines.append(f"- 실제 분할 매수 기록: {p_desc}")
        holding_block = "\n\n[💼 대표이사 실제 보유 포지션 — 반드시 이 평단가·수익률 기준으로 보유자 맞춤 토론을 진행하세요!]\n" + "\n".join(h_lines)

    sm = rep.get("support_monitor") or facts.get("support_monitor")
    support_block = ""
    if isinstance(sm, dict) and sm.get("status_badge"):
        chk_lines = [
            f"  * {c.get('label')}: {c.get('value')} ({'통과' if c.get('passed') else '주의'})"
            for c in (sm.get("checks") or [])
        ]
        support_block = (
            f"\n\n[🛡️ 바닥 지지력 실시간 판독기 자동 채점 결과 — 김도현 상무·최서연 CRO가 반드시 참고하세요!]\n"
            f"- 현재 판정: {sm.get('status_badge')} (통과 {sm.get('passed_checks')}/{sm.get('total_checks')}개)\n"
            f"- 핵심 바닥선: {sm.get('key_floor_easy_name')} {sm.get('key_floor_str')} (현재가 대비 {sm.get('gap_pct'):+.2f}%)\n"
            f"- ✅ 합격 기준선(이 가격 위로 올라서면 바닥 지지 확정): {sm.get('confirm_rebound_str')}\n"
            f"- 🚨 불합격 경고선(이 가격 아래로 밀리면 바닥 깨짐): {sm.get('break_warning_str')} (다음 바닥: {sm.get('next_floor_easy_name')} {sm.get('next_floor_str')})\n"
            + "\n".join(chk_lines)
        )

    return f"""[회의 대상 종목] {rep.get('stock_name')} ({rep.get('stock_code')}, {'국내주식' if rep.get('category') == 'kr_stock' else '미국주식'})
[대표이사 실전 투자 기준금] {capital_krw:,}원{holding_block}{support_block}
[실시간 시세·밸류에이션]
- 현재가: {rep.get('price_str')} (등락률 {rep.get('change_pct'):+.2f}%, 거래대금 {rep.get('trading_value') or '-'})
- 시가총액: {rep.get('market_cap') or '-'} | PER: {rep.get('per')}배 | PBR: {rep.get('pbr')}배 | EPS: {rep.get('eps')}
- 52주 범위: {rep.get('low52_str')} ~ {rep.get('high52_str')} (현재 하단 대비 {rep.get('range_pos')}%)
- 증권사 평균 목표가: {cons.get('target_mean_str')} (현재가 대비 {cons.get('upside_pct')}% 상승여력)

[기술적 이동평균선(사람들 평균 본전가) & 수급]
- 20일선(최근 1달 평균가): {tech.get('ma20')} (현재가와 차이 {tech.get('ma20_gap')}%) | 50일선(최근 2달 반 중기 바닥선): {tech.get('ma50')} (현재가와 차이 {tech.get('ma50_gap')}%) | 120일선(최근 6개월 장기 생명선): {tech.get('ma120')} (현재가와 차이 {tech.get('ma120_gap')}%) | 추세: {tech.get('trend_signal')}
- 오늘 수급: 외국인 {fl.get('foreign_today')}주 | 기관 {fl.get('organ_today')}주 | 개인 {fl.get('individual_today')}주
- 최근 3일 합계: 외국인 {fl.get('foreign_3d')}주 | 기관 {fl.get('organ_3d')}주 | 외국인 보유율: {fl.get('foreign_hold_ratio')}

[금융감독원 DART 공식 공시 (최근 90일 원문 판독 완료)]
{disc_block}

[최근 증권사 애널리스트 리포트]
{br_block}

[최근 3개년 실적·재무]
{fin_block}

[최신 뉴스]
{news_block}

[오늘 실시간 글로벌 거시지표]
{macro_line}"""


def _build_vote_summary(votes: List[Dict[str, Any]]) -> Dict[str, Any]:
    """4인 임원 표결 리스트를 한눈에 보는 시각 요약 데이터(비율·이름 묶음·다수결 제목)로 집계합니다."""
    buckets = [
        {"vote": "buy", "short_label": "적극 매수·홀딩", "emoji": "🟢", "names": []},
        {"vote": "conditional", "short_label": "조건부 분할", "emoji": "🟡", "names": []},
        {"vote": "hold", "short_label": "관망·보류", "emoji": "⏸️", "names": []},
        {"vote": "avoid", "short_label": "매수 반대·축소", "emoji": "🔴", "names": []},
    ]
    bmap = {b["vote"]: b for b in buckets}
    total = 0
    for v in votes or []:
        if not isinstance(v, dict):
            continue
        code = str(v.get("vote") or "hold").strip().lower()
        if code not in bmap:
            code = "hold"
        nm = str(v.get("name") or "임원").strip()
        bmap[code]["names"].append(nm)
        total += 1

    eff_total = max(total, 1)
    groups = []
    for b in buckets:
        cnt = len(b["names"])
        groups.append({
            "vote": b["vote"],
            "short_label": b["short_label"],
            "emoji": b["emoji"],
            "count": cnt,
            "pct": round(cnt / eff_total * 100),
            "names": b["names"],
        })

    non_empty = [g for g in groups if g["count"] > 0]
    tally_parts = [
        f"{g['emoji']} {g['short_label']} {g['count']}표({', '.join(g['names'])})"
        for g in non_empty
    ]
    top_group = max(groups, key=lambda g: g["count"]) if groups else None
    if top_group and top_group["count"] > 0:
        same_top = [g for g in groups if g["count"] == top_group["count"]]
        if len(same_top) == 1:
            headline = f"{top_group['emoji']} {top_group['short_label']} 우세 ({total}명 중 {top_group['count']}표)"
        else:
            joined = " · ".join(f"{g['short_label']} {g['count']}표" for g in same_top)
            headline = f"⚖️ 의견 팽팽 ({joined})"
    else:
        headline = "표결 집계 완료"

    return {
        "total": total,
        "groups": groups,
        "tally_line": " · ".join(tally_parts) if tally_parts else "표결 집계 중",
        "headline": headline,
    }


def _build_execution_plan_table(
    facts: Dict[str, Any],
    user_holding: Optional[Dict[str, Any]],
    resolution: Dict[str, Any],
    capital_krw: int,
) -> Optional[Dict[str, Any]]:
    """
    대표님의 실전 투자 기준금(capital_krw)과 임원회의 의결 가격(진입가·손절가·익절가)을 바탕으로
    '조금만 담으세요' 같은 모호한 표현 대신 정확한 투입 금액·매수 주수·단계별 실행 순서·예상 평단가·최대 손실액을
    수학적으로 100% 정확하게 산출하는 1초 실행 요약표입니다.
    """
    rep = facts.get("stock_report")
    if not isinstance(rep, dict):
        return None
    cur_price = float(rep.get("price") or 0)
    if cur_price <= 0:
        return None

    is_us = rep.get("category") == "us_stock"
    budget = max(int(capital_krw or 100000), 10000)
    verdict = str((resolution or {}).get("verdict_type") or "conditional").strip().lower()
    if verdict not in ("buy", "conditional", "hold", "avoid"):
        verdict = "conditional"

    sm = facts.get("support_monitor") if isinstance(facts.get("support_monitor"), dict) else {}
    cons = rep.get("consensus") if isinstance(rep.get("consensus"), dict) else {}
    tn = (resolution or {}).get("trade_numbers") if isinstance((resolution or {}).get("trade_numbers"), dict) else {}

    # 환율 파싱 (미국주식 원화 예산 → 달러 환산용)
    fx_rate = 1350.0
    try:
        fx_raw = str(((facts.get("macro") or {}).get("fx") or {}).get("value") or "")
        m_fx = re.search(r"[\d,\.]+", fx_raw)
        if m_fx:
            fv = float(m_fx.group(0).replace(",", ""))
            if 900 <= fv <= 2000:
                fx_rate = fv
    except Exception:
        pass

    def _safe_num(val: Any) -> Optional[float]:
        if val is None:
            return None
        try:
            v = float(str(val).replace(",", "").replace("원", "").replace("$", "").strip())
            return v if v > 0 else None
        except Exception:
            return None

    def _round_p(val: float) -> float:
        if is_us:
            return round(val, 2)
        if val >= 100000:
            return float(round(val / 500) * 500)
        if val >= 10000:
            return float(round(val / 50) * 50)
        if val >= 1000:
            return float(round(val / 10) * 10)
        return float(round(val))

    def _fmt_p(val: float) -> str:
        return f"${val:,.2f}" if is_us else f"{int(round(val)):,}원"

    def _fmt_krw(val: float) -> str:
        return f"{int(round(val)):,}원"

    # 1) 임원회의 합의 가격 추출 + 현실 범위 안전 검증 (환각 숫자 방지!)
    ai_low = _safe_num(tn.get("entry_low"))
    ai_high = _safe_num(tn.get("entry_high"))
    ai_stop = _safe_num(tn.get("stop_loss"))
    ai_tp = _safe_num(tn.get("take_profit"))
    ai_s1_pct = _safe_num(tn.get("stage1_pct"))

    # 진입 구간 기본값
    floor_p = _safe_num(sm.get("key_floor_price"))
    confirm_p = _safe_num(sm.get("confirm_rebound_price")) or _round_p(cur_price * 1.02)
    break_p = _safe_num(sm.get("break_warning_price")) or _round_p(cur_price * 0.965)

    if ai_low and ai_high and (cur_price * 0.72 <= ai_low <= ai_high <= cur_price * 1.05):
        entry_low = _round_p(ai_low)
        entry_high = _round_p(ai_high)
    elif ai_low and (cur_price * 0.72 <= ai_low <= cur_price * 1.02):
        entry_low = _round_p(ai_low)
        entry_high = _round_p(min(cur_price, ai_low * 1.02))
    else:
        if verdict == "buy":
            entry_low = _round_p(cur_price * 0.985)
            entry_high = _round_p(cur_price)
        elif floor_p and cur_price * 0.85 <= floor_p <= cur_price * 0.995:
            entry_low = _round_p(floor_p * 0.99)
            entry_high = _round_p(floor_p * 1.01)
        else:
            entry_low = _round_p(cur_price * 0.95)
            entry_high = _round_p(cur_price * 0.975)

    entry_mid = _round_p((entry_low + entry_high) / 2.0)

    # 손절선 검증 (반드시 진입가보다 아래, -2% ~ -12% 범위)
    if ai_stop and (entry_low * 0.84 <= ai_stop <= entry_low * 0.985):
        stop_p = _round_p(ai_stop)
    elif break_p and (entry_low * 0.88 <= break_p <= entry_low * 0.98):
        stop_p = _round_p(break_p)
    else:
        stop_p = _round_p(entry_low * 0.955)

    # 1차 익절 목표가 검증 (현재가·진입가보다 위)
    base_up = max(cur_price, entry_high)
    cons_tp = _safe_num(cons.get("target_mean"))
    if ai_tp and (base_up * 1.04 <= ai_tp <= base_up * 1.85):
        tp_p = _round_p(ai_tp)
    elif cons_tp and (base_up * 1.05 <= cons_tp <= base_up * 1.85):
        tp_p = _round_p(cons_tp)
    else:
        tp_p = _round_p(base_up * 1.12)

    # 1차 투입 비중 (기본: 매수·조건부 50%, 관망·반대 0% 당장 + 조건부 40%)
    if verdict in ("hold", "avoid"):
        s1_pct = 0
        cond_s1_pct = 40
    else:
        s1_pct = int(ai_s1_pct) if (ai_s1_pct and 30 <= ai_s1_pct <= 60) else 50
        cond_s1_pct = s1_pct
    s2_pct = max(0, 100 - cond_s1_pct)

    # 2) 예산 → 실제 주수 & 실제 투입 금액 계산 헬퍼
    def _calc_order(alloc_krw: float, unit_price: float) -> Dict[str, Any]:
        if is_us:
            usd_budget = alloc_krw / fx_rate
            frac_shares = round(usd_budget / unit_price, 3) if unit_price > 0 else 0.0
            return {
                "shares": frac_shares,
                "actual_krw": alloc_krw,
                "actual_price_unit": usd_budget,
                "is_fractional": True,
                "shares_label": f"약 {frac_shares:.2f}주 (소수점)",
                "amount_label": f"{_fmt_krw(alloc_krw)} (약 ${usd_budget:,.1f})",
                "leftover_krw": 0,
            }
        if unit_price <= alloc_krw:
            qty = int(alloc_krw // unit_price)
            actual = qty * unit_price
            leftover = max(0, alloc_krw - actual)
            return {
                "shares": qty,
                "actual_krw": actual,
                "actual_price_unit": actual,
                "is_fractional": False,
                "shares_label": f"{qty:,}주",
                "amount_label": _fmt_krw(actual),
                "leftover_krw": leftover,
            }
        if unit_price <= budget:
            return {
                "shares": 1,
                "actual_krw": unit_price,
                "actual_price_unit": unit_price,
                "is_fractional": False,
                "shares_label": "1주",
                "amount_label": _fmt_krw(unit_price),
                "leftover_krw": max(0, budget - unit_price),
            }
        # 1주 가격이 총 기준금보다 높은 고가주 → 소수점 매수 기준 안내
        frac_sh = round(alloc_krw / unit_price, 2)
        return {
            "shares": frac_sh,
            "actual_krw": alloc_krw,
            "actual_price_unit": alloc_krw,
            "is_fractional": True,
            "shares_label": f"약 {frac_sh:.2f}주 (소수점)",
            "amount_label": _fmt_krw(alloc_krw),
            "leftover_krw": 0,
        }

    s1_alloc = budget * (cond_s1_pct / 100.0)
    s1_ord = _calc_order(s1_alloc, entry_mid)
    rem_budget = max(0.0, budget - s1_ord["actual_krw"]) if not s1_ord["is_fractional"] else (budget - s1_alloc)
    s2_price = confirm_p if confirm_p > entry_high else _round_p(entry_high * 1.02)
    s2_ord = _calc_order(rem_budget, s2_price) if rem_budget >= (1000 if is_us else min(s2_price, 5000)) else None

    # 손절 시 예상 최대 손실액 / 익절 시 기대 수익액 (1차 투입 기준)
    loss_pct = round((stop_p - entry_mid) / entry_mid * 100, 1)
    profit_pct = round((tp_p - entry_mid) / entry_mid * 100, 1)
    max_loss_krw = abs(s1_ord["actual_krw"] * (loss_pct / 100.0))
    exp_profit_krw = s1_ord["actual_krw"] * (profit_pct / 100.0)

    # 보유자일 때 1차 추가 매수 후 예상 새 평단가 정확 계산
    new_avg_after_s1_str = None
    new_avg_note = None
    is_holder = bool(user_holding and (user_holding.get("avg_buy_price") or 0) > 0)
    is_profit_holder = bool(is_holder and (user_holding.get("pnl_pct") or 0) >= 0)
    if is_holder and s1_ord["shares"] > 0:
        old_avg = float(user_holding["avg_buy_price"])
        old_qty = float(user_holding.get("holding_qty") or 0)
        if old_qty > 0:
            tot_q = old_qty + float(s1_ord["shares"])
            new_avg = (old_avg * old_qty + entry_mid * float(s1_ord["shares"])) / tot_q
            new_avg_after_s1_str = _fmt_p(new_avg)
            diff_v = new_avg - old_avg
            diff_str = f"{_fmt_p(abs(diff_v))} {'낮아짐' if diff_v < 0 else '상승'}"
            new_avg_note = f"기존 {user_holding['avg_buy_price_str']} → 예상 새 평단 {new_avg_after_s1_str} ({diff_str})"

    entry_zone_str = _fmt_p(entry_low) if entry_low == entry_high else f"{_fmt_p(entry_low)} ~ {_fmt_p(entry_high)}"
    steps: List[Dict[str, str]] = []

    if is_profit_holder and verdict in ("conditional", "avoid"):
        # 수익 중 보유자: 분할 익절 & 수익 지키기 실행표
        hold_q = float(user_holding.get("holding_qty") or 0)
        sell_q = int(max(1, round(hold_q / 2))) if hold_q >= 2 else (hold_q if hold_q > 0 else 0)
        rem_q = max(0, hold_q - sell_q) if hold_q > 0 else 0
        now_action_badge = "💰 수익 실현 · 절반 분할 익절"
        now_spend_summary = f"신규 투입 0원 (보유 {sell_q:g}주 분할 매도 권장)" if sell_q > 0 else "신규 투입 0원 (보유 비중 절반 익절 권장)"
        steps = [
            {
                "step_no": "STEP 1",
                "title": "1차 수익 챙기기 (보유량의 50% 매도)",
                "price_str": f"현재가~{_fmt_p(tp_p)}",
                "amount_str": f"{sell_q:g}주 매도" if sell_q > 0 else "보유 수량의 절반",
                "rule": f"이미 수익 구간({user_holding.get('pnl_pct_str')})이므로 절반 먼저 팔아 수익을 내 계좌에 안전하게 확정하세요.",
                "tone": "emerald",
            },
            {
                "step_no": "STEP 2",
                "title": "나머지 50% 추세 홀딩",
                "price_str": f"목표가 {_fmt_p(tp_p)}",
                "amount_str": f"잔여 {rem_q:g}주 보유" if rem_q > 0 else "나머지 절반 보유",
                "rule": "남은 물량은 추가 상승을 노리며 편하게 보유하되, 추격 추가 매수(불타기)는 자제하세요.",
                "tone": "sky",
            },
            {
                "step_no": "STEP 3",
                "title": "수익 반납 방지선 (절대 방어선)",
                "price_str": f"{_fmt_p(max(float(user_holding['avg_buy_price']), stop_p))} 이탈 시",
                "amount_str": "잔여 전량 정리",
                "rule": "본전(평단가) 또는 손절 방어선 아래로 꺾이면 남은 물량도 정리해 원금과 수익을 지킵니다.",
                "tone": "rose",
            },
        ]
    elif verdict in ("hold", "avoid"):
        now_action_badge = "⏸️ 지금 당장 0원 · 현금 100% 대기"
        now_spend_summary = f"지금 투입 0원 (예산 {_fmt_krw(budget)} 전액 보존)"
        steps = [
            {
                "step_no": "STEP 1",
                "title": "지금 당장 할 일 (현금 100% 지키기)",
                "price_str": f"현재가 {_fmt_p(cur_price)}",
                "amount_str": "투입금 0원 (매수 금지)",
                "rule": "임원회의에서 관망·반대 의견이 우세합니다. 지금 성급하게 들어가거나 물타기하지 말고 현금을 그대로 보관하세요.",
                "tone": "amber",
            },
            {
                "step_no": "STEP 2",
                "title": f"다시 매수를 검토할 조건 (예산 {cond_s1_pct}%)",
                "price_str": f"{_fmt_p(confirm_p)} 위 안착 시",
                "amount_str": f"{s1_ord['amount_label']} ({s1_ord['shares_label']})",
                "rule": f"바닥 합격선({_fmt_p(confirm_p)}) 위로 주가가 다시 올라서고 큰손 매도가 멈출 때만 1차 소액 테스트로 진입하세요.",
                "tone": "sky",
            },
            {
                "step_no": "STEP 3",
                "title": "절대 손절 · 원금 방어선",
                "price_str": f"{_fmt_p(stop_p)} 이탈 시",
                "amount_str": f"예상 최대 손실 약 -{_fmt_krw(max_loss_krw)}",
                "rule": f"보유 중이거나 추후 진입 시 {_fmt_p(stop_p)} 아래로 밀리면 추가 매수 없이 원칙대로 리스크를 차단하세요.",
                "tone": "rose",
            },
        ]
    else:
        # buy 또는 conditional (신규 분할 매수 또는 손실권 보유자 1차 물타기)
        waiting_dip = verdict == "conditional" and cur_price > entry_high * 1.005
        if is_holder and not is_profit_holder:
            now_action_badge = (
                f"🟡 {entry_zone_str} 도달 시 1차 물타기 ({cond_s1_pct}%)"
                if waiting_dip
                else f"🟢 1차 평단 낮추기 ({s1_ord['amount_label']} · {s1_ord['shares_label']})"
            )
            now_spend_summary = (
                f"지금 0원 대기 → {entry_zone_str} 도달 시 {s1_ord['amount_label']} ({s1_ord['shares_label']})"
                if waiting_dip
                else f"1차 투입 {s1_ord['amount_label']} ({s1_ord['shares_label']})"
            )
            step1_title = f"1차 평단 낮추기 · 분할 매수 (예산의 {cond_s1_pct}%)"
            step1_rule = (
                f"한 번에 몰빵하지 말고 {entry_zone_str} 구간에서 {s1_ord['shares_label']}({s1_ord['amount_label']})만 담아 "
                + (f"평단가를 {new_avg_after_s1_str}로 낮춥니다." if new_avg_after_s1_str else "평단가를 안전하게 낮춥니다.")
            )
        else:
            now_action_badge = (
                f"🟡 {entry_zone_str} 도달 시 1차 매수 ({cond_s1_pct}%)"
                if waiting_dip
                else f"🟢 1차 분할 매수 가능 ({s1_ord['amount_label']} · {s1_ord['shares_label']})"
            )
            now_spend_summary = (
                f"지금 0원 대기 → {entry_zone_str} 도달 시 {s1_ord['amount_label']} ({s1_ord['shares_label']})"
                if waiting_dip
                else f"1차 투입 {s1_ord['amount_label']} ({s1_ord['shares_label']})"
            )
            step1_title = f"1차 분할 매수 (예산의 {cond_s1_pct}%)"
            step1_rule = (
                f"지금 바로 추격 매수하지 말고 {entry_zone_str} 눌림목 구간에 닿을 때 {s1_ord['shares_label']}({s1_ord['amount_label']})만 먼저 담으세요."
                if waiting_dip
                else f"기준금 {_fmt_krw(budget)} 중 절반인 {s1_ord['amount_label']}({s1_ord['shares_label']})만 1차로 분할 진입하세요."
            )

        s2_amt_txt = f"{s2_ord['amount_label']} ({s2_ord['shares_label']})" if s2_ord else f"잔여 현금 {_fmt_krw(rem_budget)} 비상 보관"
        steps = [
            {
                "step_no": "STEP 1",
                "title": step1_title,
                "price_str": entry_zone_str,
                "amount_str": f"{s1_ord['amount_label']} ({s1_ord['shares_label']})",
                "rule": step1_rule,
                "tone": "amber" if waiting_dip else "emerald",
            },
            {
                "step_no": "STEP 2",
                "title": f"2차 확인 매수 · 잔여 예산 ({s2_pct}%)",
                "price_str": f"{_fmt_p(s2_price)} 반등 확인 시",
                "amount_str": s2_amt_txt,
                "rule": f"1차 매수 후 바닥이 안 깨지고 {_fmt_p(s2_price)} 위로 고개를 드는 게 확인될 때만 남은 예산을 투입하세요. (내려가면 현금 보존!)",
                "tone": "sky",
            },
            {
                "step_no": "STEP 3",
                "title": "목표 익절 & 절대 손절 마감 규칙",
                "price_str": f"익절 {_fmt_p(tp_p)} / 손절 {_fmt_p(stop_p)}",
                "amount_str": f"기대 +{_fmt_krw(exp_profit_krw)} / 최대손실 -{_fmt_krw(max_loss_krw)}",
                "rule": f"🎯 {_fmt_p(tp_p)}(+{profit_pct:.1f}%) 도달 시 절반 수익 실현! 반대로 🛑 {_fmt_p(stop_p)}({loss_pct:.1f}%) 아래로 깨지면 미련 없이 손절해 원금을 지킵니다.",
                "tone": "rose",
            },
        ]

    return {
        "total_budget_str": _fmt_krw(budget),
        "now_action_badge": now_action_badge,
        "now_spend_summary": now_spend_summary,
        "entry_zone_str": entry_zone_str,
        "stop_loss_str": _fmt_p(stop_p),
        "stop_loss_pct": loss_pct,
        "max_loss_str": f"-{_fmt_krw(max_loss_krw)}",
        "take_profit_str": _fmt_p(tp_p),
        "take_profit_pct": profit_pct,
        "exp_profit_str": f"+{_fmt_krw(exp_profit_krw)}",
        "stage1_amount_str": s1_ord["amount_label"],
        "stage1_shares_str": s1_ord["shares_label"],
        "stage1_pct": cond_s1_pct,
        "new_avg_after_s1_str": new_avg_after_s1_str,
        "new_avg_note": new_avg_note,
        "steps": steps,
    }


def run_live_executive_meeting(
    target: str = "",
    ceo_question: str = "",
    capital_krw: int = 100000,
    previous_meeting: Optional[Dict[str, Any]] = None,
    force_refresh: bool = False,
    avg_buy_price: Optional[float] = None,
    holding_qty: Optional[float] = None,
    purchases: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """
    실제 회사 투자심의위원회처럼 5인 임원이 오늘 실시간 데이터를 놓고
    1차 입장 발표 → 2차 상호 실명 반박·토론 → 4인 공개 표결 → 최종 결의안 도출을 실시간으로 수행합니다.
    avg_buy_price가 전달되면 대표님의 실제 보유 평단가·손익률·물타기 시뮬레이션까지 반영해
    '홀딩 / 분할익절 / 물타기 / 손절·교체' 관점으로 맞춤형 격론을 진행합니다.
    """
    now_kst = datetime.now(KST)
    today_str = now_kst.strftime("%Y%m%d")
    time_fmt = now_kst.strftime("%Y년 %m월 %d일 %H:%M KST")

    # 속개 회의(추가 질문)인데 target/보유정보가 비었으면 직전 회의 대상·보유정보 유지
    eff_target = (target or "").strip()
    if isinstance(previous_meeting, dict):
        if not eff_target:
            eff_target = str(previous_meeting.get("target_code") or previous_meeting.get("target_name") or "").strip()
        prev_h = previous_meeting.get("user_holding")
        if isinstance(prev_h, dict):
            if not avg_buy_price and prev_h.get("avg_buy_price"):
                avg_buy_price = float(prev_h["avg_buy_price"])
            if not holding_qty and prev_h.get("holding_qty"):
                holding_qty = float(prev_h["holding_qty"])
            if not purchases and prev_h.get("purchases"):
                purchases = prev_h["purchases"]

    eff_question = (ceo_question or "").strip()
    is_followup = bool(previous_meeting and eff_question)

    t_start = time.time()
    facts = _gather_live_meeting_facts(eff_target)
    t_facts = time.time() - t_start
    t_name = facts["target_name"]
    t_code = facts["target_code"]
    user_holding = _compute_user_holding_metrics(facts, avg_buy_price, holding_qty, purchases, capital_krw)

    # 보유 평단가가 있으면 4번 팩트 카드 자리에 '내 보유 평단가·손익' 카드를 최우선 배치!
    fact_cards = list(facts.get("fact_cards") or [])
    if user_holding and len(fact_cards) >= 4:
        pnl_v = user_holding.get("pnl_pct")
        fact_cards[3] = {
            "label": "💼 내 매입 평단 · 손익",
            "value": f"{user_holding['avg_buy_price_str']} ({user_holding['pnl_pct_str']})",
            "sub": (
                f"{user_holding['holding_qty_str']} · 평가손익 {user_holding['pnl_amt_str']}"
                if user_holding.get("pnl_amt_str")
                else f"보유 {user_holding['holding_qty_str']}"
            ),
            "tone": "positive" if (pnl_v or 0) > 0 else ("negative" if (pnl_v or 0) < 0 else "neutral"),
        }

    hold_key = f"_b{round(user_holding['avg_buy_price'], 2)}_q{round(user_holding['holding_qty'], 2)}" if user_holding else ""
    cache_key = f"v3_{today_str}_{t_code}_{int(capital_krw)}{hold_key}"

    if not is_followup and not eff_question and not force_refresh:
        cached = _load_meeting_cache().get(cache_key)
        if isinstance(cached, dict) and cached.get("rounds") and cached.get("resolution"):
            out = dict(cached)
            out["cached"] = True
            return {"status": "success", "meeting": out}

    facts_text = _build_facts_prompt_text(facts, capital_krw, user_holding=user_holding)
    prev_block = ""
    if is_followup and isinstance(previous_meeting, dict):
        prev_res = previous_meeting.get("resolution") or {}
        prev_votes = previous_meeting.get("votes") or []
        prev_vote_txt = ", ".join(f"{v.get('name')}({v.get('vote_label')})" for v in prev_votes)
        prev_block = f"""
[직전 회의 요약 (이번 회의는 대표이사의 추가 질문·반론으로 속개된 2차 회의입니다)]
- 직전 의결: {prev_res.get('verdict_badge')}
- 직전 표결: {prev_vote_txt}
- 직전 핵심 결론: {prev_res.get('ceo_direct_answer')}
- 직전 핵심 쟁점: {prev_res.get('key_disagreement')}
※ 이번 속개 회의에서는 임원들이 반드시 대표이사의 새 질문/반론에 직접 응답하고, 조건이 바뀌었다면 실제 표결이나 결론도 현실적으로 재조정하세요!
"""

    if eff_question:
        question_block = eff_question
    elif user_holding:
        question_block = (
            f"대표님이 현재 {t_name}을(를) 매입 평단가 {user_holding['avg_buy_price_str']} ({user_holding['holding_qty_str']}, 현재 수익률 {user_holding['pnl_pct_str']})에 실제 보유 중이다. "
            f"오늘 실시간 시세·수급·공시·증권사 리포트를 교차 검증해서 지금 [추가 매수(물타기/불타기) / 현 비중 홀딩 / 일부 분할 익절 / 손절·교체] 중 어떤 선택이 대표님 계좌에 가장 유리한지 치열하게 찬반 토론하고 표결하라."
        )
    else:
        question_block = f"{t_name}에 대해 오늘 실시간 시세·수급·공시·증권사 리포트를 전부 교차 검증해 지금 매수할지, 기다릴지, 피할지 치열하게 찬반 토론하고 최종 결론을 도출하라."

    holding_prompt_rule = ""
    if user_holding:
        is_profit = (user_holding.get("pnl_pct") or 0) >= 0
        holding_prompt_rule = f"""
5. **[대표이사 실제 보유 포지션 맞춤형 토론 필수]**: 대표님이 이미 **{user_holding['avg_buy_price_str']} ({user_holding['holding_qty_str']}, 현재 {user_holding['pnl_pct_str']})**에 보유 중입니다!
   - 절대 "처음 새로 살지 말지"만 말하지 말고, 반드시 **대표님 평단가({user_holding['avg_buy_price_str']}) 기준**으로 {'수익 극대화 홀딩 vs 절반 분할 익절 vs 추가 불타기' if is_profit else '눌림목 물타기(평단 낮추기) vs 추가 매수 없이 본전 홀딩 vs 반등 시 비중 축소/손절'}을 놓고 임원들이 치열하게 부딪히세요!
   - 표결 라벨(`vote_label`)도 보유자 상황에 딱 맞게 작성하세요:
     - `buy`: {'🟢 수익 극대화 홀딩·불타기' if is_profit else '🟢 눌림목 물타기 찬성'}
     - `conditional`: {'🟡 절반 분할 익절·잔여 홀딩' if is_profit else '🟡 본전까지 홀딩(추매 보류)'}
     - `hold`: {'⏸️ 현 비중 그대로 관망' if is_profit else '⏸️ 추가 매수 중단·지지선 관찰'}
     - `avoid`: {'🔴 전량 수익 실현 매도' if is_profit else '🔴 반등 시 축소·손절 교체'}
"""

    prompt = f"""당신은 한국 최상위 증권사의 '실시간 5인 임원 투자심의위원회(Executive Boardroom)' 시뮬레이터입니다.
형식적인 보고서나 앵무새 같은 만장일치 대본은 절대 금지입니다!
실제 회사 임원회의처럼 **각 임원이 오늘의 실제 데이터를 근거로 서로 실명을 부르며 반박·충돌·타협한 끝에 새로운 통찰과 현실적인 결론을 도출**해야 합니다.

[회의 참석 임원 5인 캐릭터]
1. 정유진 비서실장 (speaker_id: "sec_chief", avatar: "👩‍💼", role: "비서실장 · 회의 주재")
   - 역할: 개회 선언, 대표님 질문 정리, 치열한 토론 중재, 4인 표결 집계 후 주식 초보 대표님도 3초 만에 이해하는 최종 의결 발표.
2. 박진우 부사장 (speaker_id: "research_vp", avatar: "👨‍💼", role: "부사장 · 리서치센터장")
   - 역할: 기업 실적·DART 호재 공시·증권사 리포트·밸류에이션(PER/PBR/목표가 괴리율) 중심 분석. 호재가 뚜렷하면 적극 매수 논리를 펴지만, 실적이 나쁘면 솔직히 인정.
3. 김도현 상무 (speaker_id: "quant_dir", avatar: "📈", role: "상무 · 퀀트·수급본부장")
   - 역할: 오늘 및 3일 외국인·기관 실제 순매수 주수, 20·50·120일 이평선 위치, 52주 위치로 냉정하게 '지금 진입 vs 눌림목 대기' 타점을 계산.
4. 최서연 상무 (speaker_id: "risk_cro", avatar: "🛡️", role: "상무 · 리스크관리본부장(CRO)")
   - 역할: 회의실의 매서운 반박자(악마의 대변인). 단기 급등 과열, 외인·기관 매도 충돌, 보수적 최저 목표가, 악재 공시나 부채/밸류 부담을 콕 집어 박진우 부사장을 실명으로 반박하고 손절선(-3.5%)·비중 제한을 고수.
5. 이준호 이사 (speaker_id: "global_dir", avatar: "🌎", role: "이사 · 글로벌·매크로본부장")
   - 역할: 오늘 실제 나스닥 선물·원/달러 환율·WTI 유가·VIX가 이 종목 업종과 외국인 자금 흐름에 어떤 영향을 주는지 글로벌 시각에서 교차 검증.

[대표이사(CEO) 상정 안건 및 직접 질문]
{question_block}
{prev_block}

[오늘 실시간 검증 팩트 데이터 — 절대 없는 숫자를 지어내지 말고 아래 숫자만 사용하세요]
{facts_text}

[필수 회의 규칙 — 매우 중요!]
1. **진짜 찬반 충돌 구현**: 데이터가 엇갈릴 때(예: 대형 호재 공시 + 당일 외인/기관 대량 매도, 또는 단기 +5% 이상 급등, 또는 증권사 목표가 격차 50% 이상)는 **절대 만장일치로 끝내지 마세요!** 표결도 실제 논리에 따라 `buy`, `conditional`, `hold`, `avoid`로 자연스럽게 갈려야 합니다.
2. **Round 2는 반드시 실명 반박 티키타카**: Round 2 발언자들은 반드시 앞선 임원의 이름을 직접 부르며("박 부사장님, 자사주 소각 호재는 인정하지만 오늘 외인이 -22만주 팔고 있지 않습니까?", "최 상무님 우려를 반영해 시초가 추격은 접고 15,800원 눌림목으로 낮추면 어떻습니까?") 실제 회의장처럼 주고받으세요.
3. **주식 초보자도 3초 만에 이해하는 아주 쉬운 일상 우리말 필수 (매우 중요!)**:
   - 절대 어려운 주식 은어나 영어 약어만 툭 던지지 마세요!
   - 특히 이동평균선·차트·수급 용어를 쓸 때는 반드시 아래처럼 쉬운 말로 풀어서 말하세요:
     * `20일선` → **"최근 한 달 평균 가격(20일선)"**
     * `50일선` → **"최근 두 달 반 바닥선(50일선)"**
     * `120일선` → **"최근 6개월 장기 바닥선(120일선)"**
     * `괴리율 -4%` → **"한 달 평균 가격보다 4% 싸진 상태"**
     * `눌림목` → **"잠깐 쉬어가는 세일 구간(눌림목)"**
     * `지지력 테스트` → **"바닥이 안 깨지고 버틸지 시험하는 중"**
     * `순매도 / 순매수` → **"팔아치우는 중 / 쓸어 담는 중"**
     * `PER / PBR / OPM / 컨센서스 / 모멘텀` 등도 쓰더라도 바로 괄호나 쉬운 말로 풀어 설명하세요.
   - 또한 현재가와 이평선 가격을 비교할 때 **숫자의 위/아래 방향을 정확히 검증**해서 말하세요 (예: 현재가 10,000원이 50일선 10,011원보다 11원 아래면 "바로 위"가 아니라 "딱 맞닿은 경계선"이라고 정확히 표현!).
4. **대표님 투자 기준금({capital_krw:,}원) & 명확한 숫자 실행표 필수**: 절대 "조금만 담으세요" 같은 애매한 표현을 쓰지 말고, 최종 행동 지침과 `resolution.trade_numbers`에 임원들이 실제 합의한 숫자(`entry_low`, `entry_high`, `stop_loss`, `take_profit`, `stage1_pct`)를 반드시 0이 아닌 실제 가격 숫자로 정확히 채워 넣으세요.{holding_prompt_rule}
6. 반드시 아래 JSON 형식으로만 응답하세요:
{{
  "meeting_title": "오늘 회의 핵심 쟁점이 드러나는 생생한 회의 제목 (예: 삼성중공업 자사주 9,700억 소각 vs 외인·기관 매도 충돌 — 지금 진입인가, 눌림목 대기인가?)",
  "agenda_summary": "오늘 대표님 안건과 핵심 쟁점을 1~2문장으로 요약",
  "rounds": [
    {{
      "round_no": 1,
      "round_title": "1차 · 본부별 실시간 팩트 보고 및 초기 입장",
      "turns": [
        {{
          "speaker_id": "sec_chief | research_vp | quant_dir | risk_cro | global_dir",
          "name": "이름",
          "role": "직급 · 부서",
          "avatar": "이모지",
          "stance_badge": "짧은 입장 배지 (예: 📢 회의 개회 / 🟢 호재 강조 / 🟡 눌림목 대기 / 🔴 과열 경계 / 🌐 환율 우호)",
          "reply_to": "",
          "message": "실제 오늘 숫자를 인용한 자연스러운 구어체 임원 발언 (2~4문장)"
        }}
      ]
    }},
    {{
      "round_no": 2,
      "round_title": "2차 · ⚔️ 임원 간 실명 반박 및 핵심 쟁점 격론",
      "turns": [
        {{
          "speaker_id": "risk_cro | research_vp | quant_dir | global_dir",
          "name": "이름",
          "role": "직급 · 부서",
          "avatar": "이모지",
          "stance_badge": "예: ⚔️ 박 부사장 반박 / 🤝 조건부 절충안 / 📊 타점 재계산",
          "reply_to": "반박·응답 대상 임원 이름 (예: 박진우 부사장)",
          "message": "상대 임원 이름을 부르며 실제 숫자로 반박·절충하는 생생한 대화 (2~4문장)"
        }}
      ]
    }},
    {{
      "round_no": 3,
      "round_title": "3차 · 💮 표결 집계 및 대표이사 최종 의결안",
      "turns": [
        {{
          "speaker_id": "sec_chief",
          "name": "정유진",
          "role": "비서실장 · 회의 주재",
          "avatar": "👩‍💼",
          "stance_badge": "💮 최종 의결 발표",
          "reply_to": "대표이사 보고",
          "message": "4인 표결 결과와 격론 끝에 합의된 최종 결론, 대표님 질문에 대한 직답을 알기 쉽게 정리 (3~4문장)"
        }}
      ]
    }}
  ],
  "votes": [
    {{
      "speaker_id": "research_vp",
      "name": "박진우",
      "role": "리서치센터장",
      "avatar": "👨‍💼",
      "vote": "buy | conditional | hold | avoid",
      "vote_label": "🟢 즉시 1차 매수 | 🟡 눌림목 조건부 | ⏸️ 관망·보류 | 🔴 매수 반대 중 선택",
      "reason": "이 표를 던진 핵심 1줄 근거 (실제 숫자 포함)"
    }},
    {{
      "speaker_id": "quant_dir",
      "name": "김도현",
      "role": "퀀트·수급본부장",
      "avatar": "📈",
      "vote": "buy | conditional | hold | avoid",
      "vote_label": "...",
      "reason": "..."
    }},
    {{
      "speaker_id": "risk_cro",
      "name": "최서연",
      "role": "리스크본부장(CRO)",
      "avatar": "🛡️",
      "vote": "buy | conditional | hold | avoid",
      "vote_label": "...",
      "reason": "..."
    }},
    {{
      "speaker_id": "global_dir",
      "name": "이준호",
      "role": "글로벌·매크로본부장",
      "avatar": "🌎",
      "vote": "buy | conditional | hold | avoid",
      "vote_label": "...",
      "reason": "..."
    }}
  ],
  "new_insights": [
    "이번 찬반 토론을 통해 새롭게 도출된 교차 통찰 1 (단순 뉴스 나열 금지, 서로 다른 데이터 충돌에서 나온 실전 결론)",
    "이번 찬반 토론을 통해 새롭게 도출된 교차 통찰 2",
    "이번 찬반 토론을 통해 새롭게 도출된 교차 통찰 3"
  ],
  "glossary": [
    {{"term": "이번 회의 발언에 실제로 나온 어려운 주식 용어 1 (예: 50일선 (바닥선))", "meaning": "주식 초보 대표님이 1초 만에 이해할 수 있는 아주 쉬운 일상 비유 뜻풀이 (1문장)"}},
    {{"term": "어려운 주식 용어 2 (예: 지지력 테스트)", "meaning": "쉬운 1문장 뜻풀이"}},
    {{"term": "어려운 주식 용어 3 (예: 눌림목 / 순매도 / PER 등)", "meaning": "쉬운 1문장 뜻풀이"}}
  ],
  "resolution": {{
    "verdict_type": "buy | conditional | hold | avoid",
    "verdict_badge": "최종 의결 배지 (예: 🟡 눌림목 대기 · 조건부 분할 진입 의결)",
    "vote_tally_text": "예: 조건부 2표 · 보류 1표 · 반대 1표",
    "key_disagreement": "이번 회의에서 임원들이 가장 치열하게 부딪힌 핵심 쟁점 1줄",
    "ceo_direct_answer": "대표님 질문에 대한 초보자 3초 직답 (2~3문장, 쉬운 우리말, 애매한 '조금만' 대신 구체적 금액·가격 포함)",
    "trade_numbers": {{
      "entry_low": 0,
      "entry_high": 0,
      "stop_loss": 0,
      "take_profit": 0,
      "stage1_pct": 50
    }},
    "action_plan": [
      "① 지금 당장 행동 & 구체적 가격대·금액 (대표님 기준금 반영)",
      "② 원금 방어 손절선 & 최대 비중 규칙",
      "③ 다음 매수·익절로 넘어가기 위해 확인할 핵심 신호"
    ]
  }}
}}
"""

    meeting_obj: Optional[Dict[str, Any]] = None
    t_llm_start = time.time()
    if os.environ.get("GEMINI_API_KEY"):
        try:
            from ai_analysis import generate_with_retry, safe_json_loads
            resp = generate_with_retry(
                prompt,
                json_mode=True,
                timeout=20,
                temperature=0.35,
                models_to_try=["gemini-3.5-flash-lite", "gemini-2.5-flash-lite", "gemini-2.5-flash"],
            )
            if resp:
                raw_txt = resp.text if hasattr(resp, "text") else str(resp)
                parsed = safe_json_loads(raw_txt)
                if isinstance(parsed, dict) and parsed.get("rounds") and parsed.get("resolution"):
                    meeting_obj = parsed
        except Exception as e:
            print(f"[BoardroomLive] Gemini meeting error ({t_name}): {e}")
    t_llm = time.time() - t_llm_start
    print(f"[BoardroomLive] Done ({t_name}): total={time.time() - t_start:.2f}s (facts={t_facts:.2f}s, llm={t_llm:.2f}s, ai_ok={bool(meeting_obj)})")

    if not meeting_obj:
        # AI 장애 시에도 실시간 팩트 기반 안전 회의록 반환
        rep = facts.get("stock_report") or {}
        p_str = rep.get("price_str") or facts["fact_cards"][0]["value"]
        meeting_obj = {
            "meeting_title": f"[{t_name}] 실시간 데이터 기반 임원 긴급 투자심의위원회",
            "agenda_summary": f"현재가 {p_str} 기준 {t_name}의 실시간 시세·수급·공시 팩트를 교차 점검했습니다.",
            "rounds": [
                {
                    "round_no": 1,
                    "round_title": "1차 · 본부별 실시간 팩트 보고",
                    "turns": [
                        {
                            "speaker_id": "sec_chief",
                            "name": "정유진",
                            "role": "비서실장 · 회의 주재",
                            "avatar": "👩‍💼",
                            "stance_badge": "📢 회의 개회",
                            "reply_to": "",
                            "message": f"대표님께서 요청하신 '{t_name}' 안건 회의를 시작합니다. 현재 실시간 데이터({p_str})를 바탕으로 본부별 의견을 청취하겠습니다.",
                        },
                        {
                            "speaker_id": "risk_cro",
                            "name": "최서연",
                            "role": "리스크본부장(CRO)",
                            "avatar": "🛡️",
                            "stance_badge": "🟡 보수적 방어",
                            "reply_to": "",
                            "message": "일시적인 AI 응답 지연으로 안전 점검 모드로 전환되었습니다. 급등 추격 매수를 자제하시고 -3.5% 손절 방어선과 분할 매수 원칙을 지켜주십시오.",
                        },
                    ],
                }
            ],
            "votes": [
                {"speaker_id": "research_vp", "name": "박진우", "role": "리서치센터장", "avatar": "👨‍💼", "vote": "conditional", "vote_label": "🟡 눌림목 조건부", "reason": "실시간 펀더멘털 및 리포트 기준 분할 접근 권장"},
                {"speaker_id": "quant_dir", "name": "김도현", "role": "퀀트·수급본부장", "avatar": "📈", "vote": "hold", "vote_label": "⏸️ 관망·보류", "reason": "외인·기관 수급 방향 재확인 필요"},
                {"speaker_id": "risk_cro", "name": "최서연", "role": "리스크본부장(CRO)", "avatar": "🛡️", "vote": "conditional", "vote_label": "🟡 눌림목 조건부", "reason": "-3.5% 손절선 및 15% 비중 엄수 조건"},
                {"speaker_id": "global_dir", "name": "이준호", "role": "글로벌·매크로본부장", "avatar": "🌎", "vote": "hold", "vote_label": "⏸️ 관망·보류", "reason": "환율·미국 선물 변동성 점검 필요"},
            ],
            "new_insights": [
                "일시적 AI 통신 지연으로 실시간 수치 기반 기본 방어 의결이 반환되었습니다. 잠시 후 '새 데이터로 재토론'을 눌러주세요."
            ],
            "resolution": {
                "verdict_type": "hold",
                "verdict_badge": "⏸️ 잠시 관망 · 재토론 권장",
                "vote_tally_text": "조건부 2표 · 보류 2표",
                "key_disagreement": "실시간 AI 토론 응답 지연으로 보수적 방어 원칙 우선 적용",
                "ceo_direct_answer": f"현재 {t_name}의 실시간 시세({p_str})를 확인했으나 AI 토론 연결이 일시 지연되었습니다. 급하게 추격 매수하지 마시고 잠시 후 재토론을 눌러주세요.",
                "action_plan": [
                    "① 시초가 급등 추격 매수 금지 및 지지선 확인",
                    "② 진입 시 -3.5% 손절선 및 분할 매수 원칙 엄수",
                    "③ 잠시 후 [↻ 새 데이터로 재토론] 버튼으로 5인 찬반 격론 재소집",
                ],
            },
        }
        ai_ok = False
    else:
        ai_ok = True

    # 📖 오늘 회의에 나온 어려운 주식 용어 1초 뜻풀이 자동 정리 (AI 생성 + 핵심 용어 자동 보강)
    raw_gloss = meeting_obj.get("glossary") or []
    glossary_clean: List[Dict[str, str]] = []
    seen_terms = set()
    for g in raw_gloss:
        if isinstance(g, dict) and g.get("term") and g.get("meaning"):
            t_str = str(g["term"]).strip()[:36]
            m_str = str(g["meaning"]).strip()[:130]
            t_key = t_str.replace(" ", "").lower()
            if t_key and t_key not in seen_terms:
                seen_terms.add(t_key)
                glossary_clean.append({"term": t_str, "meaning": m_str})
        if len(glossary_clean) >= 5:
            break

    all_talk_txt = " ".join([
        str(meeting_obj.get("meeting_title") or ""),
        str((meeting_obj.get("resolution") or {}).get("ceo_direct_answer") or ""),
        " ".join(
            str(t.get("message") or "")
            for rd in (meeting_obj.get("rounds") or [])
            for t in (rd.get("turns") or [])
        ),
    ])
    builtin_gloss = [
        ("20일선", "20일선 (한 달 평균가)", "최근 약 한 달 동안 이 주식을 산 사람들의 평균 본전 가격입니다."),
        ("50일선", "50일선 (두 달 반 바닥선)", "최근 두 달 반 동안 산 사람들의 평균 가격으로, 주가가 떨어질 때 버텨주는 바닥 쿠션 역할을 자주 합니다."),
        ("120일선", "120일선 (6개월 생명선)", "최근 반년 동안 산 사람들의 평균 가격으로, 장기 추세가 살아있는지 가늠하는 기준선입니다."),
        ("지지", "지지력 테스트 (바닥 시험)", "얼음판을 발로 톡톡 밟아보듯, 주가가 바닥선까지 내려왔을 때 안 깨지고 버티는지 시험해 보는 과정입니다."),
        ("눌림목", "눌림목 (잠깐 쉬는 세일 구간)", "오르던 주가가 잠깐 숨을 고르며 살짝 내려온 구간을 말합니다."),
        ("괴리율", "괴리율 (평균가와 가격 차이)", "현재 주가가 평균 가격(이평선)보다 몇 % 위나 아래에 떨어져 있는지를 보여주는 숫자입니다."),
        ("순매도", "순매도 (큰손이 팔아치움)", "외국인이나 기관이 산 물량보다 판 물량이 훨씬 많아 주가를 아래로 누르는 상태입니다."),
        ("PER", "PER (본전 회수 기간)", "회사가 지금처럼 돈을 벌 때 주가만큼 버는 데 몇 년 걸리는지 보여주며, 숫자가 낮을수록 저렴한 편입니다."),
        ("PBR", "PBR (자산 대비 주가)", "회사가 가진 순자산(건물·현금 등)과 주가를 비교한 수치로, 1배 이하면 재산가치보다 싸다는 뜻입니다."),
    ]
    for kw, label, desc in builtin_gloss:
        if len(glossary_clean) >= 4:
            break
        if kw in all_talk_txt and not any(kw.lower() in s for s in seen_terms):
            seen_terms.add(kw.lower())
            glossary_clean.append({"term": label, "meaning": desc})

    vote_summary = _build_vote_summary(meeting_obj.get("votes") or [])
    execution_plan = _build_execution_plan_table(
        facts=facts,
        user_holding=user_holding,
        resolution=meeting_obj.get("resolution") or {},
        capital_krw=capital_krw,
    )

    final_meeting = {
        "meeting_id": f"M-{now_kst.strftime('%Y%m%d-%H%M%S')}",
        "meeting_no": f"제{now_kst.strftime('%Y%m%d')}-{'속개' if is_followup else '심의'}호",
        "timestamp": time_fmt,
        "mode": facts["mode"],
        "target_name": t_name,
        "target_code": t_code,
        "ceo_question": eff_question or f"{t_name} 오늘 실시간 데이터 기반 5인 임원 찬반 토론",
        "is_followup": is_followup,
        "capital_krw": capital_krw,
        "user_holding": user_holding,
        "support_monitor": facts.get("support_monitor"),
        "fact_cards": fact_cards,
        "meeting_title": meeting_obj.get("meeting_title") or f"[{t_name}] 5인 임원 실시간 투자심의위원회",
        "agenda_summary": meeting_obj.get("agenda_summary") or "",
        "rounds": meeting_obj.get("rounds") or [],
        "votes": meeting_obj.get("votes") or [],
        "vote_summary": vote_summary,
        "execution_plan": execution_plan,
        "new_insights": meeting_obj.get("new_insights") or [],
        "glossary": glossary_clean,
        "resolution": meeting_obj.get("resolution") or {},
        "source": "live_gemini_boardroom" if ai_ok else "fallback",
        "cached": False,
    }

    if ai_ok and not is_followup and not eff_question:
        _upsert_meeting_cache(cache_key, final_meeting)

    return {"status": "success", "meeting": final_meeting}

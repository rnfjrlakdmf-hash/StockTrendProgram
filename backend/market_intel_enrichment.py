# -*- coding: utf-8 -*-
"""
[5대 실시간 인텔리전스 보강 엔진 — 0원 무료 공개 API 병렬 수집]
1. 🐳 외국인·기관 5일 연속 수급 & 쌍끌이 매집 추적
2. 📅 종목별 D-Day 이벤트 · 배당 · 최근 7일 DART 공시 요약
3. ⚖️ 동종 업종(경쟁사) 대비 저평가·고평가 신호등 & 경쟁사 비교
4. ⚡ 실시간 호가 매수/매도 힘겨루기 & 체결강도 게이지
5. 🌍 어젯밤 미국 연관 대장주 & 원/달러 환율 나비효과 분석
"""
from __future__ import annotations

import concurrent.futures
import re
import time
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional, Tuple

import pytz
import requests

KST = pytz.timezone("Asia/Seoul")
_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
    "Accept": "application/json, text/plain, */*",
    "Referer": "https://m.stock.naver.com/",
}

_INTEL_CACHE: Dict[str, Tuple[float, Dict[str, Any]]] = {}
_INTEL_TTL_SEC = 180.0  # 3분 캐시

_US_QUOTE_CACHE: Dict[str, Tuple[float, Dict[str, Any]]] = {}
_US_QUOTE_TTL_SEC = 300.0  # 5분 글로벌 캐시


def _parse_num(val: Any) -> float:
    if val is None:
        return 0.0
    if isinstance(val, (int, float)):
        return float(val)
    s = re.sub(r"[^0-9.\-+]", "", str(val))
    if not s or s in ("+", "-", ".", "+.", "-."):
        return 0.0
    try:
        return float(s)
    except Exception:
        return 0.0


def _fetch_yahoo_quote_fast(ticker: str) -> Dict[str, Any]:
    now_ts = time.time()
    cached = _US_QUOTE_CACHE.get(ticker)
    if cached and (now_ts - cached[0]) < _US_QUOTE_TTL_SEC:
        return cached[1]
    out = {"symbol": ticker, "price": 0.0, "change_pct": 0.0, "high": 0.0, "low": 0.0, "vol_ratio": 1.0}
    try:
        url = f"https://query1.finance.yahoo.com/v8/finance/chart/{ticker}?interval=1d&range=10d"
        r = requests.get(url, headers={"User-Agent": _HEADERS["User-Agent"]}, timeout=3.0)
        if r.status_code == 200:
            res_list = (r.json().get("chart") or {}).get("result") or []
            if res_list:
                meta = res_list[0].get("meta") or {}
                q = ((res_list[0].get("indicators") or {}).get("quote") or [{}])[0]
                closes = [float(x) for x in (q.get("close") or []) if x is not None and float(x) > 0]
                highs = [float(x) for x in (q.get("high") or []) if x is not None and float(x) > 0]
                lows = [float(x) for x in (q.get("low") or []) if x is not None and float(x) > 0]
                vols = [float(x) for x in (q.get("volume") or []) if x is not None and float(x) > 0]

                price = float(meta.get("regularMarketPrice") or (closes[-1] if closes else 0.0))
                prev_close = float(meta.get("chartPreviousClose") or (closes[-2] if len(closes) >= 2 else price))
                if len(closes) >= 2 and abs(prev_close - price) < 1e-9:
                    prev_close = closes[-2]
                chg_pct = round(((price - prev_close) / prev_close) * 100.0, 2) if prev_close > 0 else 0.0
                vol_ratio = 1.0
                if len(vols) >= 6:
                    avg5 = sum(vols[-6:-1]) / 5.0
                    if avg5 > 0:
                        vol_ratio = round(vols[-1] / avg5, 2)
                # 최근 5일 상승일 거래량 / 하락일 거래량 (미국 기관 매집 프록시)
                up_vol = 0.0
                dn_vol = 0.0
                n_len = min(len(closes), len(vols))
                for i in range(max(1, n_len - 5), n_len):
                    if closes[i] >= closes[i - 1]:
                        up_vol += vols[i]
                    else:
                        dn_vol += vols[i]
                accum_ratio = round((up_vol + 1.0) / (dn_vol + 1.0), 2) if (up_vol + dn_vol) > 0 else 1.0
                out = {
                    "symbol": ticker,
                    "price": round(price, 2),
                    "change_pct": chg_pct,
                    "high": round(highs[-1], 2) if highs else round(price, 2),
                    "low": round(lows[-1], 2) if lows else round(price, 2),
                    "vol_ratio": vol_ratio,
                    "accum_ratio": accum_ratio,
                }
    except Exception:
        pass
    _US_QUOTE_CACHE[ticker] = (now_ts, out)
    return out


# =============================================================================
# 1. 🐳 외국인·기관 5일 연속 수급 & 쌍끌이 매집 추적
# =============================================================================
def fetch_investor_flow_5d(symbol: str, is_us: bool, current_price: float = 0.0) -> Dict[str, Any]:
    sym = str(symbol or "").split(".")[0].upper()
    if is_us:
        yq = _fetch_yahoo_quote_fast(sym)
        acc = float(yq.get("accum_ratio", 1.0) or 1.0)
        vr = float(yq.get("vol_ratio", 1.0) or 1.0)
        if acc >= 1.6 and vr >= 1.1:
            badge = f"🐳 미국 기관 매집 우세 (상승거래량 {acc:.1f}배)"
            tone = "bull"
            delta = 4.0
            note = "최근 5일간 상승일 거래량이 하락일보다 압도적으로 많아 미국 기관·패시브 자금 유입 신호가 강합니다."
        elif acc >= 1.15:
            badge = f"🟢 매수 거래량 우위 ({acc:.1f}배)"
            tone = "bull"
            delta = 2.0
            note = "최근 5일 기준 상승일 거래량이 우세해 매수 에너지가 안정적으로 유지되고 있습니다."
        elif acc <= 0.65:
            badge = f"⚠️ 차익실현 매도 우세 ({acc:.2f}배)"
            tone = "bear"
            delta = -3.0
            note = "최근 5일간 하락일 거래량이 더 많아 단기 차익실현 매물 소화 구간입니다."
        else:
            badge = "➖ 미국 수급 중립·관망"
            tone = "neutral"
            delta = 0.0
            note = "최근 5일 매수·매도 거래량이 균형을 이루며 방향성 탐색 중입니다."
        return {
            "is_us": True,
            "foreign_5d_qty": 0,
            "inst_5d_qty": 0,
            "foreign_5d_eok": 0.0,
            "inst_5d_eok": 0.0,
            "foreign_streak": 0,
            "inst_streak": 0,
            "is_twin_buy": acc >= 1.6,
            "flow_badge": badge,
            "flow_tone": tone,
            "flow_score_delta": delta,
            "easy_note": note,
            "daily_rows": [],
        }

    daily_rows: List[Dict[str, Any]] = []
    f_total = 0
    i_total = 0
    f_streak = 0
    i_streak = 0
    f_hold_ratio = ""
    try:
        url = f"https://m.stock.naver.com/api/stock/{sym}/trend?pageSize=5&page=1"
        r = requests.get(url, headers=_HEADERS, timeout=3.0)
        if r.status_code == 200:
            rows = r.json()
            if isinstance(rows, list):
                for idx, row in enumerate(rows[:5]):
                    dt_raw = str(row.get("bizdate") or "")
                    dt_fmt = f"{dt_raw[4:6]}.{dt_raw[6:8]}" if len(dt_raw) >= 8 else dt_raw
                    fq = int(_parse_num(row.get("foreignerPureBuyQuant")))
                    iq = int(_parse_num(row.get("organPureBuyQuant")))
                    if idx == 0:
                        f_hold_ratio = str(row.get("foreignerHoldRatio") or "")
                    f_total += fq
                    i_total += iq
                    daily_rows.append({"date": dt_fmt, "foreign_qty": fq, "inst_qty": iq})

                # 최근일부터 연속 순매수(+) / 순매도(-) 일수 계산
                if daily_rows:
                    f_dir = 1 if daily_rows[0]["foreign_qty"] > 0 else (-1 if daily_rows[0]["foreign_qty"] < 0 else 0)
                    for dr in daily_rows:
                        if f_dir > 0 and dr["foreign_qty"] > 0:
                            f_streak += 1
                        elif f_dir < 0 and dr["foreign_qty"] < 0:
                            f_streak -= 1
                        else:
                            break
                    i_dir = 1 if daily_rows[0]["inst_qty"] > 0 else (-1 if daily_rows[0]["inst_qty"] < 0 else 0)
                    for dr in daily_rows:
                        if i_dir > 0 and dr["inst_qty"] > 0:
                            i_streak += 1
                        elif i_dir < 0 and dr["inst_qty"] < 0:
                            i_streak -= 1
                        else:
                            break
    except Exception:
        pass

    px = current_price if current_price > 0 else 10000.0
    f_eok = round((f_total * px) / 1e8, 1)
    i_eok = round((i_total * px) / 1e8, 1)
    is_twin_buy = f_total > 0 and i_total > 0
    is_twin_sell = f_total < 0 and i_total < 0

    delta = 0.0
    if is_twin_buy:
        badge = f"🔥 외인·기관 쌍끌이 매집 (외인 {f_eok:+.1f}억 · 기관 {i_eok:+.1f}억)"
        tone = "bull"
        delta = 6.0 if (f_streak >= 2 or i_streak >= 2) else 4.5
        note = "외국인과 기관 큰손이 최근 5거래일 동시에 순매수 중인 가장 이상적인 쌍끌이 수급입니다!"
    elif f_streak >= 3 or (f_total > 0 and f_eok >= 10.0):
        badge = f"🐳 외국인 {max(1, f_streak)}일 연속 순매수 ({f_eok:+.1f}억)"
        tone = "bull"
        delta = 4.0
        note = f"외국인 자금이 최근 꾸준히 유입({f_eok:+.1f}억)되며 주가 하방을 든든하게 받쳐주고 있습니다."
    elif i_streak >= 3 or (i_total > 0 and i_eok >= 10.0):
        badge = f"🏦 기관 {max(1, i_streak)}일 연속 매집 ({i_eok:+.1f}억)"
        tone = "bull"
        delta = 3.5
        note = f"국내 기관 투자자가 최근 5일간 {i_eok:+.1f}억 순매수하며 주가를 이끌고 있습니다."
    elif is_twin_sell:
        badge = f"⚠️ 외인·기관 동반 매도 (외인 {f_eok:+.1f}억 · 기관 {i_eok:+.1f}억)"
        tone = "bear"
        delta = -4.5
        note = "최근 5일간 외국인과 기관이 모두 팔고 있어 개인 수급만으로는 반등이 무거울 수 있습니다."
    elif f_streak <= -3 or i_streak <= -3:
        badge = "🟡 큰손 이탈 주의 (연속 순매도 감지)"
        tone = "bear"
        delta = -2.5
        note = "큰손 주체 중 한 곳에서 3일 이상 연속 매도가 나오고 있어 수급 전환 확인이 필요합니다."
    else:
        badge = "➖ 외인·기관 수급 중립 (눈치보기)"
        tone = "neutral"
        delta = 0.0
        note = "최근 5일간 외국인과 기관의 수급이 엇갈리며 방향성을 탐색하는 구간입니다."

    return {
        "is_us": False,
        "foreign_5d_qty": f_total,
        "inst_5d_qty": i_total,
        "foreign_5d_eok": f_eok,
        "inst_5d_eok": i_eok,
        "foreign_streak": f_streak,
        "inst_streak": i_streak,
        "foreign_hold_ratio": f_hold_ratio,
        "is_twin_buy": is_twin_buy,
        "flow_badge": badge,
        "flow_tone": tone,
        "flow_score_delta": delta,
        "easy_note": note,
        "daily_rows": daily_rows,
    }


# =============================================================================
# 2 & 3. 📅 D-Day 이벤트·DART 공시 + ⚖️ 업종 대비 저평가/고평가 & 경쟁사 비교
# =============================================================================
_US_PEERS_MAP: Dict[str, List[Tuple[str, str]]] = {
    "NVDA": [("AMD", "AMD"), ("AVGO", "브로드컴"), ("TSM", "TSMC")],
    "AMD": [("NVDA", "엔비디아"), ("INTC", "인텔"), ("AVGO", "브로드컴")],
    "AVGO": [("NVDA", "엔비디아"), ("QCOM", "퀄컴"), ("MRVL", "마벨")],
    "TSLA": [("RIVN", "리비안"), ("GM", "GM"), ("F", "포드")],
    "GOOGL": [("MSFT", "마이크로소프트"), ("META", "메타"), ("AMZN", "아마존")],
    "MSFT": [("GOOGL", "구글"), ("AAPL", "애플"), ("AMZN", "아마존")],
    "AAPL": [("MSFT", "마이크로소프트"), ("GOOGL", "구글"), ("AMZN", "아마존")],
    "PLTR": [("SNOW", "스노우플레이크"), ("CRWD", "크라우드스트라이크"), ("MSFT", "마이크로소프트")],
    "IONQ": [("RGTI", "리게티"), ("QBTS", "디웨이브"), ("NVDA", "엔비디아")],
}


def fetch_events_and_valuation(symbol: str, is_us: bool, name: str = "") -> Tuple[Dict[str, Any], Dict[str, Any]]:
    sym = str(symbol or "").split(".")[0].upper()
    now_kst = datetime.now(KST)
    cutoff_7d = (now_kst - timedelta(days=7)).strftime("%Y.%m.%d")

    events_out: Dict[str, Any] = {
        "dart_count_7d": 0,
        "latest_disclosures": [],
        "dividend_yield_pct": 0.0,
        "market_cap_str": "",
        "event_badges": [],
        "easy_event_note": "최근 7일간 특이 공시 없이 안정적인 일정 구간입니다.",
    }
    val_out: Dict[str, Any] = {
        "per": None,
        "pbr": None,
        "industry_per": None,
        "per_gap_pct": None,
        "val_light": "yellow",
        "val_badge": "⚖️ 업종 밸류에이션 기준 확인 중",
        "easy_val_note": "실적 대비 주가 수준을 참고 지표로 함께 점검하세요.",
        "peers": [],
    }

    if is_us:
        events_out["event_badges"] = ["🇺🇸 미국 SEC 공시 종목", "📅 분기 실적발표(어닝) 일정 유의"]
        events_out["easy_event_note"] = "미국 상장사는 분기 실적발표(Earnings) 직전·직후 변동성이 크므로 발표 일정을 함께 체크하세요."
        peer_defs = _US_PEERS_MAP.get(sym, [("QQQ", "나스닥100"), ("SPY", "S&P500"), ("NVDA", "엔비디아")])
        peers_res = []
        for ps, pn in peer_defs[:3]:
            if ps == sym:
                continue
            pq = _fetch_yahoo_quote_fast(ps)
            if pq.get("price", 0) > 0:
                peers_res.append({
                    "symbol": ps,
                    "name": pn,
                    "price_str": f"${pq['price']:,.2f}",
                    "change_pct": pq.get("change_pct", 0.0),
                })
        val_out["peers"] = peers_res
        val_out["val_badge"] = "🇺🇸 미국 동종 대장주 상대 강도 비교"
        val_out["easy_val_note"] = "미국 경쟁 대장주들의 당일 흐름과 나란히 비교해 이 종목이 주도주인지 후발주인지 바로 확인하세요."
        return events_out, val_out

    # KR: Naver Mobile integration API (PER, PBR, 동일업종 PER, 배당수익률, 시총, 경쟁사)
    try:
        url_int = f"https://m.stock.naver.com/api/stock/{sym}/integration"
        r = requests.get(url_int, headers=_HEADERS, timeout=3.0)
        if r.status_code == 200:
            j = r.json() or {}
            total_infos = j.get("totalInfos") or []
            info_map = {str(it.get("code") or ""): str(it.get("value") or "") for it in total_infos if isinstance(it, dict)}

            per_v = _parse_num(info_map.get("per"))
            pbr_v = _parse_num(info_map.get("pbr"))
            div_v = _parse_num(info_map.get("dividendYieldRatio") or info_map.get("dividendYield"))
            mcap_s = info_map.get("marketValue") or ""

            if div_v > 0:
                events_out["dividend_yield_pct"] = round(div_v, 2)
                events_out["event_badges"].append(f"💰 배당수익률 {div_v:.2f}%")
            else:
                events_out["event_badges"].append("💸 무배당 (배당 없음)")
            if mcap_s:
                events_out["market_cap_str"] = mcap_s
                events_out["event_badges"].append(f"🏢 시총 {mcap_s}")

            # 동일업종 PER 및 경쟁사 목록 (industryCompareInfo가 list인 경우 안전 처리!)
            peers_raw = j.get("industryCompareInfo")
            ind_per = _parse_num(j.get("industryPer"))
            if isinstance(peers_raw, dict):
                if ind_per <= 0:
                    ind_per = _parse_num(peers_raw.get("industryPer"))
                peers_list = peers_raw.get("compareStocks") or []
            elif isinstance(peers_raw, list):
                peers_list = peers_raw
            else:
                peers_list = []

            peers_clean: List[Dict[str, Any]] = []
            peer_pers: List[float] = []
            for p_it in peers_list[:6]:
                if not isinstance(p_it, dict):
                    continue
                p_code = str(p_it.get("itemCode") or p_it.get("reutersCode") or "").strip()
                p_name = str(p_it.get("stockName") or "").strip()
                p_price = _parse_num(p_it.get("closePrice"))
                p_chg = _parse_num(p_it.get("fluctuationsRatio"))
                p_per = _parse_num(p_it.get("per"))
                if p_per > 0 and p_per < 200:
                    peer_pers.append(p_per)
                if p_code and p_code != sym and p_name and len(peers_clean) < 3:
                    peers_clean.append({
                        "symbol": p_code,
                        "name": p_name,
                        "price_str": f"{int(p_price):,}원" if p_price > 0 else "-",
                        "change_pct": round(p_chg, 2),
                    })

            if ind_per <= 0 and peer_pers:
                ind_per = round(sum(peer_pers) / len(peer_pers), 2)

            val_out["per"] = round(per_v, 2) if per_v > 0 else None
            val_out["pbr"] = round(pbr_v, 2) if pbr_v > 0 else None
            val_out["industry_per"] = round(ind_per, 2) if ind_per > 0 else None
            val_out["peers"] = peers_clean

            if per_v > 0 and ind_per > 0:
                gap = round(((per_v - ind_per) / ind_per) * 100.0, 1)
                val_out["per_gap_pct"] = gap
                if gap <= -15.0:
                    val_out["val_light"] = "green"
                    val_out["val_badge"] = f"🟢 업종 평균 대비 {abs(gap):.0f}% 저평가 (PER {per_v:.1f}배 vs 업종 {ind_per:.1f}배)"
                    val_out["easy_val_note"] = "같은 업종 경쟁사들보다 이익 대비 주가가 저렴한 편이라 가격 부담이 적습니다."
                elif gap >= 35.0:
                    val_out["val_light"] = "red"
                    val_out["val_badge"] = f"🔴 업종 평균 대비 +{gap:.0f}% 고평가 구간 (PER {per_v:.1f}배 vs 업종 {ind_per:.1f}배)"
                    val_out["easy_val_note"] = "미래 성장 기대감이 주가에 많이 반영된 구간이므로 실적 성장 지속 여부를 꼭 체크하세요."
                else:
                    val_out["val_light"] = "yellow"
                    val_out["val_badge"] = f"🟡 업종 평균과 비슷한 적정 수준 (PER {per_v:.1f}배 vs 업종 {ind_per:.1f}배)"
                    val_out["easy_val_note"] = "동종 업계 평균 가격대에 위치해 차트·수급 흐름에 따라 움직일 가능성이 큽니다."
            elif per_v > 0 and pbr_v > 0:
                if pbr_v < 1.0 and per_v <= 15.0:
                    val_out["val_light"] = "green"
                    val_out["val_badge"] = f"🟢 저평가 가치주 구간 (PER {per_v:.1f}배 · PBR {pbr_v:.2f}배)"
                    val_out["easy_val_note"] = "이익(PER)과 순자산(PBR 1배 미만) 대비 주가가 모두 저렴한 편이라 가격 부담이 적습니다."
                elif per_v >= 35.0:
                    val_out["val_light"] = "red"
                    val_out["val_badge"] = f"🔴 고성장·고PER 구간 (PER {per_v:.1f}배 · PBR {pbr_v:.2f}배)"
                    val_out["easy_val_note"] = "미래 성장 기대감이 주가에 크게 반영된 구간이므로 실적 증가세를 함께 점검하세요."
                else:
                    val_out["val_light"] = "yellow"
                    val_out["val_badge"] = f"🟡 적정 밸류 구간 (PER {per_v:.1f}배 · PBR {pbr_v:.2f}배)"
                    val_out["easy_val_note"] = "실적 대비 무난한 가격대에 위치해 경쟁사 흐름과 수급을 함께 참고하세요."
            elif pbr_v > 0:
                if pbr_v < 1.0:
                    val_out["val_light"] = "green"
                    val_out["val_badge"] = f"🟢 자산가치 저평가 (PBR {pbr_v:.2f}배 · 장부가 미만)"
                    val_out["easy_val_note"] = "회사가 가진 순자산보다 주가가 싸게 거래되는 저PBR 가치주 영역입니다."
                else:
                    val_out["val_light"] = "yellow"
                    val_out["val_badge"] = f"🟡 PBR {pbr_v:.2f}배"
    except Exception:
        pass

    # KR: 최근 7일 DART 공시 조회
    try:
        url_d = f"https://m.stock.naver.com/api/stock/{sym}/disclosure?pageSize=5&page=1"
        rd = requests.get(url_d, headers=_HEADERS, timeout=2.5)
        if rd.status_code == 200:
            dj = rd.json()
            d_list = dj if isinstance(dj, list) else (dj.get("disclosures") or [])
            recent_list = []
            for d in d_list[:5]:
                dt_s = str(d.get("date") or d.get("rceptDt") or "").replace("-", ".")[:10]
                title = str(d.get("title") or d.get("reportNm") or "").strip()
                if dt_s >= cutoff_7d and title:
                    recent_list.append({"date": dt_s, "title": title})
            events_out["dart_count_7d"] = len(recent_list)
            events_out["latest_disclosures"] = recent_list[:3]
            if recent_list:
                events_out["event_badges"].insert(0, f"📢 최근 7일 DART 공시 {len(recent_list)}건")
                events_out["easy_event_note"] = f"최근 7일 내 [{recent_list[0]['title'][:28]}] 등 공시 {len(recent_list)}건이 접수되었습니다. 공시 내용을 함께 체크하세요."
    except Exception:
        pass

    if not events_out["event_badges"]:
        events_out["event_badges"] = ["✅ 최근 7일 특이 공시 없음"]

    return events_out, val_out


# =============================================================================
# 4. ⚡ 장중 실시간 호가 매수/매도 힘겨루기 & 체결강도 게이지
# =============================================================================
def fetch_orderbook_strength(symbol: str, is_us: bool) -> Dict[str, Any]:
    sym = str(symbol or "").split(".")[0].upper()
    if is_us:
        yq = _fetch_yahoo_quote_fast(sym)
        hi = float(yq.get("high", 0) or 0)
        lo = float(yq.get("low", 0) or 0)
        px = float(yq.get("price", 0) or 0)
        vr = float(yq.get("vol_ratio", 1.0) or 1.0)
        buy_pct = round(((px - lo) / max(1e-6, hi - lo)) * 100.0, 1) if hi > lo else 50.0
        buy_pct = max(10.0, min(95.0, buy_pct))
        strength = round(60.0 + buy_pct * 0.9 * min(1.3, max(0.8, vr)), 1)
        if strength >= 120:
            badge = f"🔥 미국 매수세 강함 (강도 {strength:.0f}%)"
            tone = "bull"
            delta = 2.5
        elif strength <= 85:
            badge = f"🔴 매도 압력 우세 (강도 {strength:.0f}%)"
            tone = "bear"
            delta = -2.0
        else:
            badge = f"⚖️ 매수·매도 균형 (강도 {strength:.0f}%)"
            tone = "neutral"
            delta = 0.0
        return {
            "buy_power_pct": buy_pct,
            "strength_pct": strength,
            "total_buy_qty": 0,
            "total_sell_qty": 0,
            "strength_badge": badge,
            "strength_tone": tone,
            "strength_score_delta": delta,
            "easy_note": "당일 고가·저가 대비 현재가 위치와 거래량을 합산해 실시간 매수 힘을 측정했습니다.",
        }

    buy_qty = 0
    sell_qty = 0
    try:
        url = f"https://m.stock.naver.com/api/stock/{sym}/askingPrice"
        r = requests.get(url, headers=_HEADERS, timeout=2.5)
        if r.status_code == 200:
            j = r.json() or {}
            buy_qty = int(_parse_num(j.get("totalBuyAmount") or j.get("totalBidQuantity")))
            sell_qty = int(_parse_num(j.get("totalSellAmount") or j.get("totalAskQuantity")))
            if buy_qty == 0 and sell_qty == 0:
                bids = j.get("buyInfos") or j.get("bidInfos") or []
                asks = j.get("sellInfos") or j.get("askInfos") or []
                buy_qty = sum(int(_parse_num(x.get("count") or x.get("quantity"))) for x in bids if isinstance(x, dict))
                sell_qty = sum(int(_parse_num(x.get("count") or x.get("quantity"))) for x in asks if isinstance(x, dict))
    except Exception:
        pass

    tot = buy_qty + sell_qty
    if tot > 0:
        buy_pct = round((buy_qty / tot) * 100.0, 1)
        # 호가창에서는 매수잔량/매도잔량 비율을 100% 기준 힘겨루기 지수로 변환
        strength = round((buy_qty / max(1, sell_qty)) * 100.0, 1)
        strength = max(25.0, min(250.0, strength))
    else:
        buy_pct = 50.0
        strength = 100.0

    if buy_pct >= 60.0:
        badge = f"🔥 매수 대기 힘 우세 (매수비율 {buy_pct:.0f}% · 강도 {strength:.0f}%)"
        tone = "bull"
        delta = 2.5
        note = "호가창에 사려는 대기 물량이 팔려는 물량보다 뚜렷하게 많아 하방 지지력이 단단합니다."
    elif buy_pct <= 40.0:
        badge = f"🔴 매도 벽 두꺼움 (매수비율 {buy_pct:.0f}% · 강도 {strength:.0f}%)"
        tone = "bear"
        delta = -2.0
        note = "위쪽 호가에 팔려는 매도 물량이 더 많이 쌓여 있어 돌파 시 거래량 동반이 필요합니다."
    else:
        badge = f"⚖️ 매수·매도 팽팽함 (매수비율 {buy_pct:.0f}%)"
        tone = "neutral"
        delta = 0.0
        note = "호가창의 매수·매도 잔량이 균형을 이루며 눈치보기 장세입니다."

    return {
        "buy_power_pct": buy_pct,
        "strength_pct": strength,
        "total_buy_qty": buy_qty,
        "total_sell_qty": sell_qty,
        "strength_badge": badge,
        "strength_tone": tone,
        "strength_score_delta": delta,
        "easy_note": note,
    }


# =============================================================================
# 5. 🌍 어젯밤 미국 연관 대장주 & 원/달러 환율 나비효과
# =============================================================================
def _pick_us_leaders_for_stock(name: str, sector: str, is_us: bool, sym: str) -> Tuple[str, List[Tuple[str, str]]]:
    txt = f"{name} {sector}".upper()
    if any(k in txt for k in ("카지노", "파라다이스", "강원랜드", "GKL", "호텔", "리조트", "레저", "관광", "여행")):
        return "글로벌 카지노·리조트", [("LVS", "라스베이거스샌즈"), ("WYNN", "윈리조트")]
    if any(k in txt for k in ("반도체", "하이닉스", "삼성전자", "HBM", "칩", "소부장", "NVDA", "AMD", "AVGO")):
        return "글로벌 반도체", [("NVDA", "엔비디아"), ("SOXX", "미 반도체ETF")]
    if any(k in txt for k in ("2차전지", "배터리", "에코프로", "양극재", "리튬", "전기차", "현대차", "기아", "TSLA")):
        return "글로벌 전기차·배터리", [("TSLA", "테슬라"), ("LIT", "배터리ETF")]
    if any(k in txt for k in ("바이오", "제약", "신약", "헬스", "알테오젠", "셀트리온", "클래시스", "미용", "의료")):
        return "글로벌 바이오·헬스케어", [("LLY", "일라이릴리"), ("XBI", "미 바이오ETF")]
    if any(k in txt for k in ("방산", "한화에어로", "넥스원", "현대로템", "항공", "우주", "KAI")):
        return "글로벌 방산·우주항공", [("LMT", "록히드마틴"), ("ITA", "미 방산ETF")]
    if any(k in txt for k in ("조선", "중공업", "한화오션", "해운", "HMM")):
        return "글로벌 조선·중공업", [("CAT", "캐터필러"), ("XLI", "미 산업재ETF")]
    if any(k in txt for k in ("전력", "원전", "에너빌리티", "에너지", "정유", "E1", "가스", "일렉트릭")):
        return "글로벌 전력·에너지", [("VST", "비스트라에너지"), ("XLE", "미 에너지ETF")]
    if any(k in txt for k in ("네이버", "NAVER", "카카오", "씨엔에스", "CNS", "SDS", "클라우드", "소프트", "IT서비스")):
        return "글로벌 빅테크·클라우드", [("MSFT", "마이크로소프트"), ("GOOGL", "알파벳(구글)")]
    if any(k in txt for k in ("엔터", "하이브", "JYP", "SM", "YG", "게임", "크래프톤", "미디어", "스튜디오")):
        return "글로벌 엔터·미디어", [("NFLX", "넷플릭스"), ("DIS", "디즈니")]
    if any(k in txt for k in ("화장품", "실리콘투", "아모레", "패션", "F&F", "에이피알", "소비")):
        return "글로벌 뷰티·소비재", [("ELF", "e.l.f.뷰티"), ("XLY", "미 소비재ETF")]
    if any(k in txt for k in ("은행", "금융", "증권", "보험", "KB", "신한", "하나")):
        return "글로벌 금융", [("JPM", "JP모건"), ("XLF", "미 금융ETF")]
    if is_us:
        return "미국 나스닥·S&P500", [("QQQ", "나스닥100"), ("SPY", "S&P500")]
    return "미국 기술주·시장 전체", [("QQQ", "나스닥100"), ("SOXX", "미 반도체ETF")]


def fetch_us_butterfly_effect(symbol: str, name: str, sector: str, is_us: bool) -> Dict[str, Any]:
    theme_label, leaders = _pick_us_leaders_for_stock(name, sector, is_us, symbol)
    items = []
    avg_chg = 0.0
    for tk, lbl in leaders:
        q = _fetch_yahoo_quote_fast(tk)
        items.append({
            "symbol": tk,
            "name": lbl,
            "price_str": f"${q['price']:,.2f}" if q.get("price", 0) > 0 else "-",
            "change_pct": q.get("change_pct", 0.0),
        })
        avg_chg += float(q.get("change_pct", 0.0) or 0.0)
    if items:
        avg_chg = round(avg_chg / len(items), 2)

    fx_q = _fetch_yahoo_quote_fast("KRW=X")
    fx_rate = round(float(fx_q.get("price", 0) or 1355.0), 1)
    fx_chg = float(fx_q.get("change_pct", 0.0) or 0.0)

    if avg_chg >= 1.0:
        wind_badge = f"🟢 미국 {theme_label} 훈풍 (평균 {avg_chg:+.2f}%)"
        wind_tone = "bull"
        note = f"어젯밤 미국 연관 대장주({', '.join(x['name'] + ' ' + format(x['change_pct'], '+.1f') + '%' for x in items)})가 강세를 보여 국내 동종 업종 투자심리에 우호적인 바람이 불고 있습니다."
    elif avg_chg <= -1.0:
        wind_badge = f"🔴 미국 {theme_label} 역풍 (평균 {avg_chg:+.2f}%)"
        wind_tone = "bear"
        note = f"어젯밤 미국 연관 대장주({', '.join(x['name'] + ' ' + format(x['change_pct'], '+.1f') + '%' for x in items)})가 조정을 받아 단기 경계 심리가 유입될 수 있습니다."
    else:
        wind_badge = f"⚪ 미국 {theme_label} 보합 (평균 {avg_chg:+.2f}%)"
        wind_tone = "neutral"
        note = f"어젯밤 미국 연관 업종이 보합권({avg_chg:+.2f}%)으로 마감해 오늘 국내 개별 재료·수급이 더 크게 작용합니다."

    return {
        "theme_label": theme_label,
        "leaders": items,
        "avg_us_chg_pct": avg_chg,
        "fx_rate": fx_rate,
        "fx_chg_pct": fx_chg,
        "wind_badge": wind_badge,
        "wind_tone": wind_tone,
        "easy_note": note,
    }


# =============================================================================
# 🚀 통합 병렬 수집 진입점 (5대 인텔리전스 한 번에 ~0.4초 완료!)
# =============================================================================
def fetch_full_stock_intelligence(
    symbol: str,
    name: str = "",
    sector: str = "",
    is_us: bool = False,
    current_price: float = 0.0,
) -> Dict[str, Any]:
    sym = str(symbol or "").split(".")[0].upper()
    cache_key = f"{sym}:{'US' if is_us else 'KR'}"
    now_ts = time.time()
    cached = _INTEL_CACHE.get(cache_key)
    if cached and (now_ts - cached[0]) < _INTEL_TTL_SEC:
        return cached[1]

    ex = concurrent.futures.ThreadPoolExecutor(max_workers=4)
    try:
        f_flow = ex.submit(fetch_investor_flow_5d, sym, is_us, current_price)
        f_ev_val = ex.submit(fetch_events_and_valuation, sym, is_us, name)
        f_str = ex.submit(fetch_orderbook_strength, sym, is_us)
        f_us = ex.submit(fetch_us_butterfly_effect, sym, name, sector, is_us)

        flow = f_flow.result(timeout=4.0)
        events, valuation = f_ev_val.result(timeout=4.0)
        orderbook = f_str.result(timeout=4.0)
        us_butterfly = f_us.result(timeout=4.0)
    except Exception:
        flow = fetch_investor_flow_5d(sym, is_us, current_price)
        events, valuation = fetch_events_and_valuation(sym, is_us, name)
        orderbook = fetch_orderbook_strength(sym, is_us)
        us_butterfly = fetch_us_butterfly_effect(sym, name, sector, is_us)
    finally:
        ex.shutdown(wait=False, cancel_futures=True)

    pack = {
        "updated_at": datetime.now(KST).strftime("%H:%M:%S"),
        "investor_flow": flow,
        "events_dart": events,
        "valuation": valuation,
        "orderbook": orderbook,
        "us_butterfly": us_butterfly,
    }
    _INTEL_CACHE[cache_key] = (now_ts, pack)
    return pack

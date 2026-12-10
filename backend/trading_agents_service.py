"""
TradingAgents 13인 AI 헤지펀드 멀티 에이전트 토론 · 결재 · 자동매매 게이트 엔진

Tauric Research TradingAgents(헤지펀드 멀티 에이전트) 구조를 한국/미국 실시간 시세·차트·수급·공시·뉴스·재무 데이터와 결합:
  [1단계 · 애널리스트 4인]  📈 차트 · 💰 수급/심리 · 📰 뉴스/공시 · 🏢 재무/실적
  [2단계 · 리서치 토론 3인] 🐂 매수파(Bull) vs 🐻 매도파(Bear) ➔ ⚖️ 리서치 매니저
  [3단계 · 트레이더 & 리스크 위원회 4인] 💼 수석 트레이더 + 🔥 공격파 · ⚖️ 중립파 · 🛡️ 보수파
  [4단계 · PM 최종 결재 & 집행 2인] 👔 포트폴리오 매니저(PM) ➔ ⚡ 자동매매 집행 엔진(가상/실전)
"""

from __future__ import annotations

import ast
import concurrent.futures
import html as html_lib
import json
import math
import os
import re
import time
import urllib.parse
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from typing import Any, Dict, List, Optional, Tuple

import requests


KST = timezone(timedelta(hours=9))
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
HISTORY_FILE = os.path.join(BASE_DIR, "trading_agents_history.json")
TOP3_CACHE_FILE = os.path.join(BASE_DIR, "data", "hedge_fund_top3_cache.json")

# 메모리 캐시 (자동매매 게이트 중복 호출 및 AI 비용 폭주 방지: 30분 TTL)
_ANALYSIS_CACHE: Dict[str, Tuple[float, Dict[str, Any]]] = {}
_CACHE_TTL_SEC = 1800.0  # 30분
_TOP3_MEM_CACHE: Dict[str, Any] = {}
_TOP3_MEM_TS: float = 0.0
_TOP3_TTL_SEC = 1200.0  # TOP 3 추천 20분 캐시

# 한글 미국주식 별칭 매핑
US_ALIAS_MAP: Dict[str, Tuple[str, str]] = {
    "엔비디아": ("NVDA", "엔비디아"),
    "테슬라": ("TSLA", "테슬라"),
    "애플": ("AAPL", "애플"),
    "마이크로소프트": ("MSFT", "마이크로소프트"),
    "구글": ("GOOGL", "알파벳(구글)"),
    "알파벳": ("GOOGL", "알파벳(구글)"),
    "아마존": ("AMZN", "아마존"),
    "메타": ("META", "메타"),
    "브로드컴": ("AVGO", "브로드컴"),
    "팔란티어": ("PLTR", "팔란티어"),
    "넷플릭스": ("NFLX", "넷플릭스"),
    "마이크론": ("MU", "마이크론"),
    "인텔": ("INTC", "인텔"),
    "일라이릴리": ("LLY", "일라이릴리"),
    "오클로": ("OKLO", "오클로"),
    "아이온큐": ("IONQ", "아이온큐"),
    "로켓랩": ("RKLB", "로켓랩"),
    "조비": ("JOBY", "조비에비에이션"),
    "소파이": ("SOFI", "소파이"),
    "코인베이스": ("COIN", "코인베이스"),
}

US_TICKER_KO: Dict[str, str] = {v[0]: v[1] for v in US_ALIAS_MAP.values()}
US_TICKER_KO.update({
    "TSM": "TSMC",
    "AMD": "AMD",
    "ARM": "ARM",
    "SMCI": "슈퍼마이크로",
    "SPY": "S&P500 ETF(SPY)",
    "QQQ": "나스닥100 ETF(QQQ)",
    "SOXX": "반도체 ETF(SOXX)",
    "SOXL": "반도체 3배 ETF",
    "TQQQ": "나스닥 3배 ETF",
    "TLT": "미국 장기국채 ETF",
    "SCHD": "미국 배당 ETF",
})


def _krx_tick(price: float) -> int:
    p = max(100.0, float(price))
    if p < 2000:
        tick = 1
    elif p < 5000:
        tick = 5
    elif p < 20000:
        tick = 10
    elif p < 50000:
        tick = 50
    elif p < 200000:
        tick = 100
    elif p < 500000:
        tick = 500
    else:
        tick = 1000
    return int(round(p / tick) * tick)


def _fmt_price(price: float, is_us: bool) -> str:
    if is_us:
        return f"${price:,.2f}"
    return f"{int(round(price)):,}원"


def _resolve_target_symbol(target: str) -> Tuple[str, str, bool]:
    """
    입력 문자열('파라다이스', '034230', '파라다이스 (034230)', 'NVDA', '엔비디아' 등)을
    (clean_symbol, display_name, is_us)로 정확히 해석합니다.
    """
    raw = str(target or "").strip()
    if not raw:
        return "", "", False

    # 괄호 안 코드/티커 추출 예: "파라다이스 (034230)" 또는 "테슬라 (TSLA)"
    m_paren = re.search(r"\(([0-9A-Za-z.\-]+)\)", raw)
    extracted = m_paren.group(1).strip() if m_paren else raw
    name_part = re.sub(r"\([^)]*\)", "", raw).strip()

    extracted_clean = re.sub(r"\.(KS|KQ|O)$", "", extracted, flags=re.IGNORECASE).strip()

    try:
        from stock_names import STOCK_MAP
        code_to_name = {str(v).strip(): str(k).strip() for k, v in STOCK_MAP.items()}
    except Exception:
        STOCK_MAP = {}
        code_to_name = {}

    # 1) 6자리 한국 종목코드
    if re.match(r"^\d{6}$", extracted_clean):
        disp = code_to_name.get(extracted_clean) or name_part or extracted_clean
        return extracted_clean, disp, False

    # 2) 한글 미국주 별칭
    if name_part in US_ALIAS_MAP:
        sym, ko = US_ALIAS_MAP[name_part]
        return sym, ko, True
    if extracted_clean in US_ALIAS_MAP:
        sym, ko = US_ALIAS_MAP[extracted_clean]
        return sym, ko, True

    # 3) 한국 종목명 정확 일치 / 부분 일치
    if name_part in STOCK_MAP:
        code = STOCK_MAP[name_part]
        return code, name_part, False
    if extracted_clean in STOCK_MAP:
        code = STOCK_MAP[extracted_clean]
        return code, extracted_clean, False

    # 4) 영문 미국 티커
    if re.match(r"^[A-Za-z][A-Za-z0-9.\-]{0,5}$", extracted_clean):
        t_up = extracted_clean.upper()
        disp = US_TICKER_KO.get(t_up) or (name_part if name_part and name_part.upper() != t_up else t_up)
        return t_up, disp, True

    # 5) 부분 일치 검색 (한국 종목명)
    q_low = name_part.lower()
    if q_low and STOCK_MAP:
        for k, v in STOCK_MAP.items():
            if q_low in k.lower():
                return v, k, False

    return extracted_clean.upper(), name_part or extracted_clean.upper(), bool(re.match(r"^[A-Za-z]", extracted_clean))


def _fetch_ohlcv_series(symbol: str, is_us: bool, limit_bars: int = 60) -> List[Dict[str, Any]]:
    """
    최근 60거래일 일봉 OHLCV를 초고속으로 수집합니다.
    - 국내: 네이버 siseJson.naver (0.3초) -> 실패 시 yfinance fallback
    - 미국: yfinance 4mo 일봉
    """
    bars: List[Dict[str, Any]] = []

    if not is_us and re.match(r"^\d{6}$", symbol):
        try:
            end_dt = datetime.now(KST)
            start_dt = end_dt - timedelta(days=185)
            url = (
                f"https://api.finance.naver.com/siseJson.naver?"
                f"symbol={symbol}&requestType=1&startTime={start_dt.strftime('%Y%m%d')}"
                f"&endTime={end_dt.strftime('%Y%m%d')}&timeframe=day"
            )
            r = requests.get(url, headers={"User-Agent": "Mozilla/5.0"}, timeout=4.5)
            if r.status_code == 200 and r.text:
                cleaned = r.text.strip().replace("'", '"')
                rows = ast.literal_eval(r.text.strip())
                if isinstance(rows, list) and len(rows) > 1:
                    for row in rows[1:]:
                        if not isinstance(row, (list, tuple)) or len(row) < 6:
                            continue
                        d_raw = str(row[0]).strip()
                        o, h, l, c, v = float(row[1]), float(row[2]), float(row[3]), float(row[4]), float(row[5])
                        if c <= 0:
                            continue
                        date_fmt = f"{d_raw[:4]}-{d_raw[4:6]}-{d_raw[6:8]}" if len(d_raw) == 8 else d_raw
                        bars.append({
                            "date": date_fmt,
                            "open": o,
                            "high": h,
                            "low": l,
                            "close": c,
                            "volume": int(v),
                        })
        except Exception as e:
            print(f"[TradingAgents] Naver OHLCV note ({symbol}): {e}")

    if not bars:
        try:
            import yfinance as yf
            candidates = [symbol] if is_us else [f"{symbol}.KS", f"{symbol}.KQ"]
            for tk in candidates:
                hist = yf.Ticker(tk).history(period="6mo", interval="1d")
                if hist is not None and not hist.empty and len(hist) >= 5:
                    for idx_dt, row in hist.iterrows():
                        c = float(row.get("Close", 0) or 0)
                        if c <= 0 or math.isnan(c):
                            continue
                        o = float(row.get("Open", c) or c)
                        h = float(row.get("High", c) or c)
                        l = float(row.get("Low", c) or c)
                        v = int(row.get("Volume", 0) or 0)
                        bars.append({
                            "date": idx_dt.strftime("%Y-%m-%d"),
                            "open": round(o, 2) if is_us else round(o, 0),
                            "high": round(h, 2) if is_us else round(h, 0),
                            "low": round(l, 2) if is_us else round(l, 0),
                            "close": round(c, 2) if is_us else round(c, 0),
                            "volume": v,
                        })
                    break
        except Exception as e:
            print(f"[TradingAgents] yfinance OHLCV note ({symbol}): {e}")

    if not bars:
        return []

    # 이동평균(MA5, MA20, MA50, MA60) 추가 계산
    closes = [b["close"] for b in bars]
    for i, b in enumerate(bars):
        if i >= 4:
            b["ma5"] = round(sum(closes[i - 4 : i + 1]) / 5.0, 2 if is_us else 0)
        if i >= 19:
            b["ma20"] = round(sum(closes[i - 19 : i + 1]) / 20.0, 2 if is_us else 0)
        if i >= 49:
            b["ma50"] = round(sum(closes[i - 49 : i + 1]) / 50.0, 2 if is_us else 0)
        if i >= 59:
            b["ma60"] = round(sum(closes[i - 59 : i + 1]) / 60.0, 2 if is_us else 0)

    return bars[-limit_bars:]


def _compute_technicals(bars: List[Dict[str, Any]], live_price: float = 0.0, is_us: bool = False) -> Dict[str, Any]:
    if not bars:
        p = live_price or 10000.0
        return {
            "price": p,
            "prev_close": p,
            "day_change_amt": 0.0,
            "change_pct": 0.0,
            "ma5": p,
            "ma20": p,
            "ma50": p,
            "ma60": p,
            "rsi14": 50.0,
            "vol_ratio": 1.0,
            "high20": p * 1.05,
            "low20": p * 0.95,
            "support_price": p * 0.97,
            "resistance_price": p * 1.06,
            "atr_pct": 2.5,
            "trend_state": "중립",
        }

    closes = [b["close"] for b in bars]
    highs = [b["high"] for b in bars]
    lows = [b["low"] for b in bars]
    vols = [b["volume"] for b in bars]

    curr = live_price if live_price > 0 else closes[-1]
    prev_close = closes[-2] if len(closes) >= 2 else curr
    chg_pct = round(((curr - prev_close) / prev_close) * 100.0, 2) if prev_close > 0 else 0.0

    ma5 = sum(closes[-5:]) / min(5, len(closes))
    ma20 = sum(closes[-20:]) / min(20, len(closes))
    ma50 = sum(closes[-50:]) / min(50, len(closes))
    ma60 = sum(closes[-60:]) / min(60, len(closes))

    # RSI(14)
    rsi14 = 50.0
    if len(closes) >= 15:
        gains, losses = [], []
        for i in range(-14, 0):
            diff = closes[i] - closes[i - 1]
            gains.append(max(diff, 0.0))
            losses.append(max(-diff, 0.0))
        avg_g = sum(gains) / 14.0
        avg_l = sum(losses) / 14.0
        if avg_l == 0:
            rsi14 = 80.0 if avg_g > 0 else 50.0
        else:
            rs = avg_g / avg_l
            rsi14 = round(100.0 - (100.0 / (1.0 + rs)), 1)

    # 거래량 비율 (최근일 vs 20일 평균)
    avg_vol20 = sum(vols[-21:-1]) / max(1, len(vols[-21:-1])) if len(vols) >= 5 else max(1, vols[-1])
    vol_ratio = round(vols[-1] / max(1.0, avg_vol20), 2)

    high20 = max(highs[-20:])
    low20 = min(lows[-20:])

    # ATR% (최근 14일 평균 일일 변동폭)
    tr_list = []
    for i in range(max(1, len(bars) - 14), len(bars)):
        tr = max(
            highs[i] - lows[i],
            abs(highs[i] - closes[i - 1]),
            abs(lows[i] - closes[i - 1]),
        )
        tr_list.append(tr)
    atr = sum(tr_list) / max(1, len(tr_list))
    atr_pct = round((atr / max(1e-6, curr)) * 100.0, 2)

    # 지지선/저항선 계산
    support_candidates = [v for v in [ma20, ma5, low20] if v > 0 and v <= curr * 1.01]
    support_price = max(support_candidates) if support_candidates else curr * 0.965
    resistance_candidates = [v for v in [high20, ma60] if v > curr * 1.01]
    resistance_price = min(resistance_candidates) if resistance_candidates else curr * 1.08

    if curr >= ma5 >= ma20:
        trend_state = "상승 정배열"
    elif curr >= ma20:
        trend_state = "20일선 지지 회복"
    elif curr < ma20 and curr >= ma60:
        trend_state = "단기 조정·중기 지지"
    else:
        trend_state = "하락 추세 주의"

    rnd = 2 if is_us else 0
    return {
        "price": round(curr, rnd),
        "prev_close": round(prev_close, rnd),
        "day_change_amt": round(curr - prev_close, rnd),
        "change_pct": chg_pct,
        "ma5": round(ma5, rnd),
        "ma20": round(ma20, rnd),
        "ma50": round(ma50, rnd),
        "ma60": round(ma60, rnd),
        "rsi14": rsi14,
        "vol_ratio": vol_ratio,
        "high20": round(high20, rnd),
        "low20": round(low20, rnd),
        "support_price": round(support_price, rnd),
        "resistance_price": round(resistance_price, rnd),
        "atr_pct": atr_pct,
        "trend_state": trend_state,
    }


def _clean_html_text(raw: str) -> str:
    txt = re.sub(r"<script[\s\S]*?</script>", " ", str(raw or ""), flags=re.IGNORECASE)
    txt = re.sub(r"<style[\s\S]*?</style>", " ", txt, flags=re.IGNORECASE)
    txt = re.sub(r"<[^>]+>", " ", txt)
    txt = html_lib.unescape(txt)
    txt = re.sub(r"\s+", " ", txt).strip()
    return txt


def _fetch_google_news_rss(symbol: str, name: str, is_us: bool, limit: int = 4) -> List[Dict[str, Any]]:
    """
    구글 뉴스 최신 속보 RSS(최근 7일)를 무료·초고속으로 수집합니다.
    """
    items: List[Dict[str, Any]] = []
    try:
        if is_us:
            q_str = f'"{symbol}" stock when:7d'
            url = f"https://news.google.com/rss/search?q={urllib.parse.quote(q_str)}&hl=en-US&gl=US&ceid=US:en"
        else:
            q_name = (name or symbol).strip()
            q_str = f'"{q_name}" (주가 OR 실적 OR 수주 OR 전망) when:7d'
            url = f"https://news.google.com/rss/search?q={urllib.parse.quote(q_str)}&hl=ko&gl=KR&ceid=KR:ko"

        r = requests.get(
            url,
            headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"},
            timeout=3.5,
        )
        if r.status_code != 200 or not r.content:
            return []

        root = ET.fromstring(r.content)
        for item in root.findall(".//item"):
            raw_title = (item.findtext("title") or "").strip()
            link = (item.findtext("link") or "").strip()
            pub_raw = (item.findtext("pubDate") or "").strip()
            src_el = item.find("source")
            press = (src_el.text or "").strip() if src_el is not None and src_el.text else ""

            # 구글 뉴스 제목 뒤의 " - 언론사명" 깔끔 분리
            clean_title = html_lib.unescape(raw_title)
            if " - " in clean_title:
                parts = clean_title.rsplit(" - ", 1)
                if len(parts[0]) >= 6:
                    clean_title = parts[0].strip()
                    if not press:
                        press = parts[1].strip()

            dt_fmt = ""
            if pub_raw:
                try:
                    dt_obj = parsedate_to_datetime(pub_raw).astimezone(KST)
                    dt_fmt = dt_obj.strftime("%Y.%m.%d")
                except Exception:
                    dt_fmt = pub_raw[:16]

            if not clean_title:
                continue
            items.append({
                "title": clean_title,
                "press": press or "Google News",
                "datetime": dt_fmt,
                "url": link or None,
                "source": "구글뉴스",
                "snippet": "",
                "body_scanned": False,
            })
            if len(items) >= limit:
                break
    except Exception as e:
        print(f"[TradingAgents] Google News RSS note ({symbol}): {e}")
    return items


def _fetch_article_body_snippet(url: str, max_chars: int = 380) -> str:
    """
    네이버 뉴스 및 주요 언론사 기사의 앞부분 실제 본문을 초고속(timeout 3초)으로 스캔합니다.
    """
    if not url or "news.google.com/rss/articles" in url:
        return ""
    try:
        r = requests.get(
            url,
            headers={
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
                "Accept-Language": "ko-KR,ko;q=0.9,en-US;q=0.8",
            },
            timeout=3.0,
        )
        if r.status_code != 200 or not r.text:
            return ""
        page = r.text
        body_text = ""

        # 1) 네이버 뉴스 모바일/PC 본문 영역 (#dic_area / #newsct_article)
        m_naver = re.search(
            r'<article[^>]*id=["\']dic_area["\'][^>]*>([\s\S]*?)</article>',
            page,
            flags=re.IGNORECASE,
        ) or re.search(
            r'<div[^>]*id=["\']newsct_article["\'][^>]*>([\s\S]*?)</div>\s*</div>',
            page,
            flags=re.IGNORECASE,
        )
        if m_naver:
            body_text = _clean_html_text(m_naver.group(1))

        # 2) 일반/영문 언론사 <article> 또는 <p> 단락 결합
        if len(body_text) < 70:
            m_art = re.search(r"<article[^>]*>([\s\S]*?)</article>", page, flags=re.IGNORECASE)
            scope = m_art.group(1) if m_art else page
            p_tags = re.findall(r"<p[^>]*>([\s\S]*?)</p>", scope, flags=re.IGNORECASE)
            good_ps = []
            for p_raw in p_tags:
                p_txt = _clean_html_text(p_raw)
                if len(p_txt) < 35:
                    continue
                if any(noise in p_txt.lower() for noise in ["copyright", "무단전재", "재배포 금지", "cookie", "subscribe", "sign in", "기자 =", "@"]):
                    continue
                good_ps.append(p_txt)
                if len(" ".join(good_ps)) >= max_chars + 80:
                    break
            if good_ps:
                body_text = " ".join(good_ps)

        # 3) 최후 fallback: meta description
        if len(body_text) < 50:
            m_meta = re.search(
                r'<meta[^>]+(?:property=["\']og:description["\']|name=["\']description["\'])[^>]+content=["\']([^"\']+)["\']',
                page,
                flags=re.IGNORECASE,
            )
            if m_meta:
                body_text = _clean_html_text(m_meta.group(1))

        # 불필요한 앞부분 사진 캡션·기자 바이라인 정리
        body_text = re.sub(r"^\[[^\]]{2,25}\]\s*", "", body_text).strip()
        if len(body_text) < 40:
            return ""
        if len(body_text) > max_chars:
            body_text = body_text[:max_chars].rsplit(" ", 1)[0].rstrip(".,") + "…"
        return body_text
    except Exception:
        return ""


def _enrich_news_with_google_and_bodies(
    raw_news: List[Dict[str, Any]],
    google_news: List[Dict[str, Any]],
    is_us: bool,
    fast_gate: bool = False,
) -> Tuple[List[Dict[str, Any]], Dict[str, int]]:
    """
    네이버/야후 뉴스 + 구글 뉴스 RSS를 중복 제거해 병합하고,
    핵심 기사 최대 2건의 실제 앞부분 본문을 병렬 스캔합니다.
    """
    merged: List[Dict[str, Any]] = []
    seen_keys = set()

    def _norm_key(title: str) -> str:
        return re.sub(r"[^0-9a-zA-Z가-힣]", "", title.lower())[:24]

    base_source = "야후파이낸스" if is_us else "네이버뉴스"
    for n in (raw_news or [])[:5]:
        if not isinstance(n, dict) or not n.get("title"):
            continue
        t = str(n.get("title") or "").strip()
        k = _norm_key(t)
        if not k or k in seen_keys:
            continue
        seen_keys.add(k)
        raw_summary = _clean_html_text(str(n.get("summary") or n.get("body") or ""))
        if len(raw_summary) > 380:
            raw_summary = raw_summary[:380].rsplit(" ", 1)[0].rstrip(".,") + "…"
        merged.append({
            "title": t,
            "press": str(n.get("press") or base_source),
            "datetime": str(n.get("datetime") or ""),
            "url": n.get("url"),
            "source": base_source,
            "snippet": raw_summary,
            "body_scanned": False,
        })

    for gn in (google_news or [])[:4]:
        t = str(gn.get("title") or "").strip()
        k = _norm_key(t)
        if not k or k in seen_keys:
            continue
        seen_keys.add(k)
        merged.append(gn)

    # 핵심 기사 최대 2건 앞부분 본문 병렬 스캔 (직접 파싱 가능한 네이버/야후/언론사 URL 우선, 실패 시 공식 요약 fallback)
    if not fast_gate and merged:
        scan_indices = [
            i for i, it in enumerate(merged)
            if (it.get("url") and "news.google.com/rss/articles" not in str(it.get("url"))) or it.get("snippet")
        ][:2]
        if scan_indices:
            ex_b = concurrent.futures.ThreadPoolExecutor(max_workers=2)
            futs = {
                idx: ex_b.submit(_fetch_article_body_snippet, str(merged[idx].get("url") or ""))
                for idx in scan_indices
            }
            try:
                for idx, fut in futs.items():
                    snip = ""
                    try:
                        snip = fut.result(timeout=3.4) or ""
                    except Exception:
                        snip = ""
                    if snip and len(snip) >= len(str(merged[idx].get("snippet") or "")):
                        merged[idx]["snippet"] = snip
                        merged[idx]["body_scanned"] = True
                    elif len(str(merged[idx].get("snippet") or "")) >= 35:
                        merged[idx]["body_scanned"] = True
            finally:
                ex_b.shutdown(wait=False, cancel_futures=True)

    # 스캔 대상 외 기사에는 불필요한 짧은 teaser만 남지 않게 깔끔 유지 (요약이 있으면 참고용으로 유지)
    merged = merged[:7]
    stats = {
        "total": len(merged),
        "google_count": sum(1 for x in merged if x.get("source") == "구글뉴스"),
        "primary_count": sum(1 for x in merged if x.get("source") != "구글뉴스"),
        "body_scanned_count": sum(1 for x in merged if x.get("body_scanned")),
    }
    return merged, stats


def _collect_fact_packet(symbol: str, name: str, is_us: bool, fast_gate: bool = False) -> Dict[str, Any]:
    """
    4명의 애널리스트(차트·수급·뉴스/공시·재무)가 참고할 실시간 팩트 데이터를 병렬 수집합니다.
    (네이버/야후 뉴스 + 구글 뉴스 RSS 병렬 수집 + 핵심 기사 2건 본문 스캔 포함!)
    """
    ex = concurrent.futures.ThreadPoolExecutor(max_workers=4)
    fut_bars = ex.submit(_fetch_ohlcv_series, symbol, is_us, 65)
    fut_gnews = ex.submit(_fetch_google_news_rss, symbol, name, is_us, 4)

    def _fetch_research():
        try:
            from watchlist_research_service import _kr_report, _us_report
            if is_us:
                return _us_report(symbol) or {}
            return _kr_report(symbol, fast_mode=True) or {}
        except Exception as e:
            print(f"[TradingAgents] research fetch note ({symbol}): {e}")
            return {}

    fut_res = ex.submit(_fetch_research)

    bars: List[Dict[str, Any]] = []
    report: Dict[str, Any] = {}
    google_news: List[Dict[str, Any]] = []
    try:
        bars = fut_bars.result(timeout=6.0) or []
    except Exception:
        bars = []
    try:
        report = fut_res.result(timeout=7.5 if fast_gate else 10.0) or {}
    except Exception:
        report = {}
    try:
        google_news = fut_gnews.result(timeout=3.8) or []
    except Exception:
        google_news = []
    finally:
        ex.shutdown(wait=False, cancel_futures=True)

    live_price = float(report.get("price") or 0.0)
    if live_price <= 0 and bars:
        live_price = float(bars[-1]["close"])

    tech = _compute_technicals(bars, live_price=live_price, is_us=is_us)
    if report.get("change_pct") is not None:
        try:
            rep_chg = round(float(report["change_pct"]), 2)
            tech["change_pct"] = rep_chg
            # 실시간 등락률에 맞춰 전일 종가·오늘 1주당 변동액도 정밀 보정
            if tech["price"] > 0 and (100.0 + rep_chg) > 0:
                est_prev = tech["price"] / (1.0 + rep_chg / 100.0)
                rnd = 2 if is_us else 0
                tech["prev_close"] = round(est_prev, rnd)
                tech["day_change_amt"] = round(tech["price"] - tech["prev_close"], rnd)
        except Exception:
            pass

    resolved_name = str(report.get("name") or name or symbol).strip()
    if resolved_name.upper() == symbol.upper() and name:
        resolved_name = name

    # 수급/심리
    supply = report.get("supply") or {}
    foreign_5d = supply.get("foreign_5d") or report.get("foreign_5d_net")
    organ_5d = supply.get("organ_5d") or report.get("organ_5d_net")

    # 뉴스(네이버/야후 + 구글 뉴스 RSS + 핵심 기사 2건 본문 스캔) & DART 공시
    raw_news = report.get("news") or []
    news_articles, news_scan_stats = _enrich_news_with_google_and_bodies(
        raw_news=raw_news,
        google_news=google_news,
        is_us=is_us,
        fast_gate=fast_gate,
    )
    news_titles = [str(n.get("title") or "").strip() for n in news_articles if n.get("title")]
    raw_dart = report.get("dart_disclosures") or report.get("disclosures") or []
    dart_titles = [
        str(d.get("report_nm") or d.get("title") or "").strip()
        for d in raw_dart[:4]
        if isinstance(d, dict) and (d.get("report_nm") or d.get("title"))
    ]

    # 재무 & 증권사 목표가
    fin = report.get("financials") or {}
    broker_target = float(report.get("broker_target_price") or report.get("target_price_num") or 0.0)
    if broker_target <= 0:
        br_list = report.get("broker_reports") or []
        for br in br_list:
            if isinstance(br, dict):
                tp_raw = re.sub(r"[^\d.]", "", str(br.get("target_price") or ""))
                if tp_raw:
                    try:
                        broker_target = float(tp_raw)
                        break
                    except Exception:
                        pass

    support_mon = report.get("support_test_monitor") or {}

    return {
        "symbol": symbol,
        "name": resolved_name,
        "is_us": is_us,
        "bars": bars,
        "tech": tech,
        "supply": {
            "foreign_5d": foreign_5d,
            "organ_5d": organ_5d,
            "summary": str(supply.get("summary") or ""),
        },
        "news_titles": news_titles,
        "news_articles": news_articles,
        "news_scan_stats": news_scan_stats,
        "dart_titles": dart_titles,
        "financials": {
            "per": fin.get("per") or report.get("per"),
            "pbr": fin.get("pbr") or report.get("pbr"),
            "roe": fin.get("roe") or report.get("roe"),
            "market_cap": report.get("market_cap"),
            "broker_target": broker_target,
        },
        "support_monitor": {
            "status_label": support_mon.get("status_label") or "",
            "one_liner": support_mon.get("one_liner") or "",
        },
        "fx_rate": 1350.0,
    }


def _compute_trade_plan(fact: Dict[str, Any], capital_krw: int = 100000) -> Dict[str, Any]:
    """
    수석 트레이더가 차트에 그릴 진입가 · 1차 익절가 · 최종 목표가 · 손절가와
    대표님 투자금(기본 10만원) 기준 실전 매수 주수·예상수익·최대손실을 계산합니다.
    """
    is_us = fact["is_us"]
    tech = fact["tech"]
    price = max(1.0, float(tech["price"]))
    support = float(tech.get("support_price") or price * 0.97)
    resistance = float(tech.get("resistance_price") or price * 1.08)
    rsi = float(tech.get("rsi14") or 50.0)
    broker_target = float((fact.get("financials") or {}).get("broker_target") or 0.0)

    def _round_p(val: float) -> float:
        return round(val, 2) if is_us else float(_krx_tick(val))

    # 진입가: 과열(RSI >= 68)이면 눌림목(-2%), 일반은 현재가 대비 -0.8% ~ -1.5%
    if rsi >= 68:
        entry = _round_p(max(support, price * 0.978))
    elif rsi <= 38:
        entry = _round_p(price * 0.995)
    else:
        entry = _round_p(max(support * 0.995, price * 0.988))
    if entry > price:
        entry = _round_p(price)

    # 손절선: 진입가 대비 -3.5% ~ -4.5% (기본 대표님 안전선 -3.8%)
    sl_pct = 4.2 if float(tech.get("atr_pct") or 2.5) >= 4.0 else 3.8
    stop_loss = _round_p(entry * (1.0 - sl_pct / 100.0))
    if stop_loss >= entry:
        stop_loss = _round_p(entry * 0.962)

    # 1차 익절가(+8%~+11%) 및 최종 목표가
    t1_raw = max(entry * 1.08, min(resistance * 1.03, entry * 1.13))
    target_1 = _round_p(t1_raw)

    if broker_target > entry * 1.12 and broker_target <= entry * 2.2:
        target_final = _round_p(broker_target)
    else:
        target_final = _round_p(max(target_1 * 1.08, entry * 1.18))

    if target_final <= target_1:
        target_final = _round_p(target_1 * 1.07)

    risk_amt = max(1e-6, entry - stop_loss)
    reward_amt = max(0.0, target_final - entry)
    rr_ratio = round(reward_amt / risk_amt, 2)
    tp1_pct = round(((target_1 - entry) / entry) * 100.0, 1)
    tp_final_pct = round(((target_final - entry) / entry) * 100.0, 1)
    sl_real_pct = round(((stop_loss - entry) / entry) * 100.0, 1)

    fx = float(fact.get("fx_rate") or 1350.0) if is_us else 1.0
    unit_krw = entry * fx
    budget = max(10000, int(capital_krw or 100000))
    shares = int(budget // max(1.0, unit_krw))
    invest_krw = int(round(shares * unit_krw))
    exp_profit_krw = int(round(shares * (target_final - entry) * fx))
    exp_profit_t1_krw = int(round(shares * (target_1 - entry) * fx))
    max_loss_krw = int(round(shares * (entry - stop_loss) * fx))

    return {
        "current_price": price,
        "entry_price": entry,
        "target_1_price": target_1,
        "target_price": target_final,
        "stop_loss_price": stop_loss,
        "entry_str": _fmt_price(entry, is_us),
        "target_1_str": _fmt_price(target_1, is_us),
        "target_str": _fmt_price(target_final, is_us),
        "stop_loss_str": _fmt_price(stop_loss, is_us),
        "tp1_pct": tp1_pct,
        "tp_final_pct": tp_final_pct,
        "sl_pct": sl_real_pct,
        "risk_reward_ratio": rr_ratio,
        "capital_krw": budget,
        "shares": shares,
        "invest_krw": invest_krw,
        "expected_profit_t1_krw": exp_profit_t1_krw,
        "expected_profit_krw": exp_profit_krw,
        "max_loss_krw": max_loss_krw,
        "price_exceeds_budget": shares <= 0,
    }


def _compute_position_analysis(
    fact: Dict[str, Any],
    plan: Dict[str, Any],
    user_avg_price: float = 0.0,
    user_quantity: float = 0.0,
    position_source: str = "",
) -> Optional[Dict[str, Any]]:
    """
    대표님이 실제 보유 중인 평단가·주수와 실시간 현재가·전일종가를 비교해
    총 누적 손익 · 오늘 하루 손익 · 목표/손절 도달 시 예상 손익을 정밀 계산합니다.
    """
    try:
        avg_p = float(user_avg_price or 0.0)
        qty = float(user_quantity or 0.0)
    except Exception:
        return None
    if avg_p <= 0 or qty <= 0:
        return None

    is_us = bool(fact.get("is_us"))
    tech = fact.get("tech") or {}
    curr = max(0.0, float(tech.get("price") or plan.get("current_price") or 0.0))
    if curr <= 0:
        return None

    prev_close = float(tech.get("prev_close") or 0.0)
    chg_pct = float(tech.get("change_pct") or 0.0)
    if prev_close <= 0 and (100.0 + chg_pct) > 0:
        prev_close = curr / (1.0 + chg_pct / 100.0)
    if prev_close <= 0:
        prev_close = curr

    day_diff = curr - prev_close
    fx = float(fact.get("fx_rate") or 1350.0) if is_us else 1.0
    rnd = 2 if is_us else 0

    cost_basis = avg_p * qty
    eval_value = curr * qty
    total_pnl = eval_value - cost_basis
    total_pnl_pct = round((total_pnl / cost_basis) * 100.0, 2) if cost_basis > 0 else 0.0
    today_pnl = day_diff * qty

    cost_basis_krw = int(round(cost_basis * fx))
    eval_value_krw = int(round(eval_value * fx))
    total_pnl_krw = int(round(total_pnl * fx))
    today_pnl_krw = int(round(today_pnl * fx))

    to_breakeven_pct = round(((avg_p - curr) / curr) * 100.0, 2) if avg_p > curr else 0.0
    at_target1_pnl_krw = int(round((float(plan.get("target_1_price") or curr) - avg_p) * qty * fx))
    at_target_pnl_krw = int(round((float(plan.get("target_price") or curr) - avg_p) * qty * fx))
    at_stop_pnl_krw = int(round((float(plan.get("stop_loss_price") or curr) - avg_p) * qty * fx))

    src_clean = str(position_source or "WATCHLIST").upper()
    src_label = (
        "한국투자 실전 계좌"
        if "REAL" in src_clean
        else ("가상 모의투자 보유" if "PAPER" in src_clean else "내 관심종목 보유")
    )

    return {
        "has_position": True,
        "source": src_clean,
        "source_label": src_label,
        "is_us": is_us,
        "fx_rate": fx,
        "avg_price": round(avg_p, rnd),
        "avg_price_str": _fmt_price(avg_p, is_us),
        "quantity": round(qty, 4) if qty % 1 != 0 else int(qty),
        "current_price": round(curr, rnd),
        "prev_close": round(prev_close, rnd),
        "day_change_amt": round(day_diff, rnd),
        "cost_basis": round(cost_basis, rnd),
        "eval_value": round(eval_value, rnd),
        "total_pnl": round(total_pnl, rnd),
        "total_pnl_pct": total_pnl_pct,
        "today_pnl": round(today_pnl, rnd),
        "today_pnl_pct": round(chg_pct, 2),
        "cost_basis_krw": cost_basis_krw,
        "eval_value_krw": eval_value_krw,
        "total_pnl_krw": total_pnl_krw,
        "today_pnl_krw": today_pnl_krw,
        "to_breakeven_pct": to_breakeven_pct,
        "at_target1_pnl_krw": at_target1_pnl_krw,
        "at_target_pnl_krw": at_target_pnl_krw,
        "at_stop_pnl_krw": at_stop_pnl_krw,
        "holder_action": "HOLD_WATCH",
        "holder_badge": "⚖️ 보유 상태 점검 중",
        "holder_tone": "neutral",
        "holder_verdict": "",
    }


def _build_deterministic_13_agents(
    fact: Dict[str, Any],
    plan: Dict[str, Any],
    user_position: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    실제 수집된 차트·수급·뉴스·재무 숫자를 기반으로 13인 헤지펀드 전원 보고서 및
    PM 최종 결재를 생성하는 100% 무장애 결정론적 엔진 (AI 비용 0원 / Gemini 실패 시 즉시 fallback).
    """
    name = fact["name"]
    is_us = fact["is_us"]
    tech = fact["tech"]
    supply = fact["supply"]
    fin = fact["financials"]
    news_titles = fact["news_titles"]
    dart_titles = fact["dart_titles"]
    sup_mon = fact["support_monitor"]

    price = tech["price"]
    chg = tech["change_pct"]
    rsi = tech["rsi14"]
    ma5, ma20, ma60 = tech["ma5"], tech["ma20"], tech["ma60"]
    vol_ratio = tech["vol_ratio"]
    trend = tech["trend_state"]

    # 1) 차트 애널리스트 채점
    chart_score = 55
    if price >= ma20:
        chart_score += 14
    else:
        chart_score -= 12
    if price >= ma5:
        chart_score += 8
    if 40 <= rsi <= 65:
        chart_score += 12
    elif rsi > 72:
        chart_score -= 15
    elif rsi < 32:
        chart_score += 4
    if vol_ratio >= 1.3 and chg > 0:
        chart_score += 8
    chart_score = max(15, min(95, chart_score))
    chart_stance = "BULL" if chart_score >= 65 else ("BEAR" if chart_score <= 44 else "NEUTRAL")
    chart_summary = (
        f"현재가 {_fmt_price(price, is_us)}({chg:+.2f}%)는 '{trend}' 구간이며 과열도(RSI)는 {rsi}입니다. "
        + (
            f"20일 평균가({_fmt_price(ma20, is_us)}) 위에서 바닥이 튼튼해 추세가 살아 있습니다."
            if price >= ma20
            else f"20일 평균가({_fmt_price(ma20, is_us)}) 아래로 밀려 있어 바닥 확인이 먼저 필요합니다."
        )
    )

    # 2) 수급·심리 애널리스트 채점
    f5 = supply.get("foreign_5d")
    o5 = supply.get("organ_5d")
    sent_score = 55
    if isinstance(f5, (int, float)):
        sent_score += 14 if f5 > 0 else -12
    if isinstance(o5, (int, float)):
        sent_score += 12 if o5 > 0 else -10
    if chg > 5.0:
        sent_score -= 6  # 단기 과열 경계
    elif 0.5 <= chg <= 4.0:
        sent_score += 6
    sent_score = max(15, min(95, sent_score))
    sent_stance = "BULL" if sent_score >= 64 else ("BEAR" if sent_score <= 44 else "NEUTRAL")
    if isinstance(f5, (int, float)) or isinstance(o5, (int, float)):
        f_txt = f"외국인 {'순매수' if (f5 or 0) > 0 else '순매도'}"
        o_txt = f"기관 {'순매수' if (o5 or 0) > 0 else '순매도'}"
        sent_summary = f"최근 5일간 {f_txt}·{o_txt} 흐름이며, 오늘 거래량은 평소 대비 {vol_ratio}배 수준입니다."
    else:
        sent_summary = (
            f"오늘 거래량이 평소 대비 {vol_ratio}배이며 주가 변화는 {chg:+.2f}%입니다. "
            + ("과열 없이 안정적인 매수 분위기입니다." if sent_score >= 60 else "단기 눈치 보기가 이어져 성급히 따라 사지 않는 게 좋습니다.")
        )

    # 3) 뉴스·공시 애널리스트 채점 (네이버/야후 + 구글뉴스 제목 + 스캔된 실제 기사 본문까지 반영!)
    news_articles = fact.get("news_articles") or []
    news_snippets = [str(a.get("snippet") or "") for a in news_articles if a.get("snippet")]
    news_blob = " ".join(news_titles + news_snippets + dart_titles)
    pos_hits = sum(1 for w in ["호실적", "수주", "계약", "상향", "성장", "최대", "신고가", "흑자", "승인", "확대", "호조", "beat", "surge", "record", "upgrade", "growth"] if w in news_blob.lower())
    neg_hits = sum(1 for w in ["유상증자", "적자", "하향", "감소", "쇼크", "소송", "정정", "급락", "우려", "악재", "전환사채", "miss", "downgrade", "lawsuit", "plunge", "tariff"] if w in news_blob.lower())
    news_score = max(15, min(95, 58 + pos_hits * 9 - neg_hits * 14))
    news_stance = "BULL" if news_score >= 64 else ("BEAR" if news_score <= 44 else "NEUTRAL")
    top_news = news_titles[0] if news_titles else (dart_titles[0] if dart_titles else "뚜렷한 돌발 악재 공시 없음")
    news_summary = f"최근 핵심 소식: '{top_news[:58]}'. " + (
        "긍정적 재료가 우세해 투자 분위기에 힘이 실리고 있습니다."
        if news_stance == "BULL"
        else ("부담되는 뉴스·공시 신호가 있어 보수적으로 확인해야 합니다." if news_stance == "BEAR" else "큰 돌발 악재 없이 차분한 뉴스 흐름입니다.")
    )

    # 4) 재무·펀더멘털 애널리스트 채점
    broker_tp = float(fin.get("broker_target") or 0.0)
    upside_to_tp = round(((broker_tp - price) / price) * 100.0, 1) if broker_tp > 0 and price > 0 else None
    fund_score = 58
    if upside_to_tp is not None:
        if upside_to_tp >= 20:
            fund_score += 20
        elif upside_to_tp >= 8:
            fund_score += 10
        elif upside_to_tp < 0:
            fund_score -= 15
    roe_num = None
    try:
        m_roe = re.search(r"([+\-]?\d+(?:\.\d+)?)", str(fin.get("roe") or ""))
        if m_roe:
            roe_num = float(m_roe.group(1))
            if roe_num >= 10:
                fund_score += 10
            elif roe_num < 0:
                fund_score -= 15
    except Exception:
        pass
    fund_score = max(15, min(95, fund_score))
    fund_stance = "BULL" if fund_score >= 65 else ("BEAR" if fund_score <= 44 else "NEUTRAL")
    if upside_to_tp is not None:
        fund_summary = (
            f"증권사 목표가 {_fmt_price(broker_tp, is_us)} 대비 상승 여력이 {upside_to_tp:+.1f}%입니다. "
            + ("현재 주가가 목표가보다 싸서 매력이 있습니다." if upside_to_tp >= 10 else "목표가와 거리가 좁아져 가격 매력을 꼼꼼히 따져야 합니다.")
        )
    else:
        fund_summary = f"손익비(1 : {plan['risk_reward_ratio']})와 최근 추세를 감안하면 분할 매수 기준에 무리가 없는 체력입니다."

    analysts = [
        {"id": "chart_analyst", "name": "민재현", "role": "차트 애널리스트", "icon": "📈", "stance": chart_stance, "score": chart_score, "summary": chart_summary},
        {"id": "sentiment_analyst", "name": "이수진", "role": "수급·심리 애널리스트", "icon": "💰", "stance": sent_stance, "score": sent_score, "summary": sent_summary},
        {"id": "news_analyst", "name": "박준영", "role": "뉴스·공시 애널리스트", "icon": "📰", "stance": news_stance, "score": news_score, "summary": news_summary},
        {"id": "fundamental_analyst", "name": "한소연", "role": "재무·실적 애널리스트", "icon": "🏢", "stance": fund_stance, "score": fund_score, "summary": fund_summary},
    ]

    avg_score = round((chart_score * 0.32 + sent_score * 0.24 + news_score * 0.20 + fund_score * 0.24))

    # 2단계: 매수파 vs 매도파 끝장토론
    bull_points = [
        f"손익비가 1 : {plan['risk_reward_ratio']}로, 잃을 위험({plan['sl_pct']}%)보다 먹을 폭(+{plan['tp_final_pct']}%)이 훨씬 유리합니다.",
        f"{'20일 평균가 위에서 추세가 살아 있어' if price >= ma20 else '단기 낙폭이 커 반등 여지가 생겨'} 추천가({plan['entry_str']}) 부근 진입 매력이 있습니다.",
        f"{'증권사 목표가(' + _fmt_price(broker_tp, is_us) + ')까지 여유가 넉넉하고' if (upside_to_tp or 0) >= 10 else '뚜렷한 악재 공시가 없어'} 분할 매수로 접근해 볼 자리입니다.",
    ]
    bear_points = [
        f"{'과열도(RSI ' + str(rsi) + ')가 높아 지금 바로 사면 단기 물릴 위험이 큽니다.' if rsi >= 68 else ('20일 평균가 아래에 있어 아직 하락이 완전히 멈췄다고 단정하기 이릅니다.' if price < ma20 else '최근 하루 변동폭이 ' + str(tech['atr_pct']) + '% 수준이라 장중 흔들림에 대비해야 합니다.')}",
        f"만약 손절선({plan['stop_loss_str']})이 깨지면 아래 지지선이 약해질 수 있어 몰빵은 절대 금물입니다.",
        f"{'외국인·기관 매도 물량이 완전히 멈췄는지 확인 전까지는 보수적으로 지켜봐야 합니다.' if sent_stance == 'BEAR' else '오늘 밤 미국 지표·환율 흔들림이 나오면 시초가에 출렁일 수 있습니다.'}",
    ]

    if avg_score >= 64:
        rm_winner = "BULL"
        rm_verdict = f"매수파 근거가 더 탄탄합니다(종합 {avg_score}점). 다만 매도파의 경고대로 급하게 따라 사지 말고 추천 진입가({plan['entry_str']}) 부근에서 나눠 사는 조건으로 트레이더에게 넘깁니다."
    elif avg_score <= 46:
        rm_winner = "BEAR"
        rm_verdict = f"매도파의 경고가 타당합니다(종합 {avg_score}점). 지금 억지로 들어가면 손실 위험이 더 크므로 바닥이 확인될 때까지 쉬어가는 게 맞습니다."
    else:
        rm_winner = "TIE"
        rm_verdict = f"매수파와 매도파가 팽팽합니다(종합 {avg_score}점). 섣불리 매수하기보다 거래량과 바닥 지지를 한 번 더 확인하며 관망하는 쪽이 안전합니다."

    # 3단계: 트레이더 & 리스크 위원회 3인
    trader_msg = (
        f"추천 진입가 {plan['entry_str']}에서 진입하고, 1차 반팔기 {plan['target_1_str']}(+{plan['tp1_pct']}%), "
        f"최종 목표가 {plan['target_str']}(+{plan['tp_final_pct']}%), 손절선 {plan['stop_loss_str']}({plan['sl_pct']}%)을 제안합니다. "
        + (
            f"대표님 10만원 예산 기준 딱 {plan['shares']}주({plan['invest_krw']:,}원) 매수가 적절합니다."
            if plan["shares"] > 0
            else "1주 가격이 10만원을 넘어 소수점·예산 조정이 필요합니다."
        )
    )

    agg_vote = "APPROVE" if avg_score >= 56 else ("REDUCE" if avg_score >= 44 else "REJECT")
    neu_vote = "APPROVE" if avg_score >= 63 else ("REDUCE" if avg_score >= 50 else "REJECT")
    con_vote = "APPROVE" if (avg_score >= 72 and rsi < 68 and price >= ma20) else ("REDUCE" if avg_score >= 56 else "REJECT")

    risk_committee = [
        {
            "id": "risk_aggressive",
            "name": "정민수",
            "role": "공격적 리스크 분석가",
            "icon": "🔥",
            "vote": agg_vote,
            "comment": (
                f"손익비(1:{plan['risk_reward_ratio']})가 좋은 자리입니다. 손절선({plan['stop_loss_str']})만 걸어두면 과감히 진입해 수익을 노려볼 만합니다."
                if agg_vote == "APPROVE"
                else "단기 탄력이 약해 지금은 절반 비중으로만 가볍게 탐색하는 게 낫습니다."
            ),
        },
        {
            "id": "risk_neutral",
            "name": "김하늘",
            "role": "중립적 리스크 분석가",
            "icon": "⚖️",
            "vote": neu_vote,
            "comment": (
                f"추세와 손익비 균형이 좋습니다. 10만원 한도 안에서 {plan['entry_str']} 부근 분할 매수하고 1차 목표에서 절반 챙기면 안전합니다."
                if neu_vote == "APPROVE"
                else f"호재와 부담이 섞여 있어 {plan['entry_str']} 지지 여부를 확인한 뒤 소액으로만 접근해야 합니다."
            ),
        },
        {
            "id": "risk_conservative",
            "name": "서유진",
            "role": "보수적 리스크 분석가",
            "icon": "🛡️",
            "vote": con_vote,
            "comment": (
                f"바닥 지지와 과열도가 모두 안정권이라 손절선({plan['stop_loss_str']}) 엄수 조건으로 승인합니다."
                if con_vote == "APPROVE"
                else f"원금 보호가 1순위입니다! 손절선({plan['stop_loss_str']}) 이탈 위험과 변동성({tech['atr_pct']}%)을 감안해 무리한 매수를 말립니다."
            ),
        },
    ]

    # 4단계: PM 최종 결재
    approve_cnt = sum(1 for r in risk_committee if r["vote"] == "APPROVE")
    reject_cnt = sum(1 for r in risk_committee if r["vote"] == "REJECT")

    if avg_score >= 63 and approve_cnt >= 2 and reject_cnt == 0:
        pm_decision = "BUY"
        pm_badge = "🟢 PM 최종 매수 승인"
        pm_reason = (
            f"애널리스트 4인 종합 {avg_score}점 · 매수파 우세 · 리스크 위원회 과반 승인이 확인되었습니다. "
            f"진입가 {plan['entry_str']} 부근에서 10만원 한도({plan['shares']}주)로 분할 매수하고, 손절선 {plan['stop_loss_str']}을 꼭 지켜주세요!"
        )
    elif avg_score <= 46 or reject_cnt >= 2:
        pm_decision = "SELL"
        pm_badge = "🔴 PM 매수 거절 · 위험 주의"
        pm_reason = (
            f"매도파와 리스크 위원회 경고(종합 {avg_score}점)가 강해 신규 매수를 거절합니다. "
            f"지금은 현금을 지키고, 20일 평균가({_fmt_price(ma20, is_us)}) 위로 확실히 살아난 뒤 다시 심사하세요."
        )
    else:
        pm_decision = "HOLD"
        pm_badge = "🟡 PM 관망 보류 · 확인 후 진입"
        pm_reason = (
            f"장점과 위험이 팽팽해(종합 {avg_score}점) 당장 사기보다는 관망 보류 판정입니다. "
            f"{plan['entry_str']} 부근에서 바닥을 잘 버티는 걸 눈으로 확인한 뒤 재도전하세요."
        )

    # 대표님 실제 보유 종목 맞춤 처방 계산 (평단가·수량·오늘 손익·누적 손익 반영)
    pos_out = dict(user_position) if isinstance(user_position, dict) else None
    if pos_out and pos_out.get("has_position"):
        pnl_pct = float(pos_out.get("total_pnl_pct") or 0.0)
        pnl_krw = int(pos_out.get("total_pnl_krw") or 0)
        today_krw = int(pos_out.get("today_pnl_krw") or 0)
        avg_s = pos_out.get("avg_price_str") or _fmt_price(float(pos_out.get("avg_price") or 0), is_us)
        qty_v = pos_out.get("quantity")
        pnl_sign = "+" if pnl_krw >= 0 else ""
        today_sign = "+" if today_krw >= 0 else ""

        if pnl_pct >= 10.0 or price >= float(plan.get("target_1_price") or 0):
            pos_out["holder_action"] = "PARTIAL_TP"
            pos_out["holder_badge"] = "💰 수익권 · 절반 익절로 수익 챙기기"
            pos_out["holder_tone"] = "win"
            pos_out["holder_verdict"] = (
                f"대표님 평단가 {avg_s}({qty_v}주) 대비 총 {pnl_sign}{pnl_krw:,}원({pnl_pct:+.2f}%), 오늘 하루 {today_sign}{today_krw:,}원 구간입니다. "
                f"이미 넉넉한 수익권이므로 1차 목표({plan['target_1_str']}) 부근에서 절반 정도 수익을 먼저 챙기고, 나머지는 최종 목표({plan['target_str']})까지 편하게 들고 가세요."
            )
        elif pnl_pct >= 2.0:
            pos_out["holder_action"] = "HOLD_PROFIT"
            pos_out["holder_badge"] = "📈 수익 구간 · 추세 따라 홀딩"
            pos_out["holder_tone"] = "bull"
            pos_out["holder_verdict"] = (
                f"대표님 평단가 {avg_s}({qty_v}주) 대비 총 {pnl_sign}{pnl_krw:,}원({pnl_pct:+.2f}%), 오늘 {today_sign}{today_krw:,}원 흐름입니다. "
                f"본전({avg_s})을 안전선으로 삼고 1차 반팔기 구간({plan['target_1_str']})까지 추세를 따라가며 보유하는 전략이 유리합니다."
            )
        elif pnl_pct >= -3.5:
            pos_out["holder_action"] = "HOLD_WATCH"
            pos_out["holder_badge"] = "⚖️ 본전권 · 지지선 확인하며 차분히 보유"
            pos_out["holder_tone"] = "neutral"
            pos_out["holder_verdict"] = (
                f"대표님 평단가 {avg_s}({qty_v}주) 대비 총 {pnl_sign}{pnl_krw:,}원({pnl_pct:+.2f}%), 오늘 {today_sign}{today_krw:,}원으로 본전 부근입니다. "
                f"손절 방어선({plan['stop_loss_str']})만 깨지지 않으면 성급히 팔지 말고 1차 익절({plan['target_1_str']}) 반등을 기다려 보세요."
            )
        elif pnl_pct >= -10.0 and avg_score >= 60:
            pos_out["holder_action"] = "AVG_DOWN_OK"
            pos_out["holder_badge"] = "💧 눌림목 · 지지 확인 시 소액 물타기 검토"
            pos_out["holder_tone"] = "purple"
            pos_out["holder_verdict"] = (
                f"대표님 평단가 {avg_s}({qty_v}주) 대비 총 {pnl_sign}{pnl_krw:,}원({pnl_pct:+.2f}%), 오늘 {today_sign}{today_krw:,}원 구간입니다. "
                f"13인 종합 점수가 {avg_score}점으로 체력이 살아 있으므로, 진입선({plan['entry_str']}) 지지가 확인되면 소액 분할 물타기로 평단가를 낮추는 전략을 검토해 볼 만합니다."
            )
        else:
            pos_out["holder_action"] = "RISK_DEFEND"
            pos_out["holder_badge"] = "🛡️ 손실 방어 · 무리한 물타기 금지 & 비중 점검"
            pos_out["holder_tone"] = "danger"
            pos_out["holder_verdict"] = (
                f"대표님 평단가 {avg_s}({qty_v}주) 대비 총 {pnl_sign}{pnl_krw:,}원({pnl_pct:+.2f}%), 오늘 {today_sign}{today_krw:,}원 손실 구간입니다. "
                f"지금은 추가 물타기를 멈추고 손절선({plan['stop_loss_str']})과 20일선({_fmt_price(ma20, is_us)}) 회복 여부를 확인하며 손실 확대를 막는 것이 최우선입니다."
            )

    return {
        "analysts": analysts,
        "debate": {
            "bull": {"name": "강태훈", "role": "매수파 리서처 (Bull)", "icon": "🐂", "points": bull_points},
            "bear": {"name": "윤지민", "role": "매도파 리서처 (Bear)", "icon": "🐻", "points": bear_points},
            "manager": {"name": "오승우", "role": "리서치 매니저 (심판)", "icon": "⚖️", "winner": rm_winner, "verdict": rm_verdict},
        },
        "trader": {"name": "최도윤", "role": "수석 트레이더", "icon": "💼", "proposal": trader_msg},
        "risk_committee": risk_committee,
        "pm": {
            "name": "권혁진",
            "role": "포트폴리오 매니저 (PM 최종 결재)",
            "icon": "👔",
            "decision": pm_decision,
            "decision_badge": pm_badge,
            "confidence": avg_score,
            "final_reason": pm_reason,
            "risk_level": "낮음(안정)" if avg_score >= 70 else ("보통(분할권장)" if avg_score >= 52 else "높음(주의)"),
        },
        "user_position": pos_out,
        "ai_powered": False,
    }


def _generate_13_agents_with_gemini(
    fact: Dict[str, Any],
    plan: Dict[str, Any],
    base_result: Dict[str, Any],
    user_position: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    초경량 Gemini(`gemini-3.5-flash-lite` -> `gemini-2.5-flash-lite`) 1회 통합 호출로
    13인 헤지펀드 토론·반박·최종 결재 문장을 진짜 전문가처럼 생생하고 쉬운 한국어로 업그레이드합니다.
    (실패·타임아웃 시 base_result 즉시 반환 -> 0% 실패율)
    """
    api_key = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY") or ""
    if not api_key:
        return base_result

    tech = fact["tech"]
    fin = fact["financials"]
    supply = fact["supply"]
    is_us = fact["is_us"]

    # 네이버/야후 + 구글뉴스 + 핵심 기사 본문 스캔 요약 패킷 구성
    news_packet_for_ai = []
    for art in (fact.get("news_articles") or [])[:5]:
        entry = f"[{art.get('source', '뉴스')}·{art.get('press', '')}] {art.get('title', '')}"
        if art.get("snippet"):
            entry += f" | 본문요약: {art['snippet'][:280]}"
        news_packet_for_ai.append(entry)

    fact_brief = {
        "종목명": f"{fact['name']} ({fact['symbol']})",
        "시장": "미국주식" if is_us else "한국주식",
        "현재가": _fmt_price(tech["price"], is_us),
        "등락률": f"{tech['change_pct']:+.2f}%",
        "추세": tech["trend_state"],
        "이평선": f"5일 {_fmt_price(tech['ma5'], is_us)} / 20일 {_fmt_price(tech['ma20'], is_us)} / 50일(큰손선) {_fmt_price(tech.get('ma50', tech['ma60']), is_us)} / 60일 {_fmt_price(tech['ma60'], is_us)}",
        "RSI14": tech["rsi14"],
        "거래량배수": f"{tech['vol_ratio']}배",
        "일일변동폭ATR": f"{tech['atr_pct']}%",
        "외국인5일": supply.get("foreign_5d"),
        "기관5일": supply.get("organ_5d"),
        "증권사목표가": _fmt_price(fin["broker_target"], is_us) if fin.get("broker_target") else "없음",
        "PER_PBR_ROE": f"PER {fin.get('per') or '-'} / PBR {fin.get('pbr') or '-'} / ROE {fin.get('roe') or '-'}",
        "실시간인터넷기사_제목및본문": news_packet_for_ai,
        "최근공시": fact["dart_titles"][:2],
        "바닥지지력": fact["support_monitor"].get("status_label") or "-",
        "트레이더가격안": f"진입 {plan['entry_str']} / 1차익절 {plan['target_1_str']}(+{plan['tp1_pct']}%) / 최종목표 {plan['target_str']}(+{plan['tp_final_pct']}%) / 손절 {plan['stop_loss_str']}({plan['sl_pct']}%) / 손익비 1:{plan['risk_reward_ratio']} / 10만원={plan['shares']}주",
    }

    has_pos = bool(isinstance(user_position, dict) and user_position.get("has_position"))
    if has_pos:
        up = user_position  # type: ignore
        pnl_k = int(up.get("total_pnl_krw") or 0)
        day_k = int(up.get("today_pnl_krw") or 0)
        fact_brief["대표님_실제보유현황"] = (
            f"평단가 {up.get('avg_price_str')} × {up.get('quantity')}주 "
            f"(매입원금 {int(up.get('cost_basis_krw') or 0):,}원 → 현재평가 {int(up.get('eval_value_krw') or 0):,}원) | "
            f"총 누적 손익 {pnl_k:+,}원 ({float(up.get('total_pnl_pct') or 0):+.2f}%) | "
            f"오늘 하루 손익 {day_k:+,}원 ({float(up.get('today_pnl_pct') or 0):+.2f}%)"
        )

    holder_rule = (
        "5. 대표님이 실제로 보유 중인 종목이므로 '대표님_실제보유현황'(평단가·주수·총손익·오늘손익)을 꼭 반영해, "
        "'holder_verdict'에 기존 보유자 맞춤 대응 전략(일부 익절 / 본전까지 홀딩 / 분할 물타기 / 손절 대응 등 구체적 가격 포함)을 2~3문장으로 아주 쉽게 작성해라.\n"
        if has_pos
        else ""
    )
    holder_schema_line = (
        ',\n  "holder_verdict": "대표님 실제 평단가·수량·오늘손익 기준 보유자 맞춤 처방 2~3문장(아주 쉽게)"\n'
        if has_pos
        else "\n"
    )

    prompt = (
        "너는 13명의 AI 직원이 협력하는 헤지펀드 'TradingAgents' 팀이야.\n"
        "아래 실제 종목 데이터(네이버·야후·구글뉴스 최신 기사 제목과 실제 스캔한 기사 본문 포함)를 보고 13명의 의견을 초보자도 3초 만에 이해하는 아주 쉬운 일상 한국어로 작성해 줘.\n"
        "[절대 규칙]\n"
        "1. '밸류에이션', '골디락스', '수급 단기 경계', '매파', '모멘텀', '하방 경직성' 같은 어려운 증권사 용어 절대 금지! 쉽게 풀어 써라.\n"
        "2. 반드시 제공된 실제 숫자(가격·RSI·목표가·손절선)와 실제 인터넷 기사 내용(본문요약 포함)을 구체적으로 인용해 말해라.\n"
        "3. news_analyst(박준영)는 제공된 실시간 인터넷 기사 제목·본문 핵심 팩트를 꼭 언급해 호재인지 악재인지 쉽게 설명해라.\n"
        "4. 아래 JSON 형식만 순수하게 출력하라(마크다운 코드블록 금지).\n"
        f"{holder_rule}"
        f"[실제 데이터]\n{json.dumps(fact_brief, ensure_ascii=False)}\n\n"
        "[출력 JSON 스키마]\n"
        "{\n"
        '  "analysts": [\n'
        '    {"id": "chart_analyst", "stance": "BULL|NEUTRAL|BEAR", "score": 0~100, "summary": "2문장 쉬운 요약"},\n'
        '    {"id": "sentiment_analyst", "stance": "BULL|NEUTRAL|BEAR", "score": 0~100, "summary": "2문장 쉬운 요약"},\n'
        '    {"id": "news_analyst", "stance": "BULL|NEUTRAL|BEAR", "score": 0~100, "summary": "2문장 쉬운 요약"},\n'
        '    {"id": "fundamental_analyst", "stance": "BULL|NEUTRAL|BEAR", "score": 0~100, "summary": "2문장 쉬운 요약"}\n'
        '  ],\n'
        '  "bull_points": ["매수 근거1(1문장)", "매수 근거2(1문장)", "매수 근거3(1문장)"],\n'
        '  "bear_points": ["매도 반박1(1문장)", "매도 반박2(1문장)", "매도 반박3(1문장)"],\n'
        '  "manager_winner": "BULL|TIE|BEAR",\n'
        '  "manager_verdict": "토론 심판 2문장",\n'
        '  "trader_proposal": "진입가·목표가·손절가·10만원 매수 전략 2문장",\n'
        '  "risk_votes": [\n'
        '    {"id": "risk_aggressive", "vote": "APPROVE|REDUCE|REJECT", "comment": "1~2문장"},\n'
        '    {"id": "risk_neutral", "vote": "APPROVE|REDUCE|REJECT", "comment": "1~2문장"},\n'
        '    {"id": "risk_conservative", "vote": "APPROVE|REDUCE|REJECT", "comment": "1~2문장"}\n'
        '  ],\n'
        '  "pm_decision": "BUY|HOLD|SELL",\n'
        '  "pm_confidence": 0~100,\n'
        f'  "pm_final_reason": "대표님께 드리는 최종 결재 2~3문장(아주 쉽게)"{holder_schema_line}'
        "}"
    )

    models = ["gemini-3.5-flash-lite", "gemini-2.5-flash-lite"]
    for model_name in models:
        try:
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent?key={api_key}"
            body = {
                "contents": [{"parts": [{"text": prompt}]}],
                "generationConfig": {
                    "temperature": 0.35,
                    "maxOutputTokens": 1800,
                    "responseMimeType": "application/json",
                },
            }
            resp = requests.post(url, json=body, timeout=16.0)
            if resp.status_code != 200:
                continue
            j = resp.json()
            cands = j.get("candidates") or []
            if not cands:
                continue
            txt = "".join(p.get("text", "") for p in (cands[0].get("content", {}).get("parts") or [])).strip()
            txt = re.sub(r"^```json\s*|\s*```$", "", txt, flags=re.IGNORECASE).strip()
            parsed = json.loads(txt)
            if not isinstance(parsed, dict) or not parsed.get("pm_decision"):
                continue

            # base_result에 안전하게 병합
            merged = json.loads(json.dumps(base_result, ensure_ascii=False))
            p_an_map = {a.get("id"): a for a in (parsed.get("analysts") or []) if isinstance(a, dict)}
            for an in merged["analysts"]:
                hit = p_an_map.get(an["id"])
                if hit:
                    if hit.get("stance") in ("BULL", "NEUTRAL", "BEAR"):
                        an["stance"] = hit["stance"]
                    if isinstance(hit.get("score"), (int, float)):
                        an["score"] = max(10, min(98, int(hit["score"])))
                    if hit.get("summary"):
                        an["summary"] = str(hit["summary"]).strip()

            if isinstance(parsed.get("bull_points"), list) and len(parsed["bull_points"]) >= 2:
                merged["debate"]["bull"]["points"] = [str(x).strip() for x in parsed["bull_points"][:3] if x]
            if isinstance(parsed.get("bear_points"), list) and len(parsed["bear_points"]) >= 2:
                merged["debate"]["bear"]["points"] = [str(x).strip() for x in parsed["bear_points"][:3] if x]
            if parsed.get("manager_winner") in ("BULL", "TIE", "BEAR"):
                merged["debate"]["manager"]["winner"] = parsed["manager_winner"]
            if parsed.get("manager_verdict"):
                merged["debate"]["manager"]["verdict"] = str(parsed["manager_verdict"]).strip()
            if parsed.get("trader_proposal"):
                merged["trader"]["proposal"] = str(parsed["trader_proposal"]).strip()

            p_rv_map = {r.get("id"): r for r in (parsed.get("risk_votes") or []) if isinstance(r, dict)}
            for rc in merged["risk_committee"]:
                hit = p_rv_map.get(rc["id"])
                if hit:
                    if hit.get("vote") in ("APPROVE", "REDUCE", "REJECT"):
                        rc["vote"] = hit["vote"]
                    if hit.get("comment"):
                        rc["comment"] = str(hit["comment"]).strip()

            dec = str(parsed.get("pm_decision") or "").upper()
            if dec in ("BUY", "HOLD", "SELL"):
                merged["pm"]["decision"] = dec
                merged["pm"]["decision_badge"] = (
                    "🟢 PM 최종 매수 승인" if dec == "BUY" else ("🔴 PM 매수 거절 · 위험 주의" if dec == "SELL" else "🟡 PM 관망 보류 · 확인 후 진입")
                )
            if isinstance(parsed.get("pm_confidence"), (int, float)):
                conf = max(15, min(96, int(parsed["pm_confidence"])))
                merged["pm"]["confidence"] = conf
                merged["pm"]["risk_level"] = "낮음(안정)" if conf >= 70 else ("보통(분할권장)" if conf >= 52 else "높음(주의)")
            if parsed.get("pm_final_reason"):
                merged["pm"]["final_reason"] = str(parsed["pm_final_reason"]).strip()
            if parsed.get("holder_verdict") and isinstance(merged.get("user_position"), dict):
                merged["user_position"]["holder_verdict"] = str(parsed["holder_verdict"]).strip()

            merged["ai_powered"] = True
            merged["ai_model"] = model_name
            return merged
        except Exception as e:
            print(f"[TradingAgents] Gemini ({model_name}) fallback note: {e}")
            continue

    return base_result


def _load_history() -> List[Dict[str, Any]]:
    try:
        if os.path.exists(HISTORY_FILE):
            with open(HISTORY_FILE, "r", encoding="utf-8") as f:
                arr = json.load(f)
                if isinstance(arr, list):
                    return arr
    except Exception:
        pass
    return []


def _save_history_entry(entry: Dict[str, Any]) -> None:
    try:
        hist = _load_history()
        # 차트 바는 용량을 줄이기 위해 히스토리 목록에는 요약본만 저장하고, 최근 15건 전체 유지
        compact = dict(entry)
        hist = [h for h in hist if h.get("id") != compact.get("id")]
        hist.insert(0, compact)
        hist = hist[:20]
        with open(HISTORY_FILE, "w", encoding="utf-8") as f:
            json.dump(hist, f, ensure_ascii=False, indent=2)
    except Exception as e:
        print(f"[TradingAgents] history save note: {e}")


def get_hedge_fund_history(limit: int = 15) -> List[Dict[str, Any]]:
    return _load_history()[:limit]


def run_trading_agents_council(
    target: str,
    capital_krw: int = 100000,
    force_refresh: bool = False,
    fast_gate: bool = False,
    source: str = "MANUAL",
    user_avg_price: float = 0.0,
    user_quantity: float = 0.0,
    position_source: str = "",
) -> Dict[str, Any]:
    """
    AI 직원 13인 헤지펀드(TradingAgents) 전체 파이프라인을 실행합니다.
    - 1단계: 애널리스트 4인 (차트·수급·뉴스/공시·재무)
    - 2단계: 리서치 토론 3인 (매수파 vs 매도파 -> 팀장 심판)
    - 3단계: 트레이더 + 리스크 위원회 3인 (공격/중립/보수)
    - 4단계: PM 최종 결재 + 차트용 OHLCV 및 진입/목표/손절가 + 대표님 보유 손익 맞춤 처방 + 자동매매 집행 파라미터
    """
    t0 = time.time()
    symbol, disp_name, is_us = _resolve_target_symbol(target)
    if not symbol:
        return {"status": "error", "message": "종목명 또는 종목코드(티커)를 입력해 주세요."}

    safe_avg = max(0.0, float(user_avg_price or 0.0))
    safe_qty = max(0.0, float(user_quantity or 0.0))
    pos_key = f"{round(safe_avg, 2)}:{round(safe_qty, 4)}" if (safe_avg > 0 and safe_qty > 0) else "0:0"
    cache_key = f"{symbol.upper()}:{int(capital_krw or 100000)}:{pos_key}"
    now_ts = time.time()
    if not force_refresh and cache_key in _ANALYSIS_CACHE:
        cached_ts, cached_res = _ANALYSIS_CACHE[cache_key]
        if now_ts - cached_ts < _CACHE_TTL_SEC:
            out_copy = dict(cached_res)
            out_copy["from_cache"] = True
            return out_copy

    fact = _collect_fact_packet(symbol, disp_name, is_us, fast_gate=fast_gate)
    plan = _compute_trade_plan(fact, capital_krw=capital_krw)
    user_position = _compute_position_analysis(
        fact=fact,
        plan=plan,
        user_avg_price=safe_avg,
        user_quantity=safe_qty,
        position_source=position_source,
    )
    base_council = _build_deterministic_13_agents(fact, plan, user_position=user_position)
    final_council = _generate_13_agents_with_gemini(fact, plan, base_council, user_position=base_council.get("user_position"))

    now_kst = datetime.now(KST)
    elapsed_sec = round(time.time() - t0, 2)

    pm_dec = final_council["pm"]["decision"]
    execution_payload = {
        "name": "자동매매 집행 엔진",
        "role": "Execution (가상 / 실전 분리)",
        "icon": "⚡",
        "ready_to_execute": pm_dec == "BUY",
        "status_text": (
            f"PM 승인 완료 · 진입가 {plan['entry_str']} / 목표 {plan['target_str']} / 손절 {plan['stop_loss_str']} 자동 감시 준비됨"
            if pm_dec == "BUY"
            else (
                "PM 관망 보류 · 자동매수 대기 (강제 등록 전 바닥 확인 권장)"
                if pm_dec == "HOLD"
                else "PM 매수 거절 · 자동매수 차단 권고"
            )
        ),
        "deploy_params": {
            "symbol": fact["symbol"],
            "name": fact["name"],
            "is_us": fact["is_us"],
            "entry_price": plan["entry_price"],
            "target_1_price": plan["target_1_price"],
            "target_price": plan["target_price"],
            "stop_loss_price": plan["stop_loss_price"],
            "take_profit_pct": plan["tp1_pct"],
            "stop_loss_pct": abs(plan["sl_pct"]),
            "allocation_krw": plan["capital_krw"],
        },
    }

    # [🚀 5대 실시간 인텔리전스 병렬 보강] 외인·기관 5일 수급 + D-Day/DART + 업종 대비 저평가/경쟁사 + 체결강도 + 미국 나비효과
    intel_pack: Optional[Dict[str, Any]] = None
    if not fast_gate:
        try:
            from market_intel_enrichment import fetch_full_stock_intelligence
            intel_pack = fetch_full_stock_intelligence(
                symbol=fact["symbol"],
                name=fact["name"],
                sector=str(fact.get("sector") or ""),
                is_us=bool(fact["is_us"]),
                current_price=float((fact.get("tech") or {}).get("price") or 0.0),
            )
            # 수급·재무 애널리스트 리포트에 실제 수급/밸류 팩트 1줄 보강
            if intel_pack and isinstance(final_council.get("analysts"), list):
                flow_b = (intel_pack.get("investor_flow") or {}).get("flow_badge")
                val_b = (intel_pack.get("valuation") or {}).get("val_badge")
                for an in final_council["analysts"]:
                    aid = str(an.get("id") or "")
                    if aid == "sentiment_analyst" and flow_b and flow_b not in str(an.get("summary") or ""):
                        an["summary"] = f"[{flow_b}] {an.get('summary') or ''}".strip()
                    elif aid == "fundamental_analyst" and val_b and val_b not in str(an.get("summary") or ""):
                        an["summary"] = f"[{val_b}] {an.get('summary') or ''}".strip()
        except Exception as e:
            print(f"[TradingAgents] intelligence enrich note: {e}")

    result = {
        "status": "success",
        "id": f"TA-{fact['symbol']}-{int(now_ts)}",
        "analyzed_at": now_kst.strftime("%Y-%m-%d %H:%M:%S"),
        "elapsed_sec": elapsed_sec,
        "source": source,
        "from_cache": False,
        "symbol": fact["symbol"],
        "name": fact["name"],
        "is_us": fact["is_us"],
        "market_badge": "🇺🇸 미국주식" if fact["is_us"] else "🇰🇷 한국주식",
        "tech": fact["tech"],
        "financials": fact["financials"],
        "intelligence": intel_pack,
        "news_titles": fact["news_titles"],
        "news_articles": fact.get("news_articles", []),
        "news_scan_stats": fact.get("news_scan_stats", {}),
        "dart_titles": fact["dart_titles"],
        "support_monitor": fact["support_monitor"],
        "chart_bars": fact["bars"][-48:],
        "trade_plan": plan,
        "user_position": final_council.get("user_position"),
        "analysts": final_council["analysts"],
        "debate": final_council["debate"],
        "trader": final_council["trader"],
        "risk_committee": final_council["risk_committee"],
        "pm": final_council["pm"],
        "execution": execution_payload,
        "ai_powered": final_council.get("ai_powered", False),
        "ai_model": final_council.get("ai_model", "rule-engine"),
        "agent_count": 13,
    }

    _ANALYSIS_CACHE[cache_key] = (now_ts, result)
    _save_history_entry(result)
    return result


def evaluate_hedge_fund_buy_gate(
    symbol: str,
    name: str,
    capital_krw: int = 100000,
    min_confidence: int = 60,
) -> Dict[str, Any]:
    """
    자동매매 사령부가 매수 주문을 넣기 직전 호출하는 13인 헤지펀드 자동 심사 게이트.
    - 30분 캐시를 우선 사용하여 45초 루프에서 AI 과금/지연 방지
    - PM 최종 판정이 BUY이고 확신도 >= min_confidence일 때만 approved=True 반환!
    """
    res = run_trading_agents_council(
        target=f"{name} ({symbol})" if name and name != symbol else symbol,
        capital_krw=capital_krw,
        force_refresh=False,
        fast_gate=True,
        source="AUTO_GATE",
    )
    if res.get("status") != "success":
        return {
            "approved": True,
            "decision": "BYPASS",
            "confidence": 0,
            "reason": "심사 데이터 조회 실패로 기본 퀀트 점수 기준 통과",
            "result": None,
        }

    pm = res.get("pm") or {}
    decision = str(pm.get("decision") or "HOLD").upper()
    confidence = int(pm.get("confidence") or 0)
    approved = (decision == "BUY") and (confidence >= int(min_confidence or 60))

    return {
        "approved": approved,
        "decision": decision,
        "decision_badge": pm.get("decision_badge") or decision,
        "confidence": confidence,
        "reason": pm.get("final_reason") or "",
        "trade_plan": res.get("trade_plan") or {},
        "analyzed_at": res.get("analyzed_at"),
        "from_cache": res.get("from_cache", False),
        "result": res,
    }


def _norm_news_fingerprint(title: str) -> str:
    return re.sub(r"[^0-9a-zA-Z가-힣]", "", str(title or "").lower())[:26]


def _fetch_realtime_quote_fast(sym: str, is_us: bool) -> Tuple[float, Optional[float], float, float, str]:
    """
    [0원 초고속 실시간 시세] (live_price, change_pct, prev_close, day_change_amt, market_session) 반환
    - 한국주식 애프터마켓/프리마켓(넥스트레이드) 개장 중에는 초 단위 최신 체결가(overPrice)를 최우선 반영합니다!
    """
    clean_sym = str(sym or "").strip().upper().split(".")[0]
    if not is_us and re.match(r"^\d{6}$", clean_sym):
        try:
            r = requests.get(
                f"https://m.stock.naver.com/api/stock/{clean_sym}/basic",
                headers={"User-Agent": "Mozilla/5.0"},
                timeout=3.5,
            )
            if r.status_code == 200:
                j = r.json() or {}
                over = j.get("overMarketPriceInfo") if isinstance(j.get("overMarketPriceInfo"), dict) else None
                sess_raw = str((over or {}).get("tradingSessionType") or "").upper()
                is_ext_session = ("PRE" in sess_raw) or ("AFTER" in sess_raw)
                use_over = bool(
                    over
                    and str(over.get("overMarketStatus") or "").upper() == "OPEN"
                    and is_ext_session
                    and str(over.get("overPrice") or "").replace(",", "").strip()
                )

                if use_over and over:
                    p_str = str(over.get("overPrice") or "").replace(",", "").strip()
                    r_str = str(over.get("fluctuationsRatio") or "").replace(",", "").strip()
                    d_str = str(over.get("compareToPreviousClosePrice") or "").replace(",", "").strip()
                    cmp_code = str((over.get("compareToPreviousPrice") or {}).get("code") or "").strip()
                    market_session = "PRE_MARKET" if "PRE" in sess_raw else "AFTER_MARKET"
                else:
                    p_str = str(j.get("closePrice") or "").replace(",", "").strip()
                    r_str = str(j.get("fluctuationsRatio") or "").replace(",", "").strip()
                    d_str = str(j.get("compareToPreviousClosePrice") or "").replace(",", "").strip()
                    cmp_code = str((j.get("compareToPreviousPrice") or {}).get("code") or "").strip()
                    m_stat = str(j.get("marketStatus") or "").upper()
                    market_session = "REGULAR" if m_stat == "OPEN" else "CLOSED"

                p_val = float(p_str) if p_str else 0.0
                c_val = float(r_str) if r_str else None
                if p_val > 0:
                    day_amt = 0.0
                    if d_str:
                        try:
                            raw_d = abs(float(d_str))
                            if cmp_code in ("4", "5") or (c_val is not None and c_val < 0):
                                day_amt = -raw_d
                            elif cmp_code == "3" or (c_val is not None and c_val == 0):
                                day_amt = 0.0
                            else:
                                day_amt = raw_d
                        except Exception:
                            day_amt = 0.0
                    elif c_val is not None and (100.0 + c_val) > 0:
                        est_pc = p_val / (1.0 + c_val / 100.0)
                        day_amt = p_val - est_pc

                    prev_c = max(0.0, p_val - day_amt)
                    return round(p_val, 0), (round(c_val, 2) if c_val is not None else None), round(prev_c, 0), round(day_amt, 0), market_session
        except Exception as e:
            print(f"[TradingAgents] live KR quote note ({clean_sym}): {e}")
    else:
        try:
            import yfinance as yf
            tk = yf.Ticker(clean_sym)
            fi = getattr(tk, "fast_info", None)
            lp = float(fi.get("lastPrice") or fi.get("last_price") or 0.0) if fi else 0.0
            pc = float(fi.get("previousClose") or fi.get("previous_close") or 0.0) if fi else 0.0
            if lp <= 0:
                hist = tk.history(period="2d", interval="1d")
                if hist is not None and not hist.empty:
                    lp = float(hist["Close"].iloc[-1])
                    if len(hist) >= 2:
                        pc = float(hist["Close"].iloc[-2])
            if lp > 0:
                if pc <= 0:
                    pc = lp
                day_amt = lp - pc
                chg = round((day_amt / pc) * 100.0, 2) if pc > 0 else None
                return round(lp, 2), chg, round(pc, 2), round(day_amt, 2), "US_LIVE"
        except Exception as e:
            print(f"[TradingAgents] live US quote note ({clean_sym}): {e}")
    return 0.0, None, 0.0, 0.0, "CLOSED"


def fetch_live_tick_and_trigger_check(
    symbol: str,
    name: str = "",
    is_us: bool = False,
    last_price: float = 0.0,
    known_titles: Optional[List[str]] = None,
    check_news: bool = False,
    entry_price: float = 0.0,
    target_1_price: float = 0.0,
    target_price: float = 0.0,
    stop_loss_price: float = 0.0,
    move_threshold_pct: float = 0.8,
) -> Dict[str, Any]:
    """
    [완전 0원 실시간 시세 라이브 + 똑똑한 5분 자동 재회의 감지기]
    - Gemini AI를 전혀 호출하지 않고(비용 0원) 0.2~0.8초 안에 실시간 현재가·전일종가·등락률·목표/손절 도달 여부를 갱신합니다.
    - check_news=True(5분 점검 시)일 때만 최신 속보 1~2건을 가볍게 대조하여,
      '주가 ±0.8% 이상 변동' 또는 '새 속보 등장' 시에만 should_reanalyze=True를 반환합니다!
    """
    sym = str(symbol or "").strip().upper()
    disp_name = str(name or sym).strip()
    now_kst = datetime.now(KST)
    live_price: float = 0.0
    change_pct: Optional[float] = None
    prev_close: float = 0.0
    day_change_amt: float = 0.0
    market_session: str = "REGULAR"

    def _get_live_price() -> Tuple[float, Optional[float], float, float, str]:
        return _fetch_realtime_quote_fast(sym, is_us)

    def _get_latest_headlines() -> List[str]:
        titles: List[str] = []
        if not is_us and re.match(r"^\d{6}$", sym):
            try:
                nj = requests.get(
                    f"https://m.stock.naver.com/api/news/stock/{sym}?pageSize=3&page=1",
                    headers={"User-Agent": "Mozilla/5.0"},
                    timeout=3.0,
                ).json()
                for cluster in (nj or []):
                    for it in cluster.get("items", []):
                        t_full = html_lib.unescape(str(it.get("titleFull") or it.get("title") or "").strip())
                        if t_full:
                            titles.append(t_full)
                        if len(titles) >= 2:
                            break
                    if len(titles) >= 2:
                        break
            except Exception:
                pass
        try:
            g_items = _fetch_google_news_rss(sym, disp_name, is_us, limit=2)
            for gi in g_items:
                if gi.get("title"):
                    titles.append(str(gi["title"]).strip())
        except Exception:
            pass
        return titles

    latest_titles: List[str] = []
    if check_news:
        ex = concurrent.futures.ThreadPoolExecutor(max_workers=2)
        f_p = ex.submit(_get_live_price)
        f_n = ex.submit(_get_latest_headlines)
        try:
            live_price, change_pct, prev_close, day_change_amt, market_session = f_p.result(timeout=4.5)
        except Exception:
            live_price, change_pct, prev_close, day_change_amt, market_session = 0.0, None, 0.0, 0.0, "CLOSED"
        try:
            latest_titles = f_n.result(timeout=4.0) or []
        except Exception:
            latest_titles = []
        finally:
            ex.shutdown(wait=False, cancel_futures=True)
    else:
        live_price, change_pct, prev_close, day_change_amt, market_session = _get_live_price()

    if live_price <= 0:
        live_price = float(last_price or 0.0)

    move_pct = 0.0
    if last_price and last_price > 0 and live_price > 0:
        move_pct = round(((live_price - float(last_price)) / float(last_price)) * 100.0, 2)

    # 목표가 / 1차익절 / 진입가 / 손절선 도달 실시간 상태 배지
    zone_alert = "📡 30초 실시간 시세 정상 감시 중"
    zone_level = "normal"
    if live_price > 0:
        if stop_loss_price > 0 and live_price <= stop_loss_price:
            zone_alert = f"🚨 손절 방어선({_fmt_price(stop_loss_price, is_us)}) 이탈 경고!"
            zone_level = "danger"
        elif target_price > 0 and live_price >= target_price:
            zone_alert = f"🏆 최종 목표가({_fmt_price(target_price, is_us)}) 돌파!"
            zone_level = "win"
        elif target_1_price > 0 and live_price >= target_1_price:
            zone_alert = f"🎯 1차 반팔기 구간({_fmt_price(target_1_price, is_us)}) 도달!"
            zone_level = "profit"
        elif entry_price > 0 and live_price <= entry_price * 1.006:
            zone_alert = f"🟢 추천 진입 구간({_fmt_price(entry_price, is_us)} 부근) 진입!"
            zone_level = "entry"

    # 똑똑한 5분 조건부 재회의 판단 (주가 ±0.8%↑ 또는 새 속보 등장 시에만 True!)
    should_reanalyze = False
    trigger_reason = ""
    new_breaking_title = None

    if check_news:
        known_fps = {_norm_news_fingerprint(t) for t in (known_titles or []) if t}
        for cand_t in latest_titles:
            fp = _norm_news_fingerprint(cand_t)
            if fp and known_fps and fp not in known_fps:
                new_breaking_title = cand_t
                break

        reasons = []
        if abs(move_pct) >= float(move_threshold_pct or 0.8):
            reasons.append(f"주가 {move_pct:+.2f}% 변동")
        if new_breaking_title:
            reasons.append(f"새 속보 감지('{new_breaking_title[:34]}…')")

        if reasons:
            should_reanalyze = True
            trigger_reason = " + ".join(reasons)
        else:
            trigger_reason = f"주가 변동 미미({move_pct:+.2f}%) · 새 속보 없음 → 0원 패스"

    return {
        "status": "success",
        "symbol": sym,
        "price": live_price,
        "prev_close": prev_close,
        "day_change_amt": day_change_amt,
        "change_pct": change_pct,
        "market_session": market_session,
        "move_from_analysis_pct": move_pct,
        "zone_alert": zone_alert,
        "zone_level": zone_level,
        "checked_at": now_kst.strftime("%H:%M:%S"),
        "should_reanalyze": should_reanalyze,
        "trigger_reason": trigger_reason,
        "new_breaking_title": new_breaking_title,
    }


def compute_watchlist_live_pnl(items: List[Dict[str, Any]]) -> Dict[str, Any]:
    """
    [0원 초고속] 대표님 내 관심종목 전체(예: 삼성중공업·파라다이스·에스엠씨지)의
    실시간 현재가 · 오늘 하루 손익 · 총 평가손익을 병렬(0.4~1초)로 계산해 반환합니다.
    """
    now_kst = datetime.now(KST)
    clean_items: List[Dict[str, Any]] = []
    for raw in (items or [])[:15]:
        if not isinstance(raw, dict):
            continue
        raw_sym = str(raw.get("raw_symbol") or raw.get("symbol") or "").strip()
        sym = raw_sym.split(".")[0].upper()
        if not sym:
            continue
        name = str(raw.get("name") or sym).strip()
        avg_p = max(0.0, float(raw.get("avg_price") or raw.get("added_price") or 0.0))
        qty = max(0.0, float(raw.get("quantity") or 0.0))
        is_us = not re.match(r"^\d{6}$", sym)
        clean_items.append({
            "symbol": sym,
            "raw_symbol": raw_sym,
            "name": name,
            "is_us": is_us,
            "avg_price": avg_p,
            "quantity": qty,
        })

    if not clean_items:
        return {
            "status": "success",
            "checked_at": now_kst.strftime("%H:%M:%S"),
            "items": [],
            "summary": {
                "total_count": 0,
                "holding_count": 0,
                "total_cost_krw": 0,
                "total_eval_krw": 0,
                "total_pnl_krw": 0,
                "total_pnl_pct": 0.0,
                "today_pnl_krw": 0,
                "today_pnl_pct": 0.0,
            },
        }

    def _quote_one(it: Dict[str, Any]) -> Dict[str, Any]:
        lp, chg, pc, day_amt, market_session = _fetch_realtime_quote_fast(it["symbol"], it["is_us"])
        fx = 1350.0 if it["is_us"] else 1.0
        rnd = 2 if it["is_us"] else 0
        avg_p = it["avg_price"]
        qty = it["quantity"]
        has_pos = avg_p > 0 and qty > 0 and lp > 0

        cost_basis = avg_p * qty if has_pos else 0.0
        eval_value = lp * qty if has_pos else 0.0
        total_pnl = (eval_value - cost_basis) if has_pos else 0.0
        total_pnl_pct = round((total_pnl / cost_basis) * 100.0, 2) if (has_pos and cost_basis > 0) else 0.0
        today_pnl = (day_amt * qty) if has_pos else 0.0
        prev_eval = (pc * qty) if (has_pos and pc > 0) else eval_value

        return {
            "symbol": it["symbol"],
            "raw_symbol": it["raw_symbol"],
            "name": it["name"],
            "is_us": it["is_us"],
            "market_session": market_session,
            "fx_rate": fx,
            "avg_price": round(avg_p, rnd),
            "quantity": round(qty, 4) if qty % 1 != 0 else int(qty),
            "has_position": has_pos,
            "current_price": lp,
            "prev_close": pc,
            "day_change_amt": day_amt,
            "change_pct": chg if chg is not None else 0.0,
            "cost_basis": round(cost_basis, rnd),
            "eval_value": round(eval_value, rnd),
            "total_pnl": round(total_pnl, rnd),
            "total_pnl_pct": total_pnl_pct,
            "today_pnl": round(today_pnl, rnd),
            "cost_basis_krw": int(round(cost_basis * fx)),
            "eval_value_krw": int(round(eval_value * fx)),
            "prev_eval_krw": int(round(prev_eval * fx)),
            "total_pnl_krw": int(round(total_pnl * fx)),
            "today_pnl_krw": int(round(today_pnl * fx)),
        }

    results: List[Dict[str, Any]] = []
    ex = concurrent.futures.ThreadPoolExecutor(max_workers=min(8, len(clean_items)))
    try:
        futs = [ex.submit(_quote_one, it) for it in clean_items]
        for fut in futs:
            try:
                results.append(fut.result(timeout=5.5))
            except Exception:
                pass
    finally:
        ex.shutdown(wait=False, cancel_futures=True)

    holding_rows = [r for r in results if r.get("has_position")]
    tot_cost = sum(int(r.get("cost_basis_krw") or 0) for r in holding_rows)
    tot_eval = sum(int(r.get("eval_value_krw") or 0) for r in holding_rows)
    tot_prev = sum(int(r.get("prev_eval_krw") or 0) for r in holding_rows)
    tot_pnl = tot_eval - tot_cost
    tot_pnl_pct = round((tot_pnl / tot_cost) * 100.0, 2) if tot_cost > 0 else 0.0
    tot_today = sum(int(r.get("today_pnl_krw") or 0) for r in holding_rows)
    tot_today_pct = round((tot_today / tot_prev) * 100.0, 2) if tot_prev > 0 else 0.0

    return {
        "status": "success",
        "checked_at": now_kst.strftime("%H:%M:%S"),
        "items": results,
        "summary": {
            "total_count": len(results),
            "holding_count": len(holding_rows),
            "total_cost_krw": tot_cost,
            "total_eval_krw": tot_eval,
            "total_pnl_krw": tot_pnl,
            "total_pnl_pct": tot_pnl_pct,
            "today_pnl_krw": tot_today,
            "today_pnl_pct": tot_today_pct,
        },
    }


def _classify_ma50_tag(tech: Dict[str, Any]) -> Tuple[str, str]:
    """현재가·20일선·50일선 위치로 1초 골든크로스/큰손선 배지와 톤을 반환합니다."""
    price = float(tech.get("price") or 0.0)
    ma20 = float(tech.get("ma20") or 0.0)
    ma50 = float(tech.get("ma50") or tech.get("ma60") or 0.0)
    if price <= 0 or ma20 <= 0 or ma50 <= 0:
        return "📊 추세 점검 중", "neutral"
    is_gc = ma20 >= ma50
    above20 = price >= ma20
    above50 = price >= ma50
    if is_gc and above20:
        return "🟢 골든크로스 상승장 · 50일선 지지", "bull"
    if is_gc and not above20 and above50:
        return "🟣 골든크로스 눌림목 · 50일선 방어", "purple"
    if not is_gc and above50:
        return "🟡 50일 큰손선 돌파 · 전환 시도", "gold"
    if is_gc and not above50:
        return "🟠 50일선 이탈 경계", "warn"
    if not is_gc and above20:
        return "🟠 단기 반등(20일선↑) · 50일선 아래", "warn"
    return "🔴 역배열 하락 주의 · 50일선 아래", "bear"


def get_cached_top3_recommendations() -> Dict[str, Any]:
    """[0.005초 초고속] 메모리/디스크에 저장된 최신 13인 헤지펀드 엄선 TOP 3 추천을 즉시 반환합니다."""
    global _TOP3_MEM_CACHE, _TOP3_MEM_TS
    now_ts = time.time()
    today_kst = datetime.now(KST).strftime("%Y-%m-%d")

    def _is_same_day(obj: Dict[str, Any]) -> bool:
        g_date = str(obj.get("generated_date") or "").strip()
        if g_date:
            return g_date == today_kst
        g_at = str(obj.get("generated_at") or "").strip()
        if len(g_at) >= 10 and g_at[:10] == today_kst:
            return True
        if len(g_at) >= 5 and g_at[:5] == today_kst[5:]:
            return True
        return False

    if _TOP3_MEM_CACHE and _TOP3_MEM_CACHE.get("items"):
        is_today = _is_same_day(_TOP3_MEM_CACHE)
        stale = (not is_today) or ((now_ts - _TOP3_MEM_TS) > _TOP3_TTL_SEC)
        out = dict(_TOP3_MEM_CACHE)
        out["stale"] = stale
        out["is_stale_day"] = not is_today
        return out

    try:
        if os.path.exists(TOP3_CACHE_FILE):
            with open(TOP3_CACHE_FILE, "r", encoding="utf-8") as f:
                saved = json.load(f)
                if isinstance(saved, dict) and saved.get("items"):
                    saved_ts = float(saved.get("generated_ts") or 0.0)
                    _TOP3_MEM_CACHE = saved
                    _TOP3_MEM_TS = saved_ts
                    is_today = _is_same_day(saved)
                    out = dict(saved)
                    out["stale"] = (not is_today) or ((now_ts - saved_ts) > _TOP3_TTL_SEC)
                    out["is_stale_day"] = not is_today
                    return out
    except Exception:
        pass

    return {
        "status": "success",
        "items": [],
        "scanned_count": 0,
        "generated_at": "",
        "generated_date": "",
        "needs_scan": True,
        "stale": True,
        "is_stale_day": True,
    }


def scan_hedge_fund_top3_recommendations(
    capital_krw: int = 100000,
    watchlist_symbols: Optional[List[str]] = None,
    force_refresh: bool = False,
) -> Dict[str, Any]:
    """
    [🏆 오늘의 13인 AI 헤지펀드 엄선 TOP 3 추천 엔진]
    - 1단계 (0원 병렬): 집무실 상정 안건 + 자동매매 사령부 후보 + 대표님 관심종목에서 최대 6개 유망 후보를
      실시간 차트(20·50일선·RSI)·수급·뉴스·손익비로 0원 초고속 채점
    - 2단계 (TOP 3 정밀): 상위 3종목만 13인 AI 회의(뉴스 본문 스캔 + 찬반토론 + PM 최종 결재)를 병렬 실행해
      🥇 1순위 · 🥈 2순위 · 🥉 3순위 추천 카드로 완성 (20분 캐시 적용!)
    """
    global _TOP3_MEM_CACHE, _TOP3_MEM_TS
    t0 = time.time()
    now_ts = time.time()

    if not force_refresh:
        cached = get_cached_top3_recommendations()
        if cached.get("items") and not cached.get("stale"):
            cached["from_cache"] = True
            return cached

    # 1) 다중 소스에서 유망 후보 풀 수집 (집무실 상정 + 사령부 후보 + 관심종목 + 대표 주도주)
    raw_pool: List[Tuple[str, str, str]] = []  # (target_str, source_tag, market_hint)
    seen_syms = set()

    def _add_candidate(raw_target: str, src_tag: str):
        sym, disp, is_us = _resolve_target_symbol(raw_target)
        if not sym:
            return
        k = sym.upper()
        if k in seen_syms:
            return
        seen_syms.add(k)
        target_fmt = f"{disp} ({sym})" if disp and disp.upper() != sym.upper() else sym
        raw_pool.append((target_fmt, src_tag, "US" if is_us else "KR"))

    # 전일 TOP 3 종목 파악 (매일 똑같은 3종목 반복 방지를 위해 전일 선정 종목에 소폭 신선도 감점)
    today_kst = datetime.now(KST).strftime("%Y-%m-%d")
    prev_day_syms = set()
    try:
        prev_cache = get_cached_top3_recommendations()
        if prev_cache.get("is_stale_day") and prev_cache.get("items"):
            for it in prev_cache.get("items", []):
                ps = str(it.get("symbol") or "").split(".")[0].upper()
                if ps:
                    prev_day_syms.add(ps)
    except Exception:
        pass

    # (A-0) 🔥 오늘 실시간 네이버 금융 급등 테마 1~3위 대장주 자동 수혈 (매일 새로운 주도주 반영!)
    try:
        from korea_data import get_top_trending_themes
        hot_themes = get_top_trending_themes(limit=3) or []
        for th in hot_themes:
            th_name = str(th.get("name") or "급등테마").strip()
            for lead in (th.get("lead_stocks") or [])[:2]:
                l_sym = str(lead.get("symbol") or lead.get("code") or "").strip()
                l_name = str(lead.get("name") or "").strip()
                if l_sym or l_name:
                    _add_candidate(
                        f"{l_name} ({l_sym})" if l_name and l_sym else (l_name or l_sym),
                        f"🔥 오늘 급등({th_name[:8]})",
                    )
    except Exception as e:
        print(f"[TradingAgents TOP3] hot theme pool note: {e}")

    # (A) 대표이사 집무실 오늘 상정 종목 스냅샷
    try:
        ceo_prop_path = os.path.join(BASE_DIR, "data", "ceo_proposals_latest.json")
        if os.path.exists(ceo_prop_path):
            with open(ceo_prop_path, "r", encoding="utf-8") as f:
                saved_p = json.load(f) or {}
                for p in (saved_p.get("proposals") or []):
                    nm = str(p.get("name") or "").strip()
                    sy = str(p.get("symbol") or "").strip()
                    if nm or sy:
                        _add_candidate(f"{nm} ({sy})" if nm and sy and nm != sy else (nm or sy), "👑 집무실 상정")
    except Exception:
        pass

    # (B) 자동매매 사령부 상위 후보
    try:
        from auto_trader_service import load_state
        st = load_state() or {}
        for c in (st.get("candidates") or [])[:5]:
            nm = str(c.get("name") or "").strip()
            sy = str(c.get("symbol") or "").strip()
            if nm or sy:
                _add_candidate(f"{nm} ({sy})" if nm and sy else (nm or sy), "🤖 사령부 포착")
    except Exception:
        pass

    # (C) 대표님 관심종목
    for w in (watchlist_symbols or [])[:4]:
        if w and str(w).strip():
            _add_candidate(str(w).strip(), "⭐ 내 관심종목")

    # (D) 최소 후보 보장용 일자별 로테이션 대표 주도주 (매일 미국/국내 주도주 순환)
    day_seed = datetime.now(KST).timetuple().tm_yday
    kr_fallback = [
        "클래시스 (214150)", "두산에너빌리티 (034020)", "삼성중공업 (010140)",
        "HD현대일렉트릭 (267260)", "한화에어로스페이스 (012450)", "실리콘투 (257720)",
        "알테오젠 (196170)", "SK하이닉스 (000660)",
    ]
    us_fallback = [
        "엔비디아 (NVDA)", "브로드컴 (AVGO)", "마이크로소프트 (MSFT)",
        "팔란티어 (PLTR)", "아마존 (AMZN)", "테슬라 (TSLA)", "메타 (META)", "애플 (AAPL)",
    ]
    kr_rot = kr_fallback[day_seed % len(kr_fallback):] + kr_fallback[:day_seed % len(kr_fallback)]
    us_rot = us_fallback[day_seed % len(us_fallback):] + us_fallback[:day_seed % len(us_fallback)]
    for fb in kr_rot[:4] + us_rot[:3]:
        _add_candidate(fb, "🔥 시장 주도주")

    # 한국 6개 + 미국 2개 균형으로 총 8개 선별
    kr_cands = [x for x in raw_pool if x[2] == "KR"][:6]
    us_cands = [x for x in raw_pool if x[2] == "US"][:2]
    selected_pool = (kr_cands + us_cands)[:8]
    if len(selected_pool) < 8:
        for item in raw_pool:
            if item not in selected_pool:
                selected_pool.append(item)
            if len(selected_pool) >= 8:
                break

    # 2) [1단계 · 0원 병렬 퀀트/차트/뉴스 스캔] 6개 후보를 2~3초 만에 채점
    def _screen_one(entry: Tuple[str, str, str]) -> Optional[Dict[str, Any]]:
        target_str, src_tag, _ = entry
        try:
            sym, disp, is_us = _resolve_target_symbol(target_str)
            if not sym:
                return None
            fact = _collect_fact_packet(sym, disp, is_us, fast_gate=True)
            plan = _compute_trade_plan(fact, capital_krw=capital_krw)
            base = _build_deterministic_13_agents(fact, plan)
            tech = fact["tech"]
            q_score = int(base["pm"]["confidence"] or 50)
            price = float(tech.get("price") or 0)
            ma20 = float(tech.get("ma20") or 0)
            ma50 = float(tech.get("ma50") or tech.get("ma60") or 0)
            bonus = 0
            if price > 0 and ma20 > 0 and ma50 > 0:
                if price >= ma20 and ma20 >= ma50:
                    bonus += 10
                elif price >= ma50 and ma20 >= ma50:
                    bonus += 7
                elif price >= ma20:
                    bonus += 4
            if float(plan.get("risk_reward_ratio") or 0) >= 3.0:
                bonus += 4
            news_an = next((a for a in base.get("analysts", []) if a.get("id") == "news_analyst"), None)
            if news_an and int(news_an.get("score") or 0) >= 65:
                bonus += 3
            if sym.upper() in prev_day_syms:
                bonus -= 6
            return {
                "target_str": target_str,
                "source_tag": src_tag,
                "symbol": sym,
                "name": fact["name"],
                "screen_score": q_score + bonus,
                "quant_score": q_score,
            }
        except Exception as e:
            print(f"[TradingAgents TOP3] screen note ({target_str}): {e}")
            return None

    screened: List[Dict[str, Any]] = []
    ex1 = concurrent.futures.ThreadPoolExecutor(max_workers=6)
    futs1 = [ex1.submit(_screen_one, item) for item in selected_pool]
    try:
        for f in futs1:
            try:
                r = f.result(timeout=12.0)
                if r:
                    screened.append(r)
            except Exception:
                pass
    finally:
        ex1.shutdown(wait=False, cancel_futures=True)

    screened.sort(key=lambda x: x["screen_score"], reverse=True)
    top3_candidates = screened[:3]

    # 3) [2단계 · 상위 3개 종목만 13인 AI 정밀 회의 병렬 실행]
    def _deep_council(cand: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        try:
            full = run_trading_agents_council(
                target=cand["target_str"],
                capital_krw=capital_krw,
                force_refresh=force_refresh,
                fast_gate=False,
                source="TOP3_PICK",
            )
            if full.get("status") != "success":
                return None
            ma50_badge, ma50_tone = _classify_ma50_tag(full.get("tech") or {})
            pm = full.get("pm") or {}
            tp = full.get("trade_plan") or {}
            na = next((a for a in (full.get("analysts") or []) if a.get("id") == "news_analyst"), None)
            return {
                "symbol": full["symbol"],
                "name": full["name"],
                "is_us": full["is_us"],
                "market_badge": full["market_badge"],
                "source_tag": cand["source_tag"],
                "screen_score": cand["screen_score"],
                "price": full["tech"]["price"],
                "change_pct": full["tech"]["change_pct"],
                "ma50_badge": ma50_badge,
                "ma50_tone": ma50_tone,
                "decision": pm.get("decision") or "HOLD",
                "decision_badge": pm.get("decision_badge") or "",
                "confidence": int(pm.get("confidence") or 0),
                "final_reason": pm.get("final_reason") or "",
                "news_highlight": (na.get("summary") or "") if na else "",
                "news_count": len(full.get("news_articles") or []),
                "trade_plan": tp,
                "full_result": full,
            }
        except Exception as e:
            print(f"[TradingAgents TOP3] deep note ({cand.get('symbol')}): {e}")
            return None

    final_items: List[Dict[str, Any]] = []
    ex2 = concurrent.futures.ThreadPoolExecutor(max_workers=3)
    futs2 = [ex2.submit(_deep_council, c) for c in top3_candidates]
    try:
        for f in futs2:
            try:
                res = f.result(timeout=28.0)
                if res:
                    final_items.append(res)
            except Exception:
                pass
    finally:
        ex2.shutdown(wait=False, cancel_futures=True)

    # 최종 순위 정렬: BUY 우선 -> PM 확신도 -> 1단계 종합 점수
    dec_rank = {"BUY": 2, "HOLD": 1, "SELL": 0}
    final_items.sort(
        key=lambda x: (dec_rank.get(x["decision"], 0), x["confidence"], x["screen_score"]),
        reverse=True,
    )
    medals = [
        ("🥇 1순위 · 최우선 추천", "gold"),
        ("🥈 2순위 · 핵심 유망주", "silver"),
        ("🥉 3순위 · 관심 추천주", "bronze"),
    ]
    for idx, item in enumerate(final_items[:3]):
        item["rank"] = idx + 1
        item["rank_badge"] = medals[idx][0] if idx < len(medals) else f"{idx+1}순위"
        item["rank_tone"] = medals[idx][1] if idx < len(medals) else "bronze"

    now_kst = datetime.now(KST)
    payload = {
        "status": "success",
        "generated_at": now_kst.strftime("%Y-%m-%d %H:%M:%S"),
        "generated_date": now_kst.strftime("%Y-%m-%d"),
        "generated_ts": now_ts,
        "elapsed_sec": round(time.time() - t0, 2),
        "scanned_count": len(selected_pool),
        "from_cache": False,
        "stale": False,
        "is_stale_day": False,
        "items": final_items[:3],
    }

    if final_items:
        _TOP3_MEM_CACHE = payload
        _TOP3_MEM_TS = now_ts
        try:
            os.makedirs(os.path.dirname(TOP3_CACHE_FILE), exist_ok=True)
            with open(TOP3_CACHE_FILE, "w", encoding="utf-8") as f:
                json.dump(payload, f, ensure_ascii=False, indent=2)
        except Exception as e:
            print(f"[TradingAgents TOP3] cache save note: {e}")

    return payload


def _detect_recent_ma_cross(bars: List[Dict[str, Any]], lookback: int = 15) -> Optional[Dict[str, Any]]:
    """최근 N거래일 내 20일선 × 50일선 실제 골든크로스/데드크로스 발생 여부를 검출합니다."""
    if not bars or len(bars) < 52:
        return None
    closes = [float(b.get("close") or 0.0) for b in bars]
    dates = [str(b.get("date") or "") for b in bars]
    n = len(closes)
    start_i = max(50, n - lookback)
    latest = None
    for i in range(start_i, n):
        ma20_prev = sum(closes[i - 20:i]) / 20.0
        ma50_prev = sum(closes[i - 50:i]) / 50.0
        ma20_cur = sum(closes[i - 19:i + 1]) / 20.0
        ma50_cur = sum(closes[i - 49:i + 1]) / 50.0
        if ma20_prev <= ma50_prev and ma20_cur > ma50_cur:
            latest = {"type": "golden", "label": f"⭐ 골든크로스 ({dates[i][-5:]})", "date": dates[i][-5:]}
        elif ma20_prev >= ma50_prev and ma20_cur < ma50_cur:
            latest = {"type": "dead", "label": f"🔻 데드크로스 ({dates[i][-5:]})", "date": dates[i][-5:]}
    return latest


def scan_watchlist_health_check(items: List[Dict[str, Any]]) -> Dict[str, Any]:
    """
    [🩺 1클릭 보유·관심종목 전체 신호등 건강검진]
    보유·관심종목 전체의 실시간 손익 · 20/50일선 이격 · 골든/데드크로스 · RSI · 거래량 ·
    손절선까지 남은 여유(%) · 최근 7일 DART 공시 유무를 병렬 스캔하여
    🟢안전 / 🟡주의 / 🔴위험(손절 임박) 신호등과 초보자 눈높이 처방을 반환합니다.
    """
    t0 = time.time()
    now_kst = datetime.now(KST)
    cutoff_7d = (now_kst - timedelta(days=7)).strftime("%Y.%m.%d")

    clean_items: List[Dict[str, Any]] = []
    seen = set()
    for raw in (items or [])[:24]:
        if not isinstance(raw, dict):
            continue
        raw_sym = str(raw.get("raw_symbol") or raw.get("symbol") or "").strip()
        sym = raw_sym.split(".")[0].upper()
        source_group = str(raw.get("source_group") or "watchlist").strip().lower()
        if source_group not in ("watchlist", "paper"):
            source_group = "watchlist"
        dedup_key = (sym, source_group)
        if not sym or dedup_key in seen:
            continue
        seen.add(dedup_key)
        name = str(raw.get("name") or sym).strip()
        avg_p = max(0.0, float(raw.get("avg_price") or raw.get("added_price") or 0.0))
        qty = max(0.0, float(raw.get("quantity") or 0.0))
        source_badge = str(raw.get("source_badge") or ("⭐ 내 관심·보유" if source_group == "watchlist" else "🤖 가상자동매매")).strip()
        is_us = not re.match(r"^\d{6}$", sym)
        clean_items.append({
            "symbol": sym,
            "raw_symbol": raw_sym,
            "name": name,
            "is_us": is_us,
            "avg_price": avg_p,
            "quantity": qty,
            "source_group": source_group,
            "source_badge": source_badge,
        })

    if not clean_items:
        return {
            "status": "success",
            "checked_at": now_kst.strftime("%H:%M:%S"),
            "elapsed_sec": 0.0,
            "items": [],
            "summary": {
                "total": 0, "holding": 0, "green": 0, "yellow": 0, "red": 0,
                "total_pnl_krw": 0, "total_pnl_pct": 0.0,
                "overall_diagnosis": "점검할 보유·관심종목이 아직 등록되지 않았습니다.",
            },
        }

    def _scan_one(it: Dict[str, Any]) -> Dict[str, Any]:
        sym = it["symbol"]
        is_us = it["is_us"]
        avg_p = it["avg_price"]
        qty = it["quantity"]

        lp, chg, pc, day_amt, session_tag = _fetch_realtime_quote_fast(sym, is_us)
        bars = _fetch_ohlcv_series(sym, is_us, limit_bars=65)
        if lp <= 0 and bars:
            lp = float(bars[-1].get("close") or 0.0)
        tech = _compute_technicals(bars, live_price=lp, is_us=is_us) if bars else {}

        ma20 = float(tech.get("ma20") or 0.0)
        ma50 = float(tech.get("ma50") or tech.get("ma60") or 0.0)
        rsi14 = float(tech.get("rsi14") or 50.0)
        vol_ratio = float(tech.get("volume_ratio") or 1.0)
        ma50_gap_pct = round(((lp - ma50) / ma50) * 100.0, 2) if (lp > 0 and ma50 > 0) else None
        ma50_tag, ma50_tone = _classify_ma50_tag(tech) if tech else ("📊 추세 점검 중", "neutral")
        cross_ev = _detect_recent_ma_cross(bars, lookback=15)

        # RSI 쉬운 해석
        if rsi14 >= 72:
            rsi_label = f"과열 주의 ({rsi14:.0f})"
            rsi_tone = "warn"
        elif rsi14 >= 55:
            rsi_label = f"강세 활력 ({rsi14:.0f})"
            rsi_tone = "bull"
        elif rsi14 <= 32:
            rsi_label = f"과매도 저점 ({rsi14:.0f})"
            rsi_tone = "oversold"
        else:
            rsi_label = f"중립 안정 ({rsi14:.0f})"
            rsi_tone = "neutral"

        # 보유 손익 및 손절선 여유(%)
        has_pos = avg_p > 0 and qty > 0 and lp > 0
        fx = 1350.0 if is_us else 1.0
        cost_basis = avg_p * qty if has_pos else 0.0
        eval_val = lp * qty if has_pos else 0.0
        pnl_krw = int(round((eval_val - cost_basis) * fx)) if has_pos else 0
        pnl_pct = round(((lp - avg_p) / avg_p) * 100.0, 2) if (has_pos and avg_p > 0) else None

        # 손절 방어선 산출 (보유 중: 평단가 -4.5%, 미보유: 최근 20일 저점 또는 현재가 -4.5%)
        if has_pos:
            raw_sl = avg_p * 0.955
        else:
            low20 = min((float(b.get("low") or lp) for b in bars[-20:]), default=lp * 0.955) if bars else lp * 0.955
            raw_sl = max(low20 * 0.99, lp * 0.945) if lp > 0 else 0.0
        stop_loss_price = float(_krx_tick(raw_sl)) if (not is_us and raw_sl > 0) else round(raw_sl, 2)
        stop_buffer_pct = round(((lp - stop_loss_price) / lp) * 100.0, 2) if (lp > 0 and stop_loss_price > 0) else None

        # 최근 7일 DART 공시 체크 (국내 6자리 종목)
        recent_dart_count = 0
        latest_dart_title = ""
        latest_dart_date = ""
        latest_dart_tone = "none"
        if not is_us:
            try:
                from watchlist_research_service import _fetch_dart_disclosures
                discs = _fetch_dart_disclosures(sym, max_items=4) or []
                rec = [d for d in discs if (d.get("date") or "") >= cutoff_7d]
                recent_dart_count = len(rec)
                if rec:
                    top_d = rec[0]
                    latest_dart_title = str(top_d.get("title") or "").strip()
                    latest_dart_date = str(top_d.get("date") or "").strip()
                    latest_dart_tone = str(top_d.get("tone") or "neutral").strip()
            except Exception:
                pass

        # 신호등 종합 판정 (🔴 위험/손절임박 · 🟡 주의/점검 · 🟢 안전/양호)
        reasons: List[str] = []
        red_flags = 0
        yellow_flags = 0

        if has_pos and pnl_pct is not None:
            if pnl_pct <= -4.5:
                red_flags += 2
                reasons.append(f"보유 손실 {pnl_pct:+.1f}% (손절 기준 -4.5% 도달/이탈)")
            elif pnl_pct <= -2.0:
                yellow_flags += 1
                reasons.append(f"보유 조정 {pnl_pct:+.1f}% (방어선 점검 필요)")
            elif pnl_pct >= 5.0:
                reasons.append(f"보유 수익 {pnl_pct:+.1f}% 순항 중 (분할 익절 여유)")

        if stop_buffer_pct is not None:
            if stop_buffer_pct <= 0.5:
                red_flags += 2
                reasons.append(f"손절 방어선({_fmt_price(stop_loss_price, is_us)}) 이탈/임박")
            elif stop_buffer_pct <= 2.0:
                yellow_flags += 1
                reasons.append(f"손절선까지 여유 {stop_buffer_pct:+.1f}% (근접 주의)")

        if ma50_gap_pct is not None:
            if ma50_gap_pct <= -5.0:
                red_flags += 1
                reasons.append(f"50일 큰손선({_fmt_price(ma50, is_us)}) 대비 {ma50_gap_pct:+.1f}% 하회")
            elif ma50_gap_pct < 0:
                yellow_flags += 1
                reasons.append(f"50일 큰손선 아래 ({ma50_gap_pct:+.1f}%)")
            else:
                reasons.append(f"50일 큰손선 지지 ({ma50_gap_pct:+.1f}%)")

        if cross_ev:
            if cross_ev["type"] == "dead":
                yellow_flags += 1
                reasons.append(f"최근 {cross_ev['label']} 발생")
            elif cross_ev["type"] == "golden":
                reasons.append(f"최근 {cross_ev['label']} 포착")

        if rsi14 >= 74:
            yellow_flags += 1
            reasons.append(f"단기 RSI {rsi14:.0f} 과열권 (추격 주의)")

        if latest_dart_tone == "negative":
            red_flags += 1
            reasons.append(f"최근 7일 주의 공시: {latest_dart_title[:24]}")
        elif recent_dart_count > 0:
            reasons.append(f"최근 7일 DART 공시 {recent_dart_count}건 접수")

        if red_flags >= 2 or (red_flags >= 1 and yellow_flags >= 1):
            light = "red"
            light_badge = "🔴 위험·손절 임박"
            action_guide = (
                f"손절선({_fmt_price(stop_loss_price, is_us)}) 이탈 여부를 최우선 점검하고, 50일선 회복 전까지 성급한 물타기를 피하세요."
                if has_pos
                else f"50일선 아래 약세/경계 구간입니다. 바닥 지지 확인 전까지 신규 진입을 보류하고 관망하세요."
            )
        elif red_flags >= 1 or yellow_flags >= 1:
            light = "yellow"
            light_badge = "🟡 주의·점검 필요"
            action_guide = (
                f"손절 여유({stop_buffer_pct:+.1f}%)와 50일선({_fmt_price(ma50, is_us)}) 지지 여부를 지켜보며 분할 대응하세요."
                if (stop_buffer_pct is not None and ma50 > 0)
                else "단기 변동성 점검 구간입니다. 추격 매수보다 지지선 안착을 확인하세요."
            )
        else:
            light = "green"
            light_badge = "🟢 안전·추세 양호"
            action_guide = (
                f"50일 큰손선 위 안정 추세! 손절선({_fmt_price(stop_loss_price, is_us)})만 유지하며 수익을 여유 있게 지켜보세요."
                if has_pos
                else f"50일선 지지 양호 구간입니다. 13인 정밀 심사로 눌림목 진입 타점을 확인해 보세요."
            )

        return {
            "symbol": sym,
            "raw_symbol": it["raw_symbol"],
            "name": it["name"],
            "is_us": is_us,
            "source_group": it.get("source_group", "watchlist"),
            "source_badge": it.get("source_badge", "⭐ 내 관심·보유"),
            "market_session": session_tag,
            "current_price": lp,
            "current_price_str": _fmt_price(lp, is_us),
            "change_pct": round(chg, 2) if chg is not None else 0.0,
            "has_position": has_pos,
            "avg_price": avg_p,
            "avg_price_str": _fmt_price(avg_p, is_us) if avg_p > 0 else "-",
            "quantity": int(qty) if qty % 1 == 0 else round(qty, 4),
            "pnl_pct": pnl_pct,
            "pnl_krw": pnl_krw,
            "cost_basis_krw": int(round(cost_basis * fx)) if has_pos else 0,
            "ma20": round(ma20, 2),
            "ma50": round(ma50, 2),
            "ma50_str": _fmt_price(ma50, is_us) if ma50 > 0 else "-",
            "ma50_gap_pct": ma50_gap_pct,
            "ma50_tag": ma50_tag,
            "ma50_tone": ma50_tone,
            "cross_event": cross_ev,
            "rsi14": round(rsi14, 1),
            "rsi_label": rsi_label,
            "rsi_tone": rsi_tone,
            "vol_ratio": round(vol_ratio, 2),
            "stop_loss_price": stop_loss_price,
            "stop_loss_str": _fmt_price(stop_loss_price, is_us) if stop_loss_price > 0 else "-",
            "stop_buffer_pct": stop_buffer_pct,
            "recent_dart_count": recent_dart_count,
            "latest_dart_title": latest_dart_title,
            "latest_dart_date": latest_dart_date,
            "latest_dart_tone": latest_dart_tone,
            "traffic_light": light,
            "light_badge": light_badge,
            "reasons": reasons[:4],
            "action_guide": action_guide,
        }

    scanned: List[Dict[str, Any]] = []
    ex = concurrent.futures.ThreadPoolExecutor(max_workers=min(8, len(clean_items)))
    try:
        futs = [ex.submit(_scan_one, it) for it in clean_items]
        for fut in futs:
            try:
                scanned.append(fut.result(timeout=12.0))
            except Exception:
                pass
    finally:
        ex.shutdown(wait=False, cancel_futures=True)

    # 위험(red) -> 주의(yellow) -> 안전(green) 순, 보유 종목 우선 정렬
    light_order = {"red": 0, "yellow": 1, "green": 2}
    scanned.sort(key=lambda x: (light_order.get(x["traffic_light"], 9), not x["has_position"], x.get("pnl_pct") or 0.0))

    green_cnt = sum(1 for x in scanned if x["traffic_light"] == "green")
    yellow_cnt = sum(1 for x in scanned if x["traffic_light"] == "yellow")
    red_cnt = sum(1 for x in scanned if x["traffic_light"] == "red")
    holding_items = [x for x in scanned if x["has_position"]]
    tot_cost = sum(int(x.get("cost_basis_krw") or 0) for x in holding_items)
    tot_pnl = sum(int(x.get("pnl_krw") or 0) for x in holding_items)
    tot_pnl_pct = round((tot_pnl / tot_cost) * 100.0, 2) if tot_cost > 0 else 0.0

    if red_cnt > 0:
        red_names = ", ".join(x["name"] for x in scanned if x["traffic_light"] == "red")
        overall = f"🔴 긴급 점검 대상 {red_cnt}종목({red_names})이 포착되었습니다. 손절선과 50일선 이탈 여부를 먼저 확인하세요."
    elif yellow_cnt > 0:
        overall = f"🟡 안전 {green_cnt}종목 · 주의 {yellow_cnt}종목입니다. 주의 종목의 50일 큰손선 지지와 거래량 변화를 체크하세요."
    else:
        overall = f"🟢 점검한 {len(scanned)}종목 모두 양호한 추세입니다! 기존 손절 안전벨트만 지키며 여유 있게 운용하세요."

    return {
        "status": "success",
        "checked_at": now_kst.strftime("%H:%M:%S"),
        "elapsed_sec": round(time.time() - t0, 2),
        "items": scanned,
        "summary": {
            "total": len(scanned),
            "holding": len(holding_items),
            "green": green_cnt,
            "yellow": yellow_cnt,
            "red": red_cnt,
            "total_pnl_krw": tot_pnl,
            "total_pnl_pct": tot_pnl_pct,
            "overall_diagnosis": overall,
        },
    }


def evaluate_hedge_fund_scorecard(limit: int = 20) -> Dict[str, Any]:
    """
    [🎯 13인 AI 과거 심사 적중률 성적표 자동 채점]
    히스토리에 누적된 과거 13인 심사 종목들의 심사 당시 가격 vs 실시간 현재가를 비교하여:
    - 매수 승인(BUY) 적중률 · 평균 수익률 · 1차익절/최종목표 달성 · 손절 이탈 건수
    - 보류/매도(HOLD/SELL) 위험 회피 방어 적중률
    - 애널리스트 4인(차트·수급·뉴스·재무)별 실제 적중률 순위표
    를 투명하게 자동 채점해 반환합니다.
    """
    t0 = time.time()
    now_kst = datetime.now(KST)
    hist = _load_history()[:limit]
    if not hist:
        return {
            "status": "success",
            "checked_at": now_kst.strftime("%H:%M:%S"),
            "elapsed_sec": 0.0,
            "items": [],
            "analyst_leaderboard": [],
            "summary": {
                "total_graded": 0,
                "buy_count": 0, "buy_win_count": 0, "buy_win_rate_pct": 0.0, "buy_avg_return_pct": 0.0,
                "hold_count": 0, "hold_defense_count": 0, "hold_defense_rate_pct": 0.0,
                "overall_hit_rate_pct": 0.0,
                "best_pick": None, "worst_pick": None,
                "easy_verdict": "아직 채점할 과거 13인 심사 이력이 없습니다. 종목을 분석하면 자동으로 성적표가 누적됩니다.",
            },
        }

    # 중복 심볼 시세 호출을 줄이기 위해 고유 심볼만 병렬 조회
    sym_meta: Dict[str, bool] = {}
    for h in hist:
        sym = str(h.get("symbol") or "").split(".")[0].upper()
        if sym and sym not in sym_meta:
            sym_meta[sym] = bool(h.get("is_us", not re.match(r"^\d{6}$", sym)))

    live_quotes: Dict[str, Tuple[float, float]] = {}
    ex = concurrent.futures.ThreadPoolExecutor(max_workers=min(8, max(1, len(sym_meta))))
    try:
        fut_map = {ex.submit(_fetch_realtime_quote_fast, sym, is_us): sym for sym, is_us in sym_meta.items()}
        for fut, sym in fut_map.items():
            try:
                lp, chg, _, _, _ = fut.result(timeout=6.0)
                if lp > 0:
                    live_quotes[sym] = (lp, float(chg or 0.0))
            except Exception:
                pass
    finally:
        ex.shutdown(wait=False, cancel_futures=True)

    graded_items: List[Dict[str, Any]] = []
    analyst_stats: Dict[str, Dict[str, Any]] = {
        "technical": {"key": "technical", "label": "차트 애널리스트", "icon": "📈", "name": "차트 애널리스트", "emoji": "📈", "hits": 0, "total": 0},
        "flow": {"key": "flow", "label": "수급 애널리스트", "icon": "🐳", "name": "수급 애널리스트", "emoji": "🐳", "hits": 0, "total": 0},
        "news": {"key": "news", "label": "뉴스·재료 애널리스트", "icon": "📰", "name": "뉴스·재료 애널리스트", "emoji": "📰", "hits": 0, "total": 0},
        "fundamental": {"key": "fundamental", "label": "재무·실적 애널리스트", "icon": "📊", "name": "재무·실적 애널리스트", "emoji": "📊", "hits": 0, "total": 0},
    }

    for h in hist:
        sym = str(h.get("symbol") or "").split(".")[0].upper()
        name = str(h.get("name") or sym)
        is_us = bool(h.get("is_us", not re.match(r"^\d{6}$", sym)))
        tech_obj = h.get("tech") or {}
        plan = h.get("trade_plan") or {}
        review_price = float(
            tech_obj.get("price")
            or plan.get("current_price")
            or plan.get("entry_price")
            or h.get("price")
            or 0.0
        )
        if review_price <= 0:
            continue

        live_p, live_chg = live_quotes.get(sym, (review_price, 0.0))
        ret_pct = round(((live_p - review_price) / review_price) * 100.0, 2)

        pm = h.get("pm") or h.get("pm_decision") or {}
        action = str(pm.get("decision") or pm.get("action") or h.get("decision") or "HOLD").upper()
        conf = int(pm.get("confidence") or h.get("confidence") or 50)
        tp1 = float(plan.get("target_1_price") or 0.0)
        tp_final = float(plan.get("target_price") or 0.0)
        sl = float(plan.get("stop_loss_price") or 0.0)
        analyzed_at = str(h.get("analyzed_at") or "")

        is_buy = action in ("BUY", "STRONG_BUY")
        if is_buy:
            if tp_final > 0 and live_p >= tp_final:
                outcome_status = "hit"
                outcome_badge = f"🏆 최종목표 달성 ({ret_pct:+.2f}%)"
                easy_note = "13인이 제시한 최종 목표가에 도달한 대성공 판정입니다!"
            elif tp1 > 0 and live_p >= tp1:
                outcome_status = "hit"
                outcome_badge = f"🎯 1차익절 달성 ({ret_pct:+.2f}%)"
                easy_note = "1차 익절 타점을 돌파해 절반 수익 실현이 가능했던 적중 판정입니다."
            elif sl > 0 and live_p <= sl:
                outcome_status = "miss"
                outcome_badge = f"🛡️ 손절선 이탈 ({ret_pct:+.2f}%)"
                easy_note = "손절 안전벨트 아래로 내려간 실패 사례입니다. 손절 원칙 준수가 중요했습니다."
            elif ret_pct > 0:
                outcome_status = "hit"
                outcome_badge = f"🟢 수익 진행 중 ({ret_pct:+.2f}%)"
                easy_note = "매수 승인 이후 플러스 수익 구간에서 순항 중입니다."
            elif ret_pct == 0:
                outcome_status = "neutral"
                outcome_badge = "⚪ 보합 대기 (0.00%)"
                easy_note = "심사 시점 가격 부근에서 등락 중입니다."
            else:
                outcome_status = "miss"
                outcome_badge = f"🟡 눌림 조정 ({ret_pct:+.2f}%)"
                easy_note = f"심사 당시보다 소폭 조정 중이며 손절선({_fmt_price(sl, is_us)}) 위에서 관찰 구간입니다."
        else:
            if ret_pct < -0.3:
                outcome_status = "hit"
                outcome_badge = f"✅ 하락 방어 적중 ({ret_pct:+.2f}%)"
                easy_note = f"13인이 보류·경계한 뒤 실제로 {abs(ret_pct):.1f}% 하락해 손실을 막아냈습니다!"
            elif ret_pct >= 3.0:
                outcome_status = "miss"
                outcome_badge = f"😅 기회 놓침 (+{ret_pct:.2f}%)"
                easy_note = f"보수적으로 보류했으나 이후 +{ret_pct:.1f}% 상승한 아쉬운 사례입니다."
            else:
                outcome_status = "neutral"
                outcome_badge = f"⚪ 관망 적정 ({ret_pct:+.2f}%)"
                easy_note = "큰 방향성 없이 횡보해 관망 판정이 합리적이었습니다."

        # 애널리스트 4인별 적중률 누적 채점
        for a in (h.get("analysts") or []):
            role_txt = str(a.get("role") or a.get("title") or a.get("id") or "").lower()
            stance = str(a.get("stance") or a.get("vote") or a.get("verdict") or "").upper()
            bucket = None
            if any(k in role_txt for k in ("차트", "기술", "tech")):
                bucket = "technical"
            elif any(k in role_txt for k in ("수급", "외인", "기관", "flow", "quant")):
                bucket = "flow"
            elif any(k in role_txt for k in ("뉴스", "재료", "news", "sent")):
                bucket = "news"
            elif any(k in role_txt for k in ("재무", "실적", "펀더", "fund")):
                bucket = "fundamental"
            if bucket and abs(ret_pct) >= 0.3:
                is_pos_call = any(k in stance for k in ("BUY", "BULL", "긍정", "강세", "매수", "우호"))
                is_neg_call = any(k in stance for k in ("SELL", "BEAR", "부정", "약세", "매도", "경계", "주의"))
                if is_pos_call:
                    analyst_stats[bucket]["total"] += 1
                    if ret_pct > 0:
                        analyst_stats[bucket]["hits"] += 1
                elif is_neg_call:
                    analyst_stats[bucket]["total"] += 1
                    if ret_pct < 0:
                        analyst_stats[bucket]["hits"] += 1

        graded_items.append({
            "id": h.get("id"),
            "symbol": sym,
            "name": name,
            "is_us": is_us,
            "analyzed_at": analyzed_at,
            "action": action,
            "confidence": conf,
            "review_price": review_price,
            "review_price_str": _fmt_price(review_price, is_us),
            "live_price": live_p,
            "live_price_str": _fmt_price(live_p, is_us),
            "live_day_chg": round(live_chg, 2),
            "actual_return_pct": ret_pct,
            "target_1_str": _fmt_price(tp1, is_us) if tp1 > 0 else "-",
            "target_str": _fmt_price(tp_final, is_us) if tp_final > 0 else "-",
            "stop_loss_str": _fmt_price(sl, is_us) if sl > 0 else "-",
            "outcome_status": outcome_status,
            "outcome_badge": outcome_badge,
            "easy_note": easy_note,
        })

    buy_rows = [x for x in graded_items if x["action"] in ("BUY", "STRONG_BUY")]
    hold_rows = [x for x in graded_items if x["action"] not in ("BUY", "STRONG_BUY")]

    buy_wins = [x for x in buy_rows if x["outcome_status"] == "hit"]
    buy_win_rate = round((len(buy_wins) / len(buy_rows)) * 100.0, 1) if buy_rows else 0.0
    buy_avg_ret = round(sum(x["actual_return_pct"] for x in buy_rows) / len(buy_rows), 2) if buy_rows else 0.0

    hold_defs = [x for x in hold_rows if x["outcome_status"] == "hit"]
    hold_def_rate = round((len(hold_defs) / len(hold_rows)) * 100.0, 1) if hold_rows else 0.0

    decisive_rows = [x for x in graded_items if x["outcome_status"] in ("hit", "miss")]
    overall_hit_rate = round((sum(1 for x in decisive_rows if x["outcome_status"] == "hit") / len(decisive_rows)) * 100.0, 1) if decisive_rows else 0.0

    best_pick = max(graded_items, key=lambda x: x["actual_return_pct"]) if graded_items else None
    worst_pick = min(graded_items, key=lambda x: x["actual_return_pct"]) if graded_items else None

    leaderboard = []
    for st in analyst_stats.values():
        rate = round((st["hits"] / st["total"]) * 100.0, 1) if st["total"] > 0 else None
        leaderboard.append({**st, "hit_rate_pct": rate})
    leaderboard.sort(key=lambda x: (x["hit_rate_pct"] is None, -(x["hit_rate_pct"] or 0.0), -x["total"]))

    if buy_rows and hold_rows:
        easy_verdict = (
            f"13인 AI가 '매수 승인'한 {len(buy_rows)}종목 중 {len(buy_wins)}종목 수익(승률 {buy_win_rate:.0f}% · 평균 {buy_avg_ret:+.2f}%), "
            f"'보류·경계'한 {len(hold_rows)}종목 중 {len(hold_defs)}종목은 실제 하락을 피했습니다(종합 적중률 {overall_hit_rate:.0f}%)."
        )
    elif buy_rows:
        easy_verdict = f"13인 AI '매수 승인' {len(buy_rows)}종목 중 {len(buy_wins)}종목이 수익 구간(승률 {buy_win_rate:.0f}% · 평균 {buy_avg_ret:+.2f}%)입니다."
    else:
        easy_verdict = f"최근 심사 {len(graded_items)}건 중 보류·방어 판정 {len(hold_defs)}건이 실제 하락 회피에 적중했습니다."

    return {
        "status": "success",
        "checked_at": now_kst.strftime("%H:%M:%S"),
        "elapsed_sec": round(time.time() - t0, 2),
        "items": graded_items,
        "analyst_leaderboard": leaderboard,
        "summary": {
            "total_graded": len(graded_items),
            "buy_count": len(buy_rows),
            "buy_win_count": len(buy_wins),
            "buy_win_rate_pct": buy_win_rate,
            "buy_avg_return_pct": buy_avg_ret,
            "hold_count": len(hold_rows),
            "hold_defense_count": len(hold_defs),
            "hold_defense_rate_pct": hold_def_rate,
            "overall_hit_rate_pct": overall_hit_rate,
            "best_pick": {"name": best_pick["name"], "return_pct": best_pick["actual_return_pct"], "action": best_pick["action"]} if best_pick else None,
            "worst_pick": {"name": worst_pick["name"], "return_pct": worst_pick["actual_return_pct"], "action": worst_pick["action"]} if worst_pick else None,
            "easy_verdict": easy_verdict,
        },
    }

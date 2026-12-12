# -*- coding: utf-8 -*-
"""
블로그 칼럼 실시간 데이터 인텔리전스 집계 모듈
- 실시간 글로벌 핵심 지표 6종 (코스피·코스닥·나스닥·S&P500·원/달러 환율·WTI 유가 + 미 10년물 국채)
- 칼럼 주제별 핵심 연관 종목 실시간 현재가·등락률 병렬 집계 (국내 네이버 모바일 API + 미국 Yahoo Finance)
- 네이버 금융 실시간 급등 테마 TOP 5
- 칼럼별 3초 핵심 요약 · 초보자 용어풀이 · 실전 체크리스트 자동 제공
- 5분 메모리 캐시로 초고속 응답 및 외부 API 부하 방지
"""

import re
import json
import time
import urllib.request
from datetime import datetime
from concurrent.futures import ThreadPoolExecutor
import pytz

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    "Referer": "https://finance.naver.com/",
}

CACHE_TTL_SEC = 300  # 5분 캐시
_MACRO_CACHE = {"ts": 0.0, "data": None}
_THEMES_CACHE = {"ts": 0.0, "data": None}
_QUOTE_CACHE: dict = {}


def _fetch_yahoo_quote(symbol: str):
    """Yahoo Finance v8 차트 API로 실시간 가격 및 등락률 조회"""
    now = time.time()
    cached = _QUOTE_CACHE.get(symbol)
    if cached and (now - cached["ts"] < CACHE_TTL_SEC):
        return cached["data"]

    try:
        encoded = urllib.request.quote(symbol, safe="")
        url = f"https://query1.finance.yahoo.com/v8/finance/chart/{encoded}?interval=1d&range=5d"
        req = urllib.request.Request(url, headers={"User-Agent": HEADERS["User-Agent"]})
        with urllib.request.urlopen(req, timeout=4) as res:
            raw = json.loads(res.read().decode("utf-8"))
        result = (raw.get("chart", {}).get("result") or [None])[0]
        if not result:
            return None
        meta = result.get("meta", {})
        closes = [
            c for c in (result.get("indicators", {}).get("quote", [{}])[0].get("close") or [])
            if c is not None
        ]
        price = meta.get("regularMarketPrice")
        if price is None and closes:
            price = closes[-1]
        prev = meta.get("chartPreviousClose") or meta.get("previousClose")
        if len(closes) >= 2:
            prev = closes[-2]
        if price is None:
            return None
        price = float(price)
        change_pct = round(((price - float(prev)) / float(prev)) * 100, 2) if prev and float(prev) > 0 else 0.0
        out = {"price": price, "change_pct": change_pct}
        _QUOTE_CACHE[symbol] = {"ts": now, "data": out}
        return out
    except Exception:
        return None


def _fetch_naver_kr_quote(code: str):
    """네이버 모바일 API로 국내 종목 실시간 현재가·등락률 조회"""
    cache_key = f"KR:{code}"
    now = time.time()
    cached = _QUOTE_CACHE.get(cache_key)
    if cached and (now - cached["ts"] < CACHE_TTL_SEC):
        return cached["data"]

    try:
        url = f"https://m.stock.naver.com/api/stock/{code}/basic"
        req = urllib.request.Request(url, headers=HEADERS)
        with urllib.request.urlopen(req, timeout=3.5) as res:
            data = json.loads(res.read().decode("utf-8"))
        price_str = str(data.get("closePrice", "0")).replace(",", "")
        fluc_str = str(data.get("fluctuationsRatio", "0")).replace(",", "")
        price = float(price_str)
        change_pct = round(float(fluc_str), 2)
        if price <= 0:
            return None
        out = {"price": price, "change_pct": change_pct}
        _QUOTE_CACHE[cache_key] = {"ts": now, "data": out}
        return out
    except Exception:
        # 폴백: Yahoo Finance .KS / .KQ
        for suffix in (".KS", ".KQ"):
            q = _fetch_yahoo_quote(f"{code}{suffix}")
            if q:
                _QUOTE_CACHE[cache_key] = {"ts": now, "data": q}
                return q
        return None


def fetch_live_macro_indices():
    """글로벌 핵심 지표 6종 + 미 10년물 국채 실시간 병렬 집계"""
    now = time.time()
    if _MACRO_CACHE["data"] and (now - _MACRO_CACHE["ts"] < CACHE_TTL_SEC):
        return _MACRO_CACHE["data"]

    targets = [
        {"key": "kospi", "symbol": "^KS11", "label": "코스피", "unit": "pt", "decimals": 2},
        {"key": "kosdaq", "symbol": "^KQ11", "label": "코스닥", "unit": "pt", "decimals": 2},
        {"key": "nasdaq", "symbol": "^IXIC", "label": "나스닥", "unit": "pt", "decimals": 2},
        {"key": "sp500", "symbol": "^GSPC", "label": "S&P 500", "unit": "pt", "decimals": 2},
        {"key": "usdkrw", "symbol": "KRW=X", "label": "원/달러 환율", "unit": "원", "decimals": 1},
        {"key": "us10y", "symbol": "^TNX", "label": "미 10년물 국채", "unit": "%", "decimals": 2},
    ]

    with ThreadPoolExecutor(max_workers=6) as ex:
        results = list(ex.map(lambda t: _fetch_yahoo_quote(t["symbol"]), targets))

    items = []
    by_key = {}
    for t, r in zip(targets, results):
        if r:
            p = r["price"]
            chg = r["change_pct"]
            if t["unit"] == "원":
                val_str = f"{p:,.1f}원"
            elif t["unit"] == "%":
                val_str = f"{p:.2f}%"
            else:
                val_str = f"{p:,.2f}"
            entry = {
                "key": t["key"],
                "label": t["label"],
                "value": round(p, t["decimals"]),
                "value_str": val_str,
                "change_pct": chg,
            }
            items.append(entry)
            by_key[t["key"]] = entry

    # 오늘의 시장 온도 1줄 진단
    eq_changes = [by_key[k]["change_pct"] for k in ("kospi", "kosdaq", "nasdaq", "sp500") if k in by_key]
    avg_eq = round(sum(eq_changes) / len(eq_changes), 2) if eq_changes else 0.0
    fx_val = by_key.get("usdkrw", {}).get("value", 0)
    fx_chg = by_key.get("usdkrw", {}).get("change_pct", 0)

    if avg_eq >= 0.7:
        mood_badge = "🟢 위험자산 선호 · 강세장"
        mood_tone = "bull"
        mood_summary = f"글로벌·국내 주요 지수가 평균 {avg_eq:+.2f}% 상승하며 매수 심리가 우세한 흐름입니다."
    elif avg_eq <= -0.7:
        mood_badge = "🔴 변동성 경계 · 조정 국면"
        mood_tone = "bear"
        mood_summary = f"주요 증시가 평균 {avg_eq:+.2f}% 하락하며 단기 경계감이 높아진 구간입니다."
    else:
        mood_badge = "🟡 혼조 · 종목별 순환매 장세"
        mood_tone = "neutral"
        mood_summary = f"주요 지수가 평균 {avg_eq:+.2f}%로 보합권에서 업종별 차별화 흐름을 보이고 있습니다."

    if fx_val > 0:
        if fx_val >= 1400:
            mood_summary += f" (원/달러 환율 {fx_val:,.1f}원 고환율 구간 주의)"
        elif fx_chg <= -0.4:
            mood_summary += f" (원/달러 환율 {fx_val:,.1f}원 안정세)"

    payload = {
        "indices": items,
        "mood": {
            "badge": mood_badge,
            "tone": mood_tone,
            "summary": mood_summary,
            "avg_change_pct": avg_eq,
        },
    }
    _MACRO_CACHE["ts"] = now
    _MACRO_CACHE["data"] = payload
    return payload


def fetch_live_hot_themes(top_n: int = 5):
    """네이버 금융 실시간 상승 상위 테마 TOP 5 집계"""
    now = time.time()
    if _THEMES_CACHE["data"] and (now - _THEMES_CACHE["ts"] < CACHE_TTL_SEC):
        return _THEMES_CACHE["data"][:top_n]

    themes = []
    try:
        url = "https://finance.naver.com/sise/theme.naver"
        req = urllib.request.Request(url, headers=HEADERS)
        with urllib.request.urlopen(req, timeout=4) as res:
            html = res.read().decode("euc-kr", errors="ignore")

        # 테이블 행 단위 파싱
        rows = re.findall(r"<tr[^>]*>(.*?)</tr>", html, re.S)
        for row in rows:
            name_m = re.search(r'href="/sise/sise_group_detail\.naver\?type=theme&no=(\d+)"[^>]*>([^<]+)</a>', row)
            if not name_m:
                continue
            theme_name = name_m.group(2).strip()
            pct_m = re.search(r'<td class="number col_type2"[^>]*>.*?([+-]?\d+\.\d+%)', row, re.S)
            if not pct_m:
                pct_m = re.search(r'([+-]?\d+\.\d+%)', row)
            pct_str = pct_m.group(1).strip() if pct_m else "0.00%"
            try:
                pct_val = float(pct_str.replace("%", "").replace("+", ""))
            except Exception:
                pct_val = 0.0

            # 주도주 추출
            leaders = re.findall(r'href="/item/main\.naver\?code=\d+"[^>]*>([^<]+)</a>', row)
            leaders = [l.strip() for l in leaders if l.strip()][:2]

            themes.append({
                "name": theme_name,
                "change_str": f"{pct_val:+.2f}%",
                "change_pct": pct_val,
                "leaders": leaders,
            })
            if len(themes) >= 8:
                break
    except Exception:
        pass

    if themes:
        _THEMES_CACHE["ts"] = now
        _THEMES_CACHE["data"] = themes
    return themes[:top_n]


# 주제별 맞춤형 프로필 (종목 + 3초 요약 + 초보자 용어풀이 + 실전 체크리스트)
TOPIC_PROFILES = [
    {
        "keys": ["2026-global-market-trend", "글로벌트렌드", "유망 섹터", "ai 인프라"],
        "topic_label": "글로벌 매크로 & AI 인프라",
        "stocks": [
            {"code": "000660", "name": "SK하이닉스", "market": "KR", "role": "HBM·AI 메모리 대장"},
            {"code": "267260", "name": "HD현대일렉트릭", "market": "KR", "role": "차세대 전력망·변압기"},
            {"code": "042700", "name": "한미반도체", "market": "KR", "role": "AI 패키징 장비"},
            {"code": "NVDA", "name": "엔비디아", "market": "US", "role": "글로벌 AI GPU 선도"},
            {"code": "AVGO", "name": "브로드컴", "market": "US", "role": "AI 맞춤형 반도체"},
            {"code": "VRT", "name": "버티브 홀딩스", "market": "US", "role": "데이터센터 쿨링·열관리"},
        ],
        "summary_points": [
            "금리 인하 자체보다 '경기 연착륙(물가 안정) vs 경착륙(침체)' 여부가 증시 방향을 결정합니다.",
            "AI 투자는 GPU 반도체에서 전력망(변압기)·열관리(액침냉각)·온디바이스 AI로 확산 중입니다.",
            "단기 테마 추격보다 실적 기반의 메가트렌드 업종을 분할로 접근하는 전략이 변동성 방어에 유리합니다.",
        ],
        "glossary": [
            {"term": "연착륙 (Soft Landing)", "desc": "경기 침체 없이 물가만 서서히 잡히며 경제가 부드럽게 안정되는 이상적인 시나리오예요."},
            {"term": "끈적한 인플레이션 (Sticky Inflation)", "desc": "서비스·주거비 등 물가가 쉽게 떨어지지 않고 높은 수준에 오래 머무르는 현상이에요."},
            {"term": "액침 냉각 (Immersion Cooling)", "desc": "발열이 큰 AI 서버를 전기가 통하지 않는 특수 냉각액에 직접 담가 식히는 차세대 기술이에요."},
            {"term": "온디바이스 AI", "desc": "인터넷 서버를 거치지 않고 스마트폰·PC 기기 자체에서 바로 AI를 구동하는 기술이에요."},
        ],
        "checklist": [
            "오늘 코스피·나스닥과 원/달러 환율, 미 10년물 국채금리 방향을 먼저 점검해 보세요.",
            "AI 반도체 외에 전력망·쿨링 등 인프라 연관 종목의 실적과 수급 흐름을 비교해 보세요.",
            "미국 고용지표·CPI(소비자물가) 발표 일정 전후에는 비중을 나눠 대응하는 습관을 들이세요.",
        ],
    },
    {
        "keys": ["ai-quant", "퀀트", "알고리즘", "데이터분석"],
        "topic_label": "AI 퀀트 · 데이터 투자",
        "stocks": [
            {"code": "005930", "name": "삼성전자", "market": "KR", "role": "국내 대표 팩터 기준주"},
            {"code": "035420", "name": "NAVER", "market": "KR", "role": "국내 AI·플랫폼"},
            {"code": "NVDA", "name": "엔비디아", "market": "US", "role": "AI 연산 인프라"},
            {"code": "PLTR", "name": "팔란티어", "market": "US", "role": "AI 데이터 분석 플랫폼"},
            {"code": "MSFT", "name": "마이크로소프트", "market": "US", "role": "엔터프라이즈 AI"},
        ],
        "summary_points": [
            "퀀트 투자는 감정을 배제하고 재무·수급·차트 같은 객관적 수치와 통계 규칙으로 판단하는 방식입니다.",
            "백테스팅 시 수수료·슬리피지·생존 편향을 반드시 반영해야 실전 오차를 줄일 수 있습니다.",
            "고수익성+저평가(마법공식)나 모멘텀 같은 검증된 팩터를 조합하는 것부터 쉽게 시작할 수 있습니다.",
        ],
        "glossary": [
            {"term": "백테스팅 (Backtesting)", "desc": "내가 만든 투자 규칙을 과거 수년간의 차트에 적용해 실제 수익률과 승률을 검증하는 과정이에요."},
            {"term": "MDD (최대 낙폭)", "desc": "투자 기간 중 고점 대비 가장 크게 떨어졌던 최대 손실 비율로, 전략의 위험도를 뜻해요."},
            {"term": "슬리피지 (Slippage)", "desc": "주문하려던 가격과 실제로 체결된 가격 사이에 생기는 미세한 비용 차이예요."},
        ],
        "checklist": [
            "종목을 고를 때 '느낌' 대신 PER·ROE·거래량·이동평균선 중 최소 2가지 수치 기준을 정해 보세요.",
            "전략의 수익률뿐만 아니라 최대 낙폭(MDD)을 내가 심리적으로 버틸 수 있는지 점검하세요.",
            "StockTrend AI 퀀트 스캐너와 13인 분석 결과로 수급·차트 점수를 교차 확인해 보세요.",
        ],
    },
    {
        "keys": ["portfolio-risk", "헷징", "자산배분", "리스크관리"],
        "topic_label": "포트폴리오 방어 · 자산배분",
        "stocks": [
            {"code": "SPY", "name": "S&P 500 ETF", "market": "US", "role": "글로벌 주식 핵심(Core)"},
            {"code": "TLT", "name": "미 20년 국채 ETF", "market": "US", "role": "주식 하락 방어 채권"},
            {"code": "GLD", "name": "금 현물 ETF", "market": "US", "role": "인플레이션·위기 헷지"},
            {"code": "033780", "name": "KT&G", "market": "KR", "role": "국내 대표 경기방어·배당"},
            {"code": "000810", "name": "삼성화재", "market": "KR", "role": "안정적 금융 방어주"},
        ],
        "summary_points": [
            "진짜 분산 투자는 종목 수를 늘리는 게 아니라 서로 반대로 움직이는 자산(주식·채권·금·현금)을 섞는 것입니다.",
            "정기적인 리밸런싱을 하면 자연스럽게 많이 오른 자산을 줄이고 저평가된 자산을 채우는 효과가 생깁니다.",
            "단일 종목 집중 비중을 관리해 큰 손실(MDD)을 막는 것이 장기 복리의 핵심입니다.",
        ],
        "glossary": [
            {"term": "상관관계 (Correlation)", "desc": "두 자산이 얼마나 같은 방향으로 움직이는지 나타내는 지표예요. 낮을수록 분산 효과가 커요."},
            {"term": "리밸런싱 (Rebalancing)", "desc": "가격 변동으로 틀어진 자산 비중을 원래 목표 비율(예: 60:40)로 주기적으로 되돌리는 작업이에요."},
            {"term": "헷징 (Hedging)", "desc": "주식 하락 위험을 상쇄하기 위해 채권·달러·금 등 방어 자산을 함께 보유하는 전략이에요."},
        ],
        "checklist": [
            "내 계좌에서 특정 1개 종목이나 1개 업종 비중이 30%를 넘지 않는지 점검해 보세요.",
            "주식 외에 현금·채권·금·달러 등 안전자산 쿠션이 최소 10~20% 확보되어 있는지 확인하세요.",
            "6개월마다 목표 비중에서 5%p 이상 벗어난 자산을 정리하는 리밸런싱 일정을 잡아 보세요.",
        ],
    },
    {
        "keys": ["us-tech-earnings", "실적발표", "어닝시즌", "빅테크"],
        "topic_label": "미국 빅테크 어닝 시즌",
        "stocks": [
            {"code": "NVDA", "name": "엔비디아", "market": "US", "role": "AI 반도체 실적 대장"},
            {"code": "AAPL", "name": "애플", "market": "US", "role": "온디바이스·서비스"},
            {"code": "MSFT", "name": "마이크로소프트", "market": "US", "role": "클라우드(Azure)·AI"},
            {"code": "GOOGL", "name": "알파벳(구글)", "market": "US", "role": "검색·클라우드·AI"},
            {"code": "META", "name": "메타", "market": "US", "role": "AI 광고·플랫폼"},
            {"code": "TSLA", "name": "테슬라", "market": "US", "role": "전기차·자율주행·로봇"},
        ],
        "summary_points": [
            "어닝 시즌에는 단순 흑자 여부보다 월가 예상치(컨센서스) 대비 상회(Beat) 여부가 주가를 좌우합니다.",
            "과거 분기 EPS보다 경영진이 제시하는 '다음 분기 가이던스(전망)'가 주가 방향에 더 큰 영향을 줍니다.",
            "실적 발표 직전 무리한 올인보다는 발표 이후 시장 반응과 핵심 지표(KPI)를 확인하고 대응하는 편이 안전합니다.",
        ],
        "glossary": [
            {"term": "EPS (주당순이익)", "desc": "회사가 벌어들인 순이익을 전체 주식 수로 나눈 값으로, 1주당 수익력을 보여줘요."},
            {"term": "컨센서스 (Consensus)", "desc": "월스트리트 증권사 애널리스트들이 예측한 매출·이익의 평균 기대치예요."},
            {"term": "가이던스 (Guidance)", "desc": "기업 경영진이 직접 발표하는 다음 분기 또는 연간 실적 예상 전망치예요."},
        ],
        "checklist": [
            "보유 중인 미국 기술주의 다음 실적 발표 날짜를 캘린더에서 미리 확인해 두세요.",
            "실적 발표 후 EPS·매출·가이던스 3가지가 모두 시장 기대치를 넘었는지 체크하세요.",
            "클라우드 성장률·마진율 등 해당 기업의 핵심 사업 지표(KPI) 추세를 함께 살펴보세요.",
        ],
    },
    {
        "keys": ["etf-investing", "etf", "인덱스펀드", "초보투자"],
        "topic_label": "ETF 분산 투자 · 인덱스",
        "stocks": [
            {"code": "SPY", "name": "SPDR S&P 500", "market": "US", "role": "미국 대표 500대 기업"},
            {"code": "QQQ", "name": "Invesco 나스닥100", "market": "US", "role": "미국 빅테크 성장주"},
            {"code": "SCHD", "name": "슈왑 배당성장 ETF", "market": "US", "role": "미국 우량 배당성장"},
            {"code": "069500", "name": "KODEX 200", "market": "KR", "role": "한국 코스피 200 지수"},
            {"code": "360750", "name": "TIGER 미국S&P500", "market": "KR", "role": "국내 상장 미국 S&P500"},
        ],
        "summary_points": [
            "ETF는 단 1주만으로 수십~수백 개 우량 기업에 자동 분산 투자할 수 있어 개별 기업 리스크를 크게 낮춥니다.",
            "연 0.03~0.1%대의 낮은 운용 보수는 10년 이상 장기 복리 투자에서 큰 수익 격차를 만듭니다.",
            "전체 자산의 70~80%는 지수형(Core), 20~30%는 테마·개별주(Satellite)로 나누는 전략이 균형 잡혀 있습니다.",
        ],
        "glossary": [
            {"term": "패시브 ETF", "desc": "펀드매니저의 주관 없이 S&P500 같은 시장 지수를 그대로 따라가며 수수료가 매우 저렴한 ETF예요."},
            {"term": "운용 보수 (Expense Ratio)", "desc": "ETF를 굴리는 자산운용사에 매년 내는 관리 수수료율로, 낮을수록 장기 투자에 유리해요."},
            {"term": "코어-새틀라이트 전략", "desc": "중심(70~80%)은 안정적인 지수 ETF에 두고, 일부(20~30%)만 고성장 테마나 개별주에 투자하는 방식이에요."},
        ],
        "checklist": [
            "관심 있는 ETF의 총보수(수수료)와 하루 거래대금(유동성)이 충분한지 확인해 보세요.",
            "국내 상장 해외 ETF는 연금저축·ISA 계좌를 활용하면 세금 혜택을 크게 높일 수 있습니다.",
            "상위 구성 종목 Top 10이 내 기존 개별 보유 종목과 과도하게 겹치지 않는지 점검하세요.",
        ],
    },
    {
        "keys": ["dividend", "배당주", "schd", "현금흐름", "파이어족"],
        "topic_label": "배당 성장 · 현금흐름 투자",
        "stocks": [
            {"code": "105560", "name": "KB금융", "market": "KR", "role": "국내 대표 분기배당·밸류업"},
            {"code": "088980", "name": "맥쿼리인프라", "market": "KR", "role": "국내 인프라 고배당"},
            {"code": "033780", "name": "KT&G", "market": "KR", "role": "고배당·주주환원"},
            {"code": "SCHD", "name": "슈왑 배당성장 ETF", "market": "US", "role": "미국 배당성장 대표"},
            {"code": "O", "name": "리얼티인컴", "market": "US", "role": "미국 대표 월배당 리츠"},
        ],
        "summary_points": [
            "배당금을 소비하지 않고 재투자(DRIP)하면 주식 수가 늘어나 복리 눈덩이 효과가 가속화됩니다.",
            "단순 고배당률만 보고 들어가면 주가 급락으로 생긴 '배당 함정(Dividend Trap)'에 빠질 수 있습니다.",
            "배당 성향(40~60%), 연속 배당 성장 기간, 잉여현금흐름(FCF) 3가지를 반드시 함께 점검해야 합니다.",
        ],
        "glossary": [
            {"term": "배당 성향 (Payout Ratio)", "desc": "기업 순이익 중 배당금으로 나눠주는 비율이에요. 너무 높으면(80%↑) 배당 삭감 위험이 커요."},
            {"term": "배당 함정 (Dividend Trap)", "desc": "실적이 나빠져 주가가 폭락한 탓에 겉보기 배당률만 높아 보이는 위험한 종목이에요."},
            {"term": "잉여현금흐름 (FCF)", "desc": "회사가 영업으로 벌고 설비투자까지 마친 뒤 실제로 손에 쥐는 순수 현금이에요."},
        ],
        "checklist": [
            "최근 3~5년간 배당금이 줄어들지 않고 꾸준히 유지·증가했는지 이력을 확인하세요.",
            "배당락일 직전 단기 매수보다 기업 실적과 현금흐름이 탄탄한 시점에 분할로 모으세요.",
            "배당소득세(15.4%) 절감을 위해 ISA·연금계좌 활용 가능 여부를 체크해 보세요.",
        ],
    },
    {
        "keys": ["interest-rates", "macro", "yield-curve", "금리", "거시경제", "매크로", "환노출", "환헷지"],
        "topic_label": "금리·환율·거시경제 매크로",
        "stocks": [
            {"code": "TLT", "name": "미 20년 국채 ETF", "market": "US", "role": "금리 하락 직접 수혜"},
            {"code": "105560", "name": "KB금융", "market": "KR", "role": "금리 민감 금융 대장"},
            {"code": "005930", "name": "삼성전자", "market": "KR", "role": "환율·글로벌 경기 민감"},
            {"code": "GLD", "name": "금 현물 ETF", "market": "US", "role": "실질금리·안전자산 지표"},
            {"code": "QQQ", "name": "나스닥 100 ETF", "market": "US", "role": "금리 민감 성장주 대표"},
        ],
        "summary_points": [
            "금리는 자산 가격의 중력 역할을 하며, 인상기에는 금융·방어주가, 인하기에는 기술·성장주가 상대적으로 유리합니다.",
            "미 10년물 국채금리와 원/달러 환율 흐름을 보면 외국인 자금의 국내 유입 방향을 가늠할 수 있습니다.",
            "중앙은행의 매파적(긴축) vs 비둘기파적(완화) 기조 전환 시점에 맞춰 자산 비중을 유연하게 조절해야 합니다.",
        ],
        "glossary": [
            {"term": "매파 (Hawkish)", "desc": "물가 안정을 최우선으로 보며 금리 인상이나 긴축 정책을 선호하는 성향이에요."},
            {"term": "비둘기파 (Dovish)", "desc": "경기 부양과 고용을 중시하며 금리 인하나 완화 정책을 선호하는 성향이에요."},
            {"term": "미 10년물 국채금리", "desc": "전 세계 주식·부동산·대출 금리의 기준점이 되는 가장 중요한 시장 금리예요."},
        ],
        "checklist": [
            "상단 실시간 보드에서 미 10년물 국채금리와 원/달러 환율의 방향을 함께 확인하세요.",
            "FOMC(미국 연준 금리 결정 회의) 및 미국 CPI 발표 일정을 미리 체크해 두세요.",
            "고환율 구간에서는 수출주·달러 자산의 환차익과 환율 하락 시 환차손을 함께 고려하세요.",
        ],
    },
    {
        "keys": ["bitcoin", "crypto", "비트코인", "암호화폐"],
        "topic_label": "비트코인 · 디지털 자산",
        "stocks": [
            {"code": "BTC-USD", "name": "비트코인 (BTC)", "market": "US", "role": "디지털 자산 대장"},
            {"code": "ETH-USD", "name": "이더리움 (ETH)", "market": "US", "role": "스마트컨트랙트 대장"},
            {"code": "COIN", "name": "코인베이스", "market": "US", "role": "미국 대표 가상자산 거래소"},
            {"code": "041190", "name": "우리기술투자", "market": "KR", "role": "두나무 지분 관련주"},
            {"code": "003530", "name": "한화투자증권", "market": "KR", "role": "가상자산 연관 금융주"},
        ],
        "summary_points": [
            "비트코인은 높은 변동성을 동반하지만 글로벌 유동성과 현물 ETF 자금 흐름에 민감하게 반응합니다.",
            "국내 주식 시장에서는 가상자산 급등락 시 두나무 지분 보유사 등 연관 테마주가 동반 반응하는 경향이 있습니다.",
            "전체 포트폴리오 내 소액 비중(5~10% 이내)으로 변동성 리스크를 철저히 통제하는 접근이 중요합니다.",
        ],
        "glossary": [
            {"term": "반감기 (Halving)", "desc": "약 4년마다 비트코인 신규 채굴 보상이 절반으로 줄어들어 공급 속도가 감소하는 이벤트예요."},
            {"term": "현물 ETF", "desc": "실제 비트코인을 기초자산으로 담아 주식 계좌에서 합법적으로 거래할 수 있는 상장펀드예요."},
        ],
        "checklist": [
            "비트코인과 나스닥 지수의 동조화(함께 움직이는 흐름) 여부를 확인해 보세요.",
            "주말 코인 급변동이 월요일 국내 연관주 시가에 영향을 줄 수 있으므로 비중 조절에 유의하세요.",
            "레버리지(선물)보다 감당 가능한 현물 소액 비중으로 리스크를 제한하세요.",
        ],
    },
]

DEFAULT_PROFILE = {
    "topic_label": "국내·글로벌 핵심 주도주",
    "stocks": [
        {"code": "005930", "name": "삼성전자", "market": "KR", "role": "국내 시총 1위 반도체"},
        {"code": "000660", "name": "SK하이닉스", "market": "KR", "role": "AI HBM 메모리 대장"},
        {"code": "005380", "name": "현대차", "market": "KR", "role": "글로벌 자동차·밸류업"},
        {"code": "NVDA", "name": "엔비디아", "market": "US", "role": "글로벌 AI 대장주"},
        {"code": "AAPL", "name": "애플", "market": "US", "role": "글로벌 시총 핵심"},
    ],
    "summary_points": [
        "시장의 단기 소음보다 기업의 본질 실적(매출·영업이익)과 현금흐름 추세를 먼저 확인하세요.",
        "국내 코스피·코스닥과 미국 나스닥·환율 흐름을 함께 보면 외국인 수급 방향을 더 정확히 읽을 수 있습니다.",
        "한 번에 몰빵하기보다 분할 대응과 분산 투자로 계좌의 변동성을 관리하는 것이 장기 생존의 핵심입니다.",
    ],
    "glossary": [
        {"term": "PER (주가수익비율)", "desc": "주가가 1주당 순이익의 몇 배인지 나타내며, 숫자가 낮을수록 이익 대비 저평가로 봐요."},
        {"term": "PBR (주가순자산비율)", "desc": "주가가 회사의 순자산 가치 대비 몇 배인지 보여주며, 1배 미만이면 자산가치 대비 낮은 수준이에요."},
        {"term": "ROE (자기자본이익률)", "desc": "회사가 자기 돈으로 1년간 얼마나 효율적으로 이익을 냈는지 보여주는 수익성 지표예요."},
    ],
    "checklist": [
        "오늘 글로벌 주요 지수와 원/달러 환율 흐름이 우호적인지 상단 보드에서 확인하세요.",
        "관심 종목의 최근 실적 추세와 외국인·기관 수급을 StockTrend AI 분석으로 점검해 보세요.",
        "진입 전 나만의 목표 구간과 손실 제한 기준을 먼저 정해 감정 매매를 방지하세요.",
    ],
}


def _select_profile(slug: str, title: str, tags: str):
    haystack = f"{slug} {title} {tags}".lower()
    for prof in TOPIC_PROFILES:
        if any(k.lower() in haystack for k in prof["keys"]):
            return prof
    return DEFAULT_PROFILE


def get_blog_live_context(slug: str = "", title: str = "", tags: str = ""):
    """블로그 칼럼용 실시간 통합 데이터 패키지 반환"""
    profile = _select_profile(slug, title, tags)
    stocks_cfg = profile["stocks"]

    def _fetch_one_stock(st):
        if st["market"] == "KR":
            q = _fetch_naver_kr_quote(st["code"])
        else:
            q = _fetch_yahoo_quote(st["code"])
        if not q:
            return None
        price = q["price"]
        if st["market"] == "KR":
            price_str = f"{int(round(price)):,}원"
        else:
            price_str = f"${price:,.2f}"
        return {
            "code": st["code"],
            "name": st["name"],
            "market": st["market"],
            "role": st["role"],
            "price": price,
            "price_str": price_str,
            "change_pct": q["change_pct"],
        }

    with ThreadPoolExecutor(max_workers=8) as ex:
        macro_future = ex.submit(fetch_live_macro_indices)
        themes_future = ex.submit(fetch_live_hot_themes, 5)
        stock_futures = [ex.submit(_fetch_one_stock, st) for st in stocks_cfg]

        macro_data = macro_future.result()
        hot_themes = themes_future.result()
        related_stocks = [f.result() for f in stock_futures if f.result() is not None]

    kst = pytz.timezone("Asia/Seoul")
    updated_at = datetime.now(kst).strftime("%Y.%m.%d %H:%M KST")

    return {
        "status": "ok",
        "updated_at": updated_at,
        "topic_label": profile["topic_label"],
        "macro": macro_data,
        "related_stocks": related_stocks,
        "hot_themes": hot_themes,
        "summary_points": profile["summary_points"],
        "glossary": profile["glossary"],
        "checklist": profile["checklist"],
    }

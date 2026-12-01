"""
경제일정 × 내 관심종목 호재/악재 정밀 교차 분석 엔진 (AI 과금 0원 · 초고속)

대표이사 집무실 '오늘의 핵심 경제일정' 결재 서류 및 주간 캘린더에서
대표님의 관심종목(및 즉석 추가 종목) 하나하나에 대해 오늘 발표되었거나
발표 예정인 한·미 경제지표가 호재인지, 악재인지, 중립(발표 확인 필요)인지
초보자도 3초 만에 이해할 수 있게 정밀 판독해 줍니다.
"""

from __future__ import annotations

import os
import re
from typing import Any, Dict, List, Optional, Tuple


# 미국 주요 종목 한글명 매핑 (티커만 넘어와도 보기 좋게 표시)
US_NAME_MAP: Dict[str, str] = {
    "NVDA": "엔비디아",
    "TSLA": "테슬라",
    "AAPL": "애플",
    "MSFT": "마이크로소프트",
    "META": "메타",
    "GOOGL": "알파벳(구글)",
    "GOOG": "알파벳(구글)",
    "AMZN": "아마존",
    "AVGO": "브로드컴",
    "PLTR": "팔란티어",
    "TSM": "TSMC",
    "AMD": "AMD",
    "MU": "마이크론",
    "INTC": "인텔",
    "ARM": "ARM",
    "SMCI": "슈퍼마이크로",
    "NFLX": "넷플릭스",
    "LLY": "일라이릴리",
    "NVO": "노보노디스크",
    "JPM": "JP모건",
    "BAC": "뱅크오브아메리카",
    "OKLO": "오클로(SMR)",
    "SMR": "뉴스케일파워(SMR)",
    "CEG": "컨스텔레이션에너지",
    "VST": "비스트라에너지",
    "IONQ": "아이온큐(양자)",
    "RGTI": "리게티컴퓨팅",
    "RKLB": "로켓랩(우주)",
    "JOBY": "조비에비에이션",
    "SOFI": "소파이",
    "COIN": "코인베이스",
    "MSTR": "스트래티지",
    "SPY": "S&P500 ETF(SPY)",
    "VOO": "S&P500 ETF(VOO)",
    "QQQ": "나스닥100 ETF(QQQ)",
    "SOXX": "필라델피아반도체 ETF",
    "SOXL": "반도체 3배 ETF(SOXL)",
    "TQQQ": "나스닥 3배 ETF(TQQQ)",
    "TLT": "미국 장기국채 ETF(TLT)",
    "SCHD": "미국 배당주 ETF(SCHD)",
    "JEPI": "월배당 커버드콜 ETF",
}


# 16개 업종 정밀 프로파일 정의
SECTOR_PROFILES: Dict[str, Dict[str, Any]] = {
    "semi_ai": {
        "label": "반도체 · AI 빅테크",
        "icon": "💻",
        "focus_keywords": ["반도체", "hbm", "ai", "빅테크", "it", "테크", "나스닥", "수출", "대형주"],
        "keywords": [
            "005930", "000660", "042700", "403870", "058470", "240810", "005290", "009150", "000990",
            "삼성전자", "sk하이닉스", "하이닉스", "한미반도체", "hpsp", "리노공업", "원익ips", "동진쎄미켐",
            "이오테크닉스", "테크윙", "주성엔지니어링", "하나머티리얼즈", "씨엠티엑스", "가온칩스", "삼성전기",
            "db하이텍", "이수페타시스", "반도체", "hbm", "파운드리", "웨이퍼", "소부장", "기판",
            "nvda", "avgo", "tsm", "amd", "mu", "intc", "arm", "msft", "smci", "soxx", "soxl", "엔비디아", "브로드컴", "마이크론",
        ],
    },
    "nuclear_power": {
        "label": "원전 · SMR · 전력설비",
        "icon": "⚡",
        "focus_keywords": ["원전", "smr", "전력", "변압기", "인프라", "에너지", "대형주"],
        "keywords": [
            "034020", "267260", "298040", "033100", "010120", "052690", "015760", "051600", "001440",
            "두산에너빌리티", "hd현대일렉트릭", "효성중공업", "제룡전기", "ls electric", "ls일렉트릭", "일진전기",
            "한전기술", "한전kps", "한국전력", "대한전선", "가온전선", "우진", "비에이치아이", "우리기술",
            "원전", "smr", "변압기", "전력설비", "전선", "가스터빈", "oklo", "ceg", "vst",
        ],
    },
    "shipbuilding": {
        "label": "조선 · 해양플랜트",
        "icon": "🚢",
        "focus_keywords": ["조선", "선박", "해양", "수출", "수주", "산업재", "대형주"],
        "keywords": [
            "010140", "329180", "042660", "009540", "010620", "082740", "071970", "077970",
            "삼성중공업", "hd현대중공업", "한화오션", "hd한국조선해양", "hd현대미포", "한화엔진", "hd현대마린",
            "stx엔진", "세진중공업", "성광벤드", "태광", "동성화인텍", "한국카본", "조선", "lng선", "선박", "해양플랜트",
        ],
    },
    "defense": {
        "label": "방산 · 우주항공",
        "icon": "🛡️",
        "focus_keywords": ["방산", "방위", "우주", "항공", "수출", "수주", "산업재"],
        "keywords": [
            "012450", "272210", "064350", "079550", "047810", "103140",
            "한화에어로스페이스", "한화시스템", "현대로템", "lig넥스원", "한국항공우주", "풍산", "쎄트렉아이",
            "방산", "방위산업", "자주포", "우주", "위성", "rklb", "pltr", "팔란티어", "로켓랩",
        ],
    },
    "bio_health": {
        "label": "바이오 · 의료기기 · 헬스케어",
        "icon": "🧬",
        "focus_keywords": ["바이오", "헬스케어", "제약", "의료", "성장주", "코스닥"],
        "keywords": [
            "214150", "196170", "207940", "068270", "000100", "028300", "141080", "298380", "326030", "128940",
            "클래시스", "알테오젠", "삼성바이오로직스", "셀트리온", "유한양행", "hlb", "리가켐바이오", "에이비엘바이오",
            "sk바이오팜", "한미약품", "삼천당제약", "펩트론", "파마리서치", "휴젤", "루닛", "보로노이",
            "바이오", "제약", "신약", "헬스케어", "의료기기", "미용의료", "임상", "lly", "nvo",
        ],
    },
    "battery_ev": {
        "label": "2차전지 · 배터리 · 전기차",
        "icon": "🔋",
        "focus_keywords": ["2차전지", "배터리", "전기차", "성장주", "친환경"],
        "keywords": [
            "373220", "006400", "086520", "247540", "003670", "066970", "051910", "005490",
            "lg에너지솔루션", "삼성sdi", "에코프로", "에코프로비엠", "포스코퓨처엠", "엘앤에프", "엔켐",
            "코스모신소재", "나노신소재", "2차전지", "배터리", "양극재", "음극재", "전해액", "리튬",
            "tsla", "테슬라", "전기차", "rivn", "lcid",
        ],
    },
    "auto": {
        "label": "자동차 · 모빌리티",
        "icon": "🚗",
        "focus_keywords": ["자동차", "수출", "제조", "밸류업", "대형주"],
        "keywords": [
            "005380", "000270", "012330", "018880", "204320", "000240",
            "현대차", "기아", "현대모비스", "현대위아", "한온시스템", "hl만도", "에스엘", "한국타이어",
            "자동차", "하이브리드", "완성차", "차량부품",
        ],
    },
    "casino_travel": {
        "label": "카지노 · 호텔 · 여행 · 면세",
        "icon": "🏨",
        "focus_keywords": ["여행", "관광", "레저", "내수", "소비", "중국"],
        "keywords": [
            "034230", "114090", "035250", "032350", "008770", "039130", "080160",
            "파라다이스", "gkl", "강원랜드", "롯데관광개발", "호텔신라", "하나투어", "모두투어", "노랑풍선",
            "카지노", "호텔", "면세", "여행", "관광", "리조트",
        ],
    },
    "cosmetic_consumer": {
        "label": "화장품 · K-뷰티 · K-푸드 소비재",
        "icon": "💄",
        "focus_keywords": ["화장품", "뷰티", "소비", "수출", "식품", "내수"],
        "keywords": [
            "460870", "090430", "051900", "192820", "161890", "278470", "003230", "097950", "271560", "004370",
            "에스엠씨지", "아모레퍼시픽", "lg생활건강", "코스맥스", "한국콜마", "에이피알", "실리콘투", "브이티",
            "삼양식품", "cj제일제당", "오리온", "농심", "빙그레", "화장품", "뷰티", "용기", "식품", "음식료",
        ],
    },
    "airline_shipping": {
        "label": "항공 · 해운 · 물류",
        "icon": "✈️",
        "focus_keywords": ["항공", "운송", "해운", "물류", "유가"],
        "keywords": [
            "003490", "020560", "272450", "089590", "091810", "011200", "028670", "086280",
            "대한항공", "아시아나항공", "진에어", "제주항공", "티웨이항공", "hmm", "팬오션", "현대글로비스",
            "항공", "해운", "운송", "물류",
        ],
    },
    "finance_value": {
        "label": "은행 · 금융 · 밸류업 배당주",
        "icon": "🏦",
        "focus_keywords": ["금융", "은행", "밸류업", "배당", "가치주", "보험", "증권"],
        "keywords": [
            "105560", "055550", "086790", "316140", "024110", "032830", "000810", "138040", "006800", "071050",
            "kb금융", "신한지주", "하나금융지주", "우리금융지주", "기업은행", "삼성생명", "삼성화재", "메리츠금융",
            "미래에셋증권", "한국금융지주", "키움증권", "nh투자증권", "은행", "금융", "보험", "증권", "jpm", "bac", "sofi",
        ],
    },
    "internet_platform": {
        "label": "플랫폼 · SW · 게임 · 엔터",
        "icon": "📱",
        "focus_keywords": ["플랫폼", "빅테크", "ai", "성장주", "소프트웨어", "엔터", "게임"],
        "keywords": [
            "035420", "035720", "259960", "352820", "035900", "041510", "122870", "036570", "251270",
            "네이버", "naver", "카카오", "크래프톤", "하이브", "jyp", "에스엠", "와이지엔터", "엔씨소프트", "넷마블",
            "더존비즈온", "플랫폼", "소프트웨어", "게임", "엔터", "aapl", "meta", "googl", "goog", "amzn", "nflx",
            "애플", "메타", "구글", "아마존", "넷플릭스",
        ],
    },
    "chemical_steel": {
        "label": "화학 · 정유 · 철강 · 소재",
        "icon": "🏭",
        "focus_keywords": ["소재", "화학", "철강", "정유", "산업재", "경기민감"],
        "keywords": [
            "010950", "096770", "011170", "009830", "010130", "004020", "011780",
            "s-oil", "에쓰오일", "sk이노베이션", "롯데케미칼", "한화솔루션", "고려아연", "현대제철", "금호석유",
            "lg화학", "posco홀딩스", "포스코", "정유", "석유화학", "철강", "비철금속", "소재",
        ],
    },
    "robot_tech": {
        "label": "로봇 · 양자 · 신성장 테크",
        "icon": "🤖",
        "focus_keywords": ["로봇", "양자", "ai", "성장주", "빅테크", "신성장"],
        "keywords": [
            "277810", "454910", "090710", "108490",
            "레인보우로보틱스", "두산로보틱스", "휴림로봇", "로보티즈", "유진로봇", "로봇",
            "ionq", "rgti", "joby", "coin", "mstr", "아이온큐", "양자", "조비",
        ],
    },
    "etf_index": {
        "label": "지수 · 배당 · 채권 ETF",
        "icon": "🧺",
        "focus_keywords": ["etf", "지수", "대형주", "빅테크", "배당"],
        "keywords": [
            "kodex", "tiger", "ace ", "rise ", "sol ", "plus ", "etf", "etn",
            "spy", "voo", "qqq", "tqqq", "tlt", "schd", "jepi", "미국s&p", "나스닥100", "코스피200",
        ],
    },
}


# 업종별 × 경제지표 카테고리별 민감도 및 쉬운 해설 매트릭스
# sensitivity: 3(직격·핵심), 2(높음), 1(간접·보통)
# outcome_map: macro_outcome -> (score_delta, verdict_tag, easy_reason)
# pending_scenarios: (if_higher_text, if_lower_text, default_tilt_score)
EVENT_CATEGORY_META: Dict[str, Dict[str, Any]] = {
    "KR_EXPORT": {
        "short_label": "한국 수출·무역",
        "icon": "🚢",
        "what_is_it": "한국 기업들이 해외에 물건을 얼마나 잘 팔았는지 보여주는 성적표",
    },
    "US_ISM_MFG": {
        "short_label": "미국 제조업 경기(PMI)",
        "icon": "🏭",
        "what_is_it": "미국 공장들이 주문을 얼마나 받고 있는지 보여주는 체감경기 지표 (50 이상이면 확장)",
    },
    "US_ISM_SVC": {
        "short_label": "미국 소비·서비스 경기",
        "icon": "🛍️",
        "what_is_it": "미국 사람들의 소비와 서비스업 활력을 보여주는 지표",
    },
    "US_LABOR": {
        "short_label": "미국 고용·구인 지표",
        "icon": "💼",
        "what_is_it": "미국 일자리가 너무 뜨겁지도 차갑지도 않은지 확인하는 금리 핵심 지표",
    },
    "US_INFLATION": {
        "short_label": "미국 물가(CPI·PPI·PCE)",
        "icon": "🏷️",
        "what_is_it": "미국 물가가 꺾였는지 확인하는 지표 (낮을수록 금리 인하 기대 호재)",
    },
    "US_FED_RATE": {
        "short_label": "미국 연준(FOMC)·금리",
        "icon": "🏛️",
        "what_is_it": "미국 기준금리 방향과 연준 의장 발언 (돈줄이 풀릴지 조여질지 결정)",
    },
    "KR_INFLATION_RATE": {
        "short_label": "한국 물가·금통위·수급",
        "icon": "🇰🇷",
        "what_is_it": "국내 물가 안정 여부 및 한국은행 금리·외국인 선물 수급 흐름",
    },
    "OIL_ENERGY": {
        "short_label": "국제유가·원유재고",
        "icon": "🛢️",
        "what_is_it": "원유 공급과 기름값 흐름 (원가 및 물가에 직접 영향)",
    },
    "US_GDP_HOUSING": {
        "short_label": "미국 성장률·주택지표",
        "icon": "🏠",
        "what_is_it": "미국 경제 전체 성장 체력과 부동산 소비 심리 지표",
    },
    "BIGTECH_MARKET": {
        "short_label": "글로벌 빅테크·정책",
        "icon": "🌐",
        "what_is_it": "미국 빅테크 설비투자 및 정부 대형 정책 수급 모멘텀",
    },
}


def _eun_neun(word: str) -> str:
    s = str(word or "").strip()
    if not s:
        return "은"
    ch = s[-1]
    code = ord(ch)
    if 0xAC00 <= code <= 0xD7A3:
        return "은" if (code - 0xAC00) % 28 != 0 else "는"
    return "은"


def _extract_first_number(text: Any) -> Optional[float]:
    if text is None:
        return None
    s = str(text).replace(",", "")
    m = re.search(r"([+\-]?\d+(?:\.\d+)?)", s)
    if not m:
        return None
    try:
        return float(m.group(1))
    except Exception:
        return None


def classify_event_category(ev: Dict[str, Any]) -> str:
    text = f"{ev.get('country', '')} {ev.get('name', '')} {ev.get('raw_title', '')} {ev.get('key', '')}".lower()
    if any(k in text for k in ["수출", "무역수지", "경상수지", "export", "trade balance", "current account"]):
        return "KR_EXPORT"
    if any(k in text for k in ["fomc", "연준", "파월", "기준금리", "금리결정", "fed ", "interest rate", "powell"]):
        return "US_FED_RATE"
    if any(k in text for k in ["jolts", "구인", "adp", "비농업", "nfp", "실업", "고용", "임금", "jobless", "unemployment", "non farm", "payroll", "wage"]):
        return "US_LABOR"
    if any(k in text for k in ["소비자물가", "생산자물가", "pce", "cpi", "ppi", "인플레이션", "inflation"]):
        if "한국" in text or "kr" in text or "w1_kr_cpi" in text:
            return "KR_INFLATION_RATE"
        return "US_INFLATION"
    if any(k in text for k in ["원유", "유가", "eia", "crude oil", "wti", "opec"]):
        return "OIL_ENERGY"
    if any(k in text for k in ["제조업", "ism 제조", "manufacturing", "공장주문", "factory", "산업생산", "industrial", "건설지출", "empire", "durable"]):
        if "bsi" in text or ("한국" in text and "제조" in text):
            return "KR_INFLATION_RATE"
        return "US_ISM_MFG"
    if any(k in text for k in ["서비스업", "소매판매", "소비자신뢰", "미시간", "retail sales", "consumer", "services pmi", "ism 서비스"]):
        return "US_ISM_SVC"
    if any(k in text for k in ["gdp", "주택", "모기지", "home sales", "housing", "mba"]):
        return "US_GDP_HOUSING"
    if any(k in text for k in ["한은", "금통위", "국무회의", "원전", "선물", "bsi", "한국"]):
        return "KR_INFLATION_RATE"
    return "BIGTECH_MARKET"


def evaluate_event_direction(ev: Dict[str, Any], cat: str) -> Dict[str, Any]:
    """
    발표 완료된 지표는 실제치 vs 예상치를 비교해 '실제 매크로 방향(outcome)'을 도출하고,
    아직 발표 전(pending) 지표는 대기 상태로 표시합니다.
    """
    status = str(ev.get("status") or "pending").lower()
    actual = ev.get("actual")
    forecast = ev.get("forecast") or ev.get("consensus")
    impact = str(ev.get("impact") or "pending").lower()
    comment = str(ev.get("impact_comment") or "")

    is_released = (status == "released") or (actual is not None and str(actual).strip() not in ("", "-", "None"))
    if not is_released:
        return {
            "is_released": False,
            "outcome": "pending",
            "surprise": "pending",
            "actual_summary": None,
        }

    act_num = _extract_first_number(actual)
    fcst_num = _extract_first_number(forecast)

    surprise = "inline"
    if act_num is not None and fcst_num is not None:
        diff = act_num - fcst_num
        tol = max(0.05, abs(fcst_num) * 0.015)
        if diff > tol:
            surprise = "higher"
        elif diff < -tol:
            surprise = "lower"
        else:
            surprise = "inline"

    # 카테고리별 매크로 결과 정규화
    outcome = "goldilocks_bull"
    if cat == "KR_EXPORT":
        if surprise == "lower" or impact == "bear" or any(w in comment for w in ["부진", "감소", "적자", "하회"]):
            outcome = "growth_weak"
        else:
            outcome = "growth_strong"
    elif cat == "US_ISM_MFG":
        if surprise == "lower" or impact == "bear" or any(w in comment for w in ["위축", "부진", "둔화", "쇼크"]):
            outcome = "growth_weak"
        elif act_num is not None and act_num >= 55.0 and surprise == "higher":
            outcome = "rate_pressure"
        else:
            outcome = "growth_strong"
    elif cat == "US_ISM_SVC":
        if surprise == "lower" or impact == "bear" or any(w in comment for w in ["부진", "침체", "하회"]):
            outcome = "growth_weak"
        else:
            outcome = "growth_strong"
    elif cat == "US_LABOR":
        # 구인건수(JOLTs)/실업수당/임금은 적당히 식으면 금리 완화 호재, 과열이면 금리 압박
        ev_low = f"{ev.get('name', '')} {ev.get('raw_title', '')}".lower()
        if any(k in ev_low for k in ["jolts", "구인", "임금", "wage"]):
            if surprise == "higher" and impact == "bear":
                outcome = "rate_pressure"
            elif surprise == "lower" or "완화" in comment or "부합" in comment or impact == "bull":
                outcome = "rate_relief"
            else:
                outcome = "goldilocks_bull"
        else:
            if impact == "bear" or any(w in comment for w in ["급랭", "쇼크", "침체"]):
                outcome = "growth_weak"
            elif any(w in comment for w in ["과열", "매파"]):
                outcome = "rate_pressure"
            else:
                outcome = "goldilocks_bull"
    elif cat == "US_INFLATION":
        if surprise == "higher" or impact == "bear" or any(w in comment for w in ["상승", "과열", "재점화", "상회"]):
            outcome = "rate_pressure"
        else:
            outcome = "rate_relief"
    elif cat == "US_FED_RATE":
        if impact == "bear" or any(w in comment for w in ["매파", "인상", "긴축", "지연"]):
            outcome = "rate_pressure"
        else:
            outcome = "rate_relief"
    elif cat == "OIL_ENERGY":
        if any(w in comment for w in ["재고 깜짝 증가", "유가 하향", "공급 넉넉", "하락"]) or (surprise == "higher" and "재고" in str(ev.get("name", ""))):
            outcome = "oil_drop"
        elif impact == "bear" or any(w in comment for w in ["급등", "감산", "쇼크"]):
            outcome = "oil_spike"
        else:
            outcome = "oil_drop"
    elif cat == "KR_INFLATION_RATE":
        if impact == "bear":
            outcome = "rate_pressure"
        elif any(w in comment for w in ["안정", "완화", "흑자", "순매수", "예산"]):
            outcome = "rate_relief"
        else:
            outcome = "goldilocks_bull"
    else:
        if impact == "bear":
            outcome = "growth_weak"
        else:
            outcome = "goldilocks_bull"

    return {
        "is_released": True,
        "outcome": outcome,
        "surprise": surprise,
        "actual_summary": str(actual).strip(),
    }


def _load_cached_trigger_hints() -> Dict[str, str]:
    """기존 stock_triggers_cache.json에서 종목별 업종/리스크 힌트 텍스트를 1ms 내 로드 (외부 호출 없음)"""
    hints: Dict[str, str] = {}
    try:
        cache_path = os.path.join(os.path.dirname(__file__), "stock_triggers_cache.json")
        if os.path.exists(cache_path):
            import json
            with open(cache_path, "r", encoding="utf-8") as f:
                raw = json.load(f)
            if isinstance(raw, dict):
                for code, info in raw.items():
                    if isinstance(info, dict):
                        txt = " ".join([
                            str(info.get("overseas_chain_badge") or ""),
                            str(info.get("direct_hit_one_liner") or ""),
                            str(info.get("rise_chain_badge") or ""),
                            str(info.get("rise_one_liner") or ""),
                        ])
                        hints[str(code).strip().upper()] = txt
    except Exception:
        pass
    return hints


def classify_stock_sector(symbol: str, name: str, hint_text: str = "") -> Tuple[str, Dict[str, Any]]:
    clean_sym = re.sub(r"\.(KS|KQ|O)$", "", str(symbol or "").strip(), flags=re.IGNORECASE)
    combined = f"{clean_sym} {name} {hint_text}".lower()

    # 1순위: 정확한 종목코드/티커 매칭
    sym_low = clean_sym.lower()
    for sec_id, prof in SECTOR_PROFILES.items():
        if sym_low and sym_low in prof["keywords"]:
            return sec_id, prof

    # 2순위: 종목명 키워드 매칭
    name_low = str(name or "").lower()
    for sec_id, prof in SECTOR_PROFILES.items():
        for kw in prof["keywords"]:
            if len(kw) >= 2 and kw in name_low:
                return sec_id, prof

    # 3순위: 캐시된 사업/리스크 힌트 텍스트 매칭
    if hint_text:
        for sec_id, prof in SECTOR_PROFILES.items():
            for kw in prof["keywords"]:
                if len(kw) >= 2 and kw in combined:
                    return sec_id, prof

    # 미국 주식 vs 한국 주식 기본 프로파일
    is_us = bool(re.match(r"^[A-Za-z]{1,6}$", clean_sym))
    if is_us:
        return "general_us", {
            "label": "미국 상장주",
            "icon": "🇺🇸",
            "focus_keywords": ["미국", "빅테크", "나스닥", "성장주"],
        }
    return "general_kr", {
        "label": "국내 상장주",
        "icon": "🇰🇷",
        "focus_keywords": ["대형주", "수출", "우량주"],
    }


def _score_event_for_sector(
    sec_id: str,
    stock_name: str,
    cat: str,
    ev: Dict[str, Any],
    ev_eval: Dict[str, Any],
) -> Dict[str, Any]:
    """
    특정 경제지표 1건이 특정 업종의 관심종목에 미치는 호재/악재 점수와
    초보자 눈높이 인과관계 설명(발표 완료 시 결과 해석, 발표 전 시 IF-THEN 시나리오)을 생성합니다.
    """
    ev_name = str(ev.get("name") or "경제지표").strip()
    is_released = ev_eval["is_released"]
    outcome = ev_eval["outcome"]
    actual_str = ev_eval.get("actual_summary") or ""
    forecast_str = str(ev.get("forecast") or ev.get("consensus") or "시장 예상치")

    # 업종 그룹 특성 태그
    is_export_cycle = sec_id in ("semi_ai", "shipbuilding", "auto", "defense", "nuclear_power", "chemical_steel")
    is_rate_sensitive_growth = sec_id in ("bio_health", "battery_ev", "internet_platform", "robot_tech", "semi_ai", "general_us")
    is_energy_cost_sensitive = sec_id in ("airline_shipping", "cosmetic_consumer", "chemical_steel")
    is_consumer_domestic = sec_id in ("casino_travel", "cosmetic_consumer")
    is_finance = sec_id == "finance_value"

    # 기본값
    sensitivity = 1  # 1: 간접, 2: 높음, 3: 직격
    score = 0
    verdict = "NEUTRAL"  # BULL / NEUTRAL / BEAR
    reason = ""
    if_high = ""
    if_low = ""

    # ── 1) 한국 수출·무역수지 ──
    if cat == "KR_EXPORT":
        if sec_id in ("semi_ai", "shipbuilding", "auto"):
            sensitivity = 3
            if is_released:
                if outcome == "growth_strong":
                    score, verdict = 34, "BULL"
                    reason = f"한국 수출이 잘 나왔다({actual_str})는 소식 덕분에 {stock_name} 같은 수출 기업 실적 기대와 외국인 매수가 붙는 직접 호재입니다."
                else:
                    score, verdict = -30, "BEAR"
                    reason = f"한국 수출이 부진해({actual_str}) 수출 기업 실적 걱정으로 주식을 파는 물량이 나올 수 있는 악재입니다."
            else:
                score, verdict = 10, "BULL"
                if_high = "수출이 예상보다 잘 나오면 → 외국인이 주식을 사러 들어오는 직접 호재!"
                if_low = "수출이 예상보다 부진하면 → 실적 걱정으로 주가가 잠깐 내려갈 수 있어 조심"
                reason = f"{stock_name} 매출과 바로 연결되는 수출 성적표입니다. 숫자가 잘 나오면 바로 힘이 붙습니다."
        elif sec_id in ("nuclear_power", "defense", "cosmetic_consumer", "chemical_steel", "airline_shipping"):
            sensitivity = 2
            if is_released:
                if outcome == "growth_strong":
                    score, verdict = 20, "BULL"
                    reason = f"한국 수출이 잘 나와({actual_str}) 환율이 안정되고, 외국인이 한국 주식을 편하게 살 수 있는 긍정적인 흐름입니다."
                else:
                    score, verdict = -16, "BEAR"
                    reason = f"수출이 주춤하면({actual_str}) 환율이 오르고 외국인이 한국 주식을 팔 수 있어 조심해야 합니다."
            else:
                score, verdict = 5, "NEUTRAL"
                if_high = "수출이 잘 나오면 → 환율이 안정되고 외국인이 주식을 사러 들어와 호재"
                if_low = "수출이 부진하면 → 환율이 올라 주가가 위아래로 출렁일 수 있어 조심"
                reason = "한국 수출이 잘 나와야 환율이 안정되고 외국인 자금도 잘 들어옵니다."
        else:
            sensitivity = 1
            if is_released:
                if outcome == "growth_strong":
                    score, verdict = 10, "BULL"
                    reason = f"국내 수출이 잘 나와({actual_str}) 한국 증시 전체 분위기와 환율이 안정되는 잔잔한 호재입니다."
                else:
                    score, verdict = -8, "NEUTRAL"
                    reason = f"수출이 부진하면 한국 증시 전체가 눈치를 볼 수 있지만, {stock_name}에 직접 타격은 크지 않습니다."
            else:
                score, verdict = 0, "NEUTRAL"
                if_high = "수출이 잘 나오면 → 한국 증시 전체 분위기가 밝아짐"
                if_low = "수출이 부진하면 → 시장 전체가 눈치 보며 쉬어갈 수 있음"
                reason = "업종에 직접 걸리는 지표는 아니지만, 한국 증시 전체 분위기에 살짝 영향을 줍니다."

    # ── 2) 미국 ISM 제조업 PMI · 공장주문 · 건설지출 ──
    elif cat == "US_ISM_MFG":
        if sec_id in ("nuclear_power", "shipbuilding", "semi_ai", "auto", "defense", "chemical_steel"):
            sensitivity = 3
            if is_released:
                if outcome == "growth_strong":
                    score, verdict = 32, "BULL"
                    reason = f"미국 공장 경기가 살아나고 있어({actual_str}) 전 세계 주문·수출이 늘어날 기대가 커진 {stock_name} 강한 호재입니다."
                elif outcome == "rate_pressure":
                    score, verdict = 8, "NEUTRAL"
                    reason = f"미국 공장 경기가 예상보다 세서 일감 기대는 좋지만, 금리가 오를 걱정도 함께 나와 호재·악재가 반반입니다."
                else:
                    score, verdict = -28, "BEAR"
                    reason = f"미국 공장 경기가 식고 있어({actual_str}) 해외 주문이 줄어들까 걱정되는 단기 악재입니다."
            else:
                score, verdict = 12, "BULL"
                if_high = "예상보다 높게 나오면 → 전 세계 공장 주문·수출 기대감으로 강한 호재!"
                if_low = "예상보다 낮게 꺾이면 → 경기 둔화 걱정으로 수출·제조주 잠깐 하락 주의"
                reason = f"오늘 밤 발표되는 미국 공장 경기 지표는 {stock_name} 주문·수출과 바로 연결되는 핵심 일정입니다."
        elif sec_id in ("bio_health", "battery_ev", "internet_platform", "robot_tech"):
            sensitivity = 2
            if is_released:
                if outcome == "rate_pressure":
                    score, verdict = -22, "BEAR"
                    reason = f"미국 공장이 너무 뜨거워({actual_str}) 금리 인하가 늦어질 수 있어, 이자에 민감한 {stock_name}에 단기 부담입니다."
                elif outcome == "growth_strong":
                    score, verdict = 14, "BULL"
                    reason = f"미국 경기가 과열 없이 적당히 바닥을 다지고 살아나({actual_str}) 증시 전체에 온기가 도는 좋은 신호입니다."
                else:
                    score, verdict = -6, "NEUTRAL"
                    reason = f"공장 경기가 식으면 경기 걱정은 되지만, 반대로 금리가 내려갈 기대도 생겨 영향이 반반입니다."
            else:
                score, verdict = 0, "NEUTRAL"
                if_high = "숫자가 너무 높게 나오면 → 미국 금리가 올라 성장주·바이오가 잠깐 눌릴 수 있어 조심"
                if_low = "예상대로 무난하게 나오면 → 금리 걱정 없이 주가가 오르기 딱 좋은 분위기(호재)"
                reason = f"숫자가 너무 뜨거우면 금리가 올라 {stock_name} 주가가 흔들릴 수 있으니 발표 숫자를 보고 움직이는 게 좋습니다."
        elif sec_id == "casino_travel":
            sensitivity = 1
            if is_released:
                if outcome == "growth_strong":
                    score, verdict = 8, "BULL"
                    reason = f"카지노·여행 장사와 직접 상관은 적지만, 미국 경기가 안정돼 환율이 차분해지는 잔잔한 호재입니다."
                else:
                    score, verdict = -6, "NEUTRAL"
                    reason = "직접 매출 영향은 작고, 발표 후 달러·엔화 환율이 크게 출렁이는지만 확인하면 됩니다."
            else:
                score, verdict = 0, "NEUTRAL"
                if_high = "적당히 좋게 나오면 증시 안심(약한 호재), 너무 뜨거워 환율이 뛰면 외국인이 잠깐 팔 수 있어 조심"
                if_low = "예상보다 낮게 나오면 환율이 출렁이는지만 체크 (카지노 본업 직접 영향은 작음)"
                reason = f"{stock_name} 장사 자체보다 발표 직후 달러·엔화 환율이 어떻게 움직이는지가 더 중요합니다."
        else:
            sensitivity = 2
            if is_released:
                score = 16 if outcome == "growth_strong" else (-14 if outcome == "growth_weak" else 4)
                verdict = "BULL" if score > 0 else ("BEAR" if score < 0 else "NEUTRAL")
                reason = f"미국 공장 경기({actual_str})가 전 세계 경기 체력을 보여주며 오늘 증시 방향에 영향을 줍니다."
            else:
                score, verdict = 4, "NEUTRAL"
                if_high = "예상대로~살짝 높게 나오면 → 경기가 잘 버틴다는 안심 신호(호재)"
                if_low = "예상보다 크게 낮게 나오면 → 경기 걱정으로 주가가 출렁일 수 있어 조심"
                reason = "전 세계 경기가 튼튼한지 확인하는 지표로, 예상치와 비슷하게 무난히 나오는지가 핵심입니다."

    # ── 3) 미국 고용·JOLTs·ADP·비농업고용(NFP)·실업수당 ──
    elif cat == "US_LABOR":
        if is_rate_sensitive_growth:
            sensitivity = 3
            if is_released:
                if outcome in ("rate_relief", "goldilocks_bull"):
                    score, verdict = 30, "BULL"
                    reason = f"미국 일자리 과열이 진정되어({actual_str}) 미국이 금리를 내려줄 기대가 커졌습니다! 금리에 민감한 {stock_name}에 확실한 호재입니다."
                elif outcome == "rate_pressure":
                    score, verdict = -30, "BEAR"
                    reason = f"미국 일자리가 너무 뜨거워({actual_str}) 금리 인하가 미뤄질 걱정이 커졌습니다. 금리에 민감한 {stock_name}에 악재입니다."
                else:
                    score, verdict = -18, "BEAR"
                    reason = f"미국 일자리가 갑자기 확 식어({actual_str}) 경기 침체 공포로 주식을 던지는 사람이 나올 수 있어 조심해야 합니다."
            else:
                score, verdict = 4, "NEUTRAL"
                if_high = "일자리가 예상보다 너무 많으면 → 금리를 못 내릴까 봐 걱정돼 성장주가 잠깐 떨어질 수 있음(주의)"
                if_low = "예상대로 적당히 식으면 → 금리가 내려갈 기대감이 커져 강한 호재!"
                reason = f"미국 금리 방향을 결정하는 핵심 일자리 지표라 {stock_name} 주가가 발표 직후 가장 크게 반응합니다."
        elif is_finance:
            sensitivity = 2
            if is_released:
                if outcome in ("goldilocks_bull", "rate_pressure"):
                    score, verdict = 18, "BULL"
                    reason = f"일자리가 탄탄해({actual_str}) 대출 떼일 걱정이 적고 은행 이자 수익도 잘 지켜지는 좋은 흐름입니다."
                elif outcome == "growth_weak":
                    score, verdict = -20, "BEAR"
                    reason = f"일자리가 확 줄면 경기 침체와 금리 급락 걱정으로 은행 이자 수익이 줄어들 수 있어 주의하세요."
                else:
                    score, verdict = 6, "NEUTRAL"
                    reason = f"일자리가 무난하게 차분해져 은행·금융주엔 큰 흔들림 없는 중립 흐름입니다."
            else:
                score, verdict = 2, "NEUTRAL"
                if_high = "일자리가 탄탄하면 → 금리가 버텨주고 대출 부실 걱정이 줄어 은행주에 유리"
                if_low = "일자리가 갑자기 확 줄면 → 금리 급락 걱정으로 은행주가 잠깐 약해질 수 있음"
                reason = "은행·금융주는 일자리가 갑자기 무너지는 경기 침체만 아니면 안정적입니다."
        else:
            sensitivity = 2
            if is_released:
                if outcome in ("goldilocks_bull", "rate_relief"):
                    score, verdict = 18, "BULL"
                    reason = f"미국 일자리({actual_str})가 뜨겁지도 차갑지도 않은 딱 좋은 상태라 환율이 안정되고 외국인이 사기 좋은 호재입니다."
                elif outcome == "rate_pressure":
                    score, verdict = -14, "BEAR"
                    reason = f"일자리가 너무 뜨거워 환율이 오르면, 외국인이 한국 주식을 잠깐 팔고 나갈 수 있어 조심해야 합니다."
                else:
                    score, verdict = -16, "BEAR"
                    reason = f"일자리가 크게 줄어 경기 침체 걱정이 커지면 한국 증시도 함께 흔들릴 수 있습니다."
            else:
                score, verdict = 2, "NEUTRAL"
                if_high = "일자리가 너무 많으면 → 금리 걱정으로 환율이 올라 외국인이 한국 주식을 잠깐 팔 수 있어 조심!"
                if_low = "일자리가 예상대로 적당히 식으면 → 환율이 안정되고 외국인이 주식을 사러 들어오는 호재!"
                reason = "발표 결과에 따라 환율과 외국인 매수·매도가 갈리는 중요한 일정입니다."

    # ── 4) 미국 물가(CPI · PPI · PCE) & 연준(FOMC) ──
    elif cat in ("US_INFLATION", "US_FED_RATE"):
        if is_rate_sensitive_growth:
            sensitivity = 3
            if is_released:
                if outcome in ("rate_relief", "goldilocks_bull"):
                    score, verdict = 36, "BULL"
                    reason = f"물가가 잡히고 금리가 내려갈 신호({actual_str})가 확인되어 {stock_name} 같은 성장주·기술주에 최고급 호재입니다!"
                else:
                    score, verdict = -34, "BEAR"
                    reason = f"물가가 안 잡히고 금리 부담이 커져({actual_str}) 이자에 민감한 성장주가 직격탄을 맞기 쉬운 악재입니다."
            else:
                score, verdict = -4, "NEUTRAL"
                if_high = "물가가 높게 나오거나 금리에 깐깐한 발언 시 → 미국 금리가 튀어 성장주 급락 주의!"
                if_low = "물가가 낮게 나오거나 금리 인하 기대 발언 시 → 이자 부담이 줄어 강한 반등 호재!"
                reason = f"{stock_name} 주가가 위아래로 가장 크게 움직이는 빅이벤트입니다. 발표 전 몰빵 금지!"
        elif is_finance:
            sensitivity = 2
            if is_released:
                score = 12 if outcome in ("goldilocks_bull", "rate_pressure") else 4
                verdict = "BULL" if score >= 12 else "NEUTRAL"
                reason = f"금리가 급락하지 않고 차분하게 움직이면 은행 이자 수익과 배당 매력은 든든하게 지켜집니다."
            else:
                score, verdict = 0, "NEUTRAL"
                if_high = "금리가 높게 유지되면 → 은행 이자 수익이 잘 지켜져 상대적으로 유리"
                if_low = "금리가 갑자기 확 내려가면 → 은행 이자 마진이 줄까 봐 잠깐 쉬어갈 수 있음"
                reason = "물가·금리 발표 날에는 성장주가 흔들려도 은행주는 비교적 든든하게 버티는 편입니다."
        else:
            sensitivity = 2
            if is_released:
                if outcome in ("rate_relief", "goldilocks_bull"):
                    score, verdict = 22, "BULL"
                    reason = f"물가·금리 걱정이 덜어져({actual_str}) 환율이 내려가고 외국인이 한국 주식을 사러 들어오는 호재입니다."
                else:
                    score, verdict = -22, "BEAR"
                    reason = f"물가·금리 걱정({actual_str})으로 환율이 오르면 외국인이 한국 주식을 팔고 나갈 수 있어 조심해야 합니다."
            else:
                score, verdict = -2, "NEUTRAL"
                if_high = "물가가 높게 나오면 → 환율이 뛰면서 외국인이 주식을 팔 수 있어 조심!"
                if_low = "물가가 안정되면 → 환율이 내려가고 외국인이 주식을 사러 들어오는 호재!"
                reason = "환율과 외국인이 주식을 살지 팔지를 좌우하는 핵심 이벤트입니다."

    # ── 5) 미국 소비·서비스 PMI · 소매판매 ──
    elif cat == "US_ISM_SVC":
        if sec_id in ("cosmetic_consumer", "auto", "semi_ai", "internet_platform", "casino_travel", "general_us"):
            sensitivity = 3 if sec_id in ("cosmetic_consumer", "auto", "internet_platform") else 2
            if is_released:
                if outcome == "growth_strong":
                    score, verdict = 28, "BULL"
                    reason = f"미국 사람들이 지갑을 잘 열고 있어({actual_str}) 미국 수출·소비 관련주({stock_name}) 실적 기대가 커지는 호재입니다."
                else:
                    score, verdict = -24, "BEAR"
                    reason = f"미국 소비가 줄어들어({actual_str}) 물건이 덜 팔릴까 걱정되는 단기 악재입니다."
            else:
                score, verdict = 8, "BULL"
                if_high = "미국 소비가 탄탄하게 나오면 → 매출·수출이 늘어날 기대감으로 호재!"
                if_low = "소비가 갑자기 꺾이면 → 경기 침체 걱정으로 주가가 내려갈 수 있어 조심"
                reason = f"미국 소비가 활발해야 {stock_name} 물건도 잘 팔리고 주가도 힘을 받습니다."
        else:
            sensitivity = 1
            if is_released:
                score = 12 if outcome == "growth_strong" else -10
                verdict = "BULL" if score > 0 else "BEAR"
                reason = f"미국 소비·서비스 경기({actual_str})가 경기 침체 걱정을 덜어주며 시장 분위기를 받쳐줍니다."
            else:
                score, verdict = 2, "NEUTRAL"
                if_high = "예상대로~살짝 높게 나오면 → 미국 경기가 튼튼하다는 안심 신호(호재)"
                if_low = "예상보다 낮게 나오면 → 경기 침체 걱정으로 시장 전체가 눈치 보기"
                reason = "미국 경제의 70%를 차지하는 소비 체력을 확인하는 지표입니다."

    # ── 6) 원유재고 · 국제유가 ──
    elif cat == "OIL_ENERGY":
        if is_energy_cost_sensitive:
            sensitivity = 3
            if is_released:
                if outcome == "oil_drop":
                    score, verdict = 32, "BULL"
                    reason = f"기름 공급이 넉넉해 유가가 안정({actual_str})되면서 연료·원자재 비용이 확 줄어드는 직격 호재입니다!"
                else:
                    score, verdict = -32, "BEAR"
                    reason = f"기름값이 오를 조짐({actual_str})이라 연료·원자재 비용이 커져 이익이 깎이는 직격 악재입니다."
            else:
                score, verdict = 0, "NEUTRAL"
                if_high = "기름값이 급등하면 → 원가 부담이 확 커져 직격 악재 조심!"
                if_low = "기름값이 내려가면 → 원가가 아껴져 이익이 늘어나는 호재!"
                reason = f"{stock_name}{_eun_neun(stock_name)} 기름값·원자재 가격에 따라 남는 돈이 바로 달라지는 업종입니다."
        elif sec_id in ("shipbuilding", "battery_ev"):
            sensitivity = 2
            if is_released:
                if outcome == "oil_spike":
                    score, verdict = 18, "BULL"
                    reason = f"기름값이 비싸지면 친환경 선박·전기차로 바꾸려는 수요가 늘어나 상대적으로 호재입니다."
                else:
                    score, verdict = -8, "NEUTRAL"
                    reason = f"기름값이 내려가 단기 매력은 살짝 줄지만, 물가가 안정되는 좋은 점도 있어 반반(중립)입니다."
            else:
                score, verdict = 0, "NEUTRAL"
                if_high = "기름값이 오르면 → 친환경 선박·전기차 매력이 커져 상대적으로 유리"
                if_low = "기름값이 내리면 → 물가 안정은 좋지만 친환경 전환 속도는 살짝 느려짐"
                reason = "기름값 방향에 따라 친환경 수요와 물가 안정 효과가 서로 엇갈립니다."
        else:
            sensitivity = 1
            if is_released:
                score = 12 if outcome == "oil_drop" else -12
                verdict = "BULL" if score > 0 else "BEAR"
                reason = f"기름값이 안정되면({actual_str}) 물가 걱정이 줄어 주식시장 전체에 좋은 소식입니다." if score > 0 else f"기름값이 오르면({actual_str}) 물가 걱정이 커져 주식시장 전체에 부담입니다."
            else:
                score, verdict = 0, "NEUTRAL"
                if_high = "기름값이 급등하면 → 물가가 다시 오를까 봐 증시 전체에 부담"
                if_low = "기름값이 내려가면 → 물가 안정·금리 인하 기대감으로 호재"
                reason = "기름값이 물가와 금리 심리를 통해 간접적으로 영향을 줍니다."

    # ── 7) 한국 물가 · 금통위 · 정책 · 기타 ──
    else:
        sensitivity = 2 if sec_id in ("nuclear_power", "semi_ai", "finance_value", "general_kr") else 1
        if is_released:
            if outcome in ("rate_relief", "goldilocks_bull", "growth_strong"):
                score, verdict = 18 if sensitivity >= 2 else 10, "BULL"
                reason = f"발표된 지표({actual_str})가 예상대로 안정적으로 나와 외국인 자금과 투자 분위기에 좋은 소식입니다."
            else:
                score, verdict = -16 if sensitivity >= 2 else -8, "BEAR"
                reason = f"지표 결과({actual_str})가 다소 아쉬워 주가가 잠깐 흔들릴 수 있으니 조심해야 합니다."
        else:
            score, verdict = 4, "NEUTRAL"
            if_high = "예상보다 좋게 나오면 → 외국인이 한국 주식을 사러 들어올 기대감"
            if_low = "예상보다 아쉽게 나오면 → 장중 주가가 위아래로 출렁일 수 있어 조심"
            reason = f"발표 결과에 따라 한국 증시 분위기와 {stock_name} 주가 탄력이 달라집니다."

    meta = EVENT_CATEGORY_META.get(cat, {"short_label": "경제일정", "icon": "🗓️"})
    return {
        "event_name": ev_name,
        "country": ev.get("country", ""),
        "time": ev.get("time", ""),
        "category": cat,
        "category_label": meta["short_label"],
        "category_icon": meta["icon"],
        "is_released": is_released,
        "actual": actual_str if is_released else None,
        "forecast": forecast_str,
        "sensitivity": sensitivity,
        "score": score,
        "verdict": verdict,
        "verdict_label": "호재" if verdict == "BULL" else ("주의" if verdict == "BEAR" else "중립/확인"),
        "reason": reason,
        "if_high": if_high,
        "if_low": if_low,
    }


def analyze_watchlist_vs_calendar(
    watchlist_items: List[Dict[str, Any]],
    calendar_day: Dict[str, Any],
) -> Dict[str, Any]:
    """
    오늘(또는 선택 요일)의 경제일정과 대표님 관심종목 리스트를 교차 분석하여
    종목별 호재/중립/주의 판정, 점수, 지표별 상세 인과관계, 실전 행동 요령을 반환합니다.
    """
    try:
        from stock_names import STOCK_MAP
        code_to_name = {str(v).strip(): str(k).strip() for k, v in STOCK_MAP.items()}
    except Exception:
        STOCK_MAP = {}
        code_to_name = {}

    trigger_hints = _load_cached_trigger_hints()

    events: List[Dict[str, Any]] = list(calendar_day.get("events") or [])
    focus_sectors: List[str] = [str(s) for s in (calendar_day.get("focus_sectors") or []) if s]
    focus_joined = " ".join(focus_sectors).lower()
    active_scenario = str(calendar_day.get("active_scenario") or "pending").lower()
    day_label = str(calendar_day.get("day_name") or "오늘").strip()
    date_str = str(calendar_day.get("date_str") or "").strip()

    # 이벤트 분류 및 방향성 사전 평가 (종목 수와 무관하게 1회만 계산)
    prepared_events: List[Tuple[Dict[str, Any], str, Dict[str, Any]]] = []
    for ev in events[:5]:
        cat = classify_event_category(ev)
        ev_eval = evaluate_event_direction(ev, cat)
        prepared_events.append((ev, cat, ev_eval))

    released_cnt = sum(1 for _, _, e_eval in prepared_events if e_eval["is_released"])
    pending_cnt = len(prepared_events) - released_cnt

    # 종목 중복 제거 및 정규화
    seen_syms = set()
    normalized_stocks: List[Dict[str, Any]] = []
    for raw in watchlist_items or []:
        if isinstance(raw, str):
            raw_sym = raw.strip()
            raw_name = ""
            extra = {}
        elif isinstance(raw, dict):
            raw_sym = str(raw.get("symbol") or raw.get("stock_code") or raw.get("code") or raw.get("name") or "").strip()
            raw_name = str(raw.get("name") or raw.get("stock_name") or "").strip()
            extra = raw
        else:
            continue

        if not raw_sym and not raw_name:
            continue

        # 한글 종목명만 입력된 경우 STOCK_MAP에서 코드 역조회
        clean_sym = re.sub(r"\.(KS|KQ|O)$", "", raw_sym, flags=re.IGNORECASE).strip()
        if clean_sym in STOCK_MAP:
            raw_name = raw_name or clean_sym
            clean_sym = STOCK_MAP[clean_sym]
        elif raw_name in STOCK_MAP and not re.match(r"^\d{6}$", clean_sym):
            clean_sym = STOCK_MAP[raw_name]

        key = clean_sym.upper()
        if not key or key in seen_syms:
            continue
        seen_syms.add(key)

        resolved_name = raw_name
        if not resolved_name or resolved_name.upper() == key or re.match(r"^\d{6}(\.(KS|KQ))?$", resolved_name, re.I):
            resolved_name = code_to_name.get(clean_sym) or US_NAME_MAP.get(key) or clean_sym

        normalized_stocks.append({
            "symbol": clean_sym,
            "raw_symbol": raw_sym,
            "name": resolved_name,
            "is_custom": bool(extra.get("is_custom", False)),
            "added_price": extra.get("added_price"),
            "quantity": extra.get("quantity"),
        })

    items_out: List[Dict[str, Any]] = []
    for st in normalized_stocks[:20]:
        sym = st["symbol"]
        name = st["name"]
        hint = trigger_hints.get(sym.upper(), "")
        sec_id, sec_prof = classify_stock_sector(sym, name, hint)

        # 오늘 집중 수혜 섹터 직접 일치 여부
        sec_focus_kws = sec_prof.get("focus_keywords") or []
        matched_focus_sectors = [
            fs for fs in focus_sectors
            if any(kw in fs.lower() for kw in sec_focus_kws)
        ]
        is_focus_match = len(matched_focus_sectors) > 0

        event_impacts: List[Dict[str, Any]] = []
        weighted_sum = 0.0
        max_abs_sens = 1

        for ev, cat, ev_eval in prepared_events:
            ei = _score_event_for_sector(sec_id, name, cat, ev, ev_eval)
            event_impacts.append(ei)
            # 이미 발표된 지표는 1.35배 가중, 민감도 높은 지표일수록 더 큰 영향
            rel_weight = 1.35 if ei["is_released"] else 0.75
            weighted_sum += ei["score"] * rel_weight
            if ei["sensitivity"] > max_abs_sens:
                max_abs_sens = ei["sensitivity"]

        # 오늘 집중 수혜 섹터 일치 보너스 (긍정 시나리오일 때 더 큼)
        focus_bonus = 0
        if is_focus_match:
            if active_scenario == "bear":
                focus_bonus = 6
            else:
                focus_bonus = 18
        total_score = int(max(-100, min(100, round(weighted_sum + focus_bonus))))

        # 최종 신호등 판정
        if total_score >= 22:
            verdict = "BULL"
            verdict_badge = "🟢 호재 우세" if released_cnt > 0 else "🟢 호재 기대"
            verdict_short = "호재"
        elif total_score <= -16:
            verdict = "BEAR"
            verdict_badge = "🔴 악재 주의" if released_cnt > 0 else "🔴 변동성 주의"
            verdict_short = "주의"
        else:
            verdict = "MIXED"
            verdict_badge = "🟡 중립 · 발표 확인" if pending_cnt > 0 else "🟡 영향 제한적 (중립)"
            verdict_short = "중립"

        # 핵심 태그 생성
        impact_tags: List[str] = []
        if is_focus_match:
            impact_tags.append(f"⭐ 오늘 집중 수혜 업종({matched_focus_sectors[0]})")
        if max_abs_sens >= 3:
            impact_tags.append("🎯 오늘 지표에 바로 영향")
        elif max_abs_sens == 2:
            impact_tags.append("🔄 환율·외국인 자금 영향")
        else:
            impact_tags.append("🛡️ 오늘 일정 영향 적음")

        # 대표님 1초 쉬운 한줄 요약 생성
        # 가장 영향력이 큰 지표 1~2개를 꼽아 자연스럽게 서술
        sorted_eis = sorted(event_impacts, key=lambda x: (-x["sensitivity"], -abs(x["score"])))
        top_ei = sorted_eis[0] if sorted_eis else None
        pending_high_eis = [x for x in sorted_eis if not x["is_released"] and x["sensitivity"] >= 2]

        if verdict == "BULL":
            if is_focus_match and top_ei:
                one_liner = (
                    f"오늘 주목받는 업종({matched_focus_sectors[0]})에 딱 해당합니다! "
                    f"[{top_ei['category_label']}] 흐름까지 도와주어 {name}에 좋은 호재 구간입니다."
                )
            elif top_ei:
                one_liner = top_ei["reason"]
            else:
                one_liner = f"오늘 경제일정 전체 분위기가 {name}({sec_prof['label']})에 좋은 쪽으로 작용합니다."
        elif verdict == "BEAR":
            if top_ei:
                one_liner = top_ei["reason"]
            else:
                one_liner = f"오늘 경제일정 발표 전후로 {name}({sec_prof['label']}) 주가가 흔들리며 파는 물량이 나올 수 있어 조심해야 합니다."
        else:
            if pending_high_eis:
                pe = pending_high_eis[0]
                t_txt = f"({pe['time']})" if pe.get("time") else ""
                one_liner = (
                    f"{name}{_eun_neun(name)} 오늘 예정된 [{pe['event_name']}{t_txt}] 결과에 따라 호재/악재가 갈립니다. "
                    f"발표 숫자를 보고 움직이는 게 안전합니다."
                )
            elif top_ei:
                one_liner = top_ei["reason"]
            else:
                one_liner = f"오늘 경제일정과 {name}({sec_prof['label']})의 직접 연결은 크지 않아, 주가 바닥 지지와 외국인·기관 매매를 보고 판단하면 됩니다."

        # 대표님 실전 행동 1줄 가이드
        if verdict == "BULL":
            if pending_cnt > 0:
                action_tip = "호재 쪽이 유리하지만, 남은 미국 지표 나오기 전에 급하게 따라 사지 마시고 · 바닥 다질 때 10만원 안에서 조금씩 나눠 사기"
            else:
                action_tip = "오늘 일정 호재 확인 완료! 급등할 때 따라 사지 마시고 주가가 잠깐 쉬어갈 때 10만원 안에서 나눠 사기 검토"
        elif verdict == "BEAR":
            action_tip = "섣부른 추가 매수·물타기 절대 금지! 지표 발표 후 바닥이 튼튼해질 때까지 기다리고 -3.5% 손절선 점검"
        else:
            if pending_high_eis:
                action_tip = f"{pending_high_eis[0]['event_name']} 나오기 전까지는 현금 들고 지켜보기 · 발표 후 방향이 정해지면 나눠 사기"
            else:
                action_tip = "오늘 경제일정 영향은 적습니다. 종목 자체의 바닥 지지력과 외국인·기관이 사는지 파는지를 보고 평소대로 대응하세요"

        items_out.append({
            "symbol": sym,
            "name": name,
            "is_custom": st["is_custom"],
            "sector_id": sec_id,
            "sector_label": sec_prof["label"],
            "sector_icon": sec_prof["icon"],
            "is_focus_match": is_focus_match,
            "matched_focus_sectors": matched_focus_sectors,
            "verdict": verdict,
            "verdict_badge": verdict_badge,
            "verdict_short": verdict_short,
            "impact_score": total_score,
            "sensitivity_level": "높음" if max_abs_sens >= 3 else ("보통" if max_abs_sens == 2 else "낮음"),
            "impact_tags": impact_tags,
            "one_liner": one_liner,
            "action_tip": action_tip,
            "event_impacts": sorted_eis,
            "added_price": st.get("added_price"),
            "quantity": st.get("quantity"),
        })

    # 정렬: 호재(점수 높은 순) -> 중립 -> 주의(위험한 순)
    order_map = {"BULL": 0, "MIXED": 1, "BEAR": 2}
    items_out.sort(key=lambda x: (order_map.get(x["verdict"], 1), -x["impact_score"]))

    bull_items = [x for x in items_out if x["verdict"] == "BULL"]
    mixed_items = [x for x in items_out if x["verdict"] == "MIXED"]
    bear_items = [x for x in items_out if x["verdict"] == "BEAR"]

    top_beneficiary = bull_items[0] if bull_items else None
    top_caution = sorted(bear_items, key=lambda x: x["impact_score"])[0] if bear_items else None

    if not items_out:
        overall_summary = "아직 등록된 관심종목이 없습니다. 아래에서 궁금한 종목을 바로 추가하거나 관심종목을 등록하시면 오늘 경제일정 호재·악재를 1초 만에 판독해 드립니다."
    elif len(bull_items) > len(bear_items) and top_beneficiary:
        overall_summary = (
            f"대표님 관심종목 {len(items_out)}개 중 {len(bull_items)}개가 오늘({day_label}) 경제일정의 호재(또는 기대) 구간입니다! "
            f"가장 궁합이 좋은 종목은 [{top_beneficiary['name']}]이며"
            + (f", [{top_caution['name']}]{_eun_neun(top_caution['name'])} 변동성 주의가 필요합니다." if top_caution else ", 치명적인 악재 직격 종목은 현재 없습니다.")
        )
    elif len(bear_items) > 0 and top_caution:
        overall_summary = (
            f"오늘({day_label}) 경제일정은 [{top_caution['name']}] 등 {len(bear_items)}개 관심종목이 크게 흔들릴 수 있어 주의가 필요합니다. "
            f"지표 나오기 전에 급하게 사거나 물타지 마시고, 바닥을 확인한 뒤 움직이세요."
        )
    else:
        overall_summary = (
            f"대표님 관심종목 {len(items_out)}개 대부분이 오늘({day_label}) 예정된 미국·한국 지표 결과에 따라 방향이 갈리는 확인 구간입니다. "
            f"각 종목 카드의 '높게 나오면 vs 낮게 나오면' 시나리오를 먼저 확인해 두세요."
        )

    return {
        "status": "success",
        "day_label": day_label,
        "date_str": date_str,
        "active_scenario": active_scenario,
        "scenario_status_badge": calendar_day.get("scenario_status_badge") or "",
        "focus_sectors": focus_sectors,
        "events_count": len(prepared_events),
        "released_count": released_cnt,
        "pending_count": pending_cnt,
        "events_overview": [
            {
                "name": ev.get("name", ""),
                "country": ev.get("country", ""),
                "time": ev.get("time", ""),
                "status": "released" if e_eval["is_released"] else "pending",
                "actual": e_eval.get("actual_summary"),
                "forecast": ev.get("forecast") or ev.get("consensus"),
                "category_label": EVENT_CATEGORY_META.get(cat, {}).get("short_label", "경제일정"),
                "category_icon": EVENT_CATEGORY_META.get(cat, {}).get("icon", "🗓️"),
            }
            for ev, cat, e_eval in prepared_events
        ],
        "summary": {
            "total": len(items_out),
            "bull_count": len(bull_items),
            "mixed_count": len(mixed_items),
            "bear_count": len(bear_items),
            "top_beneficiary": {"symbol": top_beneficiary["symbol"], "name": top_beneficiary["name"], "impact_score": top_beneficiary["impact_score"]} if top_beneficiary else None,
            "top_caution": {"symbol": top_caution["symbol"], "name": top_caution["name"], "impact_score": top_caution["impact_score"]} if top_caution else None,
            "overall_summary": overall_summary,
        },
        "items": items_out,
    }

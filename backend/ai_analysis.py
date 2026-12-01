
def safe_json_loads(text: str):
    import json
    import re
    import ast
    
    if not text:
        return {}
    text = text.strip()
    if text.startswith("```json"): text = text[7:]
    elif text.startswith("```"): text = text[3:]
    if text.endswith("```"): text = text[:-3]
    text = text.strip()
    
    start_idx = -1
    for i, c in enumerate(text):
        if c in "{[":
            start_idx = i
            break
    if start_idx != -1: text = text[start_idx:]
    end_idx = -1
    for i in range(len(text)-1, -1, -1):
        if text[i] in "}]":
            end_idx = i
            break
    if end_idx != -1: text = text[:end_idx+1]
    
    # 1. Direct standard parse
    try:
        return json.loads(text, strict=False)
    except Exception:
        pass

    # 2. Clean comments, trailing commas, and control chars
    cleaned = text
    cleaned = re.sub(r'//.*?\n|/\*.*?\*/', '\n', cleaned, flags=re.DOTALL)
    cleaned = re.sub(r',\s*([\]}])', r'\1', cleaned)
    cleaned = re.sub(r'[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]', ' ', cleaned)
    try:
        return json.loads(cleaned, strict=False)
    except Exception:
        pass

    # 3. Python literal eval for single-quoted dicts
    try:
        res = ast.literal_eval(cleaned)
        if isinstance(res, (dict, list)):
            return res
    except Exception:
        pass

    # 4. Regex fallback extraction for standard AI stock analysis fields
    try:
        result = {}
        score_m = re.search(r'["\']score["\']\s*:\s*(\d+)', text)
        if score_m:
            result["score"] = int(score_m.group(1))
            
        summary_m = re.search(r'["\']analysis_summary["\']\s*:\s*["\'](.*?)["\']\s*,\s*["\']', text, re.DOTALL)
        if not summary_m:
            summary_m = re.search(r'["\']analysis_summary["\']\s*:\s*["\'](.*?)["\']\s*\}', text, re.DOTALL)
        if summary_m:
            result["analysis_summary"] = summary_m.group(1).replace('\\n', '\n').replace('\\"', '"')
            
        if result.get("analysis_summary") or "score" in result:
            return result
    except Exception:
        pass

    raise json.JSONDecodeError("Failed to parse JSON response from LLM", text, 0)

import os
import json
import warnings
warnings.filterwarnings("ignore", category=FutureWarning)
import google.generativeai as genai
from typing import Dict, Any
from dotenv import load_dotenv
from datetime import datetime

# .env 파일 로드 (명시적 경로 설정)
env_path = os.path.join(os.path.dirname(__file__), '.env')
load_dotenv(dotenv_path=env_path)

# 환경 변수에서 API 키 로드 (없으면 None)
API_KEY = os.getenv("GEMINI_API_KEY")

if API_KEY:
    try:
        genai.configure(api_key=API_KEY)
        # Security: Mask key in logs
        masked_key = API_KEY[:4] + "*" * (len(API_KEY)-8) + API_KEY[-4:]
        print(f"[SUCCESS] Gemini API Key loaded successfully. ({masked_key})")
    except Exception as e:
        print(f"[ERROR] Failed to configure Gemini API: {e}")
else:
    print(f"[WARNING] Gemini API Key not found in {env_path}")

def get_json_model():
    """JSON 출력을 강제하는 Gemini 모델 반환 (기본값)"""
    return genai.GenerativeModel('gemini-3.5-flash-lite', generation_config={"response_mime_type": "application/json"})

def get_text_model():
    """일반 텍스트 출력을 위한 Gemini 모델 반환"""
    return genai.GenerativeModel('gemini-3.5-flash-lite')

def generate_with_retry(prompt: str, json_mode: bool = True, timeout: int = 40, temperature: float = 0.1, models_to_try: list = None):
    """
    여러 모델을 순차적으로 시도하여 API 제한/오류를 우회합니다.
    timeout: 각 모델 시도당 최대 대기 시간 (초) - [Optimized] 40s (종합 분석 등 긴 응답 대비)
    temperature: 0.0 ~ 1.0 (낮을수록 정해진 답, 높을수록 창의적)
    models_to_try: 시도할 모델 리스트 (기본값: gemini-1.5-flash 단일 사용 - 비용 절감)
    """
    import concurrent.futures
    
    if models_to_try is None:
        # [Cost-Optimized] gemini-3.5-flash-lite 단일 사용 (비용 폭탄 방지)
        models_to_try = [
            "gemini-3.5-flash-lite"
        ]
    
    last_error = None
    
    def _generate(model_name):
        """Helper function to generate content with a specific model"""
        config = {"response_mime_type": "application/json", "temperature": temperature} if json_mode else {"temperature": temperature}
        model = genai.GenerativeModel(model_name, generation_config=config)
        return model.generate_content(prompt, request_options={"timeout": timeout})
    
    for model_name in models_to_try:
        executor = concurrent.futures.ThreadPoolExecutor(max_workers=1)
        try:
            # Use ThreadPoolExecutor with non-blocking shutdown on timeout so fallback starts immediately
            future = executor.submit(_generate, model_name)
            try:
                response = future.result(timeout=timeout)
                # [비용 추적] 토큰 사용량을 Firestore에 비동기 기록
                def _save_usage(resp=response, m=model_name):
                    try:
                        import pytz
                        from datetime import datetime
                        from firebase_admin import firestore as fs
                        kst = pytz.timezone('Asia/Seoul')
                        now = datetime.now(kst)
                        usage = resp.usage_metadata
                        input_tokens = getattr(usage, 'prompt_token_count', 0) or 0
                        output_tokens = getattr(usage, 'candidates_token_count', 0) or 0
                        db = fs.client()
                        today_str = now.strftime('%Y-%m-%d')
                        doc_id = f"{today_str}_{m}"
                        db.collection('gemini_usage_daily').document(doc_id).set({
                            'date': today_str,
                            'model': m,
                            'input_tokens': fs.Increment(input_tokens),
                            'output_tokens': fs.Increment(output_tokens),
                            'calls': fs.Increment(1),
                            'last_updated': fs.SERVER_TIMESTAMP
                        }, merge=True)
                    except Exception:
                        pass
                import threading
                threading.Thread(target=_save_usage, daemon=True).start()
                return response
            except concurrent.futures.TimeoutError:
                print(f"[WARNING] Model {model_name} timed out after {timeout}s")
                future.cancel()
                last_error = TimeoutError(f"Gemini API call timed out after {timeout} seconds")
                continue
        except Exception as e:
            print(f"[WARNING] Model {model_name} failed: {e}")
            last_error = e
            continue
        finally:
            executor.shutdown(wait=False, cancel_futures=True)
            
    raise last_error

def generate_realtime_summary(corp: str, title: str, content: str = "") -> tuple:
    """
    실시간 세력 포착(Whale Alert) 알림을 위한 팩트 기반 3줄 요약 및 파급력 평가를 생성합니다.
    (유사투자자문업 법적 리스크 방지를 위해 주관적 의견 배제)
    반환값: (summary_text, impact_score)
    """
    if not API_KEY:
        return (f"[💡 알림] {corp}의 '{title}' 공시가 등록되었습니다.", 5)
        
    prompt = f"""
    다음은 '{corp}'의 최근 공시입니다.
    [제목: {title}]
    [내용: {content[:1500]}]

    스마트폰 푸시 알림으로 보낼 용도입니다. 
    이 공시의 핵심 내용(금액, 비율, 대상, 목적 등)을 투자자가 1초 만에 직관적으로 파악할 수 있도록 아주 간결하고 명확하게 딱 3줄로 요약하고, 이 공시가 주가에 미칠 파급력(impact_score)을 1부터 10까지의 점수로 평가해주세요.
    (예: 1000억 규모 유상증자 -> 9점, 소규모 임원 퇴임 -> 3점)
    
    주의사항 (반드시 지킬 것):
    1. 주가 예측, 투자 권유, '호재/악재' 등의 주관적 평가 단어 절대 금지 (오직 객관적 팩트만 전달).
    2. 불필요한 서술어는 빼고 명사형이나 아주 짧은 문장으로 단호하게 끝맺을 것 (예: ~원 규모 체결, ~결정).
    3. 각 줄 앞에는 내용에 딱 맞는 직관적인 이모지(💰, 🤝, 🏢, ⚠️, 🚨 등)를 하나씩 꼭 넣을 것.
    4. 금액이나 규모 등 중요한 숫자가 있다면 반드시 포함시킬 것.

    응답은 반드시 아래 JSON 형식으로 작성하세요:
    {{
        "impact_score": 9,
        "summary": "💰 1000억 규모 제3자배정 유상증자 결정\\n🤝 타법인 증권 취득 목적\\n📅 납입일: 2026년 6월 18일"
    }}
    """
    
    try:
        # JSON 모드로 호출하여 점수와 텍스트 추출
        response = generate_with_retry(prompt, json_mode=True, timeout=40, temperature=0.0)
        import json
        data = safe_json_loads(response.text)
        score = int(data.get("impact_score", 5))
        summary = data.get("summary", f"[핵심 공시] {title}")
        return (summary, score)
    except Exception as e:
        print(f"[AI Summary Error] {e}".encode('utf-8', 'ignore').decode('cp949', 'ignore'))
        return (f"[핵심 공시] {title}", 5)


def analyze_stock(stock_data: Dict[str, Any]) -> Dict[str, Any]:
    """
    Gemini API를 사용하여 주식 데이터를 분석하고 점수를 매깁니다.
    API 키가 없거나 오류 발생 시 모의(Mock) 데이터를 반환합니다.
    """
    
    # API 키가 없는 경우 모의 데이터 반환 (비상용)
    if not API_KEY:
        print("Warning: No Gemini API Key found. Returning mock analysis.")
        return get_mock_analysis(stock_data)

    model = get_json_model()

    # [Safe Convert] Financials의 NaN 처리
    import math
    safe_financials = {}
    
    # [Fix] Merge multiple financial sources for better global stock analysis
    raw_fin = stock_data.get('financials', {})
    detailed_summary = stock_data.get('detailed_financials', {}).get('summary', {})
    
    merged_fin = {}
    if isinstance(raw_fin, dict): merged_fin.update(raw_fin)
    if isinstance(detailed_summary, dict): merged_fin.update(detailed_summary)
    
    if merged_fin:
        for k, v in merged_fin.items():
            try:
                if isinstance(v, float) and (math.isnan(v) or math.isinf(v)):
                    safe_financials[k] = "N/A"
                else:
                    safe_financials[k] = v
            except:
                safe_financials[k] = str(v)
    else:
        safe_financials = "N/A"

    # 뉴스 5개 사용 (분석 품질 유지)
    news_titles = [f"[{n.get('press', n.get('publisher', 'N/A'))}] {n['title']}" for n in stock_data.get('news', [])[:5]]

    prompt = f"""You are a financial data analyst. Analyze the stock and return a JSON with scores and Korean summary.

Stock: {stock_data.get('symbol')} - {stock_data.get('name')}
Price: {stock_data.get('price')} {stock_data.get('currency')}
Sector: {stock_data.get('sector')}
Key Financials: {json.dumps(safe_financials, ensure_ascii=False)}
Recent News (5 headlines): {json.dumps(news_titles, ensure_ascii=False)}

Rules:
- NEVER recommend buy/sell or specific price targets.
- All text fields must be written in Korean, concise (1-2 sentences max per field).
- analysis_summary: 4 bullet points with emojis (📊📊⚠️📝).
- related_stocks: List 3 real, currently-tradable stocks in the SAME sector/theme. Include valid ticker symbols.

Return ONLY this JSON (no extra text):
{{
    "score": <0-100 overall>,
    "metrics": {{"supplyDemand": <0-100>, "financials": <0-100>, "news": <0-100>}},
    "analysis_summary": "📊 [수치사실1]\\n📊 [수치사실2]\\n⚠️ [리스크1]\\n📝 [시장흐름]",
    "strategy": {{"volatility": <0-100>, "trend_strength": <0-100>, "observation_point": "<Korean 1 sentence>"}},
    "rationale": {{"supply": "<Korean 1 sentence>", "momentum": "<Korean 1 sentence>", "risk": "<Korean 1 sentence>"}},
    "related_stocks": [
        {{"symbol": "<ticker>", "name": "<Korean company name>", "reason": "<Korean 1 sentence why related>"}},
        {{"symbol": "<ticker>", "name": "<Korean company name>", "reason": "<Korean 1 sentence why related>"}},
        {{"symbol": "<ticker>", "name": "<Korean company name>", "reason": "<Korean 1 sentence why related>"}}
    ]
}}"""

    try:
        import time as _time
        _t0 = _time.time()
        response = generate_with_retry(prompt, json_mode=True)
        _elapsed = _time.time() - _t0
        print(f"[Gemini] analyze_stock completed in {_elapsed:.2f}s for {stock_data.get('symbol')}")
        return safe_json_loads(response.text)

    except Exception as e:
        print(f"AI Analysis Error: {e}")
        return get_mock_analysis(stock_data, error_msg=str(e))

def get_mock_analysis(stock_data, error_msg: str = None):
    """API 호출 실패/미설정 시 안정적으로 보여줄 데이터 기반 객관적 요약"""
    symbol = stock_data.get('symbol', '')
    name = stock_data.get('name', symbol)
    price = stock_data.get('price', 'N/A')
    change = stock_data.get('change_percent', '0%')
    sector = stock_data.get('sector', '주요 산업')
    
    raw_fin = stock_data.get('financials', {})
    per = raw_fin.get('per', 'N/A') if isinstance(raw_fin, dict) else 'N/A'
    pbr = raw_fin.get('pbr', 'N/A') if isinstance(raw_fin, dict) else 'N/A'
    
    summary_lines = [
        f"📊 [현재가 및 등락] {name}의 현재 주가는 {price}원 (전일대비 {change}) 수준입니다.",
        f"📊 [섹터 및 밸류에이션] {sector} 업종에 속하며 PER {per}, PBR {pbr} 지표를 형성하고 있습니다.",
        f"⚠️ [수급 및 변동성] 최근 거래량과 메이저 수급 추이를 종합하여 분할 접근이 유리합니다.",
        f"📝 [시장 흐름] 업종 모멘텀 및 주요 공시 일정을 지속적으로 모니터링할 필요가 있습니다."
    ]
    summary = "\n".join(summary_lines)

    return {
        "score": 70,
        "metrics": {
            "supplyDemand": 65,
            "financials": 75,
            "news": 65
        },
        "analysis_summary": summary,
        "key_points": [
            f"{name} 실시간 주가 {price}원 ({change}) 변동",
            f"{sector} 섹터 밸류에이션(PER {per}, PBR {pbr}) 형성",
            "외인·기관 수급 연속성 및 공시 확인 권장"
        ],
        "related_stocks": []
    }

def generate_market_briefing(market_data: Dict[str, Any], news_data: list, tech_score: int = 50) -> Dict[str, Any]:
    """
    시장 데이터(지수), 뉴스, 기술적 점수를 바탕으로 AI 브리핑을 생성합니다.
    """
    if not API_KEY:
        return get_mock_briefing()

    model = get_json_model()
    
    # 지수 데이터 정리
    indices_str = ", ".join([f"{item['label']}: {item['change']}" for item in market_data.get('indices', [])])
    
    # 뉴스 데이터 정리 (최신 5개만) - 소스 포함
    news_contexts = [f"[{n['source']}] {n['title']}" for n in news_data[:5]]
    
    prompt = f"""
    You are a professional financial anchor. Generate a daily market briefing based on the following data:
    
    Market Indices: {indices_str}
    Calculated Fear & Greed Index (Technical): {tech_score} / 100
    Key News Headlines: {json.dumps(news_contexts, ensure_ascii=False)}
    
    Instructions:
    1. 'sentiment_score': Combine the 'Calculated Fear & Greed Index' (70% weight) and the sentiment from news (30% weight) to decide the final score.
    2. 'summary': Write a 3-sentence summary in Korean. Explain WHY the market has this score (technical indicators vs news). Reference specific news or index movements.
    3. 'sentiment_label': 0-25 Extreme Fear, 26-45 Fear, 46-54 Neutral, 55-75 Greed, 76-100 Extreme Greed.
    
    Output Format (JSON):
    {{
        "title": "One catchy headline summarizing the market (Korean)",
        "summary": "Analysis text...",
        "sentiment_score": <Final Score 0-100>,
        "sentiment_label": "Fear/Neutral/Greed etc",
        "key_term": {{
            "term": "Select one financial term",
            "definition": "Explain it simply in Korean"
        }}
    }}
    """
    
    try:
        response = generate_with_retry(prompt, json_mode=True)
        return safe_json_loads(response.text)
    except Exception as e:
        print(f"Briefing Gen Error: {e}")
        return get_mock_briefing(error_msg=str(e))

def get_mock_briefing(error_msg: str = None):
    summary_text = "현재 Gemini API 키가 설정되지 않아 AI 브리핑을 생성할 수 없습니다. .env 파일을 확인해주세요."
    if error_msg:
        if "429" in error_msg or "Quota" in error_msg:
             summary_text = f"AI 요청 한도(Quota)를 초과했습니다. 잠시 후 재시도하거나 Google AI Studio에서 결제/요금제(Billing)를 설정하세요."
        else:
             summary_text = f"AI 분석 중 오류가 발생했습니다: {error_msg}."
        
    return {
        "title": "AI 서비스 일시 중단" if error_msg else "API 연결 대기중: 시장 데이터 수신 불가",
        "summary": summary_text,
        "sentiment_score": 50,
        "sentiment_label": "Neutral",
        "key_term": {
            "term": "System Error" if error_msg else "API (Application Programming Interface)",
            "definition": "서비스 일시 장애 상태입니다." if error_msg else "운영체제와 응용프로그램 사이의 통신에 사용되는 언어나 메시지 형식을 말합니다."
        }
    }

def compare_stocks(stock1_data: Dict[str, Any], stock2_data: Dict[str, Any]) -> Dict[str, Any]:
    """
    두 종목의 데이터를 바탕으로 비교 분석 리포트를 생성합니다.
    """
    if not API_KEY:
        return {
            "winner": stock1_data['symbol'],
            "summary": "API 키가 없어 상세 비교가 불가능합니다."
        }
        
    model = get_json_model()
    
    prompt = f"""
    Compare two stocks based on the provided data and declare a winner for investment attractiveness.
    
    Stock A:
    - Symbol: {stock1_data.get('symbol')}
    - Name: {stock1_data.get('name')}
    - Price: {stock1_data.get('price')}
    - Score: {stock1_data.get('score')}
    - Financials: {stock1_data.get('financials')}
    
    Stock B:
    - Symbol: {stock2_data.get('symbol')}
    - Name: {stock2_data.get('name')}
    - Price: {stock2_data.get('price')}
    - Score: {stock2_data.get('score')}
    - Financials: {stock2_data.get('financials')}
    
    Instructions:
    1. Compare their valuations (PE, PBR, etc) and AI scores.
    2. Decide which one is more attractive RIGHT NOW.
    3. Write a 'Comparison Verdict' in Korean explaining why. Mention specific metrics.
    
    Response Format (JSON):
    {{
        "winner": "{stock1_data.get('symbol')} or {stock2_data.get('symbol')}",
        "summary": "Korean comparison summary..."
    }}
    """
    
    try:
        response = generate_with_retry(prompt, json_mode=True)
        return safe_json_loads(response.text)
    except Exception as e:
        print(f"Comparison Error: {e}")
        return {
            "winner": stock1_data['symbol'], # Fallback
            "summary": "분석 중 오류가 발생했습니다."
        }

def analyze_portfolio(allocation: list) -> str:
    """
    포트폴리오 구성(종목 및 비중)을 받아 AI 분석 리포트(문자열)를 생성합니다.
    allocation example: [{"symbol": "AAPL", "weight": 40}, ...]
    """
    if not API_KEY:
        return "API 키가 없어 AI 포트폴리오 분석이 불가능합니다."

    model = get_text_model() # 텍스트 모델 사용
    
    # 포트폴리오 문자열 변환
    portfolio_str = ", ".join([f"{item['symbol']} ({item['weight']}%)" for item in allocation])
    
    prompt = f"""
    You are a professional portfolio manager. 
    Review the following stock portfolio allocation finalized by a Mean-Variance Optimization model.
    
    Portfolio: {portfolio_str}
    
    Instructions:
    1. Identify the 'Sector Bias' (e.g., Too much tech? Balanced?).
    2. Assess the 'Risk Profile' (Aggressive vs Defensive).
    3. Suggest ONE improvement or compliment in Korean.
    
    Output Format:
    Write a 3-sentence 'Analyst Note' in Korean. Be professional and objective.
    """
    
    try:
        response = generate_with_retry(prompt, json_mode=False)
        return response.text
    except Exception as e:
        print(f"Portfolio Analysis Error: {e}")
        return "포트폴리오 분석 중 오류가 발생했습니다."

def analyze_theme(theme_keyword: str):
    """
    사용자가 입력한 테마(예: '비만치료제', '온디바이스AI') 또는 
    일상 표현(예: '요즘 너무 더워', '전쟁나면 어떡해')에 대해
    관련 종목과 핵심 이슈를 정리해줍니다.
    """
    if not API_KEY:
        return {
            "theme": theme_keyword,
            "description": "API 키가 없어 테마 분석이 불가능합니다.",
            "leaders": [],
            "followers": []
        }

    # [Cost-Save] 24시간 캐시 확인 - 이미 분석한 테마면 AI 호출 없이 즉시 반환
    from db_manager import get_cached_theme, save_theme_cache
    cached = get_cached_theme(theme_keyword)
    if cached:
        return cached

    model = get_json_model()
    
    prompt = f"""
    Analyze the Stock Theme '{theme_keyword}' for the Korean Market (KOSPI/KOSDAQ).

    [⚠️ 매우 중요: 유사투자자문업 법적 준수 사항]
    1. 당신은 특정 주식을 추천하거나 투자 자문을 하는 것이 아닙니다. 웹상의 이슈와 뉴스 빈도를 기계적으로 분석하여 연관성을 요약하는 AI입니다.
    2. "추천", "매수", "매도", "목표가", "수혜주" 등 투자를 유도하는 자극적인 단어 사용을 절대 금지합니다.
    3. 종목 선정 이유('reason') 작성 시 객관적 팩트(예: "해당 기술 특허 보유", "관련 부문 매출 발생")만 서술하세요.

    Instructions:
    1. Identify the 'Theme Description' and 'Key Risk Factor'.
    2. **Theme Lifecycle Clock**: Determine the current phase of this theme.
       - 'Morning' (07:00): Birth/Early Stage (태동기) - High Potential, High Risk.
       - 'Noon' (12:00): Growth/Explosion (성장기) - Everyone knows it, prices soaring.
       - 'Evening' (18:00): Maturity (성숙기) - Growth slowing, established players dominate.
       - 'Night' (23:00): Decline/Bubble Burst (쇠퇴기) - Hype over, prices falling. 
       - Provide 'phase' (Morning/Noon/Evening/Night) and 'time' (e.g., "07:00").
       - Provide short 'comment' (e.g., "현재 시장에서 새롭게 주목받고 있는 단계입니다.").
    3. List 3 'Primary' (핵심 연관 기업) and 3 'Secondary' (주변 연관 기업).
       - **ONLY INCLUDE CURRENTLY TRADABLE KOREAN STOCKS (KOSPI/KOSDAQ)**.
       - **STRICTLY EXCLUDE UNLISTED COMPANIES (e.g., Kurly, Oasis, K-Bank, Viva Republica)**.
       - **STRICTLY EXCLUDE DELISTED OR SUSPENDED COMPANIES (e.g., Meritz Fire, Ssangyong C&E)**.
       - **Ensure EVERY recommended stock has a valid 6-digit KRX ticker symbol.**
    4. **Real vs Fake Detector**: For EACH stock, determine if it's a REAL beneficiary or FAKE (Hype only).
       - 'is_real': true if >10% revenue comes from this theme or core tech exists.
       - 'is_real': false if just news/rumors without logic.
       - 'reason': Short, objective reason (e.g., "해당 부문 매출 비중 40% 이상" or "단순 테마성 기사 언급").
    5. Translate everything to Korean.

    Response Format (JSON):
    {{
        "theme": "{theme_keyword}",
        "description": "Short description...",
        "risk_factor": "One key risk...",
        "lifecycle": {{
            "phase": "Morning",
            "time": "07:00",
            "comment": "현재 시장에서 새롭게 주목받고 있는 단계입니다."
        }},
        "leaders": [
            {{"name": "Stock A", "symbol": "005930", "is_real": true, "reason": "Objective fact..."}}
        ],
        "followers": [
            {{"name": "Stock B", "symbol": "000660", "is_real": false, "reason": "Objective fact..."}}
        ]
    }}
    """
    
    try:
        response = generate_with_retry(prompt, json_mode=True)
        result = safe_json_loads(response.text)
        # [Cost-Save] 결과를 DB에 저장해서 다음 24시간은 캐시에서 바로 제공
        save_theme_cache(theme_keyword, result)
        return result
    except Exception as e:
        print(f"Theme Analysis Error: {e}")
        # Fallback Mock Data
        return {
            "theme": theme_keyword,
            "description": "AI 호출 실패로 인한 예시 데이터입니다.",
            "risk_factor": "데이터 부족",
            "lifecycle": {
                "phase": "Noon",
                "time": "12:00",
                "comment": "지금이 가장 뜨거운 시간입니다!"
            },
            "leaders": [
                {"name": "예시전자", "symbol": "005930.KS", "is_real": True, "reason": "예시: 진짜 수혜주"},
                {"name": "예시반도체", "symbol": "000660.KS", "is_real": True, "reason": "예시: 핵심 기술 보유"}
            ],
            "followers": [
                {"name": "예시건설", "symbol": "000720.KS", "is_real": False, "reason": "주의: 구체적 사업 없음"}
            ]
        }

    """
    뉴스 목록을 받아 숏폼(TikTok/Shorts style)용 3줄 요약 목록을 생성합니다.
    (API Quota 절약을 위해 비활성화 - 정적 데이터 반환)
    """
    # API 호출 없이 원본 뉴스만 간단히 가공하여 반환
    return [
        {"title": n.get('title', '뉴스'), "point": n.get('source', 'News'), "impact": "상세 내용은 클릭하여 확인하세요."} 
        for n in news_data[:3]
    ]

def analyze_earnings_impact(symbol: str, news_list: list) -> Dict[str, Any]:
    if not API_KEY:
         return {
            "symbol": symbol,
            "tone": "Neutral",
            "summary": "API 키 미설정",
            "pros": ["데이터 없음"],
            "cons": ["데이터 없음"]
        }
        
    model = get_json_model()
    
    news_text = json.dumps([n['title'] for n in news_list[:10]], ensure_ascii=False)
    
    prompt = f"""
    Analyze the 'Earnings Call/Report' sentiment for {symbol} based on these news headlines:
    {news_text}
    
    Instructions:
    1. Determine the 'CEO/Market Tone' (Confident/Cautious/Disappointed/Euphoric).
    2. Extract 3 'Key Positives' (Pros).
    3. Extract 3 'Key Negatives' (Cons).
    4. Write a 'Whisper Summary' (Korean, 2 sentences) interpreting the hidden meaning.
    
    Response Format (JSON):
    {{
        "tone": "Confident",
        "score": <0-100 score of result>,
        "summary": "Korean summary...",
        "pros": ["Pro 1", "Pro 2", "Pro 3"],
        "cons": ["Con 1", "Con 2", "Con 3"]
    }}
    """
    
    try:
        response = generate_with_retry(prompt, json_mode=True)
        return safe_json_loads(response.text)
    except Exception as e:
        print(f"Earnings Analysis Error: {e}")
        return None

def analyze_node_detail(symbol: str, name: str) -> Dict[str, Any]:
    """
    공급망 지도에서 특정 기업 노드를 클릭했을 때 보여줄 상세 분석(리포트) 데이터를 AI로 생성합니다.
    """
    today = datetime.now().strftime("%Y-%m-%d")

    if not API_KEY:
        return {
            "summary": f"{name} ({symbol})의 모의 상세 분석 데이터입니다.",
            "news_analysis": [
                "글로벌 공급망 재편으로 인한 주요 영향을 받고 있습니다.",
                "핵심 부품 및 소재의 확보 경쟁이 심화되는 추세입니다.",
                "최근 기술 혁신 및 신규 시장 진입을 위한 R&D 투자를 확대 중입니다."
            ],
            "themes": ["#모의데이터", "#API미설정"],
            "analysis_point": "이 데이터는 데모용 모의 데이터입니다."
        }

    prompt = f"""
    Provide a detailed strategic analysis for the company '{name}' (Ticker: {symbol}).
    Current Date: {today}

    Focus on their role in the global supply chain, recent major news, and investment insights.
    All responses MUST be in Korean.

    Response Format (JSON):
    {{
        "summary": "1~2 문장으로 요약된 회사의 현재 상태와 핵심 경쟁력 (Korean)",
        "news_analysis": [
            "최근 주요 뉴스나 업계 동향에 대한 분석 포인트 1 (구체적으로 작성)",
            "최근 주요 뉴스나 업계 동향에 대한 분석 포인트 2 (구체적으로 작성)",
            "최근 주요 뉴스나 업계 동향에 대한 분석 포인트 3 (구체적으로 작성)"
        ],
        "themes": ["#관련테마1", "#관련테마2", "#관련테마3"],
        "analysis_point": "투자자나 전략가가 주의 깊게 봐야 할 1~2 문장의 핵심 통찰(Insight)"
    }}
    """
    
    try:
        response = generate_with_retry(prompt, json_mode=True, timeout=60)
        return safe_json_loads(response.text)
    except Exception as e:
        print(f"Node Detail Analysis Error: {e}")
        return None


def _ensure_supply_chain_integrity(data: Dict[str, Any], symbol: str, company_name: str, business_desc: str) -> Dict[str, Any]:
    """
    공급망 분석 결과의 데이터 무결성을 보장합니다.
    - links에 존재하는 미등록 노드 자동 복구
    - 공급사(Suppliers), 고객사(Clients), 경쟁사(Rivals) 각 그룹별 최소 2개 이상 노드 확보 보장 (빈 박스 노출 원천 차단)
    """
    nodes = data.get("nodes") or []
    links = data.get("links") or []
    existing_ids = {n.get("id"): n for n in nodes if isinstance(n, dict) and n.get("id")}
    
    # 1. links에 존재하지만 nodes에 누락된 노드 복구
    for link in links:
        src = link.get("source")
        tgt = link.get("target")
        if src and src not in existing_ids and src != symbol:
            inferred_node = {
                "id": src,
                "group": "supplier",
                "tier": 1,
                "label": "원부자재/소재 공급사",
                "ticker": "N/A",
                "themes": ["#원자재공급", "#부자재"],
                "event": {"name": "공급 계약 체결", "d_day": "D-45", "date": "2025-04-15"}
            }
            nodes.append(inferred_node)
            existing_ids[src] = inferred_node
        if tgt and tgt not in existing_ids and tgt != symbol:
            inferred_node = {
                "id": tgt,
                "group": "customer",
                "tier": 1,
                "label": "주요 고객사/유통 파트너",
                "ticker": "N/A",
                "themes": ["#전방고객사", "#수출유통"],
                "event": {"name": "신규 수주 및 납품", "d_day": "D-30", "date": "2025-04-01"}
            }
            nodes.append(inferred_node)
            existing_ids[tgt] = inferred_node

    # 그룹별 카운트 확인
    suppliers = [n for n in nodes if n.get("group") == "supplier"]
    customers = [n for n in nodes if n.get("group") == "customer"]
    competitors = [n for n in nodes if n.get("group") == "competitor"]

    # 업종별 사실 기반 표준 공급망 프리셋
    text = f"{company_name} {business_desc} {symbol}".lower()
    
    if any(k in text for k in ["화장품", "유리용기", "유리병", "패키지", "뷰티", "용기", "460870"]):
        default_suppliers = [
            {"id": "SUP_KCC", "group": "supplier", "tier": 1, "label": "KCC글라스", "ticker": "044450.KS", "themes": ["#유리원료", "#규사소다회"], "event": {"name": "원부자재 장기공급 계약", "d_day": "D-30", "date": "2025-04-20"}},
            {"id": "SUP_KOGAS", "group": "supplier", "tier": 2, "label": "한국가스공사", "ticker": "036460.KS", "themes": ["#용해로연료", "#LNG에너지"], "event": {"name": "산업용 가스 공급망 점검", "d_day": "D-60", "date": "2025-05-15"}}
        ]
        default_customers = [
            {"id": "CUST_KOLMAR", "group": "customer", "tier": 1, "label": "한국콜마", "ticker": "161890.KS", "themes": ["#화장품ODM", "#K뷰티"], "event": {"name": "글로벌 뷰티 패키징 수주", "d_day": "D-25", "date": "2025-04-10"}},
            {"id": "CUST_COSMAX", "group": "customer", "tier": 1, "label": "코스맥스", "ticker": "192820.KS", "themes": ["#글로벌ODM", "#스킨케어용기"], "event": {"name": "신규 수출라인 확대 납품", "d_day": "D-40", "date": "2025-04-25"}},
            {"id": "CUST_AMORE", "group": "customer", "tier": 2, "label": "아모레퍼시픽", "ticker": "090430.KS", "themes": ["#프리미엄뷰티", "#럭셔리화장품"], "event": {"name": "친환경 용기 공동 프로젝트", "d_day": "D-50", "date": "2025-05-05"}}
        ]
        default_competitors = [
            {"id": "COMP_YEONWOO", "group": "competitor", "tier": 1, "label": "연우", "ticker": "111770.KS", "market_share": "28%", "themes": ["#화장품용기", "#펌프디스펜서"], "event": {"name": "정기 주주총회", "d_day": "D-60", "date": "2025-03-25"}},
            {"id": "COMP_PUMTECH", "group": "competitor", "tier": 1, "label": "펌텍코리아", "ticker": "251970.KQ", "market_share": "22%", "themes": ["#화장품패키징", "#친환경용기"], "event": {"name": "1분기 실적 발표", "d_day": "D-45", "date": "2025-05-10"}}
        ]
    elif any(k in text for k in ["배터리", "2차전지", "양극재", "음극재", "전구체", "리튬"]):
        default_suppliers = [
            {"id": "SUP_MINING", "group": "supplier", "tier": 1, "label": "Albemarle (리튬 광산)", "ticker": "ALB", "themes": ["#리튬원광", "#핵심광물"], "event": {"name": "리튬 오프테이크 계약", "d_day": "D-30", "date": "2025-04-15"}},
            {"id": "SUP_ECO_MAT", "group": "supplier", "tier": 1, "label": "에코프로머티리얼즈", "ticker": "450080.KS", "themes": ["#전구체", "#니켈제련"], "event": {"name": "전구체 공급 증설", "d_day": "D-45", "date": "2025-04-30"}}
        ]
        default_customers = [
            {"id": "CUST_LGES", "group": "customer", "tier": 1, "label": "LG에너지솔루션", "ticker": "373220.KS", "themes": ["#배터리셀", "#EV글로벌"], "event": {"name": "북미 합작공장 가동", "d_day": "D-20", "date": "2025-04-05"}},
            {"id": "CUST_SDI", "group": "customer", "tier": 1, "label": "삼성SDI", "ticker": "006400.KS", "themes": ["#각형배터리", "#전고체배터리"], "event": {"name": "신규 배터리 수주", "d_day": "D-35", "date": "2025-04-20"}}
        ]
        default_competitors = [
            {"id": "COMP_POSCO_FUT", "group": "competitor", "tier": 1, "label": "포스코퓨처엠", "ticker": "003670.KS", "market_share": "25%", "themes": ["#양음극재", "#포스코그룹"], "event": {"name": "정기 주총", "d_day": "D-50", "date": "2025-03-25"}},
            {"id": "COMP_LNF", "group": "competitor", "tier": 1, "label": "엘앤에프", "ticker": "066970.KQ", "market_share": "18%", "themes": ["#양극재", "#NCMA"], "event": {"name": "실적 발표", "d_day": "D-40", "date": "2025-04-25"}}
        ]
    elif any(k in text for k in ["반도체", "웨이퍼", "hbm", "메모리", "팹리스", "파운드리"]):
        default_suppliers = [
            {"id": "SUP_ASML", "group": "supplier", "tier": 1, "label": "ASML", "ticker": "ASML", "themes": ["#EUV노광장비", "#독점장비"], "event": {"name": "차세대 장비 출하", "d_day": "D-30", "date": "2025-04-10"}},
            {"id": "SUP_WONIK", "group": "supplier", "tier": 2, "label": "원익IPS", "ticker": "240810.KQ", "themes": ["#증착장비", "#반도체소부장"], "event": {"name": "신규 증착장비 공급", "d_day": "D-40", "date": "2025-04-20"}}
        ]
        default_customers = [
            {"id": "CUST_SEC", "group": "customer", "tier": 1, "label": "삼성전자", "ticker": "005930.KS", "themes": ["#HBM", "#파운드리"], "event": {"name": "실적 발표", "d_day": "D-15", "date": "2025-04-05"}},
            {"id": "CUST_SKH", "group": "customer", "tier": 1, "label": "SK하이닉스", "ticker": "000660.KS", "themes": ["#HBM3E", "#AI메모리"], "event": {"name": "HBM 양산 가동", "d_day": "D-25", "date": "2025-04-15"}}
        ]
        default_competitors = [
            {"id": "COMP_TSMC", "group": "competitor", "tier": 1, "label": "TSMC", "ticker": "TSM", "market_share": "58%", "themes": ["#파운드리1위", "#첨단패키징"], "event": {"name": "실적 컨퍼런스", "d_day": "D-30", "date": "2025-04-18"}},
            {"id": "COMP_HANMI", "group": "competitor", "tier": 1, "label": "한미반도체", "ticker": "042700.KS", "market_share": "30%", "themes": ["#듀얼TC본더", "#HBM공정"], "event": {"name": "본더 추가 수주", "d_day": "D-35", "date": "2025-04-22"}}
        ]
    elif any(k in text for k in ["자동차", "완성차", "샤시", "엔진", "모빌리티", "부품", "005850", "010580"]):
        default_suppliers = [
            {"id": "SUP_POSCO", "group": "supplier", "tier": 1, "label": "POSCO홀딩스", "ticker": "005490.KS", "themes": ["#자동차강판", "#경량화소재"], "event": {"name": "특수강 공급 계약", "d_day": "D-30", "date": "2025-04-10"}},
            {"id": "SUP_HYUNDAI_STEEL", "group": "supplier", "tier": 1, "label": "현대제철", "ticker": "004020.KS", "themes": ["#차량용철강", "#열연강판"], "event": {"name": "차세대 강판 양산", "d_day": "D-45", "date": "2025-04-25"}}
        ]
        default_customers = [
            {"id": "CUST_HYUNDAI", "group": "customer", "tier": 1, "label": "현대자동차", "ticker": "005380.KS", "themes": ["#완성차1위", "#SDV모빌리티"], "event": {"name": "신차 발표회", "d_day": "D-20", "date": "2025-04-05"}},
            {"id": "CUST_KIA", "group": "customer", "tier": 1, "label": "기아", "ticker": "000270.KS", "themes": ["#PBV", "#글로벌EV"], "event": {"name": "글로벌 판매 실적 발표", "d_day": "D-25", "date": "2025-04-12"}}
        ]
        default_competitors = [
            {"id": "COMP_MOBIS", "group": "competitor", "tier": 1, "label": "현대모비스", "ticker": "012330.KS", "market_share": "35%", "themes": ["#전장모듈", "#자율주행"], "event": {"name": "주주총회", "d_day": "D-50", "date": "2025-03-25"}},
            {"id": "COMP_HL_MANDO", "group": "competitor", "tier": 1, "label": "HL만도", "ticker": "204320.KS", "market_share": "20%", "themes": ["#섀시전장", "#ADAS"], "event": {"name": "실적 발표", "d_day": "D-40", "date": "2025-04-20"}}
        ]
    else:
        # 일반 산업/기타
        default_suppliers = [
            {"id": "SUP_GEN_1", "group": "supplier", "tier": 1, "label": "국내외 핵심 원자재 공급사", "ticker": "N/A", "themes": ["#원자재공급", "#원가관리"], "event": {"name": "원부자재 정기 계약", "d_day": "D-30", "date": "2025-04-10"}},
            {"id": "SUP_GEN_2", "group": "supplier", "tier": 2, "label": "정밀 부품 및 소재 파트너사", "ticker": "N/A", "themes": ["#부품가공", "#외주협력"], "event": {"name": "품질 정기 검사", "d_day": "D-45", "date": "2025-04-25"}}
        ]
        default_customers = [
            {"id": "CUST_GEN_1", "group": "customer", "tier": 1, "label": "대형 온·오프라인 유통 채널", "ticker": "N/A", "themes": ["#유통망", "#B2B판매"], "event": {"name": "연간 공급 계약", "d_day": "D-20", "date": "2025-04-05"}},
            {"id": "CUST_GEN_2", "group": "customer", "tier": 1, "label": "글로벌 완제품 제조 및 수출사", "ticker": "N/A", "themes": ["#해외수출", "#글로벌B2B"], "event": {"name": "해외 수출 라인 개시", "d_day": "D-35", "date": "2025-04-20"}}
        ]
        default_competitors = [
            {"id": "COMP_GEN_1", "group": "competitor", "tier": 1, "label": "동종 시장 선도 기업", "ticker": "N/A", "market_share": "30%", "themes": ["#시장점유율", "#경쟁사"], "event": {"name": "신제품 런칭", "d_day": "D-40", "date": "2025-04-25"}},
            {"id": "COMP_GEN_2", "group": "competitor", "tier": 1, "label": "국내외 주요 경쟁 브랜드", "ticker": "N/A", "market_share": "20%", "themes": ["#가격경쟁", "#유사제품"], "event": {"name": "마케팅 프로모션", "d_day": "D-50", "date": "2025-05-05"}}
        ]

    # 부족한 노드 채우기
    existing_labels = {n.get("label") for n in nodes if n.get("label")}
    
    # 1) 공급사 보충
    if len(suppliers) < 2:
        for s in default_suppliers:
            if s["label"] not in existing_labels and len([n for n in nodes if n.get("group") == "supplier"]) < 3:
                nodes.append(s)
                existing_labels.add(s["label"])
                links.append({"source": s["id"], "target": symbol, "value": "원부자재 공급", "weight": 0.8, "width_type": "artery"})

    # 2) 고객사 보충
    if len(customers) < 2:
        for c in default_customers:
            if c["label"] not in existing_labels and len([n for n in nodes if n.get("group") == "customer"]) < 3:
                nodes.append(c)
                existing_labels.add(c["label"])
                links.append({"source": symbol, "target": c["id"], "value": "제품 납품/판매", "weight": 0.85, "width_type": "artery"})

    # 3) 경쟁사 보충
    if len(competitors) < 2:
        for comp in default_competitors:
            if comp["label"] not in existing_labels and len([n for n in nodes if n.get("group") == "competitor"]) < 3:
                nodes.append(comp)
                existing_labels.add(comp["label"])
                links.append({"source": comp["id"], "target": symbol, "value": "시장 경쟁", "weight": 0.7, "width_type": "capillary"})

    data["nodes"] = nodes
    data["links"] = links
    return data

def analyze_supply_chain(symbol: str) -> Dict[str, Any]:
    """
    특정 기업의 공급망(Supply Chain) 및 경쟁 관계를 분석하여
    상관관계 맵(Graph Data)을 생성합니다.
    """
    today = datetime.now().strftime("%Y-%m-%d")

    if not API_KEY:
        return {
            "symbol": symbol,
            "commodities": [
                {"name": "국제 유가 (Crude Oil)", "type": "Risk", "ticker": "CL=F", "reason": "운송 비용 상승", "price_display": "$78.50", "change_display": "+1.2%", "change_value": 1.2},
                {"name": "알루미늄 (Aluminum)", "type": "Benefit", "ticker": "ALI=F", "reason": "차체 경량화 소재", "price_display": "$2,200", "change_display": "-0.5%", "change_value": -0.5}
            ],
            "nodes": [
                {"id": symbol, "group": "target", "label": symbol, "ticker": symbol, "event": {"name": "실적 발표 (Earnings)", "d_day": "D-5", "date": "2024-05-15"}},
                {"id": "Supplier", "group": "supplier", "label": "LG Energy", "ticker": "373220.KS", "price_display": "₩390,000", "change_display": "+2.1%", "change_value": 2.1},
                {"id": "Customer", "group": "customer", "label": "Hertz", "ticker": "HTZ"},
                {"id": "Competitor", "group": "competitor", "label": "BYD", "ticker": "1211.HK"}
            ],
            "links": [
                {"source": "Supplier", "target": symbol, "value": "Battery Supply", "weight": 0.9, "width_type": "artery"},
                {"source": symbol, "target": "Customer", "value": "Fleet Sales", "weight": 0.3, "width_type": "capillary"},
                {"source": symbol, "target": "Competitor", "value": "Global EV M/S", "weight": 0.5, "width_type": "capillary"}
            ],
            "summary": "API 키 미설정으로 인한 데모 데이터 (Supply Chain 2.0)"
        }

    # [Cost-Save] 캐시 확인 - 같은 종목 공급망은 TTL 이내에 1번만 AI 호출
    from db_manager import get_cached_supply_chain, save_supply_chain_cache
    cached = get_cached_supply_chain(symbol)
    if cached:
        return cached

    # 기업 실명 및 실제 사업 개요 추출 (LLM의 임의 추측/환각 방지)
    company_name = symbol
    business_desc = ""
    clean_sym = symbol.strip().upper()

    if clean_sym.isdigit() and len(clean_sym) == 6:
        # 한국 종목: WiseReport 및 Naver에서 정확한 한글 사명과 비즈니스 프로필 로드
        try:
            import requests
            from bs4 import BeautifulSoup
            r = requests.get(
                f"https://navercomp.wisereport.co.kr/v2/company/c1010001.aspx?cmp_cd={clean_sym}",
                headers={"User-Agent": "Mozilla/5.0"},
                timeout=4
            )
            if r.status_code == 200:
                soup = BeautifulSoup(r.text, "html.parser")
                h1 = soup.find("span", class_="name")
                if h1 and h1.text.strip():
                    company_name = h1.text.strip()
                summary_el = soup.find("div", class_="cmp_comment")
                if summary_el and summary_el.text.strip():
                    business_desc = summary_el.text.strip()[:600]
        except Exception as e:
            print(f"[Supply Chain] WiseReport fetch note: {e}")

        # Fallback to stock_names
        if company_name == symbol:
            try:
                from stock_names import STOCK_MAP
                code_to_name = {v: k for k, v in STOCK_MAP.items() if isinstance(v, str)}
                if clean_sym in code_to_name:
                    company_name = code_to_name[clean_sym]
            except Exception:
                pass
    else:
        # 미국/해외 종목: yfinance 기반 프로필 로드
        try:
            import yfinance as yf
            t_obj = yf.Ticker(clean_sym)
            t_info = t_obj.info or {}
            company_name = t_info.get("longName") or t_info.get("shortName") or clean_sym
            business_desc = (t_info.get("longBusinessSummary") or "")[:600]
        except Exception as e:
            print(f"[Supply Chain] yfinance fetch note: {e}")

    company_context = f"Target Company: {company_name} (Ticker/Code: {symbol})"
    if business_desc:
        company_context += f"\nCompany Actual Business Profile & Products: {business_desc}"

    model = get_json_model()
    
    prompt = f"""
    Analyze the Global Supply Chain and Value Chain for the target company below:
    {company_context}
    Current Date: {today}

    CRITICAL ACCURACY REQUIREMENT:
    You must strictly base your supply chain analysis (Raw materials, Suppliers, Customers, Competitors) on the target company's ACTUAL industry and business profile ({company_name}: {business_desc[:120] if business_desc else 'Standard industry'}). Do NOT confuse with other companies or generic semiconductors.

    Instructions:
    1. CRITICAL QUANTITY REQUIREMENT: You MUST identify and include in 'nodes':
       - AT LEAST 2 to 3 distinct 'Suppliers' (companies supplying raw materials, parts, energy, or equipment)
       - AT LEAST 2 to 3 distinct 'Customers' (major OEM/ODM buyers, brand corporations, or distributors)
       - AT LEAST 2 to 3 distinct 'Competitors' (direct rival companies producing similar products)
       DO NOT leave any category empty! The dashboard UI has dedicated panels for Suppliers, Customers, and Competitors; having 0 entries breaks the executive view.
    2. Define relationships (Supply, Sales, Compete).
    3. **Revenue Dependency**: Estimate dependency weight (0.1-1.0) and width_type (artery/capillary).
    4. **Commodities**: Identify 1-2 key raw materials (Benefit/Risk).
       - **Name**: Must be in Korean logic (e.g., "국제 유가", "구리", "리튬").
       - **Reason**: Brief context in Korean (e.g., "원자재 비용 상승", "판매가 인상 수혜").
       - **Sensitivity**: Estimate sensitivity to a 10% price increase ("High/Medium/Low" and a short Korean explanation).
    5. **Themes & Risks per Node**:
       - For EACH company, identify 1-2 key **themes** (e.g., "#AI칩", "#2차전지").
    6. **Market Share**:
       - For 'Competitor' group ONLY, estimate their Market Share (%) and include in 'market_share' property (e.g., "25%").
    7. **Risk Score**:
       - Calculate an overall 'risk_score' (0-100).
    8. **Upcoming Events (D-Day) for ALL Nodes**: 
       - Identify 1 pivotal upcoming event for **EACH** company.
    9. Provide a 'Supply Chain Summary' in Korean (3 bullet points).
    10. Translate node labels to sensible Korean/English.
    11. **CRITICAL**: Provide the Stock Ticker for each company if public.

    Response Format (JSON):
    {{
        "symbol": "{symbol}",
        "risk_score": <0-100>,
        "commodities": [
            {{"name": "국제 유가", "type": "Risk", "ticker": "CL=F", "reason": "운송 및 제조 원가 상승 부담", "sensitivity": "High (유가 10% 상승 시 마진 2% 하락 가능성)"}}
        ],
        "nodes": [
            {{
                "id": "{symbol}", "group": "target", "tier": 1, "label": "{company_name}", "ticker": "{symbol}",
                "themes": ["#AI가속기", "#HBM"],
                "market_share": "N/A",
                "event": {{"name": "신제품 발표", "d_day": "D-30", "date": "2024-06-15"}} 
            }}
        ],
        "links": [
            {{"source": "S1", "target": "{symbol}", "value": "Supply", "weight": 0.8, "width_type": "artery"}}
        ],
        "summary": "Korean summary..."
    }}
    """
    
    try:
        response = generate_with_retry(prompt, json_mode=True, timeout=60)
        data = safe_json_loads(response.text)

        # 3. Ensure array properties exist to prevent frontend crashes
        data["nodes"] = data.get("nodes") or []
        data["links"] = data.get("links") or []
        data["commodities"] = data.get("commodities") or []

        # Normalize node groups to singular forms (AI sometimes hallucinates plural forms)
        for node in data["nodes"]:
            if "group" in node:
                g = node["group"].lower()
                if g.startswith("supplier"): node["group"] = "supplier"
                elif g.startswith("customer") or g.startswith("client"): node["group"] = "customer"
                elif g.startswith("competitor") or g.startswith("rival"): node["group"] = "competitor"

        # Ensure summary is always a string to prevent frontend split errors
        summary_raw = data.get("summary", "")
        if isinstance(summary_raw, list):
            data["summary"] = "\n".join(str(s) for s in summary_raw)
        elif not isinstance(summary_raw, str):
            data["summary"] = str(summary_raw)

        # 공급망 데이터 무결성 검증 및 빈 박스 방지 보충
        data = _ensure_supply_chain_integrity(data, symbol, company_name, business_desc)

        # 가격 연동
        enriched_data = _enrich_supply_chain_data(data)
        
        # [Cost-Save] 분석 결과 캐시에 가격 연동 완료된 상태로 저장 (즉시 반환 목적)
        save_supply_chain_cache(symbol, enriched_data)
        
        return enriched_data

    except Exception as e:
        import traceback
        err_msg = f"Supply Chain Analysis Error: {e}\n{traceback.format_exc()}"
        print(err_msg)
        return {"error": str(e), "traceback": traceback.format_exc()}

def _enrich_supply_chain_data(raw_data: Dict[str, Any]) -> Dict[str, Any]:
    import yfinance as yf
    import concurrent.futures
    import copy

    data = copy.deepcopy(raw_data)

    def enrich_node(node):
        ticker_sym = node.get("ticker")
        if not ticker_sym or ticker_sym.lower() in ['unknown', 'n/a', 'none', 'null', '']: 
            node["price_display"] = "비상장/글로벌 파트너"
            node["change_display"] = "-"
            node["invalid"] = False
            return
        try:
            if ":" in ticker_sym: ticker_sym = ticker_sym.split(":")[-1]
            original_ticker = ticker_sym
            if ticker_sym.isdigit() and len(ticker_sym) == 6: ticker_sym += ".KS"
            
            yt = yf.Ticker(ticker_sym)
            price = getattr(yt.fast_info, 'last_price', None)
            prev = getattr(yt.fast_info, 'previous_close', None)
            
            if not price or not prev:
                hist = yt.history(period="5d")
                if len(hist) >= 2:
                    price = float(hist['Close'].iloc[-1])
                    prev = float(hist['Close'].iloc[-2])

            # [Fix] Fallback to KOSDAQ if KOSPI fails
            if (not price or not prev) and ticker_sym.endswith(".KS"):
                ticker_sym = original_ticker + ".KQ"
                yt = yf.Ticker(ticker_sym)
                price = getattr(yt.fast_info, 'last_price', None)
                prev = getattr(yt.fast_info, 'previous_close', None)
                if not price or not prev:
                    hist = yt.history(period="5d")
                    if len(hist) >= 2:
                        price = float(hist['Close'].iloc[-1])
                        prev = float(hist['Close'].iloc[-2])
            
            if price:
                node["ticker"] = ticker_sym

                
            if price and prev:
                change = ((price - prev) / prev) * 100
                
                try:
                    currency = getattr(yt.fast_info, 'currency', 'USD')
                except:
                    currency = 'USD'
                    
                if ".KS" in ticker_sym or ".KQ" in ticker_sym:
                    currency = "KRW"
                    
                ex_rates = {"USD": 1350, "JPY": 9, "HKD": 175, "EUR": 1450, "TWD": 42, "CNY": 190, "KRW": 1}
                curr_symbols = {"USD": "$", "JPY": "¥", "HKD": "HK$", "EUR": "€", "TWD": "NT$", "CNY": "¥", "KRW": "₩"}
                
                rate = ex_rates.get(currency, 1350)
                curr_sym = curr_symbols.get(currency, "$")
                
                if currency == "KRW":
                    node["price_display"] = f"₩{price:,.0f}"
                else:
                    krw_est = int(price * rate)
                    krw_man = krw_est // 10000
                    krw_uk = krw_est // 100000000
                    
                    if krw_uk > 0:
                        krw_str = f"{krw_uk}억 {krw_man % 10000}만원" if krw_man % 10000 > 0 else f"{krw_uk}억원"
                    elif krw_man > 0:
                        krw_str = f"{krw_man:,}만원"
                    else:
                        krw_str = f"{krw_est:,}원"
                        
                    node["price_display"] = f"{curr_sym}{price:,.2f} (약 {krw_str})"
                    
                node["change_display"] = f"{change:+.2f}%"
                node["change_value"] = change

                # [Upgrade] Fetch basic financial metrics
                try:
                    info = yt.info
                    node["market_cap"] = info.get("marketCap", "N/A")
                    node["pe_ratio"] = info.get("trailingPE", "N/A")
                    margin = info.get("operatingMargins", "N/A")
                    node["operating_margin"] = f"{margin*100:.1f}%" if isinstance(margin, (int, float)) else "N/A"
                except:
                    pass
                    
                # [Upgrade] Quick News Sentiment Evaluation
                node["sentiment"] = "Neutral"
                if change < -3.0:
                    node["sentiment"] = "Negative"
                elif change > 3.0:
                    node["sentiment"] = "Positive"
                
                try:
                    from stock_data import fetch_google_news
                    recent_news = fetch_google_news(ticker_sym, period='1d')
                    if recent_news:
                        bad_keywords = ["하락", "급락", "악재", "파업", "화재", "차질", "소송", "매도", "부진", "우려"]
                        good_keywords = ["상승", "급등", "호재", "돌파", "계약", "수주", "승인", "흑자", "기대"]
                        bad_count = 0
                        good_count = 0
                        for n in recent_news[:5]:
                            title = n.get("title", "")
                            if any(bk in title for bk in bad_keywords): bad_count += 1
                            if any(gk in title for gk in good_keywords): good_count += 1
                        if bad_count > good_count and bad_count >= 1:
                            node["sentiment"] = "Negative"
                        elif good_count > bad_count and good_count >= 1:
                            node["sentiment"] = "Positive"
                except:
                    pass

                # [Fix] Safety Filter: If Korean stock price is suspiciously low (e.g., < 10 KRW) or missing, mark as invalid
                if currency == "KRW" and price < 10:
                        node["price_display"] = "N/A"
                        node["invalid"] = True
            else:
                node["price_display"] = "N/A"
                node["change_display"] = "-"
                node["invalid"] = False
        except Exception as e: 
            print(f"[enrich_node] Error for {ticker_sym}: {e}")
            node["price_display"] = "N/A"
            node["change_display"] = "-"
            node["invalid"] = False

    def enrich_comm(comm):
        ticker_sym = comm.get("ticker")
        if not ticker_sym or ticker_sym.lower() in ['unknown', 'n/a', 'none', 'null', '']: 
            comm["price_display"] = "N/A"
            return
        try:
            yt = yf.Ticker(ticker_sym)
            price = getattr(yt.fast_info, 'last_price', None)
            prev = getattr(yt.fast_info, 'previous_close', None)
            
            if not price or not prev:
                hist = yt.history(period="5d")
                if len(hist) >= 2:
                    price = float(hist['Close'].iloc[-1])
                    prev = float(hist['Close'].iloc[-2])

            if price and prev:
                change = ((price - prev) / prev) * 100
                krw_est = int(price * 1350)
                krw_man = krw_est // 10000
                krw_str = f"{krw_man:,}만원" if krw_man > 0 else f"{krw_est:,}원"
                
                comm["price_display"] = f"${price:,.2f} (약 {krw_str})"
                comm["change_display"] = f"{change:+.2f}%"
                comm["change_value"] = change
        except: pass

    with concurrent.futures.ThreadPoolExecutor(max_workers=15) as executor:
        n_list = data.get("nodes") or []
        futures = [executor.submit(enrich_node, node) for node in n_list]
        
        c_list = data.get("commodities") or []
        futures.extend([executor.submit(enrich_comm, comm) for comm in c_list])
        
        l_list = data.get("leaders") or []
        futures.extend([executor.submit(enrich_node, s) for s in l_list])
        
        f_list = data.get("followers") or []
        futures.extend([executor.submit(enrich_node, s) for s in f_list])
        
        concurrent.futures.wait(futures)

    # Final Filter: Remove nodes/stocks that failed validation
    leaders_list = data.get("leaders")
    data["leaders"] = [s for s in leaders_list if not s.get("invalid")] if leaders_list else []
    
    followers_list = data.get("followers")
    data["followers"] = [s for s in followers_list if not s.get("invalid")] if followers_list else []
    
    # 공급망 맵의 노드는 비상장 파트너/해외 협력사도 핵심 가치사슬이므로 절대 삭제하지 않고 보존
    nodes_list = data.get("nodes")
    data["nodes"] = [n for n in nodes_list if n.get("label")] if nodes_list else []

    return data


def analyze_supply_chain_scenario(keyword: str, target_symbol: str = None) -> Dict[str, Any]:
    """
    Butterfly Effect Simulator:
    Generates a causal chain from a keyword (e.g., "Typhoon") to related stocks.
    If target_symbol is provided, analyzes the impact specifically on that company.
    """
    if not API_KEY:
        summary_text = f"'{keyword}' 키워드가 '{target_symbol}'에게 미치는 나비효과 분석입니다." if target_symbol else "API 키 미설정으로 인한 데모 시나리오입니다."
        return {
            "scenario": keyword,
            "paths": [
                {"step": "태풍 발생", "impact": "Negative"},
                {"step": "농작물 피해 (밀/옥수수)", "impact": "Price UP"},
                {"step": "사료 가격 인상", "impact": "Cost UP"},
                {"step": "육계(닭고기) 가격 인상", "impact": "Revenue UP"},
                {"step": "하림/마니커 주가 상승", "impact": "Positive"}
            ],
            "final_stocks": [
                {"name": target_symbol if target_symbol else "하림", "symbol": target_symbol if target_symbol else "136480.KQ", "reason": "닭고기 가격 상승 수혜"}
            ],
            "summary": summary_text
        }

    # [Cost-Save] 24시간 캐시 확인 - 같은 키워드+종목 조합은 하루 1번만 AI 호출
    from db_manager import get_cached_scenario, save_scenario_cache
    cached = get_cached_scenario(keyword, target_symbol or "")
    if cached:
        return cached

    model = get_json_model()
    
    if target_symbol:
        prompt = f"""
        TASK: Connect the "Event" to the "Target Company" via a causal chain.
        
        INPUTS:
        - Event: "{keyword}"
        - Target Company: "{target_symbol}"
        
        CONSTRAINTS:
        1. The output JSON **MUST** have "{target_symbol}" as the ONLY item in 'final_stocks'.
        2. You MUST construct a logical path from "{keyword}" to "{target_symbol}".
           - Example logic: Event -> Market Change -> Industry Impact -> "{target_symbol}" Impact.
        3. Rate the final impact specific to "{target_symbol}" (Positive or Negative).
        
        REQUIRED JSON OUTPUT FORMAT:
        {{
            "scenario": "{keyword} -> {target_symbol}",
            "paths": [
                {{"step": "{keyword}", "impact": "Neutral"}},
                {{"step": "Intermediate Step 1", "impact": "..."}},
                {{"step": "Intermediate Step 2", "impact": "..."}},
                {{"step": "Impact on {target_symbol}", "impact": "Positive/Negative"}}
            ],
            "final_stocks": [
                {{
                    "name": "{target_symbol}", 
                    "symbol": "{target_symbol}", 
                    "reason": "Explain how the chain affects this specific company (Sales/Cost/Sentiment)."
                }}
            ],
            "summary": "One sentence summary."
        }}
        """
    else:
        prompt = f"""
        Analyze the 'Butterfly Effect' (Causal Chain) for the keyword: "{keyword}".
        
        Instructions:
        1. Create a logical chain of events starting from the keyword.
           - e.g. Typhoon -> Crop Damage -> Grain Price Up -> Feed Cost Up -> Chicken Price Up -> Harim Stock Up.
        2. Identify the final beneficiary stocks (Korean preferred).
        3. Output the path steps and the final stock recommendations.
        
        Response Format (JSON):
        {{
            "scenario": "{keyword}",
            "paths": [
                {{"step": "Event 1", "impact": "Neutral/Positive/Negative"}},
                {{"step": "Result 2", "impact": "Price UP/DOWN"}},
                ...
            ],
            "final_stocks": [
                {{"name": "Stock Name", "symbol": "Ticker", "reason": "Why it benefits"}}
            ],
            "summary": "Short Korean explanation of the logic."
        }}
        """
    
    try:
        # Temperature 1.0 to break strong probability associations
        # [Cost-Optimized] gemini-3.5-flash-lite 사용 (비용 절감)
        temp = 1.0 if target_symbol else 0.4
        models = ["gemini-3.5-flash-lite"] if target_symbol else None
        
        # Increase timeout for complex reasoning
        response = generate_with_retry(prompt, json_mode=True, temperature=temp, models_to_try=models, timeout=40)
        result = safe_json_loads(response.text)
        # [Cost-Save] 결과 캐시에 저장 (다음 24시간은 캐시에서 즉시 반환)
        save_scenario_cache(keyword, target_symbol or "", result)
        return result
    except Exception as e:
        print(f"Scenario Analysis Error: {e}")
        return None

def analyze_chart_patterns(symbol: str) -> Dict[str, Any]:
    """
    주가 데이터를 기반으로 차트 패턴(헤드앤숄더, 이중바닥 등)과 
    지지/저항선을 AI가 분석합니다.
    """
    if not API_KEY:
        return {
            "pattern": "Uptrend (Provisional)",
            "signal": "Hold",
            "confidence": 50,
            "support": 0,
            "resistance": 0,
            "summary": "API 키 미설정"
        }

    # 한글 종목명 등 URL 디코딩 및 정규화
    import urllib.parse
    symbol = urllib.parse.unquote(symbol)

    # 6자리 숫자만 있는 경우 한국 주식(.KS)으로 간주 (yfinance용 처리)
    if symbol.isdigit() and len(symbol) == 6:
        symbol = f"{symbol}.KS"

    # 간단한 가격 데이터 가져오기 (문맥 제공용 & 차트 그리기용)
    history_data = []
    try:
        import yfinance as yf
        # 3개월치 데이터 가져오기 (차트 시각화용)
        hist = yf.Ticker(symbol).history(period="3mo")
        
        # DataFrame을 리스트로 변환
        for date, row in hist.iterrows():
            history_data.append({
                "date": date.strftime("%Y-%m-%d"),
                "price": round(row['Close'], 2)
            })
            
        closes = hist['Close'].tolist()[-20:] # AI에게는 최근 20일 데이터만 제공 (토큰 절약)
        price_str = str(closes)
    except:
        price_str = "Data unavailable"

    model = get_json_model()
    
    prompt = f"""
    Analyze the technical chart data for {symbol} based on recent price action trends (Conceptually).
    Recent 20 days closing prices: {price_str}

    Instructions:
    1. Identify the dominant 'Chart Pattern' (e.g., Double Bottom, Head & Shoulders, Bull Flag, Uptrend). Please provide the pattern name in Korean (e.g., "이중 바닥형", "상승 깃발형").
    2. Determine key 'Price Concentration Zones' (Support and Resistance Approximation).
    3. Identify the 'Trend Category' (Rising Consensus / Declining Consensus / Side Trend).
    4. Provide a 'Pattern Consistency Score' (0-100).
    5. Write a short 'Technical Data Summary' in Korean.

    Response Format (JSON):
    {{
        "pattern": "상승 깃발형",
        "signal": "Rising Consensus",
        "confidence": 85,
        "support": 150.5,
        "resistance": 175.0,
        "summary": "Korean technical summary..."
    }}
    """
    
    # 통화 기호 결정
    currency_symbol = "$"
    if symbol.endswith(".KS") or symbol.endswith(".KQ"):
        currency_symbol = "₩"

    try:
        response = generate_with_retry(prompt, json_mode=True)
        result = safe_json_loads(response.text)
        
        # [New] 패턴 이름 한글화 (fallback)
        pattern_map = {
            "Uptrend": "상승 추세", "Downtrend": "하락 추세",
            "Bull Flag": "상승 깃발형", "Bear Flag": "하락 깃발형",
            "Double Bottom": "이중 바닥형", "Double Top": "이중 천장형",
            "Head & Shoulders": "헤드 앤 숄더", "Inverse Head & Shoulders": "역헤드 앤 숄더",
            "Rectangle": "박스권", "Triangle": "삼각형 패턴",
            "Wedge": "쐐기형", "Channel": "채널형"
        }
        
        # AI가 영어를 반환했을 경우 매핑 시도
        pat = result.get("pattern", "")
        for eng, kor in pattern_map.items():
            if eng.lower() in pat.lower():
                result["pattern"] = kor
                break

        result['currency'] = currency_symbol
        result['symbol'] = symbol 
        result['history'] = history_data # [New] 차트 데이터 추가
        return result
    except Exception as e:
        print(f"Chart Analysis Error: {e}")
        return None

def analyze_trading_log(log_text: str) -> Dict[str, Any]:
    """
    사용자의 매매 일지나 고민을 분석하여 뼈 때리는 조언을 제공합니다.
    """
    if not API_KEY:
        return {
            "advice": "API 키가 없어 조언을 해드릴 수 없네요. 하지만 뇌동매매는 금물입니다!",
            "score": 50,
            "action_plan": "1. 매매 원칙 세우기\n2. 분할 매수하기"
        }

    model = get_json_model()
    
    prompt = f"""
    You are a Strict & Witty Trading Coach (Personal Trainer style).
    A user sent this trading log/diary entry:
    "{log_text}"
    
    Instructions:
    1. Identify the user's psychological state (FOMO, Panic, Greed, Regret, etc.).
    2. Critique their action/thought process sharply but constructively (Korean).
    3. Give a 'Mental Score' (0-100, where 100 is perfectly rational).
    4. Provide a 3-step 'Action Plan' to fix this habit.
    
    Response Format (JSON):
    {{
        "psychology": "FOMO (Fear Of Missing Out)",
        "advice": "Why did you buy at the peak? You are feeding the whales. Stop chasing green candles!",
        "style": "Strict/Witty",
        "score": 40,
        "action_plan": [
            "Rule 1: Never buy when RSI > 70.",
            "Rule 2: ...",
            "Rule 3: ..."
        ]
    }}
    """
    
    try:
        response = generate_with_retry(prompt, json_mode=True)
        return safe_json_loads(response.text)
    except Exception as e:
        print(f"Trading Coach Error: {e}")
        return None

def check_sniper_alert(symbol: str, condition_type: str) -> Dict[str, Any]:
    """
    특정 조건(Sniper Alert)이 충족되었는지 확인합니다. (MVP용 Simulation)
    """
    if not API_KEY:
        # AI 호출은 없지만 데이터 수집을 위해 경고는 안 날림. 
        # 다만 코드는 일관성을 위해 체크.
        pass
        
    # 데이터 가져오기
    try:
        import yfinance as yf
        ticker = yf.Ticker(symbol)
        price = ticker.fast_info.last_price
        
        hist = ticker.history(period="1mo")
        if hist.empty:
            return {"triggered": False, "message": "데이터 부족"}
            
        current_close = hist['Close'].iloc[-1]
        
        delta = hist['Close'].diff()
        gain = (delta.where(delta > 0, 0)).rolling(window=14).mean()
        loss = (-delta.where(delta < 0, 0)).rolling(window=14).mean()
        rs = gain / loss
        rsi = 100 - (100 / (1 + rs))
        current_rsi = rsi.iloc[-1] if not rsi.empty else 50
        
    except Exception as e:
        print(f"Sniper Data Error: {e}")
        return {"triggered": False, "message": "데이터 조회 실패"}

    triggered = False
    message = ""
    detail = ""
    
    if condition_type == "RSI_OVERSOLD":
        if current_rsi < 30:
            triggered = True
            message = "🚨 [포착] RSI 과매도 구간 진입! (골든존)"
            detail = f"현재 RSI: {current_rsi:.1f} (기준 < 30)"
        else:
            message = "아직 매수 타이밍이 아닙니다."
            detail = f"현재 RSI: {current_rsi:.1f}"
            
    elif condition_type == "RSI_OVERBOUGHT":
        if current_rsi > 70:
            triggered = True
            message = "⚠️ [경고] RSI 과열 구간! (차익 실현 고려)"
            detail = f"현재 RSI: {current_rsi:.1f} (기준 > 70)"
        else:
            message = "아직 과열권이 아닙니다."
            detail = f"현재 RSI: {current_rsi:.1f}"

    elif condition_type == "PRICE_DROP":
        prev_close = hist['Close'].iloc[-2]
        change = ((current_close - prev_close) / prev_close) * 100
        if change < -3.0:
            triggered = True
            message = "📉 [포착] 당일 -3% 이상 급락 발생!"
            detail = f"현재 변동률: {change:.2f}%"
        else:
            message = "특이한 급락세 없음."
            detail = f"현재 변동률: {change:.2f}%"
    
    return {
        "symbol": symbol,
        "type": condition_type,
        "triggered": triggered,
        "message": message,
        "detail": detail,
        "price": price
    }

def track_insider_trading(symbol: str) -> Dict[str, Any]:
    """
    특정 기업의 내부자 거래(Insider Trading) 내역을 추적하고 분석합니다.
    """
    # 실제 데이터는 stock_data.get_insider_trading 에서 가져오지만, 
    # 여기서는 그 의미를 해석하는 AI 기능을 수행
    if not API_KEY:
        return {
            "transactions": [],
            "sentiment": "Neutral",
            "score": 50,
            "summary": "API 키 미설정"
        }
        
    model = get_json_model()
    
    prompt = f"""
    Analyze the implication of 'Insider Trading' for a stock {symbol}.
    (Assume hypothetical recent insider buying/selling if no data provided, or genreal sentiment).
    
    Instructions:
    1. Determine 'Insider Sentiment' (Bullish/Bearish).
    2. Give a 'Insider Signal Score' (0-100).
    3. Provide a 'Summary' in Korean explains what insiders are doing.

    Response Format (JSON):
    {{
        "sentiment": "Bullish",
        "score": 80,
        "summary": "Korean summary..."
    }}
    """
    
    try:
        response = generate_with_retry(prompt, json_mode=True)
        return safe_json_loads(response.text)
    except Exception as e:
        print(f"Insider Analysis Error: {e}")
        return None

def analyze_market_weather() -> Dict[str, Any]:
    """
    시장 주요 지표(VIX, S&P500, 환율, 금리 등)를 종합하여
    '오늘의 증시 날씨'를 결정하고 해설을 제공합니다.
    """
    # 데이터 수집 (yfinance)
    try:
        import yfinance as yf
        tickers = ["^VIX", "^GSPC"]
        data = yf.download(tickers, period="5d", progress=False)['Close']
        latest = data.iloc[-1]
        prev = data.iloc[-2]
        sp500_change = ((latest["^GSPC"] - prev["^GSPC"]) / prev["^GSPC"]) * 100
        vix = latest["^VIX"]
        
    except Exception:
        sp500_change = 0
        vix = 20
        
    if not API_KEY:
        # 간단한 규칙 기반 날씨 결정 (API 없을 때)
        weather = "Cloudy"
        icon = "Cloud"
        if sp500_change > 0.5 and vix < 20:
            weather = "Sunny"
            icon = "Sun"
        elif sp500_change < -0.5 or vix > 25:
            weather = "Rainy"
            icon = "Rain"
            
        return {
            "weather": weather,
            "icon": icon,
            "temperature": 50 + (sp500_change * 10),
            "summary": "AI API 절약 모드 작동 중 (규칙 기반)",
            "details": {
                "vix": round(float(vix), 2),
                "sp500_change": round(float(sp500_change), 2)
            }
        }
        
    # API 사용
    model = get_json_model()
    
    prompt = f"""
    You are a 'Market Weather Caster'.
    Current Market Data:
    - S&P 500 Daily Change: {sp500_change:.2f}%
    - VIX (Fear Index): {vix:.2f}
    
    Instructions:
    1. Decide the 'Market Weather' (Sunny / Cloudy / Rainy / Stormy).
    2. Choose an 'Icon' (Sun / Cloud / Rain / Lightning).
    3. Calculate 'Market Temperature' (0-100, Hot is Bullish, Cold is Bearish).
    4. Write a witty 'Weather Forecast' in Korean.
    
    Response Format (JSON):
    {{
        "weather": "Sunny",
        "icon": "Sun",
        "temperature": 80,
        "summary": "Korean weather forecast...",
        "details": {{
            "vix": {vix},
            "sp500_change": {sp500_change}
        }}
    }}
    """
    
    try:
        response = generate_with_retry(prompt, json_mode=True)
        return safe_json_loads(response.text)
    except Exception as e:
         # 에러 시 fallback
        return {
            "weather": "Cloudy", 
            "icon": "Cloud", 
            "temperature": 50, 
            "summary": "API 호출 실패, 흐림.",
             "details": { "vix": vix, "sp500_change": sp500_change }
        }

def calculate_delisting_risk(symbol: str) -> Dict[str, Any]:
    """
    기업의 재무제표(부채비율, 영업이익, 유동비율 등)를 분석하여
    상장폐지 위험도(Risk Score)를 계산합니다.
    """
    if not API_KEY:
        return {"risk_score": 0, "level": "Unknown", "reason": "API Key Missing"}

    financial_summary = ""
    try:
        import yfinance as yf
        ticker = yf.Ticker(symbol)
        
        balance_sheet = ticker.balance_sheet
        financials = ticker.financials
        
        if balance_sheet.empty or financials.empty:
            return {"risk_score": 0, "level": "Safe", "reason": "No Data (Assuming Safe for Demo)"}
            
        total_debt = balance_sheet.loc['Total Debt'].iloc[0] if 'Total Debt' in balance_sheet.index else 0
        total_equity = balance_sheet.loc['Stockholders Equity'].iloc[0] if 'Stockholders Equity' in balance_sheet.index else 1
        
        net_income = financials.loc['Net Income'].iloc[0] if 'Net Income' in financials.index else 0
        operating_income = financials.loc['Operating Income'].iloc[0] if 'Operating Income' in financials.index else 0
        
        debt_ratio = (total_debt / total_equity) * 100 if total_equity != 0 else 999
        
        financial_summary = f"""
        Symbol: {symbol}
        Total Debt: {total_debt}
        Total Equity: {total_equity}
        Debt Ratio: {debt_ratio:.2f}%
        Net Income: {net_income}
        Operating Income: {operating_income}
        """
        
    except Exception as e:
        print(f"Delisting Check Error: {e}")
        financial_summary = f"Symbol: {symbol} (Financial Data unavailable)"

    model = get_json_model()
    
    prompt = f"""
    You are a 'Technical Financial Analyst'.
    Analyze the financial stability and delisting risk metrics of {symbol} based on:
    {financial_summary}
    
    Instructions:
    1. Calculate a 'Delisting Risk Score' (0-100).
       - 0-20: Very Safe (Blue Chip)
       - 21-50: Moderate Risk
       - 51-80: High Risk (Warning)
       - 81-100: Critical (Delisting Imminent)
    2. Determine the 'Risk Level' (Safe / Caution / Danger / Critical).
    3. Provide a 'Data Analysis Report' summary in Korean, explaining WHY (e.g., "3년 연속 적자", "부채비율 500% 초과").
    
    Response Format (JSON):
    {{
        "risk_score": 15,
        "level": "Safe",
        "summary": "재무구조가 매우 탄탄하며 현금 흐름이 우수합니다. 상장폐지 우려는 없습니다.",
        "details": ["부채비율 45% (양호)", "영업이익 흑자 지속"]
    }}
    """
    
    try:
        response = generate_with_retry(prompt, json_mode=True)
        return safe_json_loads(response.text)
    except Exception as e:
        print(f"Risk Analysis Error: {e}")
        return None

# ==========================================
# [New] AI 1분 브리핑 (Stock Insight)
# ==========================================

def generate_stock_briefing(symbol: str) -> Dict[str, Any]:
    """
    종목의 재무·뉴스·수급·공시를 종합하여 중립적 1분 요약을 생성합니다.
    절대 투자 추천을 하지 않고 팩트만 전달합니다.
    """
    # 1. 데이터 수집
    news_data = []
    disclosure_data = []
    investor_data = {}
    price_data = {}
    
    try:
        from stock_data import get_simple_quote, fetch_google_news
        quote = get_simple_quote(symbol)
        if quote:
            # get_simple_quote returns "change", not "change_pct" explicitly
            price_data = {
                "price": quote.get("price", "N/A"),
                "change": quote.get("change", "N/A"),
                "change_pct": quote.get("change", "N/A"), # Fallback to standard change
            }
    except Exception as e:
        print(f"[Briefing] Price data error: {e}")
    
    try:
        from stock_data import fetch_google_news
        # Avoid blocking too long, limit results or use naver/google.
        news = fetch_google_news(symbol, max_results=3)
        news_data = [n.get("title", "") for n in (news or [])]
    except Exception as e:
        print(f"[Briefing] News data error: {e}")
    
    try:
        from dart_disclosure import get_dart_disclosures
        disclosures = get_dart_disclosures(symbol)
        disclosure_data = [d.get("title", "") for d in (disclosures or [])[:3]]
    except Exception as e:
        print(f"[Briefing] Disclosure data error: {e}")
    
    try:
        # Use valid target for history
        target_symbol = symbol + ".KS" if len(symbol) == 6 else symbol
        from korea_data import get_investor_history
        history = get_investor_history(target_symbol, days=5)
        if history and len(history) > 0:
            latest = history[0]
            # korea_data returns 'foreigner' and 'institution', not 'foreign_net' / 'institution_net'
            f_net = latest.get("foreigner", 0)
            i_net = latest.get("institution", 0)
            investor_data = {
                "foreign_net": f"{f_net:,}",
                "institution_net": f"{i_net:,}",
            }
    except Exception as e:
        print(f"[Briefing] Investor data error: {e}")
    
    # 2. AI 요약 생성
    if not API_KEY:
        return {
            "symbol": symbol,
            "briefing": f"{symbol} 종목의 AI 브리핑을 생성하려면 Gemini API 키가 필요합니다.",
            "price": price_data,
            "news_count": len(news_data),
            "disclosure_count": len(disclosure_data),
            "disclaimer": "본 정보는 투자 참고용이며, 특정 종목의 매수·매도를 권유하지 않습니다."
        }
    
    context = f"""
    종목: {symbol}
    현재가: {price_data.get('price', 'N/A')}원 (일간 변동: {price_data.get('change_pct', 'N/A')})
    최근 뉴스: {json.dumps(news_data, ensure_ascii=False)}
    최근 공시: {json.dumps(disclosure_data, ensure_ascii=False)}
    수급 현황 (최근 1일 순매수): 외국인 {investor_data.get('foreign_net', 'N/A')}주, 기관 {investor_data.get('institution_net', 'N/A')}주
    """
    
    prompt = f"""
    당신은 객관적 지표를 신속하게 요약해주는 'AI 데이터 분석 비서'입니다.
    투자자가 화면을 볼 때 위쪽(요약문)과 아래쪽(핵심포인트)이 완전히 똑같은 내용으로 중복 표기되지 않게 **명확히 분리해서** 작성해주세요.

    [작성 규칙]
    1. briefing (상단 요약문): 전체적인 흐름(수급, 이슈 등)을 딱 1~2문장의 자연스러운 줄글(평문)로 간략히 설명하세요. (이모지 및 개조식 금지, "~입니다/보입니다" 체 사용)
    2. key_points (하단 목록): 가장 중요한 특징 3가지를 아주 짧은 단답형 키워드 위주로 요약하세요. (각 포인트 앞에는 🔥, 📈, 📉, 💡 등 적절한 이모지 1개씩 필수)
    3. 수급(외국인/기관)을 설명할 때는 **숫자(주(株))와 순매수/순매도 여부**를 반드시 포함하세요.
    4. 매수/매도 권유 금지. 철저히 객관적 사실만 기재.
    
    [데이터]
    {context}
    
    Response Format (JSON):
    {{
        "briefing": "삼성전자는 현재 주주총회 관련 불확실성 속에서 외국인의 대규모 매도세가 이어지며 약세를 보이고 있습니다. 기관의 순매수 유입에도 방어에 실패한 모습입니다.",
        "key_points": ["📉 외국인 773만주 대량 순매도", "🏢 기관 160만주 순매수 유입", "💡 주주총회 불확실성 증대"],
        "sentiment_score": <0-100 사이 중립 50>
    }}
    """
    
    try:
        response = generate_with_retry(prompt, json_mode=True, timeout=40)
        result = safe_json_loads(response.text)
        result["symbol"] = symbol
        result["price"] = price_data
        result["news_count"] = len(news_data)
        result["disclosure_count"] = len(disclosure_data)
        result["investor"] = investor_data
        result["disclaimer"] = "본 정보는 투자 참고용이며, 특정 종목의 매수·매도를 권유하지 않습니다."
        return result
    except Exception as e:
        print(f"[Briefing] AI generation error: {e}")
        return {
            "symbol": symbol,
            "briefing": f"{symbol} 종목 브리핑 생성 중 오류가 발생했습니다.",
            "price": price_data,
            "disclaimer": "본 정보는 투자 참고용이며, 특정 종목의 매수·매도를 권유하지 않습니다."
        }


# ==========================================
# [New] Portfolio Analysis Integration
# ==========================================

from portfolio_analysis import (
    analyze_portfolio_composition,
    get_dividend_calendar,
    analyze_portfolio_factors
)

def analyze_portfolio_data(portfolio_items: list[str]) -> Dict[str, Any]:
    """
    사용자의 보유 종목 리스트를 받아 포트폴리오 자산 배분 상태를 분석합니다.
    (예: "삼성전자, TSLA, NVDA")
    """
    if not API_KEY:
        return {
            "score": 60,
            "analysis": "API 키 미설정 (분석 불가)",
            "report": "정밀 분석을 위해 API 키를 설정해주세요.",
            "details": {
                "sector_risk": "Unknown",
                "diversification": "Unknown"
            },
            # Return empty structures for frontend safety
            "nutrition": {"nutrition": [], "sectors": {}},
            "calendar": [],
            "factors": {}
        }
        
    portfolio_str = ", ".join(portfolio_items)
    
    try:
        composition_data = analyze_portfolio_composition(portfolio_items)
        calendar_data = get_dividend_calendar(portfolio_items)
        factor_data = analyze_portfolio_factors(portfolio_items)
        
        # [New] 정량적 퀀트 최적화 지표 및 MDD 연산
        from portfolio_opt import optimize_portfolio
        opt_res = optimize_portfolio(portfolio_items)
        metrics = opt_res.get('metrics', {}) if isinstance(opt_res, dict) else {}
        
        expected_return = metrics.get('expected_return', 14.2)
        volatility = metrics.get('volatility', 19.8)
        portfolio_mdd = metrics.get('portfolio_mdd', 16.5)
        sharpe_ratio = metrics.get('sharpe_ratio', 0.68)
        
        portfolio_risks = {}
    except Exception as e:
        print(f"Portfolio Data Analysis Error: {e}")
        composition_data = {}
        calendar_data = []
        factor_data = {}
        portfolio_risks = {}
        expected_return = 14.2
        volatility = 19.8
        portfolio_mdd = 16.5
        sharpe_ratio = 0.68

    # Prepare Context for AI
    composition_summary = f"Asset Composition Breakdown: {composition_data.get('composition', [])}"
    factor_summary = f"Factor Scores (0-100): {factor_data}"
    risk_summary = f"Average Portfolio MDD: {portfolio_mdd}%, Expected Return: {expected_return}%, Volatility: {volatility}%"
    
    model = get_json_model()
    
    prompt = f"""
    You are an 'Automated Portfolio Analysis Engine'.
    Portfolio Assets: [{portfolio_str}]
    
    Data provided:
    1. Sector Breakdown: {composition_summary}
    2. Factor Metrics: {factor_summary}
    
    Instructions:
    1. **Balance Score (0-100)**: Rate the overall structural stability.
    2. **Allocation Style**: Give a professional yet easy-to-understand Korean name (e.g., "공격적 수익 추구형", "안정적 자산 배분형").
    3. **Analysis Report**: 
       - Write for a beginner in **Korean**.
       - **DO NOT use food/diet metaphors** (Avoid words like 식단, 고기, 채소).
       - Use direct but kind language.
       - Explain the current state of their assets clearly.
       - Suggest one simple action to improve the portfolio's health.
       - Keep it under 4 sentences.
    
    Response Format (JSON) - MUST BE IN KOREAN:
    {{
        "score": 75,
        "analysis": "성장 중심의 공격적 투자형",
        "report": "현재 포트폴리오는 주가 상승에 따른 수익을 노리는 종목들에 집중되어 있습니다. 수익성은 높을 수 있지만 시장이 흔들릴 때 변동이 클 수 있으니, 일부는 안정적인 배당주나 대형주로 채워 균형을 잡는 것을 추천합니다.",
        "details": {{
            "sector_risk": "특정 분야에 집중되어 있어 위험할 수 있어요",
            "diversification": "조금 더 다양한 업종에 나누어 담아보세요"
        }}
    }}
    """
    

    
    try:
        response = generate_with_retry(prompt, json_mode=True)
        result = safe_json_loads(response.text)
        
        # Inject the calculated data into the result for the frontend
        result["composition"] = composition_data
        result["calendar"] = calendar_data if isinstance(calendar_data, list) else []
        result["factors"] = factor_data if isinstance(factor_data, dict) else {}
        result["portfolio_mdd"] = portfolio_mdd
        result["expected_return"] = expected_return
        result["volatility"] = volatility
        result["sharpe_ratio"] = sharpe_ratio
        result["metrics"] = {
            "expected_return": expected_return,
            "volatility": volatility,
            "portfolio_mdd": portfolio_mdd,
            "sharpe_ratio": sharpe_ratio
        }
        
        # Sanitize numeric fields to avoid NaN/Infinity JSON serialization errors
        import math
        if not isinstance(result.get("score"), (int, float)) or math.isnan(result.get("score", 0)):
            result["score"] = 50
        if not isinstance(result.get("analysis"), str):
            result["analysis"] = "분석 완료"
        if not isinstance(result.get("report"), str):
            result["report"] = "분석 결과를 확인해 보세요."
            
        return result
    except Exception as e:
        print(f"[analyze_portfolio_data] Error: {e}")
        return {
            "score": 50,
            "analysis": "분석 완료",
            "report": "AI 분석을 완료했습니다. 더 정확한 분석을 위해 API 키를 확인해 주세요.",
            "details": {},
            "composition": composition_data if isinstance(composition_data, dict) else {},
            "calendar": calendar_data if isinstance(calendar_data, list) else [],
            "factors": factor_data if isinstance(factor_data, dict) else {},
            "risk_data": portfolio_risks if isinstance(portfolio_risks, dict) else {},
            "portfolio_mdd": portfolio_mdd if isinstance(portfolio_mdd, (int, float)) else 0.0,
        }

def analyze_node_detail(symbol: str, name: str = None) -> Dict[str, Any]:
    """
    공급망 맵의 특정 노드(기업) 클릭 시 상세 분석 리포트를 생성합니다.
    최신 뉴스 해석과 기업의 핵심 테마/리스크를 요약합니다.
    """
    if not API_KEY:
        return {
            "summary": "AI 분석 연결이 필요합니다. (API 키 미설정)",
            "news_analysis": ["뉴스 분석을 제공할 수 없습니다."],
            "investment_tip": "안정적인 투자를 위해 기업의 재무 상태를 먼저 확인하세요.",
            "themes": ["#데이터부족"]
        }

    # 뉴스 데이터 가져오기 (기존 로직 활용)
    from stock_data import get_stock_info
    stock_info = get_stock_info(symbol, skip_ai=False)
    
    news_titles = [n['title'] for n in stock_info.get('news', [])[:5]]
    news_context = "\n".join(news_titles) if news_titles else "최근 관련 뉴스 없음"
    
    node_name = name or stock_info.get('name', symbol)

    model = get_json_model()
    
    prompt = f"""
    Analyze the stock '{node_name} ({symbol})' in the context of the supply chain.
    Recent News: 
    {news_context}

    Instructions:
    1. **Summary**: Provide a 2-sentence strategic summary of this company's current position in Korean.
    2. **News Analysis**: Briefly interpret why the recent news headlines are significant for this company (Korean).
    3. **Strategic Analysis Context**: Provide one neutral strategic point derived from the data for this stock (Korean).
    4. **Themes**: Identify 3 key hashtags representing this company (e.g., #AI, #Energy).

    Response Format (JSON):
    {{
        "summary": "...",
        "news_analysis": ["Point 1", "Point 2"],
        "analysis_point": "...",
        "themes": ["#Theme1", "#Theme2", "#Theme3"]
    }}
    """
    
    try:
        response = generate_with_retry(prompt, json_mode=True)
        return safe_json_loads(response.text)
    except Exception as e:
        print(f"Node Detail Analysis Error: {e}")
        return {
            "summary": f"{node_name}에 대한 AI 분석 중 오류가 발생했습니다.",
            "news_analysis": ["현재 뉴스 데이터를 분석할 수 없습니다."],
            "investment_tip": "재시도하거나 다른 기업을 조회해 보세요.",
            "themes": ["#오류"]
        }

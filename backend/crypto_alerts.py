import requests
import json
import os
import traceback
from datetime import datetime
import pytz

try:
    from firebase_config import initialize_firebase, send_multicast_notification
    import firebase_admin
    from firebase_admin import firestore
    from db_manager import get_all_fcm_tokens
except ImportError:
    pass

STATE_FILE = os.path.join(os.path.dirname(__file__), 'crypto_state.json')

# 코인별 한글명 및 연관 주식(실제 종목코드) 매핑
CRYPTO_MAP = {
    "KRW-BTC": {"name": "비트코인", "threshold": 0.05, "stocks": "우리기술투자, 한화투자증권", "primary_stock": "우리기술투자", "primary_code": "041190"},
    "KRW-ETH": {"name": "이더리움", "threshold": 0.05, "stocks": "우리기술투자", "primary_stock": "우리기술투자", "primary_code": "041190"},
    "KRW-XRP": {"name": "리플", "threshold": 0.10, "stocks": "갤럭시아머니트리, 다날", "primary_stock": "갤럭시아머니트리", "primary_code": "094480"},
    "KRW-DOGE": {"name": "도지코인", "threshold": 0.10, "stocks": "다날, 갤럭시아머니트리", "primary_stock": "다날", "primary_code": "064260"},
    "KRW-SOL": {"name": "솔라나", "threshold": 0.10, "stocks": "갤럭시아머니트리", "primary_stock": "갤럭시아머니트리", "primary_code": "094480"},
}


def _format_krw_coin_price(price) -> str:
    try:
        p = float(price or 0)
    except Exception:
        return ""
    if p <= 0:
        return ""
    if p >= 100_000_000:
        eok = int(p // 100_000_000)
        man = int((p % 100_000_000) // 10_000)
        return f"{eok}억 {man:,}만원" if man > 0 else f"{eok}억원"
    if p >= 10_000:
        return f"{int(round(p)):,}원"
    if p >= 100:
        return f"{p:,.0f}원"
    return f"{p:,.1f}원"

def load_state() -> dict:
    if os.path.exists(STATE_FILE):
        try:
            with open(STATE_FILE, 'r', encoding='utf-8') as f:
                return json.load(f)
        except Exception:
            return {}
    return {}

def save_state(state: dict):
    try:
        with open(STATE_FILE, 'w', encoding='utf-8') as f:
            json.dump(state, f, ensure_ascii=False, indent=2)
    except Exception as e:
        print(f"[Crypto] Failed to save state: {e}")

def check_crypto_surge():
    """업비트 API를 호출하여 급등 코인을 체크하고 알림을 보냅니다."""
    kst = pytz.timezone('Asia/Seoul')
    now = datetime.now(kst)
    today_str = now.strftime('%Y-%m-%d')
    
    state = load_state()
    # 날짜가 바뀌면 상태 초기화
    if state.get("date") != today_str:
        state = {"date": today_str, "alerted_coins": []}
        
    markets = ",".join(CRYPTO_MAP.keys())
    url = f"https://api.upbit.com/v1/ticker?markets={markets}"
    headers = {"accept": "application/json"}
    
    try:
        res = requests.get(url, headers=headers, timeout=5)
        if res.status_code != 200:
            print(f"[Crypto] Upbit API error: {res.status_code}")
            return
            
        data = res.json()
        for item in data:
            market = item.get("market")
            change_rate = item.get("signed_change_rate", 0) # 0.05 = 5%
            
            if market in CRYPTO_MAP:
                config = CRYPTO_MAP[market]
                threshold = config["threshold"]
                
                # 급등/급락 감지 및 당일 알림 발송 이력 확인
                if abs(change_rate) >= threshold and market not in state["alerted_coins"]:
                    # 발송 처리
                    coin_name = config["name"]
                    percent_str = f"{change_rate * 100:+.1f}%"
                    stocks = config["stocks"]
                    primary_stock = config.get("primary_stock") or stocks.split(",")[0].strip()
                    primary_code = config.get("primary_code") or ""
                    price_str = _format_krw_coin_price(item.get("trade_price"))
                    price_part = f" 현재가 {price_str}" if price_str else ""
                    target_url = f"/discovery?q={primary_code}" if primary_code else "/signals"
                    
                    if change_rate > 0:
                        title = f"🔥 [코인 급등] {coin_name} {percent_str} (업비트)"
                        body = (
                            f"📌 {coin_name}{price_part} ({percent_str}) 급등 포착\n"
                            f"📌 월요일 주목 관련주: {stocks}\n"
                            f"💡 [시장해석] 주말 가상자산 강세로 월요일 시초가 관련 테마주 변동성 확대 주목"
                        )
                    else:
                        title = f"🚨 [코인 급락] {coin_name} {percent_str} (업비트)"
                        body = (
                            f"📌 {coin_name}{price_part} ({percent_str}) 급락 포착\n"
                            f"📌 월요일 하락 주의 관련주: {stocks}\n"
                            f"💡 [시장해석] 주말 가상자산 약세로 월요일 시초가 관련 테마주 하락 출발·변동성 주의"
                        )
                    
                    print(f"[Crypto] 변동 포착: {title}")
                    
                    # Firebase 알림 전송 (send_multicast_notification 내부에서 Firestore alerts 1회 저장까지 자동 처리)
                    try:
                        initialize_firebase()
                        
                        # DB에서 'pref_whale_alert' 켜둔 사용자들의 토큰 모으기
                        tokens = get_all_fcm_tokens(require_whale_alert=True)
                        push_data = {
                            "type": "crypto_alert",
                            "symbol": primary_code or coin_name,
                            "coin_name": coin_name,
                            "primary_stock": primary_stock,
                            "url": target_url,
                            "is_global": "true",
                        }
                        if tokens:
                            send_multicast_notification(tokens, title, body, push_data)
                            print(f"[Crypto] Sent multicast alert to {len(tokens)} tokens -> {target_url}")
                        else:
                            send_multicast_notification([], title, body, push_data, silent_store_only=True)
                            print("[Crypto] No tokens subscribed; stored alert to Firestore center only.")
                    except Exception as e:
                        print(f"[Crypto] Firebase push error: {e}")
                    
                    # 상태 업데이트 (중복 발송 방지)
                    state["alerted_coins"].append(market)
                    save_state(state)
                    
    except Exception as e:
        print(f"[Crypto] Exception checking surge: {e}")
        traceback.print_exc()

if __name__ == "__main__":
    check_crypto_surge()

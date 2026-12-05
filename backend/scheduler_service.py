import sys
try:
    if sys.stdout and hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    if sys.stderr and hasattr(sys.stderr, 'reconfigure'):
        sys.stderr.reconfigure(encoding='utf-8', errors='replace')
except Exception:
    pass

import os
import json
import time
import threading
import requests
from datetime import datetime
from typing import Optional, List, Dict
import pytz
import yfinance as yf
from firebase_admin import messaging
from db_manager import get_db_connection, get_watchlist, get_user_fcm_tokens, get_all_users
from stock_data import get_simple_quote, get_korean_stock_name
from firebase_config import send_multicast_notification, initialize_firebase
from fx_api import get_alpha_vantage_fx
from holiday_checker import is_holiday
from system_watchdog import update_heartbeat
from korea_data import get_top_trending_themes

def is_korean_stock(symbol: str) -> bool:
    """숫자 6자리의 한국 주식 코드(접미사 .KS/.KQ 포함) 판별"""
    clean_sym = symbol.split('.')[0] if '.' in symbol else symbol
    return clean_sym.isdigit() and len(clean_sym) == 6

def _resolve_etf_info(symbol: str) -> Optional[Dict]:
    """관심종목에 등록된 종목이 국내/해외 ETF인 경우 ETF 이름과 실시간 NAV/괴리율 정보를 반환"""
    try:
        clean_sym = symbol.split('.')[0].strip().upper()
        from rank_data import get_etf_ranking, CACHE_KR_ETFS, CACHE_US_ETFS
        if clean_sym.isdigit() and len(clean_sym) == 6:
            kr_list = CACHE_KR_ETFS.get("data") or get_etf_ranking("KR")
            for item in (kr_list or []):
                if str(item.get("symbol", "")).strip() == clean_sym:
                    return {
                        "name": item.get("name"),
                        "nav": item.get("nav"),
                        "nav_gap": item.get("nav_gap"),
                        "nav_gap_num": item.get("nav_gap_num", 0.0)
                    }
        else:
            us_list = CACHE_US_ETFS.get("data") or get_etf_ranking("US")
            for item in (us_list or []):
                if str(item.get("symbol", "")).strip().upper() == clean_sym:
                    return {
                        "name": item.get("name"),
                        "nav": item.get("nav"),
                        "nav_gap": item.get("nav_gap"),
                        "nav_gap_num": item.get("nav_gap_num", 0.0)
                    }
    except Exception:
        pass
    return None

def is_market_holiday(market: str) -> bool:
    """국가별 주요 시장 휴장일 여부 확인 (2024-2025 주요 공휴일)"""
    if market == "KR":
        now = datetime.now(pytz.timezone('Asia/Seoul'))
        date_str = now.strftime('%m-%d')
        # 한국 주요 휴장일 (2024-2025 고정/추정)
        kr_holidays = [
            '01-01', '03-01', '04-10', '05-01', '05-05', '05-06', '06-06', 
            '08-15', '10-03', '10-09', '12-25'
        ]
        return date_str in kr_holidays
    else:
        # 미국 동부 시간 기준 날짜로 판별 (한국 토요일 새벽=미국 금요일 오후 대응)
        now = datetime.now(pytz.timezone('America/New_York'))
        date_str = now.strftime('%m-%d')
        # 미국 주요 휴장일
        us_holidays = [
            '01-01', '01-15', '02-19', '03-29', '05-27', '06-19', 
            '07-04', '09-02', '11-28', '12-25'
        ]
        return date_str in us_holidays
    return False

def calculate_watchlist_performance(user_id: str, market: str):
    """사용자의 관심종목 시장별 오늘의 수익 현황 및 누적 수익 합계 계산"""
    watchlist = get_watchlist(user_id)
    if not watchlist: return None
    
    items_perf = []
    total_daily_change = 0
    total_profit_amt = 0 # 누적 수익금 합계 (수량 반영)
    total_buy_value = 0 # 총 매수 금액
    total_current_value = 0 # 총 현재 가치
    count = 0
    
    for row in watchlist:
        sym = row[0]
        added_price = float(row[1] or 0)
        quantity = float(row[2] or 1) # 기본값 1주
        purchases = row[3] if len(row) > 3 else []
        
        # Throttling: 봇 차단 회피를 위한 0.2초 지연
        time.sleep(0.2)
        
        is_kr = is_korean_stock(sym)
        if (market == "KR" and not is_kr) or (market == "US" and is_kr):
            continue
            
        quote = get_simple_quote(sym)
        if not quote:
            # Fallback: API 차단 시 백엔드 내부의 주가 메모리 캐시(STOCK_DATA_CACHE) 활용
            from stock_data import STOCK_DATA_CACHE
            cached_data = None
            cache_keys = [sym, f"v3_{sym}"]
            for key in cache_keys:
                if key in STOCK_DATA_CACHE:
                    cached_data = STOCK_DATA_CACHE[key][0]
                    break
            
            if cached_data:
                print(f"[Scheduler-Fallback] yfinance/Naver failed for {sym}. Using memory cache.")
                quote = {
                    "price": cached_data.get("price", "-"),
                    "change": cached_data.get("change", "0.00%"),
                    "change_percent": cached_data.get("change_percent", "0.00%"),
                    "name": cached_data.get("name", sym)
                }
            else:
                # 최후의 수단: 데이터베이스(added_price) 정보 대입
                print(f"[Scheduler-Fallback] No memory cache for {sym}. Using fallback values.")
                quote = {
                    "price": added_price if added_price > 0 else "-",
                    "change": "0.00%",
                    "name": sym
                }
        
        try:
            curr_p = float(str(quote.get('price', 0)).replace(',', ''))
            change_p = float(str(quote.get('change', '0')).replace('%', '').replace('+', ''))
            
            total_item_profit = 0
            total_item_buy_value = 0
            total_item_qty = 0
            purchases_details = []
            
            if purchases and len(purchases) > 0:
                for idx, p in enumerate(purchases):
                    try:
                        p_qty = float(p.get("quantity", 0))
                        p_bp = float(p.get("buy_price", 0))
                        if p_qty > 0 and p_bp > 0:
                            total_item_qty += p_qty
                            total_item_buy_value += (p_bp * p_qty)
                            p_profit = (curr_p - p_bp) * p_qty
                            total_item_profit += p_profit
                            purchases_details.append({
                                "idx": idx + 1,
                                "qty": p_qty,
                                "buy_price": p_bp,
                                "profit": p_profit,
                                "perf": (p_profit / (p_bp * p_qty)) * 100
                            })
                    except: pass
            else:
                if added_price and added_price > 0:
                    total_item_qty = quantity
                    total_item_buy_value = added_price * quantity
                    total_item_profit = (curr_p - added_price) * quantity
                    purchases_details.append({
                        "idx": 1,
                        "qty": quantity,
                        "buy_price": added_price,
                        "profit": total_item_profit,
                        "perf": (total_item_profit / total_item_buy_value) * 100
                    })

            etf_meta = _resolve_etf_info(sym)
            resolved_name = (etf_meta.get("name") if etf_meta else None) or get_korean_stock_name(sym) or quote.get('name', sym)
            nav_gap_str = etf_meta.get("nav_gap") if (etf_meta and etf_meta.get("nav_gap") and etf_meta.get("nav_gap") != "+0.00%") else ""

            item = {
                "symbol": sym,
                "name": resolved_name,
                "nav_gap": nav_gap_str,
                "current_price": curr_p,
                "daily_change": change_p,
                "added_price": (total_item_buy_value / total_item_qty) if total_item_qty > 0 else added_price,
                "quantity": total_item_qty if total_item_qty > 0 else quantity,
                "purchases_details": purchases_details
            }
            
            # 수량을 반영한 누적 수익 및 가치 계산
            if total_item_buy_value > 0:
                item["price_diff"] = total_item_profit
                item["added_perf"] = (total_item_profit / total_item_buy_value) * 100
                
                total_profit_amt += total_item_profit
                total_buy_value += total_item_buy_value
                total_current_value += (curr_p * total_item_qty)
                
            items_perf.append(item)
            total_daily_change += change_p
            count += 1
        except: continue
        
    if count == 0: return None
    
    portfolio_return = None
    if total_buy_value > 0:
        portfolio_return = ((total_current_value - total_buy_value) / total_buy_value) * 100
        
    return {
        "avg_daily_change": total_daily_change / count,
        "total_profit_amt": total_profit_amt,
        "portfolio_return": portfolio_return,
        "items": items_perf,
        "count": count
    }

def send_opening_notification(market: str):
    """시장 시작 시가 알림 발송"""
    initialize_firebase()
    print(f"[Scheduler] Sending {market} market opening prices...")
    
    fx_rate = 1350.0
    if market == "US":
        try:
            fx_quote = get_simple_quote("USDKRW=X")
            if fx_quote and fx_quote.get('price') and fx_quote['price'] != "-":
                fx_rate = float(str(fx_quote['price']).replace(',', ''))
        except Exception as e:
            print(f"[Scheduler] Failed to fetch fx_rate: {e}")
    
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("""
        SELECT DISTINCT user_id FROM watchlist
        WHERE user_id IS NOT NULL AND user_id != ''
        UNION
        SELECT DISTINCT user_id FROM fcm_tokens
        WHERE user_id IS NOT NULL AND user_id != ''
    """)
    user_ids = [row[0] for row in cursor.fetchall()]
    conn.close()
    
    for user_id in user_ids:
        watchlist = get_watchlist(user_id) or []
        
        items_info = []
        target_symbols = []
        for row in watchlist:
            symbol = row[0]
            if is_korean_stock(symbol) and market == "US": continue
            if not is_korean_stock(symbol) and market == "KR": continue
            
            target_symbols.append(symbol)
            quote = get_simple_quote(symbol)
            if quote:
                price = quote.get('price', 0)
                etf_meta = _resolve_etf_info(symbol)
                name = (etf_meta.get("name") if etf_meta else None) or get_korean_stock_name(symbol) or symbol
                
                # Add currency formatting
                if market == "US":
                    try:
                        price_float = float(price)
                        price_str = f"${price_float:,.2f}"
                        krw_price = price_float * fx_rate
                        if krw_price >= 10000:
                            krw_str = f"약 {krw_price/10000:,.1f}만원"
                        else:
                            krw_str = f"약 {krw_price:,.0f}원"
                        price_str += f" ({krw_str})"
                    except ValueError:
                        price_str = f"${price}" if not str(price).startswith("$") else str(price)
                else:
                    try:
                        price_float = float(price)
                        price_str = f"{price_float:,.0f}원"
                    except ValueError:
                        price_str = f"{price}원" if not str(price).endswith("원") else str(price)

                if etf_meta and etf_meta.get("nav_gap") and etf_meta.get("nav_gap") != "+0.00%":
                    price_str += f" [NAV 괴리율 {etf_meta['nav_gap']}]"
                    
                items_info.append(f"• {name}: {price_str}")
        
        # 해당 국가 관심종목이 없더라도 장시작 대표 지수 시황을 기본 제공하여 장시작 알림이 누락되지 않도록 보장
        if not items_info:
            if market == "US":
                for idx_sym, idx_name in [("^IXIC", "나스닥 종합"), ("^GSPC", "S&P 500"), ("^DJI", "다우존스")]:
                    q = get_simple_quote(idx_sym)
                    if q and q.get("price") and q.get("price") != "-":
                        chg = q.get("change_percent") or q.get("change") or "0.00%"
                        items_info.append(f"• {idx_name}: {q['price']} ({chg})")
                items_info.append(f"• 원/달러 환율: {fx_rate:,.1f}원")
            else:
                try:
                    from korea_data import get_korean_market_indices
                    kr_idx = get_korean_market_indices() or {}
                    for k_key, k_label in [("kospi", "코스피 지수"), ("kosdaq", "코스닥 지수")]:
                        info = kr_idx.get(k_key, {})
                        if info and info.get("value"):
                            items_info.append(f"• {k_label}: {info.get('value')} ({info.get('percent', '0.00%')})")
                except Exception:
                    pass
                if not items_info:
                    items_info.append("• 정규장 시가 데이터 집계 완료")
        
        # [실적/배당 일정 탐지 통합]
        event_lines = []
        if target_symbols:
            try:
                from routes.market import get_watchlist_events
                symbols_str = ",".join(target_symbols)
                res = get_watchlist_events(symbols_str)
                if res.get("status") == "success":
                    all_events = res.get("data", [])
                    import datetime
                    import pytz
                    kst = pytz.timezone('Asia/Seoul')
                    today_str = datetime.datetime.now(kst).strftime("%Y-%m-%d")
                    yesterday_str = (datetime.datetime.now(kst) - datetime.timedelta(days=1)).strftime("%Y-%m-%d")
                    
                    for ev in all_events:
                        # 오늘 일정(yfinance 등 미래 일정)이거나, 어제 오후에 뜬 공시(DART)인 경우 알림
                        if ev.get("date") == today_str or (ev.get("source") == "DART" and ev.get("date") == yesterday_str):
                            event_emoji = "📈" if ev.get("type") == "earnings" else "💰" if ev.get("type") == "dividend" else "🔔"
                            detail = ev.get("detail", "")
                            # Clean up detail string slightly for compact notification display
                            detail = detail.replace(" (DART 확정✅)", "").replace(" (DART)", "").replace(" (yfinance)", "")
                            event_lines.append(f"💡 {event_emoji} {ev.get('name')}: {detail}")
            except Exception as e:
                print(f"[Scheduler-Error] Failed to fetch events for opening notification: {e}")
        
        market_name = "국내" if market == "KR" else "해외"
        title = f"☀️ {market_name} 장시작! 시가 알림"
        header_desc = f"오늘 {market_name} 관심종목 시가입니다." if target_symbols else f"오늘 {market_name} 증시 개장 시황입니다."
        body = f"{header_desc}\n\n" + "\n".join(items_info[:10])
        if len(items_info) > 10:
            body += f"\n외 {len(items_info)-10}개 더 있음"
            
        if event_lines:
            body += "\n\n📅 오늘의 주요 일정:\n" + "\n".join(event_lines[:5])
            if len(event_lines) > 5:
                body += f"\n외 {len(event_lines)-5}개 일정 더 있음"

        body += "\n\n(단순 시황 참고용 · 종목 추천 아님)"
            
        tokens_data = get_user_fcm_tokens(user_id)
        if tokens_data:
            # 장시작 알림은 pref_price(가격알림) 권한으로 필터 (pref_closing 아님!)
            tokens = [t['token'] for t in tokens_data if t.get('pref_price', True)]
            if tokens:
                send_multicast_notification(
                    tokens,
                    title,
                    body,
                    {"type": "market_open", "url": "/watchlist", "is_global": False},
                    target_users=[user_id]
                )
                try:
                    conn = get_db_connection()
                    cursor = conn.cursor()
                    cursor.execute("""
                        INSERT INTO alert_history (user_id, symbol, type, message, current_price, buy_price, threshold)
                        VALUES (?, ?, 'market', ?, 0, 0, 0)
                    """, (user_id, market_name, f"{title}\n{body}"))
                    conn.commit()
                    conn.close()
                except Exception as e:
                    print(f"[Scheduler-Error] Failed to save open alert to DB: {e}")

def get_market_major_investor_trend():
    """
    네이버 금융 실시간 모바일 API를 통해 코스피/코스닥의 당일 외국인, 기관, 개인 순매수 데이터를 안전하게 수집합니다.
    단위: 억 원
    """
    import urllib.request
    import json
    
    flow_data = {
        "kospi": {"foreign": 0, "institution": 0, "personal": 0},
        "kosdaq": {"foreign": 0, "institution": 0, "personal": 0}
    }
    
    def _parse_val(v_str):
        if not v_str: return 0
        try:
            return int(str(v_str).replace(',', '').replace('+', ''))
        except:
            return 0
            
    for m_key, m_code in [("kospi", "KOSPI"), ("kosdaq", "KOSDAQ")]:
        try:
            req = urllib.request.Request(
                f"https://m.stock.naver.com/api/index/{m_code}/trend",
                headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"}
            )
            with urllib.request.urlopen(req, timeout=3) as res:
                if res.status == 200:
                    d = json.loads(res.read().decode('utf-8'))
                    f_val = _parse_val(d.get("foreignValue"))
                    i_val = _parse_val(d.get("institutionalValue"))
                    p_val = _parse_val(d.get("personalValue"))
                    if p_val == 0 and (f_val != 0 or i_val != 0):
                        p_val = -(f_val + i_val)
                    flow_data[m_key] = {
                        "foreign": f_val,
                        "institution": i_val,
                        "personal": p_val
                    }
        except Exception as e:
            print(f"[Scheduler-Trend] Failed to fetch {m_code} trend: {e}")
            
    return flow_data

def format_krw_amount_korean(amt_eok):
    """억 원 단위 숫자를 +1.9조원, -2.3조원, +5,120억원 등 가독성 높은 우리말 표기로 변환"""
    sign = "+" if amt_eok > 0 else "-" if amt_eok < 0 else ""
    abs_v = abs(amt_eok)
    if abs_v >= 10000:
        jo = abs_v / 10000.0
        return f"{sign}{jo:.1f}조원"
    elif abs_v > 0:
        return f"{sign}{abs_v:,.0f}억원"
    else:
        return "0원"

def generate_market_closing_diagnosis(market, kospi_info, kosdaq_info, flow_data, fx_rate):
    """
    지수 등락률, 외국인/기관 수급 방향, 환율 변동을 종합 분석하여
    전문 애널리스트 데스크 브리핑 수준의 품격 있는 시장 해석을 자동 생성합니다.
    """
    if market == "KR":
        k_pct_str = kospi_info.get("percent", "0.00%").replace("%", "").replace("+", "")
        try:
            k_pct = float(k_pct_str)
        except:
            k_pct = 0.0
            
        k_flow = flow_data.get("kospi", {})
        frgn = k_flow.get("foreign", 0)
        inst = k_flow.get("institution", 0)
        
        # 1. 외인 & 기관 동반 순매도 (쌍끌이 매도)
        if frgn < -1000 and inst < -1000:
            if k_pct < -1.0:
                diagnosis = "메이저 양매도 출회로 지수 하방 압력 심화 · 단기 리스크 관리 및 방어적 관망세 권장"
                sentiment = "risk_off"
            else:
                diagnosis = "외인·기관 동반 차익 매물 출회 속 지수 숨고르기 · 대형주 중심 차별화 장세"
                sentiment = "neutral"
        # 2. 외인 & 기관 동반 순매수 (쌍끌이 매수)
        elif frgn > 1000 and inst > 1000:
            diagnosis = "외인·기관 쌍끌이 대규모 순매수 유입 · 실적주 및 주도 섹터 중심 강한 반등 모멘텀"
            sentiment = "risk_on"
        # 3. 외국인 단독 순매수 주도
        elif frgn > 1000:
            diagnosis = "외국인 스마트머니 집중 유입 지속 · 반도체/대형 기술주 중심 순환매 주도"
            sentiment = "risk_on"
        # 4. 기관 단독 순매수
        elif inst > 1000:
            diagnosis = "기관계 프로그램 저가 매수세 유입 · 코스피 하방 지지력 테스트 국면"
            sentiment = "neutral"
        # 5. 개인만 대규모 순매수
        elif frgn < -2000:
            diagnosis = "외인 대량 차익실현 매물을 개인이 흡수 · 변동성 확대 주의 및 지지선 확인 필요"
            sentiment = "cautious"
        else:
            if k_pct > 0.5:
                diagnosis = "투자심리 개선 속 견조한 상승 마감 · 주요 업종별 순환매 흐름 지속"
                sentiment = "risk_on"
            elif k_pct < -0.5:
                diagnosis = "거시 환경 변동성 속 지수 조정 마감 · 실적 우량주 위주 선별적 대응 유효"
                sentiment = "cautious"
            else:
                diagnosis = "뚜렷한 모멘텀 부재 속 보합권 혼조세 · 실적 발표 및 글로벌 매크로 이벤트 대기"
                sentiment = "neutral"
                
        return diagnosis, sentiment
    else:
        # 미국장 진단
        return "글로벌 금리 및 경기 지표 추이에 따른 기술주/가치주 섹터별 로테이션 장세", "neutral"


def send_closing_notification(market: str, target_user_id: Optional[str] = None):
    """시장 마감 리포트 발송 로직 (1. 시장·섹터 지수 결산 / 2. 내 관심종목 결산 2분할 발송)"""
    initialize_firebase()
    import os, json
    kst_now = datetime.now(pytz.timezone('Asia/Seoul'))
    today_kst = kst_now.strftime('%Y-%m-%d')
    market_kr_label = "국내" if market == "KR" else "해외"

    if target_user_id is None:
        try:
            conn_chk = get_db_connection()
            cur_chk = conn_chk.cursor()
            cur_chk.execute(
                """
                SELECT COUNT(*) FROM alert_history
                WHERE date(triggered_at, '+9 hours') = ?
                  AND type = 'market'
                  AND message LIKE ?
                """,
                (today_kst, f"%[시장·지수 결산] {market_kr_label}%"),
            )
            already_cnt = cur_chk.fetchone()[0]
            conn_chk.close()
            if already_cnt and already_cnt > 0:
                print(f"[Scheduler] ⏭️ {today_kst} {market} 장마감 결산 알림이 이미 발송 완료(DB {already_cnt}건)되어 중복 발송을 건너뜁니다.")
                return
        except Exception as chk_e:
            print(f"[Scheduler-Warn] Closing notification DB dedupe check error: {chk_e}")

        # 상태 파일에도 즉시 기록하여 재시작 시 중복/누락 완벽 제어
        try:
            st_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "scheduler_service_state.json")
            st_data = {}
            if os.path.exists(st_path):
                with open(st_path, "r", encoding="utf-8") as f:
                    st_data = json.load(f)
            st_key = "last_run_close_kr" if market == "KR" else "last_run_close_us"
            st_data[st_key] = today_kst
            with open(st_path, "w", encoding="utf-8") as f:
                json.dump(st_data, f, ensure_ascii=False, indent=2)
        except Exception:
            pass

    print(f"[Scheduler] Generating hybrid {market} market closing report (target_user_id={target_user_id})...")
    
    # 공통 기본 지표 캐싱
    kr_indices = {}
    try:
        from korea_data import get_korean_market_indices
        kr_indices = get_korean_market_indices() or {}
    except Exception as e:
        print(f"[Scheduler-Error] Failed to get KR market indices: {e}")
    
    # 안전 지표 조회 헬퍼 (차단 대비)
    def get_safe_quote(sym: str, default_price="-", default_change="0.00%", default_change_val="0.00"):
        try:
            import time
            time.sleep(0.1)
            quote = get_simple_quote(sym)
            if quote and quote.get("price") and quote["price"] != "-":
                return quote
        except Exception as e:
            print(f"[Scheduler-SafeQuote] Error fetching {sym}: {e}")
        
        # Fallback: 백엔드 캐시 조회 시도
        try:
            from stock_data import STOCK_DATA_CACHE
            cached_key = f"v3_{sym}" if not sym.startswith("^") else sym
            if cached_key in STOCK_DATA_CACHE:
                cached_data = STOCK_DATA_CACHE[cached_key][0]
                return {
                    "price": cached_data.get("price", default_price),
                    "change": cached_data.get("change", default_change),
                    "change_percent": cached_data.get("change_percent", default_change),
                    "regular_change": cached_data.get("regular_change", default_change_val)
                }
        except:
            pass
            
        return {"price": default_price, "change": default_change, "percent": default_change, "regular_change": default_change_val}

    # Extract KOSPI and KOSDAQ info safely
    kospi_info = kr_indices.get("kospi", {}) if isinstance(kr_indices, dict) else {}
    kosdaq_info = kr_indices.get("kosdaq", {}) if isinstance(kr_indices, dict) else {}
    
    def _format_index(idx_info, default_name):
        if not idx_info: return f"{default_name}: -"
        val = idx_info.get("value", "0.00")
        chg = idx_info.get("change", "0.00")
        pct = idx_info.get("percent", "0.00%")
        sign = "+" if idx_info.get("direction") == "Up" else "-" if idx_info.get("direction") == "Down" else ""
        return f"{default_name}: {val} ({sign}{chg} / {pct})"
        
    # 글로벌 마켓 데이터 캐시 활용 (나스닥, S&P500 등 고속 조회)
    try:
        from stock_data import get_market_data
        md = get_market_data() or []
        md_dict = {item['label']: item for item in md if isinstance(item, dict) and 'label' in item}
    except Exception as e:
        md_dict = {}

    def _format_us_index(default_name, md_label=None, yf_sym=None):
        if md_label and md_label in md_dict:
            data = md_dict[md_label]
            if data.get("value") not in ["준비중", "-", "0.00"]:
                return f"{default_name}: {data['value']} ({data.get('change', '0.00%')})"
        if yf_sym and market == "US":
            quote = get_safe_quote(yf_sym)
            if quote and quote.get("price") != "-":
                val = quote.get("price", "0.00")
                pct = quote.get("change_percent", quote.get("change", "0.00%"))
                chg_val = quote.get("regular_change", 0)
                try:
                    chg_val_f = float(chg_val)
                    sign = "+" if chg_val_f >= 0 else ""
                    chg_str = f"{sign}{chg_val_f:.2f}"
                except:
                    chg_str = "0.00"
                return f"{default_name}: {val} ({chg_str} / {pct})"
        return f"{default_name}: -"

    def _get_raw_val(md_label, fallback="0.00", yf_sym=None):
        if md_label and md_label in md_dict:
            d = md_dict[md_label]
            if d.get("value") not in ["준비중", "-", "0.00"]:
                return {"price": str(d["value"]), "change": str(d.get("change", "0.00%"))}
        if yf_sym and market == "US":
            quote = get_safe_quote(yf_sym, default_price=fallback)
            if quote and quote.get("price") != "-":
                return quote
        return {"price": fallback, "change": "0.00%"}

    fx_dict = get_alpha_vantage_fx()
    if not fx_dict or fx_dict.get("price") in ["-", "0.00", None]:
        if "USD/KRW" in md_dict:
            fx_dict = {"price": str(md_dict["USD/KRW"].get("value", "1,350")), "change": str(md_dict["USD/KRW"].get("change", "0.00%"))}
        else:
            fx_dict = {"price": "1,350", "change": "0.00%"}

    common = {
        "KOSPI": _format_index(kospi_info, "코스피"),
        "KOSDAQ": _format_index(kosdaq_info, "코스닥"),
        "DOW": _format_us_index("다우존스", "DOW", "^DJI"),
        "NASDAQ": _format_us_index("나스닥", "NASDAQ", "^IXIC"),
        "SP500": _format_us_index("S&P500", "S&P 500", "^GSPC"),
        "SOX": _format_us_index("반도체지수", "SOX", "^SOX"),
        "TNX": _get_raw_val("미 10년 국채금리", "4.20", "^TNX"),
        "OIL": _get_raw_val("WTI 유가", "0.00", "CL=F"),
        "FX": fx_dict,
        "TSLA": _get_raw_val("TSLA", "0.00", "TSLA")
    }

    # 당일 시장 전체 외국인/기관/개인 수급 및 전문 진단 산출
    flow_data = get_market_major_investor_trend() if market == "KR" else {}
    diagnosis, sentiment = generate_market_closing_diagnosis(market, kospi_info, kosdaq_info, flow_data, common['FX'].get('price', '1350'))

    if target_user_id:
        user_ids = [target_user_id]
    else:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("""
            SELECT DISTINCT user_id FROM watchlist
            WHERE user_id IS NOT NULL AND user_id != ''
            UNION
            SELECT DISTINCT user_id FROM fcm_tokens
            WHERE user_id IS NOT NULL AND user_id != ''
        """)
        user_ids = [row[0] for row in cursor.fetchall()]
        conn.close()
    
    for user_id in user_ids:
        try:
            perf = calculate_watchlist_performance(user_id, market)
            
            symbols = [item['symbol'] for item in perf["items"]] if perf else []
            clean_symbols = [s.split('.')[0] if '.' in s else s for s in symbols]
            unit = "원" if market == "KR" else "$"
            market_name = "국내" if market == "KR" else "해외"

            # -----------------------------------------------------------------
            # 1. [알림 1] 시장 및 내 관심종목 관련 지수 결산 (줄바꿈 꼬임 없는 1줄 정렬형)
            # -----------------------------------------------------------------
            title_market = f"📊 [시장·지수 결산] {market_name}"

            if market == "KR":
                kospi_clean = common['KOSPI'].replace("코스피: ", "").strip()
                kosdaq_clean = common['KOSDAQ'].replace("코스닥: ", "").strip()
                idx_lines = [
                    f"📈 코스피 {kospi_clean}",
                    f"📈 코스닥 {kosdaq_clean}"
                ]
                fx_val = common['FX'].get('price', '1,350')
                macro_items = [f"💵 환율 {fx_val}원"]
            else:
                nasdaq_clean = common['NASDAQ'].replace("나스닥: ", "").strip()
                sp500_clean = common['SP500'].replace("S&P500: ", "").strip()
                idx_lines = [
                    f"🇺🇸 나스닥 {nasdaq_clean}",
                    f"🇺🇸 S&P500 {sp500_clean}"
                ]
                macro_items = []

            # 사용자 관심종목(일반 주식 + ETF 포함) 섹터 기반 연관 매크로/섹터 지표 동적 선별
            item_names_joined = " ".join(str(it.get("name", "")) for it in (perf.get("items", []) if perf else []))
            is_semi = (market == "US" and not perf) or any(s in ['005930', '000660', '042700', '091160', '396500', 'NVDA', 'AMD', 'TSM', 'SOXL', 'SOXX', 'SMH', 'SOXS'] for s in clean_symbols) or ("반도체" in item_names_joined or "SOX" in item_names_joined.upper())
            is_battery = any(s in ['373220', '006400', '086520', '247540', '003670', '305720', '305540', 'TSLA', 'TSLL'] for s in clean_symbols) or ("2차전지" in item_names_joined or "배터리" in item_names_joined or "테슬라" in item_names_joined)
            is_tech = any(s in ['AAPL', 'MSFT', 'AMZN', 'GOOGL', '035720', '035420', 'QQQ', 'TQQQ', 'SQQQ', 'SPY', 'SCHD', 'TLT', 'TMF', '360750', '133690'] for s in clean_symbols) or any(k in item_names_joined for k in ["나스닥", "S&P", "빅테크", "AI", "채권", "국채", "금리"]) or market == "US"
            is_heavy = any(s in ['010140', '329180', '042660', '009540', 'XLE'] for s in clean_symbols) or any(k in item_names_joined for k in ["조선", "중공업", "원유", "에너지", "방산"])

            if is_semi and common['SOX'] and common['SOX'] != "반도체지수: -":
                macro_items.append(f"반도체 {common['SOX'].replace('반도체지수: ', '')}")
            if is_battery and common['TSLA'].get('change'):
                macro_items.append(f"테슬라 {common['TSLA'].get('change')}")
            if is_tech and common['TNX'].get('price'):
                macro_items.append(f"美금리 {common['TNX'].get('price')}%")
            if (is_heavy or len(macro_items) < 2) and common['OIL'].get('change'):
                macro_items.append(f"🛢️ 유가 {common['OIL'].get('change')}")

            supply_market_line = ""
            if market == "KR":
                k_flow = flow_data.get("kospi", {})
                frgn_str = format_krw_amount_korean(k_flow.get("foreign", 0))
                inst_str = format_krw_amount_korean(k_flow.get("institution", 0))
                retail_str = format_krw_amount_korean(k_flow.get("personal", 0))
                supply_market_line = f"🌊 수급: 외인 {frgn_str} · 기관 {inst_str} · 개인 {retail_str}"

            lines_market = list(idx_lines)
            if macro_items:
                lines_market.append(" ｜ ".join(macro_items[:4]))
            if supply_market_line:
                lines_market.append(supply_market_line)
            if diagnosis:
                lines_market.append(f"💡 [마켓 진단] {diagnosis}")
            body_market = "\n".join(lines_market)

            # -----------------------------------------------------------------
            # 2. [알림 2] 내 관심종목 결산 (깔끔한 2줄 계층형 · 가로선 깨짐 제거)
            # -----------------------------------------------------------------
            title_portfolio = ""
            body_portfolio = ""
            if perf:
                avg_change = perf["avg_daily_change"]
                portfolio_return = perf.get("portfolio_return")
                total_profit = perf.get("total_profit_amt", 0)

                if portfolio_return is not None:
                    display_return = portfolio_return
                else:
                    display_return = avg_change

                emoji = "📈" if display_return > 0 else "📉" if display_return < 0 else "➖"
                title_portfolio = f"👑 [관심종목 결산] {market_name} {emoji}"

                # 총 손익금액 헤더
                if total_profit != 0:
                    if market == "US":
                        try:
                            fx_rate_val = float(str(common['FX'].get('price', '1350')).replace(',', ''))
                        except:
                            fx_rate_val = 1350.0
                        profit_krw = total_profit * fx_rate_val
                        if abs(profit_krw) >= 10000:
                            profit_str = f"{total_profit:+,.2f}${unit} (약 {profit_krw/10000:+,.1f}만원)"
                        else:
                            profit_str = f"{total_profit:+,.2f}${unit} ({profit_krw:+,.0f}원)"
                    else:
                        profit_str = f"{total_profit:+,.0f}원"
                    header_line = f"💰 총 평가손익: {profit_str} ({display_return:+.2f}%)"
                else:
                    header_line = f"💰 당일 평균 등락률: {display_return:+.2f}%"

                # 강세 및 약세 종목 요약 (깨끗한 종목명만 사용하여 줄바꿈 꼬임 방지)
                mvp_str = ""
                if len(perf["items"]) >= 2:
                    sorted_items = sorted(perf["items"], key=lambda x: x.get("daily_change", 0), reverse=True)
                    mvp_parts = []
                    if sorted_items and sorted_items[0].get("daily_change", 0) > 0:
                        best = sorted_items[0]
                        mvp_parts.append(f"🏆 강세: {best['name']} ({best['daily_change']:+.1f}%)")
                    if len(sorted_items) > 1 and sorted_items[-1].get("daily_change", 0) < 0:
                        worst = sorted_items[-1]
                        mvp_parts.append(f"⚠️ 약세: {worst['name']} ({worst['daily_change']:+.1f}%)")
                    mvp_str = " ｜ ".join(mvp_parts) if mvp_parts else ""

                # 종목별 등락 및 수익 (깔끔한 1~2줄 계층 구조: 🔹/🔸 종목 + └ 내 손익/괴리율)
                price_list = []
                max_disp = 5
                for item in perf["items"][:max_disp]:
                    change_emoji = "▲" if item['daily_change'] > 0 else "▼" if item['daily_change'] < 0 else "-"
                    bullet = "🔸" if item['daily_change'] > 0 else "🔹" if item['daily_change'] < 0 else "▪️"
                    if market == "US":
                        curr_price_str = f"${item['current_price']:,.2f}"
                    else:
                        curr_price_str = f"{item['current_price']:,.0f}원"

                    chg_val = item.get('daily_change_val', 0)
                    if chg_val:
                        try:
                            chg_val_f = float(chg_val)
                            chg_val_str = f"{abs(chg_val_f):,.0f}원" if market == "KR" else f"${abs(chg_val_f):,.2f}"
                        except:
                            chg_val_str = ""
                    else:
                        approx = abs(item['current_price'] * item['daily_change'] / (100.0 + item['daily_change'])) if (100.0 + item['daily_change']) != 0 else 0
                        chg_val_str = f"{approx:,.0f}원" if market == "KR" else f"${approx:,.2f}"

                    qty_str = f"({item['quantity']:g}주)" if item.get('quantity', 1) != 1 else ""
                    change_str = f"{change_emoji}{chg_val_str} · {item['daily_change']:+.1f}%" if chg_val_str else f"{item['daily_change']:+.1f}%"
                    stock_line = f"{bullet} {item['name']}{qty_str} : {curr_price_str} ({change_str})"

                    sub_parts = []
                    if item.get('price_diff') is not None and item.get('added_price', 0) > 0:
                        diff = item['price_diff']
                        added_perf = item.get('added_perf', 0)
                        if market == "US":
                            try:
                                fx_rate_val = float(str(common['FX'].get('price', '1350')).replace(',', ''))
                            except:
                                fx_rate_val = 1350.0
                            krw_diff = diff * fx_rate_val
                            sign = "+" if krw_diff > 0 else "-" if krw_diff < 0 else ""
                            krw_diff_str = f"{sign}{abs(krw_diff)/10000:,.1f}만원" if abs(krw_diff) >= 10000 else f"{sign}{abs(krw_diff):,.0f}원"
                            diff_str = f"{diff:+,.2f}$ (약 {krw_diff_str})"
                        else:
                            diff_str = f"{diff:+,.0f}원"
                        sub_parts.append(f"내 손익 {diff_str} ({added_perf:+.1f}%)")

                    if item.get('nav_gap'):
                        sub_parts.append(f"ETF 괴리율 {item['nav_gap']}")

                    if sub_parts:
                        stock_block = f"{stock_line}\n   └ {' ｜ '.join(sub_parts)}"
                    else:
                        stock_block = stock_line

                    price_list.append(stock_block)

                body_parts = [header_line]
                if mvp_str:
                    body_parts.append(mvp_str)
                body_parts.extend(price_list)
                if len(perf["items"]) > max_disp:
                    body_parts.append(f"💬 외 {len(perf['items']) - max_disp}개 종목은 앱에서 확인")

                body_portfolio = "\n".join(body_parts)
            
            tokens_data = get_user_fcm_tokens(user_id)
            if tokens_data:
                tokens = [t['token'] for t in tokens_data if t.get('pref_closing', True)]
                if tokens:
                    # 1. 시장 및 내 관심종목 관련 지수 결산 알림 발송 (관심종목 유무와 관계없이 발송)
                    k_flow = flow_data.get("kospi", {})
                    kq_flow = flow_data.get("kosdaq", {})
                    market_payload = {
                        "url": "/discovery",
                        "type": "market_summary",
                        "tag": f"closing-market-{market}-{user_id}",
                        "market": market,
                        "is_global": False,
                        "sentiment": sentiment,
                        "diagnosis": diagnosis,
                        "kospi_val": str(kospi_info.get("value", "")),
                        "kospi_chg": str(kospi_info.get("change", "")),
                        "kospi_pct": str(kospi_info.get("percent", "")),
                        "kospi_dir": str(kospi_info.get("direction", "")),
                        "kosdaq_val": str(kosdaq_info.get("value", "")),
                        "kosdaq_chg": str(kosdaq_info.get("change", "")),
                        "kosdaq_pct": str(kosdaq_info.get("percent", "")),
                        "kosdaq_dir": str(kosdaq_info.get("direction", "")),
                        "usd_krw": str(common['FX'].get('price', '')),
                        "wti_oil": str(common['OIL'].get('change', '')),
                        "sox": str(common['SOX']),
                        "tnx": str(common['TNX'].get('price', '')),
                        "frgn_kospi": format_krw_amount_korean(k_flow.get("foreign", 0)),
                        "inst_kospi": format_krw_amount_korean(k_flow.get("institution", 0)),
                        "retail_kospi": format_krw_amount_korean(k_flow.get("personal", 0)),
                        "frgn_kosdaq": format_krw_amount_korean(kq_flow.get("foreign", 0)),
                        "inst_kosdaq": format_krw_amount_korean(kq_flow.get("institution", 0)),
                        "retail_kosdaq": format_krw_amount_korean(kq_flow.get("personal", 0)),
                    }
                    send_multicast_notification(tokens, title_market, body_market, market_payload, target_users=[user_id])
                    
                    try:
                        conn = get_db_connection()
                        cursor = conn.cursor()
                        cursor.execute("""
                            INSERT INTO alert_history (user_id, symbol, type, message, current_price, buy_price, threshold)
                            VALUES (?, ?, 'market', ?, 0, 0, 0)
                        """, (user_id, market_name, f"{title_market}\n{body_market}"))
                        conn.commit()
                        conn.close()
                    except Exception as e:
                        print(f"[Scheduler-Error] Failed to save closing market alert to DB: {e}")
                    
                    # 2. 내 관심종목 결산 알림 발송 (해당 국가 관심종목이 있을 때만 발송)
                    if perf and body_portfolio:
                        import time
                        time.sleep(2.0)
                        
                        portfolio_payload = {
                            "url": "/watchlist",
                            "type": "portfolio_summary",
                            "is_global": False,
                            "tag": f"closing-portfolio-{market}-{user_id}"
                        }
                        send_multicast_notification(tokens, title_portfolio, body_portfolio, portfolio_payload, target_users=[user_id])
                        
                        try:
                            conn = get_db_connection()
                            cursor = conn.cursor()
                            cursor.execute("""
                                INSERT INTO alert_history (user_id, symbol, type, message, current_price, buy_price, threshold)
                                VALUES (?, ?, 'portfolio', ?, 0, 0, 0)
                            """, (user_id, market_name, f"{title_portfolio}\n{body_portfolio}"))
                            conn.commit()
                            conn.close()
                        except Exception as e:
                            print(f"[Scheduler-Error] Failed to save closing portfolio alert to DB: {e}")
        except Exception as user_err:
            print(f"[Scheduler-Error] Failed to send closing notification for user {user_id}: {user_err}")
            continue

def run_dart_daily_cache_update():
    """매일 오전 6:30 DART 재무 데이터 선제 캐싱 (하루에 한 번 자동 실행)
    관심종목 + 최근 7일 검색 종목을 대상으로 DART API를 호출해 캐시를 미리 갱신한다.
    사용자가 종목 검색 시 캐시 HIT로 즉시 응답 가능.
    """
    print("[DART-Cache] 매일 DART 재무 데이터 캐싱 시작...")
    try:
        from korea_data import get_stock_financials
        from db_manager import get_db_connection

        # 1. 관심종목 코드 수집
        target_codes = set()
        try:
            conn = get_db_connection()
            cursor = conn.cursor()
            cursor.execute("SELECT DISTINCT symbol FROM watchlist")
            rows = cursor.fetchall()
            conn.close()
            for row in rows:
                sym = row[0].split('.')[0]
                if sym.isdigit() and len(sym) == 6:
                    target_codes.add(sym)
        except Exception as e:
            print(f"[DART-Cache] 관심종목 로드 실패: {e}")

        # 2. 주요 대형주 추가 (항상 포함)
        major_stocks = [
            '005930',  # 삼성전자
            '000660',  # SK하이닉스
            '035420',  # NAVER
            '035720',  # 카카오
            '005380',  # 현대차
            '000270',  # 기아
            '051910',  # LG화학
            '068270',  # 셀트리온
            '207940',  # 삼성바이오로직스
            '006400',  # 삼성SDI
            '003550',  # LG
            '017670',  # SK텔레콤
            '030200',  # KT
            '086790',  # 하나금융지주
            '105560',  # KB금융
            '055550',  # 신한지주
            '018260',  # 삼성에스디에스
            '096775',  # SK이노베이션
            '066570',  # LG전자
            '012330',  # 현대모비스
        ]
        for code in major_stocks:
            target_codes.add(code)

        print(f"[DART-Cache] 총 {len(target_codes)}개 종목 DART 캐싱 시작")
        success_count = 0
        fail_count = 0

        for code in target_codes:
            try:
                result = get_stock_financials(code)
                if result and result.get('status') != 'error':
                    success_count += 1
                    print(f"[DART-Cache] [OK] {code} → PER={result.get('per')}, EPS={result.get('eps')}")
                else:
                    fail_count += 1
                # DART API 과부하 방지 (0.5초 지연)
                time.sleep(0.5)
            except Exception as e:
                fail_count += 1
                print(f"[DART-Cache] ❌ {code} 실패: {e}")
                time.sleep(0.3)

        print(f"[DART-Cache] 완료! 성공={success_count}개, 실패={fail_count}개")
    except Exception as e:
        print(f"[DART-Cache] 전체 실패: {e}")


def send_daily_analytics_report():
    """매일 밤 11시 59분 59초에 관리자(rnfjr@gmail.com, rnfjrlakdmf@gmail.com)들에게 일일 방문자 및 시스템 보고서 푸시 알림 발송"""
    initialize_firebase()
    print("[Scheduler] Generating daily analytics report for Admins...")
    
    from db_manager import get_site_analytics, get_realtime_active_count, get_db_connection
    import pytz
    kst = pytz.timezone('Asia/Seoul')
    now = datetime.now(kst)
    today_str = now.strftime("%Y-%m-%d")
    
    # 1. 일일 및 30일 누적 통계 조회
    stats_list = get_site_analytics(30)
    
    # 🌟 구글 시트 동기화 (기존에는 여기서 했으나 이제 매시간 정각에 별도로 실행됨)
    unique_visitors = 0
    pageviews = 0
    if stats_list:
        latest = stats_list[0]
        if latest["date"] == today_str:
            unique_visitors = latest["unique_visitors"]
            pageviews = latest["pageviews"]
            
    # 30일 누적 통계 구하기
    total_pv_30d = sum(item["pageviews"] for item in stats_list) if stats_list else 0
    total_uv_30d = sum(item["unique_visitors"] for item in stats_list) if stats_list else 0
            
    # 2. 실시간 동시 접속자 수 (최근 5분)
    active_users = get_realtime_active_count(minutes=5)
    
    # 3. 누적 가입 회원수 조회
    conn = get_db_connection()
    cursor = conn.cursor()
    total_users = 0
    try:
        cursor.execute("SELECT COUNT(*) FROM users")
        total_users = cursor.fetchone()[0]
    except Exception as e:
        print(f"[Scheduler-Error] Failed to fetch user count: {e}")
    finally:
        conn.close()
        
    # 3-2. 오늘 Peak Hour 계산
    peak_hour_str = "데이터 없음"
    try:
        from db_manager import get_hourly_analytics
        hourly_stats = get_hourly_analytics(24) # 최근 24시간
        today_hourly = [h for h in hourly_stats if h["date_hour"].startswith(today_str)]
        if today_hourly:
            peak_stat = max(today_hourly, key=lambda x: x["unique_visitors"])
            peak_time = peak_stat["date_hour"].split("_")[1] # "2026-07-02_17" -> "17"
            peak_hour_str = f"{peak_time}시 ({peak_stat['unique_visitors']:,}명)"
    except Exception as e:
        print(f"[Scheduler] Failed to calculate peak hour: {e}")
        
    # 4. 푸시 알림 제목 및 본문 구성
    title = "📊 [STOCK AI] 일일 방문자 및 시스템 운영 보고서"
    body = f"📅 날짜: {today_str}\n\n" \
           f"👥 오늘 순 방문자수 (1일): {unique_visitors:,}명\n" \
           f"📑 오늘 총 페이지뷰 (1일): {pageviews:,}회\n" \
           f"📈 30일 누적 페이지뷰: {total_pv_30d:,}회\n" \
           f"👥 30일 누적 순방문자: {total_uv_30d:,}명\n" \
           f"🔥 현재 접속자 (5분): {active_users:,}명\n" \
           f"👑 누적 가입 회원수: {total_users:,}명\n" \
           f"⏰ 오늘 트래픽 피크타임: {peak_hour_str}\n\n" \
           f"오늘 하루도 시스템이 성공적으로 정상 운영되었습니다. 내일도 안정적인 서비스를 제공하겠습니다! 🏆"
           
    # 5. 관리자 계정들의 FCM 토큰 조회
    conn = get_db_connection()
    cursor = conn.cursor()
    tokens = []
    try:
        cursor.execute("""
            SELECT f.token 
            FROM fcm_tokens f
            LEFT JOIN users u ON f.user_id = u.id
            WHERE LOWER(u.email) IN ('rnfjrlakdmf@gmail.com', 'rnfjr@gmail.com')
               OR f.user_id IN ('110418985320259217419', 'rnfjrlakdmf@gmail.com', 'rnfjr@gmail.com')
        """)
        tokens = [row[0] for row in cursor.fetchall() if row[0]]
        
        # 관리자 이메일 및 고정 UID를 기반으로 users 테이블에서 UID 가져오기
        cursor.execute("""
            SELECT u.id
            FROM users u
            WHERE LOWER(u.email) IN ('rnfjrlakdmf@gmail.com', 'rnfjr@gmail.com')
               OR u.id IN ('110418985320259217419')
        """)
        db_admin_uids = [row[0] for row in cursor.fetchall()]
        
        # db에 없는 고정 ID들도 명시적으로 target_users에 포함 (안전장치)
        admin_uids = list(set(db_admin_uids + ['110418985320259217419']))
        
    except Exception as e:
        print(f"[Scheduler-Error] Failed to fetch admin tokens: {e}")
    finally:
        conn.close()
        
    if tokens:
        print(f"[Scheduler] Sending daily report to {len(tokens)} admin device(s)...")
        # 데이터 페이로드에 타겟 유저(Admin UID)와 is_global='false'를 명시하여 일반 사용자에게 노출 방지 (FCM data는 모두 문자열이어야 함)
        send_multicast_notification(tokens, title, body, {"url": "/", "is_global": "false", "type": "admin_report"}, target_users=admin_uids)
        return len(tokens)
    else:
        print("[Scheduler] No admin FCM tokens found in the database. Cannot send daily report.")
        return 0

_SCHED_STATE_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "scheduler_service_state.json")


def _load_persistent_sched_state() -> dict:
    if os.path.exists(_SCHED_STATE_FILE):
        try:
            with open(_SCHED_STATE_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass
    return {}


def _save_persistent_sched_state(key: str, val: str):
    try:
        st = _load_persistent_sched_state()
        st[key] = val
        with open(_SCHED_STATE_FILE, "w", encoding="utf-8") as f:
            json.dump(st, f, ensure_ascii=False, indent=2)
    except Exception as e:
        print(f"[Scheduler-State] Save error for {key}: {e}")


def _format_krw_coin_brief(price) -> str:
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
    if p >= 100_000:
        man = int(round(p / 10_000))
        return f"{man:,}만원"
    if p >= 1_000:
        return f"{int(round(p)):,}원"
    return f"{p:,.0f}원"


def build_top_themes_briefing(limit: int = 3, for_weekend: bool = False):
    """
    네이버 금융 실시간 상위 급등 테마 1~3위 + 실제 등락률(%) + 대표 주도주 브리핑을 생성합니다.
    데이터 조회 실패 시 가짜 기본값('반도체')을 만들지 않고 None을 반환합니다.
    """
    themes = get_top_trending_themes(limit=limit) or []
    valid = []
    for t in themes:
        if isinstance(t, dict) and t.get("name"):
            valid.append({
                "name": str(t.get("name", "")).strip(),
                "percent": str(t.get("percent", "")).strip(),
                "leaders": t.get("leaders") or [],
            })
    if not valid:
        return None

    top1 = valid[0]
    t1_name = top1["name"]
    t1_pct = top1["percent"]
    rank_parts = []
    for idx, item in enumerate(valid[:3], start=1):
        p_txt = f"({item['percent']})" if item["percent"] else ""
        rank_parts.append(f"{idx}위 {item['name']}{p_txt}")
    rank_line = " · ".join(rank_parts)

    leaders_all = []
    for item in valid[:2]:
        for ld in item.get("leaders") or []:
            if ld and ld not in leaders_all:
                leaders_all.append(ld)
    leader_line = " · ".join(leaders_all[:4])

    if for_weekend:
        title = f"📈 [주말 테마 TOP 3] 1위 {t1_name} {t1_pct}".strip()
        lines = [
            f"🔥 직전장 급등 테마: {rank_line}",
        ]
        if leader_line:
            lines.append(f"📌 핵심 주도주: {leader_line}")
        lines.append("💡 [시장해석] 월요일 시초가 수급 연속성·거래대금 유입 여부를 테마 맵에서 미리 점검하세요")
    else:
        title = f"🔥 [실시간 급등 테마 1위] {t1_name} {t1_pct}".strip()
        lines = [
            f"📊 네이버 금융 급등 테마 TOP 3: {rank_line}",
        ]
        if leader_line:
            lines.append(f"📌 대표 주도주: {leader_line}")
        lines.append("💡 [체크포인트] 테마별 대장주 수급과 실시간 시세 흐름을 확인해 보세요")

    import urllib.parse
    url = "/theme" if for_weekend else f"/theme?q={urllib.parse.quote(t1_name)}"
    return title, "\n".join(lines), {"type": "theme_briefing", "url": url}


def send_weekend_theme_report():
    """주말 테마 리포트 알림 발송 (일요일 발송 · 네이버 금융 실데이터 TOP 3)"""
    try:
        built = build_top_themes_briefing(limit=3, for_weekend=True)
        if not built:
            print("[Scheduler] Weekend Theme Report skipped: Naver theme data unavailable.")
            return 0
        title, body, push_data = built

        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT DISTINCT token FROM fcm_tokens WHERE token IS NOT NULL AND token != ''")
        tokens = [row[0] for row in cursor.fetchall() if row[0]]
        conn.close()

        if tokens:
            print(f"[Scheduler] Sending Weekend Theme Report to {len(tokens)} device(s): {title}")
            send_multicast_notification(tokens, title, body, push_data)
            return len(tokens)

    except Exception as e:
        print(f"[Scheduler-Error] Failed to send weekend theme report: {e}")
    return 0


def build_weekend_crypto_briefing():
    """
    업비트 실시간 KRW-BTC · KRW-ETH 현재가(원화) · 24시간 등락률(%) · 국내 관련주 브리핑 생성.
    업비트 일시 장애 시 야후 BTC-USD/ETH-USD 시세로 자동 폴백합니다.
    """
    btc_price_str = ""
    eth_price_str = ""
    btc_chg = None
    eth_chg = None

    try:
        r = requests.get(
            "https://api.upbit.com/v1/ticker?markets=KRW-BTC,KRW-ETH",
            headers={"accept": "application/json", "User-Agent": "Mozilla/5.0"},
            timeout=5,
        )
        if r.status_code == 200:
            for item in r.json():
                mkt = item.get("market")
                tp = item.get("trade_price")
                chg = float(item.get("signed_change_rate") or 0.0) * 100.0
                if mkt == "KRW-BTC":
                    btc_price_str = _format_krw_coin_brief(tp)
                    btc_chg = chg
                elif mkt == "KRW-ETH":
                    eth_price_str = _format_krw_coin_brief(tp)
                    eth_chg = chg
    except Exception as ue:
        print(f"[Scheduler] Upbit live fetch warning: {ue}")

    # 업비트 장애 시 야후 폴백
    if btc_chg is None:
        try:
            hist = yf.Ticker("BTC-USD").history(period="5d")
            if hist is not None and len(hist) >= 2:
                prev_c = float(hist["Close"].iloc[-2])
                curr_c = float(hist["Close"].iloc[-1])
                btc_chg = ((curr_c - prev_c) / prev_c) * 100.0 if prev_c > 0 else 0.0
                btc_price_str = f"${curr_c:,.0f}"
        except Exception:
            return None

    if btc_chg is None:
        return None

    if btc_chg >= 2.0:
        title = f"🔥 [주말 코인 강세] 비트코인 {btc_chg:+.1f}% ({btc_price_str})"
        interp = "주말 가상자산 강세 흐름으로 월요일 시초가 코인 테마주 매수세 유입 주목"
    elif btc_chg <= -2.0:
        title = f"🚨 [주말 코인 약세] 비트코인 {btc_chg:+.1f}% ({btc_price_str})"
        interp = "주말 가상자산 약세로 월요일 시초가 관련주 하락 출발 및 단기 변동성 주의"
    elif btc_chg > 0:
        title = f"📈 [주말 코인 시황] 비트코인 {btc_chg:+.1f}% ({btc_price_str})"
        interp = "완만한 반등 흐름 유지 중 · 월요일 개장 전 비트코인 추세 지속 여부 점검"
    else:
        title = f"🪙 [주말 코인 숨고르기] 비트코인 {btc_chg:+.1f}% ({btc_price_str})"
        interp = "큰 변동 없는 숨고르기 구간 · 월요일 장전 가상자산 방향성 재점검 권장"

    eth_part = f" · 이더리움 {eth_price_str} ({eth_chg:+.1f}%)" if (eth_price_str and eth_chg is not None) else ""
    body = "\n".join([
        f"🪙 업비트 24H: 비트코인 {btc_price_str} ({btc_chg:+.1f}%){eth_part}",
        "📌 월요일 체크 관련주: 우리기술투자 · 한화투자증권 · 다날 · 갤럭시아머니트리",
        f"💡 [시장해석] {interp}",
    ])
    return title, body, {"type": "crypto_alert", "url": "/theme?q=가상화폐"}


def send_weekend_crypto_report():
    """주말 가상화폐(업비트 BTC·ETH 실데이터) 브리핑 알림 발송 (토요일 발송)"""
    try:
        built = build_weekend_crypto_briefing()
        if not built:
            return 0
        title, body, push_data = built

        # 모든 유저에게 알림 전송
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT DISTINCT token FROM fcm_tokens WHERE token IS NOT NULL AND token != ''")
        tokens = [row[0] for row in cursor.fetchall() if row[0]]
        conn.close()

        if tokens:
            print(f"[Scheduler] Sending Weekend Crypto Report to {len(tokens)} device(s): {title}")
            send_multicast_notification(tokens, title, body, push_data)
            return len(tokens)

    except Exception as e:
        print(f"[Scheduler-Error] Failed to send weekend crypto report: {e}")
    return 0

def send_fomo_alert():
    # Implementation exists but hidden for brevity in patch
    pass



    try:
        from db_manager import get_all_fcm_tokens_with_user
        tokens_with_user = get_all_fcm_tokens_with_user()
        if not tokens_with_user:
            return 0
        
        unique_tokens = list(set([t[1] for t in tokens_with_user if t[1]]))
        
        title = "🤫 외국인이 오늘 쓸어담은 종목은?"
        body = "지금 바로 수급 현황을 확인해보세요!"
        # 평일에는 /discovery 로 보내고 주말에는 /weekend-whale 로 보내는 로직 추가
        from datetime import datetime
        import pytz
        kst = pytz.timezone('Asia/Seoul')
        now = datetime.now(kst)
        day = now.weekday()
        hour = now.hour
        is_weekend = (day == 4 and hour >= 18) or day == 5 or day == 6 or (day == 0 and hour < 8)
        
        url = "/weekend-whale" if is_weekend else "/premium"
        
        send_multicast_notification(unique_tokens, title, body, {"url": url})
        print(f"[Scheduler] FOMO Alert sent to {len(unique_tokens)} devices.")
        return len(unique_tokens)
    except Exception as e:
        print(f"[Scheduler-Error] Failed to send FOMO alert: {e}")
        return 0

def send_dormant_user_alert():
    """
    [매일 18:00] 3일 이상 미접속 휴면 유저 재방문 알림:
    - 네이버 금융 실제 급등 테마 1~3위 + 실제 상승률(%) + 대표 주도주 반영 (가짜 '반도체' 폴백 제거)
    - 파일 영속 잠금(last_run_dormant_alert)으로 서버 재시작 시 중복 발송 원천 차단
    - skip_db_save=True + is_global=false로 전체 알림센터(/alerts) 도배 원천 방지
    """
    try:
        from db_manager import get_dormant_fcm_tokens_with_user

        kst = pytz.timezone('Asia/Seoul')
        today_str = datetime.now(kst).strftime('%Y-%m-%d')
        if _load_persistent_sched_state().get("last_run_dormant_alert") == today_str:
            print(f"[Scheduler-Dedupe] Dormant User Alert already sent today ({today_str}). Skipping.")
            return 0

        tokens_with_user = get_dormant_fcm_tokens_with_user(days=3)
        if not tokens_with_user:
            return 0

        unique_tokens = list(dict.fromkeys([t[1] for t in tokens_with_user if t[1]]))
        dormant_user_ids = list(dict.fromkeys([str(t[0]) for t in tokens_with_user if t[0]]))
        if not unique_tokens:
            return 0

        built = build_top_themes_briefing(limit=3, for_weekend=False)
        if not built:
            print("[Scheduler] Dormant User Alert skipped: real Naver theme data unavailable.")
            return 0
        title, body, push_data = built
        push_data["is_global"] = "false"

        # 재시작 중복 발송 방지를 위해 발송 전 오늘 날짜 파일 잠금 기록
        _save_persistent_sched_state("last_run_dormant_alert", today_str)

        send_multicast_notification(
            unique_tokens,
            title,
            body,
            push_data,
            target_users=dormant_user_ids or None,
            skip_db_save=True,
        )
        print(f"[Scheduler] Dormant User Alert sent to {len(unique_tokens)} devices (skip_db_save=True): {title}")
        return len(unique_tokens)
    except Exception as e:
        print(f"[Scheduler-Error] Failed to send Dormant User alert: {e}")
        return 0

def send_morning_market_radar():
    """[아침 개장 15분 전 08:45] 전체 회원 발송 모닝 마켓 레이더 & 오늘의 핫 테마"""
    try:
        initialize_firebase()
        kst = pytz.timezone('Asia/Seoul')
        now = datetime.now(kst)
        date_str = now.strftime('%m/%d')
        
        # 1. 미국 증시 지표 (간밤 종가)
        us_indices = []
        md_dict = {}
        try:
            from stock_data import get_market_data
            md = get_market_data() or []
            md_dict = {item['label']: item for item in md if isinstance(item, dict) and 'label' in item}
            for lbl, name in [("NASDAQ", "나스닥"), ("S&P 500", "S&P500"), ("SOX", "반도체")]:
                if lbl in md_dict:
                    chg = md_dict[lbl].get('change', '0.00%')
                    us_indices.append(f"{name} {chg}")
        except Exception as e:
            print(f"[Scheduler-MorningRadar] Failed to load market data: {e}")
            
        us_line = " ｜ ".join(us_indices) if us_indices else "나스닥 견조 ｜ S&P500 견조"
        
        # 2. 환율
        fx_rate_str = "1,332원"
        try:
            if "USD/KRW" in md_dict:
                fx_val = md_dict["USD/KRW"].get("value", "1,332")
                fx_rate_str = f"{fx_val}원"
        except Exception:
            pass

        # 3. 핫 테마 TOP 2
        theme_strs = []
        try:
            top_themes = get_top_trending_themes(limit=2)
            if top_themes:
                for t in top_themes:
                    name = t.get('name', '') if isinstance(t, dict) else str(t)
                    lead = t.get('leading_stock', '') if isinstance(t, dict) else ''
                    if name:
                        theme_strs.append(f"• {name}" + (f" (대장주: {lead})" if lead else ""))
        except Exception as te:
            print(f"[Scheduler-MorningRadar] Theme load error: {te}")
            
        if not theme_strs:
            theme_strs = ["• 반도체 / AI", "• 2차전지 / 바이오"]

        title = f"☀️ [{date_str} 개장 15분 전] 오늘 증시 핵심 전망 & 주목 테마"
        body_lines = [
            f"🇺🇸 간밤 뉴욕: {us_line}",
            f"💵 원/달러 환율: {fx_rate_str}",
            "",
            "🔥 오늘 주목할 핫 테마:",
            "\n".join(theme_strs),
            "",
            "오늘의 AI 퀀트 레이더로 최적의 매수 타점을 포착하세요! 🚀"
        ]
        body = "\n".join(body_lines)
        
        # FCM 토큰 추출 (pref_morning = 1 필터)
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT DISTINCT token FROM fcm_tokens WHERE token IS NOT NULL AND token != '' AND (pref_morning = 1 OR pref_morning IS NULL)")
        tokens = [row[0] for row in cursor.fetchall() if row[0]]
        conn.close()
        
        if tokens:
            print(f"[Scheduler] ☀️ Sending Morning Market Radar to {len(tokens)} devices...")
            payload = {
                "url": "/discovery",
                "type": "morning_radar",
                "tag": f"morning-radar-{now.strftime('%Y%m%d')}"
            }
            send_multicast_notification(tokens, title, body, payload)
            
            # alert_history 기록
            try:
                conn = get_db_connection()
                cursor = conn.cursor()
                cursor.execute("""
                    INSERT INTO alert_history (user_id, symbol, type, message, current_price, buy_price, threshold)
                    VALUES ('all', 'ALL', 'morning_radar', ?, 0, 0, 0)
                """, (f"{title}\n{body}",))
                conn.commit()
                conn.close()
            except Exception as dbe:
                print(f"[Scheduler-MorningRadar] DB save error: {dbe}")
                
            return len(tokens)
    except Exception as e:
        print(f"[Scheduler-Error] send_morning_market_radar failed: {e}")
    return 0

def send_evening_closing_scanner():
    """[저녁 퇴근길 17:45] 전체 회원 발송 장마감 수급 스캐너 TOP 3"""
    try:
        initialize_firebase()
        from routes.closing_scanner import generate_closing_scanner_data
        kst = pytz.timezone('Asia/Seoul')
        now = datetime.now(kst)
        date_str = now.strftime('%m/%d')
        
        scanner_data = generate_closing_scanner_data()
        day0 = scanner_data.get(0, {})
        items = day0.get("items", [])
        
        title = f"🔥 [{date_str} 장마감 수급 스캐너] 오늘 외인·기관이 쓸어담은 TOP 3는?"
        
        item_lines = []
        medals = ["🥇 1위", "🥈 2위", "🥉 3위"]
        for idx, item in enumerate(items[:3]):
            name = item.get("name", "")
            code = item.get("code", "")
            price = item.get("entryPrice", 0)
            fluc = item.get("returnRate", 0.0)
            buyer = item.get("majorBuyer", "외인·기관")
            sign = "+" if fluc > 0 else ""
            item_lines.append(f"{medals[idx]} {name} : {price:,}원 ({sign}{fluc:.1f}%) ｜ {buyer}")
            
        if not item_lines:
            item_lines = ["• 오늘 장마감 메이저 수급 집중 종목 집계 완료"]
            
        body_lines = [
            "오늘 정규장 마감 후 메이저 수급이 대량 유입된 종목:",
            "",
            "\n".join(item_lines),
            "",
            "내일 상승을 주도할 수급 레이더 종목들을 스캐너에서 지금 바로 확인하세요! 🔍"
        ]
        body = "\n".join(body_lines)
        
        # FCM 토큰 추출 (pref_closing = 1 필터)
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT DISTINCT token FROM fcm_tokens WHERE token IS NOT NULL AND token != '' AND (pref_closing = 1 OR pref_closing IS NULL)")
        tokens = [row[0] for row in cursor.fetchall() if row[0]]
        conn.close()
        
        if tokens:
            print(f"[Scheduler] 🔥 Sending Evening Closing Scanner to {len(tokens)} devices...")
            payload = {
                "url": "/signals?tab=scanner",
                "type": "closing_scanner",
                "tag": f"evening-scanner-{now.strftime('%Y%m%d')}"
            }
            send_multicast_notification(tokens, title, body, payload)
            
            # alert_history 기록
            try:
                conn = get_db_connection()
                cursor = conn.cursor()
                cursor.execute("""
                    INSERT INTO alert_history (user_id, symbol, type, message, current_price, buy_price, threshold)
                    VALUES ('all', 'ALL', 'closing_scanner', ?, 0, 0, 0)
                """, (f"{title}\n{body}",))
                conn.commit()
                conn.close()
            except Exception as dbe:
                print(f"[Scheduler-EveningScanner] DB save error: {dbe}")
                
            return len(tokens)
    except Exception as e:
        print(f"[Scheduler-Error] send_evening_closing_scanner failed: {e}")
    return 0


def run_market_scheduler():
    """시장별 이벤트 감시 메인 루프"""
    import asyncio
    from morning_briefing import morning_briefing_service
    
    kst = pytz.timezone('Asia/Seoul')
    initialize_firebase()
    
    import os, json
    state_file_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "scheduler_service_state.json")

    def _load_sched_state() -> dict:
        if os.path.exists(state_file_path):
            try:
                with open(state_file_path, "r", encoding="utf-8") as f:
                    return json.load(f)
            except Exception:
                pass
        return {}

    def _save_sched_state(key: str, val: str):
        try:
            st = _load_sched_state()
            st[key] = val
            with open(state_file_path, "w", encoding="utf-8") as f:
                json.dump(st, f, ensure_ascii=False, indent=2)
        except Exception as e:
            print(f"[Scheduler-State] Save error for {key}: {e}")

    _saved = _load_sched_state()
    last_run_dart_cache = _saved.get("last_run_dart_cache")
    last_run_daily_report = _saved.get("last_run_daily_report")
    last_run_morning_kr = _saved.get("last_run_morning_kr")
    last_run_morning_us = _saved.get("last_run_morning_us")
    last_run_ipo = _saved.get("last_run_ipo")
    last_run_open_kr = _saved.get("last_run_open_kr", "")
    last_run_close_kr = _saved.get("last_run_close_kr", "")
    last_run_open_us = _saved.get("last_run_open_us", "")
    last_run_close_us = _saved.get("last_run_close_us", "")
    last_run_weekend_report = _saved.get("last_run_weekend_report", "")
    last_run_weekend_crypto = _saved.get("last_run_weekend_crypto", "")
    last_run_weekend_report_gen = _saved.get("last_run_weekend_report_gen", "")
    last_run_analytics = _saved.get("last_run_analytics", "")
    last_run_fomo = _saved.get("last_run_fomo", "")
    last_run_dormant = _saved.get("last_run_dormant", "")
    last_run_morning_radar = _saved.get("last_run_morning_radar", "")
    last_run_evening_scanner = _saved.get("last_run_evening_scanner", "")
    last_run_crypto_surge = ""
    run_market_scheduler.last_run_whale_report_gen = _saved.get("last_run_whale_report_gen")
    run_market_scheduler.last_run_whale_push = _saved.get("last_run_whale_push")

    # [핵심 수정] 서버 재시작 시 Firestore 실제 발행 여부와 디스크 상태 파일을 함께 확인
    # 오늘 아직 발행된 글이 없다면(False) 재시작 시각이 08:30 이후라도 절대 스킵하지 않고 즉시 자동 복구 발송!
    _init_kst = pytz.timezone('Asia/Seoul')
    _init_now = datetime.now(_init_kst)
    _init_today = _init_now.strftime('%Y-%m-%d')
    last_run_daily_theory = _saved.get("last_run_daily_theory", "")
    try:
        from datetime import timedelta
        from firebase_admin import firestore as _fs
        _db = _fs.client()
        _today_slug = f"theory-{_init_now.strftime('%Y%m%d')}"
        _yesterday_slug = f"theory-{(_init_now - timedelta(days=1)).strftime('%Y%m%d')}"
        _existing = _db.collection("theory_posts").document(_today_slug).get()
        _yesterday_doc = _db.collection("theory_posts").document(_yesterday_slug).get()
        _existing_title = (_existing.to_dict() or {}).get("title", "") if _existing.exists else ""
        _yesterday_title = (_yesterday_doc.to_dict() or {}).get("title", "") if _yesterday_doc.exists else ""
        if _existing.exists and _existing_title and _existing_title != _yesterday_title:
            last_run_daily_theory = _init_today
            _save_sched_state("last_run_daily_theory", _init_today)
            print(f"[Scheduler] 서버 재시작 감지: 오늘({_init_today}) 이미 강의 발행됨 → 중복 방지 마킹")
        else:
            last_run_daily_theory = ""
            _save_sched_state("last_run_daily_theory", "")
            print(f"[Scheduler] 오늘({_init_today}) 주식 스터디 미발행(또는 어제와 중복) 상태 확인 → 예정 시각(08:30~) 즉시 발송 대기")
    except Exception as _e:
        print(f"[Scheduler] 초기화 중 Firestore 확인 실패: {_e}")

    # [매일 1일 1경제학] 서버 재시작 시 오늘치(econ-YYYYMMDD) 실제 발행 여부 Firestore 확인
    last_run_daily_economics = _saved.get("last_run_daily_economics", "")
    try:
        from firebase_admin import firestore as _fs_econ
        _db_econ = _fs_econ.client()
        _today_econ_slug = f"econ-{_init_now.strftime('%Y%m%d')}"
        _econ_existing = _db_econ.collection("economics_posts").document(_today_econ_slug).get()
        if _econ_existing.exists and ((_econ_existing.to_dict() or {}).get("title")):
            last_run_daily_economics = _init_today
            _save_sched_state("last_run_daily_economics", _init_today)
            print(f"[Scheduler] 오늘({_init_today}) 1일 1경제학 이미 발행됨 → 중복 방지 마킹")
        else:
            last_run_daily_economics = ""
            _save_sched_state("last_run_daily_economics", "")
            print(f"[Scheduler] 오늘({_init_today}) 1일 1경제학 미발행 확인 → 07:40~ 자동 발행 대기")
    except Exception as _ee:
        print(f"[Scheduler] 초기화 중 1일 1경제학 Firestore 확인 실패: {_ee}")
    run_market_scheduler.last_run_daily_economics = last_run_daily_economics

    last_spike_alert_time = None

    last_cleanup_date = ""
    last_run_health_check = _saved.get("last_run_health_check")
    
    _bg_locks: Dict[str, bool] = {}

    def _run_bg_job(job_key: str, fn):
        if _bg_locks.get(job_key, False):
            return
        _bg_locks[job_key] = True

        def _worker():
            try:
                fn()
            except Exception as _je:
                print(f"[Scheduler-BG] {job_key} error: {_je}")
            finally:
                _bg_locks[job_key] = False

        threading.Thread(target=_worker, daemon=True).start()

    while True:
        try:
            update_heartbeat("Main_Alert_Scheduler")
            now = datetime.now(kst)
            day_of_week = now.weekday()
            current_date = now.strftime('%Y-%m-%d')

            # ═══════════════════════════════════════════════════════════════════
            # [최우선 순위 #1] 핵심 장시작·장마감·모닝브리핑 정각 발송 블록 (절대 지연/누락 금지)
            # ═══════════════════════════════════════════════════════════════════

            # [평일 발송] AI 모닝 브리핑 (KR) - 08:00 ~ 10:59 사이 미발송 시 무조건 1회 실행 보장
            if day_of_week <= 4 and not is_holiday("kor"):
                if (8 <= now.hour <= 10) and current_date != last_run_morning_kr:
                    try:
                        last_run_morning_kr = current_date
                        _save_sched_state("last_run_morning_kr", current_date)
                        print(f"[Scheduler] ☀️ Launching Morning Briefing (KR) for {current_date}...")
                        asyncio.run(morning_briefing_service.run_daily_briefing("KR"))
                        print(f"[Scheduler] ✅ Morning Briefing (KR) completed.")
                    except Exception as mb_e:
                        print(f"[Scheduler-Error] Morning briefing KR failed: {mb_e}")

            # [평일 발송] 공모주 청약 일정 알림 (08:15 ~ 10:59)
            if day_of_week <= 4:
                if ((now.hour == 8 and now.minute >= 15) or (9 <= now.hour <= 10)) and current_date != last_run_ipo and not is_market_holiday("KR"):
                    try:
                        last_run_ipo = current_date
                        _save_sched_state("last_run_ipo", current_date)
                        from batch_ipo_alerts import send_ipo_alerts
                        send_ipo_alerts()
                    except Exception as e:
                        print(f"[Scheduler] IPO 알림 오류: {e}")

            # [평일 발송] ☀️ 개장 15분 전 모닝 마켓 레이더 & 오늘 핫 테마 (08:45 ~ 09:04)
            if day_of_week <= 4 and not is_holiday("kor"):
                if ((now.hour == 8 and now.minute >= 45) or (now.hour == 9 and now.minute < 5)) and current_date != last_run_morning_radar:
                    try:
                        last_run_morning_radar = current_date
                        _save_sched_state("last_run_morning_radar", current_date)
                        print(f"[Scheduler] ☀️ Launching Morning Market Radar for {current_date}...")
                        send_morning_market_radar()
                        print(f"[Scheduler] ✅ Morning Market Radar completed.")
                    except Exception as mmr_e:
                        print(f"[Scheduler-Error] Morning market radar failed: {mmr_e}")

            # 1. 국내 장시작 시가 알림 (09:05 ~ 10:59)
            if day_of_week <= 4:
                if ((now.hour == 9 and now.minute >= 5) or now.hour == 10) and current_date != last_run_open_kr and not is_market_holiday("KR"):
                    try:
                        last_run_open_kr = current_date
                        _save_sched_state("last_run_open_kr", current_date)
                        send_opening_notification("KR")
                    except Exception as ok_e:
                        print(f"[Scheduler-Error] Opening notification KR failed: {ok_e}")

            # 2. 국내 장마감 종가 리포트 (시장·지수 결산 + 관심종목 결산) - 15:35 ~ 20:59 사이 미발송 시 무조건 1회 즉시 실행 보장
            if day_of_week <= 4 and not is_holiday("kor"):
                if ((now.hour == 15 and now.minute >= 35) or (16 <= now.hour <= 20)) and current_date != last_run_close_kr:
                    try:
                        last_run_close_kr = current_date
                        _save_sched_state("last_run_close_kr", current_date)
                        print(f"[Scheduler] 🌕 Launching Closing Notification (KR) for {current_date}...")
                        send_closing_notification("KR")
                        print(f"[Scheduler] ✅ Closing Notification (KR) completed.")
                    except Exception as cl_e:
                        print(f"[Scheduler-Error] Closing notification KR failed: {cl_e}")

            # [평일 발송] 🔥 퇴근길 장마감 수급 스캐너 외인·기관 매집 TOP 3 (17:45 ~ 20:59)
            if day_of_week <= 4 and not is_holiday("kor"):
                if ((now.hour == 17 and now.minute >= 45) or (18 <= now.hour <= 20)) and current_date != last_run_evening_scanner:
                    try:
                        last_run_evening_scanner = current_date
                        _save_sched_state("last_run_evening_scanner", current_date)
                        print(f"[Scheduler] 🔥 Launching Evening Closing Scanner for {current_date}...")
                        send_evening_closing_scanner()
                        print(f"[Scheduler] ✅ Evening Closing Scanner completed.")
                    except Exception as ecs_e:
                        print(f"[Scheduler-Error] Evening closing scanner failed: {ecs_e}")

            # [평일 발송] AI 모닝 브리핑 (US) (21:30 ~ 23:30)
            if day_of_week <= 4 and not is_market_holiday("US"):
                if ((now.hour == 21 and now.minute >= 30) or now.hour == 22 or (now.hour == 23 and now.minute <= 30)) and current_date != last_run_morning_us:
                    try:
                        last_run_morning_us = current_date
                        _save_sched_state("last_run_morning_us", current_date)
                        asyncio.run(morning_briefing_service.run_daily_briefing("US"))
                    except Exception as us_mb_e:
                        print(f"[Scheduler-Error] Morning briefing US failed: {us_mb_e}")

            # 미국 서머타임(DST) 적용 여부 확인 (미국 동부 시간 기준)
            ny_tz = pytz.timezone('America/New_York')
            ny_time = datetime.now(ny_tz)
            is_dst = ny_time.dst().total_seconds() != 0
            ny_date = ny_time.strftime('%Y-%m-%d')

            us_open_hour = 22 if is_dst else 23
            us_close_hour = 5 if is_dst else 6

            # 3. 미국 장시작 시가 알림 (개장 시각 이후 ~ 23:59 미발송 시 무조건 1회 실행 보장)
            us_open_days = list(range(0, 5))
            if day_of_week in us_open_days:
                if ((now.hour == us_open_hour and now.minute >= 35) or (now.hour > us_open_hour)) and current_date != last_run_open_us and not is_market_holiday("US"):
                    try:
                        last_run_open_us = current_date
                        _save_sched_state("last_run_open_us", current_date)
                        send_opening_notification("US")
                    except Exception as ous_e:
                        print(f"[Scheduler-Error] Opening notification US failed: {ous_e}")

            # 4. 미국 장마감 종가 리포트 (05:10/06:10 ~ 07:59 미발송 시 무조건 1회 실행 보장)
            us_close_days = list(range(1, 6))
            if day_of_week in us_close_days:
                if ((now.hour == us_close_hour and now.minute >= 10) or (us_close_hour < now.hour <= 7)) and ny_date != last_run_close_us and not is_market_holiday("US"):
                    try:
                        last_run_close_us = ny_date
                        _save_sched_state("last_run_close_us", ny_date)
                        send_closing_notification("US")
                    except Exception as cus_e:
                        print(f"[Scheduler-Error] Closing notification US failed: {cus_e}")

            # ═══════════════════════════════════════════════════════════════════
            # [2순위] 백그라운드 상시 모니터링 & 자동매매 & SEO 봇 (비동기 스레드 실행으로 메인 시계 블로킹 원천 차단)
            # ═══════════════════════════════════════════════════════════════════

            # [매일 실행] 자정 ~ 새벽 1시 사이 시스템 헬스체크 (1회 발송, 비동기 스레드 실행)
            if now.hour == 0 and current_date != last_run_health_check:
                last_run_health_check = current_date
                from system_health_check import run_system_health_check
                _run_bg_job("system_health_check", run_system_health_check)
                
            # [실시간] 트래픽 급등 감지 (1분 주기)
            try:
                from db_manager import get_realtime_active_count
                active_count = get_realtime_active_count(minutes=5)
                if active_count >= 30:
                    if not last_spike_alert_time or (now - last_spike_alert_time).total_seconds() >= 1800:
                        from system_watchdog import send_admin_alert
                        send_admin_alert(
                            module_name="📈 트래픽 급등 경고!",
                            error_msg=f"현재 실시간 동시 접속자가 {active_count}명을 돌파했습니다! 사람들이 떼거지로 몰려오고 있습니다."
                        )
                        last_spike_alert_time = now
            except Exception as e:
                print(f"[Scheduler] Spike alert error: {e}")
            
            # [관리자 전용 AI 자동매매 엔진] 3분 간격 무인 종목 발굴 및 자동 매수/익절/손절 수행 (비동기 스레드)
            if now.minute % 3 == 0:
                _at_time = now.strftime('%H:%M')
                if getattr(run_market_scheduler, "last_auto_trader_min", "") != _at_time:
                    run_market_scheduler.last_auto_trader_min = _at_time
                    def _auto_trade_task():
                        from auto_trader_service import load_state, run_auto_trader_cycle
                        _st = load_state()
                        if _st.get("config", {}).get("enabled", False):
                            run_auto_trader_cycle(force_buy=False)
                    _run_bg_job("auto_trader_cycle", _auto_trade_task)

            # [주말 실행] 크립토 실시간 불장 감지 (15분 간격)
            if now.minute % 15 == 0 and is_holiday("kor"):
                current_time = now.strftime('%H:%M')
                if last_run_crypto_surge != current_time:
                    last_run_crypto_surge = current_time
                    from crypto_alerts import check_crypto_surge
                    _run_bg_job("crypto_surge", check_crypto_surge)
                    
            # [실시간] 관심종목 뉴스 속보 감시 (5분 간격, 비동기 스레드)
            if now.minute % 5 == 0:
                current_time = now.strftime('%H:%M')
                if getattr(run_market_scheduler, "last_run_watchlist_news", None) != current_time:
                    run_market_scheduler.last_run_watchlist_news = current_time
                    from watchlist_monitor import run_watchlist_news_monitor
                    _run_bg_job("watchlist_news", run_watchlist_news_monitor)

            # [매일 실행] 오전 8:30 주식 기초 스터디 자동 포스팅 (08:30 ~ 11:59 자가 복구 윈도우 & 최대 3회 자동 재시도)
            if getattr(run_market_scheduler, "theory_retry_date", "") != current_date:
                run_market_scheduler.theory_retry_count = 0
                run_market_scheduler.theory_retry_date = current_date
            
            retry_count = getattr(run_market_scheduler, "theory_retry_count", 0)
            theory_is_running = getattr(run_market_scheduler, "theory_is_running", False)
            
            is_theory_window = (now.hour == 8 and now.minute >= 30) or (9 <= now.hour <= 11)
            if is_theory_window and current_date != last_run_daily_theory and retry_count < 3 and not theory_is_running:
                run_market_scheduler.theory_is_running = True
                success = False
                try:
                    from daily_theory_bot import post_daily_theory
                    success = post_daily_theory()
                except Exception as e:
                    print(f"[Scheduler] Daily Theory Bot error: {e}")
                finally:
                    run_market_scheduler.theory_is_running = False
                
                if success:
                    last_run_daily_theory = current_date
                    _save_sched_state("last_run_daily_theory", current_date)
                    run_market_scheduler.theory_retry_count = 0
                else:
                    run_market_scheduler.theory_retry_count = retry_count + 1

            # [매일 실행] 오전 7:40 매일 1일 1경제학 공부방 자동 포스팅 (07:40 ~ 23:59 자가 복구 윈도우, 비동기 스레드)
            if getattr(run_market_scheduler, "econ_retry_date", "") != current_date:
                run_market_scheduler.econ_retry_count = 0
                run_market_scheduler.econ_retry_date = current_date

            econ_retry_count = getattr(run_market_scheduler, "econ_retry_count", 0)
            econ_last_run = getattr(run_market_scheduler, "last_run_daily_economics", "")
            is_econ_window = (now.hour == 7 and now.minute >= 40) or (8 <= now.hour <= 23)
            if is_econ_window and current_date != econ_last_run and econ_retry_count < 3:
                _target_date = current_date
                def _run_daily_econ():
                    try:
                        from daily_economics_bot import post_daily_economics
                        res = post_daily_economics(force=False, send_push=True)
                        if isinstance(res, dict) and res.get("status") in ("ok", "already_exists"):
                            run_market_scheduler.last_run_daily_economics = _target_date
                            _save_sched_state("last_run_daily_economics", _target_date)
                            run_market_scheduler.econ_retry_count = 0
                        else:
                            run_market_scheduler.econ_retry_count = getattr(run_market_scheduler, "econ_retry_count", 0) + 1
                    except Exception as _econ_err:
                        print(f"[Scheduler] Daily Economics Bot error: {_econ_err}")
                        run_market_scheduler.econ_retry_count = getattr(run_market_scheduler, "econ_retry_count", 0) + 1
                _run_bg_job("daily_economics", _run_daily_econ)

            # [장중+애프터마켓] 관심종목 가격 급등락 감시 (5분 간격, 20:00까지 연장, 비동기 스레드)
            if not is_holiday("kor") and 9 <= now.hour <= 19 and now.minute % 5 == 0:
                current_time = now.strftime('%H:%M')
                if getattr(run_market_scheduler, "last_run_watchlist_price", None) != current_time:
                    run_market_scheduler.last_run_watchlist_price = current_time
                    from watchlist_monitor import run_watchlist_price_monitor
                    _run_bg_job("watchlist_price", run_watchlist_price_monitor)

            # [평일 장중 실행] 고래/세력 매집 실시간 알림 (30분 간격, 비동기 스레드)
            if not is_holiday("kor") and 9 <= now.hour <= 15 and now.minute % 30 == 0:
                current_time = now.strftime('%H:%M')
                if getattr(run_market_scheduler, "last_run_whale_alert", None) != current_time:
                    run_market_scheduler.last_run_whale_alert = current_time
                    from whale_alerts import check_whale_alerts
                    _run_bg_job("whale_alerts", check_whale_alerts)
                
            # [평일 실행] 오후 4:30 초대량 롱테일 키워드 SEO 공장 (비동기 스레드)
            if not is_holiday("kor") and now.hour == 16 and 30 <= now.minute <= 35 and current_date != getattr(run_market_scheduler, "last_run_mass_seo", None):
                run_market_scheduler.last_run_mass_seo = current_date
                def _mass_seo():
                    import mass_seo_bot
                    pass # mass_seo_bot disabled for AdSense compliance
                _run_bg_job("mass_seo", _mass_seo)

            # [매일 실행] 오후 1:30 주식 기초 Q&A 롱테일 봇 (비동기 스레드)
            if now.hour == 13 and 30 <= now.minute <= 35 and current_date != getattr(run_market_scheduler, "last_run_qa_seo", None):
                run_market_scheduler.last_run_qa_seo = current_date
                def _qa_seo():
                    import qa_seo_bot
                    pass # qa_seo_bot disabled for AdSense compliance
                _run_bg_job("qa_seo", _qa_seo)

            # [평일 실행] 오후 5:30 오늘의 테마주 싹쓸이 봇 (비동기 스레드)
            if not is_holiday("kor") and now.hour == 17 and 30 <= now.minute <= 35 and current_date != getattr(run_market_scheduler, "last_run_theme_seo", None):
                run_market_scheduler.last_run_theme_seo = current_date
                def _theme_seo():
                    import theme_seo_bot
                    pass # theme_seo_bot disabled for AdSense compliance
                _run_bg_job("theme_seo", _theme_seo)

            # [매일 실행] 오전 8:45 SEO 자동 블로그 포스팅 (조간)
            if now.hour == 8 and 45 <= now.minute <= 50 and current_date != getattr(run_market_scheduler, "last_run_seo_blog_morning", None):
                run_market_scheduler.last_run_seo_blog_morning = current_date
                def _blog_am():
                    import seo_blog_bot
                    pass # seo_blog_bot disabled for AdSense compliance
                _run_bg_job("seo_blog_am", _blog_am)

            # [매일 실행] 오후 4:30 SEO 자동 블로그 포스팅 (장마감)
            if now.hour == 16 and 30 <= now.minute <= 35 and current_date != getattr(run_market_scheduler, "last_run_seo_blog_afternoon", None):
                run_market_scheduler.last_run_seo_blog_afternoon = current_date
                def _blog_pm():
                    import seo_blog_bot
                    pass # seo_blog_bot disabled for AdSense compliance
                _run_bg_job("seo_blog_pm", _blog_pm)

            # [매일 실행] 오전 6:30 DART 재무 데이터 선제 캐싱
            if now.hour == 6 and now.minute >= 30 and current_date != last_run_dart_cache:
                last_run_dart_cache = current_date
                _save_sched_state("last_run_dart_cache", current_date)
                _run_bg_job("dart_cache", run_dart_daily_cache_update)
                
            # [금요일 실행] 오후 6:00 주말 한정판 세력/외인 매집 리포트 생성
            if now.weekday() == 4 and now.hour >= 18 and current_date != getattr(run_market_scheduler, "last_run_whale_report_gen", None):
                run_market_scheduler.last_run_whale_report_gen = current_date
                _save_sched_state("last_run_whale_report_gen", current_date)
                from utils.whale_weekend_report import _generate_whale_report_sync
                _run_bg_job("whale_report_gen", _generate_whale_report_sync)
                
            # [일요일 실행] 오후 8:00 주말 한정판 리포트 오픈 푸시 알림
            if now.weekday() == 6 and now.hour >= 20 and current_date != getattr(run_market_scheduler, "last_run_whale_push", None):
                try:
                    title = "🐳 월요일 장 준비 끝!"
                    body = "주말 한정판 세력/외인 매집 TOP 3 리포트가 도착했습니다. 지금 확인하세요!"
                    conn = get_db_connection()
                    cursor = conn.cursor()
                    cursor.execute("SELECT DISTINCT token FROM fcm_tokens WHERE token IS NOT NULL AND token != ''")
                    tokens = [row[0] for row in cursor.fetchall() if row[0]]
                    conn.close()
                    if tokens:
                        send_multicast_notification(tokens, title, body, {"url": "/weekend-whale", "type": "whale_alert"})
                except Exception as e:
                    print(f"[Scheduler-Error] Failed to send whale report push: {e}")
                run_market_scheduler.last_run_whale_push = current_date
                _save_sched_state("last_run_whale_push", current_date)
                
            # [토요일 실행] 오전 9:55 주말 한정 프리미엄 리포트 2종 생성 & VIP 특집 ②(슈퍼 고래 수급 엑스레이) 오픈 알림
            if now.weekday() == 5 and now.hour == 9 and now.minute >= 55 and current_date != last_run_weekend_report_gen:
                try:
                    from utils.weekend_report import _generate_sync_impl
                    from utils.whale_weekend_report import _generate_whale_report_sync, build_whale_vip_alert_payload
                    _generate_sync_impl()
                    whale_data = _generate_whale_report_sync()
                    try:
                        title, body, push_data = build_whale_vip_alert_payload(whale_data)
                        conn = get_db_connection()
                        cursor = conn.cursor()
                        cursor.execute("SELECT DISTINCT token FROM fcm_tokens WHERE token IS NOT NULL AND token != ''")
                        tokens = [row[0] for row in cursor.fetchall() if row[0]]
                        conn.close()
                        if tokens:
                            send_multicast_notification(tokens, title, body, push_data)
                    except Exception as e:
                        print(f"[Scheduler-Error] Failed to send weekend VIP whale report push: {e}")
                except Exception as e:
                    print(f"[Scheduler] Weekend report generation error: {e}")
                last_run_weekend_report_gen = current_date
                _save_sched_state("last_run_weekend_report_gen", current_date)

            # [매일 발송] 밤 11시 50분 일일 방문자 및 시스템 보고서 발송 (Admins)
            if now.hour == 23 and now.minute >= 50 and current_date != last_run_daily_report:
                last_run_daily_report = current_date
                _save_sched_state("last_run_daily_report", current_date)
                _run_bg_job("daily_analytics_report", send_daily_analytics_report)
                
            # [매시간 실행] 구글 시트 통계 동기화 (불사조 모드: 누락 방지)
            if now.minute == 0 and getattr(run_market_scheduler, "last_run_sheets_sync_hour", None) != now.hour:
                run_market_scheduler.last_run_sheets_sync_hour = now.hour
                from google_sheets_sync import sync_analytics_to_sheet
                _run_bg_job("sheets_sync", sync_analytics_to_sheet)
            
            # [매일 실행] 새벽 3시 구글 색인(Indexing) 봇 자동 실행 (최신 종목/테마 페이지 강제 푸시)
            if now.hour == 3 and current_date != getattr(run_market_scheduler, "last_run_google_indexer", None):
                run_market_scheduler.last_run_google_indexer = current_date
                def _g_idx():
                    from google_indexer import get_urls_from_sitemap, publish_urls_to_google, SITEMAP_URL
                    urls = get_urls_from_sitemap(SITEMAP_URL)
                    if urls:
                        publish_urls_to_google(urls)
                _run_bg_job("google_indexer", _g_idx)
                    
            # 5. 주말 테마 리포트 (일요일 18:00 ~ 21:59)
            if day_of_week == 6: # 일요일 (0:월, ..., 6:일)
                if (18 <= now.hour <= 21) and current_date != last_run_weekend_report:
                    try:
                        send_weekend_theme_report()
                        last_run_weekend_report = current_date
                        _save_sched_state("last_run_weekend_report", current_date)
                    except Exception as wtr_e:
                        print(f"[Scheduler-Error] Weekend theme report failed: {wtr_e}")
                    
            # 6. 주말 코인 리포트 (토요일 18:00 ~ 21:59)
            if day_of_week == 5: # 토요일
                if (18 <= now.hour <= 21) and current_date != last_run_weekend_crypto:
                    try:
                        send_weekend_crypto_report()
                        last_run_weekend_crypto = current_date
                        _save_sched_state("last_run_weekend_crypto", current_date)
                    except Exception as wcr_e:
                        print(f"[Scheduler-Error] Weekend crypto report failed: {wcr_e}")
            
            time.sleep(10)
            
        except Exception as e:
            print(f"[Scheduler] Error: {e}")
            time.sleep(60)

main_scheduler_thread = None

def start_scheduler():
    """백그라운드 스레드에서 스케줄러 시작"""
    global main_scheduler_thread
    if main_scheduler_thread is not None and main_scheduler_thread.is_alive():
        print("[Scheduler] Main_Alert_Scheduler is already running. Skipping duplicate spawn.")
        return
        
    main_scheduler_thread = threading.Thread(target=run_market_scheduler, daemon=True)
    main_scheduler_thread.start()
    print("[Scheduler] All Intelligence Services Started")

def delete_old_alerts():
    """3일 지난 알림(Firestore 및 DB) 삭제 (관리자 보고서 포함)"""
    try:
        from firebase_config import initialize_firebase, get_db
        from db_manager import get_db_connection
        from datetime import datetime, timedelta
        import pytz
        
        initialize_firebase()
        db = get_db()
        
        kst = pytz.timezone('Asia/Seoul')
        # [데이터 보존 강화] 최소 3~5일 이상 넉넉히 보존되도록 7일(168시간) 이전 데이터만 정리
        seven_days_ago = datetime.now(kst) - timedelta(days=7)
        
        # 1. Delete from Firestore
        if db:
            alerts_ref = db.collection('alerts')
            query = alerts_ref.where('timestamp', '<', seven_days_ago).limit(100)
            
            deleted_count = 0
            while True:
                docs = query.get()
                if not docs:
                    break
                for doc in docs:
                    doc.reference.delete()
                    deleted_count += 1
            if deleted_count > 0:
                print(f"[Cleanup] Deleted {deleted_count} old alerts from Firestore.")
            
        # 2. Delete from SQLite DB
        conn = get_db_connection()
        cursor = conn.cursor()
        
        # 'alert_history' 테이블의 날짜 컬럼명(triggered_at)에 맞게 수정
        cursor.execute("DELETE FROM alert_history WHERE triggered_at < ?", (seven_days_ago.strftime('%Y-%m-%d %H:%M:%S'),))
        db_deleted = cursor.rowcount
        
        conn.commit()
        conn.close()
        
        if db_deleted > 0:
            print(f"[Cleanup] Deleted {db_deleted} old alerts from SQLite DB.")
            
    except Exception as e:
        print(f"[Cleanup] Failed to delete old alerts: {e}")


if __name__ == "__main__":
    import sys
    if "--test-closing" in sys.argv:
        send_closing_notification("KR")
    elif "--test-morning-radar" in sys.argv:
        send_morning_market_radar()
    elif "--test-evening-scanner" in sys.argv:
        send_evening_closing_scanner()


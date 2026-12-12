import sys
try:
    if sys.stdout.encoding != 'utf-8':
        sys.stdout.reconfigure(encoding='utf-8')
    if sys.stderr.encoding != 'utf-8':
        sys.stderr.reconfigure(encoding='utf-8')
except Exception:
    pass

import os
import time
import asyncio
import concurrent.futures
from fastapi import FastAPI, Header, Body, HTTPException

# 🚀 헤지펀드 관제실 전용 독립 고속 스레드풀 (TurboEngine/SEO 공용 스레드풀 포화 시에도 0.05초 즉시 통과!)
_HF_EXECUTOR = concurrent.futures.ThreadPoolExecutor(max_workers=12, thread_name_prefix="hf_fast")
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from typing import Dict, Optional

# [Routers Import]
from auth import router as auth_router
from routes.market import router as market_router
from routes.analysis import router as analysis_router
from routes.community import router as community_router
from routes.referral import router as referral_router
from routes.ranking import router as ranking_router
from routes.user import router as user_router
from routes.system import router as system_router
from routes.sockets import router as sockets_router
from routes.signals import router as signals_router
from routes.alerts import router as alerts_router
from routes.seo import router as seo_router
from routes.weekend import router as weekend_router
from routes.step_report import router as step_report_router
from routes.closing_scanner import router as closing_scanner_router
from routes.stock_health import router as stock_health_router
from routes.emerging_scanner import router as emerging_scanner_router



# Initialize FastAPI
app = FastAPI(
    title="AI Stock Analyst API",
    version="v3.6.40-STABLE",
    description="최적의 안정성과 속도를 위해 모든 군더더기를 제거한 원상 복구 버전"
)

# Initialize Firebase Admin SDK
try:
    from firebase_config import initialize_firebase
    initialize_firebase()
except Exception as _fb_err:
    print(f"[Warning] Firebase init on startup failed: {_fb_err}")

# [Strict CORS Policy for Security]
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "https://stock-trend-program.vercel.app",
        "https://stocktrendprogram-production.up.railway.app",
        "https://stock-trend-program.co.kr",
        "https://www.stock-trend-program.co.kr"
    ],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)

# [Security Watchdog Middleware]
from security_middleware import SecurityWatchdogMiddleware
app.add_middleware(SecurityWatchdogMiddleware)

@app.middleware("http")
async def log_requests(request, call_next):
    print(f"[Request] {request.method} {request.url.path}")
    response = await call_next(request)
    print(f"[Response] {request.method} {request.url.path} -> {response.status_code}")
    return response

# [Route Registration]
# [Vercel-Fix] Redirect uploads to /tmp if in read-only environment
if os.environ.get("VERCEL"):
    UPLOADS_DIR = "/tmp/uploads"
else:
    UPLOADS_DIR = os.path.join(os.path.dirname(__file__), "uploads")

os.makedirs(UPLOADS_DIR, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=UPLOADS_DIR), name="uploads")
from routes.marketing import router as marketing_router
from routes.master import router as master_router

app.include_router(system_router, prefix="/api/system", tags=["System"])
app.include_router(auth_router, prefix="/api/auth", tags=["Auth"])
app.include_router(market_router, prefix="/api/market", tags=["Market"])
app.include_router(analysis_router, prefix="/api/analysis", tags=["Analysis"])
app.include_router(community_router, prefix="/api", tags=["Community"])
app.include_router(user_router, prefix="/api", tags=["User"])
app.include_router(signals_router, prefix="/api", tags=["Signals"])
app.include_router(alerts_router, prefix="/api", tags=["Alerts"])
app.include_router(marketing_router, prefix="/api/marketing", tags=["Marketing"])
app.include_router(master_router, prefix="/api/master", tags=["Master"])
app.include_router(seo_router, prefix="/api", tags=["SEO"])
app.include_router(referral_router, prefix="/api/referral", tags=["Referral"])
app.include_router(ranking_router, prefix="/api/ranking", tags=["Ranking"])
app.include_router(weekend_router, tags=["Weekend"])
app.include_router(step_report_router, prefix="/api", tags=["StepReport"])
app.include_router(closing_scanner_router, prefix="/api", tags=["ClosingScanner"])
app.include_router(stock_health_router, prefix="/api", tags=["StockHealth"])
app.include_router(emerging_scanner_router, prefix="/api/market", tags=["EmergingScanner"])
from routes.strategy_lab import router as strategy_lab_router
app.include_router(strategy_lab_router, prefix="/api", tags=["StrategyLab"])
from routes.economics import router as economics_router
app.include_router(economics_router, prefix="/api", tags=["Economics"])



import traceback
from fastapi.responses import JSONResponse
from fastapi import Request

@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    error_msg = f"Global Exception: {str(exc)}\n{traceback.format_exc()}"
    print(error_msg)
    return JSONResponse(
        status_code=500,
        content={"status": "error", "message": str(exc), "traceback": traceback.format_exc()}
    )

# [Backward Compatibility] Support old ETF detail path to fix 404 while frontend redeploys
@app.get("/api/etf-detail/{symbol}", tags=["Compatibility"])
async def legacy_etf_detail(symbol: str):
    from etf_detail import get_etf_detail
    return get_etf_detail(symbol)

from auth import AttendanceRequest, attendance_check, get_user_profile

@app.post("/api/user/attendance", tags=["Compatibility"])
def legacy_attendance(req: AttendanceRequest):
    return attendance_check(req)

@app.get("/api/user/{user_id}/profile", tags=["Compatibility"])
def legacy_profile(user_id: str):
    return get_user_profile(user_id)
from routes.debug import router as debug_router
app.include_router(debug_router, prefix="/api")
from routes.debug_notify import router as debug_notify_router
app.include_router(debug_notify_router, prefix="/api")
app.include_router(sockets_router, tags=["WebSocket"])

@app.on_event("startup")
async def startup_event():
    import concurrent.futures
    loop = asyncio.get_running_loop()
    loop.set_default_executor(concurrent.futures.ThreadPoolExecutor(max_workers=50))
    """서버 생존(Port Binding)을 최우선으로 하여 가장 쾌적하게 기동합니다."""
    print(f"\n[Startup] Nuclear Stability Mode active on PID: {os.getpid()}")
    
    # 1. 필수 DB 초기화 (비동기 처리로 부팅 속도 극대화)
    try:
        from db_manager import init_db
        from utils.briefing_store import init_briefing_table
        await asyncio.to_thread(init_db)
        await asyncio.to_thread(init_briefing_table)
    except Exception as e:
        print(f"[Startup] DB Init Warning: {e}")

    # 2. 배경 서비스는 서버가 완전히 안정화되고 입구가 열린 40초 뒤에 아주 천천히 깨웁니다.
    async def gradual_background_startup():
        await asyncio.sleep(40)
        print("[Background] Starting secondary services...")
        try:
            from background_indexer import background_indexer
            asyncio.create_task(background_indexer.run_forever())
        except: pass
        
        try:
            from auto_trader_service import start_auto_trader_daemon
            start_auto_trader_daemon(45)
        except Exception as e:
            print(f"[Background] AutoTrader daemon init warning: {e}")

        await asyncio.sleep(5)
        try:
            print("[Background] Starting price alerts & batch news...")
            from price_alerts import price_alert_monitor, create_price_alerts_tables
            await asyncio.to_thread(create_price_alerts_tables)
            asyncio.create_task(price_alert_monitor.start())
            print("[Background] price_alert_monitor task created.")
        except Exception as e:
            print(f"[Background] Error starting price alerts: {e}")
            traceback.print_exc()

        try:
            # ✅ [v7.0.0] 1만명 규모 배치 뉴스 시스템 (공식 네이버 Open API)
            # 기존: 이용자별 × 종목별 → API 폭주 (비효율)
            # 개선: 종목별 1회 수집 → 이용자별 분류 발송 (API 최소화)
            print("[Background] Starting batch news system...")
            from batch_news_system import batch_news_system
            asyncio.create_task(batch_news_system.start(interval_minutes=5))
            print("[Background] batch_news_system task created. (5 min interval)")
        except Exception as e:
            print(f"[Background] Error starting batch news system: {e}")
            traceback.print_exc()

        try:
            # Auto Price Alert Monitor
            from auto_price_alerts import AutoPriceMonitor
            auto_price_monitor = AutoPriceMonitor()
            asyncio.create_task(auto_price_monitor.start())
            print("[Background] auto_price_monitor task created.")
            
            # After Hours Alert Monitor
            from after_hours_alerts import after_hours_alert_loop
            asyncio.create_task(after_hours_alert_loop())
            print("[Background] after_hours_alert_loop task created.")

            # Closing Quant Scanner Alert Monitor (5% 변동 및 10% 벤치마크선 실시간 도달 알림)
            from quant_scanner_alerts import quant_scanner_alert_monitor
            asyncio.create_task(quant_scanner_alert_monitor.start())
            print("[Background] quant_scanner_alert_monitor task created.")
        except Exception as e:
            print(f"[Background] Error starting auto price alerts: {e}")
            traceback.print_exc()

        try:
            # [BugFix] alerts.json 기반 사용자 설정 알림 체크 루프 (60초마다)
            async def check_alerts_loop():
                print("[AlertsLoop] JSON-based alert checker started (60s interval)")
                await asyncio.sleep(30)  # 서버 안정화 후 시작
                while True:
                    try:
                        from alerts import check_alerts
                        triggered = await asyncio.to_thread(check_alerts)
                        if triggered:
                            print(f"[AlertsLoop] {len(triggered)} alert(s) triggered and sent!")
                    except Exception as e:
                        print(f"[AlertsLoop] Error: {e}")
                    await asyncio.sleep(60)
            asyncio.create_task(check_alerts_loop())
            print("[Background] check_alerts_loop task created.")
        except Exception as e:
            print(f"[Background] Error starting check_alerts_loop: {e}")
            traceback.print_exc()

        try:
            # [Auto-Heal Scraper] 매일 1회 (혹은 12시간마다) KIND 크롤러 헬스체크
            async def auto_heal_loop():
                print("[AutoHealLoop] KIND Scraper health checker started")
                await asyncio.sleep(60) # 서버 안정화 후 시작
                while True:
                    try:
                        from auto_heal_scraper import run_health_check_and_heal
                        await asyncio.to_thread(run_health_check_and_heal)
                    except Exception as e:
                        print(f"[AutoHealLoop] Error: {e}")
                    # 12시간(43200초) 대기
                    await asyncio.sleep(43200)
            asyncio.create_task(auto_heal_loop())
            print("[Background] auto_heal_loop task created.")
        except Exception as e:
            print(f"[Background] Error starting auto_heal_loop: {e}")
            traceback.print_exc()

        try:
            # [Theme Precacher] 인기 테마 10개를 3시간마다 사전 캐싱하여 응답 속도 최적화
            async def theme_precache_loop():
                print("[ThemePrecacheLoop] Popular theme precacher started")
                await asyncio.sleep(90) # 서버 안정화 후 시작
                
                popular_themes = [
                    "온디바이스AI", "비만치료제", "전력기기", "자율주행", "K-푸드", 
                    "화장품", "로봇", "원전", "HBM", "CXL", "유리기판", 
                    "전고체배터리", "우주항공", "데이터센터", "양자암호", 
                    "핵융합", "저PBR", "가상화폐", "신재생에너지", "비대면진료", 
                    "웹툰", "방위산업", "미용기기", "인공지능", "반도체"
                ]
                
                while True:
                    try:
                        from holiday_checker import is_global_weekend_closure
                        if is_global_weekend_closure():
                            print("[ThemePrecacheLoop] 💤 Global weekend closure (Sat 06:00 ~ Sun 20:00). Skipping AI theme precache to save Gemini API costs.")
                            await asyncio.sleep(3600)
                            continue

                        from db_manager import get_cached_theme
                        from ai_analysis import analyze_theme
                        
                        for theme in popular_themes:
                            cached = await asyncio.to_thread(get_cached_theme, theme)
                            if not cached:
                                print(f"[ThemePrecacheLoop] Precaching uncached/expired theme: {theme}")
                                # analyze_theme 내부에 save_theme_cache 로직이 있어 자동 캐싱됨
                                await asyncio.to_thread(analyze_theme, theme)
                                # 연속적인 API 호출로 인한 Rate Limit 방지용 대기
                                await asyncio.sleep(10)
                            else:
                                print(f"[ThemePrecacheLoop] Theme '{theme}' is already cached.")
                                
                    except Exception as e:
                        print(f"[ThemePrecacheLoop] Error: {e}")
                        
                    # 3시간(10800초) 대기 후 다시 확인 (DB 캐시 수명이 3시간이므로)
                    await asyncio.sleep(10800)
                    
            asyncio.create_task(theme_precache_loop())
            print("[Background] theme_precache_loop task created.")
        except Exception as e:
            print(f"[Background] Error starting theme_precache_loop: {e}")
            traceback.print_exc()

        try:
            # [Signal Precacher] 최근 글로벌 마켓 시그널 상위 20개 브리핑 사전 캐싱 (타임아웃 방지)
            async def signal_precache_loop():
                print("[SignalPrecacheLoop] Global market signal precacher started")
                await asyncio.sleep(120) # 서버 안정화 후 시작
                
                while True:
                    try:
                        from holiday_checker import is_global_weekend_closure
                        if is_global_weekend_closure():
                            print("[SignalPrecacheLoop] 💤 Global weekend closure (Sat 06:00 ~ Sun 20:00). Skipping AI signal briefing to save Gemini API costs.")
                            await asyncio.sleep(3600)
                            continue

                        from db_manager import get_recent_signals
                        from turbo_engine import turbo_engine
                        from routes.signals import get_signal_briefing
                        
                        # 최근 시그널 20개 가져오기
                        signals = await asyncio.to_thread(get_recent_signals, 20)
                        
                        # 중복되지 않는 symbol 목록 추출
                        symbols = list(set([s.get("symbol") for s in signals if s.get("symbol")]))
                        
                        for sym in symbols:
                            cache_key = f"signal_briefing_{sym}"
                            cached = turbo_engine.get_cache(cache_key)
                            
                            if not cached:
                                print(f"[SignalPrecacheLoop] Precaching uncached signal briefing: {sym}")
                                # get_signal_briefing 내부에 AI 분석 및 캐싱 로직이 포함됨
                                await asyncio.to_thread(get_signal_briefing, sym)
                                # AI 분석이 무겁기 때문에 종목 간 15초 대기
                                await asyncio.sleep(15)
                                
                    except Exception as e:
                        print(f"[SignalPrecacheLoop] Error: {e}")
                        
                    # 1시간 대기 후 재스캔
                    await asyncio.sleep(3600)
                    
            asyncio.create_task(signal_precache_loop())
            print("[Background] signal_precache_loop task created.")
        except Exception as e:
            print(f"[Background] Error starting signal_precache_loop: {e}")
            traceback.print_exc()

        # 4. 장마감 결산 리포트 서비스 시작 (KST 15:40 / 06:10)
        try:
            from scheduler_service import start_scheduler
            start_scheduler()
        except: pass

        # 5. 공시 및 시간별 브리핑 스케줄러 시작
        try:
            from scheduler import disclosure_scheduler_loop, hourly_briefing_scheduler_loop, auto_blog_scheduler_loop, watchdog_scheduler_loop, seo_blog_scheduler_loop, google_indexer_scheduler_loop, dividend_alerts_scheduler_loop, weekly_blog_bot_scheduler_loop, weekend_report_scheduler_loop, cleanup_alerts_scheduler_loop, cleanup_system_logs_scheduler_loop, fomo_alert_scheduler_loop, dormant_user_scheduler_loop, whale_alert_scheduler_loop, dart_whale_scheduler_loop, sec_whale_scheduler_loop, premium_report_scheduler_loop, calendar_alerts_scheduler_loop, morning_macro_scheduler_loop, ceo_risk_radar_scheduler_loop, daily_hedge_fund_top3_scheduler_loop
            from ranking_calculator import ranking_calculator_loop
            
            asyncio.create_task(disclosure_scheduler_loop())
            asyncio.create_task(hourly_briefing_scheduler_loop())
            asyncio.create_task(auto_blog_scheduler_loop())
            asyncio.create_task(seo_blog_scheduler_loop())
            asyncio.create_task(watchdog_scheduler_loop())
            asyncio.create_task(cleanup_alerts_scheduler_loop())
            asyncio.create_task(cleanup_system_logs_scheduler_loop())
            asyncio.create_task(google_indexer_scheduler_loop())
            asyncio.create_task(dividend_alerts_scheduler_loop())
            asyncio.create_task(weekly_blog_bot_scheduler_loop())
            asyncio.create_task(ranking_calculator_loop())
            asyncio.create_task(weekend_report_scheduler_loop())
            asyncio.create_task(fomo_alert_scheduler_loop())
            asyncio.create_task(dormant_user_scheduler_loop())
            # asyncio.create_task(whale_alert_scheduler_loop())       # 🇰🇷 외국인 순매수 1위 (30분) - 중복 발송 버그로 인해 비활성화 (scheduler_service.py에서 통합 처리)
            # asyncio.create_task(dart_whale_scheduler_loop())        # 🇰🇷 DART 대량보유/임원거래 (5분) - 중복 발송 버그로 인해 비활성화 (scheduler.py의 disclosure_bot이 통합 처리함)
            asyncio.create_task(sec_whale_scheduler_loop())         # 🇺🇸 SEC Form4/13F (5분)
            asyncio.create_task(premium_report_scheduler_loop())    # 💎 VIP 프리미엄 리포트 (15:45)
            asyncio.create_task(calendar_alerts_scheduler_loop())   # 📅 실적·배당 캘린더 D-Day 다가옴 자동 알림 (08:30)
            asyncio.create_task(morning_macro_scheduler_loop())   # 🌅 대표님 07:20 모닝 글로벌 특보 자동 분석 & 상정
            asyncio.create_task(daily_hedge_fund_top3_scheduler_loop()) # 🏆 매일 08:40·12:15 13인 AI 엄선 TOP 3 자동 갱신
            asyncio.create_task(ceo_risk_radar_scheduler_loop())   # 🚨 대표님 전용 글로벌 리스크 레이더 (10분)
        except Exception as e:
            print(f"Error starting schedulers: {e}")

        # 6. 전광판 지수 상시 정찰대 (15초마다 미리 수집하여 0초 응답 달성)
        async def market_ticker_warmer():
            from stock_data import get_market_data
            print("[Turbo] Market Ticker Warmer Service Started.")
            while True:
                try:
                    await asyncio.to_thread(get_market_data)
                except: pass
                await asyncio.sleep(15) 
        
        asyncio.create_task(market_ticker_warmer())

        print("[Background] All services active.")

        # 4. [v5.4.0] 개선된 글로벌 랭킹 캐시 워밍업 (Safe Sequential Mode)
        async def ranking_cache_warmer():
            # 소켓 레벨의 타임아웃을 3.0초로 설정하여 외부 통신 무한 대기 방지 (데드락 예방 핵심)
            import socket
            socket.setdefaulttimeout(3.0)
            
            print("[Turbo] Global Ranking Cache Warmer Started in Safe Mode.")
            from rank_data import get_global_ranking, get_naver_ranking, crawl_naver_movers, get_etf_ranking
            from korea_data import get_market_insights_data
            
            combos = [
                ("KOSPI", "trading_volume"),
                ("KOSPI", "trading_amount"),
                ("KOSPI", "popular_search"),
                ("USA",   "trading_volume"),
            ]
            
            while True:
                start_time = time.time()
                try:
                    # [Safety Fix] 스레드 폭주 및 데드락을 방지하기 위해 병렬(gather) 실행 대신
                    # 0.5초의 텀을 두고 하나씩 안전하게 캐시를 갱신합니다. (1vCPU 최적화)
                    for market, cat in combos:
                        await asyncio.to_thread(get_global_ranking, market, cat)
                        await asyncio.sleep(0.5)
                    
                    # ETF 랭킹 워밍업
                    await asyncio.to_thread(get_etf_ranking, "KR")
                    await asyncio.sleep(0.5)
                    await asyncio.to_thread(get_etf_ranking, "US")
                    await asyncio.sleep(0.5)
                    
                    # 국내 인사이트 요약 데이터
                    await asyncio.to_thread(get_market_insights_data)
                    await asyncio.sleep(0.5)
                    
                    # 거래 상위 랭킹 및 변동주 크롤러 기동
                    await asyncio.to_thread(get_naver_ranking, "krx", "quant")
                    await asyncio.sleep(0.5)
                    await asyncio.to_thread(crawl_naver_movers)
                    
                    duration = time.time() - start_time
                    print(f"[Turbo] Cache Warm-up Completed in {duration:.1f}s.")
                except Exception as e:
                    print(f"[Turbo] Cache Warmer Critical Error: {e}")
                
                # 다음 주기까지 대기 (주기 2분 유지)
                await asyncio.sleep(max(30, 120 - (time.time() - start_time)))

        # [v6.5.0] Safe Mode로 개선되어 활성화
        asyncio.create_task(ranking_cache_warmer())

    asyncio.create_task(gradual_background_startup())

@app.get("/")
def read_root():
    return {"status": "success", "message": "Resilient API is Online."}

@app.get("/api/health")
async def health_check():
    return {"status": "ok", "version": "v1.0.0"}

@app.get("/api/live_events/latest")
async def get_latest_live_event():
    try:
        from firebase_admin import firestore
        db = firestore.client()
        docs = db.collection("live_events").order_by("timestamp", direction=firestore.Query.DESCENDING).limit(1).stream()
        for doc in docs:
            data = doc.to_dict()
            data['id'] = doc.id
            if data.get('timestamp'):
                data['timestamp'] = int(data['timestamp'].timestamp() * 1000)
            return {"status": "success", "data": data}
        return {"status": "success", "data": None}
    except Exception as e:
        import traceback
        traceback.print_exc()
        return {"status": "error", "message": str(e)}

@app.get("/api/blog/posts")
def get_blog_posts(page: int = 1, limit: int = 10):
    """
    Firestore blog_posts 콜렉션에서 블로그 포스트 목록을 페이지별로 반환
    Next.js 서버사이드에서 직접 Firestore 연결 실패 문제 해결
    """
    import firebase_admin
    from firebase_admin import firestore
    from google.cloud.firestore_v1 import Query
    from firebase_config import initialize_firebase

    initialize_firebase()
    if not firebase_admin._apps:
        return {"status": "error", "message": "Firebase not initialized", "posts": [], "total": 0, "totalPages": 0}

    try:
        db = firestore.client()
        collRef = db.collection("blog_posts")

        # 전체 카운트 (스트림 방식 대신 AggregationQuery 사용)
        count_query = collRef.count()
        count_result = count_query.get()
        total = count_result[0][0].value if count_result else 0
        totalPages = max(1, -(-total // limit))

        # 최신순 정렬 후 해당 페이지 슬라이싱
        q = collRef.order_by("createdAt", direction=Query.DESCENDING).limit(page * limit)
        docs = list(q.stream())

        start = (page - 1) * limit
        paged_docs = docs[start:start + limit]

        posts = []
        for doc in paged_docs:
            data = doc.to_dict()
            created_at = data.get("createdAt")
            if hasattr(created_at, "isoformat"):
                created_at_str = created_at.isoformat()
            else:
                created_at_str = str(created_at)
            posts.append({
                "id": doc.id,
                "title": data.get("title", "제목 없음"),
                "content": (data.get("content", ""))[:500],
                "createdAt": created_at_str,
                "tags": data.get("tags", []),
                "slug": data.get("slug", doc.id),
                "viewCount": data.get("viewCount", 0),
                "author": data.get("author", "관리자"),
            })

        return {"status": "ok", "posts": posts, "total": total, "totalPages": totalPages}
    except Exception as e:
        print(f"[Blog API] Error: {e}")
        return {"status": "error", "message": str(e), "posts": [], "total": 0, "totalPages": 0}

@app.get("/api/blog/posts/{slug}")
def get_blog_post(slug: str):
    """
    특정 슬러그(또는 ID)의 블로그 포스트 상세 정보 반환
    Next.js 서버사이드 Firestore 연결 문제 해결용
    """
    import firebase_admin
    from firebase_admin import firestore
    from firebase_config import initialize_firebase

    initialize_firebase()
    if not firebase_admin._apps:
        return {"status": "error", "message": "Firebase not initialized"}

    try:
        db = firestore.client()
        collRef = db.collection("blog_posts")
        
        # 1. slug 필드로 먼저 검색
        docs = list(collRef.where("slug", "==", slug).limit(1).stream())
        doc = None
        
        if docs:
            doc = docs[0]
        else:
            # 2. 없으면 문서 ID로 조회 (기존 방식)
            doc_ref = collRef.document(slug)
            doc_snap = doc_ref.get()
            if doc_snap.exists:
                doc = doc_snap
                
        if not doc:
            return {"status": "error", "message": "Post not found"}
            
        data = doc.to_dict()
        created_at = data.get("createdAt")
        if hasattr(created_at, "isoformat"):
            created_at_str = created_at.isoformat()
        else:
            created_at_str = str(created_at)
            
        post = {
            "id": doc.id,
            "title": data.get("title", "제목 없음"),
            "content": data.get("content", ""),
            "createdAt": created_at_str,
            "tags": data.get("tags", []),
            "slug": data.get("slug", doc.id),
            "viewCount": data.get("viewCount", 0),
            "author": data.get("author", "관리자"),
        }
        
        return {"status": "ok", "post": post}
        
    except Exception as e:
        print(f"[Blog API] Error: {e}")
        return {"status": "error", "message": str(e)}


@app.post("/api/blog/{blog_id}/view")
def increment_blog_view(blog_id: str):
    """
    [v6.5.0 Fix] Frontend sends POST to /api/blog/{id}/view but next.config.ts rewrites ALL /api requests to backend.
    Therefore, the backend must handle this to increment the Firestore view count.
    """
    import firebase_admin
    from firebase_admin import firestore
    
    if not firebase_admin._apps:
        return {"status": "error", "message": "Firebase not initialized"}
        
    try:
        db = firestore.client()
        doc_ref = db.collection("blog_posts").document(blog_id)
        doc_ref.update({"viewCount": firestore.Increment(1)})
        return {"success": True, "message": "View count updated"}
    except Exception as e:
        print(f"[Blog View] Error updating view count for {blog_id}: {e}")
        return {"success": False, "message": str(e)}

@app.get("/api/blog/live-context")
async def get_blog_live_context_api(slug: str = "", title: str = "", tags: str = ""):
    """
    블로그 칼럼용 실시간 시장 체온계(코스피·코스닥·나스닥·S&P500·환율·미 10년물),
    주제별 핵심 연관 종목 실시간 시세, 네이버 급등 테마 TOP 5, 3초 요약·용어풀이·체크리스트 반환
    """
    try:
        from blog_live_context import get_blog_live_context
        return await asyncio.to_thread(get_blog_live_context, slug, title, tags)
    except Exception as e:
        print(f"[Blog Live Context] Error: {e}")
        return {"status": "error", "message": str(e)}

@app.get("/api/theory/posts")
def get_theory_posts(page: int = 1, limit: int = 10):
    """
    Firestore theory_posts 콜렉션에서 주식 이론 포스트 목록을 페이지별로 반환
    """
    import firebase_admin
    from firebase_admin import firestore
    from google.cloud.firestore_v1 import Query
    from firebase_config import initialize_firebase

    initialize_firebase()
    if not firebase_admin._apps:
        return {"status": "error", "message": "Firebase not initialized", "posts": [], "total": 0, "totalPages": 0}

    try:
        db = firestore.client()
        collRef = db.collection("theory_posts")

        count_query = collRef.count()
        count_result = count_query.get()
        total = count_result[0][0].value if count_result else 0
        totalPages = max(1, -(-total // limit))

        q = collRef.order_by("createdAt", direction=Query.DESCENDING).limit(page * limit)
        docs = list(q.stream())

        start = (page - 1) * limit
        paged_docs = docs[start:start + limit]

        posts = []
        for doc in paged_docs:
            data = doc.to_dict()
            created_at = data.get("createdAt")
            if hasattr(created_at, "isoformat"):
                created_at_str = created_at.isoformat()
            else:
                created_at_str = str(created_at)
            posts.append({
                "id": doc.id,
                "title": data.get("title", "제목 없음"),
                "content": (data.get("content", ""))[:500],
                "createdAt": created_at_str,
                "tags": data.get("tags", []),
                "slug": data.get("slug", doc.id),
                "viewCount": data.get("viewCount", 0),
                "author": data.get("author", "StockTrend 차트 마스터"),
            })

        return {"status": "ok", "posts": posts, "total": total, "totalPages": totalPages}
    except Exception as e:
        print(f"[Theory API] Error: {e}")
        return {"status": "error", "message": str(e), "posts": [], "total": 0, "totalPages": 0}

@app.get("/api/theory/posts/{slug}")
def get_theory_post(slug: str):
    """
    특정 슬러그의 주식 이론 포스트 상세 정보 반환
    """
    import firebase_admin
    from firebase_admin import firestore
    from firebase_config import initialize_firebase

    initialize_firebase()
    if not firebase_admin._apps:
        return {"status": "error", "message": "Firebase not initialized"}

    try:
        db = firestore.client()
        collRef = db.collection("theory_posts")
        
        docs = list(collRef.where("slug", "==", slug).limit(1).stream())
        doc = None
        
        if docs:
            doc = docs[0]
        else:
            doc_ref = collRef.document(slug)
            doc_snap = doc_ref.get()
            if doc_snap.exists:
                doc = doc_snap
                
        if not doc:
            return {"status": "error", "message": "Post not found"}
            
        data = doc.to_dict()
        created_at = data.get("createdAt")
        if hasattr(created_at, "isoformat"):
            created_at_str = created_at.isoformat()
        else:
            created_at_str = str(created_at)
            
        post = {
            "id": doc.id,
            "title": data.get("title", "제목 없음"),
            "content": data.get("content", ""),
            "createdAt": created_at_str,
            "tags": data.get("tags", []),
            "slug": data.get("slug", doc.id),
            "viewCount": data.get("viewCount", 0),
            "author": data.get("author", "StockTrend 차트 마스터"),
        }
        
        return {"status": "ok", "post": post}
        
    except Exception as e:
        print(f"[Theory API] Error: {e}")
        return {"status": "error", "message": str(e)}

@app.post("/api/theory/{theory_id}/view")
def increment_theory_view(theory_id: str):
    import firebase_admin
    from firebase_admin import firestore
    
    if not firebase_admin._apps:
        return {"status": "error", "message": "Firebase not initialized"}
        
    try:
        db = firestore.client()
        doc_ref = db.collection("theory_posts").document(theory_id)
        doc_ref.update({"viewCount": firestore.Increment(1)})
        return {"success": True, "message": "View count updated"}
    except Exception as e:
        print(f"[Theory View] Error updating view count for {theory_id}: {e}")
        return {"success": False, "message": str(e)}

@app.get("/api/admin/news-stats")
def news_api_stats():
    """배치 뉴스 시스템 API 호출 통계 (관리자용)"""
    try:
        from batch_news_system import batch_news_system
        stats = batch_news_system.get_api_stats()
        return {"status": "ok", "stats": stats}
    except Exception as e:
        return {"status": "error", "message": str(e)}

@app.get("/api/admin/logs")
def get_admin_system_logs(limit: int = 100):
    """최근 시스템 로그를 반환하는 관리자 전용 API"""
    try:
        from db_manager import get_system_logs
        logs = get_system_logs(limit=limit)
        return {"status": "success", "data": logs}
    except Exception as e:
        return {"status": "error", "message": str(e)}

if __name__ == "__main__":
    import uvicorn
    # Railway 등 배포 환경에서는 PORT 환경변수를 사용해야 함
    port = int(os.environ.get("PORT", 8000))
    # 운영 환경에서는 reload=False 권장
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=False)

@app.get("/api/seo_posts/{slug}")
def get_seo_post(slug: str):
    from firebase_config import initialize_firebase
    from firebase_admin import firestore
    initialize_firebase()
    db = firestore.client()
    doc_ref = db.collection("seo_posts").document(slug)
    doc = doc_ref.get()
    if doc.exists:
        data = doc.to_dict()
        created_at = data.get("createdAt")
        if hasattr(created_at, "isoformat"):
            created_at_str = created_at.isoformat()
        else:
            created_at_str = str(created_at)
        data["createdAt"] = created_at_str
        return {"status": "ok", "post": data}
    else:
        return {"status": "error", "message": "Post not found"}

@app.get("/api/seo_posts")
def get_seo_posts_list(page: int = 1, limit: int = 10):
    import firebase_admin
    from firebase_admin import firestore
    from google.cloud.firestore_v1 import Query
    from firebase_config import initialize_firebase

    initialize_firebase()
    if not firebase_admin._apps:
        return {"status": "error", "message": "Firebase not initialized", "posts": [], "total": 0, "totalPages": 0}

    try:
        db = firestore.client()
        collRef = db.collection("seo_posts")

        count_query = collRef.count()
        count_result = count_query.get()
        total = count_result[0][0].value if count_result else 0
        totalPages = max(1, -(-total // limit))

        q = collRef.order_by("createdAt", direction=Query.DESCENDING).limit(page * limit)
        docs = list(q.stream())

        start = (page - 1) * limit
        paged_docs = docs[start:start + limit]

        posts = []
        for doc in paged_docs:
            data = doc.to_dict()
            created_at = data.get("createdAt")
            if hasattr(created_at, "isoformat"):
                created_at_str = created_at.isoformat()
            else:
                created_at_str = str(created_at)
            posts.append({
                "id": doc.id,
                "title": data.get("title", "제목 없음"),
                "content": (data.get("content", ""))[:500],
                "createdAt": created_at_str,
                "tags": data.get("tags", []),
                "slug": data.get("slug", doc.id),
                "viewCount": data.get("viewCount", 0),
                "author": data.get("author", "AI 애널리스트"),
            })

        return {"status": "ok", "posts": posts, "total": total, "totalPages": totalPages}
    except Exception as e:
        print(f"[SEO Posts API] Error: {e}")
        return {"status": "error", "message": str(e), "posts": [], "total": 0, "totalPages": 0}


# ============================================================
# [ADMIN-ONLY] 대표님 전용 24시간 무인 AI 자동매매 사령부 API
# 일반 유저 접근 시 403 차단 (X-Admin-Key 필수)
# ============================================================
def _verify_admin_key(x_admin_key: Optional[str], authorization: Optional[str] = None) -> bool:
    if x_admin_key == "StockTrendSecretAdmin2026!":
        return True
    if authorization and authorization.startswith("Bearer "):
        token = authorization.replace("Bearer ", "").strip()
        if token:
            try:
                from firebase_admin import auth as fb_auth
                from firebase_config import initialize_firebase
                initialize_firebase()
                decoded = fb_auth.verify_id_token(token)
                email = (decoded.get("email") or "").lower().strip()
                return email in ("rnfjr@gmail.com", "rnfjrlakdmf@gmail.com")
            except Exception:
                return False
    return False


@app.get("/api/system/admin/auto-trader/status")
async def api_admin_auto_trader_status(x_admin_key: Optional[str] = Header(None), authorization: Optional[str] = Header(None)):
    if not _verify_admin_key(x_admin_key, authorization):
        raise HTTPException(status_code=403, detail="Admin access only")
    from auto_trader_service import get_dashboard_summary
    loop = asyncio.get_running_loop()
    data = await loop.run_in_executor(_HF_EXECUTOR, get_dashboard_summary)
    return {"status": "success", "data": data}


@app.post("/api/system/admin/auto-trader/config")
def api_admin_auto_trader_config(payload: dict = Body(...), x_admin_key: Optional[str] = Header(None), authorization: Optional[str] = Header(None)):
    if not _verify_admin_key(x_admin_key, authorization):
        raise HTTPException(status_code=403, detail="Admin access only")
    from auto_trader_service import update_auto_trader_config
    return {"status": "success", "data": update_auto_trader_config(payload)}


@app.post("/api/system/admin/auto-trader/run-cycle")
def api_admin_auto_trader_run_cycle(payload: dict = Body(default={}), x_admin_key: Optional[str] = Header(None), authorization: Optional[str] = Header(None)):
    if not _verify_admin_key(x_admin_key, authorization):
        raise HTTPException(status_code=403, detail="Admin access only")
    from auto_trader_service import run_auto_trader_cycle
    force_buy = bool(payload.get("force_buy", True))
    return {"status": "success", "data": run_auto_trader_cycle(force_buy=force_buy)}


@app.post("/api/system/admin/auto-trader/close-position")
def api_admin_auto_trader_close_pos(payload: dict = Body(...), x_admin_key: Optional[str] = Header(None), authorization: Optional[str] = Header(None)):
    if not _verify_admin_key(x_admin_key, authorization):
        raise HTTPException(status_code=403, detail="Admin access only")
    from auto_trader_service import manual_close_position
    symbol = str(payload.get("symbol", "")).strip()
    return {"status": "success", "data": manual_close_position(symbol)}


@app.post("/api/system/admin/auto-trader/panic-sell")
def api_admin_auto_trader_panic_sell(x_admin_key: Optional[str] = Header(None), authorization: Optional[str] = Header(None)):
    if not _verify_admin_key(x_admin_key, authorization):
        raise HTTPException(status_code=403, detail="Admin access only")
    from auto_trader_service import panic_sell_all
    return {"status": "success", "data": panic_sell_all()}


@app.post("/api/system/admin/auto-trader/reset-paper")
def api_admin_auto_trader_reset_paper(payload: dict = Body(default={}), x_admin_key: Optional[str] = Header(None), authorization: Optional[str] = Header(None)):
    if not _verify_admin_key(x_admin_key, authorization):
        raise HTTPException(status_code=403, detail="Admin access only")
    from auto_trader_service import reset_paper_account
    cap = int(payload.get("initial_capital_krw", 10000000))
    return {"status": "success", "data": reset_paper_account(cap)}


@app.post("/api/system/admin/auto-trader/test-fcm")
def api_admin_auto_trader_test_fcm():
    from auto_trader_service import send_test_auto_trade_fcm
    res = send_test_auto_trade_fcm()
    return {"status": "success", "message": "✅ 대표님 스마트폰(FCM) 및 [🤖 자동매매 알림] 탭으로 실시간 체결 알림이 발송되었습니다!", "data": res}


@app.post("/api/system/admin/auto-trader/hedge-fund/analyze")
async def api_admin_hedge_fund_analyze(
    payload: dict = Body(default={}),
    x_admin_key: Optional[str] = Header(None),
    authorization: Optional[str] = Header(None),
    x_ceo_email: Optional[str] = Header(None),
    x_user_id: Optional[str] = Header(None),
):
    ceo_ok = str(x_ceo_email or "").strip().lower() in ("rnfjr@gmail.com", "rnfjrlakdmf@gmail.com")
    if not ceo_ok and not _verify_admin_key(x_admin_key, authorization):
        raise HTTPException(status_code=403, detail="Admin access only")

    def _run():
        from trading_agents_service import run_trading_agents_council, _resolve_target_symbol
        target = str(payload.get("target") or payload.get("symbol") or "").strip()
        capital_krw = int(payload.get("capital_krw") or 100000)
        force_refresh = bool(payload.get("force_refresh", False))
        user_avg_price = float(payload.get("user_avg_price") or 0.0)
        user_quantity = float(payload.get("user_quantity") or 0.0)
        position_source = str(payload.get("position_source") or "").strip()

        # 프론트에서 평단가/수량을 안 넘겼더라도 DB 관심종목·사령부 보유 포지션에서 자동 매칭!
        if (user_avg_price <= 0 or user_quantity <= 0) and target:
            try:
                clean_sym, _, _ = _resolve_target_symbol(target)
                if clean_sym:
                    uid = str(payload.get("user_id") or x_user_id or "").strip()
                    if uid and not uid.lower().startswith("guest"):
                        from db_manager import get_watchlist_holding_for_symbol
                        db_avg, db_qty, _ = get_watchlist_holding_for_symbol(uid, clean_sym)
                        if db_avg > 0 and db_qty > 0:
                            user_avg_price = db_avg
                            user_quantity = db_qty
                            position_source = position_source or "WATCHLIST"
                    if user_avg_price <= 0 or user_quantity <= 0:
                        from auto_trader_service import load_state
                        st = load_state()
                        cfg_mode = str((st.get("config") or {}).get("mode") or "AI_PAPER").upper()
                        for pos in (st.get("positions") or []):
                            p_sym = str(pos.get("symbol") or "").split(".")[0].upper()
                            if p_sym == clean_sym.upper():
                                p_avg = float(pos.get("avg_price") or pos.get("buy_price") or 0.0)
                                p_qty = float(pos.get("qty") or pos.get("quantity") or 0.0)
                                if p_avg > 0 and p_qty > 0:
                                    user_avg_price = p_avg
                                    user_quantity = p_qty
                                    position_source = "AUTO_TRADER_REAL" if "REAL" in cfg_mode else "AUTO_TRADER_PAPER"
                                    break
            except Exception as e:
                print(f"[HedgeFund] auto holding lookup note: {e}")

        return run_trading_agents_council(
            target=target,
            capital_krw=capital_krw,
            force_refresh=force_refresh,
            fast_gate=False,
            source="MANUAL",
            user_avg_price=user_avg_price,
            user_quantity=user_quantity,
            position_source=position_source,
        )

    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(_HF_EXECUTOR, _run)


@app.post("/api/system/admin/auto-trader/hedge-fund/watchlist-pnl")
async def api_admin_hedge_fund_watchlist_pnl(
    payload: dict = Body(default={}),
    x_admin_key: Optional[str] = Header(None),
    authorization: Optional[str] = Header(None),
    x_ceo_email: Optional[str] = Header(None),
):
    """[0원 초고속 · 전용 비동기 고속도로] 대표님 내 관심종목 전체의 실시간 현재가 · 오늘 하루 손익 · 총 평가손익 병렬 계산"""
    ceo_ok = str(x_ceo_email or "").strip().lower() in ("rnfjr@gmail.com", "rnfjrlakdmf@gmail.com")
    if not ceo_ok and not _verify_admin_key(x_admin_key, authorization):
        raise HTTPException(status_code=403, detail="Admin access only")
    from trading_agents_service import compute_watchlist_live_pnl
    items = payload.get("items") or []
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(_HF_EXECUTOR, compute_watchlist_live_pnl, items)


@app.post("/api/system/admin/auto-trader/hedge-fund/health-check")
async def api_admin_hedge_fund_health_check(
    payload: dict = Body(default={}),
    x_admin_key: Optional[str] = Header(None),
    authorization: Optional[str] = Header(None),
    x_ceo_email: Optional[str] = Header(None),
):
    """[🩺 1클릭 보유·관심종목 전체 신호등 건강검진] 손익·50일선·골든/데드크로스·RSI·손절 여유·DART 공시 일괄 진단"""
    ceo_ok = str(x_ceo_email or "").strip().lower() in ("rnfjr@gmail.com", "rnfjrlakdmf@gmail.com")
    if not ceo_ok and not _verify_admin_key(x_admin_key, authorization):
        raise HTTPException(status_code=403, detail="Admin access only")
    from trading_agents_service import scan_watchlist_health_check
    items = payload.get("items") or []
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(_HF_EXECUTOR, scan_watchlist_health_check, items)


@app.get("/api/system/admin/auto-trader/hedge-fund/scorecard")
async def api_admin_hedge_fund_scorecard(
    limit: int = 20,
    x_admin_key: Optional[str] = Header(None),
    authorization: Optional[str] = Header(None),
    x_ceo_email: Optional[str] = Header(None),
):
    """[🎯 13인 AI 과거 심사 적중률 성적표 자동 채점] 심사 당시 가격 vs 현재가 수익률·목표/손절 도달·애널리스트별 승률"""
    ceo_ok = str(x_ceo_email or "").strip().lower() in ("rnfjr@gmail.com", "rnfjrlakdmf@gmail.com")
    if not ceo_ok and not _verify_admin_key(x_admin_key, authorization):
        raise HTTPException(status_code=403, detail="Admin access only")
    from trading_agents_service import evaluate_hedge_fund_scorecard
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(_HF_EXECUTOR, evaluate_hedge_fund_scorecard, max(5, min(limit, 30)))


@app.get("/api/system/admin/auto-trader/hedge-fund/history")
async def api_admin_hedge_fund_history(
    x_admin_key: Optional[str] = Header(None),
    authorization: Optional[str] = Header(None),
    x_ceo_email: Optional[str] = Header(None),
):
    ceo_ok = str(x_ceo_email or "").strip().lower() in ("rnfjr@gmail.com", "rnfjrlakdmf@gmail.com")
    if not ceo_ok and not _verify_admin_key(x_admin_key, authorization):
        raise HTTPException(status_code=403, detail="Admin access only")

    def _run():
        from trading_agents_service import get_hedge_fund_history
        from auto_trader_service import load_state
        st = load_state()
        cfg = st.get("config") or {}
        return {
            "status": "success",
            "gate_enabled": bool(cfg.get("hedge_fund_gate_enabled", False)),
            "gate_min_confidence": int(cfg.get("hedge_fund_gate_min_confidence", 60)),
            "gate_logs": st.get("hedge_fund_gate_logs", [])[:25],
            "history": get_hedge_fund_history(limit=15),
        }

    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(_HF_EXECUTOR, _run)


@app.post("/api/system/admin/auto-trader/hedge-fund/gate-toggle")
def api_admin_hedge_fund_gate_toggle(
    payload: dict = Body(default={}),
    x_admin_key: Optional[str] = Header(None),
    authorization: Optional[str] = Header(None),
    x_ceo_email: Optional[str] = Header(None),
):
    ceo_ok = str(x_ceo_email or "").strip().lower() in ("rnfjr@gmail.com", "rnfjrlakdmf@gmail.com")
    if not ceo_ok and not _verify_admin_key(x_admin_key, authorization):
        raise HTTPException(status_code=403, detail="Admin access only")
    from auto_trader_service import update_hedge_fund_gate_config
    enabled = payload.get("enabled") if "enabled" in payload else None
    min_conf = payload.get("min_confidence") if "min_confidence" in payload else None
    data = update_hedge_fund_gate_config(enabled=enabled, min_confidence=min_conf)
    return {"status": "success", "data": data}


@app.post("/api/system/admin/auto-trader/hedge-fund/deploy")
def api_admin_hedge_fund_deploy(
    payload: dict = Body(...),
    x_admin_key: Optional[str] = Header(None),
    authorization: Optional[str] = Header(None),
    x_ceo_email: Optional[str] = Header(None),
):
    ceo_ok = str(x_ceo_email or "").strip().lower() in ("rnfjr@gmail.com", "rnfjrlakdmf@gmail.com")
    if not ceo_ok and not _verify_admin_key(x_admin_key, authorization):
        raise HTTPException(status_code=403, detail="Admin access only")
    from auto_trader_service import deploy_hedge_fund_to_bot
    return deploy_hedge_fund_to_bot(payload)


@app.post("/api/system/admin/auto-trader/hedge-fund/live-tick")
async def api_admin_hedge_fund_live_tick(
    payload: dict = Body(default={}),
    x_admin_key: Optional[str] = Header(None),
    authorization: Optional[str] = Header(None),
    x_ceo_email: Optional[str] = Header(None),
):
    ceo_ok = str(x_ceo_email or "").strip().lower() in ("rnfjr@gmail.com", "rnfjrlakdmf@gmail.com")
    if not ceo_ok and not _verify_admin_key(x_admin_key, authorization):
        raise HTTPException(status_code=403, detail="Admin access only")

    def _run():
        from trading_agents_service import fetch_live_tick_and_trigger_check
        return fetch_live_tick_and_trigger_check(
            symbol=str(payload.get("symbol") or "").strip(),
            name=str(payload.get("name") or "").strip(),
            is_us=bool(payload.get("is_us", False)),
            last_price=float(payload.get("last_price") or 0.0),
            known_titles=payload.get("known_titles") or [],
            check_news=bool(payload.get("check_news", False)),
            entry_price=float(payload.get("entry_price") or 0.0),
            target_1_price=float(payload.get("target_1_price") or 0.0),
            target_price=float(payload.get("target_price") or 0.0),
            stop_loss_price=float(payload.get("stop_loss_price") or 0.0),
            move_threshold_pct=float(payload.get("move_threshold_pct") or 0.8),
        )

    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(_HF_EXECUTOR, _run)


@app.get("/api/system/admin/auto-trader/hedge-fund/top3")
async def api_admin_hedge_fund_top3_cached(
    x_admin_key: Optional[str] = Header(None),
    authorization: Optional[str] = Header(None),
    x_ceo_email: Optional[str] = Header(None),
):
    ceo_ok = str(x_ceo_email or "").strip().lower() in ("rnfjr@gmail.com", "rnfjrlakdmf@gmail.com")
    if not ceo_ok and not _verify_admin_key(x_admin_key, authorization):
        raise HTTPException(status_code=403, detail="Admin access only")
    from trading_agents_service import get_cached_top3_recommendations
    return get_cached_top3_recommendations()


@app.post("/api/system/admin/auto-trader/hedge-fund/top3/scan")
async def api_admin_hedge_fund_top3_scan(
    payload: dict = Body(default={}),
    x_admin_key: Optional[str] = Header(None),
    authorization: Optional[str] = Header(None),
    x_ceo_email: Optional[str] = Header(None),
):
    ceo_ok = str(x_ceo_email or "").strip().lower() in ("rnfjr@gmail.com", "rnfjrlakdmf@gmail.com")
    if not ceo_ok and not _verify_admin_key(x_admin_key, authorization):
        raise HTTPException(status_code=403, detail="Admin access only")

    def _run():
        from trading_agents_service import scan_hedge_fund_top3_recommendations
        return scan_hedge_fund_top3_recommendations(
            capital_krw=int(payload.get("capital_krw") or 100000),
            watchlist_symbols=payload.get("watchlist_symbols") or [],
            force_refresh=bool(payload.get("force_refresh", True)),
        )

    loop = asyncio.get_running_loop()
    try:
        return await asyncio.wait_for(loop.run_in_executor(_HF_EXECUTOR, _run), timeout=40.0)
    except asyncio.TimeoutError:
        from trading_agents_service import get_cached_top3_recommendations
        cached = get_cached_top3_recommendations()
        if cached.get("items"):
            cached["from_cache"] = True
            return cached
        return {"status": "error", "items": [], "message": "실시간 스캔이 일시 지연되어 잠시 후 다시 시도해 주세요."}


@app.get("/api/system/admin/sidecar-guard")
def api_admin_get_sidecar_guard(
    x_admin_key: Optional[str] = Header(None),
    authorization: Optional[str] = Header(None),
    x_ceo_email: Optional[str] = Header(None),
):
    ceo_ok = str(x_ceo_email or "").strip().lower() in ("rnfjr@gmail.com", "rnfjrlakdmf@gmail.com")
    if not ceo_ok and not _verify_admin_key(x_admin_key, authorization):
        raise HTTPException(status_code=403, detail="Admin access only")
    from auto_trader_service import get_sidecar_guard_status
    return {"status": "success", "data": get_sidecar_guard_status()}


@app.post("/api/system/admin/sidecar-guard")
def api_admin_update_sidecar_guard(
    payload: dict = Body(...),
    x_admin_key: Optional[str] = Header(None),
    authorization: Optional[str] = Header(None),
    x_ceo_email: Optional[str] = Header(None),
):
    ceo_ok = str(x_ceo_email or "").strip().lower() in ("rnfjr@gmail.com", "rnfjrlakdmf@gmail.com")
    if not ceo_ok and not _verify_admin_key(x_admin_key, authorization):
        raise HTTPException(status_code=403, detail="Admin access only")
    from auto_trader_service import update_sidecar_guard_config
    return {"status": "success", "data": update_sidecar_guard_config(payload)}


@app.post("/api/system/admin/log-client-error")
async def api_admin_log_client_error(req: Request):
    try:
        body = await req.json()
        logger.error(f"[CLIENT_UI_ERROR] {json.dumps(body, ensure_ascii=False)}")
        with open("client_errors.log", "a", encoding="utf-8") as f:
            f.write(f"{datetime.now().isoformat()} | {json.dumps(body, ensure_ascii=False)}\n")
        return {"status": "success"}
    except Exception as e:
        return {"status": "error", "message": str(e)}


@app.get("/api/disclosures/realtime")
def api_get_realtime_dart_disclosures(days_ago: int = 3):
    """알림센터 [⚡ DART 공시 속보] 탭용 실시간 금융감독원 DART 상장사 공시 피드"""
    try:
        import urllib.parse
        import re
        from datetime import datetime
        from dart_api_client import dart_api_client
        from market_tag_helper import get_stock_market_tag
        from scheduler import generate_smart_disclosure_alert, format_super_ant_alert, format_insider_alert

        raw_items = dart_api_client.get_realtime_disclosures(days_ago=days_ago) or []
        formatted = []
        for idx, item in enumerate(raw_items):
            raw_code = str(item.get("stock_code") or "").strip()
            if not raw_code:
                continue
            doc_id = str(item.get("rcept_no") or "")
            corp = str(item.get("corp_name") or "상장법인").strip()
            report_title = re.sub(r"\s{2,}", " ", str(item.get("report_nm") or "공시")).strip()
            dart_link = str(item.get("link") or f"https://dart.fss.or.kr/dsaf001/main.do?rcpNo={doc_id}")
            rcept_dt = str(item.get("rcept_dt") or "")
            flr_nm = str(item.get("flr_nm") or "").strip()
            corp_code = item.get("corp_code")

            market_tag = get_stock_market_tag(raw_code)
            clean_t = report_title.replace(" ", "")

            # [대표님 요청 반영] 단순 정기 서류(분기/반기/사업/감사/검토보고서),
            # 사후 단순 행정 보고서(합병등종료보고서, 종료보고서, 결과보고서),
            # 의례적 안내 공고(주주총회, 주주명부폐쇄, 명의개서정지, 기준일설정, 투자설명서 등)는
            # 투자 실시간 매매에 불필요한 잡음이므로 화면 피드에서 100% 완전 제외!
            if any(skip_kw in clean_t for skip_kw in [
                "분기보고서", "반기보고서", "사업보고서", "감사보고서", "검토보고서",
                "주주총회", "주총", "주주명부폐쇄", "명의개서정지", "기준일설정",
                "증권발행실적보고서", "일괄신고", "투자설명서",
                "종료보고서", "결과보고서", "기업설명회", "코퍼릿데이"
            ]):
                continue

            if "대량보유" in clean_t:
                title, body = format_super_ant_alert(market_tag, corp, raw_code, doc_id, flr_nm, rcept_dt, corp_code=corp_code)
            elif "임원" in clean_t or "주요주주" in clean_t:
                title, body = format_insider_alert(market_tag, corp, raw_code, doc_id, flr_nm, rcept_dt, corp_code=corp_code)
            else:
                title, body = generate_smart_disclosure_alert(market_tag, corp, report_title, rcept_dt)

            # rcept_no 앞 8자리(YYYYMMDD) + 순번으로 타임스탬프 추정
            ts_sec = int(datetime.now().timestamp()) - (idx * 45)
            if len(rcept_dt) == 8 and rcept_dt.isdigit():
                try:
                    dt_obj = datetime.strptime(rcept_dt, "%Y%m%d")
                    today_str = datetime.now().strftime("%Y%m%d")
                    if rcept_dt != today_str:
                        ts_sec = int(dt_obj.replace(hour=16, minute=0).timestamp()) - (idx * 30)
                except Exception:
                    pass

            formatted.append({
                "id": f"dart-live-{doc_id}",
                "rcept_no": doc_id,
                "title": title,
                "body": body,
                "type": "disclosure_alert",
                "symbol": raw_code,
                "corp": corp,
                "url": f"/discovery?q={raw_code}",
                "dart_url": f"https://stock-trend-program.co.kr/disclosure/redirect?url={urllib.parse.quote(dart_link)}",
                "is_global": True,
                "timestamp": {"seconds": ts_sec}
            })
        return {"status": "success", "count": len(formatted), "data": formatted}
    except Exception as e:
        return {"status": "error", "message": str(e), "data": []}




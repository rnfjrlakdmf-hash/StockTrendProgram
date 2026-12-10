# -*- coding: utf-8 -*-
"""
장마감 수급 퀀트 스캐너 실시간 시세 알림 모니터
- 5% 변동 도달 및 1차 기술적 벤치마크선(+10%) 도달 시 실시간 알림 발송
- 자본시장법 준수: 일체의 매수/매도/익절/손절 권유 없이 객관적 시세 수치와 통계 팩트만 전달
"""

import os
import sys
import json
import asyncio
import logging
import urllib.request
from datetime import datetime
import pytz

try:
    if sys.stdout.encoding != 'utf-8':
        sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    if sys.stderr.encoding != 'utf-8':
        sys.stderr.reconfigure(encoding='utf-8', errors='replace')
except Exception:
    pass

from holiday_checker import is_holiday, is_market_open_hours

logger = logging.getLogger(__name__)

HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Referer': 'https://m.stock.naver.com/'
}

DATA_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data")
os.makedirs(DATA_DIR, exist_ok=True)
CACHE_FILE = os.path.join(DATA_DIR, "quant_scanner_alerts_sent.json")


class QuantScannerAlertMonitor:
    def __init__(self):
        self.running = False
        self.check_interval = 60  # 정규장 중 60초 간격 점검
        self.notified_events = self._load_notified_events()

    def _get_today_str(self):
        kst = pytz.timezone('Asia/Seoul')
        return datetime.now(kst).strftime("%Y-%m-%d")

    def _load_notified_events(self) -> dict:
        """재기동 시 당일 중복 발송 방지를 위해 캐시 로드"""
        try:
            if os.path.exists(CACHE_FILE):
                with open(CACHE_FILE, 'r', encoding='utf-8') as f:
                    data = json.load(f)
                    today_str = self._get_today_str()
                    # 당일 기록만 유지
                    return {k: v for k, v in data.items() if k.startswith(today_str)}
        except Exception as e:
            logger.warning(f"[QuantAlert] Failed to load cache: {e}")
        return {}

    def _save_notified_events(self):
        """발송 기록 저장"""
        try:
            with open(CACHE_FILE, 'w', encoding='utf-8') as f:
                json.dump(self.notified_events, f, ensure_ascii=False, indent=2)
        except Exception as e:
            logger.warning(f"[QuantAlert] Failed to save cache: {e}")

    async def start(self):
        """실시간 모니터링 데몬 시작"""
        print("[QuantAlert] 🚀 Quant Scanner Alert Monitor daemon started.")
        self.running = True

        # 서버 기동 직후 15초 대기 후 시작
        await asyncio.sleep(15)

        while self.running:
            try:
                # 1. 한국 증시 휴장일 및 정규장(09:00 ~ 15:30) 운영 여부 검사
                if not is_holiday("kor") and is_market_open_hours("kor"):
                    await self.check_quant_targets()
                else:
                    # 장마감 또는 휴장 시간일 때는 5분 대기
                    await asyncio.sleep(300)
                    continue
            except Exception as e:
                print(f"[QuantAlert] Error in monitoring cycle: {e}")

            await asyncio.sleep(self.check_interval)

    def stop(self):
        self.running = False
        print("[QuantAlert] Monitor daemon stopped.")

    def _fetch_realtime_price(self, code: str):
        """네이버 모바일 일별 시세 API에서 당일 체결가 및 고가 조회"""
        try:
            url = f"https://m.stock.naver.com/api/stock/{code}/price?pageSize=2"
            req = urllib.request.Request(url, headers=HEADERS)
            res = urllib.request.urlopen(req, timeout=3)
            data = json.loads(res.read().decode('utf-8'))
            if data and len(data) > 0:
                item = data[0]
                close_price = int(str(item.get('closePrice', '0')).replace(',', ''))
                high_price = int(str(item.get('highPrice', '0')).replace(',', ''))
                fluc_str = str(item.get('fluctuationsRatio', '0')).replace(',', '')
                try:
                    fluctuations_ratio = float(fluc_str)
                except ValueError:
                    fluctuations_ratio = 0.0
                return close_price, high_price, fluctuations_ratio
        except Exception as e:
            logger.debug(f"[QuantAlert] Failed to fetch price for {code}: {e}")
        return None, None, None

    async def check_quant_targets(self):
        """스캐너 최근 포착 종목들의 시세를 검사하고 도달 알림 발송"""
        today_str = self._get_today_str()

        # 스캐너 데이터 생성기 호출 (스레드에서 안전하게 실행)
        try:
            from routes.closing_scanner import generate_closing_scanner_data
            scanner_data = await asyncio.to_thread(generate_closing_scanner_data)
        except Exception as e:
            print(f"[QuantAlert] Failed to load scanner data: {e}")
            return

        # 모니터링 대상 종목 수집: 직전 1~3거래일전 포착 종목들 (0일전 당일 장중 종목은 포착가=현재가 모순 방지를 위해 제외)
        candidate_items = {}
        for d_idx in [1, 2, 3]:
            day_group = scanner_data.get(d_idx, {})
            display_date = day_group.get("displayDate", "")
            items = day_group.get("items", [])
            for item in items:
                code = item.get("code")
                # 가장 최근 포착 기준(낮은 d_idx)을 우선 반영
                if code and code not in candidate_items:
                    enriched = dict(item)
                    enriched["_captureDate"] = display_date
                    candidate_items[code] = enriched

        if not candidate_items:
            return

        for code, item in candidate_items.items():
            entry_price = item.get("entryPrice", 0)
            resistance_price = item.get("resistancePrice", 0)
            name = item.get("name", code)
            market = item.get("market", "")
            capture_date = item.get("_captureDate", "")

            if entry_price <= 0:
                continue

            # 실시간 시세 조회
            current_price, high_price, day_fluc = await asyncio.to_thread(self._fetch_realtime_price, code)
            if not current_price or current_price <= 0:
                continue

            effective_high = max(current_price, high_price or current_price)

            # 포착가 대비 변동률 및 고점 대비 되돌림 폭 계산
            current_return = round(((current_price - entry_price) / entry_price) * 100, 1)
            high_return = round(((effective_high - entry_price) / entry_price) * 100, 1)
            pullback_from_high = round(((current_price - effective_high) / effective_high) * 100, 1) if effective_high > 0 else 0.0
            capture_tag = f"{capture_date} 포착" if capture_date else "포착가"
            res_text = f" · 1차 기준선 {resistance_price:,}원" if resistance_price > 0 else ""

            def _build_easy_summary(is_10pct: bool) -> str:
                if is_10pct:
                    if pullback_from_high > -2.5 and current_return >= 7.0:
                        return f"1차 기술적 기준선(+10%)에 도달했으며, 고점 부근에서 강한 상승 흐름을 유지하고 있습니다."
                    return f"장중 1차 기준선(+10%)을 터치한 뒤 고점 대비 {abs(pullback_from_high):.1f}% 되돌리며 숨 고르기(윗꼬리) 구간에 진입했습니다."
                if current_return >= 4.0 and pullback_from_high > -2.5:
                    return f"포착가 대비 {current_return:+.1f}% 강세 흐름을 유지하며 단기 상승 탄력이 이어지는 구간입니다."
                return f"장중 최고 {high_return:+.1f}%까지 상승한 뒤 현재는 고점 대비 {abs(pullback_from_high):.1f}% 되돌린 숨 고르기 구간입니다."

            extra_meta = {
                "market": market,
                "capture_date": capture_date,
                "entry_price": str(entry_price),
                "current_price": str(current_price),
                "high_price": str(effective_high),
                "current_return": f"{current_return:+.1f}",
                "high_return": f"{high_return:+.1f}",
                "resistance_price": str(resistance_price),
            }

            # 1. 5% 도달 검사 (+5.0% 이상 변동 도달)
            key_5pct = f"{today_str}_{code}_5pct"
            if high_return >= 5.0 and not self.notified_events.get(key_5pct):
                self.notified_events[key_5pct] = True
                self._save_notified_events()

                summary_line = _build_easy_summary(is_10pct=False)
                title = f"📈 [퀀트 시세] {name} 장중 {high_return:+.1f}% 돌파 (+5% 구간)"
                body = (
                    f"📊 {capture_tag}: {entry_price:,}원 ➔ 현재 {current_price:,}원 ({current_return:+.1f}%)\n"
                    f"🏔️ 장중 최고: {effective_high:,}원 ({high_return:+.1f}%){res_text}\n"
                    f"💡 요약: {summary_line}"
                )
                await self._broadcast_alert(
                    code=code, name=name, title=title, body=body, alert_sub_type="quant_5pct", extra_meta=extra_meta
                )

            # 2. 1차 저항선 도달 검사 (+10% 벤치마크선 도달)
            key_10pct = f"{today_str}_{code}_10pct"
            if resistance_price > 0 and effective_high >= resistance_price and not self.notified_events.get(key_10pct):
                self.notified_events[key_10pct] = True
                self._save_notified_events()

                summary_line = _build_easy_summary(is_10pct=True)
                title = f"🎯 [퀀트 통계] {name} 1차 기준선({resistance_price:,}원) 도달"
                body = (
                    f"📊 {capture_tag}: {entry_price:,}원 ➔ 현재 {current_price:,}원 ({current_return:+.1f}%)\n"
                    f"🏔️ 장중 최고: {effective_high:,}원 ({high_return:+.1f}%) · 1차 기준선(+10%) 도달 확인\n"
                    f"💡 요약: {summary_line}"
                )
                await self._broadcast_alert(
                    code=code, name=name, title=title, body=body, alert_sub_type="quant_10pct", extra_meta=extra_meta
                )

    async def _broadcast_alert(self, code: str, name: str, title: str, body: str, alert_sub_type: str, extra_meta: dict = None):
        """푸시 알림, Firestore 알림 센터, 텔레그램으로 안전 발송"""
        print(f"[QuantAlert] 🔔 Triggered: {title}")

        # 1. FCM 푸시 알림 발송
        try:
            from firebase_config import send_multicast_notification
            from db_manager import get_all_fcm_tokens

            tokens = await asyncio.to_thread(get_all_fcm_tokens)
            if tokens:
                clean_code = code.split('.')[0] if '.' in code else code
                push_data = {
                    "type": "quant_scanner",
                    "sub_type": alert_sub_type,
                    "symbol": code,
                    "name": name,
                    "url": "/signals?tab=scanner",
                    "scanner_url": "/signals?tab=scanner",
                    "stock_url": f"/discovery?q={clean_code}",
                    "is_global": "true"
                }
                if extra_meta:
                    for mk, mv in extra_meta.items():
                        if mv is not None and str(mv) != "":
                            push_data[mk] = str(mv)
                res = await asyncio.to_thread(
                    send_multicast_notification,
                    tokens=tokens,
                    title=title,
                    body=body,
                    data=push_data
                )
                print(f"[QuantAlert] FCM broadcast result: {res.get('success', False)}")
        except Exception as e:
            print(f"[QuantAlert] FCM broadcast error: {e}")

        # 2. 텔레그램 알림 발송 (HTML 포맷)
        try:
            from telegram_service import send_telegram_teaser
            clean_code = code.split('.')[0] if '.' in code else code
            tg_text = (
                f"<b>{title}</b>\n\n"
                f"{body}\n\n"
                f"📊 <a href='https://stock-trend-program.co.kr/signals?tab=scanner'>장마감 수급 퀀트 스캐너 전체보기 바로가기</a>\n"
                f"🔍 <a href='https://stock-trend-program.co.kr/discovery?q={clean_code}'>{name} 실시간 차트 & AI 진단</a>"
            )
            await asyncio.to_thread(send_telegram_teaser, tg_text, alert_type="quant_scanner", skip_db_save=True)
        except Exception as e:
            logger.debug(f"[QuantAlert] Telegram teaser error: {e}")


# 싱글톤 인스턴스
quant_scanner_alert_monitor = QuantScannerAlertMonitor()

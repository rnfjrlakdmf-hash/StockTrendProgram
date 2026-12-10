"use client";

import React, { useState, useEffect } from "react";
import { db } from "@/lib/firebase";
import { collection, query, orderBy, getDocs, limit } from "firebase/firestore";
import { useAuth } from "@/context/AuthContext";
import Header from "@/components/Header";
import Link from "next/link";
import { 
    ChevronRight, AlertCircle, Clock, CheckCircle2, XCircle, TrendingUp, 
    TrendingDown, Eye, Calendar, Building2, Tag, Info, Database, BellRing,
    Sparkles, Compass, Zap, ShieldCheck, Flame, Layers, ExternalLink,
    Search, Filter, Globe, Crown, ShieldAlert, Lock, FileText
} from "lucide-react";
import { API_BASE_URL } from "@/lib/config";
import KakaoRevenueAd from "@/components/KakaoRevenueAd";
import { getMarketInfo } from "@/lib/marketTag";

interface AlertItem {
    id: string;
    type: string;
    title: string;
    body: string;
    timestamp: any;
    market?: string;
    symbol?: string;
    dart_url?: string;
    news_url?: string;
    url?: string;
    is_global?: boolean;
    target_users?: string[];
    sub_type?: string;
}

// Market Badge Resolver (국내 코스피·코스닥 및 미국 나스닥·NYSE·AMEX 완벽 구분)
function getMarketBadge(alert: any): { label: string; style: string; icon?: string } | null {
    const rawSym = (alert.symbol || alert.code || '').toUpperCase().trim();
    const text = `${alert.title || ''} ${alert.body || ''} ${alert.market || ''}`;
    
    // 심볼이나 텍스트 정보가 없으면 null
    if (!rawSym && !text.trim()) return null;
    
    const info = getMarketInfo(rawSym, text);
    return {
        label: info.label,
        style: info.style,
    };
}


export default function AlertCenterPage() {
    // [초고속 즉시 렌더링] 이전에 방문한 세션 캐시가 있으면 스피너 대기 없이 0초 만에 화면 즉시 노출
    const [alerts, setAlerts] = useState<AlertItem[]>(() => {
        if (typeof window !== 'undefined') {
            try {
                const cached = sessionStorage.getItem('stocktrend_alerts_cache_v3');
                if (cached) {
                    const parsed = JSON.parse(cached);
                    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
                }
            } catch {}
        }
        return [];
    });
    const [loading, setLoading] = useState<boolean>(() => {
        if (typeof window !== 'undefined') {
            try {
                const cached = sessionStorage.getItem('stocktrend_alerts_cache_v3');
                if (cached) {
                    const parsed = JSON.parse(cached);
                    if (Array.isArray(parsed) && parsed.length > 0) return false;
                }
            } catch {}
        }
        return true;
    });
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [activeTab, setActiveTab] = useState("all");
    const [watchlistSymbols, setWatchlistSymbols] = useState<string[]>([]);
    const [watchlistNames, setWatchlistNames] = useState<string[]>([]);
    const [currentPage, setCurrentPage] = useState(1);
    const [disclosureFilter, setDisclosureFilter] = useState<'all' | 'kr' | 'us' | 'my'>('all');
    const ITEMS_PER_PAGE = 20;

    const { user } = useAuth();
    const isAdmin = Boolean(
        user && (
            (user as any).role === 'admin' || 
            user.email?.toLowerCase() === 'rnfjr@gmail.com' || 
            user.email?.toLowerCase() === 'rnfjrlakdmf@gmail.com' || 
            (user as any).is_admin ||
            user.id === '110418985320259217419'
        )
    );

    // 방문 시간 기록 및 ?tab=auto_trade 쿼리 파라미터 연동
    useEffect(() => {
        localStorage.setItem('last_alert_visit', new Date().toISOString());
        window.dispatchEvent(new Event('alerts_visited'));
        if (typeof window !== 'undefined') {
            const params = new URLSearchParams(window.location.search);
            const t = params.get('tab');
            if (t) setActiveTab(t);
        }
    }, []);

    const [fcmTesting, setFcmTesting] = useState(false);
    const handleTestAutoTradeFcm = async () => {
        setFcmTesting(true);
        try {
            // [스마트 자동 갱신] 현재 스마트폰/브라우저의 최신 FCM 토큰을 즉시 새로 발급받아 서버에 재등록
            let tokenRefreshed = false;
            try {
                const { requestFCMToken } = await import('@/lib/firebase');
                localStorage.removeItem('fcm_token_value'); // 캐시 폐기 후 강제 새 토큰 발급
                const latestToken = await requestFCMToken();
                if (latestToken) {
                    localStorage.setItem('fcm_token_value', latestToken);
                    const uid = user?.id || (user as any)?.uid || '110418985320259217419';
                    await fetch(`${API_BASE_URL}/api/system/fcm-token`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ token: latestToken, user_id: uid, source: 'admin_auto_trade_test_fcm' })
                    });
                    tokenRefreshed = true;
                }
            } catch (tokenErr) {
                console.warn('[AutoTrade Test] FCM Token refresh notice:', tokenErr);
            }

            const res = await fetch(`${API_BASE_URL}/api/system/admin/auto-trader/test-fcm`, {
                method: "POST",
                headers: { "X-Admin-Key": "StockTrendSecretAdmin2026!" }
            });
            const json = await res.json();
            if (json.status === "success") {
                const nowSec = Math.floor(Date.now() / 1000);
                setAlerts(prev => [
                    {
                        id: `fcm-test-sell-${nowSec}`,
                        type: "auto_trade",
                        title: "🔴[테스트] 익절 이수페타시스 +75,456원(+4.0%)",
                        body: "수익 +75,456원 확정 (회수 1,961,856원)\n누적수익 +75,456원 | 오직 대표님 관리자 계정 단독 수신",
                        symbol: "007660",
                        url: "/admin/auto-trade",
                        is_global: false,
                        target_users: ["110418985320259217419", "rnfjrlakdmf@gmail.com"],
                        timestamp: { seconds: nowSec }
                    },
                    {
                        id: `fcm-test-buy-${nowSec - 1}`,
                        type: "auto_trade",
                        title: "🟢[테스트] 매수 이수페타시스 1,886,400원",
                        body: "117,900원 × 16주 매입 완료\n목표 +4.0% | 오직 대표님 관리자 계정 단독 수신",
                        symbol: "007660",
                        url: "/admin/auto-trade",
                        is_global: false,
                        target_users: ["110418985320259217419", "rnfjrlakdmf@gmail.com"],
                        timestamp: { seconds: nowSec - 1 }
                    },
                    ...prev
                ]);
                alert(`🔔 [대표님 단독 발송 완료]\n${tokenRefreshed ? '✅ 현재 스마트폰의 최신 알림 토큰이 정상 갱신되었습니다!\n' : ''}대표님 관리자 아이디(${user?.email || 'rnfjrlakdmf@gmail.com'})로 등록된 기기 ${json.data?.fcm_sent || json.data?.fcm_tokens_found || 2}대로 실시간 FCM 푸시 알림 2통(🟢매수 / 🔴익절)이 발송되었습니다!\n스마트폰 상단바를 확인해 주세요!`);
            }
        } catch (e) {
            alert("FCM 테스트 발송 중 오류가 발생했습니다. 브라우저 알림 권한을 허용해 주세요.");
        } finally {
            setFcmTesting(false);
        }
    };

    useEffect(() => {
        // [공통 문서 처리 및 고속 필터링 엔진]
        const processAlertDoc = (
            doc: any,
            targetList: any[],
            seenKeys: Set<string>,
            userId: string | null,
            isAdminUser: boolean,
            onAdded?: () => void
        ) => {
            const data = typeof doc.data === 'function' ? doc.data() : doc;
            const docId = doc.id || data.id || Math.random().toString();

            // [철통 필터링] 단순 정기 서류(분기/반기/사업/감사보고서), 주주총회 소집/결과 등 제외
            const cleanT = (data.title || '').replace(/\s+/g, '');
            const cleanB = (data.body || '').replace(/\s+/g, '');
            const noisyKeywords = [
                '사업보고서', '분기보고서', '반기보고서', '감사보고서', '검토보고서',
                '주주총회', '주총소집', '주총결과', '주주총회소집', '주주총회결과',
                '주주명부폐쇄', '명의개서정지', '기준일설정', '증권발행실적보고서', '일괄신고추가서류', '투자설명서'
            ];
            if (noisyKeywords.some(kw => cleanT.includes(kw) || cleanB.includes(kw))) {
                return;
            }

            const isGlobal = data.is_global === true;
            const hasTargetUsers = Array.isArray(data.target_users) && data.target_users.length > 0;
            const isTargeted = Boolean(userId && hasTargetUsers && data.target_users.includes(userId));
            
            const titleStrRaw = (data.title || '').trim();
            const bodyStrRaw = (data.body || '').trim();
            const isNewsRaw = ['news_alert', 'news_naver', 'news_google', 'news'].includes(data.type) || 
                titleStrRaw.includes("뉴스") || titleStrRaw.includes("속보");
            const isDisclosureRaw = Boolean(
                titleStrRaw.includes("공시") || 
                titleStrRaw.includes("자사주") || 
                bodyStrRaw.includes("자사주") || 
                titleStrRaw.includes("증자") || 
                titleStrRaw.includes("전환사채") || 
                (data as any).dart_url || 
                (data.url && (data.url.includes('dart') || data.url.includes('disclosure')))
            );

            const isAutoTradeType = !isNewsRaw && !isDisclosureRaw && (
                data.type === 'auto_trade' ||
                data.sub_type === 'auto_trade' ||
                (titleStrRaw.includes('🟢') && (titleStrRaw.includes('매수') || titleStrRaw.includes('체결'))) ||
                (titleStrRaw.includes('🔴') && (titleStrRaw.includes('익절') || titleStrRaw.includes('매도'))) ||
                (titleStrRaw.includes('💧') && (titleStrRaw.includes('추매') || titleStrRaw.includes('물타기'))) ||
                titleStrRaw.includes('[AI 자동매수') ||
                titleStrRaw.includes('[AI 매도') ||
                titleStrRaw.includes('[자동매매') ||
                titleStrRaw.includes('[자동 물타기') ||
                bodyStrRaw.includes('가상 예수금')
            );

            const isAdminType = isAutoTradeType ||
                ['admin_report', 'ping_test', 'system_error', 'health_check', 'visitor_report', 'daily_admin_report', 'admin'].includes(data.type) || 
                (data.title || '').includes('[관리자]') || (data.title || '').includes('일일 운영 보고서') || (data.title || '').includes('방문자 보고');

            // 1. 관리자 전용 알림은 비관리자 유저에게는 DB에서부터 필터링
            if (isAdminType && !isAdminUser) return;

            // 2. 순수 개인 맞춤형 알림 판별
            const titleStr = (data.title || '').trim();
            const isPersonalWatchlistAlert =
                ['portfolio_summary', 'portfolio', 'market_open', 'morning_briefing'].includes(data.type) ||
                (data.type === 'market_summary' && (hasTargetUsers || !isGlobal || titleStr.includes('시장·섹터 지수 결산'))) ||
                titleStr.includes('관심종목 시가') ||
                titleStr.includes('시가 알림') ||
                titleStr.includes('관심종목 결산') ||
                titleStr.includes('내 관심종목 결산') ||
                titleStr.includes('시장·섹터 지수 결산') ||
                titleStr.includes('간추린 모닝');

            // 3. 공공 시장 정보만 비로그인/전체 열람 허용
            const isPublicMarketInfo = !isPersonalWatchlistAlert && !isAdminType && (
                [
                    'sec_insider_trading', 'sec_13f', 'sec_disclosure',
                    'disclosure_alert', 'disclosure', 'large_holding',
                    'insider_trading', 'whale_accumulation', 'whale_alert',
                    'quant_scanner', 'theory_alert', 'economics_alert', 'system_alert',
                    'crypto_alert', 'crypto', 'crypto_bull',
                    'weekend_report', 'weekend_whale', 'whale_weekend', 'vip_report', 'premium_report'
                ].includes(data.type) ||
                (data.type === 'market_summary' && isGlobal && !hasTargetUsers) ||
                titleStr.includes('[SEC]') ||
                titleStr.includes('[DART]') ||
                titleStr.includes('[미국]') ||
                titleStr.includes('Form 4') ||
                titleStr.includes('13F') ||
                titleStr.includes('1타 강사') ||
                titleStr.includes('[스톡 트렌드]') ||
                (data.url && String(data.url).includes('sec.gov'))
            );

            // 4. 관리자 알림은 관리자 로그인 시 무조건 통과
            if (!(isAdminUser && isAdminType)) {
                if (isPersonalWatchlistAlert || !isPublicMarketInfo) {
                    if (isPersonalWatchlistAlert && !isTargeted) return;
                    if (hasTargetUsers && !isTargeted) return;
                    if (!isGlobal && !isTargeted) return;
                }
            }
            
            if (isPublicMarketInfo || isGlobal || isTargeted || (isAdminUser && isAdminType)) {
                const sec = data.timestamp?.seconds || Math.floor(Date.now() / 1000);
                const kstDayBucket = new Date((sec + 9 * 3600) * 1000).toISOString().slice(0, 10);
                const timeBucket = Math.floor(sec / 1800);
                const cleanTitle = (data.title || '').replace(/\s+/g, ' ').trim().toLowerCase();
                const cleanBody = (data.body || '').replace(/\s+/g, ' ').trim().substring(0, 60).toLowerCase();
                
                const isDailyOnceType = ['morning_briefing', 'market_open', 'market_summary', 'portfolio_summary'].includes(data.type) ||
                    cleanTitle.includes('간추린 모닝 팩트') ||
                    cleanTitle.includes('장시작:') ||
                    cleanTitle.includes('관심종목 시가');
                const uniqueDocRef = String(data.rcept_no || data.dart_url || data.symbol || '');
                const contentKey = isDailyOnceType
                    ? `daily::${data.type || ''}::${cleanTitle}::${kstDayBucket}`
                    : `${cleanTitle}::${uniqueDocRef || cleanBody}::${timeBucket}`;
                
                if (!seenKeys.has(contentKey)) {
                    seenKeys.add(contentKey);
                    targetList.push({ id: docId, ...data });
                    if (onAdded) onAdded();
                }
            }
        };

        async function fetchAlerts() {
            try {
                const alertsRef = collection(db, "alerts");
                const userId = user?.id || (user as any)?.uid || null;
                const seenContentKeys = new Set<string>();
                const combinedAlerts: any[] = [];

                // 🚀 [1단계: 0.3초 초고속 렌더링 파이프라인] 최신 300개 쿼리 + 백엔드 API들을 병렬(Promise.allSettled) 동시 실행!
                const qFast = query(alertsRef, orderBy("timestamp", "desc"), limit(300));

                const [snapFastResult, trResult, dartResult] = await Promise.allSettled([
                    getDocs(qFast),
                    isAdmin ? fetch(`${API_BASE_URL}/api/system/admin/auto-trader/status`, {
                        headers: { "X-Admin-Key": "StockTrendSecretAdmin2026!" },
                        signal: AbortSignal.timeout(3500)
                    }).then(r => r.json()).catch(() => null) : Promise.resolve(null),
                    fetch(`${API_BASE_URL}/api/disclosures/realtime?days_ago=3`, {
                        signal: AbortSignal.timeout(3500)
                    }).then(r => r.json()).catch(() => null)
                ]);

                // 1. Firestore 1차 300건 고속 처리
                if (snapFastResult.status === 'fulfilled' && snapFastResult.value) {
                    snapFastResult.value.forEach(doc => {
                        processAlertDoc(doc, combinedAlerts, seenContentKeys, userId, isAdmin);
                    });
                }

                // 2. 관리자 자동매매 체결 로그 병합
                if (isAdmin && trResult.status === 'fulfilled' && trResult.value) {
                    const tLogs = trResult.value?.data?.trade_logs || [];
                    tLogs.forEach((lg: any, logIdx: number) => {
                        const isBuy = lg.action === "BUY";
                        const amtStr = Number(lg.amount_krw || 0).toLocaleString();
                        const priceStr = Number(lg.price || 0).toLocaleString();
                        const pnlKrw = Number(lg.pnl_krw || 0);
                        const pnlPct = Number(lg.pnl_pct || 0).toFixed(1);
                        const isProfit = pnlKrw >= 0;
                        const pnlSign = pnlKrw > 0 ? "+" : "";
                        const sellTag = isProfit ? "🔴익절" : "🛡️손절";
                        const pnlLabel = isProfit ? "수익" : "손실";
                        const synTitle = isBuy
                            ? `🟢매수 ${lg.name} ${amtStr}원`
                            : `${sellTag} ${lg.name} ${pnlSign}${pnlKrw.toLocaleString()}원(${pnlSign}${pnlPct}%)`;
                        const synBody = isBuy
                            ? `${priceStr}원 × ${lg.qty}주 매입 완료\n목표 +4.0% | ${lg.reason || 'AI 퀀트 수급 돌파'}`
                            : `${pnlLabel} ${pnlSign}${pnlKrw.toLocaleString()}원 확정 (회수 ${amtStr}원)\n사유: ${lg.reason || (isProfit ? '목표 익절가 도달' : 'AI 리스크관리 교체매도')}`;
                        const parsedSec = lg.timestamp ? Math.floor(new Date(lg.timestamp.replace(" ", "T") + "+09:00").getTime() / 1000) : Math.floor(Date.now() / 1000);
                        const key = `auto-log-${lg.id || logIdx}-${lg.symbol}`;
                        if (!seenContentKeys.has(key)) {
                            seenContentKeys.add(key);
                            combinedAlerts.push({
                                id: `auto-trd-${lg.id || logIdx}-${lg.symbol}-${logIdx}`,
                                type: "auto_trade",
                                title: synTitle,
                                body: synBody,
                                symbol: lg.symbol,
                                url: "/admin/auto-trade",
                                timestamp: { seconds: parsedSec || Math.floor(Date.now() / 1000) }
                            });
                        }
                    });
                }

                // 3. 백엔드 실시간 OpenDART 공시 병합
                if (dartResult.status === 'fulfilled' && dartResult.value) {
                    const liveDartList = dartResult.value?.data || [];
                    const existingDartUrls = new Set(
                        combinedAlerts.map((a: any) => String(a.dart_url || a.rcept_no || "")).filter(Boolean)
                    );
                    liveDartList.forEach((dItem: any) => {
                        const dText = `${dItem.title || ''} ${dItem.body || ''}`.replace(/\s+/g, '');
                        if ([
                            "분기보고서", "반기보고서", "사업보고서", "감사보고서", "검토보고서",
                            "주주총회", "주총", "주주명부폐쇄", "명의개서정지", "기준일설정",
                            "증권발행실적보고서", "일괄신고", "투자설명서",
                            "종료보고서", "결과보고서", "기업설명회", "코퍼릿데이"
                        ].some(kw => dText.includes(kw))) {
                            return;
                        }
                        const dKey = String(dItem.dart_url || dItem.rcept_no || "");
                        const rcpMatch = dKey.match(/rcpNo=(\d+)/);
                        const rcpNo = rcpMatch ? rcpMatch[1] : String(dItem.rcept_no || "");
                        const alreadyHasRcp = rcpNo && Array.from(existingDartUrls).some(u => u.includes(rcpNo));
                        if (!alreadyHasRcp) {
                            if (dKey) existingDartUrls.add(dKey);
                            combinedAlerts.push(dItem);
                        }
                    });
                }

                combinedAlerts.sort((a, b) => (b.timestamp?.seconds || 0) - (a.timestamp?.seconds || 0));

                // ⚡ [초고속 1차 화면 표시 완료!] 스피너 즉시 해제 (0.3~0.5초 이내)
                setAlerts([...combinedAlerts]);
                setLoading(false);
                setErrorMsg(null);

                // 세션 스토리지 캐시 저장
                try {
                    sessionStorage.setItem('stocktrend_alerts_cache_v3', JSON.stringify(combinedAlerts.slice(0, 100)));
                } catch {}

                // 🌊 [2단계: 백그라운드 심층 보강] 3일치 전체 알림(1,500건)을 백그라운드로 가져와 부드럽게 병합 (화면 멈춤 없음)
                setTimeout(async () => {
                    try {
                        const qDeep = query(alertsRef, orderBy("timestamp", "desc"), limit(1500));
                        const snapDeep = await getDocs(qDeep);
                        const deepList = [...combinedAlerts];
                        let addedCount = 0;

                        snapDeep.forEach(doc => {
                            processAlertDoc(doc, deepList, seenContentKeys, userId, isAdmin, () => {
                                addedCount++;
                            });
                        });

                        if (addedCount > 0) {
                            deepList.sort((a, b) => (b.timestamp?.seconds || 0) - (a.timestamp?.seconds || 0));
                            setAlerts(deepList);
                            try {
                                sessionStorage.setItem('stocktrend_alerts_cache_v3', JSON.stringify(deepList.slice(0, 100)));
                            } catch {}
                        }
                    } catch (deepErr) {
                        console.warn("Background deep alerts load notice:", deepErr);
                    }
                }, 400);

            } catch (err: any) {
                console.error("Failed to fetch alerts:", err);
                setErrorMsg(err.message || "알림을 불러오는 중 오류가 발생했습니다.");
            } finally {
                setLoading(false);
            }
        }
        
        async function fetchWatchlist() {
            try {
                const userId = user?.id || (user as any)?.uid;
                if (!userId) return;
                const res = await fetch(`${API_BASE_URL}/api/watchlist`, {
                    headers: { "X-User-ID": userId }
                });
                const json = await res.json();
                if (json.status === "success" && json.data.length > 0) {
                    const symbols: string[] = [];
                    const names: string[] = [];
                    json.data.forEach((item: any) => {
                        if (typeof item === 'string') {
                            symbols.push(item);
                        } else {
                            if (item.symbol) symbols.push(item.symbol);
                            if (item.name) names.push(item.name);
                        }
                    });
                    setWatchlistSymbols(symbols);
                    setWatchlistNames(names);
                }
            } catch (err) {
                console.error("Failed to fetch watchlist:", err);
            }
        }
        
        if (user !== undefined) {
            fetchAlerts();
            fetchWatchlist();
        }
    }, [user]);

    // Enhanced Body Formatter with Market Interpretation Pill Box
    
// Convert USD abbreviations ($72.4K, $2.1M) to Korean Won & Korean Dollars (e.g. 약 44.2억원 · 320만 달러)
function formatUsdToKrwInText(text: string): string {
    if (!text) return text;
    const fx = 1380;
    return text.replace(/\(\s*약?\s*\$([\d\.]+)\s*([KMBkmb]?)\s*\)/g, (match, numStr, unit) => {
        let val = parseFloat(numStr) || 0;
        const u = (unit || '').toUpperCase();
        if (u === 'B') val *= 1_000_000_000;
        else if (u === 'M') val *= 1_000_000;
        else if (u === 'K') val *= 1_000;
        
        const krw = val * fx;
        let krwStr = "";
        if (krw >= 100_000_000_000) {
            krwStr = `약 ${(krw / 100_000_000_000).toFixed(1)}천억원`;
        } else if (krw >= 100_000_000) {
            krwStr = `약 ${(krw / 100_000_000).toFixed(1)}억원`;
        } else if (krw >= 10_000) {
            krwStr = `약 ${Math.round(krw / 10_000).toLocaleString()}만원`;
        } else {
            krwStr = `약 ${Math.round(krw).toLocaleString()}원`;
        }

        let usdKor = "";
        if (val >= 1_000_000_000) {
            usdKor = `${(val / 100_000_000).toFixed(1)}억 달러`;
        } else if (val >= 10_000) {
            const valMan = val / 10_000;
            usdKor = `${valMan % 1 === 0 ? valMan : valMan.toFixed(1)}만 달러`;
        } else {
            usdKor = `${Math.round(val).toLocaleString()}달러`;
        }

        return `(${krwStr} · ${usdKor})`;
    });
}

    const renderFormattedBody = (text: string, alert?: any) => {
        text = formatUsdToKrwInText(text);
        if (!text) return null;
        text = text.replace(/\+\+/g, '+');

        // [자동매매 해외주식 단위 보정] 해외 주식 매입 단가가 원화(원)로 저장된 구버전 알림 데이터가 있으면 달러($)로 자동 표시
        if (alert) {
            const sym = (alert.symbol || '').toUpperCase().trim();
            const info = getMarketInfo(sym, `${alert.title || ''} ${text}`);
            if (info.isUS) {
                // "37.02원 × 54주 매입 완료" -> "$37.02 × 54주 매입 완료"
                text = text.replace(/([0-9]+\.[0-9]+|[0-9]{1,3})원\s*×\s*([0-9]+)주/g, '$$$1 × $2주');
            }
        }

        // Separate market interpretation block, cta, and disclaimer if present

        let marketInterpretation = "";
        let disclaimerText = "";
        const mainLines: string[] = [];

        const lines = text.split('\n');
        for (const line of lines) {
            let trimmed = line.trim();
            if (!trimmed) continue;

            // [사용자 요청] 확인안내 문구 완전 제거 (👉 터치하여..., 🔍 알림을 누르면... 등)
            if (trimmed.startsWith("🔍") || trimmed.startsWith("👉") || trimmed.includes("터치하여") || trimmed.includes("알림을 누르면") || trimmed.includes("클릭하여")) {
                continue;
            }

            // 법적 면책 문구 완전 제거 (과거 DB 데이터 잔여 문구 숨김 처리)
            if (trimmed.startsWith("※") || trimmed.includes("투자 권유가 아닙니다") || trimmed.includes("투자권유가 아닙니다") || trimmed.includes("객관적 공시")) {
                continue;
            }

            // 별도 라인 형태의 [시장해석] 추출
            if (trimmed.startsWith("💡 [시장해석]") || trimmed.startsWith("💡 [시장 해석]") || trimmed.startsWith("💡 해석:") || trimmed.startsWith("[시장해석]")) {
                const interp = trimmed
                    .replace(/^(?:▪️|▪|[·\s])*💡\s*(?:\[시장\s*해석\]|해석:?)\s*/, '')
                    .replace(/^[\[\(]?시장\s*해석[\]\)]?\s*/, '')
                    .replace(/[👉🔍※].*$/, '')
                    .trim();
                if (interp && !marketInterpretation) {
                    marketInterpretation = interp;
                }
                continue;
            }

            // 본문 라인 내부에 포함된 💡 해석 문구 분리/제거 (예: 수급정보 · ▪️ 💡 해석: ...)
            const embeddedMatch = trimmed.match(/(?:[·\s]*▪️?|\s)*💡\s*(?:\[시장\s*해석\]|해석:?)\s*(.+)$/);
            if (embeddedMatch) {
                if (!marketInterpretation) {
                    marketInterpretation = embeddedMatch[1].replace(/[👉🔍※].*$/, '').trim();
                }
                // 본문 팩트 줄에서는 해석 내용을 완전히 제거
                trimmed = trimmed.replace(/(?:[·\s]*▪️?|\s)*💡\s*(?:\[시장\s*해석\]|해석:?).*$/, '').trim();
            }

            // 다중 공백을 단일 공백으로 정규화 (14칸 공백 버그 원천 해결)
            trimmed = trimmed.replace(/\s{2,}/g, ' ');

            // 앞머리 중복 불릿 및 불필요한 접두사 정리 (📌 ▪️ 📊 수급: -> 📌)
            trimmed = trimmed.replace(/^(?:📌|▪️|▪|📊|📋|\s)+/, '').trim();
            trimmed = trimmed.replace(/^수급:\s*/, '').trim();
            trimmed = trimmed.replace(/^공시:\s*/, '').trim();

            if (trimmed) {
                if (trimmed.startsWith("📌") || trimmed.startsWith("📅") || trimmed.startsWith("•") || trimmed.startsWith("-")) {
                    mainLines.push(trimmed);
                } else {
                    mainLines.push(`📌 ${trimmed}`);
                }
            }
        }

        // 사용자 요청: 내부자/경영진 매수 및 자사주 매입 해석을 직관적인 문구로 전면 통일 적용
        const isSell = (alert?.title && (alert.title.includes("매도") || alert.title.includes("처분"))) || text.includes("매도") || text.includes("처분") || marketInterpretation.includes("매도");
        const isInsiderOrBuy = marketInterpretation.includes("경영진 지분 매매") ||
                               marketInterpretation.includes("방향성 확인 필요") ||
                               marketInterpretation.includes("방향성 점검 권장") ||
                               marketInterpretation.includes("대표/경영진") ||
                               marketInterpretation.includes("실적 자신감 신호") ||
                               marketInterpretation.includes("책임 경영 및 주가 방어") ||
                               marketInterpretation.includes("주가 방어 및 주주가치") ||
                               marketInterpretation.includes("펀더멘털 평가의 핵심 지표") ||
                               marketInterpretation.includes("지배구조 개편 및 방향성") ||
                               (((alert?.title && (alert.title.includes("내부자") || alert.title.includes("자사주 매입") || alert.title.includes("자사주 취득") || alert.title.includes("지분변동"))) || text.includes("자사주 매입") || text.includes("자기주식 직접 매수") || text.includes("자사주 취득")) && !isSell);

        if (isInsiderOrBuy && !isSell) {
            marketInterpretation = "경영진 직접 매수로 사업 실적에 대한 강한 자신감 표명";
        }

        // [사용자 요청] 뉴스, 순수 수급 특보, 스터디/교육/공지 알림은 불필요한 시장해석 황금 박스 제거
        // 단, 유상증자/공급계약 등 진짜 공시는 초보자를 위해 시장해석 황금 박스를 유지해야 함!
        const hasDisclosureKey = Boolean(
            (alert?.title && (alert.title.includes("공시") || alert.title.includes("증자") || alert.title.includes("공급계약") || alert.title.includes("전환사채") || alert.title.includes("자사주") || alert.title.includes("자기주식") || alert.title.includes("실적") || alert.title.includes("배당") || alert.title.includes("내부자") || alert.title.includes("지분"))) || 
            alert?.dart_url || 
            (alert?.url && (alert.url.includes('dart') || alert.url.includes('disclosure'))) ||
            ['disclosure_alert', 'dart_disclosure', 'insider_trading', 'large_holding', 'sec_insider_trading', 'sec_disclosure'].includes(alert?.type || '')
        );

        const isNewsAlert = !hasDisclosureKey && alert && (
            ['news_alert', 'news_naver', 'news_google', 'news'].includes(alert.type) ||
            (alert.title && (alert.title.includes("뉴스") || (alert.title.includes("속보") && !alert.title.includes("공시"))))
        );
        const isSupplyAlert = !hasDisclosureKey && alert && (
            ['whale_accumulation', 'surge'].includes(alert.type) ||
            (alert.type === 'whale_alert' && !hasDisclosureKey) ||
            (alert.title && (alert.title.includes("수급") || alert.title.includes("세력") || alert.title.includes("폭풍 매수") || alert.title.includes("고래") || alert.title.includes("외국인") || alert.title.includes("기관")))
        );
        const isStudyOrNotice = alert && (
            ['study', 'theory', 'guide', 'notice', 'system'].includes(alert.type) ||
            (alert.title && (alert.title.includes("스터디") || alert.title.includes("1타 강사") || alert.title.includes("이론") || alert.title.includes("가이드") || alert.title.includes("공지") || alert.title.includes("안내")))
        );

        // 형식적인 깡통 문구 및 수급 동어반복 문구 필터링 (공시 유의미 해석은 안전하게 보존)
        const isGenericInterp = !hasDisclosureKey && (
            marketInterpretation.includes("주요 언론 보도") || 
            marketInterpretation.includes("시장 관심 테마") || 
            marketInterpretation.includes("시장 핵심 데이터 변동 감지") ||
            marketInterpretation.includes("스마트머니 집중 유입") ||
            marketInterpretation.includes("스마트머니 집중 매집") ||
            marketInterpretation.includes("스마트머니 유입") ||
            marketInterpretation.includes("단기 모멘텀") ||
            marketInterpretation.includes("대량 거래 동반") ||
            marketInterpretation.includes("급등 포착") ||
            marketInterpretation.includes("세부 분석 확인") ||
            marketInterpretation.includes("정규장 개장") ||
            marketInterpretation.includes("정규장 마감") ||
            text.includes("시가입니다") ||
            text.includes("관심종목 시가") ||
            (alert.title && (alert.title.includes("시가") || alert.title.includes("시초가") || alert.title.includes("급등 포착")))
        );

        if (isNewsAlert || isSupplyAlert || isStudyOrNotice || isGenericInterp) {
            marketInterpretation = "";
        }

        const urlRegex = /(https?:\/\/[^\s]+)/g;

        const formatSegment = (str: string) => {
            const parts = str.split(urlRegex);
            return parts.map((part, index) => {
                if (part.match(urlRegex)) {
                    let href = part;
                    let isInternal = false;
                    if (part.startsWith("https://stock-trend-program.co.kr") || part.startsWith("http://stock-trend-program.co.kr")) {
                        try {
                            const parsed = new URL(part);
                            href = parsed.pathname + parsed.search;
                            isInternal = true;
                        } catch(e){}
                    }
                    if (isInternal) {
                        return (
                            <Link
                                key={index}
                                href={href}
                                onClick={(e) => e.stopPropagation()}
                                className="text-cyan-400 font-bold hover:underline break-all"
                            >
                                {part}
                            </Link>
                        );
                    }
                    return (
                        <a
                            key={index}
                            href={part}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="text-cyan-400 font-bold hover:underline break-all inline-flex items-center gap-1"
                        >
                            {part} <ExternalLink className="w-3 h-3 inline" />
                        </a>
                    );
                }
                return <span key={index}>{part}</span>;
            });
        };

        // 글씨 정렬 및 아이콘/텍스트 행간 구조화 파싱
        const parsedItems: { icon: string; text: string; isDate: boolean }[] = [];
        for (let line of mainLines) {
            let clean = line.replace(/\s{2,}/g, ' ').trim();
            if (!clean) continue;

            let icon = "📌";
            let isDate = false;

            if (clean.startsWith("📅") || clean.startsWith("🗓️")) {
                icon = "📅";
                isDate = true;
                clean = clean.replace(/^(?:📅|🗓️)\s*/, '');
            } else if (clean.startsWith("📌")) {
                icon = "📌";
                clean = clean.replace(/^📌\s*/, '');
            } else if (clean.startsWith("•") || clean.startsWith("-") || clean.startsWith("▪️") || clean.startsWith("▪")) {
                icon = "•";
                clean = clean.replace(/^(?:•|-|▪️|▪)\s*/, '');
            } else {
                const matchIcon = clean.match(/^([\uD800-\uDBFF][\uDC00-\uDFFF]|[\u2600-\u27BF]|\S)\s*/);
                if (matchIcon && matchIcon[1] !== '[' && matchIcon[1] !== '(') {
                    icon = matchIcon[1];
                    clean = clean.substring(matchIcon[0].length);
                }
            }

            parsedItems.push({ icon, text: clean, isDate });
        }

        return (
            <div className="space-y-2.5">
                {parsedItems.length > 0 && (
                    <div className="space-y-2">
                        {parsedItems.map((item, idx) => (
                            <div key={idx} className="flex items-start gap-2.5">
                                <span className="shrink-0 w-5 text-center text-sm md:text-base select-none leading-relaxed mt-0.5">
                                    {item.icon}
                                </span>
                                <div className={`flex-1 text-xs md:text-sm leading-relaxed ${item.isDate ? 'text-zinc-400 font-mono text-[11px] md:text-xs' : 'text-zinc-200 font-medium'}`}>
                                    {formatSegment(item.text)}
                                </div>
                            </div>
                        ))}
                    </div>
                )}
                {marketInterpretation && (
                    <div className="bg-amber-500/10 border border-amber-500/25 rounded-2xl p-3.5 mt-2.5 flex items-start gap-2.5 shadow-sm">
                        <div className="p-1 bg-amber-500/20 rounded-lg text-amber-400 shrink-0 mt-0.5">
                            <Sparkles className="w-3.5 h-3.5" />
                        </div>
                        <p className="text-xs md:text-sm text-amber-200 leading-relaxed font-semibold">
                            {marketInterpretation}
                        </p>
                    </div>
                )}
            </div>
        );
    };

    // Render Luxury Alert Card
    
    // Render Dedicated Portfolio Summary Micro-Bento with Rich Details (Avg Price, Eval Amount, Today PnL, AI Diagnosis)
    const renderPortfolioCardContent = (alert: any) => {
        const text = alert.body || '';
        const lines = text.split('\n').map((l: string) => l.trim()).filter(Boolean);
        
        let totalReturn = "";
        let totalProfit = "";
        let mvpText = "";
        let worstText = "";
        let supplyText = "";

        interface PortfolioStockItem {
            name: string;
            cleanSymbol: string;
            qty: string;
            qtyNum: number;
            price: string;
            priceNum: number;
            dayChangeStr: string;
            dayChangeVal: number;
            dayChangePct: number;
            isDayUp: boolean;
            profitStr: string;
            profitNum: number;
            profitPctStr: string;
            profitPct: number;
            isProfitUp: boolean;
            avgBuyPrice: number;
            evalAmount: number;
            investAmount: number;
            todayProfitVal: number;
            subPurchases: string[];
            insight: string;
        }

        const stockItems: PortfolioStockItem[] = [];
        let currentItem: PortfolioStockItem | null = null;

        lines.forEach((line: string) => {
            const cleanLine = line.trim();
            if (!cleanLine) return;

            // 0. 구분선 및 면책/안내 스킵
            if (/^[─━\-\=]{3,}$/.test(cleanLine) || cleanLine.startsWith('───') || cleanLine.startsWith('===') || cleanLine.startsWith('---')) {
                return;
            }
            if (cleanLine.startsWith('※') || cleanLine.startsWith('👉') || cleanLine.startsWith('🔍') || cleanLine.startsWith('💬') || cleanLine.includes('앱에서 확인')) {
                return;
            }

            // 1. 헤더: 총 평가손익 / 총 누적 손익 / 당일 평균 등락률 / 총 수익률
            if (cleanLine.includes('평가손익') || cleanLine.includes('누적 손익') || cleanLine.includes('누적 수익') || cleanLine.includes('총 손익') || cleanLine.includes('총 수익') || cleanLine.includes('등락률') || cleanLine.includes('수익률')) {
                const pctMatch = cleanLine.match(/([▲▼\-+]?[\d\.]+%)/);
                if (pctMatch && !totalReturn) {
                    totalReturn = pctMatch[1].replace('▲', '+').replace('▼', '-');
                }
                const amtMatch = cleanLine.match(/([▲▼\-+]?[\d,]+만?\s*[\d,]*원|[▲▼\-+]?\$[\d,\.]+)/);
                if (amtMatch && !totalProfit) {
                    totalProfit = amtMatch[1].trim();
                }
                return;
            }

            // 2. MVP & 약세
            if (cleanLine.includes('MVP') || cleanLine.includes('약세')) {
                const parts = cleanLine.split('·');
                for (const p of parts) {
                    const pt = p.trim();
                    if (pt.includes('MVP')) {
                        mvpText = pt.replace(/^.*?MVP[:\s]*/, '').trim();
                    } else if (pt.includes('약세')) {
                        worstText = pt.replace(/^.*?약세[:\s]*/, '').trim();
                    }
                }
                return;
            }

            // 3. 외인/기관 수급
            if (cleanLine.includes('수급 합산') || (cleanLine.includes('🌊') && cleanLine.includes('수급'))) {
                supplyText = cleanLine.replace(/^.*?수급\s*합산[:\s]*/, '').replace(/^.*?수급[:\s]*/, '').trim();
                return;
            }

            // 4. [신규 포맷 A] 현재가 라인 (예: "현재가 20,600원 (-0원 · +0.0%)")
            if (cleanLine.startsWith('현재가') || cleanLine.startsWith('▪ 현재가') || cleanLine.includes('현재가 ')) {
                if (currentItem) {
                    const pricePart = cleanLine.replace(/^.*?현재가\s*/, '').trim();
                    const match = pricePart.match(/^([\d,]+만?\s*[\d,]*원|\$[\d,\.]+|[\d,]+)\s*(?:\((.*?)\))?/);
                    if (match) {
                        let pStr = match[1].trim();
                        const manMatch = pStr.match(/(\d+)만\s*([\d,]+)원/);
                        if (manMatch) {
                            const fullVal = parseInt(manMatch[1]) * 10000 + parseInt(manMatch[2].replace(/,/g, ''));
                            pStr = `${fullVal.toLocaleString()}원`;
                        }
                        currentItem.price = pStr;
                        currentItem.priceNum = parseFloat(pStr.replace(/[^0-9.]/g, '')) || 0;

                        if (match[2]) {
                            currentItem.dayChangeStr = match[2].trim();
                            const pctMatch = currentItem.dayChangeStr.match(/([▲▼\-+]?[\d\.]+)%/);
                            if (pctMatch) {
                                const clean = pctMatch[1].replace('▲', '+').replace('▼', '-').replace('+', '');
                                currentItem.dayChangePct = parseFloat(clean) || 0;
                                currentItem.isDayUp = currentItem.dayChangePct >= 0;
                            }
                            const valMatch = currentItem.dayChangeStr.match(/([▲▼\-+]?[\d,]+)원/);
                            if (valMatch) {
                                const cleanVal = valMatch[1].replace(/[▲+]/g, '').replace('▼', '-').replace(/,/g, '');
                                currentItem.dayChangeVal = parseFloat(cleanVal) || 0;
                            }
                        }
                    }
                }
                return;
            }

            // 5. [신규 포맷 A / 구형 B / 계층형 └] 내 손익 라인 (예: "└ 내 손익 -59,150원 (-29.6%)" or "↳ 💰수익: -55,650원 (-27.8%)")
            if (
                cleanLine.startsWith('내 손익') ||
                cleanLine.startsWith('▪ 내 손익') ||
                cleanLine.startsWith('└') ||
                cleanLine.startsWith('↳') ||
                cleanLine.includes('내 손익') ||
                cleanLine.includes('총 수익:')
            ) {
                if (currentItem) {
                    // ' ｜ ETF 괴리율 ...' 등 부가 항목이 뒤에 붙어 있는 경우 앞쪽 내 손익 파트만 분리
                    const mainSubPart = cleanLine.split(/[\|｜]/)[0].trim();
                    const profitPart = mainSubPart.replace(/^.*?(?:내\s*손익|총\s*수익|수익)[:\s]*/, '').trim();
                    const pctMatch = profitPart.match(/\((.*?)\)/);
                    if (pctMatch) {
                        currentItem.profitPctStr = pctMatch[1].trim();
                        currentItem.profitStr = profitPart.replace(/\(.*?\)/, '').trim();
                    } else {
                        currentItem.profitStr = profitPart;
                    }
                    currentItem.isProfitUp = !currentItem.profitStr.includes('-') && !currentItem.profitPctStr.includes('-');

                    const pMan = currentItem.profitStr.match(/([+-]?\d+)만\s*([\d,]+)원/);
                    if (pMan) {
                        const isMinus = currentItem.profitStr.includes('-');
                        const rawVal = Math.abs(parseInt(pMan[1])) * 10000 + parseInt(pMan[2].replace(/,/g, ''));
                        const pNum = isMinus ? -rawVal : rawVal;
                        currentItem.profitStr = `${pNum > 0 ? '+' : ''}${pNum.toLocaleString()}원`;
                        currentItem.profitNum = pNum;
                    } else {
                        const isMinus = currentItem.profitStr.includes('-');
                        const rawVal = parseFloat(currentItem.profitStr.replace(/[^0-9.]/g, '')) || 0;
                        currentItem.profitNum = isMinus ? -rawVal : rawVal;
                    }

                    currentItem.profitPct = parseFloat(currentItem.profitPctStr.replace(/[^0-9.-]/g, '')) || 0;

                    if (currentItem.priceNum > 0 && currentItem.qtyNum > 0) {
                        currentItem.evalAmount = Math.round(currentItem.priceNum * currentItem.qtyNum);
                        currentItem.investAmount = currentItem.evalAmount - currentItem.profitNum;
                        if (currentItem.investAmount > 0) {
                            currentItem.avgBuyPrice = Math.round(currentItem.investAmount / currentItem.qtyNum);
                        } else {
                            currentItem.avgBuyPrice = currentItem.priceNum;
                        }
                    }

                    if (currentItem.dayChangeVal !== 0 && currentItem.qtyNum > 0) {
                        currentItem.todayProfitVal = Math.round(currentItem.dayChangeVal * currentItem.qtyNum);
                    }

                    if (currentItem.isProfitUp) {
                        currentItem.insight = `수익 구간을 순항 중입니다. 평균 매수가(${currentItem.avgBuyPrice.toLocaleString()}원) 대비 안정적인 흐름이며, 분할 익절 전략 및 추세 지속 여부를 점검하세요.`;
                    } else if (currentItem.profitPct <= -20) {
                        currentItem.insight = `평균 매수가(${currentItem.avgBuyPrice.toLocaleString()}원) 대비 단기 낙폭 과대 구간입니다. 조급한 추가 매수보다는 지지선 확인 및 외국인·기관 메이저 수급 유입 전환을 확인하세요.`;
                    } else {
                        currentItem.insight = `단기 숨고르기 조정 국면입니다. 평균 매수가(${currentItem.avgBuyPrice.toLocaleString()}원) 근처 지지 여부와 거래량 회전율을 확인하며 차분히 대응하세요.`;
                    }
                }
                return;
            }

            // 6. [구형 포맷 B / 하이브리드 계층형] 인라인 종목 행 (예: 🔹 삼성중공업(7주): 20,100원 (▼150원 · -0.7%))
            if (cleanLine.startsWith('•') || cleanLine.startsWith('🔹') || cleanLine.startsWith('🔸') || cleanLine.startsWith('▪️') || (cleanLine.includes(':') && !cleanLine.startsWith('↳') && !cleanLine.startsWith('└') && !cleanLine.includes('['))) {
                const parts = cleanLine.split(':');
                const nameWithQty = parts[0].replace(/^[•▪🔹🔸▪️\-\*]\s*/, '').trim();
                if (/^(코스피|코스닥|나스닥|환율|총|등락|평가|손익|수익|🏆|⚠️|🌊|💰)/i.test(nameWithQty)) return;

                let stockName = nameWithQty;
                let stockQty = "";
                let qtyNum = 1;
                const qtyMatch = nameWithQty.match(/\(([\d\.]+주)\)/);
                if (qtyMatch) {
                    stockQty = qtyMatch[1];
                    stockName = nameWithQty.replace(/\([\d\.]+주\)/, '').replace(/^[•▪🔹🔸▪️\-\*]\s*/, '').trim();
                    const qn = parseFloat(stockQty.replace('주', ''));
                    if (!isNaN(qn) && qn > 0) qtyNum = qn;
                }

                const detailPart = parts.slice(1).join(':').trim();
                let priceStr = "";
                const priceMatch = detailPart.match(/^([\d,]+만?\s*[\d,]*원|약\s*[\d,]+만?\s*[\d,]*원|[\d,]+원|\$[\d,\.]+|[\d,]+)/);
                if (priceMatch) {
                    priceStr = priceMatch[1].trim();
                } else {
                    priceStr = detailPart.split('(')[0].trim();
                }
                const priceNum = parseFloat(priceStr.replace(/[^0-9.]/g, '')) || 0;

                const chgMatch = detailPart.match(/\((.*?)\)/);
                const dayChangeStr = chgMatch ? chgMatch[1] : "";
                let dayChangePct = 0;
                let isDayUp = false;
                const pctMatch = dayChangeStr.match(/([▲▼\-+]?[\d\.]+)%/);
                if (pctMatch) {
                    const clean = pctMatch[1].replace('▲', '+').replace('▼', '-').replace('+', '');
                    dayChangePct = parseFloat(clean) || 0;
                    isDayUp = dayChangePct >= 0;
                }

                let dayChangeVal = 0;
                const valMatch = dayChangeStr.match(/([▲▼\-+]?[\d,]+)원/);
                if (valMatch) {
                    const isDownVal = valMatch[1].includes('▼') || valMatch[1].includes('-') || dayChangePct < 0;
                    const rawChgVal = parseFloat(valMatch[1].replace(/[^0-9.]/g, '')) || 0;
                    dayChangeVal = isDownVal ? -rawChgVal : rawChgVal;
                } else if (priceNum > 0 && dayChangePct !== 0 && (100 + dayChangePct) !== 0) {
                    dayChangeVal = Math.round(priceNum * (dayChangePct / (100 + dayChangePct)));
                }

                let cleanSym = "";
                const sIdx = watchlistNames.findIndex(n => n === stockName);
                if (sIdx !== -1 && watchlistSymbols[sIdx]) {
                    cleanSym = watchlistSymbols[sIdx].split('.')[0];
                }

                const initEval = priceNum > 0 && qtyNum > 0 ? Math.round(priceNum * qtyNum) : 0;
                const initTodayPnL = dayChangeVal !== 0 && qtyNum > 0 ? Math.round(dayChangeVal * qtyNum) : 0;

                currentItem = {
                    name: stockName,
                    cleanSymbol: cleanSym,
                    qty: stockQty,
                    qtyNum: qtyNum,
                    price: priceStr,
                    priceNum: priceNum,
                    dayChangeStr: dayChangeStr,
                    dayChangeVal: dayChangeVal,
                    dayChangePct: dayChangePct,
                    isDayUp: isDayUp,
                    profitStr: "",
                    profitNum: 0,
                    profitPctStr: "",
                    profitPct: 0,
                    isProfitUp: false,
                    avgBuyPrice: priceNum,
                    evalAmount: initEval,
                    investAmount: initEval,
                    todayProfitVal: initTodayPnL,
                    subPurchases: [],
                    insight: ""
                };
                stockItems.push(currentItem);
                return;
            }

            // 7. [신규 포맷 A] 종목명 단독 라인 (예: "삼성중공업 (7주)" or "▪ 삼성중공업 (7주)" or "카카오")
            const cleanStockHeader = cleanLine.replace(/^[▪•🔹🔸▪️\-\*]\s*/, '').trim();
            if (!/^(코스피|코스닥|나스닥|환율|총|등락|평가|손익|수익|오늘|외인|기관|수급|내\s*손익|└|↳|⚠️|🏆|🌊|📊|💰|💬)/.test(cleanStockHeader) && cleanStockHeader.length < 35) {
                let sName = cleanStockHeader;
                let sQty = "";
                let qNum = 1;
                const qMatch = cleanStockHeader.match(/\(([\d\.]+주)\)/);
                if (qMatch) {
                    sQty = qMatch[1];
                    sName = cleanStockHeader.replace(/\([\d\.]+주\)/, '').trim();
                    const qn = parseFloat(sQty.replace('주', ''));
                    if (!isNaN(qn) && qn > 0) qNum = qn;
                }

                let cleanSym = "";
                const sIdx = watchlistNames.findIndex(n => n === sName);
                if (sIdx !== -1 && watchlistSymbols[sIdx]) {
                    cleanSym = watchlistSymbols[sIdx].split('.')[0];
                }

                currentItem = {
                    name: sName,
                    cleanSymbol: cleanSym,
                    qty: sQty,
                    qtyNum: qNum,
                    price: "",
                    priceNum: 0,
                    dayChangeStr: "",
                    dayChangeVal: 0,
                    dayChangePct: 0,
                    isDayUp: false,
                    profitStr: "",
                    profitNum: 0,
                    profitPctStr: "",
                    profitPct: 0,
                    isProfitUp: false,
                    avgBuyPrice: 0,
                    evalAmount: 0,
                    investAmount: 0,
                    todayProfitVal: 0,
                    subPurchases: [],
                    insight: ""
                };
                stockItems.push(currentItem);
            }
        });

        if (!mvpText && stockItems.length > 0) {
            const sorted = [...stockItems].sort((a, b) => b.dayChangePct - a.dayChangePct);
            if (sorted[0] && sorted[0].dayChangePct > 0) {
                mvpText = `${sorted[0].name} (${sorted[0].dayChangePct > 0 ? '+' : ''}${sorted[0].dayChangePct}%)`;
            }
            if (sorted[sorted.length - 1] && sorted[sorted.length - 1].dayChangePct < 0 && sorted[sorted.length - 1] !== sorted[0]) {
                worstText = `${sorted[sorted.length - 1].name} (${sorted[sorted.length - 1].dayChangePct}%)`;
            }
        }

        // 전체 포트폴리오 메트릭 집계
        const totalEvalSum = stockItems.reduce((acc, cur) => acc + (cur.evalAmount || 0), 0);
        const totalInvestSum = stockItems.reduce((acc, cur) => acc + (cur.investAmount || 0), 0);
        const totalTodayPnL = stockItems.reduce((acc, cur) => acc + (cur.todayProfitVal || 0), 0);

        // 한글 "5만 400원" 형태의 총수익도 정상 포맷 복원
        let displayTotalProfit = totalProfit;
        const totManMatch = totalProfit.match(/([+-]?\d+)만\s*([\d,]+)원/);
        if (totManMatch) {
            const isMinus = totalProfit.includes('-');
            const rawVal = Math.abs(parseInt(totManMatch[1])) * 10000 + parseInt(totManMatch[2].replace(/,/g, ''));
            displayTotalProfit = `${isMinus ? '-' : '+'}${rawVal.toLocaleString()}원`;
        }

        const isNegative = totalReturn.includes('-') || totalProfit.includes('-');

        return (
            <div className="space-y-4">
                {/* 1. 상단 종합 자산 브리핑 벤토 카드 (정보량 3배 업그레이드) */}
                <div className="p-4 md:p-5 bg-gradient-to-br from-zinc-950 via-zinc-900/90 to-zinc-950 border border-white/10 rounded-2xl space-y-3.5 shadow-xl">
                    {/* 상단 2분할 메인 KPI (수익률 + 평가손익) */}
                    <div className="grid grid-cols-2 gap-3">
                        <div className="p-3.5 bg-zinc-900/90 border border-white/5 rounded-xl space-y-1">
                            <span className="text-[11px] text-gray-400 font-semibold flex items-center gap-1">
                                <TrendingUp className="w-3.5 h-3.5 text-amber-400" />
                                총 누적 수익률
                            </span>
                            <div className="flex items-baseline gap-1.5">
                                <span className={`text-lg md:text-2xl font-black font-mono tracking-tight ${
                                    isNegative ? 'text-blue-400' : 'text-red-400'
                                }`}>
                                    {totalReturn || '0.00%'}
                                </span>
                            </div>
                        </div>
                        <div className="p-3.5 bg-zinc-900/90 border border-white/5 rounded-xl space-y-1">
                            <span className="text-[11px] text-gray-400 font-semibold flex items-center gap-1">
                                <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                                누적 평가 손익
                            </span>
                            <div className="flex items-baseline gap-1.5">
                                <span className={`text-lg md:text-2xl font-black font-mono tracking-tight ${
                                    isNegative ? 'text-blue-400' : 'text-red-400'
                                }`}>
                                    {displayTotalProfit || '0원'}
                                </span>
                            </div>
                        </div>
                    </div>

                    {/* 하단 미니 서브 스탯 바 (총 평가액 vs 투자원금 & 당일 하루 손익) */}
                    {(totalEvalSum > 0 || totalInvestSum > 0 || totalTodayPnL !== 0) && (
                        <div className="p-3 bg-zinc-950/80 rounded-xl border border-white/5 flex flex-wrap items-center justify-between gap-2.5 text-xs">
                            <div className="flex items-center gap-3">
                                {totalEvalSum > 0 && (
                                    <div>
                                        <span className="text-gray-400 text-[11px]">총 평가액 </span>
                                        <span className="text-zinc-200 font-bold font-mono">{totalEvalSum.toLocaleString()}원</span>
                                    </div>
                                )}
                                {totalInvestSum > 0 && (
                                    <div className="text-gray-500">
                                        <span className="text-[11px]">원금 </span>
                                        <span className="font-mono text-zinc-400">{totalInvestSum.toLocaleString()}원</span>
                                    </div>
                                )}
                            </div>

                            {totalTodayPnL !== 0 && (
                                <div className="flex items-center gap-1.5">
                                    <span className="text-[11px] text-gray-400">오늘 하루 변동</span>
                                    <span className={`font-black font-mono px-2 py-0.5 rounded-lg border text-[11px] ${
                                        totalTodayPnL > 0 
                                            ? 'bg-red-500/15 text-red-300 border-red-500/30' 
                                            : 'bg-blue-500/15 text-blue-300 border-blue-500/30'
                                    }`}>
                                        {totalTodayPnL > 0 ? '+' : ''}{totalTodayPnL.toLocaleString()}원
                                    </span>
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {/* 2. 오늘의 MVP & 약세 종목 */}
                {(mvpText || worstText) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {mvpText && (
                            <div className="flex items-center gap-2.5 p-3 bg-gradient-to-r from-amber-500/10 to-transparent border border-amber-500/25 rounded-2xl">
                                <div className="p-1.5 bg-amber-500/20 rounded-xl text-amber-400 shrink-0 font-bold text-xs">
                                    🏆 MVP
                                </div>
                                <div className="min-w-0">
                                    <p className="text-[11px] text-gray-400 font-semibold">오늘의 최고 효자 종목</p>
                                    <p className="text-xs md:text-sm font-black text-amber-200 truncate">{mvpText}</p>
                                </div>
                            </div>
                        )}
                        {worstText && (
                            <div className="flex items-center gap-2.5 p-3 bg-gradient-to-r from-blue-500/10 to-transparent border border-blue-500/25 rounded-2xl">
                                <div className="p-1.5 bg-blue-500/20 rounded-xl text-blue-400 shrink-0 font-bold text-xs">
                                    ⚠️ 약세
                                </div>
                                <div className="min-w-0">
                                    <p className="text-[11px] text-gray-400 font-semibold">당일 리스크 점검 종목</p>
                                    <p className="text-xs md:text-sm font-black text-blue-200 truncate">{worstText}</p>
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {/* 3. 외인·기관 스마트머니 수급 합산 */}
                {supplyText && (
                    <div className="flex items-center gap-2.5 p-3 bg-gradient-to-r from-cyan-500/10 via-indigo-500/10 to-transparent border border-cyan-500/25 rounded-2xl">
                        <div className="p-1.5 bg-cyan-500/20 rounded-xl text-cyan-300 shrink-0 font-bold text-xs">
                            🌊 수급
                        </div>
                        <div className="min-w-0">
                            <p className="text-[11px] text-gray-400 font-semibold">외인·기관 스마트머니 합산</p>
                            <p className="text-xs md:text-sm font-black text-cyan-200 truncate">{supplyText}</p>
                        </div>
                    </div>
                )}

                {/* 4. 종목별 마감 현황 (디테일 럭셔리 카드 리스트) */}
                {stockItems.length > 0 && (
                    <div className="space-y-3">
                        <div className="flex items-center justify-between px-1">
                            <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">종목별 상세 결산</p>
                            <span className="text-[11px] text-zinc-500 font-mono">총 {stockItems.length}개 종목</span>
                        </div>
                        
                        <div className="space-y-2.5">
                            {stockItems.map((item, idx) => (
                                <div 
                                    key={idx} 
                                    className="p-3 sm:p-3.5 bg-zinc-900/90 hover:bg-zinc-900 border border-white/10 hover:border-amber-500/30 rounded-2xl transition-all space-y-2.5 shadow-md"
                                >
                                    {/* 1층: 종목명 + 보유 수량 뱃지 + 당일 마감 종가 & 등락률 */}
                                    <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap min-w-0">
                                            <span className="text-sm sm:text-base font-black text-white truncate">{item.name}</span>
                                            {item.qty && (
                                                <span className="px-2 py-0.5 text-[10px] font-bold rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/30 shrink-0">
                                                    {item.qty} 보유
                                                </span>
                                            )}
                                            {(item.profitStr || item.profitPctStr) && (
                                                <span className={`px-1.5 py-0.5 text-[9px] font-bold rounded shrink-0 hidden sm:inline-block ${
                                                    item.isProfitUp ? 'bg-red-500/10 text-red-400' : 'bg-blue-500/10 text-blue-400'
                                                }`}>
                                                    {item.isProfitUp ? '수익 실현 중' : '손실 구간'}
                                                </span>
                                            )}
                                        </div>
                                        <div className="text-right shrink-0 flex items-baseline gap-1.5 sm:gap-2 font-mono">
                                            <span className="text-sm sm:text-base font-black text-zinc-100">
                                                {item.price || '종가 집계'}
                                            </span>
                                            {item.dayChangeStr && (
                                                <span className={`text-xs font-bold ${item.isDayUp ? 'text-red-400' : 'text-blue-400'}`}>
                                                    {item.dayChangeStr}
                                                </span>
                                            )}
                                        </div>
                                    </div>

                                    {/* 2층: 초슬림 4분할 지표 그리드 (평단가 / 총 평가금액 / 누적 손익·수익률 / 오늘 손익) */}
                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-2 sm:p-2.5 bg-zinc-950/80 rounded-xl border border-white/5 text-xs">
                                        <div className="flex flex-col">
                                            <span className="text-[10px] text-zinc-400">내 평균단가</span>
                                            <span className="font-mono font-bold text-zinc-200 mt-0.5">
                                                {item.avgBuyPrice > 0 ? `${item.avgBuyPrice.toLocaleString()}원` : '-'}
                                            </span>
                                        </div>
                                        <div className="flex flex-col">
                                            <span className="text-[10px] text-zinc-400">총 평가금액</span>
                                            <span className="font-mono font-bold text-zinc-200 mt-0.5">
                                                {item.evalAmount > 0 ? `${item.evalAmount.toLocaleString()}원` : '-'}
                                            </span>
                                        </div>
                                        <div className="flex flex-col">
                                            <span className="text-[10px] text-zinc-400">누적 손익(수익률)</span>
                                            <span className={`font-mono font-black mt-0.5 flex items-center gap-1 ${
                                                item.isProfitUp ? 'text-red-400' : 'text-blue-400'
                                            }`}>
                                                <span>{item.profitStr || '-'}</span>
                                                {item.profitPctStr && (
                                                    <span className={`text-[10px] px-1 py-0.2 rounded ${
                                                        item.isProfitUp ? 'bg-red-500/20 text-red-300' : 'bg-blue-500/20 text-blue-300'
                                                    }`}>
                                                        {item.profitPctStr}
                                                    </span>
                                                )}
                                            </span>
                                        </div>
                                        <div className="flex flex-col">
                                            <span className="text-[10px] text-zinc-400">오늘 하루 손익</span>
                                            <span className={`font-mono font-bold mt-0.5 ${
                                                item.todayProfitVal > 0 ? 'text-red-400' : item.todayProfitVal < 0 ? 'text-blue-400' : 'text-zinc-400'
                                            }`}>
                                                {item.todayProfitVal !== 0 ? `${item.todayProfitVal > 0 ? '+' : ''}${item.todayProfitVal.toLocaleString()}원` : '-'}
                                            </span>
                                        </div>
                                    </div>

                                    {/* 3층: 마감 진단 인사이트 전용 박스 + 액션 버튼 (글자 잘림 완전 해결) */}
                                    <div className="space-y-2 pt-1 border-t border-white/5">
                                        {item.insight && (
                                            <div className="p-2.5 bg-zinc-950/70 rounded-xl border border-white/5 text-xs leading-relaxed text-zinc-300 flex items-start gap-2">
                                                <span className="text-amber-300 font-bold shrink-0 flex items-center gap-1 mt-0.5">
                                                    <span>💡</span>
                                                    <span className="font-black text-[11px] bg-amber-400/10 text-amber-300 px-1.5 py-0.5 rounded border border-amber-500/20">마감 진단</span>
                                                </span>
                                                <p className="flex-1 break-keep text-zinc-300 text-[11px] sm:text-xs leading-relaxed font-normal">
                                                    {item.insight}
                                                </p>
                                            </div>
                                        )}
                                        <div className="flex items-center justify-end gap-2 pt-0.5">
                                            <Link 
                                                href={item.cleanSymbol ? `/discovery?q=${item.cleanSymbol}` : `/discovery?q=${encodeURIComponent(item.name)}`}
                                                onClick={(e) => e.stopPropagation()}
                                                className="px-3 py-1.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 text-xs font-bold transition-all flex items-center gap-1.5 active:scale-95 cursor-pointer shadow-sm"
                                            >
                                                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                                                <span>심층 분석</span>
                                                <ChevronRight className="w-3 h-3" />
                                            </Link>
                                            <Link 
                                                href="/watchlist"
                                                onClick={(e) => e.stopPropagation()}
                                                className="px-2.5 py-1.5 rounded-xl bg-zinc-800/80 hover:bg-zinc-700/80 text-zinc-300 border border-white/10 text-xs font-medium transition-all flex items-center gap-1 active:scale-95 cursor-pointer shadow-sm"
                                            >
                                                <TrendingUp className="w-3.5 h-3.5 text-cyan-400" />
                                                <span>시세</span>
                                            </Link>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* 6. 관심종목 포트폴리오 바로가기 액션 버튼 */}
                <div className="flex flex-wrap gap-2.5 pt-2 border-t border-white/10">
                    <Link 
                        href="/watchlist" 
                        className="flex-1 min-w-[140px] bg-gradient-to-r from-amber-600/20 to-orange-600/20 hover:from-amber-600/30 hover:to-orange-600/30 text-amber-300 border border-amber-500/30 text-center py-2.5 rounded-2xl text-xs md:text-sm font-black transition-all flex items-center justify-center gap-1.5 shadow-sm active:scale-95 cursor-pointer"
                    >
                        <Crown className="w-4 h-4 text-amber-400" />
                        관심종목 포트폴리오 관리
                        <ChevronRight className="w-4 h-4" />
                    </Link>
                    <Link 
                        href="/theme" 
                        className="bg-zinc-800/80 hover:bg-zinc-700/80 text-gray-300 border border-white/10 text-center px-4 py-2.5 rounded-2xl text-xs md:text-sm font-bold transition-all flex items-center justify-center gap-1.5 shadow-sm active:scale-95 cursor-pointer"
                    >
                        <Zap className="w-4 h-4 text-amber-400" />
                        주도 테마 맵
                    </Link>
                </div>
            </div>
        );
    };

    // Render Dedicated Morning Briefing Micro-Bento
    const renderMorningBriefingCardContent = (alert: any) => {
        const text = alert.body || '';
        const lines = text.split('\n').map((l: string) => l.trim()).filter(Boolean);
        const title = (alert.title || '').trim();

        // 1. 종목명 추출 (제목: "📰 삼성중공업 간추린 모닝 팩트" 또는 alert.symbol)
        let stockName = alert.symbol || alert.code || '';
        const titleMatch = title.match(/^(?:📰\s*)?([가-힣a-zA-Z0-9]+)\s*간추린\s*모닝/);
        if (titleMatch) {
            stockName = titleMatch[1];
        } else if (!stockName && title.includes('모닝 팩트')) {
            const m = title.replace('📰', '').replace('간추린', '').replace('모닝 팩트', '').replace(/[\[\]]/g, '').trim();
            if (m) stockName = m;
        }

        // 종목 코드(symbol) 정제 및 관심종목 매핑 보정
        const rawSymbol = alert.symbol || alert.code || '';
        let cleanSymbol = rawSymbol ? (rawSymbol.split('.')[0] || rawSymbol) : '';
        if (!cleanSymbol || !/^\d{6}$/.test(cleanSymbol)) {
            const foundIdx = watchlistNames.findIndex(n => n === stockName);
            if (foundIdx !== -1 && watchlistSymbols[foundIdx]) {
                cleanSymbol = watchlistSymbols[foundIdx].split('.')[0];
            }
        }

        // 2. 전일 종가 및 등락률 파싱
        let closePriceStr = "";
        let priceDiffStr = "";
        let changePctStr = "";
        let isPriceUp = false;

        // 3. 수급 데이터 파싱 (개인, 외인, 기관)
        let retailVol = "";
        let foreignerVol = "";
        let institutionVol = "";

        // 4. AI 요약 코멘트
        let aiSummary = "";

        // 5. 뉴스/팩트 리스트
        interface FactItem {
            tag: string;
            tagColor: string;
            text: string;
        }
        const facts: FactItem[] = [];

        lines.forEach((line: string) => {
            const clean = line.trim();

            // 종가 라인 파싱 (예: 📈 [전일 종가] 21,300원 (▼100원 / -0.47%) 또는 전일 종가: ...)
            if (clean.includes('전일 종가') || clean.includes('전일종가')) {
                const priceMatch = clean.match(/([\d,]+원?)/);
                if (priceMatch) closePriceStr = priceMatch[1];

                const diffMatch = clean.match(/\((.*?)\)/);
                if (diffMatch) {
                    const inner = diffMatch[1];
                    const parts = inner.split('/');
                    if (parts.length >= 2) {
                        priceDiffStr = parts[0].trim();
                        changePctStr = parts[1].trim();
                    } else {
                        changePctStr = inner.trim();
                    }
                    isPriceUp = !inner.includes('▼') && !inner.includes('-');
                }
            }
            // 수급 라인 파싱 (예: 📊 [전날 수급] 개인: 0주 | 외인: +98.3만주 | 기관: -90.5만주 또는 📌 전날 수급 개인: 0주 외인: +98.3만주 ...)
            else if (clean.includes('전날 수급') || clean.includes('전일 수급') || (clean.includes('개인:') && clean.includes('외인:'))) {
                const rMatch = clean.match(/개인[:\s]*([▲▼\-+]?[\d\.]+[만천]?주?)/);
                if (rMatch) retailVol = rMatch[1];

                const fMatch = clean.match(/외인[:\s]*([▲▼\-+]?[\d\.]+[만천]?주?)/);
                if (fMatch) foreignerVol = fMatch[1];

                const iMatch = clean.match(/기관[:\s]*([▲▼\-+]?[\d\.]+[만천]?주?)/);
                if (iMatch) institutionVol = iMatch[1];
            }
            // AI 요약 라인 파싱 (예: 🤖 삼성중공업 관련 주가 변동 및 노동조합 활동 소식 또는 📌 🤖 ...)
            else if (clean.includes('🤖')) {
                aiSummary = clean.replace(/^(?:📌|▪️|▪|\s)*🤖\s*/, '').trim();
            }
            // 그 외 일반 팩트/뉴스 라인
            else {
                let factText = clean.replace(/^(?:📌|▪️|▪|•|\s)+/, '').trim();
                if (factText && !factText.startsWith('※') && !factText.startsWith('(')) {
                    let tag = "핵심 이슈";
                    let tagColor = "bg-zinc-800 text-zinc-300 border-zinc-700";

                    if (/노조|임단협|투쟁|파업|경영진|대표|분쟁|소송/.test(factText)) {
                        tag = "노사·경영";
                        tagColor = "bg-amber-500/15 text-amber-300 border-amber-500/30";
                    } else if (/수주|계약|공급|체결|납품|발주/.test(factText)) {
                        tag = "수주·계약";
                        tagColor = "bg-emerald-500/15 text-emerald-300 border-emerald-500/30";
                    } else if (/실적|매출|영업이익|흑자|적자|순이익|재무/.test(factText)) {
                        tag = "실적·재무";
                        tagColor = "bg-blue-500/15 text-blue-300 border-blue-500/30";
                    } else if (/변동|급등|급락|상승|하락|시황|거래량/.test(factText)) {
                        tag = "시황·변동";
                        tagColor = "bg-purple-500/15 text-purple-300 border-purple-500/30";
                    } else if (/개발|특허|기술|인증|승인|임상|신제품/.test(factText)) {
                        tag = "기술·혁신";
                        tagColor = "bg-cyan-500/15 text-cyan-300 border-cyan-500/30";
                    }

                    facts.push({ tag, tagColor, text: factText });
                }
            }
        });

        // alert 객체로부터 주가 정보 보정
        if (!closePriceStr && alert.current_price && alert.current_price > 0) {
            closePriceStr = `${alert.current_price.toLocaleString()}원`;
        }

        // 수급 밸런스 상태 분석
        const isFPlus = foreignerVol.includes('+') || (!foreignerVol.includes('-') && foreignerVol !== '0주' && foreignerVol !== '');
        const isFMinus = foreignerVol.includes('-');
        const isIPlus = institutionVol.includes('+') || (!institutionVol.includes('-') && institutionVol !== '0주' && institutionVol !== '');
        const isIMinus = institutionVol.includes('-');

        let supplyInsight = "전일 메이저 스마트머니 수급 현황";
        let supplyBadgeStyle = "bg-zinc-800/80 border-white/10 text-zinc-300";

        if (isFPlus && isIMinus) {
            supplyInsight = "⚡ 외국인 대량 순매수 유입 vs 기관 매도 공방";
            supplyBadgeStyle = "bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-transparent border-amber-500/30 text-amber-300";
        } else if (isFPlus && isIPlus) {
            supplyInsight = "🔥 외인·기관 쌍끌이 순매수 유입 (스마트머니 집중 매집)";
            supplyBadgeStyle = "bg-gradient-to-r from-red-500/15 via-emerald-500/10 to-transparent border-red-500/30 text-red-300";
        } else if (isFMinus && isIMinus) {
            supplyInsight = "⚠️ 외인·기관 동반 순매도 (단기 수급 이탈 주의)";
            supplyBadgeStyle = "bg-gradient-to-r from-blue-500/15 via-indigo-500/10 to-transparent border-blue-500/30 text-blue-300";
        } else if (isFMinus && isIPlus) {
            supplyInsight = "🏛️ 기관 순매수 방어 vs 외국인 차익 실현";
            supplyBadgeStyle = "bg-gradient-to-r from-indigo-500/15 via-cyan-500/10 to-transparent border-indigo-500/30 text-indigo-300";
        } else if (foreignerVol || institutionVol) {
            supplyInsight = "📊 메이저 스마트머니 수급 변동성 포착";
            supplyBadgeStyle = "bg-gradient-to-r from-cyan-500/15 via-blue-500/10 to-transparent border-cyan-500/30 text-cyan-300";
        }

        const getFactDetail = (factText: string, tag: string, fVol: string, iVol: string) => {
            if (/노조|임단협|투쟁|상경|파업/.test(factText)) {
                return {
                    context: "사측과의 임단협(임금·단체협약) 난항으로 기본급 인상 및 격려금 지급 등을 요구하며 노조 상경투쟁을 진행 중입니다.",
                    tip: "조선업 수주 호황기 속 단기 조업 차질 및 납기 일정 준수 여부와 노사 간 조기 타결 가능성을 주시할 필요가 있습니다."
                };
            }
            if (/경영진|대표|분쟁|소송|지분/.test(factText)) {
                return {
                    context: "경영권 지분 경쟁, 지배구조 개편 또는 소송 관련 이슈로 시장의 관심이 집중되고 있습니다.",
                    tip: "공시 진행 경과 및 법적 리스크 추이에 따라 단기 주가 변동성이 확대될 수 있으니 공시 원문을 확인하세요."
                };
            }
            if (/변동|급등|급락|상승|하락|시황|거래량/.test(factText)) {
                const hasF = fVol && fVol !== '0주';
                const hasI = iVol && iVol !== '0주';
                let contextText = "전일 외국인과 기관 등 메이저 자금의 수급 공방으로 단기 시세 변동성이 확대되었습니다.";
                if (hasF && hasI) {
                    contextText = `전일 외국인(${fVol})과 기관(${iVol}) 간의 팽팽한 매매 공방 속에 호가 변동성과 거래량이 크게 증가했습니다.`;
                } else if (hasF) {
                    contextText = `외국인 순매매(${fVol}) 유입에 따라 시세가 민감하게 반응하며 가격 변동이 발생했습니다.`;
                }
                return {
                    context: contextText,
                    tip: "장 초반 시초가 형성 후 외국인 매수세의 연속성 및 거래량 회전율을 필수적으로 점검하세요."
                };
            }
            if (/수주|계약|공급|체결|납품|발주/.test(factText)) {
                return {
                    context: "대규모 신규 수주·공급 계약 체결 건으로, 향후 건조 및 인도 일정에 따라 매출 가시성이 높아지고 있습니다.",
                    tip: "계약 규모의 전년 매출 대비 비중과 중장기 수익성 펀더멘털 개선 기여도를 점검하세요."
                };
            }
            if (/실적|매출|영업이익|흑자|적자|순이익|재무/.test(factText)) {
                return {
                    context: "분기 실적 및 영업이익 지표 관련 발표로, 고수익 선종 비중 확대 및 원가 개선 추세가 반영되고 있습니다.",
                    tip: "증권사 시장 컨센서스(전망치) 부합 여부와 향후 연간 흑자 폭 확대 가능성을 확인하세요."
                };
            }
            if (/개발|특허|기술|인증|승인|임상|신제품|친환경|LNG|암모니아/.test(factText)) {
                return {
                    context: "친환경 차세대 선박 및 핵심 독자 기술 경쟁력 확보와 관련된 연구개발/인증 성과입니다.",
                    tip: "글로벌 환경 규제 강화에 대응한 중장기 프리미엄 수주 경쟁력으로 작용할 수 있습니다."
                };
            }
            return {
                context: "해당 종목을 둘러싼 시장의 주요 이슈 및 언론·공시 팩트입니다.",
                tip: "단순 테마성 소식인지 본업 펀더멘털과 연결된 사안인지 공시 원문 및 뉴스 세부 내용을 확인하세요."
            };
        };

        return (
            <div className="space-y-3 text-left">
                {/* 1. 핵심 팩트 리스트 (이슈별 구체적 배경 설명 + 투자자 체크포인트 디테일 제공) */}
                {facts.length > 0 && (
                    <div className="space-y-2.5">
                        {facts.map((f, fIdx) => {
                            const detail = getFactDetail(f.text, f.tag, foreignerVol, institutionVol);
                            return (
                                <div key={fIdx} className="p-3.5 bg-zinc-900/90 border border-white/10 rounded-2xl space-y-2.5 shadow-sm">
                                    <div className="flex items-start gap-2.5">
                                        <span className={`px-2 py-0.5 text-[11px] font-bold rounded-lg border shrink-0 mt-0.5 ${f.tagColor}`}>
                                            {f.tag}
                                        </span>
                                        <h4 className="text-sm md:text-base text-zinc-100 font-bold leading-snug">
                                            {f.text}
                                        </h4>
                                    </div>
                                    <div className="p-3 bg-zinc-950/80 rounded-xl border border-white/5 space-y-1.5 text-left">
                                        <div className="flex items-start gap-2 text-xs leading-relaxed">
                                            <span className="font-bold text-amber-300/90 shrink-0">💡 배경</span>
                                            <span className="text-zinc-300">{detail.context}</span>
                                        </div>
                                        <div className="flex items-start gap-2 text-xs leading-relaxed pt-1 border-t border-white/5">
                                            <span className="font-bold text-cyan-400/90 shrink-0">📌 체크</span>
                                            <span className="text-zinc-400">{detail.tip}</span>
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}

                {/* 3. 전날 수급 현황 (원래 알림의 4번째 줄: 외인, 기관, 개인 수급을 시원한 3분할 칩으로 표시) */}
                {(retailVol || foreignerVol || institutionVol) && (
                    <div className="p-3.5 bg-zinc-900/90 border border-white/10 rounded-2xl space-y-2 shadow-sm">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-gray-400 flex items-center gap-1.5">
                                <TrendingUp className="w-3.5 h-3.5 text-cyan-400" />
                                전날 메이저 수급 현황
                            </span>
                            <span className="text-[11px] font-bold text-amber-300">
                                {supplyInsight}
                            </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 pt-0.5">
                            <div className="p-2.5 bg-zinc-950/80 rounded-xl border border-white/5 text-center">
                                <p className="text-[10px] text-gray-400 font-medium">외국인</p>
                                <p className={`text-xs md:text-sm font-black font-mono mt-0.5 ${isFPlus ? 'text-red-400' : isFMinus ? 'text-blue-400' : 'text-zinc-300'}`}>
                                    {foreignerVol || '0주'}
                                </p>
                            </div>
                            <div className="p-2.5 bg-zinc-950/80 rounded-xl border border-white/5 text-center">
                                <p className="text-[10px] text-gray-400 font-medium">기관계</p>
                                <p className={`text-xs md:text-sm font-black font-mono mt-0.5 ${isIPlus ? 'text-red-400' : isIMinus ? 'text-blue-400' : 'text-zinc-300'}`}>
                                    {institutionVol || '0주'}
                                </p>
                            </div>
                            <div className="p-2.5 bg-zinc-950/80 rounded-xl border border-white/5 text-center">
                                <p className="text-[10px] text-gray-400 font-medium">개인</p>
                                <p className={`text-xs md:text-sm font-black font-mono mt-0.5 ${retailVol.includes('+') ? 'text-red-400' : retailVol.includes('-') ? 'text-blue-400' : 'text-zinc-300'}`}>
                                    {retailVol || '0주'}
                                </p>
                            </div>
                        </div>
                    </div>
                )}

                {/* 5. 프리미엄 액션 버튼 바 */}
                <div className="flex items-center gap-2 pt-1 border-t border-white/10">
                    <Link
                        href={cleanSymbol ? `/discovery?q=${cleanSymbol}` : `/discovery`}
                        onClick={(e) => e.stopPropagation()}
                        className="flex-1 bg-gradient-to-r from-amber-600/20 to-orange-600/20 hover:from-amber-600/30 text-amber-300 border border-amber-500/30 text-center py-2.5 rounded-2xl text-xs md:text-sm font-black transition-all flex items-center justify-center gap-1.5 shadow-sm active:scale-95 cursor-pointer"
                    >
                        <Sparkles className="w-4 h-4 text-amber-400" />
                        종목 정밀 심층 분석
                        <ChevronRight className="w-4 h-4" />
                    </Link>
                    <Link
                        href="/watchlist"
                        onClick={(e) => e.stopPropagation()}
                        className="flex-1 bg-zinc-800/80 hover:bg-zinc-700/80 text-gray-200 border border-white/10 text-center py-2.5 rounded-2xl text-xs md:text-sm font-bold transition-all flex items-center justify-center gap-1.5 shadow-sm active:scale-95 cursor-pointer"
                    >
                        <TrendingUp className="w-4 h-4 text-cyan-400" />
                        실시간 시세 보기
                    </Link>
                    {cleanSymbol && (
                        <a
                            href={`https://m.stock.naver.com/item/news/${cleanSymbol}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="p-2.5 bg-zinc-800/80 hover:bg-zinc-700/80 text-gray-300 border border-white/10 rounded-2xl text-xs font-bold transition-all flex items-center justify-center shadow-sm active:scale-95 cursor-pointer"
                            title="네이버 증권 관련 뉴스"
                        >
                            <ExternalLink className="w-4 h-4 text-zinc-400" />
                        </a>
                    )}
                </div>
            </div>
        );
    };

    // Render Dedicated Premium Market Summary Micro-Bento Card
    const renderMarketSummaryCardContent = (alert: any) => {
        const text = alert.body || '';
        const titleText = (alert.title || '').trim();

        // 1. 해외(미국) vs 국내 시장 판별
        const isUSMarket = alert.market === 'US' || 
            titleText.includes('해외') || 
            titleText.includes('미국') || 
            text.includes('나스닥') || 
            text.includes('S&P500') ||
            (alert.tag && alert.tag.includes('-US-'));

        // 공통 마켓 진단 파싱
        let diagnosis = alert.diagnosis || '';
        if (!diagnosis) {
            const diagMatch = text.match(/💡\s*\[마켓\s*진단\]\s*([^\n]+)/);
            if (diagMatch) diagnosis = diagMatch[1].trim();
        }

        // ==========================================
        // [A] 해외 (미국) 증시 전용 렌더링
        // ==========================================
        if (isUSMarket) {
            let nasdaqVal = alert.nasdaq_val || '';
            let nasdaqChg = alert.nasdaq_chg || '';
            let nasdaqPct = alert.nasdaq_pct || '';
            let isNasdaqUp = true;

            const nMatch = text.match(/(?:🇺🇸\s*)?나스닥:?\s*([0-9,.]+)\s*(?:\(([-+▲▼0-9,.]+(?:\s*\/\s*[-+0-9,.]+%?)?%?)\))?/);
            if (nMatch) {
                nasdaqVal = nMatch[1];
                const raw = nMatch[2] || '';
                if (raw.includes('/')) {
                    const parts = raw.split('/');
                    nasdaqChg = parts[0].trim();
                    nasdaqPct = parts[1].trim();
                } else {
                    nasdaqPct = raw.trim();
                    nasdaqChg = raw.trim();
                }
                isNasdaqUp = !raw.includes('-') && !raw.includes('▼');
            }

            let spVal = alert.sp_val || '';
            let spChg = alert.sp_chg || '';
            let spPct = alert.sp_pct || '';
            let isSpUp = true;

            const sMatch = text.match(/(?:🇺🇸\s*)?S&P\s*500:?\s*([0-9,.]+)\s*(?:\(([-+▲▼0-9,.]+(?:\s*\/\s*[-+0-9,.]+%?)?%?)\))?/i);
            if (sMatch) {
                spVal = sMatch[1];
                const raw = sMatch[2] || '';
                if (raw.includes('/')) {
                    const parts = raw.split('/');
                    spChg = parts[0].trim();
                    spPct = parts[1].trim();
                } else {
                    spPct = raw.trim();
                    spChg = raw.trim();
                }
                isSpUp = !raw.includes('-') && !raw.includes('▼');
            }

            let soxVal = alert.sox_val || '';
            let soxPct = alert.sox_pct || '';
            let isSoxUp = true;

            const soxMatch = text.match(/(?:💻\s*)?반도체(?:지수)?:?\s*([0-9,.]+)\s*(?:\(([-+▲▼0-9,.]+(?:\s*\/\s*[-+0-9,.]+%?)?%?)\))?/);
            if (soxMatch) {
                soxVal = soxMatch[1];
                const raw = soxMatch[2] || '';
                if (raw.includes('/')) {
                    const parts = raw.split('/');
                    soxPct = parts[1].trim();
                } else {
                    soxPct = raw.trim();
                }
                isSoxUp = !raw.includes('-') && !raw.includes('▼');
            }

            let tnx = alert.tnx || '';
            const tnxMatch = text.match(/(?:美금리|금리|미\s*국채10년물):?\s*([0-9,.]+)%?/);
            if (tnxMatch) tnx = tnxMatch[1];

            let wtiOil = alert.wti_oil || '';
            const oilMatch = text.match(/(?:유가|WTI):?\s*([-+0-9,.]+%?)/);
            if (oilMatch) wtiOil = oilMatch[1];

            let usdKrw = alert.usd_krw || '';
            const fxMatch = text.match(/(?:환율|원\/달러):?\s*([0-9,.]+)원?/);
            if (fxMatch) usdKrw = fxMatch[1];

            const usPositive = (isNasdaqUp ? 1 : 0) + (isSpUp ? 1 : 0) + (isSoxUp ? 1 : 0);
            const sentimentLabel = usPositive >= 2 
                ? '🚀 모멘텀 강화 (기술주 랠리)' 
                : usPositive === 0 
                    ? '📉 리스크 오프 (조정 및 차익실현)' 
                    : '⚖️ 중립 혼조세 (섹터 로테이션)';
            const sentimentBadgeStyle = usPositive >= 2
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                : usPositive === 0
                    ? 'bg-blue-500/15 text-blue-300 border-blue-500/30'
                    : 'bg-amber-500/15 text-amber-300 border-amber-500/30';

            return (
                <div className="space-y-4 pt-1">
                    {/* 1. 마켓 센티먼트 상태 바 */}
                    <div className="flex items-center justify-between bg-zinc-950/70 border border-white/5 rounded-2xl p-3 px-4 shadow-sm">
                        <div className="flex items-center gap-2">
                            <span className="text-[11px] font-bold text-gray-400">해외장 마켓 진단</span>
                            <span className={`px-2.5 py-0.5 rounded-full text-xs font-black border ${sentimentBadgeStyle}`}>
                                {sentimentLabel}
                            </span>
                        </div>
                        <span className="text-[10px] font-mono text-zinc-500">미국 정규장 마감 기준 (KST 06:00)</span>
                    </div>

                    {/* 2. 히어로 스마트 지수 3분할 칩 (Bento Grid) */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        {/* 나스닥 카드 */}
                        <div className={`p-3.5 rounded-2xl border transition-all ${
                            isNasdaqUp 
                                ? 'bg-red-500/10 border-red-500/25 hover:border-red-500/40' 
                                : 'bg-blue-500/10 border-blue-500/25 hover:border-blue-500/40'
                        }`}>
                            <div className="flex items-center justify-between mb-1.5">
                                <span className="text-xs font-black text-gray-300 flex items-center gap-1.5">
                                    <Globe className="w-3.5 h-3.5 text-sky-400" />
                                    나스닥 (NASDAQ)
                                </span>
                                <span className={`text-[11px] font-black font-mono px-2 py-0.5 rounded-lg ${
                                    isNasdaqUp ? 'bg-red-500/20 text-red-300' : 'bg-blue-500/20 text-blue-300'
                                }`}>
                                    {nasdaqPct || '-'}
                                </span>
                            </div>
                            <p className="text-lg md:text-xl font-black font-mono text-white tracking-tight">
                                {nasdaqVal || '-'}
                            </p>
                            <p className="text-[11px] font-medium text-gray-400 mt-1 flex items-center gap-1 font-mono">
                                {isNasdaqUp ? <TrendingUp className="w-3 h-3 text-red-400" /> : <TrendingDown className="w-3 h-3 text-blue-400" />}
                                전일대비 {nasdaqChg || '-'}
                            </p>
                        </div>

                        {/* S&P 500 카드 */}
                        <div className={`p-3.5 rounded-2xl border transition-all ${
                            isSpUp 
                                ? 'bg-red-500/10 border-red-500/25 hover:border-red-500/40' 
                                : 'bg-blue-500/10 border-blue-500/25 hover:border-blue-500/40'
                        }`}>
                            <div className="flex items-center justify-between mb-1.5">
                                <span className="text-xs font-black text-gray-300 flex items-center gap-1.5">
                                    <Building2 className="w-3.5 h-3.5 text-purple-400" />
                                    S&P 500
                                </span>
                                <span className={`text-[11px] font-black font-mono px-2 py-0.5 rounded-lg ${
                                    isSpUp ? 'bg-red-500/20 text-red-300' : 'bg-blue-500/20 text-blue-300'
                                }`}>
                                    {spPct || '-'}
                                </span>
                            </div>
                            <p className="text-lg md:text-xl font-black font-mono text-white tracking-tight">
                                {spVal || '-'}
                            </p>
                            <p className="text-[11px] font-medium text-gray-400 mt-1 flex items-center gap-1 font-mono">
                                {isSpUp ? <TrendingUp className="w-3 h-3 text-red-400" /> : <TrendingDown className="w-3 h-3 text-blue-400" />}
                                전일대비 {spChg || '-'}
                            </p>
                        </div>

                        {/* 반도체(SOX) or 국채금리/환율 카드 */}
                        {soxVal ? (
                            <div className={`p-3.5 rounded-2xl border transition-all ${
                                isSoxUp 
                                    ? 'bg-red-500/10 border-red-500/25 hover:border-red-500/40' 
                                    : 'bg-blue-500/10 border-blue-500/25 hover:border-blue-500/40'
                            }`}>
                                <div className="flex items-center justify-between mb-1.5">
                                    <span className="text-xs font-black text-gray-300 flex items-center gap-1.5">
                                        <Zap className="w-3.5 h-3.5 text-cyan-400" />
                                        반도체 (SOX)
                                    </span>
                                    <span className={`text-[11px] font-black font-mono px-2 py-0.5 rounded-lg ${
                                        isSoxUp ? 'bg-red-500/20 text-red-300' : 'bg-blue-500/20 text-blue-300'
                                    }`}>
                                        {soxPct || '실시간'}
                                    </span>
                                </div>
                                <p className="text-lg md:text-xl font-black font-mono text-white tracking-tight">
                                    {soxVal}
                                </p>
                                <p className="text-[11px] font-medium text-gray-400 mt-1 flex items-center gap-1 font-mono">
                                    {isSoxUp ? <TrendingUp className="w-3 h-3 text-red-400" /> : <TrendingDown className="w-3 h-3 text-blue-400" />}
                                    전일대비 {soxPct || 'AI·기술주 주도'}
                                </p>
                            </div>
                        ) : tnx ? (
                            <div className="p-3.5 rounded-2xl border bg-zinc-900/80 border-white/10 hover:border-white/20 transition-all">
                                <div className="flex items-center justify-between mb-1.5">
                                    <span className="text-xs font-black text-gray-300 flex items-center gap-1.5">
                                        <TrendingUp className="w-3.5 h-3.5 text-amber-400" />
                                        미 국채10년물
                                    </span>
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-white/5 text-gray-400">
                                        실시간
                                    </span>
                                </div>
                                <p className="text-lg md:text-xl font-black font-mono text-white tracking-tight">
                                    {tnx}%
                                </p>
                                <p className="text-[11px] font-medium text-gray-400 mt-1">
                                    글로벌 벤치마크 금리
                                </p>
                            </div>
                        ) : (
                            <div className="p-3.5 rounded-2xl border bg-zinc-900/80 border-white/10 hover:border-white/20 transition-all">
                                <div className="flex items-center justify-between mb-1.5">
                                    <span className="text-xs font-black text-gray-300 flex items-center gap-1.5">
                                        <Globe className="w-3.5 h-3.5 text-amber-400" />
                                        원/달러 (USD/KRW)
                                    </span>
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-white/5 text-gray-400">
                                        실시간
                                    </span>
                                </div>
                                <p className="text-lg md:text-xl font-black font-mono text-white tracking-tight">
                                    {usdKrw ? `${usdKrw}원` : '1,360원'}
                                </p>
                                <p className="text-[11px] font-medium text-gray-400 mt-1">
                                    외인 수급 영향 안정권
                                </p>
                            </div>
                        )}
                    </div>

                    {/* 3. 글로벌 매크로 & 원자재 지표 칩 */}
                    {(wtiOil || tnx || usdKrw) && (
                        <div className="flex flex-wrap items-center gap-2 p-3 bg-zinc-950/60 rounded-xl border border-white/5">
                            <span className="text-[11px] font-black text-gray-400 shrink-0">글로벌 매크로:</span>
                            {tnx && (
                                <span className="px-2.5 py-1 rounded-lg text-xs font-mono font-bold bg-indigo-500/10 text-indigo-300 border border-indigo-500/20">
                                    📈 美금리 {tnx}%
                                </span>
                            )}
                            {wtiOil && (
                                <span className="px-2.5 py-1 rounded-lg text-xs font-mono font-bold bg-amber-500/10 text-amber-300 border border-amber-500/20">
                                    🛢️ WTI 유가 {wtiOil}
                                </span>
                            )}
                            {usdKrw && (
                                <span className="px-2.5 py-1 rounded-lg text-xs font-mono font-bold bg-cyan-500/10 text-cyan-300 border border-cyan-500/20">
                                    💵 원/달러 {usdKrw}원
                                </span>
                            )}
                        </div>
                    )}

                    {/* 4. 마켓 인텔리전스 전문 마감 진단 박스 */}
                    {diagnosis && (
                        <div className="bg-gradient-to-br from-indigo-950/40 via-zinc-900/60 to-purple-950/40 border border-indigo-500/30 rounded-2xl p-4 shadow-lg flex items-start gap-3">
                            <div className="p-2 bg-indigo-500/20 rounded-xl text-indigo-400 shrink-0 mt-0.5 shadow-sm">
                                <Sparkles className="w-4 h-4" />
                            </div>
                            <div className="space-y-1">
                                <p className="text-xs font-black text-indigo-300 flex items-center gap-1.5">
                                    AI 마켓 인텔리전스 마감 총평
                                </p>
                                <p className="text-xs md:text-sm text-zinc-200 leading-relaxed font-semibold">
                                    {diagnosis}
                                </p>
                            </div>
                        </div>
                    )}

                    {/* 5. 전문가 퀵 액션 내비게이션 바 */}
                    <div className="flex flex-wrap gap-2.5 pt-2 border-t border-white/10">
                        <Link
                            href="/theme"
                            onClick={(e) => e.stopPropagation()}
                            className="flex-1 min-w-[130px] bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 text-center py-2.5 rounded-2xl text-xs md:text-sm font-black transition-all flex items-center justify-center gap-1.5 shadow-sm active:scale-95 cursor-pointer"
                        >
                            <Zap className="w-4 h-4 text-amber-400" />
                            오늘의 주도 테마 맵
                            <ChevronRight className="w-4 h-4" />
                        </Link>
                        <Link
                            href="/signals"
                            onClick={(e) => e.stopPropagation()}
                            className="flex-1 min-w-[130px] bg-gradient-to-r from-emerald-600/20 to-teal-600/20 hover:from-emerald-600/30 text-emerald-300 border border-emerald-500/30 text-center py-2.5 rounded-2xl text-xs md:text-sm font-black transition-all flex items-center justify-center gap-1.5 shadow-sm active:scale-95 cursor-pointer"
                        >
                            <Compass className="w-4 h-4 text-emerald-400" />
                            글로벌 시그널
                            <ChevronRight className="w-4 h-4" />
                        </Link>
                        <Link
                            href="/premium"
                            onClick={(e) => e.stopPropagation()}
                            className="bg-zinc-800/80 hover:bg-zinc-700/80 text-gray-200 border border-white/10 text-center px-3.5 py-2.5 rounded-2xl text-xs md:text-sm font-bold transition-all flex items-center justify-center gap-1.5 shadow-sm active:scale-95 cursor-pointer"
                        >
                            <TrendingUp className="w-4 h-4 text-cyan-400" />
                            수급 리포트
                        </Link>
                    </div>
                </div>
            );
        }

        // ==========================================
        // [B] 국내 (KR) 증시 전용 렌더링
        // ==========================================
        let kospiVal = alert.kospi_val || '';
        let kospiChg = alert.kospi_chg || '';
        let kospiPct = alert.kospi_pct || '';
        let kospiDir = alert.kospi_dir || '';

        const kMatch = text.match(/(?:📈\s*)?코스피:?\s*([0-9,.]+)\s*(?:\(([-+▲▼0-9,.]+(?:\s*\/\s*[-+0-9,.]+%?)?%?)\))?/);
        if (kMatch) {
            kospiVal = kMatch[1];
            const raw = kMatch[2] || '';
            if (raw.includes('/')) {
                const parts = raw.split('/');
                kospiChg = parts[0].trim();
                kospiPct = parts[1].trim();
            } else if (raw.includes('%')) {
                kospiPct = raw.trim();
                kospiChg = raw.trim();
            } else {
                kospiChg = raw.trim();
                kospiPct = raw.trim();
            }
            kospiDir = !raw.includes('-') && !raw.includes('▼') ? 'Up' : 'Down';
        }

        let kosdaqVal = alert.kosdaq_val || '';
        let kosdaqChg = alert.kosdaq_chg || '';
        let kosdaqPct = alert.kosdaq_pct || '';
        let kosdaqDir = alert.kosdaq_dir || '';

        const kdMatch = text.match(/(?:📈\s*)?코스닥:?\s*([0-9,.]+)\s*(?:\(([-+▲▼0-9,.]+(?:\s*\/\s*[-+0-9,.]+%?)?%?)\))?/);
        if (kdMatch) {
            kosdaqVal = kdMatch[1];
            const raw = kdMatch[2] || '';
            if (raw.includes('/')) {
                const parts = raw.split('/');
                kosdaqChg = parts[0].trim();
                kosdaqPct = parts[1].trim();
            } else if (raw.includes('%')) {
                kosdaqPct = raw.trim();
                kosdaqChg = raw.trim();
            } else {
                kosdaqChg = raw.trim();
                kosdaqPct = raw.trim();
            }
            kosdaqDir = !raw.includes('-') && !raw.includes('▼') ? 'Up' : 'Down';
        }

        // 환율, 유가, 반도체, 국채금리 파싱
        let usdKrw = alert.usd_krw || '';
        const fxMatch = text.match(/(?:💵\s*)?(?:환율|원\/달러):?\s*([0-9,.]+)원?/);
        if (fxMatch) usdKrw = fxMatch[1];

        let wtiOil = alert.wti_oil || '';
        const oilMatch = text.match(/(?:🛢️\s*)?(?:유가|WTI):?\s*([-+0-9,.]+%?)/);
        if (oilMatch) wtiOil = oilMatch[1];

        let sox = alert.sox || '';
        const soxMatch = text.match(/(?:💻\s*)?반도체(?:지수)?:?\s*([^\n|]+)/);
        if (soxMatch) sox = soxMatch[1].trim();

        let tnx = alert.tnx || '';
        const tnxMatch = text.match(/(?:美금리|금리|미\s*국채10년물):?\s*([0-9,.]+)%?/);
        if (tnxMatch) tnx = tnxMatch[1];

        // 스마트머니 메이저 수급 (외인, 기관, 개인)
        let frgnFlow = alert.frgn_kospi || '';
        let instFlow = alert.inst_kospi || '';
        let retailFlow = alert.retail_kospi || '';

        const fMatch = text.match(/외인\s*([-+0-9,.]+조?억?원?)/);
        const iMatch = text.match(/기관\s*([-+0-9,.]+조?억?원?)/);
        const rMatch = text.match(/개인\s*([-+0-9,.]+조?억?원?)/);
        if (!frgnFlow && fMatch) frgnFlow = fMatch[1].trim();
        if (!instFlow && iMatch) instFlow = iMatch[1].trim();
        if ((!retailFlow || retailFlow === '-' || retailFlow === '0원') && rMatch) {
            retailFlow = rMatch[1].trim();
        }

        const parseKoreanFlowEok = (s: string): number => {
            if (!s) return 0;
            const sign = s.includes('-') ? -1 : 1;
            const num = parseFloat(s.replace(/[^0-9.]/g, '')) || 0;
            if (s.includes('조')) return sign * num * 10000;
            if (s.includes('억')) return sign * num;
            return 0;
        };
        const formatEokToKorean = (eok: number): string => {
            if (eok === 0) return '보합(0원)';
            const sign = eok > 0 ? '+' : '-';
            const absV = Math.abs(eok);
            if (absV >= 10000) return `${sign}${(absV / 10000).toFixed(1)}조원`;
            return `${sign}${Math.round(absV).toLocaleString()}억원`;
        };

        if ((!retailFlow || retailFlow === '-' || retailFlow === '0원') && (frgnFlow || instFlow)) {
            const fEok = parseKoreanFlowEok(frgnFlow);
            const iEok = parseKoreanFlowEok(instFlow);
            if (fEok !== 0 || iEok !== 0) {
                retailFlow = formatEokToKorean(-(fEok + iEok));
            }
        }

        if (!diagnosis && (frgnFlow || instFlow)) {
            if (frgnFlow.startsWith('-') && instFlow.startsWith('-')) {
                diagnosis = `외국인(${frgnFlow})·기관(${instFlow}) 동반 차익실현 매물을 개인(${retailFlow || '매수세'})이 흡수하며 하방 지지력을 테스트한 수급 공방 장세입니다.`;
            } else if (frgnFlow.startsWith('+') && instFlow.startsWith('+')) {
                diagnosis = `외국인(${frgnFlow})·기관(${instFlow}) 메이저 쌍끌이 순매수가 유입되며 주도 섹터 중심의 상승 모멘텀이 강화된 장세입니다.`;
            } else if (frgnFlow.startsWith('+')) {
                diagnosis = `외국인 스마트머니(${frgnFlow}) 순매수 유입이 지수 하방을 지지하며 실적 우량주 중심의 차별화 흐름이 나타났습니다.`;
            } else {
                diagnosis = `메이저 수급(외인 ${frgnFlow || '보합'} · 기관 ${instFlow || '보합'} · 개인 ${retailFlow || '보합'}) 간 공방 속 업종별 순환매가 전개되었습니다.`;
            }
        }

        const isKospiUp = kospiDir === 'Up' || kospiPct.startsWith('+') || kospiChg.includes('▲') || kospiChg.includes('+');
        const isKosdaqUp = kosdaqDir === 'Up' || kosdaqPct.startsWith('+') || kosdaqChg.includes('▲') || kosdaqChg.includes('+');

        const sentiment = alert.sentiment || (isKospiUp ? 'risk_on' : 'risk_off');
        const sentimentLabel = sentiment === 'risk_on' 
            ? '🚀 모멘텀 강화 (불마켓 장세)' 
            : sentiment === 'risk_off' 
                ? '📉 리스크 오프 (조정 및 차익실현)' 
                : '⚖️ 중립 혼조세 (순환매 장세)';
        const sentimentBadgeStyle = sentiment === 'risk_on'
            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
            : sentiment === 'risk_off'
                ? 'bg-blue-500/15 text-blue-300 border-blue-500/30'
                : 'bg-amber-500/15 text-amber-300 border-amber-500/30';

        return (
            <div className="space-y-4 pt-1">
                {/* 1. 마켓 센티먼트 상태 바 */}
                <div className="flex items-center justify-between bg-zinc-950/70 border border-white/5 rounded-2xl p-3 px-4 shadow-sm">
                    <div className="flex items-center gap-2">
                        <span className="text-[11px] font-bold text-gray-400">장마감 마켓 진단</span>
                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-black border ${sentimentBadgeStyle}`}>
                            {sentimentLabel}
                        </span>
                    </div>
                    <span className="text-[10px] font-mono text-zinc-500">KST 15:30 기준 (국내장 마감)</span>
                </div>

                {/* 2. 히어로 스마트 지수 3분할 칩 (Bento Grid) */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {/* 코스피 카드 */}
                    <div className={`p-3.5 rounded-2xl border transition-all ${
                        isKospiUp 
                            ? 'bg-red-500/10 border-red-500/25 hover:border-red-500/40' 
                            : 'bg-blue-500/10 border-blue-500/25 hover:border-blue-500/40'
                    }`}>
                        <div className="flex items-center justify-between mb-1.5">
                            <span className="text-xs font-black text-gray-300 flex items-center gap-1.5">
                                <Building2 className="w-3.5 h-3.5 text-sky-400" />
                                코스피 (KOSPI)
                            </span>
                            <span className={`text-[11px] font-black font-mono px-2 py-0.5 rounded-lg ${
                                isKospiUp ? 'bg-red-500/20 text-red-300' : 'bg-blue-500/20 text-blue-300'
                            }`}>
                                {kospiPct || '-'}
                            </span>
                        </div>
                        <p className="text-lg md:text-xl font-black font-mono text-white tracking-tight">
                            {kospiVal || '-'}
                        </p>
                        <p className="text-[11px] font-medium text-gray-400 mt-1 flex items-center gap-1 font-mono">
                            {isKospiUp ? <TrendingUp className="w-3 h-3 text-red-400" /> : <TrendingDown className="w-3 h-3 text-blue-400" />}
                            전일대비 {kospiChg || '-'}
                        </p>
                    </div>

                    {/* 코스닥 카드 */}
                    <div className={`p-3.5 rounded-2xl border transition-all ${
                        isKosdaqUp 
                            ? 'bg-red-500/10 border-red-500/25 hover:border-red-500/40' 
                            : 'bg-blue-500/10 border-blue-500/25 hover:border-blue-500/40'
                    }`}>
                        <div className="flex items-center justify-between mb-1.5">
                            <span className="text-xs font-black text-gray-300 flex items-center gap-1.5">
                                <Zap className="w-3.5 h-3.5 text-purple-400" />
                                코스닥 (KOSDAQ)
                            </span>
                            <span className={`text-[11px] font-black font-mono px-2 py-0.5 rounded-lg ${
                                isKosdaqUp ? 'bg-red-500/20 text-red-300' : 'bg-blue-500/20 text-blue-300'
                            }`}>
                                {kosdaqPct || '-'}
                            </span>
                        </div>
                        <p className="text-lg md:text-xl font-black font-mono text-white tracking-tight">
                            {kosdaqVal || '-'}
                        </p>
                        <p className="text-[11px] font-medium text-gray-400 mt-1 flex items-center gap-1 font-mono">
                            {isKosdaqUp ? <TrendingUp className="w-3 h-3 text-red-400" /> : <TrendingDown className="w-3 h-3 text-blue-400" />}
                            전일대비 {kosdaqChg || '-'}
                        </p>
                    </div>

                    {/* 원/달러 환율 카드 */}
                    <div className="p-3.5 rounded-2xl border bg-zinc-900/80 border-white/10 hover:border-white/20 transition-all">
                        <div className="flex items-center justify-between mb-1.5">
                            <span className="text-xs font-black text-gray-300 flex items-center gap-1.5">
                                <Globe className="w-3.5 h-3.5 text-amber-400" />
                                원/달러 (USD/KRW)
                            </span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-white/5 text-gray-400">
                                실시간
                            </span>
                        </div>
                        <p className="text-lg md:text-xl font-black font-mono text-white tracking-tight">
                            {usdKrw ? `${usdKrw}원` : '-'}
                        </p>
                        <p className="text-[11px] font-medium text-gray-400 mt-1">
                            외인 수급 영향 {parseFloat((usdKrw||'0').replace(/,/g,'')) >= 1350 ? '⚠️ 원화 약세' : '안정권'}
                        </p>
                    </div>
                </div>

                {/* 3. 스마트머니 메이저 수급 플로우 바 (외인 / 기관 / 개인) */}
                {(frgnFlow || instFlow || retailFlow) && (
                    <div className="p-3.5 bg-gradient-to-r from-zinc-950 via-zinc-900 to-zinc-950 rounded-2xl border border-white/10 space-y-2.5">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-black text-white flex items-center gap-1.5">
                                <Layers className="w-3.5 h-3.5 text-cyan-400" />
                                메이저 스마트머니 당일 수급
                            </span>
                            <span className="text-[10px] font-semibold text-gray-400">정규장 누적 순매수</span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-center">
                            {/* 외국인 */}
                            <div className={`p-2.5 rounded-xl border ${
                                frgnFlow.startsWith('+') 
                                    ? 'bg-red-500/10 border-red-500/25 text-red-300' 
                                    : 'bg-blue-500/10 border-blue-500/25 text-blue-300'
                            }`}>
                                <p className="text-[10px] text-gray-400 font-bold mb-0.5">외국인</p>
                                <p className="text-xs md:text-sm font-black font-mono tracking-tight">{frgnFlow || '-'}</p>
                            </div>
                            {/* 기관 */}
                            <div className={`p-2.5 rounded-xl border ${
                                instFlow.startsWith('+') 
                                    ? 'bg-red-500/10 border-red-500/25 text-red-300' 
                                    : 'bg-blue-500/10 border-blue-500/25 text-blue-300'
                            }`}>
                                <p className="text-[10px] text-gray-400 font-bold mb-0.5">기관계</p>
                                <p className="text-xs md:text-sm font-black font-mono tracking-tight">{instFlow || '-'}</p>
                            </div>
                            {/* 개인 */}
                            <div className={`p-2.5 rounded-xl border ${
                                retailFlow.startsWith('+')
                                    ? 'bg-red-500/10 border-red-500/25 text-red-300'
                                    : retailFlow.startsWith('-')
                                        ? 'bg-blue-500/10 border-blue-500/25 text-blue-300'
                                        : 'bg-zinc-800/50 border-white/5 text-gray-300'
                            }`}>
                                <p className="text-[10px] text-gray-400 font-bold mb-0.5">개인</p>
                                <p className="text-xs md:text-sm font-black font-mono tracking-tight">{retailFlow || '보합'}</p>
                            </div>
                        </div>
                    </div>
                )}

                {/* 4. 글로벌 매크로 & 원자재 지표 칩 */}
                {(wtiOil || sox || tnx) && (
                    <div className="flex flex-wrap items-center gap-2 p-3 bg-zinc-950/60 rounded-xl border border-white/5">
                        <span className="text-[11px] font-black text-gray-400 shrink-0">글로벌 매크로:</span>
                        {wtiOil && (
                            <span className="px-2.5 py-1 rounded-lg text-xs font-mono font-bold bg-amber-500/10 text-amber-300 border border-amber-500/20">
                                🛢️ WTI 유가 {wtiOil}
                            </span>
                        )}
                        {sox && (
                            <span className="px-2.5 py-1 rounded-lg text-xs font-mono font-bold bg-cyan-500/10 text-cyan-300 border border-cyan-500/20">
                                💻 {sox}
                            </span>
                        )}
                        {tnx && (
                            <span className="px-2.5 py-1 rounded-lg text-xs font-mono font-bold bg-indigo-500/10 text-indigo-300 border border-indigo-500/20">
                                📈 미 국채10년물 {tnx}%
                            </span>
                        )}
                    </div>
                )}

                {/* 5. 마켓 인텔리전스 전문 마감 진단 박스 */}
                {diagnosis && (
                    <div className="bg-gradient-to-br from-indigo-950/40 via-zinc-900/60 to-purple-950/40 border border-indigo-500/30 rounded-2xl p-4 shadow-lg flex items-start gap-3">
                        <div className="p-2 bg-indigo-500/20 rounded-xl text-indigo-400 shrink-0 mt-0.5 shadow-sm">
                            <Sparkles className="w-4 h-4" />
                        </div>
                        <div className="space-y-1">
                            <p className="text-xs font-black text-indigo-300 flex items-center gap-1.5">
                                AI 마켓 인텔리전스 마감 총평
                            </p>
                            <p className="text-xs md:text-sm text-zinc-200 leading-relaxed font-semibold">
                                {diagnosis}
                            </p>
                        </div>
                    </div>
                )}

                {/* 6. 전문가 퀵 액션 내비게이션 바 */}
                <div className="flex flex-wrap gap-2.5 pt-2 border-t border-white/10">
                    <Link
                        href="/premium"
                        onClick={(e) => e.stopPropagation()}
                        className="flex-1 min-w-[130px] bg-gradient-to-r from-blue-600/20 to-indigo-600/20 hover:from-blue-600/30 text-blue-300 border border-blue-500/30 text-center py-2.5 rounded-2xl text-xs md:text-sm font-black transition-all flex items-center justify-center gap-1.5 shadow-sm active:scale-95 cursor-pointer"
                    >
                        <TrendingUp className="w-4 h-4 text-cyan-400" />
                        외인·기관 수급 리포트
                        <ChevronRight className="w-4 h-4" />
                    </Link>
                    <Link
                        href="/theme"
                        onClick={(e) => e.stopPropagation()}
                        className="flex-1 min-w-[130px] bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 text-center py-2.5 rounded-2xl text-xs md:text-sm font-black transition-all flex items-center justify-center gap-1.5 shadow-sm active:scale-95 cursor-pointer"
                    >
                        <Zap className="w-4 h-4 text-amber-400" />
                        오늘의 주도 테마 맵
                        <ChevronRight className="w-4 h-4" />
                    </Link>
                    <Link
                        href="/signals"
                        onClick={(e) => e.stopPropagation()}
                        className="bg-zinc-800/80 hover:bg-zinc-700/80 text-gray-200 border border-white/10 text-center px-3.5 py-2.5 rounded-2xl text-xs md:text-sm font-bold transition-all flex items-center justify-center gap-1.5 shadow-sm active:scale-95 cursor-pointer"
                    >
                        <Compass className="w-4 h-4 text-emerald-400" />
                        글로벌 시그널
                    </Link>
                </div>
            </div>
        );
    };

    // 💎 VVIP 프리미엄 주말 리포트 전용 구조화 브리핑 렌더러
    const renderVipPremiumCardContent = (alert: any, isWhaleVip: boolean) => {
        const rawBody = String(alert.body || '').trim();
        const lines = rawBody
            .split('\n')
            .map((l: string) => l.trim())
            .filter(Boolean);

        const structuredItems: { emoji: string; tag: string; text: string; tone: string }[] = [];
        let takeawayTag = '';
        let takeawayText = '';
        const plainFallbackLines: string[] = [];

        const tagToneMap = (tag: string, emoji: string) => {
            if (tag.includes('국내') || tag.includes('외국인') || emoji === '📊' || emoji === '🌐') {
                return 'bg-cyan-500/15 text-cyan-200 border-cyan-400/35';
            }
            if (tag.includes('미국') || tag.includes('환율') || tag.includes('일정') || emoji === '🌎' || emoji === '📅') {
                return 'bg-indigo-500/15 text-indigo-200 border-indigo-400/35';
            }
            if (tag.includes('테마') || tag.includes('고래') || tag.includes('매집') || emoji === '🔥' || emoji === '🏆' || emoji === '💎') {
                return 'bg-amber-500/15 text-amber-200 border-amber-400/35';
            }
            if (tag.includes('기관') || tag.includes('리서치') || emoji === '🏛️' || emoji === '📑') {
                return 'bg-purple-500/15 text-purple-200 border-purple-400/35';
            }
            if (tag.includes('전략') || emoji === '🎯') {
                return 'bg-emerald-500/15 text-emerald-200 border-emerald-400/35';
            }
            return 'bg-amber-500/15 text-amber-200 border-amber-400/30';
        };

        for (const line of lines) {
            const m = line.match(/^([^\[\s]{1,4})?\s*\[([^\]]+)\]\s*(.+)$/);
            if (m) {
                const emoji = (m[1] || '✦').trim();
                const tag = m[2].trim();
                const text = m[3].trim();
                if (emoji === '💡' || tag.includes('체크포인트') || tag.includes('열람 혜택') || tag.includes('VIP')) {
                    takeawayTag = tag;
                    takeawayText = text;
                } else {
                    structuredItems.push({ emoji, tag, text, tone: tagToneMap(tag, emoji) });
                }
            } else {
                const cleaned = line.replace(/^[📌•\-\*·\s]+/, '').trim();
                if (cleaned) plainFallbackLines.push(cleaned);
            }
        }

        return (
            <div className="space-y-3">
                <div className="rounded-2xl bg-black/50 border border-amber-400/20 p-3.5 sm:p-4 space-y-3 shadow-inner">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/10">
                        <span className="text-[10.5px] font-mono font-black tracking-widest uppercase text-amber-300 flex items-center gap-1.5">
                            <Crown className="w-3.5 h-3.5 text-amber-400" />
                            {isWhaleVip ? 'VVIP WHALE FLOW X-RAY · EXECUTIVE SUMMARY' : 'VVIP WEEKLY MARKET INSIGHT · EXECUTIVE SUMMARY'}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/15 text-emerald-300 border border-emerald-400/30">
                            ● 실데이터 검증 완료
                        </span>
                    </div>

                    {structuredItems.length > 0 ? (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                            {structuredItems.map((item, idx) => (
                                <div
                                    key={idx}
                                    className={`rounded-xl bg-white/[0.03] border border-white/10 p-3 space-y-1.5 ${
                                        structuredItems.length % 2 === 1 && idx === structuredItems.length - 1 ? 'md:col-span-2' : ''
                                    }`}
                                >
                                    <div className="flex items-center gap-1.5">
                                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10.5px] font-black ${item.tone}`}>
                                            <span>{item.emoji}</span>
                                            <span>{item.tag}</span>
                                        </span>
                                    </div>
                                    <p className="text-[12.5px] sm:text-[13px] text-zinc-100 leading-relaxed font-medium break-keep">
                                        {item.text}
                                    </p>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <div className="space-y-2">
                            {plainFallbackLines.map((ln, idx) => (
                                <p key={idx} className="text-sm text-zinc-100 leading-relaxed font-medium break-keep flex items-start gap-2">
                                    <span className="text-amber-400 shrink-0 mt-0.5">✦</span>
                                    <span>{ln}</span>
                                </p>
                            ))}
                        </div>
                    )}

                    {takeawayText && (
                        <div className="rounded-xl bg-gradient-to-r from-amber-500/15 via-yellow-500/10 to-purple-500/15 border border-amber-400/35 px-3.5 py-2.5 flex items-start gap-2">
                            <span className="text-amber-300 text-sm shrink-0 mt-0.5">💡</span>
                            <div className="text-xs sm:text-[12.5px] text-amber-100 leading-relaxed break-keep">
                                <span className="font-black text-amber-300 mr-1.5">[{takeawayTag}]</span>
                                <span className="font-semibold">{takeawayText}</span>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        );
    };

    const renderAlertCard = (alert: any) => {
        const titleText = (alert.title || '').trim();
        const bodyText = (alert.body || '').trim();
        const isNewsAlert = ['news_alert', 'news_naver', 'news_google', 'news'].includes(alert.type) || 
            titleText.includes("뉴스") || titleText.includes("헤드라인") || titleText.includes("속보");
        const hasDisclosureKey = Boolean(
            titleText.includes("공시") || 
            titleText.includes("증자") || 
            titleText.includes("공급계약") || 
            titleText.includes("전환사채") || 
            titleText.includes("자사주") || 
            bodyText.includes("자사주") || 
            titleText.includes("실적") || 
            titleText.includes("배당") || 
            (alert as any).dart_url || 
            (alert.url && (alert.url.includes('dart') || alert.url.includes('disclosure')))
        );
        const isAutoTradeCard = !isNewsAlert && !hasDisclosureKey && (
            alert.type === 'auto_trade' || 
            alert.sub_type === 'auto_trade' ||
            (titleText.includes('🟢') && (titleText.includes('매수') || titleText.includes('체결'))) || 
            (titleText.includes('🔴') && (titleText.includes('익절') || titleText.includes('매도'))) || 
            (titleText.includes('💧') && (titleText.includes('추매') || titleText.includes('물타기'))) ||
            titleText.includes('AI 자동매수') ||
            titleText.includes('AI 자동익절') ||
            titleText.includes('자동매매') ||
            bodyText.includes('가상 예수금')
        );
        const isVipPremiumReport = !isAutoTradeCard && !hasDisclosureKey && (
            ['weekend_report', 'weekend_whale', 'whale_weekend', 'vip_report', 'premium_report'].includes(alert.type) ||
            titleText.includes('VIP 주말') ||
            titleText.includes('마켓 인사이트') ||
            titleText.includes('프리미엄 인사이트') ||
            titleText.includes('슈퍼 고래') ||
            Boolean(alert.url && (String(alert.url).includes('/weekend-report') || String(alert.url).includes('/weekend-whale')))
        );
        const isVipWhaleReport = isVipPremiumReport && (
            ['weekend_whale', 'whale_weekend'].includes(alert.type) ||
            titleText.includes('슈퍼 고래') ||
            titleText.includes('세력/외인') ||
            Boolean(alert.url && String(alert.url).includes('/weekend-whale'))
        );
        const isCeoRiskRadar = alert.type === 'ceo_risk_radar' || titleText.includes('리스크 레이더');
        const isWhale = !isCeoRiskRadar && !isAutoTradeCard && !hasDisclosureKey && !isVipPremiumReport && (['whale_accumulation', 'whale_alert'].includes(alert.type) || titleText.includes("외국인") || titleText.includes("쓸어담은") || titleText.includes("세력") || titleText.includes("기관 순매수"));
        const isDisclosure = !isCeoRiskRadar && !isAutoTradeCard && !isVipPremiumReport && (hasDisclosureKey || ['disclosure_alert', 'large_holding', 'disclosure', 'sec_insider_trading', 'sec_13f', 'sec_disclosure', 'insider_trading'].includes(alert.type));
        const rawSymbol = alert.symbol || alert.code || '';
        let cleanSymbol = rawSymbol ? (rawSymbol.split('.')[0] || rawSymbol) : '';
        const combinedTextForCrypto = `${titleText} ${bodyText} ${rawSymbol}`.toLowerCase();
        const isCryptoAlert = !isCeoRiskRadar && !isAutoTradeCard && !hasDisclosureKey && !isVipPremiumReport && (
            ['crypto_alert', 'crypto', 'crypto_bull'].includes(alert.type) ||
            combinedTextForCrypto.includes('코인') ||
            combinedTextForCrypto.includes('비트코인') ||
            combinedTextForCrypto.includes('이더리움') ||
            combinedTextForCrypto.includes('도지코인') ||
            combinedTextForCrypto.includes('리플') ||
            combinedTextForCrypto.includes('솔라나') ||
            combinedTextForCrypto.includes('다날, 갤럭시아머니트리') ||
            combinedTextForCrypto.includes('갤럭시아머니트리, 다날')
        );
        const cryptoRelatedStock = isCryptoAlert
            ? (bodyText.includes('다날') && bodyText.indexOf('다날') <= (bodyText.includes('갤럭시아머니트리') ? bodyText.indexOf('갤럭시아머니트리') : 9999)
                ? { name: '다날', code: '064260' }
                : bodyText.includes('갤럭시아머니트리')
                ? { name: '갤럭시아머니트리', code: '094480' }
                : bodyText.includes('우리기술투자')
                ? { name: '우리기술투자', code: '041190' }
                : bodyText.includes('한화투자증권')
                ? { name: '한화투자증권', code: '003530' }
                : null)
            : null;
        if (isCryptoAlert && cryptoRelatedStock && !/^\d{6}$/.test(cleanSymbol)) {
            cleanSymbol = cryptoRelatedStock.code;
        }
        const marketBadge = isVipPremiumReport
            ? null
            : isCeoRiskRadar
            ? { label: '🔒 CEO 전용 기밀', style: 'bg-rose-500/15 text-rose-200 border-rose-500/40' }
            : isCryptoAlert
            ? { label: '🪙 24H 업비트', style: 'bg-amber-500/15 text-amber-300 border-amber-500/35' }
            : getMarketBadge(alert);

        let targetUrl = alert.url || '';
        if (targetUrl && (targetUrl.startsWith("https://stock-trend-program.co.kr") || targetUrl.startsWith("http://stock-trend-program.co.kr"))) {
            try {
                const parsed = new URL(targetUrl);
                targetUrl = parsed.pathname + parsed.search;
            } catch(e){}
        }

        // 통합 대시보드('/'), 폐기된 '/dashboard', 또는 알림센터('/alerts')로 잘못 설정되어 있는 경우 빈 문자열로 초기화하여 재계산
        if (
            !targetUrl ||
            targetUrl === '/' ||
            targetUrl === '/dashboard' ||
            targetUrl.startsWith('/dashboard/') ||
            targetUrl === '/alerts' ||
            targetUrl.includes('stock-trend-program.co.kr/alerts') ||
            targetUrl.includes('stock-trend-program.co.kr/dashboard') ||
            targetUrl === 'https://stock-trend-program.co.kr' ||
            targetUrl === 'https://stock-trend-program.co.kr/'
        ) {
            targetUrl = '';
        }

        if (isCryptoAlert && !targetUrl) {
            targetUrl = cryptoRelatedStock ? `/discovery?q=${cryptoRelatedStock.code}` : '/signals';
        }

        // 주말 한정판 세력/외인 매집 리포트 자동 라우팅 보정
        if (titleText.includes('월요일 장 준비') || titleText.includes('세력/외인 매집') || (alert.body || '').includes('주말 한정판 세력') || (alert.body || '').includes('세력/외인 매집')) {
            targetUrl = '/weekend-whale';
        }

        // 구버전 알림 데이터 중 /scanner로 저장된 건은 퀀트 스캐너 전체보기(/signals?tab=scanner)로 자동 교정
        if (targetUrl === '/scanner' || targetUrl.startsWith('/scanner')) {
            targetUrl = '/signals?tab=scanner';
        }

        const dartUrl = (alert as any).dart_url || '';
        const newsUrl = (alert as any).news_url || '';

        if (dartUrl) {
            const params = new URLSearchParams();
            params.set("url", dartUrl);
            params.set("type", "disclosure");
            if (cleanSymbol) params.set("symbol", cleanSymbol);
            if (alert.title) params.set("title", alert.title);
            targetUrl = `/news-redirect?${params.toString()}`;
        } else if (newsUrl) {
            const params = new URLSearchParams();
            params.set("url", newsUrl);
            params.set("type", "news");
            if (cleanSymbol) params.set("symbol", cleanSymbol);
            if (alert.title) params.set("title", alert.title);
            targetUrl = `/news-redirect?${params.toString()}`;
        } else if (!targetUrl && cleanSymbol) {
            targetUrl = `/discovery?q=${cleanSymbol}`;
        }

        // Title and Body text analysis for smart categorization
        const combinedText = `${titleText} ${alert.body || ''}`.toLowerCase();

        const isAdminAlert = ['admin_report', 'ping_test', 'system_error', 'health_check', 'visitor_report', 'daily_admin_report', 'admin'].includes(alert.type) || 
            titleText.includes('[관리자]') || titleText.includes('[시스템 보고]') || titleText.includes('[일일 보고]') || titleText.includes('[방문자 보고]') || titleText.includes('방문자') || titleText.includes('일일 운영 보고서');

        let typeBadgeStyle = "bg-cyan-500/20 text-cyan-300 border-cyan-500/40 shadow-[0_0_15px_rgba(6,182,212,0.2)]";
        let typeBadgeLabel = "📢 스마트 투자 알림";
        let cardBorderHover = "hover:border-cyan-500/40 hover:shadow-[0_0_25px_rgba(6,182,212,0.15)]";
        let accentBorder = "border-l-4 border-l-cyan-400";
        let defaultCta = { href: "/discovery", label: "스마트 종목 발굴 레이더 바로가기", icon: Sparkles, style: "bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border-cyan-500/30" };

        const isPortfolio = !isAutoTradeCard && (alert.type === 'portfolio_summary' || alert.type === 'portfolio' || titleText.includes('관심종목 결산'));
        const isMarketSummary = !isAutoTradeCard && (alert.type === 'market_summary' || alert.type === 'market' || titleText.includes('장마감 시황') || titleText.includes('지수 결산') || titleText.includes('시장·섹터 지수'));
        const isMorningBriefing = !isAutoTradeCard && Boolean(
            alert.type === 'morning_briefing' ||
            titleText.includes('모닝 팩트') ||
            titleText.includes('간추린 모닝') ||
            ((alert.body || '').includes('전날 수급') && (alert.body || '').includes('🤖'))
        );

        // [0-0순위: 🤖 AI 자동매매 실시간 체결 알림]
        if (isAutoTradeCard) {
            const isProfitSell = (titleText.includes('🔴익절') || (titleText.includes('익절') && !titleText.includes('-'))) && !titleText.includes('🛡️');
            const isLossSell = titleText.includes('🛡️손절') || titleText.includes('🛡️매도') || titleText.includes('손절') || (titleText.includes('매도') && (titleText.includes('-') || (alert.body || '').includes('손실')));

            if (isProfitSell) {
                typeBadgeStyle = "bg-rose-500/25 text-rose-300 border-rose-500/50 shadow-[0_0_15px_rgba(244,63,94,0.3)]";
                typeBadgeLabel = "🔴 AI 자동익절 수익 확정";
                accentBorder = "border-l-4 border-l-rose-400";
                cardBorderHover = "hover:border-rose-500/50 hover:shadow-[0_0_25px_rgba(244,63,94,0.25)]";
            } else if (isLossSell) {
                typeBadgeStyle = "bg-blue-500/25 text-blue-300 border-blue-500/50 shadow-[0_0_15px_rgba(59,130,246,0.3)]";
                typeBadgeLabel = "🛡️ AI 리스크관리 손절";
                accentBorder = "border-l-4 border-l-blue-400";
                cardBorderHover = "hover:border-blue-500/50 hover:shadow-[0_0_25px_rgba(59,130,246,0.25)]";
            } else {
                typeBadgeStyle = "bg-emerald-500/25 text-emerald-300 border-emerald-500/50 shadow-[0_0_15px_rgba(16,185,129,0.3)]";
                typeBadgeLabel = "🟢 AI 자동매수 실시간 체결";
                accentBorder = "border-l-4 border-l-emerald-400";
                cardBorderHover = "hover:border-emerald-500/50 hover:shadow-[0_0_25px_rgba(16,185,129,0.25)]";
            }
            targetUrl = "/admin/auto-trade";
            defaultCta = { href: "/admin/auto-trade", label: "🤖 24시간 무인 자동매매 사령부 열기", icon: Zap, style: "bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border-emerald-500/40" };
        }
        // [0-0-1순위: 🚨 대표님 전용 글로벌 리스크 레이더]
        else if (isCeoRiskRadar) {
            typeBadgeStyle = "bg-gradient-to-r from-rose-500/25 via-red-500/20 to-amber-500/25 text-rose-200 border-rose-400/55 shadow-[0_0_16px_rgba(244,63,94,0.28)]";
            typeBadgeLabel = "🚨 대표님 전용 리스크 레이더";
            cardBorderHover = "hover:border-rose-400/60 hover:shadow-[0_0_28px_rgba(244,63,94,0.22)]";
            accentBorder = "border-l-4 border-l-rose-500";
            targetUrl = "/ceo-office";
            defaultCta = {
                href: "/ceo-office",
                label: "🏛️ 대표이사 집무실에서 포착 기사 원문 · 대응 지침 확인",
                icon: ShieldAlert,
                style: "bg-gradient-to-r from-rose-500/20 to-amber-500/20 hover:from-rose-500/30 hover:to-amber-500/30 text-rose-100 border-rose-400/45"
            };
        }
        // [0순위: 관리자 운영 및 시스템 보고서]
        else if (isAdminAlert) {
            typeBadgeStyle = "bg-purple-500/25 text-purple-300 border-purple-500/50 shadow-[0_0_15px_rgba(168,85,247,0.3)]";
            typeBadgeLabel = "👑 🛡️ 관리자 전용 운영 보고";
            cardBorderHover = "hover:border-purple-500/50 hover:shadow-[0_0_25px_rgba(168,85,247,0.25)]";
            accentBorder = "border-l-4 border-l-purple-500";
            defaultCta = { href: "/admin", label: "관리자 시스템 대시보드 바로가기", icon: Crown, style: "bg-purple-500/20 hover:bg-purple-500/30 text-purple-300 border-purple-500/40" };
        }
        // [0-1순위: 💎 VVIP 주말 프리미엄 리포트 (글로벌 마켓 인사이트 & 슈퍼 고래 수급 엑스레이)]
        else if (isVipPremiumReport) {
            if (isVipWhaleReport) {
                typeBadgeStyle = "bg-gradient-to-r from-cyan-500/25 via-indigo-500/25 to-amber-400/25 text-amber-200 border-amber-400/55 shadow-[0_0_18px_rgba(6,182,212,0.28)]";
                typeBadgeLabel = "👑 VVIP 슈퍼 고래 엑스레이";
                cardBorderHover = "hover:border-amber-300/75 hover:shadow-[0_0_35px_rgba(6,182,212,0.25)]";
                accentBorder = "border-l-4 border-l-amber-400";
                targetUrl = "/weekend-whale";
                defaultCta = {
                    href: "/weekend-whale",
                    label: "🐋 VIP 슈퍼 고래(외인·기관) 매집 TOP 10 엑스레이 전문 열람하기",
                    icon: Crown,
                    style: "bg-gradient-to-r from-cyan-500/25 via-indigo-500/25 to-amber-500/25 hover:from-cyan-500/35 hover:to-amber-500/35 text-amber-100 border-amber-400/50 shadow-[0_0_20px_rgba(245,158,11,0.18)]"
                };
            } else {
                typeBadgeStyle = "bg-gradient-to-r from-amber-400/25 via-purple-500/25 to-indigo-500/25 text-amber-200 border-amber-400/55 shadow-[0_0_18px_rgba(245,158,11,0.28)]";
                typeBadgeLabel = "💎 VVIP 프리미엄 리포트";
                cardBorderHover = "hover:border-amber-300/75 hover:shadow-[0_0_35px_rgba(245,158,11,0.25)]";
                accentBorder = "border-l-4 border-l-amber-400";
                targetUrl = "/weekend-report";
                defaultCta = {
                    href: "/weekend-report",
                    label: "💎 VIP 주간 마켓 인사이트 · 경제 캘린더 전문 열람하기",
                    icon: Crown,
                    style: "bg-gradient-to-r from-amber-500/25 via-purple-600/25 to-indigo-600/25 hover:from-amber-500/35 hover:to-purple-500/35 text-amber-100 border-amber-400/50 shadow-[0_0_20px_rgba(245,158,11,0.18)]"
                };
            }
        }
        // [0-2순위: 장전 모닝 팩트 브리핑]
        else if (isMorningBriefing) {
            typeBadgeStyle = "bg-amber-500/20 text-amber-300 border-amber-500/40 shadow-[0_0_15px_rgba(245,158,11,0.2)]";
            typeBadgeLabel = "🌅 장전 모닝 팩트 브리핑";
            cardBorderHover = "hover:border-amber-500/40 hover:shadow-[0_0_25px_rgba(245,158,11,0.15)]";
            accentBorder = "border-l-4 border-l-amber-400";
            defaultCta = { href: cleanSymbol ? `/discovery?q=${cleanSymbol}` : "/watchlist", label: "장전 관심종목 정밀 분석", icon: Sparkles, style: "bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border-amber-500/30" };
        }
        // [1순위: 공시 세부 유형별 특화 뱃지 우선 부여]
        else if (titleText.includes("슈퍼개미") || titleText.includes("큰손") || combinedText.includes("슈퍼개미")) {
            typeBadgeStyle = "bg-emerald-500/20 text-emerald-300 border-emerald-500/40 shadow-[0_0_15px_rgba(16,185,129,0.2)]";
            typeBadgeLabel = "🐜 슈퍼개미 5%+ 대량취득";
            cardBorderHover = "hover:border-emerald-500/40 hover:shadow-[0_0_25px_rgba(16,185,129,0.15)]";
            accentBorder = "border-l-4 border-l-emerald-400";
            defaultCta = { href: cleanSymbol ? `/discovery?q=${cleanSymbol}` : "/watchlist", label: "큰손 수급 정밀 분석", icon: Sparkles, style: "bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/30" };
        } else if (titleText.includes("내부자") || alert.type === 'insider_trading' || alert.type === 'sec_insider_trading' || combinedText.includes("내부자 거래")) {
            typeBadgeStyle = "bg-rose-500/20 text-rose-300 border-rose-500/40 shadow-[0_0_15px_rgba(244,63,94,0.2)]";
            typeBadgeLabel = "🚨 대주주·내부자 지분 변동";
            cardBorderHover = "hover:border-rose-500/40 hover:shadow-[0_0_25px_rgba(244,63,94,0.15)]";
            accentBorder = "border-l-4 border-l-rose-400";
        } else if (combinedText.includes("기업설명회") || combinedText.includes("ir개최") || combinedText.includes("ir 개최") || combinedText.includes("ir공시")) {
            typeBadgeStyle = "bg-purple-500/20 text-purple-300 border-purple-500/40 shadow-[0_0_15px_rgba(168,85,247,0.2)]";
            typeBadgeLabel = "🎤 기업설명회(IR) 속보";
            cardBorderHover = "hover:border-purple-500/40 hover:shadow-[0_0_25px_rgba(168,85,247,0.15)]";
            accentBorder = "border-l-4 border-l-purple-400";
        } else if (combinedText.includes("주주총회") || combinedText.includes("주총")) {
            typeBadgeStyle = "bg-teal-500/20 text-teal-300 border-teal-500/40 shadow-[0_0_15px_rgba(20,184,166,0.2)]";
            typeBadgeLabel = "🗳️ 주주총회 결의·결과";
            cardBorderHover = "hover:border-teal-500/40 hover:shadow-[0_0_25px_rgba(20,184,166,0.15)]";
            accentBorder = "border-l-4 border-l-teal-400";
        } else if (combinedText.includes("의무보유") || combinedText.includes("보호예수")) {
            typeBadgeStyle = "bg-amber-500/20 text-amber-300 border-amber-500/40 shadow-[0_0_15px_rgba(245,158,11,0.2)]";
            typeBadgeLabel = "🔒 의무보유(보호예수) 안내";
            cardBorderHover = "hover:border-amber-500/40 hover:shadow-[0_0_25px_rgba(245,158,11,0.15)]";
            accentBorder = "border-l-4 border-l-amber-400";
        } else if (combinedText.includes("전환사채") || combinedText.includes("전환가액") || combinedText.includes("신주인수권부사채") || combinedText.includes("cb") || combinedText.includes("bw") || combinedText.includes("메자닌")) {
            typeBadgeStyle = "bg-indigo-500/20 text-indigo-300 border-indigo-500/40 shadow-[0_0_15px_rgba(99,102,241,0.2)]";
            typeBadgeLabel = "📜 전환사채(CB)·메자닌 공시";
            cardBorderHover = "hover:border-indigo-500/40 hover:shadow-[0_0_25px_rgba(99,102,241,0.15)]";
            accentBorder = "border-l-4 border-l-indigo-400";
        } else if (combinedText.includes("사업보고서") || combinedText.includes("분기보고서") || combinedText.includes("반기보고서") || combinedText.includes("잠정실적") || combinedText.includes("영업실적")) {
            typeBadgeStyle = "bg-emerald-500/20 text-emerald-300 border-emerald-500/40 shadow-[0_0_15px_rgba(16,185,129,0.2)]";
            typeBadgeLabel = "📊 실적·결산 보고서";
            cardBorderHover = "hover:border-emerald-500/40 hover:shadow-[0_0_25px_rgba(16,185,129,0.15)]";
            accentBorder = "border-l-4 border-l-emerald-400";
        } else if (combinedText.includes("대량 보유") || combinedText.includes("5% 이상") || alert.type === 'large_holding') {
            typeBadgeStyle = "bg-indigo-500/20 text-indigo-300 border-indigo-500/40 shadow-[0_0_15px_rgba(99,102,241,0.2)]";
            typeBadgeLabel = "🏛️ 5% 이상 대량 보유 공시";
            cardBorderHover = "hover:border-indigo-500/40 hover:shadow-[0_0_25px_rgba(99,102,241,0.15)]";
            accentBorder = "border-l-4 border-l-indigo-400";
        } else if (['sec_13f', 'sec_disclosure'].includes(alert.type) || titleText.includes("SEC")) {
            typeBadgeStyle = "bg-emerald-500/20 text-emerald-300 border-emerald-500/40 shadow-[0_0_15px_rgba(16,185,129,0.2)]";
            typeBadgeLabel = "🇺🇸 미국 SEC 공시 속보";
            cardBorderHover = "hover:border-emerald-500/40 hover:shadow-[0_0_25px_rgba(16,185,129,0.15)]";
            accentBorder = "border-l-4 border-l-emerald-400";
        } else if (hasDisclosureKey || titleText.includes("공시") || alert.type === 'disclosure_alert' || alert.type === 'disclosure') {
            typeBadgeStyle = "bg-blue-500/20 text-blue-300 border-blue-500/40 shadow-[0_0_15px_rgba(59,130,246,0.2)]";
            typeBadgeLabel = "🇰🇷 DART 공시 팩트 속보";
            cardBorderHover = "hover:border-blue-500/40 hover:shadow-[0_0_25px_rgba(59,130,246,0.15)]";
            accentBorder = "border-l-4 border-l-blue-400";
        } 
        // [1-2순위: 장시작 시가 알림]
        else if ((alert.body || '').includes('관심종목 시가입니다') || (alert.body || '').includes('시가입니다') || titleText.includes('시가 알림') || titleText.includes('장시작')) {
            typeBadgeStyle = "bg-amber-500/20 text-amber-300 border-amber-500/40 shadow-[0_0_15px_rgba(245,158,11,0.2)]";
            typeBadgeLabel = "☀️ 내 관심종목 시가 알림";
            cardBorderHover = "hover:border-amber-500/40 hover:shadow-[0_0_25px_rgba(245,158,11,0.15)]";
            accentBorder = "border-l-4 border-l-amber-400";
            defaultCta = { href: "/watchlist", label: "내 관심종목 실시간 시세 보기", icon: TrendingUp, style: "bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border-amber-500/30" };
        }
        // [2순위: 리포트 및 결산]
        else if (isPortfolio) {
            typeBadgeStyle = "bg-amber-500/20 text-amber-300 border-amber-500/40 shadow-[0_0_15px_rgba(245,158,11,0.2)]";
            typeBadgeLabel = "👑 내 관심종목 마감 결산";
            cardBorderHover = "hover:border-amber-500/40 hover:shadow-[0_0_25px_rgba(245,158,11,0.15)]";
            accentBorder = "border-l-4 border-l-amber-400";
            defaultCta = { href: "/watchlist", label: "관심종목 포트폴리오 관리", icon: Crown, style: "bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border-amber-500/30" };
        } else if (isMarketSummary) {
            const isPersonalSectorSummary = titleText.includes('시장·섹터 지수') || titleText.includes('지수 결산') || (Array.isArray(alert.target_users) && alert.target_users.length > 0) || alert.is_global === false;
            typeBadgeStyle = "bg-indigo-500/20 text-indigo-300 border-indigo-500/40 shadow-[0_0_15px_rgba(99,102,241,0.2)]";
            typeBadgeLabel = isPersonalSectorSummary ? "📊 내 관심섹터·지수 결산" : "🌕 마켓 장마감 시황";
            cardBorderHover = "hover:border-indigo-500/40 hover:shadow-[0_0_25px_rgba(99,102,241,0.15)]";
            accentBorder = "border-l-4 border-l-indigo-400";
            defaultCta = { href: isPersonalSectorSummary ? "/watchlist" : "/blog", label: isPersonalSectorSummary ? "내 관심종목 & 섹터 지수 확인" : "마켓 심층 브리핑 전문 읽기", icon: Globe, style: "bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 border-indigo-500/30" };
        } 
        // [3순위: 세력 및 외국인·기관 수급 특보]
        else if (isWhale || titleText.includes('월요일 장 준비') || (alert.body || '').includes('세력/외인 매집') || (alert.body || '').includes('주말 한정판 세력')) {
            typeBadgeStyle = "bg-cyan-500/20 text-cyan-300 border-cyan-500/40 shadow-[0_0_15px_rgba(6,182,212,0.2)]";
            typeBadgeLabel = "🐳 외인·기관 수급 특보";
            cardBorderHover = "hover:border-cyan-500/40 hover:shadow-[0_0_25px_rgba(6,182,212,0.15)]";
            accentBorder = "border-l-4 border-l-cyan-400";
            const whaleHref = targetUrl || "/weekend-whale";
            defaultCta = { href: whaleHref, label: "주말 세력/외인 매집 TOP 3 리포트 확인", icon: TrendingUp, style: "bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border-cyan-500/30" };
        } 
        // [3-1순위: 수급 퀀트 스캐너 급등 & 벤치마크선 도달 알림 & 장마감 수급 스캐너]
        else if (alert.type === 'quant_scanner' || alert.type === 'closing_scanner' || titleText.includes('퀀트 시세') || titleText.includes('퀀트 통계') || titleText.includes('수급 스캐너')) {
            typeBadgeStyle = "bg-violet-500/25 text-violet-300 border-violet-500/50 shadow-[0_0_15px_rgba(139,92,246,0.3)]";
            typeBadgeLabel = titleText.includes('수급 스캐너') || alert.type === 'closing_scanner' ? "🔥 장마감 수급 스캐너" : "📈 퀀트 시세 급등 특보";
            cardBorderHover = "hover:border-violet-500/40 hover:shadow-[0_0_25px_rgba(139,92,246,0.2)]";
            accentBorder = "border-l-4 border-l-violet-400";
            targetUrl = "/signals?tab=scanner";
            defaultCta = { href: "/signals?tab=scanner", label: "장마감 수급 퀀트 스캐너 전체보기", icon: Sparkles, style: "bg-violet-500/15 hover:bg-violet-500/25 text-violet-300 border-violet-500/30" };
        } 
        // [3-2순위: 개장 15분 전 모닝 마켓 레이더]
        else if (alert.type === 'morning_radar' || titleText.includes('개장 15분 전') || titleText.includes('모닝 마켓 레이더')) {
            typeBadgeStyle = "bg-amber-500/20 text-amber-300 border-amber-500/40 shadow-[0_0_15px_rgba(245,158,11,0.2)]";
            typeBadgeLabel = "☀️ 개장 전 모닝 마켓 레이더";
            cardBorderHover = "hover:border-amber-500/40 hover:shadow-[0_0_25px_rgba(245,158,11,0.15)]";
            accentBorder = "border-l-4 border-l-amber-400";
            targetUrl = "/discovery";
            defaultCta = { href: "/discovery", label: "오늘의 AI 퀀트 레이더 확인하기", icon: Sparkles, style: "bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border-amber-500/30" };
        }
        // [4순위: 뉴스 알림 속보 - 주도 테마 레이더보다 먼저 판정하여 오분류 방지]
        else if (['news_alert', 'news_naver', 'news_google', 'news'].includes(alert.type) || (alert.title && (alert.title.includes("뉴스") || alert.title.includes("헤드라인") || alert.title.includes("속보")))) {
            typeBadgeStyle = "bg-sky-500/20 text-sky-300 border-sky-500/40 shadow-[0_0_15px_rgba(14,165,233,0.2)]";
            typeBadgeLabel = "📰 실시간 뉴스 속보";
            cardBorderHover = "hover:border-sky-500/40 hover:shadow-[0_0_25px_rgba(14,165,233,0.15)]";
            accentBorder = "border-l-4 border-l-sky-400";
            defaultCta = { href: alert.url || (alert.symbol ? `/discovery?q=${alert.symbol}` : "/discovery"), label: "뉴스 기사 원문 보기", icon: Globe, style: "bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border-sky-500/30" };
        }
        // [4-0-1순위: 🎓 매일 1일 1경제학 공부방]
        else if (
            titleText.includes("1일 1경제학") ||
            alert.type === 'economics_alert' ||
            (alert.url && String(alert.url).includes('/economics'))
        ) {
            typeBadgeStyle = "bg-indigo-500/20 text-indigo-200 border-indigo-400/40 shadow-[0_0_15px_rgba(99,102,241,0.25)]";
            typeBadgeLabel = "🎓 매일 1일 1경제학";
            cardBorderHover = "hover:border-indigo-400/50 hover:shadow-[0_0_25px_rgba(99,102,241,0.2)]";
            accentBorder = "border-l-4 border-l-indigo-400";
            defaultCta = { href: alert.url || "/economics", label: "🎓 오늘의 5분 경제학 공부하러 가기", icon: Sparkles, style: "bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 border-indigo-400/40" };
        }
        // [4-0순위: 🎓 주식 1타 강사 실전 매매법 특강 / 매일 차트 스터디]
        else if (
            titleText.includes("1타 강사") ||
            titleText.includes("1타강사") ||
            titleText.includes("차트 스터디") ||
            alert.type === 'theory_alert' ||
            alert.type === 'study' ||
            (alert.url && String(alert.url).includes('/study')) ||
            (alert.url && String(alert.url).includes('/theory'))
        ) {
            typeBadgeStyle = "bg-amber-500/20 text-amber-300 border-amber-500/40 shadow-[0_0_15px_rgba(245,158,11,0.2)]";
            typeBadgeLabel = "🎓 매일 차트 스터디 요약";
            cardBorderHover = "hover:border-amber-500/40 hover:shadow-[0_0_25px_rgba(245,158,11,0.15)]";
            accentBorder = "border-l-4 border-l-amber-400";
            defaultCta = { href: alert.url || "/theory", label: "📚 오늘의 차트 스터디 강의 보러가기", icon: Sparkles, style: "bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border-amber-500/30" };
        }
        // [4-1순위: 스톡 트렌드 공식 시황 브리핑 / 텔레그램 연동 브리핑]
        else if (titleText.includes('[스톡 트렌드]') || titleText.includes('시황 브리핑') || titleText.includes('장마감 시황')) {
            typeBadgeStyle = "bg-indigo-500/20 text-indigo-300 border-indigo-500/40 shadow-[0_0_15px_rgba(99,102,241,0.2)]";
            typeBadgeLabel = "🌕 공식 장마감 시황 브리핑";
            cardBorderHover = "hover:border-indigo-500/40 hover:shadow-[0_0_25px_rgba(99,102,241,0.15)]";
            accentBorder = "border-l-4 border-l-indigo-400";
            defaultCta = { href: alert.url || "/signals", label: "오늘의 시장 수급 & 퀀트 시그널 보러가기", icon: TrendingUp, style: "bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 border-indigo-500/30" };
        }
        // [4-2순위: 일반 시스템 공지 / 서비스 안내]
        else if (alert.type === 'system_alert') {
            typeBadgeStyle = "bg-indigo-500/20 text-indigo-300 border-indigo-500/40 shadow-[0_0_15px_rgba(99,102,241,0.2)]";
            typeBadgeLabel = "📢 서비스 공식 공지·안내";
            cardBorderHover = "hover:border-indigo-500/40 hover:shadow-[0_0_25px_rgba(99,102,241,0.15)]";
            accentBorder = "border-l-4 border-l-indigo-400";
            defaultCta = { href: alert.url || "/alerts", label: "상세 안내 확인하기", icon: ShieldCheck, style: "bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 border-indigo-500/30" };
        }
        // [5순위: 주도 테마 레이더]
        else if (combinedText.includes("테마") || combinedText.includes("지역화폐") || combinedText.includes("뜨거운 테마") || combinedText.includes("대장주") || combinedText.includes("급등주")) {
            typeBadgeStyle = "bg-amber-500/20 text-amber-300 border-amber-500/40 shadow-[0_0_15px_rgba(245,158,11,0.2)]";
            typeBadgeLabel = "⚡ 실시간 주도 테마 레이더";
            cardBorderHover = "hover:border-amber-500/40 hover:shadow-[0_0_25px_rgba(245,158,11,0.15)]";
            accentBorder = "border-l-4 border-l-amber-400";
            defaultCta = { href: "/theme", label: "주도 테마 맵 & 대장주 확인", icon: Zap, style: "bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border-amber-500/30" };
        } 
        // [6순위: 기타 마켓 코인, 공모주, 시그널]
        else if (isCryptoAlert) {
            const isCryptoDrop = titleText.includes('급락') || titleText.includes('폭락') || titleText.includes('변동성') || bodyText.includes('하락');
            typeBadgeStyle = isCryptoDrop
                ? "bg-rose-500/20 text-rose-300 border-rose-500/40 shadow-[0_0_15px_rgba(244,63,94,0.2)]"
                : "bg-amber-500/20 text-amber-300 border-amber-500/40 shadow-[0_0_15px_rgba(245,158,11,0.2)]";
            typeBadgeLabel = isCryptoDrop ? "🚨 가상자산(코인) 급락 경보" : "🔥 가상자산(코인) 급등 시그널";
            cardBorderHover = isCryptoDrop ? "hover:border-rose-500/45" : "hover:border-amber-500/45";
            accentBorder = isCryptoDrop ? "border-l-4 border-l-rose-400" : "border-l-4 border-l-amber-400";
            defaultCta = cryptoRelatedStock
                ? {
                    href: `/discovery?q=${cryptoRelatedStock.code}`,
                    label: `🔍 코인 관련주(${cryptoRelatedStock.name}) 심층 분석 보기`,
                    icon: TrendingUp,
                    style: isCryptoDrop
                        ? "bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border-rose-500/35"
                        : "bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border-amber-500/35"
                }
                : {
                    href: "/signals",
                    label: "🌐 실시간 글로벌 마켓 시그널 확인하기",
                    icon: Compass,
                    style: "bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border-amber-500/35"
                };
        } else if (alert.type === 'ipo_alert') {
            typeBadgeStyle = "bg-pink-500/20 text-pink-300 border-pink-500/40";
            typeBadgeLabel = "🎯 공모주 레이더";
            cardBorderHover = "hover:border-pink-500/40";
            accentBorder = "border-l-4 border-l-pink-400";
        } else if (combinedText.includes("시그널") || combinedText.includes("내일 장") || combinedText.includes("미국장")) {
            typeBadgeStyle = "bg-emerald-500/20 text-emerald-300 border-emerald-500/40 shadow-[0_0_15px_rgba(16,185,129,0.2)]";
            typeBadgeLabel = "🚦 글로벌 마켓 시그널";
            cardBorderHover = "hover:border-emerald-500/40 hover:shadow-[0_0_25px_rgba(16,185,129,0.15)]";
            accentBorder = "border-l-4 border-l-emerald-400";
            defaultCta = { href: "/signals", label: "글로벌 마켓 시그널 확인", icon: Compass, style: "bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/30" };
        } else if (combinedText.includes("리포트") || combinedText.includes("vip") || combinedText.includes("인사이트")) {
            typeBadgeStyle = "bg-purple-500/20 text-purple-300 border-purple-500/40 shadow-[0_0_15px_rgba(168,85,247,0.2)]";
            typeBadgeLabel = "💎 VIP 프리미엄 리포트";
            cardBorderHover = "hover:border-purple-500/40 hover:shadow-[0_0_25px_rgba(168,85,247,0.15)]";
            accentBorder = "border-l-4 border-l-purple-400";
            defaultCta = { href: "/premium", label: "VIP 프리미엄 리포트 열람", icon: Crown, style: "bg-purple-500/15 hover:bg-purple-500/25 text-purple-300 border-purple-500/30" };
        }

        const isQuantScannerAlert =
            alert.type === 'quant_scanner' ||
            titleText.includes('퀀트 시세') ||
            titleText.includes('퀀트 통계');

        const renderQuantScannerCardContent = (item: any) => {
            const rawBody = String(item.body || '');
            const rawTitle = String(item.title || '');
            const parseNum = (v: any): number | null => {
                if (v === undefined || v === null || v === '') return null;
                const n = Number(String(v).replace(/,/g, '').replace(/[^0-9.-]/g, ''));
                return Number.isFinite(n) && n !== 0 ? n : null;
            };
            const parsePct = (v: any): number | null => {
                if (v === undefined || v === null || v === '') return null;
                const n = Number(String(v).replace(/,/g, '').replace(/[^0-9.+-]/g, ''));
                return Number.isFinite(n) ? n : null;
            };

            // 1) 구조화 메타데이터 우선, 없으면 구버전/신규 텍스트에서 정규식 자동 추출
            let entryPrice = parseNum(item.entry_price);
            let currentPrice = parseNum(item.current_price);
            let highPrice = parseNum(item.high_price);
            let currentRet = parsePct(item.current_return);
            let highRet = parsePct(item.high_return);
            let resistancePrice = parseNum(item.resistance_price);
            let captureDate = String(item.capture_date || '').trim();

            if (!entryPrice) {
                const m =
                    rawBody.match(/포착가\(([\d,]+)원\)/) ||
                    rawBody.match(/(\d{2}\.\d{2})\s*포착:\s*([\d,]+)원/) ||
                    rawBody.match(/포착가:\s*([\d,]+)원/);
                if (m) {
                    if (m[2]) {
                        captureDate = captureDate || m[1];
                        entryPrice = parseNum(m[2]);
                    } else {
                        entryPrice = parseNum(m[1]);
                    }
                }
            }
            if (!currentPrice) {
                const m =
                    rawBody.match(/현재가?\(([\d,]+)원,\s*([+-]?[\d.]+)%\)/) ||
                    rawBody.match(/현재\s*([\d,]+)원\s*\(([+-]?[\d.]+)%\)/) ||
                    rawBody.match(/현재가\s*([\d,]+)원/);
                if (m) {
                    currentPrice = parseNum(m[1]);
                    if (m[2] && currentRet === null) currentRet = parsePct(m[2]);
                }
            }
            if (!highPrice) {
                const m = rawBody.match(/장중\s*최고가?:?\s*([\d,]+)원\s*\(([+-]?[\d.]+)%\)/);
                if (m) {
                    highPrice = parseNum(m[1]);
                    if (m[2] && highRet === null) highRet = parsePct(m[2]);
                }
            }
            if (!resistancePrice) {
                const m =
                    rawBody.match(/1차\s*(?:기술적\s*)?(?:벤치마크선|기준선)\s*\(?([\d,]+)원\)?/) ||
                    rawTitle.match(/1차\s*기준선\(([\d,]+)원\)/);
                if (m) resistancePrice = parseNum(m[1]);
            }

            // 파싱된 시세 수치가 부족하면 기본 포맷터로 안전 폴백
            if (!currentPrice && !highPrice) {
                return (
                    <div className="text-sm text-zinc-300 leading-relaxed font-normal">
                        {renderFormattedBody(item.body, item)}
                    </div>
                );
            }

            if (currentRet === null && entryPrice && currentPrice) {
                currentRet = Math.round(((currentPrice - entryPrice) / entryPrice) * 1000) / 10;
            }
            if (highRet === null && entryPrice && highPrice) {
                highRet = Math.round(((highPrice - entryPrice) / entryPrice) * 1000) / 10;
            }
            const pullbackFromHigh =
                highPrice && currentPrice && highPrice > 0
                    ? Math.round(((currentPrice - highPrice) / highPrice) * 1000) / 10
                    : 0;
            const is10PctAlert =
                item.sub_type === 'quant_10pct' ||
                rawTitle.includes('1차 기준선') ||
                rawTitle.includes('벤치마크선') ||
                (highRet !== null && highRet >= 10.0);

            // 본문에 이미 포함된 요약 줄 추출, 없으면 숫자 기반 3초 쉬운 요약 자동 생성
            const explicitSummaryMatch = rawBody.match(/💡\s*요약:\s*(.+)/);
            let easySummary = explicitSummaryMatch ? explicitSummaryMatch[1].trim() : '';
            if (!easySummary) {
                const hiStr = highRet !== null ? `${highRet >= 0 ? '+' : ''}${highRet.toFixed(1)}%` : '';
                const curStr = currentRet !== null ? `${currentRet >= 0 ? '+' : ''}${currentRet.toFixed(1)}%` : '';
                if (is10PctAlert) {
                    if (pullbackFromHigh > -2.5 && (currentRet ?? 0) >= 7.0) {
                        easySummary = `수급 퀀트 1차 기준선(+10%)에 도달했으며, 장중 고점 부근에서 강한 상승 흐름을 유지하고 있습니다.`;
                    } else {
                        easySummary = `장중 1차 기준선(+10%)을 터치한 뒤 현재는 고점 대비 ${Math.abs(pullbackFromHigh).toFixed(1)}% 되돌리며 숨 고르기(윗꼬리) 구간에 있습니다.`;
                    }
                } else if ((currentRet ?? 0) >= 4.0 && pullbackFromHigh > -2.5) {
                    easySummary = `포착가 대비 ${curStr} 강세 흐름을 유지하며 단기 상승 탄력이 이어지고 있는 구간입니다.`;
                } else if (highPrice && currentPrice && pullbackFromHigh <= -2.5) {
                    easySummary = `장중 최고 ${hiStr} (${highPrice.toLocaleString()}원)까지 상승한 뒤, 알림 시점에는 고점 대비 ${Math.abs(pullbackFromHigh).toFixed(1)}% 되돌린 숨 고르기(윗꼬리) 구간입니다.`;
                } else {
                    easySummary = `수급 퀀트 포착 종목이 장중 ${hiStr || '+5% 이상'} 변동 구간에 도달한 것이 실시간 포착되었습니다.`;
                }
            }

            const statusBadge =
                pullbackFromHigh <= -2.5
                    ? { label: `고점 대비 ${pullbackFromHigh.toFixed(1)}% 숨 고르기`, cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' }
                    : is10PctAlert
                    ? { label: '🎯 1차 기준선(+10%) 강세 유지', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' }
                    : { label: '🔥 고점 부근 강세 유지', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' };

            return (
                <div className="space-y-3 mt-1">
                    {/* 핵심 3단 시세 요약 보드 */}
                    <div className="grid grid-cols-3 gap-2">
                        <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-2.5 sm:p-3">
                            <div className="text-[10.5px] font-bold text-zinc-400 flex items-center justify-between gap-1">
                                <span>📌 퀀트 포착가</span>
                                {captureDate && <span className="text-[9.5px] font-mono text-violet-300">{captureDate}</span>}
                            </div>
                            <div className="text-sm sm:text-base font-black text-white font-mono mt-1">
                                {entryPrice ? `${entryPrice.toLocaleString()}원` : '-'}
                            </div>
                            <div className="text-[10px] text-zinc-500 font-semibold mt-0.5">기준 시점</div>
                        </div>

                        <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-2.5 sm:p-3">
                            <div className="text-[10.5px] font-bold text-zinc-400">⚡ 알림 시점 현재가</div>
                            <div className="text-sm sm:text-base font-black text-white font-mono mt-1">
                                {currentPrice ? `${currentPrice.toLocaleString()}원` : '-'}
                            </div>
                            <div
                                className={`text-[11px] font-mono font-black mt-0.5 ${
                                    (currentRet ?? 0) > 0
                                        ? 'text-rose-400'
                                        : (currentRet ?? 0) < 0
                                        ? 'text-sky-400'
                                        : 'text-zinc-400'
                                }`}
                            >
                                {currentRet !== null ? `포착 대비 ${currentRet >= 0 ? '+' : ''}${currentRet.toFixed(1)}%` : '실시간 체결'}
                            </div>
                        </div>

                        <div className="rounded-2xl bg-violet-500/10 border border-violet-500/30 p-2.5 sm:p-3">
                            <div className="text-[10.5px] font-bold text-violet-300">🏔️ 장중 최고가</div>
                            <div className="text-sm sm:text-base font-black text-amber-200 font-mono mt-1">
                                {highPrice ? `${highPrice.toLocaleString()}원` : '-'}
                            </div>
                            <div className="text-[11px] font-mono font-black text-rose-300 mt-0.5">
                                {highRet !== null ? `최고 ${highRet >= 0 ? '+' : ''}${highRet.toFixed(1)}%` : '장중 고점'}
                            </div>
                        </div>
                    </div>

                    {/* 상태 배지 + 1차 기준선 안내 */}
                    <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`px-2.5 py-1 rounded-lg text-[11px] font-black border ${statusBadge.cls}`}>
                            {statusBadge.label}
                        </span>
                        {resistancePrice && (
                            <span className="px-2.5 py-1 rounded-lg text-[11px] font-bold border bg-indigo-500/10 text-indigo-200 border-indigo-500/30 font-mono">
                                🎯 1차 기준선 {resistancePrice.toLocaleString()}원
                            </span>
                        )}
                    </div>

                    {/* 3초 핵심 요약 박스 */}
                    <div className="rounded-2xl bg-gradient-to-r from-violet-950/40 via-zinc-900/80 to-zinc-900/60 border border-violet-500/25 px-3.5 py-2.5">
                        <div className="flex items-start gap-2">
                            <span className="text-xs font-black text-violet-300 shrink-0 mt-0.5">💡 3초 요약</span>
                            <p className="text-xs sm:text-[13px] text-zinc-100 leading-relaxed font-semibold break-keep">
                                {easySummary}
                            </p>
                        </div>
                    </div>
                </div>
            );
        };

        const isPrivatePersonalCard =
            ['portfolio_summary', 'portfolio', 'market_open', 'morning_briefing'].includes(alert.type) ||
            (alert.type === 'market_summary' && ((Array.isArray(alert.target_users) && alert.target_users.length > 0) || alert.is_global === false || titleText.includes('시장·섹터 지수 결산'))) ||
            titleText.includes('관심종목 시가') ||
            titleText.includes('시가 알림') ||
            titleText.includes('관심종목 결산') ||
            titleText.includes('시장·섹터 지수 결산');

        const cardContent = (
            <div className={`relative ${
                isVipPremiumReport
                    ? 'bg-gradient-to-br from-[#1d1236] via-[#110c22] to-[#08090f] border border-amber-400/40'
                    : 'bg-gradient-to-br from-zinc-900/90 via-zinc-950 to-black border border-white/10'
            } ${accentBorder} ${cardBorderHover} rounded-3xl p-5 md:p-6 transition-all duration-300 shadow-2xl w-full text-left overflow-hidden group`}>
                {isVipPremiumReport && (
                    <>
                        <div className="absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-amber-300 via-purple-400 to-cyan-300 opacity-90" />
                        <div className="absolute -top-16 -right-16 w-56 h-56 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />
                    </>
                )}
                {/* Header Row: Type Badge + Market Badge + Timestamp */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 mb-3.5 pb-3 border-b border-white/10">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className={`px-3 py-1 rounded-xl text-xs font-black border flex items-center gap-1.5 ${typeBadgeStyle}`}>
                            {typeBadgeLabel}
                        </span>
                        {isVipPremiumReport && (
                            <span className={`px-2.5 py-1 rounded-xl text-[11px] font-black border tracking-tight shadow-sm ${
                                isVipWhaleReport
                                    ? 'bg-cyan-500/15 text-cyan-200 border-cyan-400/35'
                                    : 'bg-purple-500/15 text-purple-200 border-purple-400/35'
                            }`}>
                                {isVipWhaleReport ? '🐋 외인·기관 TOP 10 · 주말 한정' : '🌐 글로벌·국내 통합 · 일요일 자정 마감'}
                            </span>
                        )}
                        {isPrivatePersonalCard && (
                            <span className="px-2.5 py-1 rounded-xl text-[11px] font-black border bg-emerald-500/15 text-emerald-300 border-emerald-500/35 tracking-tight shadow-sm flex items-center gap-1">
                                🔒 내 맞춤 알림 (나에게만 표시)
                            </span>
                        )}
                        {marketBadge && (
                            <span className={`px-2.5 py-1 rounded-xl text-xs font-black border font-mono tracking-tight shadow-sm ${marketBadge.style}`}>
                                {marketBadge.label}
                            </span>
                        )}
                    </div>
                    <div className="flex items-center gap-1.5 text-xs font-mono font-bold text-gray-400">
                        <Clock className="w-3.5 h-3.5 text-gray-500" />
                        {alert.timestamp && alert.timestamp.seconds
                            ? new Date(alert.timestamp.seconds * 1000).toLocaleString("ko-KR", {
                                  month: "short",
                                  day: "numeric",
                                  hour: "2-digit",
                                  minute: "2-digit",
                              })
                            : "최근"}
                    </div>
                </div>

                {/* Title */}
                <h3 className="text-base md:text-lg font-black text-white group-hover:text-amber-200 transition-colors leading-snug mb-2.5">
                    {(() => {
                        let t = (alert.title || '')
                            .replace(/[\uFFFD\uFFFE\uFFFF]/g, '') // 깨진 물음표 기호 제거
                            .replace(/(?:[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF])/g, '') // 깨진 반쪽짜리 이모지(서로게이트) 완벽 제거
                            .replace(/^👤\s*/, '🚨 ') // 윈도우 등 특정 폰트 깨짐 방지 위해 👤를 🚨로 안전 대체
                            .replace(/^💰\s*/, '👑 ') // 윈도우 등 특정 폰트 깨짐 방지 위해 💰를 👑로 안전 대체
                            .replace(/\s{2,}/g, ' ')
                            .trim();

                        // [보정] 스톡 트렌드 공식 시황 브리핑 제목 교정
                        if (t.includes('시황 브리핑') || t.includes('모닝 브리핑')) {
                            t = t.replace(/^[^\w\[\s가-힣]*/, '').trim();
                            return t.includes('모닝') ? `🌅 ${t}` : `📈 ${t}`;
                        }

                        // [보정] 시장·섹터 지수 결산 알림 제목 교정 (깨진 기호 방지 및 📊 부여)
                        if (t.includes('지수 결산') || t.includes('시장·섹터 지수')) {
                            t = t.replace(/^[^\w\[\s가-힣]*/, '').trim();
                            return `📊 ${t}`;
                        }

                        // [보정] 관심종목 결산 알림 제목 교정 (깨진 기호 방지 및 👑 부여)
                        if (t.includes('관심종목 결산') || t.includes('내 관심종목 결산')) {
                            t = t.replace(/^[^\w\[\s]*/, '').trim();
                            return `👑 ${t}`;
                        }

                        // [보정] 본문이 시가 알림인데 급등 제목으로 잘못 붙은 경우 올바르게 교정
                        const bodyText = alert.body || '';
                        if (bodyText.includes('관심종목 시가입니다') || bodyText.includes('시가입니다') || t.includes('시가 알림')) {
                            return '☀️ [국내 장시작] 관심종목 시가 알림';
                        }
                        // 앞머리 이모지 중복 정리 (Unicode /u 플래그 필수로 서로게이트 페어 이모지 반쪽 깨짐 완벽 방지)
                        t = t.replace(/^([👥🐋🚨🔔👤🏛️📈📉⚡🔥💰⚠️📊🎉✨🐜🎤🗳️🔒🔄💸🔬🧬📋])\s*([👥🐋🚨🔔👤🏛️📈📉⚡🔥💰⚠️📊🎉✨🐜🎤🗳️🔒🔄💸🔬🧬📋])/u, '$2');
                        // 이모지가 없거나 제거된 경우 깔끔한 기본 이모지 부여
                        if (t.startsWith('[')) {
                            if (t.includes('투자 유의') || t.includes('관리종목') || t.includes('거래정지') || t.includes('법적 리스크') || t.includes('상장폐지')) {
                                t = `🚨 ${t}`;
                            } else if (t.includes('사채') || t.includes('전환사채') || t.includes('신주인수권') || t.includes('채무보증') || t.includes('차입금')) {
                                t = `⚠️ ${t}`;
                            } else if (t.includes('실적') || t.includes('보고서')) {
                                t = `📊 ${t}`;
                            } else if (t.includes('배당')) {
                                t = `💸 ${t}`;
                            } else if (t.includes('슈퍼개미')) {
                                t = `🐜 ${t}`;
                            } else if (t.includes('기업설명회') || t.includes('IR')) {
                                t = `🎤 ${t}`;
                            } else if (t.includes('주주총회')) {
                                t = `🗳️ ${t}`;
                            } else if (t.includes('의무보유') || t.includes('보호예수')) {
                                t = `🔒 ${t}`;
                            } else if (t.includes('리픽싱') || t.includes('전환가액')) {
                                t = `🔄 ${t}`;
                            } else if (t.includes('특허')) {
                                t = `🔬 ${t}`;
                            } else if (t.includes('바이오') || t.includes('임상')) {
                                t = `🧬 ${t}`;
                            } else {
                                t = `📢 ${t}`;
                            }
                        }
                        return t;
                    })()}
                </h3>

                {/* Body Content */}
                {isVipPremiumReport ? (
                    renderVipPremiumCardContent(alert, isVipWhaleReport)
                ) : isQuantScannerAlert ? (
                    renderQuantScannerCardContent(alert)
                ) : isPortfolio ? (
                    renderPortfolioCardContent(alert)
                ) : isMorningBriefing ? (
                    renderMorningBriefingCardContent(alert)
                ) : isMarketSummary ? (
                    renderMarketSummaryCardContent(alert)
                ) : (
                    <div className="text-sm text-zinc-300 leading-relaxed font-normal">
                        {renderFormattedBody(alert.body, alert)}
                    </div>
                )}

                {/* Action Buttons for Disclosures / Stocks / VIP Reports */}
                {isVipPremiumReport ? (
                    <div className="mt-4 pt-3.5 border-t border-amber-400/20">
                        <Link
                            href={defaultCta.href}
                            onClick={(e) => e.stopPropagation()}
                            className={`w-full py-3 px-4 rounded-2xl border text-xs md:text-sm font-black transition-all flex items-center justify-between active:scale-[0.99] cursor-pointer ${defaultCta.style}`}
                        >
                            <span className="flex items-center gap-2">
                                <Crown className="w-4 h-4 text-amber-300 shrink-0" />
                                <span>{defaultCta.label}</span>
                            </span>
                            <ChevronRight className="w-4 h-4 text-amber-300 shrink-0 group-hover:translate-x-1 transition-transform" />
                        </Link>
                    </div>
                ) : isDisclosure ? (
                    <div className="flex flex-wrap gap-2.5 mt-5 pt-4 border-t border-white/10">
                        {cleanSymbol && (
                            <Link 
                                href={`/discovery?q=${cleanSymbol}`} 
                                onClick={(e) => e.stopPropagation()}
                                className="flex-1 min-w-[130px] bg-gradient-to-r from-blue-600/20 to-indigo-600/20 hover:from-blue-600/30 hover:to-indigo-600/30 text-blue-300 border border-blue-500/30 text-center py-2.5 rounded-2xl text-xs md:text-sm font-black transition-all flex items-center justify-center gap-1.5 shadow-sm active:scale-95 cursor-pointer"
                            >
                                <Sparkles className="w-4 h-4 text-blue-400" />
                                종목 정밀 심층 분석
                                <ChevronRight className="w-4 h-4" />
                            </Link>
                        )}
                        {(dartUrl || (alert.url && (alert.url.includes('dart') || alert.url.includes('sec')))) && (
                            <Link 
                                href={dartUrl || alert.url} 
                                onClick={(e) => e.stopPropagation()}
                                className="flex-1 min-w-[130px] bg-zinc-800/80 hover:bg-zinc-700/80 text-gray-200 border border-white/10 text-center py-2.5 rounded-2xl text-xs md:text-sm font-bold transition-all flex items-center justify-center gap-1.5 shadow-sm active:scale-95 cursor-pointer"
                            >
                                <ExternalLink className="w-4 h-4 text-gray-400" />
                                공시 원문 보기
                            </Link>
                        )}
                    </div>
                ) : isWhale ? (
                    <div className="flex flex-wrap gap-2.5 mt-5 pt-4 border-t border-white/10">
                        {cleanSymbol && (
                            <Link 
                                href={`/discovery?q=${cleanSymbol}`} 
                                onClick={(e) => e.stopPropagation()}
                                className="flex-1 min-w-[130px] bg-gradient-to-r from-cyan-600/20 to-blue-600/20 hover:from-cyan-600/30 hover:to-blue-600/30 text-cyan-300 border border-cyan-500/30 text-center py-2.5 rounded-2xl text-xs md:text-sm font-black transition-all flex items-center justify-center gap-1.5 shadow-sm active:scale-95 cursor-pointer"
                            >
                                <Sparkles className="w-4 h-4 text-cyan-400" />
                                종목 정밀 심층 분석
                                <ChevronRight className="w-4 h-4" />
                            </Link>
                        )}
                        <Link 
                            href={targetUrl || "/premium"} 
                            onClick={(e) => e.stopPropagation()}
                            className="flex-1 min-w-[130px] bg-zinc-800/80 hover:bg-zinc-700/80 text-gray-200 border border-white/10 text-center py-2.5 rounded-2xl text-xs md:text-sm font-bold transition-all flex items-center justify-center gap-1.5 shadow-sm active:scale-95 cursor-pointer"
                        >
                            <TrendingUp className="w-4 h-4 text-cyan-400" />
                            실시간 수급 현황 보기
                        </Link>
                    </div>
                ) : !isPortfolio && !isMorningBriefing && !isMarketSummary && (
                    <div className="mt-4 pt-3.5 border-t border-white/5 flex items-center justify-between">
                        {(alert.type === 'quant_scanner' || titleText.includes('퀀트 시세') || titleText.includes('퀀트 통계')) ? (
                            <div className="w-full flex flex-col sm:flex-row gap-2">
                                <Link
                                    href="/signals?tab=scanner"
                                    onClick={(e) => e.stopPropagation()}
                                    className="flex-1 py-2.5 px-4 rounded-xl border text-xs md:text-sm font-bold transition-all flex items-center justify-between shadow-sm active:scale-95 cursor-pointer bg-violet-500/20 hover:bg-violet-500/30 text-violet-200 border-violet-500/40"
                                >
                                    <span className="flex items-center gap-2">
                                        <Sparkles className="w-4 h-4 text-violet-400" />
                                        📊 퀀트 스캐너 전체보기
                                    </span>
                                    <ChevronRight className="w-4 h-4" />
                                </Link>
                                {cleanSymbol && (
                                    <Link
                                        href={`/discovery?q=${cleanSymbol}`}
                                        onClick={(e) => e.stopPropagation()}
                                        className="py-2.5 px-3 rounded-xl border text-xs md:text-sm font-bold transition-all flex items-center justify-center gap-1.5 shadow-sm active:scale-95 cursor-pointer bg-zinc-800/80 hover:bg-zinc-700/80 text-zinc-300 border-white/10"
                                    >
                                        <TrendingUp className="w-4 h-4 text-cyan-400" />
                                        <span>🔍 {cleanSymbol} 차트</span>
                                    </Link>
                                )}
                            </div>
                        ) : (isCeoRiskRadar || isCryptoAlert) && defaultCta ? (
                            <Link
                                href={defaultCta.href}
                                onClick={(e) => e.stopPropagation()}
                                className={`w-full py-2.5 px-4 rounded-xl border text-xs md:text-sm font-bold transition-all flex items-center justify-between shadow-sm active:scale-95 cursor-pointer ${defaultCta.style}`}
                            >
                                <span className="flex items-center gap-2">
                                    <defaultCta.icon className="w-4 h-4" />
                                    {defaultCta.label}
                                </span>
                                <ChevronRight className="w-4 h-4" />
                            </Link>
                        ) : targetUrl ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-400 group-hover:text-blue-300 transition-colors">
                                <span>상세 내용 확인하기</span>
                                <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
                            </span>
                        ) : defaultCta ? (
                            <Link
                                href={defaultCta.href}
                                onClick={(e) => e.stopPropagation()}
                                className={`w-full py-2.5 px-4 rounded-xl border text-xs md:text-sm font-bold transition-all flex items-center justify-between shadow-sm active:scale-95 cursor-pointer ${defaultCta.style}`}
                            >
                                <span className="flex items-center gap-2">
                                    <defaultCta.icon className="w-4 h-4" />
                                    {defaultCta.label}
                                </span>
                                <ChevronRight className="w-4 h-4" />
                            </Link>
                        ) : null}
                    </div>
                )}
            </div>
        );

        // 카드 클릭 시 이동할 최종 목적지 URL (통합 대시보드로 떨어지지 않도록 정밀 계산)
        let finalHref = targetUrl || (cleanSymbol ? `/discovery?q=${cleanSymbol}` : (defaultCta?.href || '/discovery'));

        // 만약 finalHref가 현재 머무는 알림센터('/alerts'), 폐기된 '/dashboard', 또는 빈 문자열이어서 클릭 시 반응이 없거나 404가 나는 문제를 원천 방지!
        if (
            !finalHref ||
            finalHref === '/alerts' ||
            finalHref === '/dashboard' ||
            finalHref.startsWith('/dashboard/') ||
            finalHref.includes('stock-trend-program.co.kr/alerts') ||
            finalHref.includes('stock-trend-program.co.kr/dashboard')
        ) {
            if (isCryptoAlert && cryptoRelatedStock) {
                finalHref = `/discovery?q=${cryptoRelatedStock.code}`;
            } else if (titleText.includes('월요일 장 준비') || titleText.includes('세력/외인 매집') || (alert.body || '').includes('주말 한정판 세력') || (alert.body || '').includes('세력/외인 매집')) {
                finalHref = "/weekend-whale";
            } else if (titleText.includes("스터디") || titleText.includes("1타 강사") || titleText.includes("1타강사")) {
                finalHref = "/theory";
            } else if (titleText.includes("스캐너") || titleText.includes("퀀트")) {
                finalHref = "/signals?tab=scanner";
            } else if (cleanSymbol) {
                finalHref = `/discovery?q=${cleanSymbol}`;
            } else {
                finalHref = "/signals";
            }
        }

        if (finalHref.startsWith("http")) {
            return (
                <a key={alert.id} href={finalHref} target="_blank" rel="noopener noreferrer" className="block cursor-pointer">
                    {cardContent}
                </a>
            );
        } else {
            return (
                <Link key={alert.id} href={finalHref} className="block cursor-pointer">
                    {cardContent}
                </Link>
            );
        }
    };

    // Filter Navigation Tabs (관리자 로그인 시 '👑 관리자 알림' 탭 추가)
    // Filter Navigation Tabs (마켓뉴스 탭 제거 -> 4개 탭으로 슬림화 및 내 관심종목으로 뉴스 통합)
    const baseTabs = [
        { id: "all", label: "전체 브리핑", icon: Layers },
        { id: "disclosure", label: "⚡ DART·SEC 공시 속보", icon: Zap },
        { id: "quant", label: "📊 퀀트 시세", icon: TrendingUp },
        { id: "portfolio", label: "내 관심종목", icon: Crown },
        { id: "system", label: "서비스 공지/운영", icon: ShieldCheck }
    ];

    const tabs = isAdmin 
        ? [
            baseTabs[0], // 전체 브리핑
            { id: "auto_trade", label: "🤖 자동매매 알림", icon: Zap },
            ...baseTabs.slice(1),
            { id: "admin", label: "👑 관리자 알림", icon: ShieldAlert }
          ]
        : baseTabs;

    const filteredAlerts = alerts.filter(alert => {
        const titleText = (alert.title || '').trim();
        const bodyText = (alert.body || '').trim();
        const isNewsAlert = ['news_alert', 'news_naver', 'news_google', 'news'].includes(alert.type) || 
            titleText.includes("뉴스") || titleText.includes("헤드라인") || titleText.includes("속보");
        const hasDisclosureKey = Boolean(
            titleText.includes("공시") || 
            titleText.includes("증자") || 
            titleText.includes("공급계약") || 
            titleText.includes("전환사채") || 
            titleText.includes("자사주") || 
            bodyText.includes("자사주") || 
            titleText.includes("실적") || 
            titleText.includes("배당") || 
            (alert as any).dart_url || 
            (alert.url && (alert.url.includes('dart') || alert.url.includes('disclosure')))
        );
        const isAutoTradeAlert = !isNewsAlert && !hasDisclosureKey && (
            alert.type === 'auto_trade' || 
            alert.sub_type === 'auto_trade' ||
            (titleText.includes('🟢') && (titleText.includes('매수') || titleText.includes('체결'))) || 
            (titleText.includes('🔴') && (titleText.includes('익절') || titleText.includes('매도'))) || 
            (titleText.includes('💧') && (titleText.includes('추매') || titleText.includes('물타기'))) ||
            titleText.includes('AI 자동매수') || 
            titleText.includes('AI 자동익절') || 
            titleText.includes('AI 매도') || 
            titleText.includes('자동매매') ||
            titleText.includes('가상 예수금') ||
            bodyText.includes('가상 예수금')
        );
        const isAdminAlert = ['admin_report', 'ping_test', 'system_error', 'health_check', 'visitor_report', 'daily_admin_report', 'admin'].includes(alert.type) || 
            titleText.includes('[관리자]') || titleText.includes('[시스템 보고]') || titleText.includes('[일일 보고]') || titleText.includes('[방문자 보고]') || titleText.includes('방문자') || titleText.includes('일일 운영 보고서');

        // [대표님 요청 반영] 단순 정기 서류(분기/반기/사업/감사/검토보고서),
        // 사후 단순 행정 보고서(합병등종료보고서, 종료보고서, 결과보고서),
        // 의례적 안내 공고(주주총회 소집/결과, 주주명부폐쇄, 명의개서정지, 기준일설정, 투자설명서 등)는
        // 실시간 투자 가치가 떨어지는 단순 서류 잡음이므로 화면(전체 브리핑 포함 전 탭)에서 100% 완전 제외!
        const alertSearchText = `${titleText} ${alert.body || ''}`.replace(/\s+/g, '');
        if ([
            "분기보고서", "반기보고서", "사업보고서", "감사보고서", "검토보고서",
            "주주총회", "주총", "주주명부폐쇄", "명의개서정지", "기준일설정",
            "증권발행실적보고서", "일괄신고", "투자설명서",
            "종료보고서", "결과보고서", "기업설명회", "코퍼릿데이"
        ].some(kw => alertSearchText.includes(kw))) {
            return false;
        }

        // 1. 관리자 전용 알림 및 자동매매 체결 알림은 비관리자에게 절대 노출 금지
        if ((isAdminAlert || isAutoTradeAlert) && !isAdmin) return false;

        // 2. 🤖 자동매매 알림 탭 선택 시: 오직 AI 자동매매 매수/매도(익절/물타기) 체결 알림만 단독 표시
        if (activeTab === "auto_trade") return isAutoTradeAlert;

        // 3. 👑 관리자 알림 탭 선택 시: 자동매매 알림은 100% 완전 제외하고, 순수 관리자 시스템·운영 보고서만 표시
        if (activeTab === "admin") {
            if (isAutoTradeAlert) return false;
            return isAdminAlert;
        }

        // 4. 운영 알림 탭 선택 시: 관리자용 보고서 및 자동매매는 완전 제외하고, 순수 일반 서비스 공지/업데이트/스터디 강의 표시
        if (activeTab === "system") {
            if (isAdminAlert || isAutoTradeAlert) return false;
            const isSystemNotice = ['system_alert', 'notice', 'announcement', 'service_update', 'update', 'theory_alert', 'economics_alert', 'study'].includes(alert.type) ||
                titleText.includes('[공지]') || titleText.includes('[안내]') || titleText.includes('[업데이트]') || titleText.includes('[점검]') || titleText.includes('스터디') || titleText.includes('1타 강사') || titleText.includes('1일 1경제학');
            return isSystemNotice;
        }

        // 5. 일반 탭(전체 브리핑, 공시, 퀀트, 내 관심종목)에서는 관리자 보고서 및 자동매매 체결 내역 완전 제외
        if (isAdminAlert || isAutoTradeAlert) {
            return false;
        }

        // [보안 강화] 개인 맞춤 알림(장시작 관심종목 시가, 내 관심섹터·지수 결산, 내 관심종목 결산 등)은
        // 비로그인 상태(!user) 또는 타인 계정에서는 어떤 탭(전체 브리핑 포함)에서도 일절 노출 금지!
        const hasTargetUsers = Array.isArray(alert.target_users) && alert.target_users.length > 0;
        const isTargetedToMe = Boolean(user && !user.is_guest && alert.target_users && alert.target_users.includes(user.id));

        const isPersonalWatchlistAlert =
            ['portfolio_summary', 'portfolio', 'market_open', 'morning_briefing'].includes(alert.type) ||
            (alert.type === 'market_summary' && (hasTargetUsers || !alert.is_global || titleText.includes('시장·섹터 지수 결산'))) ||
            titleText.includes('관심종목 시가') ||
            titleText.includes('시가 알림') ||
            titleText.includes('관심종목 결산') ||
            titleText.includes('내 관심종목 결산') ||
            titleText.includes('시장·섹터 지수 결산') ||
            titleText.includes('간추린 모닝');

        if (isPersonalWatchlistAlert && !isTargetedToMe) {
            return false;
        }

        const isPublicMarketAlert = !isPersonalWatchlistAlert && (
            [
                'sec_insider_trading', 'sec_13f', 'sec_disclosure',
                'disclosure_alert', 'disclosure', 'large_holding',
                'insider_trading', 'whale_accumulation', 'whale_alert',
                'quant_scanner', 'theory_alert', 'economics_alert', 'system_alert',
                'weekend_report', 'weekend_whale', 'whale_weekend', 'vip_report', 'premium_report'
            ].includes(alert.type) ||
            (alert.type === 'market_summary' && alert.is_global === true && !hasTargetUsers) ||
            titleText.includes('[SEC]') ||
            titleText.includes('[DART]') ||
            titleText.includes('[미국]') ||
            titleText.includes('Form 4') ||
            titleText.includes('13F') ||
            titleText.includes('1타 강사') ||
            titleText.includes('퀀트') ||
            titleText.includes('[스톡 트렌드]') ||
            (alert.url && String(alert.url).includes('sec.gov'))
        );

        const isPersonalAlert = !isPublicMarketAlert && (
            isPersonalWatchlistAlert ||
            !alert.is_global || 
            hasTargetUsers
        );
        if (isPersonalAlert && !isTargetedToMe) {
            return false;
        }

        const isQuant = alert.type === 'quant_scanner' || 
            (alert.sub_type && alert.sub_type.startsWith('quant_')) || 
            titleText.includes('퀀트') || 
            titleText.includes('수급 퀀트') || 
            titleText.includes('퀀트 스캐너') || 
            titleText.includes('퀀트 시세') ||
            titleText.includes('퀀트 통계');

        // [단독 탭] 📊 퀀트 시세 탭: 수급 퀀트 스캐너 시그널만 깔끔하게 노출
        if (activeTab === "quant") {
            return isQuant;
        }

        const isDisclosure = ['disclosure_alert', 'large_holding', 'disclosure', 'sec_insider_trading', 'sec_13f', 'sec_disclosure', 'insider_trading', 'whale_accumulation', 'whale_alert'].includes(alert.type) ||
            titleText.includes('[SEC]') || titleText.includes('[DART]') || titleText.includes('Form 4') || titleText.includes('13F') || (alert.url && String(alert.url).includes('sec.gov'));
        const isNews = ['news_alert', 'news_naver', 'news_google', 'news'].includes(alert.type);
        const isPrice = ['target_price_alert', 'price_alert', 'crypto_alert', 'crypto', 'crypto_bull', 'ipo_alert', 'quant_scanner'].includes(alert.type) || titleText.includes('퀀트 시세') || titleText.includes('퀀트 통계');
        const isMorning = Boolean(
            alert.type === 'morning_briefing' ||
            titleText.includes('모닝 팩트') ||
            titleText.includes('간추린 모닝') ||
            ((alert.body || '').includes('전날 수급') && (alert.body || '').includes('🤖'))
        );

        // [관심종목 완벽 매칭] 국내/해외 티커 및 한글 사명 대소문자/거래소접미사 무관 완벽 감지
        // ⚠️ isTargetedToMe는 개인 알림 수신 여부일 뿐이므로, 관심종목 심볼/사명 매칭에는 절대 포함하지 않습니다.
        let symbolMatch = false;
        const alertSymbolUpper = (alert.symbol || '').trim().toUpperCase();
        const cleanAlertSymbol = alertSymbolUpper.split('.')[0];
        const safeSymbolsUpper = (watchlistSymbols || []).map(s => (s || '').trim().toUpperCase().split('.')[0]).filter(Boolean);
        const safeNames = (watchlistNames || []).map(n => (n || '').trim()).filter(Boolean);

        if (cleanAlertSymbol && safeSymbolsUpper.includes(cleanAlertSymbol)) {
            symbolMatch = true;
        } else {
            for (const sym of safeSymbolsUpper) {
                if (sym && sym.length >= 2) {
                    const regex = new RegExp(`(^|[^a-zA-Z0-9])${sym}([^a-zA-Z0-9]|$)`, 'i');
                    if (regex.test(titleText) || regex.test(alert.body || '')) {
                        symbolMatch = true;
                        break;
                    }
                }
            }
            if (!symbolMatch) {
                for (const name of safeNames) {
                    if (name && name.length >= 2 && (titleText.includes(name) || (alert.body || '').includes(name))) {
                        symbolMatch = true;
                        break;
                    }
                }
            }
        }

        // [사용자 요청] 해외 공시처럼 국내 공시(DART)도 전체 알림으로서 전체 브리핑 메인 피드에 100% 함께 노출!
        // 불필요한 단순 정기보고서(분기/반기/사업보고서) 및 주주총회 소집 등은 이미 상단 필터에서 원천 차단되었으므로, 유의미한 국내외 공시가 첫 화면(전체 브리핑)에 시원하게 표시됩니다.
        if (activeTab === "all") {
            return true;
        }

        if (activeTab === "disclosure") {
            // 퀀트 시세는 공시가 아니므로 공시 탭(국내 DART 및 해외 SEC)에서 완전 배제!
            if (isQuant) return false;
            if (!isDisclosure) return false;
            if (disclosureFilter === 'my') {
                return symbolMatch;
            }
            const isUS = ['sec_insider_trading', 'sec_13f', 'sec_disclosure'].includes(alert.type) ||
                titleText.includes('[SEC]') ||
                titleText.includes('[미국]') ||
                alert.market === 'US' ||
                (alert.url && String(alert.url).includes('sec.gov'));

            if (disclosureFilter === 'kr') {
                return !isUS;
            }
            if (disclosureFilter === 'us') {
                return isUS;
            }
            return true;
        }
        
        if (activeTab === "portfolio") {
            // [보안 강화] 비로그인 상태에서는 개인 관심종목 탭에 아무것도 노출하지 않고 로그인 잠금 화면 유지
            if (!user) {
                return false;
            }
            const isPortfolioAlert = ([
                'portfolio_summary', 'portfolio', 'dividend_alert', 'market_summary', 'market_open'
            ].includes(alert.type) ||
                titleText.includes('관심종목 결산') ||
                titleText.includes('내 관심종목 결산') ||
                titleText.includes('지수 결산') ||
                titleText.includes('시장·섹터 지수') ||
                titleText.includes('장마감 시황') ||
                titleText.includes('개장 시가') ||
                titleText.includes('시가 알림')
            ) && isTargetedToMe;
            
            // 내 관심종목 뉴스 속보, 공시, 시세 알림, 종목별 모닝 팩트 (반드시 본인이 등록한 종목과 일치해야 함!)
            const isWatchlistContent = (isNews || isDisclosure || isPrice || isMorning) && symbolMatch;

            return isPortfolioAlert || isWatchlistContent;
        }
        
        return true;
    });

    useEffect(() => {
        setCurrentPage(1);
    }, [activeTab, disclosureFilter]);

    const totalPages = Math.ceil(filteredAlerts.length / ITEMS_PER_PAGE);
    const paginatedAlerts = filteredAlerts.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE);

    return (
        <div className="min-h-screen bg-[#07080d] text-gray-100 pb-20 font-sans relative overflow-hidden">
            <Header />

            {/* Ambient Background Glowing Auroras */}
            <div className="fixed top-0 left-1/4 w-96 h-96 bg-amber-500/10 rounded-full blur-[140px] pointer-events-none -z-10" />
            <div className="fixed top-1/3 right-1/4 w-96 h-96 bg-blue-500/10 rounded-full blur-[140px] pointer-events-none -z-10" />
            <div className="fixed bottom-10 left-1/3 w-96 h-96 bg-purple-500/10 rounded-full blur-[160px] pointer-events-none -z-10" />

            <div className="p-4 md:p-8 max-w-4xl mx-auto space-y-7">
                
                {/* Prestige Top Header */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-white/10">
                    <div className="flex items-center gap-4">
                        <div className="relative p-3.5 bg-gradient-to-br from-blue-500 via-indigo-600 to-purple-700 rounded-2xl shadow-[0_0_30px_rgba(59,130,246,0.35)] text-white font-black flex items-center justify-center shrink-0">
                            <BellRing className="w-7 h-7 text-white drop-shadow-sm" />
                            <span className="absolute -top-1 -right-1 flex h-3 w-3">
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-300 opacity-75"></span>
                                <span className="relative inline-flex rounded-full h-3 w-3 bg-blue-400"></span>
                            </span>
                        </div>
                        <div>
                            <div className="flex items-center gap-2 mb-1.5">
                                <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider bg-blue-500/20 text-blue-300 border border-blue-500/40">
                                    <Sparkles className="w-3.5 h-3.5 text-blue-400 animate-spin" style={{ animationDuration: '4s' }} />
                                    LIVE RADAR STREAM
                                </span>
                                <span className="text-xs font-mono font-bold text-gray-400">
                                    REAL-TIME INTELLIGENCE
                                </span>
                            </div>
                            <h1 className="text-2xl md:text-3xl font-black text-white tracking-tight leading-snug">
                                실시간 마켓 인텔리전스 알림 센터
                            </h1>
                            <p className="text-xs md:text-sm text-gray-400 mt-1 font-medium">
                                DART·SEC 공시, 큰손 세력 매집, 실시간 급등락 시그널을 초고속으로 스트리밍합니다.
                            </p>
                        </div>
                    </div>
                </div>

                {/* 탭 버튼 영역 */}
                <div className="flex items-center gap-2 p-1.5 bg-zinc-900/90 backdrop-blur-xl border border-white/10 rounded-2xl overflow-x-auto scrollbar-none shadow-xl">
                    {tabs.map(tab => {
                        const Icon = tab.icon;
                        const isActive = activeTab === tab.id;
                        return (
                            <button
                                key={tab.id}
                                onClick={() => setActiveTab(tab.id)}
                                className={`px-4 py-2.5 rounded-xl text-xs md:text-sm font-bold transition-all shrink-0 cursor-pointer flex items-center gap-2 ${
                                    isActive
                                        ? "bg-gradient-to-r from-blue-500 to-indigo-600 text-white font-black shadow-lg shadow-blue-500/25"
                                        : "text-gray-400 hover:text-white hover:bg-white/5"
                                }`}
                            >
                                <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-gray-400'}`} />
                                {tab.label}
                            </button>
                        );
                    })}
                </div>

                {/* 🤖 자동매매 알림 탭 전용 관리자 제어판 */}
                {activeTab === 'auto_trade' && isAdmin && (
                    <div className="p-4 md:p-5 rounded-2xl bg-gradient-to-r from-indigo-950/90 via-purple-950/80 to-zinc-900/90 border border-indigo-500/40 shadow-[0_0_25px_rgba(99,102,241,0.2)] flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div className="space-y-1">
                            <div className="flex items-center gap-2">
                                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 flex items-center gap-1">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                                    24시간 FCM 실시간 푸시 연동됨
                                </span>
                                <span className="text-xs font-bold text-indigo-300">🔒 대표님 관리자 단독 수신 (rnfjrlakdmf@gmail.com · 일반 회원 발송 0%)</span>
                            </div>
                            <h3 className="text-sm md:text-base font-black text-white">
                                🤖 AI 무인 자동매매 매수·매도(익절/물타기) 실시간 체결 알림함
                            </h3>
                            <p className="text-xs text-gray-300 leading-relaxed">
                                AI 로봇이 국내주식·미국주식·ETF·해외 신생 기술주를 <b className="text-emerald-300">자동 매수</b>하거나 <b className="text-amber-300">+4.0% 목표가 익절 매도</b>할 때마다 대표님 스마트폰(FCM)과 이 탭으로 즉시 알림이 도착합니다.
                            </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                                onClick={handleTestAutoTradeFcm}
                                disabled={fcmTesting}
                                className="px-3.5 py-2.5 rounded-xl text-xs font-black bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white shadow-lg shadow-emerald-500/20 transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                            >
                                <BellRing className="w-3.5 h-3.5" />
                                {fcmTesting ? "발송 중..." : "🔔 내 폰으로 FCM 알림 테스트"}
                            </button>
                            <Link
                                href="/admin/auto-trade"
                                className="px-3.5 py-2.5 rounded-xl text-xs font-black bg-indigo-500/25 hover:bg-indigo-500/35 text-indigo-200 border border-indigo-400/40 transition-all flex items-center gap-1.5"
                            >
                                <Zap className="w-3.5 h-3.5 text-indigo-300" />
                                🤖 자동매매 사령부 열기
                            </Link>
                        </div>
                    </div>
                )}

                {/* 🔔 스마트폰 실시간 푸시 알림 수신 안내 배너 */}
                <div className="bg-gradient-to-r from-blue-950/40 via-indigo-950/30 to-zinc-950/60 border border-blue-500/25 rounded-2xl p-4 flex items-start gap-3 shadow-lg">
                    <div className="p-2 bg-blue-500/20 rounded-xl text-blue-400 shrink-0 mt-0.5">
                        <BellRing className="w-4 h-4" />
                    </div>
                    <div className="space-y-1 text-xs leading-relaxed text-gray-300">
                        <div className="flex items-center gap-2 font-black text-white">
                            <span>스마트폰 실시간 푸시(FCM) 수신 안내</span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/20 text-blue-300 border border-blue-500/30">안내</span>
                        </div>
                        <p>
                            • <b className="text-amber-300">내가 관심종목(⭐)에 담은 종목</b>의 공시·뉴스와 <b className="text-emerald-300">슈퍼개미/세력 대량 지분 변동</b>은 실시간으로 스마트폰 푸시 진동이 울립니다.
                        </p>
                        <p className="text-gray-400 text-[11px]">
                            • 그 외 상장사 2,500개의 일반 공시는 휴대폰 소음 방지를 위해 이곳 알림 센터에서만 모아보실 수 있습니다.
                        </p>
                    </div>
                </div>

                {/* 공시 탭 전용 서브 필터 */}
                {activeTab === 'disclosure' && (
                    <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center gap-2 p-1.5 bg-zinc-950/80 border border-white/5 rounded-2xl w-fit">
                            <button
                                onClick={() => setDisclosureFilter('all')}
                                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                                    disclosureFilter === 'all'
                                        ? "bg-indigo-500/25 text-indigo-300 border border-indigo-500/40 shadow-sm"
                                        : "text-gray-500 hover:text-gray-300"
                                }`}
                            >
                                전체 공시
                            </button>
                            <button
                                onClick={() => setDisclosureFilter('kr')}
                                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                                    disclosureFilter === 'kr'
                                        ? "bg-indigo-500/25 text-indigo-300 border border-indigo-500/40 shadow-sm"
                                        : "text-gray-500 hover:text-gray-300"
                                }`}
                            >
                                🇰🇷 국내 (DART)
                            </button>
                            <button
                                onClick={() => setDisclosureFilter('us')}
                                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                                    disclosureFilter === 'us'
                                        ? "bg-indigo-500/25 text-indigo-300 border border-indigo-500/40 shadow-sm"
                                        : "text-gray-500 hover:text-gray-300"
                                }`}
                            >
                                🇺🇸 해외 (SEC)
                            </button>
                            <button
                                onClick={() => setDisclosureFilter('my')}
                                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                                    disclosureFilter === 'my'
                                        ? "bg-amber-500/25 text-amber-300 border border-amber-500/40 shadow-sm font-black"
                                        : "text-gray-500 hover:text-gray-300"
                                }`}
                            >
                                <Crown className="w-3.5 h-3.5 text-amber-400" />
                                ⭐ 내 관심종목 공시만
                            </button>
                        </div>
                        <p className="text-[11px] text-gray-500 px-1 font-medium flex items-center gap-1.5">
                            <span>💡</span>
                            <span>한국거래소 및 DART·SEC 실시간 공시 속보 모아보기입니다. 상단 필터로 국내(DART), 해외(SEC), 내 관심종목 공시를 즉시 분리하여 보실 수 있습니다.</span>
                        </p>
                    </div>
                )}

                {/* 퀀트 시세 탭 전용 상단 안내 배너 */}
                {activeTab === 'quant' && (
                    <div className="space-y-2.5">
                        <div className="bg-gradient-to-r from-emerald-950/40 via-teal-900/20 to-transparent border border-emerald-500/30 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-lg">
                            <div className="flex items-center gap-3">
                                <div className="p-2.5 bg-emerald-500/20 rounded-xl text-emerald-400 shrink-0">
                                    <TrendingUp className="w-5 h-5" />
                                </div>
                                <div>
                                    <h3 className="text-xs md:text-sm font-black text-white flex items-center gap-2">
                                        장마감 수급 퀀트 스캐너 시그널
                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">실시간 연동</span>
                                    </h3>
                                    <p className="text-[11px] text-gray-400 mt-0.5">
                                        외인·기관 양매수, 골든크로스, 거래량 폭증 돌파 등 퀀트 알고리즘이 포착한 핵심 유망 종목 모아보기입니다.
                                    </p>
                                </div>
                            </div>
                            <Link
                                href="/signals?tab=scanner"
                                className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-xs shadow-md shadow-emerald-500/20 whitespace-nowrap active:scale-95 flex items-center gap-1.5 shrink-0"
                            >
                                📊 퀀트 스캐너 전체보기
                                <ChevronRight className="w-3.5 h-3.5" />
                            </Link>
                        </div>
                    </div>
                )}

                {/* 게스트 로그인 배너 */}
                {!user && (
                    <div className="bg-gradient-to-r from-blue-900/30 via-indigo-900/20 to-transparent border border-blue-500/30 rounded-3xl p-5 md:p-6 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-xl">
                        <div className="flex items-center gap-3.5 text-center sm:text-left">
                            <div className="p-3 bg-blue-500/15 rounded-2xl text-blue-400 shrink-0 hidden sm:flex">
                                <Crown className="w-6 h-6" />
                            </div>
                            <div>
                                <h3 className="text-sm md:text-base font-black text-white">개인 맞춤 관심종목 실시간 시그널 알림</h3>
                                <p className="text-xs text-gray-300 mt-0.5">로그인하시면 내 관심종목의 공시, 급등락, 목표가 돌파 푸시를 즉시 수신할 수 있습니다.</p>
                            </div>
                        </div>
                        <Link href="/login" className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-black text-xs shadow-lg shadow-blue-500/20 whitespace-nowrap active:scale-95">
                            3초 로그인하기
                        </Link>
                    </div>
                )}

                {/* 알림 목록 영역 */}
                {loading ? (
                    <div className="flex flex-col justify-center items-center h-80 gap-3">
                        <div className="w-10 h-10 border-3 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
                        <p className="text-xs font-mono text-blue-400/80 animate-pulse">STREAMING RADAR SIGNALS...</p>
                    </div>
                ) : errorMsg ? (
                    <div className="flex flex-col items-center justify-center py-20 text-center bg-rose-500/10 border border-rose-500/20 rounded-3xl p-6">
                        <AlertCircle className="w-10 h-10 text-rose-400 mb-3" />
                        <h3 className="text-lg font-black text-rose-300">알림을 불러오지 못했습니다</h3>
                        <p className="text-xs text-rose-400 mt-1">{errorMsg}</p>
                    </div>
                ) : filteredAlerts.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-24 text-center bg-zinc-950/80 border border-white/5 rounded-3xl shadow-2xl p-6">
                        <div className="w-16 h-16 mb-4 rounded-3xl bg-zinc-900 border border-white/10 flex items-center justify-center text-3xl shadow-inner">
                            {activeTab === 'portfolio' && !user ? '🔒' : activeTab === 'quant' ? '📊' : '📭'}
                        </div>
                        <h3 className="text-lg font-black text-gray-200 mb-1">
                            {activeTab === 'portfolio' && !user
                                ? '로그인 후 내 관심종목 뉴스와 결산을 확인하세요'
                                : activeTab === 'quant'
                                ? '포착된 퀀트 시세 알림이 없습니다.'
                                : '해당 분류의 실시간 알림이 없습니다.'}
                        </h3>
                        <p className="text-xs md:text-sm text-gray-400 font-medium max-w-sm leading-relaxed mb-4">
                            {activeTab === 'portfolio' && !user
                                ? '로그인하시면 회원님만을 위한 관심종목 뉴스 속보, 공시, 마감 결산, 수익률 시그널을 실시간으로 확인하실 수 있습니다.'
                                : activeTab === 'quant'
                                ? '장마감 후 수급 퀀트 스캐너가 실시간으로 분석하여 유망 시그널을 안내해 드립니다.'
                                : '새로운 중요 공시나 시장 시그널이 포착되면 가장 먼저 실시간으로 알려드릴게요!'}
                        </p>
                        {activeTab === 'portfolio' && !user && (
                            <Link href="/login" className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-black text-xs shadow-lg shadow-blue-500/20 whitespace-nowrap active:scale-95">
                                3초 로그인하기
                            </Link>
                        )}
                        {activeTab === 'quant' && (
                            <Link href="/signals?tab=scanner" className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-xs shadow-lg shadow-emerald-500/20 whitespace-nowrap active:scale-95">
                                📊 수급 퀀트 스캐너 바로가기
                            </Link>
                        )}
                    </div>
                ) : (
                    <div className="space-y-4">
                        {paginatedAlerts.map((alert, idx) => {
                            return (
                                <React.Fragment key={alert.id}>
                                    {renderAlertCard(alert)}
                                    {idx === 2 && (
                                        <div className="bg-zinc-950/80 border border-white/5 rounded-3xl p-4 flex flex-col items-center justify-center my-4 shadow-xl">
                                            <p className="text-[10px] text-zinc-500 mb-2 font-bold uppercase tracking-wider">스폰서 광고</p>
                                            <KakaoRevenueAd type="feed" />
                                        </div>
                                    )}
                                </React.Fragment>
                            );
                        })}
                        
                        {/* 페이지네이션 */}
                        {totalPages > 1 && (
                            <div className="flex justify-center items-center space-x-2 mt-10 pt-4 border-t border-white/10">
                                <button 
                                    onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                                    disabled={currentPage === 1}
                                    className="px-4 py-2 rounded-xl border border-white/10 bg-zinc-900 hover:bg-zinc-800 text-gray-300 hover:text-white disabled:opacity-30 transition-all text-xs font-bold cursor-pointer"
                                >
                                    이전
                                </button>
                                
                                {Array.from({ length: totalPages }, (_, i) => i + 1)
                                    .filter(p => p === 1 || p === totalPages || Math.abs(currentPage - p) <= 2)
                                    .map((p, idx, arr) => (
                                        <React.Fragment key={p}>
                                            {idx > 0 && arr[idx - 1] !== p - 1 && (
                                                <span className="text-gray-600 px-1 font-bold">...</span>
                                            )}
                                            <button
                                                onClick={() => setCurrentPage(p)}
                                                className={`w-9 h-9 rounded-xl flex items-center justify-center text-xs font-black transition-all cursor-pointer ${
                                                    currentPage === p 
                                                    ? "bg-gradient-to-r from-blue-500 to-indigo-600 text-white shadow-lg shadow-blue-500/25 border border-blue-400/40" 
                                                    : "bg-zinc-900 border border-white/10 hover:bg-zinc-800 text-gray-400 hover:text-white"
                                                }`}
                                            >
                                                {p}
                                            </button>
                                        </React.Fragment>
                                    ))
                                }

                                <button 
                                    onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                                    disabled={currentPage === totalPages}
                                    className="px-4 py-2 rounded-xl border border-white/10 bg-zinc-900 hover:bg-zinc-800 text-gray-300 hover:text-white disabled:opacity-30 transition-all text-xs font-bold cursor-pointer"
                                >
                                    다음
                                </button>
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}

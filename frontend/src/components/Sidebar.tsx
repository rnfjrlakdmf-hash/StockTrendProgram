"use client";

import { API_BASE_URL } from "@/lib/config";
import Link from "next/link";
import React, { useState, useEffect } from "react";
import { Star, Flame, TrendingUp, TrendingDown, LayoutDashboard, Newspaper, Compass, Settings, Bell, MessageSquare, LineChart, Crown, Zap, X, Network, Sparkles, UserCheck, Shield, CalendarDays, Menu, PlayCircle, Timer, History, BarChart3, Activity, Users, Globe, HelpCircle, List, Gift, Gem, BookOpen, Send, ChevronDown, ChevronRight, Trophy, Calculator, Rocket, FlaskConical, GraduationCap } from "lucide-react";
import { usePathname } from "next/navigation";
import { App } from '@capacitor/app';
import MarketClock from "./MarketClock";
import { requestPayment } from "@/lib/payment";
import { useAuth, isAdminEmail } from "@/context/AuthContext";
import LoginModal from "./LoginModal";

const navigationGroups: {
    groupName: string;
    adminOnlyGroup?: boolean;
    items: any[];
}[] = [
    {
        groupName: "👑 대표이사 전용 집무실",
        adminOnlyGroup: true,
        items: [
            { name: "대표이사 집무실 · 임원회의", href: "/ceo-office", icon: Crown, desc: "5인의 AI 임원진이 대면 보고하고 종목별 끝장 토론 및 리포트 결재를 올리는 대표이사 전용 시스템입니다.", badge: "대표전용", adminOnly: true, nofollow: true },
            { name: "AI 매매 전략 자율 연습장", href: "/ceo-office?tab=lab", icon: FlaskConical, desc: "매매 규칙을 5년 주가로 시험하고 스스로 규칙을 교정하는 AI 매매 전략 랩입니다.", badge: "전략랩", adminOnly: true, nofollow: true },
            { name: "13인 AI 헤지펀드 관제실", href: "/admin/hedge-fund", icon: Users, desc: "AI 직원 13명이 차트·수급·뉴스·기사 본문을 토론하고 진입·목표·손절가를 판정해 자동매매에 투입합니다.", badge: "13인AI", adminOnly: true, nofollow: true },
            { name: "AI 자동매매 사령부", href: "/admin/auto-trade", icon: Zap, desc: "실시간 계좌 보호 사이드카·가상/실전 자동매매 및 전략랩 45초 감시 제어판입니다.", badge: "AUTO", adminOnly: true, nofollow: true },
            { name: "관리자 센터", href: "/admin", icon: Shield, desc: "시스템 운영 현황, 사용자·푸시·방문자 리포트를 관리하는 관리자 센터입니다.", badge: "ADMIN", adminOnly: true, nofollow: true },
        ]
    },
    {
        groupName: "금융 리서치 & 교육 아카데미",
        items: [
            { name: "통합 대시보드", href: "/", icon: LayoutDashboard, desc: "거시경제 핵심 지표, 최신 금융 칼럼 및 투자 지식 아카이브를 한눈에 확인합니다.", badge: "HOME" },
            { name: "매일 1일 1경제학 공부방", href: "/economics", icon: GraduationCap, desc: "초보자도 하루 5분, 주제가 단 하나도 겹치지 않게 매일 하나씩 일상 비유·그림·퀴즈로 배우는 180일+ 경제학 아카데미입니다.", badge: "매일1강" },
            { name: "전문가 마켓 리서치 칼럼", href: "/blog", icon: Newspaper, desc: "국내·미국 증시 거시경제 시황과 기업 재무·산업 트렌드를 깊이 있게 해설하는 데일리 리서치 칼럼입니다.", badge: "매일발행" },
            { name: "차트·재무 스터디 아카데미", href: "/theory", icon: BookOpen, desc: "캔들 차트, 이동평균선, RSI·MACD 보조지표와 재무 분석 원리를 체계적으로 학습합니다.", badge: "119강" },
            { name: "주식 투자 용어 백과 (46선)", href: "/guide", icon: HelpCircle, desc: "PER·PBR·ROE 기업 가치평가부터 DART 전자공시 독해, FOMC 거시지표까지 총망라한 46대 필수 백과사전입니다.", badge: "46선" },
            { name: "산업 밸류체인 리서치", href: "/theme/semiconductor", icon: Sparkles, desc: "AI 반도체, 2차전지, 원전·SMR, 방산, 바이오 등 20대 핵심 산업의 밸류체인과 리스크를 분석합니다.", badge: "20대산업" },
            { name: "스마트 주식 계산기", href: "/calculator", icon: Calculator, desc: "분할매수 평단가 시뮬레이션과 배당소득세(15.4%)·ISA 절세 배당금 현금흐름을 계산합니다.", badge: "무료" },
            { name: "서비스 소개 · 편집 원칙", href: "/about", icon: UserCheck, desc: "스마트 투자 비서 운영팀, 공공데이터 출처 및 4단계 팩트체크 편집 기준을 안내합니다." },
            { name: "문의 및 정정 요청", href: "/contact", icon: MessageSquare, desc: "콘텐츠 오류 정정 요청 및 서비스 이용 문의를 접수합니다." },
        ]
    },
    {
        groupName: "실시간 시세 & 데이터 도구",
        items: [
            { name: "글로벌 마켓 시그널", href: "/signals", icon: Activity, desc: "달러 환율, 국제 유가, 금값 및 주요 글로벌 거시경제 지표 현황을 확인합니다.", badge: "LIVE", nofollow: true },
            { name: "장마감 수급 스캐너", href: "/signals?tab=scanner", icon: Flame, desc: "정규장 마감 수급 집중주 및 기술적 지표 통계를 정량적으로 조회합니다.", nofollow: true },
            { name: "종목 발굴 & 수급 분석", href: "/discovery", icon: Compass, desc: "기관 및 외국인 투자자의 순매수 통계와 재무 지표를 기반으로 종목을 탐색합니다.", nofollow: true },
            { name: "실시간 테마 트래커", href: "/theme", icon: Sparkles, desc: "오늘 시장에서 거래대금이 집중되는 주요 테마 그룹 동향을 조회합니다.", nofollow: true },
            { name: "기술적 패턴 분석", href: "/pattern", icon: LineChart, desc: "골든크로스, 지지선·저항선, 캔들 차트 패턴을 정량 분석합니다.", nofollow: true },
            { name: "기업 펀더멘탈 분석", href: "/analysis", icon: BarChart3, desc: "회사의 실적, 부채, 밸류에이션 등 재무 건전성을 체계적으로 조회합니다.", nofollow: true },
            { name: "글로벌 서플라이 체인", href: "/supply-chain", icon: Network, desc: "기업 간 부품 공급망 및 밸류체인 연결 구조를 한눈에 확인합니다.", nofollow: true },
            { name: "국내·해외 ETF 비교", href: "/etf", icon: Activity, desc: "시장 지수 및 유망 산업에 분산 투자할 수 있는 국내외 ETF를 비교합니다.", nofollow: true },
            { name: "미국 혁신 신생기업", href: "/emerging", icon: Rocket, desc: "우주항공, 양자컴, 차세대 AI 등 미국 혁신 기술 기업을 정리합니다.", nofollow: true },
            { name: "국내·해외 전 자산군 리서치", href: "/research", icon: Globe, desc: "국내외 종목, ETF 및 글로벌 선물 리서치 데이터를 통합 조회합니다.", nofollow: true },
            { name: "일간 퀀트 수급 리포트", href: "/premium", icon: Gem, desc: "외국인과 기관의 순매수 통계를 정리한 데이터 리포트입니다.", nofollow: true },
            { name: "주간 마켓 인사이트", href: "/weekend-report", icon: Newspaper, desc: "한 주간의 증시 핵심 흐름과 차주 거시경제 일정을 요약합니다.", nofollow: true },
            { name: "주간 메이저 수급 리포트", href: "/weekend-whale", icon: Crown, desc: "주간 단위 외국인·기관 순매수 상위 섹터 통계를 정리합니다.", nofollow: true },
        ]
    },
    {
        groupName: "내 투자 도구 (로그인)",
        items: [
            { name: "스마트 관심종목", href: "/watchlist", icon: Star, desc: "관심 등록한 종목들의 최신 시세와 공시 일정을 모아봅니다.", nofollow: true },
            { name: "포트폴리오 자산 진단", href: "/portfolio", icon: Shield, desc: "보유 종목의 비중과 섹터 편중도를 점검합니다.", nofollow: true },
            { name: "수익률 리더보드", href: "/ranking", icon: Trophy, desc: "포트폴리오 성과 통계를 확인합니다.", nofollow: true },
        ]
    }
];

export default function Sidebar() {
    const pathname = usePathname();
    const { user, logout, isMigrating } = useAuth();
    const [showLoginModal, setShowLoginModal] = useState(false);
    const [activeTooltip, setActiveTooltip] = useState<string | null>(null);
    // 핵심 금융 리서치·교육 아카데미 메뉴만 기본 펼침 (실시간 도구·로그인 전용 메뉴는 1클릭 확장)
    const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
        const isToolPath = ['/signals', '/discovery', '/theme', '/pattern', '/analysis', '/supply-chain', '/etf', '/emerging', '/research', '/premium', '/weekend-report', '/weekend-whale'].some(
            (p) => pathname === p || (p !== '/theme' && pathname?.startsWith(`${p}/`))
        );
        const isPersonalPath = ['/watchlist', '/portfolio', '/ranking'].some(
            (p) => pathname === p || pathname?.startsWith(`${p}/`)
        );
        return {
            "👑 대표이사 전용 집무실": true,
            "금융 리서치 & 교육 아카데미": true,
            "실시간 시세 & 데이터 도구": isToolPath,
            "내 투자 도구 (로그인)": isPersonalPath,
        };
    });

    const toggleGroup = (groupName: string) => {
        setOpenGroups(prev => ({ ...prev, [groupName]: !prev[groupName] }));
    };

    const [clocks, setClocks] = useState({
        korTime: "", usaTime: "", jpnTime: "", ukTime: "",
        isKorOpen: false, isUsaOpen: false, isJpnOpen: false, isUkOpen: false
    });

    useEffect(() => {
        const updateClocks = () => {
            const now = new Date();
            
            // 1. Seoul Time Calculation
            const korStr = new Intl.DateTimeFormat('en-US', {
                timeZone: 'Asia/Seoul',
                year: 'numeric', month: 'numeric', day: 'numeric',
                hour: 'numeric', minute: 'numeric', second: 'numeric',
                hour12: false
            }).format(now);
            const korDate = new Date(korStr);
            const korHours = korDate.getHours();
            const korMinutes = korDate.getMinutes();
            const korDay = korDate.getDay();
            
            const korTotalMinutes = korHours * 60 + korMinutes;
            const korOpenMinutes = 9 * 60 + 0;
            const korCloseMinutes = 15 * 60 + 30;
            const isKorTimeOpen = korTotalMinutes >= korOpenMinutes && korTotalMinutes < korCloseMinutes;
            const isKorWeekday = korDay !== 0 && korDay !== 6;
            
            const y = korDate.getFullYear();
            const m = String(korDate.getMonth() + 1).padStart(2, '0');
            const d = String(korDate.getDate()).padStart(2, '0');
            const dateStr = `${y}-${m}-${d}`;
            const KR_HOLIDAYS = [
                "2025-01-01", "2025-01-27", "2025-01-28", "2025-01-29",
                "2025-03-03", "2025-05-05", "2025-05-06", "2025-06-06",
                "2025-08-15", "2025-10-03", "2025-10-06", "2025-10-07",
                "2025-10-08", "2025-10-09", "2025-12-25"
            ];
            const isKorHoliday = KR_HOLIDAYS.includes(dateStr);
            const isKorOpen = isKorTimeOpen && isKorWeekday && !isKorHoliday;

            // 2. New York Time Calculation
            const usaStr = new Intl.DateTimeFormat('en-US', {
                timeZone: 'America/New_York',
                year: 'numeric', month: 'numeric', day: 'numeric',
                hour: 'numeric', minute: 'numeric', second: 'numeric',
                hour12: false
            }).format(now);
            const usaDate = new Date(usaStr);
            const usaHours = usaDate.getHours();
            const usaMinutes = usaDate.getMinutes();
            const usaDay = usaDate.getDay();
            
            const usaTotalMinutes = usaHours * 60 + usaMinutes;
            const usaOpenMinutes = 9 * 60 + 30;
            const usaCloseMinutes = 16 * 60 + 0;
            const isUsaTimeOpen = usaTotalMinutes >= usaOpenMinutes && usaTotalMinutes < usaCloseMinutes;
            const isUsaWeekday = usaDay !== 0 && usaDay !== 6;
            const isUsaOpen = isUsaTimeOpen && isUsaWeekday;

            // 3. Tokyo Time Calculation
            const jpnStr = new Intl.DateTimeFormat('en-US', {
                timeZone: 'Asia/Tokyo',
                year: 'numeric', month: 'numeric', day: 'numeric',
                hour: 'numeric', minute: 'numeric', second: 'numeric',
                hour12: false
            }).format(now);
            const jpnDate = new Date(jpnStr);
            const jpnHours = jpnDate.getHours();
            const jpnMinutes = jpnDate.getMinutes();
            const jpnDay = jpnDate.getDay();
            const jpnTotalMinutes = jpnHours * 60 + jpnMinutes;
            const jpnOpenMinutes = 9 * 60 + 0;
            const jpnCloseMinutes = 15 * 60 + 0;
            const isJpnTimeOpen = jpnTotalMinutes >= jpnOpenMinutes && jpnTotalMinutes < jpnCloseMinutes;
            const isJpnWeekday = jpnDay !== 0 && jpnDay !== 6;
            const isJpnOpen = isJpnTimeOpen && isJpnWeekday;

            // 4. London Time Calculation
            const ukStr = new Intl.DateTimeFormat('en-US', {
                timeZone: 'Europe/London',
                year: 'numeric', month: 'numeric', day: 'numeric',
                hour: 'numeric', minute: 'numeric', second: 'numeric',
                hour12: false
            }).format(now);
            const ukDate = new Date(ukStr);
            const ukHours = ukDate.getHours();
            const ukMinutes = ukDate.getMinutes();
            const ukDay = ukDate.getDay();
            const ukTotalMinutes = ukHours * 60 + ukMinutes;
            const ukOpenMinutes = 8 * 60 + 0;
            const ukCloseMinutes = 16 * 60 + 30;
            const isUkTimeOpen = ukTotalMinutes >= ukOpenMinutes && ukTotalMinutes < ukCloseMinutes;
            const isUkWeekday = ukDay !== 0 && ukDay !== 6;
            const isUkOpen = isUkTimeOpen && isUkWeekday;

            const formatTime = (date: Date) => {
                const hh = String(date.getHours()).padStart(2, '0');
                const mm = String(date.getMinutes()).padStart(2, '0');
                const ss = String(date.getSeconds()).padStart(2, '0');
                return `${hh}:${mm}:${ss}`;
            };

            setClocks({
                korTime: formatTime(korDate),
                usaTime: formatTime(usaDate),
                jpnTime: formatTime(jpnDate),
                ukTime: formatTime(ukDate),
                isKorOpen, isUsaOpen, isJpnOpen, isUkOpen
            });
        };

        updateClocks();
        const interval = setInterval(updateClocks, 1000);
        return () => clearInterval(interval);
    }, []);

    // [New] Global Login Modal Trigger Listener
    useEffect(() => {
        const handleOpenLogin = () => setShowLoginModal(true);
        window.addEventListener('open-login-modal', handleOpenLogin);
        return () => window.removeEventListener('open-login-modal', handleOpenLogin);
    }, []);

    // [New] Mobile Sidebar Trigger Listener
    useEffect(() => {
        const handleOpenMobileSidebar = () => setIsMobileOpen(true);
        window.addEventListener('open-mobile-sidebar', handleOpenMobileSidebar);
        return () => window.removeEventListener('open-mobile-sidebar', handleOpenMobileSidebar);
    }, []);
    const [showProModal, setShowProModal] = useState(false);
    const [exchangeRate, setExchangeRate] = useState<number>(1450); // Default fallback
    const [isMobileOpen, setIsMobileOpen] = useState(false);
    const [mounted, setMounted] = useState(false);
    const [isPro, setIsPro] = useState(false);
    const [timeLeftStr, setTimeLeftStr] = useState<string | null>(null);

    // [New] Watchlist Preview State
    const [watchlistPreview, setWatchlistPreview] = useState<any[]>([]);

    useEffect(() => {
        setMounted(true);
    }, []);

    useEffect(() => {
        const fetchExchangeRate = async () => {
            try {
                const res = await fetch(`${API_BASE_URL}/api/market/status`);

                // [Fix] Check response status before parsing
                if (!res.ok) {
                    // Silently use fallback exchange rate
                    return;
                }

                const data = await res.json();
                if (data.status === "success" && data.data.details?.usd) {
                    const usdRaw = data.data.details.usd;
                    const rate = parseFloat(String(usdRaw).replace(/,/g, ''));
                    if (!isNaN(rate)) setExchangeRate(rate);
                }
            } catch (err) {
                // [Fix] Silently ignore - fallback exchange rate (1450) is already set
            }
        };

        fetchExchangeRate();
    }, []);

    const proPriceUsd = 3.5;
    const proPriceKrw = Math.floor(proPriceUsd * exchangeRate / 10) * 10; // 10원 단위 절사

    // [Android] Back Button Handler
    useEffect(() => {
        let listener: any;
        const setupBack = async () => {
            listener = await App.addListener('backButton', () => {
                // 1. Check if FCM Settings Modal is open
                const fcmModal = document.getElementById('fcm-settings-modal');
                if (fcmModal && fcmModal.getAttribute('data-open') === 'true') {
                    const closeBtn = document.getElementById('fcm-modal-close-btn');
                    if (closeBtn) {
                        closeBtn.click();
                        return;
                    }
                }

                // 2. Default navigation logic
                const path = window.location.pathname;
                if (path === '/' || path === '/discovery' || path === '/auth/login') {
                    App.exitApp();
                } else {
                    window.history.back();
                }
            });
        };
        setupBack();
        return () => { if (listener) listener.remove(); };
    }, []);

    // [New] Real-time Countdown Timer
    useEffect(() => {
        const updateTimer = () => {
            // [v4.1] 애드센스 승인 전까지 전면 무료 개방 안내 표시
            setIsPro(true);
            setTimeLeftStr("🎉 출시 기념 전면 무료 개방 중!");
        };

        updateTimer();
    }, [user]);

    // [New] Watchlist Synchronizer
    useEffect(() => {
        const fetchWatchlist = async () => {
            if (!user || isMigrating) {
                setWatchlistPreview([]);
                return;
            }
            try {
                const res = await fetch(`${API_BASE_URL}/api/watchlist`, {
                    headers: { "X-User-ID": user.id || (user as any).uid }
                });
                const json = await res.json();
                if (json.status === "success") {
                    // Limit to top 5 recent items
                    setWatchlistPreview(json.data.slice(0, 5));
                }
            } catch (err) {
                console.error("Failed to fetch sidebar watchlist:", err);
            }
        };

        fetchWatchlist();

        // Listen for internal changes (Discovery page toggle)
        window.addEventListener('watchlistChanged', fetchWatchlist);
        return () => window.removeEventListener('watchlistChanged', fetchWatchlist);
    }, [user, isMigrating]);

    const [freeTrialCount, setFreeTrialCount] = useState(0);
    const [isLoadingTrial, setIsLoadingTrial] = useState(false);

    // [Modified] Check if user is a real Google user
    const isGoogleUser = user && !user.id.startsWith("dev_");

    // Init Free Trial from User Profile (Backend Source of Truth)
    useEffect(() => {
        if (isGoogleUser) {
            // Use count from DB (provided via AuthContext -> Login Response)
            // Default to 2 if undefined (legacy/fallback)
            const count = user?.free_trial_count !== undefined ? user.free_trial_count : 2;
            setFreeTrialCount(count);
        } else {
            setFreeTrialCount(0);
        }
    }, [user, isGoogleUser]);

    const handleFreeTrial = async () => {
        if (isGoogleUser && freeTrialCount > 0 && !isLoadingTrial) {
            setIsLoadingTrial(true);
            try {
                // Call Backend API to decrement count
                const res = await fetch(`${API_BASE_URL}/api/auth/use-trial`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ user_id: user?.id })
                });

                const data = await res.json();

                if (data.status === "success" && typeof data.new_count === 'number') {
                    const newCount = data.new_count;
                    setFreeTrialCount(newCount);

                    // Update local storage user object to keep sync on refresh (optimistic)
                    if (user) {
                        const updatedUser = { ...user, free_trial_count: newCount };
                        localStorage.setItem("stock_user", JSON.stringify(updatedUser)); // For AuthContext init
                    }

                    // Grant 1 Hour Time
                    const now = Date.now();
                    const currentExpiry = localStorage.getItem("rewardExpiry");
                    let baseTime = now;
                    if (currentExpiry && parseInt(currentExpiry) > now) {
                        baseTime = parseInt(currentExpiry);
                    }
                    const newExpiry = baseTime + (1 * 60 * 60 * 1000); // 1 hour
                    localStorage.setItem("rewardExpiry", newExpiry.toString());

                    alert(`🎁 신규 혜택 적용! 광고 없이 1시간이 충전되었습니다.\n(남은 무료 기회: ${newCount}회)`);
                } else {
                    alert("오류: " + (data.message || "이용권 사용 실패"));
                }
            } catch (e) {
                console.error(e);
                alert("서버 통신 오류가 발생했습니다.");
            } finally {
                setIsLoadingTrial(false);
            }
        }
    };

    return (
        <>
            {/* Mobile Toggle Button - Replaced with inline header buttons & BottomTabBar to prevent content overlapping */}

            {/* Mobile Overlay */}
            {isMobileOpen && (
                <div
                    className="fixed inset-0 z-[1001] bg-black/80 backdrop-blur-md md:hidden animate-in fade-in duration-200"
                    onClick={() => setIsMobileOpen(false)}
                />
            )}

            {/* Sidebar Container (100% SSR Renderable for Search Engines & AdSense) */}
            <aside className={`
                fixed inset-y-0 left-0 z-[1002] h-full w-80 flex flex-col justify-between border-r border-white/10 bg-gradient-to-b from-zinc-950/95 via-zinc-900/95 to-black text-white p-4 pt-20 md:pt-4 transition-transform duration-300 ease-out shadow-[10px_0_30px_rgba(0,0,0,0.8)] backdrop-blur-2xl
                md:relative md:translate-x-0 md:flex
                ${isMobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}
            `}>
                {/* Mobile Close Button */}
                <button
                    onClick={() => setIsMobileOpen(false)}
                    className="absolute top-5 right-4 p-2 text-zinc-400 hover:text-white md:hidden z-10 bg-white/10 hover:bg-white/20 rounded-full transition-colors active:scale-95"
                    aria-label="메뉴 닫기"
                >
                    <X className="h-5 w-5" />
                </button>

                <div className="flex-1 overflow-y-auto custom-scrollbar no-scrollbar pb-4 space-y-5">
                    
                    {/* 1. Brand Logo & Real-time Global Clocks Header */}
                    <div className="p-4 rounded-3xl bg-gradient-to-br from-white/[0.04] to-zinc-950/80 border border-white/10 shadow-lg space-y-4 relative overflow-hidden">
                        <div className="absolute -right-8 -top-8 w-24 h-24 bg-orange-500/10 rounded-full blur-2xl pointer-events-none" />
                        
                        {/* Brand Logo Row */}
                        <div className="flex items-center justify-between relative z-10">
                            <Link href="/" className="flex items-center gap-2.5 group">
                                <div className="relative flex items-center justify-center w-9 h-9 rounded-2xl bg-gradient-to-tr from-orange-500 via-amber-500 to-yellow-400 text-black shadow-lg shadow-orange-500/20 group-hover:scale-105 transition-transform">
                                    <Sparkles className="w-5 h-5 text-black font-black animate-pulse" />
                                    <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 border-2 border-black animate-ping" />
                                    <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 border-2 border-black" />
                                </div>
                                <div className="flex flex-col">
                                    <span className="text-base font-black tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-orange-400 via-amber-200 to-yellow-300">
                                        STOCK TREND
                                    </span>
                                    <span className="text-[9px] font-bold text-zinc-400 tracking-widest uppercase flex items-center gap-1 font-mono">
                                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                                        AI FINANCIAL RESEARCH
                                    </span>
                                </div>
                            </Link>

                            {/* Active Market Sync Indicator */}
                            {(() => {
                                const activeCount = (clocks.isKorOpen ? 1 : 0) + (clocks.isUsaOpen ? 1 : 0) + (clocks.isJpnOpen ? 1 : 0) + (clocks.isUkOpen ? 1 : 0);
                                return (
                                    <div className="flex items-center gap-1.5 bg-black/60 px-2.5 py-1 rounded-full border border-white/10 shadow-inner" suppressHydrationWarning>
                                        <span className={`w-2 h-2 rounded-full ${activeCount > 0 ? 'bg-emerald-400 animate-pulse shadow-[0_0_8px_#34d399]' : 'bg-zinc-600'}`} />
                                        <span className={`text-[10px] font-black font-mono ${activeCount > 0 ? 'text-emerald-300' : 'text-zinc-500'}`}>
                                            {activeCount}개장
                                        </span>
                                    </div>
                                );
                            })()}
                        </div>

                        {/* 4 Global Clocks Grid */}
                        <div className="grid grid-cols-2 gap-2 pt-1 relative z-10">
                            {/* KOR Clock */}
                            <div className={`p-2.5 rounded-2xl border transition-all ${
                                clocks.isKorOpen 
                                    ? 'border-emerald-500/40 bg-emerald-950/20 shadow-[0_0_15px_rgba(16,185,129,0.1)]' 
                                    : 'border-white/5 bg-black/40'
                            }`}>
                                <div className="flex items-center justify-between mb-1">
                                    <span className="text-[10px] font-bold text-zinc-400 flex items-center gap-1">
                                        <span>🇰🇷</span> 서울
                                    </span>
                                    <span className={`text-[9px] font-black px-1.5 py-0.2 rounded-md ${
                                        clocks.isKorOpen ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'text-zinc-600 bg-white/5'
                                    }`}>
                                        {clocks.isKorOpen ? 'OPEN' : 'CLOSED'}
                                    </span>
                                </div>
                                <div className={`text-xs font-mono font-black ${clocks.isKorOpen ? 'text-emerald-200' : 'text-zinc-400'}`} suppressHydrationWarning>
                                    {clocks.korTime || '09:00:00'}
                                </div>
                            </div>

                            {/* USA Clock */}
                            <div className={`p-2.5 rounded-2xl border transition-all ${
                                clocks.isUsaOpen 
                                    ? 'border-emerald-500/40 bg-emerald-950/20 shadow-[0_0_15px_rgba(16,185,129,0.1)]' 
                                    : 'border-white/5 bg-black/40'
                            }`}>
                                <div className="flex items-center justify-between mb-1">
                                    <span className="text-[10px] font-bold text-zinc-400 flex items-center gap-1">
                                        <span>🇺🇸</span> 뉴욕
                                    </span>
                                    <span className={`text-[9px] font-black px-1.5 py-0.2 rounded-md ${
                                        clocks.isUsaOpen ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'text-zinc-600 bg-white/5'
                                    }`}>
                                        {clocks.isUsaOpen ? 'OPEN' : 'CLOSED'}
                                    </span>
                                </div>
                                <div className={`text-xs font-mono font-black ${clocks.isUsaOpen ? 'text-emerald-200' : 'text-zinc-400'}`} suppressHydrationWarning>
                                    {clocks.usaTime || '22:30:00'}
                                </div>
                            </div>

                            {/* JPN Clock */}
                            <div className={`p-2.5 rounded-2xl border transition-all ${
                                clocks.isJpnOpen 
                                    ? 'border-emerald-500/40 bg-emerald-950/20' 
                                    : 'border-white/5 bg-black/40'
                            }`}>
                                <div className="flex items-center justify-between mb-1">
                                    <span className="text-[10px] font-bold text-zinc-400 flex items-center gap-1">
                                        <span>🇯🇵</span> 도쿄
                                    </span>
                                    <span className={`text-[9px] font-black px-1.5 py-0.2 rounded-md ${
                                        clocks.isJpnOpen ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'text-zinc-600 bg-white/5'
                                    }`}>
                                        {clocks.isJpnOpen ? 'OPEN' : 'CLOSED'}
                                    </span>
                                </div>
                                <div className={`text-xs font-mono font-black ${clocks.isJpnOpen ? 'text-emerald-200' : 'text-zinc-400'}`} suppressHydrationWarning>
                                    {clocks.jpnTime || '09:00:00'}
                                </div>
                            </div>

                            {/* UK Clock */}
                            <div className={`p-2.5 rounded-2xl border transition-all ${
                                clocks.isUkOpen 
                                    ? 'border-emerald-500/40 bg-emerald-950/20' 
                                    : 'border-white/5 bg-black/40'
                            }`}>
                                <div className="flex items-center justify-between mb-1">
                                    <span className="text-[10px] font-bold text-zinc-400 flex items-center gap-1">
                                        <span>🇬🇧</span> 런던
                                    </span>
                                    <span className={`text-[9px] font-black px-1.5 py-0.2 rounded-md ${
                                        clocks.isUkOpen ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'text-zinc-600 bg-white/5'
                                    }`}>
                                        {clocks.isUkOpen ? 'OPEN' : 'CLOSED'}
                                    </span>
                                </div>
                                <div className={`text-xs font-mono font-black ${clocks.isUkOpen ? 'text-emerald-200' : 'text-zinc-400'}`} suppressHydrationWarning>
                                    {clocks.ukTime || '16:00:00'}
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* 2. Category Navigation Menu */}
                    <nav className="space-y-4">
                        {navigationGroups
                            .filter((group) => !group.adminOnlyGroup || isAdminEmail(user?.email))
                            .map((group) => {
                            const isOpen = openGroups[group.groupName] ?? true;
                            const isCeoGroup = Boolean(group.adminOnlyGroup);
                            return (
                                <div
                                    key={group.groupName}
                                    className={isCeoGroup
                                        ? "space-y-1.5 rounded-2xl p-2 bg-gradient-to-b from-amber-500/10 via-amber-950/15 to-transparent border border-amber-400/30 shadow-md"
                                        : "space-y-1"
                                    }
                                >
                                    <button
                                        onClick={() => toggleGroup(group.groupName)}
                                        className={`flex items-center justify-between px-3 py-2 w-full text-left group rounded-xl transition-colors cursor-pointer ${
                                            isCeoGroup ? "hover:bg-amber-400/10" : "hover:bg-white/5 rounded-2xl"
                                        }`}
                                    >
                                        <span className={`text-[11px] font-black uppercase tracking-wider transition-colors ${
                                            isCeoGroup
                                                ? "text-amber-300 group-hover:text-amber-200"
                                                : "text-zinc-400 group-hover:text-orange-400"
                                        }`}>
                                            {group.groupName}
                                        </span>
                                        {isOpen ? (
                                            <ChevronDown className={`w-3.5 h-3.5 transition-colors ${
                                                isCeoGroup ? "text-amber-400" : "text-zinc-500 group-hover:text-orange-400"
                                            }`} />
                                        ) : (
                                            <ChevronRight className={`w-3.5 h-3.5 transition-colors ${
                                                isCeoGroup ? "text-amber-400" : "text-zinc-500 group-hover:text-orange-400"
                                            }`} />
                                        )}
                                    </button>
                                    
                                    {isOpen && (
                                        <div className="space-y-1 animate-in slide-in-from-top-1 fade-in duration-200">
                                            {group.items.filter(item => !(item as any).hidden && (!(item as any).adminOnly || isAdminEmail(user?.email))).map((item: any) => {
                                                const isActive = pathname === item.href;

                                                return (
                                                    <Link
                                                        key={item.name}
                                                        href={item.href}
                                                        rel={item.nofollow ? "nofollow" : undefined}
                                                        onClick={() => setIsMobileOpen(false)}
                                                        className={`flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-[13px] transition-all font-semibold group relative ${
                                                            isActive
                                                                ? 'bg-gradient-to-r from-orange-500/20 via-amber-500/15 to-transparent text-amber-200 font-black border border-orange-500/40 shadow-lg shadow-orange-500/5'
                                                                : isCeoGroup
                                                                ? 'text-amber-100/90 hover:text-white hover:bg-amber-400/10 border border-transparent'
                                                                : 'text-zinc-400 hover:text-white hover:bg-white/[0.06] border border-transparent'
                                                        }`}
                                                    >
                                                        <div className="flex items-center gap-3 min-w-0">
                                                            <item.icon className={`h-4 w-4 shrink-0 transition-colors ${
                                                                isActive
                                                                    ? 'text-orange-400'
                                                                    : isCeoGroup
                                                                    ? 'text-amber-400 group-hover:text-amber-300'
                                                                    : 'text-zinc-500 group-hover:text-amber-300'
                                                            }`} />
                                                            <span className="truncate">{item.name}</span>
                                                        </div>

                                                        {/* Feature Badge */}
                                                        {item.badge && (
                                                            <span className={`text-[9px] font-black px-1.5 py-0.5 rounded-md shrink-0 shadow-sm ${
                                                                item.badge === 'VIP' || item.badge === '대표전용' ? 'bg-gradient-to-r from-amber-500 to-yellow-400 text-black font-black' :
                                                                item.badge === 'AUTO' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35' :
                                                                item.badge === 'ADMIN' ? 'bg-fuchsia-500/20 text-fuchsia-300 border border-fuchsia-500/35' :
                                                                item.badge === '전략랩' ? 'bg-purple-500/20 text-purple-200 border border-purple-400/35' :
                                                                item.badge === 'HOT' ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30' :
                                                                item.badge === 'LIVE' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 animate-pulse' :
                                                                'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                                                            }`}>
                                                                {item.badge}
                                                            </span>
                                                        )}
                                                    </Link>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </nav>

                    {/* 4. Watchlist Preview Section */}
                    {user && watchlistPreview.length > 0 && (
                        <div className="mt-4 p-4 rounded-3xl bg-zinc-950/80 border border-white/10 space-y-2">
                            <h4 className="text-[11px] font-black text-zinc-400 uppercase tracking-wider flex items-center justify-between">
                                <span>⭐ 최근 관심종목</span>
                                <span className="bg-orange-500/20 text-orange-300 px-2 py-0.5 rounded-full text-[9px] font-bold font-mono">{watchlistPreview.length}</span>
                            </h4>
                            <div className="space-y-1.5 pt-1">
                                {watchlistPreview.map((stock, idx) => {
                                    const stockSymbol = stock.symbol || stock.code || '';
                                    const cleanTicker = stockSymbol.split('.')[0] || stock.name || '';
                                    const displayCode = stockSymbol.split('.')[0] || '';

                                    return (
                                        <Link
                                            key={stockSymbol || idx}
                                            href={`/discovery?q=${encodeURIComponent(cleanTicker)}`}
                                            onClick={() => {
                                                setIsMobileOpen(false);
                                                if (typeof window !== 'undefined' && window.location.pathname === '/discovery') {
                                                    window.dispatchEvent(new CustomEvent('discovery-search', { detail: cleanTicker }));
                                                }
                                            }}
                                            className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-bold text-zinc-300 hover:bg-white/5 hover:text-white transition-all group border border-transparent hover:border-white/5 cursor-pointer active:scale-98"
                                        >
                                            <div className="flex items-center gap-2 overflow-hidden">
                                                <Star className="w-3 h-3 text-amber-400 fill-amber-400/20 group-hover:fill-amber-400 transition-all" />
                                                <span className="truncate">{stock.name}</span>
                                            </div>
                                            {displayCode && (
                                                <span className="text-[10px] font-mono text-zinc-500 group-hover:text-amber-300 transition-colors uppercase">
                                                    {displayCode}
                                                </span>
                                            )}
                                        </Link>
                                    );
                                })}
                                <Link
                                    href="/watchlist"
                                    onClick={() => setIsMobileOpen(false)}
                                    className="block text-[11px] text-center text-zinc-400 hover:text-orange-400 pt-2 transition-colors font-bold"
                                >
                                    관심종목 전체보기 →
                                </Link>
                            </div>
                        </div>
                    )}
                </div>
                
                {/* Bottom Section: Open Access Status & User Profile */}
                <div className="mt-auto space-y-3 pt-4 border-t border-white/10">
                    {/* Open Financial Academy Card */}
                    <div className="rounded-2xl bg-gradient-to-r from-orange-500/15 via-amber-500/10 to-zinc-950 p-3.5 border border-orange-500/30 shadow-lg flex flex-col gap-1">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-1.5 text-amber-300 font-black text-xs">
                                <BookOpen className="w-3.5 h-3.5 text-yellow-400" />
                                <span>오픈 금융 아카데미</span>
                            </div>
                            <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                                100% 무료 개방
                            </span>
                        </div>
                        <p className="text-[10px] text-zinc-400 leading-relaxed pt-0.5">모든 거시경제 리서치 칼럼, 1일 1경제학, 46대 주식 백과사전을 무료로 제공합니다.</p>
                    </div>

                    {/* User Profile / Login */}
                    {mounted && user && !user.is_guest ? (
                        <div className="rounded-2xl bg-zinc-950/80 p-3 border border-white/10 flex items-center justify-between gap-3 shadow-lg">
                            <div className="flex items-center gap-2.5 min-w-0">
                                <div className="h-8 w-8 rounded-xl bg-gradient-to-tr from-orange-500 to-amber-500 flex items-center justify-center font-black text-black text-xs shadow-md shrink-0">
                                    {user.name?.[0] || 'U'}
                                </div>
                                <div className="min-w-0">
                                    <p className="text-xs font-black text-white truncate">{user.name || '회원'}</p>
                                    <p className="text-[10px] text-zinc-400 truncate">{user.email || ''}</p>
                                </div>
                            </div>
                            <button 
                                onClick={logout} 
                                className="p-1.5 px-2.5 text-zinc-300 hover:text-white transition-colors bg-white/5 hover:bg-white/10 rounded-xl border border-white/10 text-[10px] font-bold shrink-0 cursor-pointer active:scale-95"
                            >
                                로그아웃
                            </button>
                        </div>
                    ) : (
                        <button
                            onClick={() => {
                                if (/Mobi|Android|iPhone/i.test(navigator.userAgent)) {
                                    window.location.href = "/login";
                                } else {
                                    setShowLoginModal(true);
                                }
                            }}
                            className="w-full rounded-2xl bg-gradient-to-r from-orange-500 via-amber-500 to-yellow-500 py-3 text-xs font-black text-black hover:brightness-105 transition-all flex items-center justify-center gap-2 shadow-xl shadow-orange-500/20 cursor-pointer active:scale-95"
                        >
                            <UserCheck className="w-4 h-4 text-black" />
                            <span>관심종목 동기화 계정 연결</span>
                        </button>
                    )}
                </div>
            </aside>

            {/* Modals */}
            <LoginModal isOpen={showLoginModal} onClose={() => setShowLoginModal(false)} />
        </>
    );
}
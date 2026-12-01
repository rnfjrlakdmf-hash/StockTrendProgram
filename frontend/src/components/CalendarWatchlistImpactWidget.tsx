'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { API_BASE_URL } from '@/lib/config';
import { RefreshCw, Search, Plus, X, ChevronDown, ChevronUp, Sparkles, MessageSquare } from 'lucide-react';

interface CalendarEventImpact {
    event_name: string;
    country?: string;
    time?: string;
    category: string;
    category_label: string;
    category_icon: string;
    is_released: boolean;
    actual?: string | null;
    forecast?: string | null;
    sensitivity: number;
    score: number;
    verdict: 'BULL' | 'NEUTRAL' | 'BEAR';
    verdict_label: string;
    reason: string;
    if_high?: string;
    if_low?: string;
}

interface StockCalendarImpactItem {
    symbol: string;
    name: string;
    is_custom?: boolean;
    sector_id: string;
    sector_label: string;
    sector_icon: string;
    is_focus_match: boolean;
    matched_focus_sectors: string[];
    verdict: 'BULL' | 'MIXED' | 'BEAR';
    verdict_badge: string;
    verdict_short: string;
    impact_score: number;
    sensitivity_level: string;
    impact_tags: string[];
    one_liner: string;
    action_tip: string;
    event_impacts: CalendarEventImpact[];
    added_price?: number | null;
    quantity?: number | null;
}

interface ImpactResponse {
    status: string;
    day_label: string;
    date_str: string;
    active_scenario: string;
    scenario_status_badge: string;
    focus_sectors: string[];
    events_count: number;
    released_count: number;
    pending_count: number;
    events_overview: {
        name: string;
        country?: string;
        time?: string;
        status: string;
        actual?: string | null;
        forecast?: string | null;
        category_label: string;
        category_icon: string;
    }[];
    summary: {
        total: number;
        bull_count: number;
        mixed_count: number;
        bear_count: number;
        top_beneficiary?: { symbol: string; name: string; impact_score: number } | null;
        top_caution?: { symbol: string; name: string; impact_score: number } | null;
        overall_summary: string;
    };
    items: StockCalendarImpactItem[];
}

interface CalendarWatchlistImpactWidgetProps {
    watchlistItems: any[];
    calendarDay?: any;
    weeklyDays?: any[];
    ceoEmail: string;
    userId?: string;
    onOpenBoardroom?: (stock: { symbol: string; name: string; added_price?: number | null; quantity?: number | null }) => void;
    onRefreshWatchlist?: () => void;
}

const CUSTOM_STORAGE_KEY = 'ceo_calendar_custom_stocks_v1';

export default function CalendarWatchlistImpactWidget({
    watchlistItems,
    calendarDay,
    weeklyDays = [],
    ceoEmail,
    userId = '',
    onOpenBoardroom,
    onRefreshWatchlist,
}: CalendarWatchlistImpactWidgetProps) {
    // 주간 요일 선택 (-1이면 문서 기본 calendarDay, 0~4이면 weeklyDays[idx])
    const [selectedDayIdx, setSelectedDayIdx] = useState<number>(-1);
    const [filterVerdict, setFilterVerdict] = useState<'ALL' | 'BULL' | 'MIXED' | 'BEAR'>('ALL');
    const [customStocks, setCustomStocks] = useState<{ symbol: string; name: string }[]>([]);
    const [searchQuery, setSearchQuery] = useState<string>('');
    const [searchResults, setSearchResults] = useState<{ symbol: string; name: string; market?: string }[]>([]);
    const [searchOpen, setSearchOpen] = useState<boolean>(false);
    const [expandedSymbols, setExpandedSymbols] = useState<Record<string, boolean>>({});

    const [loading, setLoading] = useState<boolean>(false);
    const [errorMsg, setErrorMsg] = useState<string>('');
    const [data, setData] = useState<ImpactResponse | null>(null);

    // 로컬에 저장된 즉석 비교 종목 복원
    useEffect(() => {
        try {
            const raw = localStorage.getItem(CUSTOM_STORAGE_KEY);
            if (raw) {
                const arr = JSON.parse(raw);
                if (Array.isArray(arr)) {
                    setCustomStocks(arr.filter((x) => x && x.symbol).slice(0, 8));
                }
            }
        } catch {
            // ignore
        }
    }, []);

    // 즉석 비교 종목 저장
    const saveCustomStocks = useCallback((next: { symbol: string; name: string }[]) => {
        setCustomStocks(next);
        try {
            localStorage.setItem(CUSTOM_STORAGE_KEY, JSON.stringify(next));
        } catch {
            // ignore
        }
    }, []);

    const activeCalendarDay = useMemo(() => {
        if (selectedDayIdx >= 0 && weeklyDays[selectedDayIdx]) {
            return weeklyDays[selectedDayIdx];
        }
        if (calendarDay && calendarDay.events && calendarDay.events.length > 0) {
            return calendarDay;
        }
        const todayItem = weeklyDays.find((d) => d?.is_today);
        return todayItem || weeklyDays[0] || calendarDay || null;
    }, [selectedDayIdx, weeklyDays, calendarDay]);

    const watchlistKey = useMemo(() => {
        const wPart = (watchlistItems || [])
            .map((it: any) => String(it?.symbol || it?.stock_code || it?.name || '').trim())
            .filter(Boolean)
            .join(',');
        const cPart = customStocks.map((c) => c.symbol).join(',');
        const dPart = activeCalendarDay ? `${activeCalendarDay.full_date || activeCalendarDay.date_str || ''}:${activeCalendarDay.day_name || ''}` : 'default';
        return `${wPart}|${cPart}|${dPart}`;
    }, [watchlistItems, customStocks, activeCalendarDay]);

    const runAnalysis = useCallback(async () => {
        if (!ceoEmail) return;
        setLoading(true);
        setErrorMsg('');
        try {
            const headers: Record<string, string> = {
                'Content-Type': 'application/json',
                'X-CEO-Email': ceoEmail,
            };
            if (userId) headers['X-User-ID'] = userId;

            const payload = {
                ceo_email: ceoEmail,
                user_id: userId || undefined,
                watchlist: (watchlistItems || []).map((it: any) => ({
                    symbol: it?.symbol || it?.stock_code || it?.name || '',
                    name: it?.name || it?.stock_name || it?.symbol || '',
                    added_price: it?.added_price ?? null,
                    quantity: it?.quantity ?? null,
                })),
                custom_stocks: customStocks,
                calendar_day: activeCalendarDay || undefined,
            };

            const res = await fetch(
                `${API_BASE_URL}/api/market/ceo-office/calendar-watchlist-impact?ceo_email=${encodeURIComponent(ceoEmail)}`,
                {
                    method: 'POST',
                    headers,
                    body: JSON.stringify(payload),
                    cache: 'no-store',
                }
            );
            if (!res.ok) {
                throw new Error(`HTTP ${res.status}`);
            }
            const json = await res.json();
            if (json?.status === 'success') {
                setData(json);
            } else {
                setErrorMsg('관심종목 경제일정 분석 응답을 불러오지 못했습니다.');
            }
        } catch (err: any) {
            setErrorMsg(`분석 불러오기 오류: ${err?.message || '네트워크 확인 필요'}`);
        } finally {
            setLoading(false);
        }
    }, [ceoEmail, userId, watchlistItems, customStocks, activeCalendarDay]);

    useEffect(() => {
        runAnalysis();
    }, [watchlistKey, ceoEmail, userId]); // eslint-disable-line react-hooks/exhaustive-deps

    // 국내/미국 전 종목 자동완성 검색
    useEffect(() => {
        const q = searchQuery.trim();
        if (!q || q.length < 1) {
            setSearchResults([]);
            return;
        }
        const timer = setTimeout(async () => {
            try {
                const res = await fetch(`${API_BASE_URL}/api/strategy-lab/search-stocks?q=${encodeURIComponent(q)}&limit=6`);
                if (res.ok) {
                    const json = await res.json();
                    const list = Array.isArray(json?.results) ? json.results : Array.isArray(json?.data) ? json.data : [];
                    setSearchResults(
                        list.map((r: any) => ({
                            symbol: String(r.symbol || r.code || '').replace(/\.(KS|KQ)$/i, ''),
                            name: String(r.name || r.symbol || ''),
                            market: r.market || '',
                        }))
                    );
                    setSearchOpen(true);
                }
            } catch {
                // ignore
            }
        }, 200);
        return () => clearTimeout(timer);
    }, [searchQuery]);

    const handleAddCustomStock = (sym: string, name: string) => {
        const clean = sym.trim();
        if (!clean) return;
        const existsInWatch = (watchlistItems || []).some(
            (w: any) => String(w?.symbol || '').replace(/\.(KS|KQ)$/i, '').toUpperCase() === clean.toUpperCase()
        );
        const existsInCustom = customStocks.some((c) => c.symbol.toUpperCase() === clean.toUpperCase());
        if (!existsInWatch && !existsInCustom) {
            saveCustomStocks([...customStocks, { symbol: clean, name: name || clean }].slice(0, 8));
        }
        setSearchQuery('');
        setSearchResults([]);
        setSearchOpen(false);
    };

    const handleRemoveCustomStock = (sym: string) => {
        saveCustomStocks(customStocks.filter((c) => c.symbol.toUpperCase() !== sym.toUpperCase()));
    };

    const handleAddSampleStocks = () => {
        const samples = [
            { symbol: '034230', name: '파라다이스' },
            { symbol: '010140', name: '삼성중공업' },
            { symbol: '034020', name: '두산에너빌리티' },
            { symbol: '214150', name: '클래시스' },
            { symbol: 'NVDA', name: '엔비디아' },
        ];
        saveCustomStocks(samples);
    };

    const filteredItems = useMemo(() => {
        const all = data?.items || [];
        if (filterVerdict === 'ALL') return all;
        return all.filter((it) => it.verdict === filterVerdict);
    }, [data, filterVerdict]);

    const toggleExpand = (sym: string) => {
        setExpandedSymbols((prev) => ({ ...prev, [sym]: !prev[sym] }));
    };

    return (
        <div className="bg-gradient-to-br from-slate-950 via-[#0a1326] to-slate-950 border border-cyan-400/40 rounded-2xl p-3.5 sm:p-4 shadow-xl space-y-3">
            {/* 상단 헤더 & 요일 선택 탭 */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-white/10">
                <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-cyan-400 via-sky-300 to-emerald-300 text-slate-950 font-black text-xs inline-flex items-center gap-1 shadow-sm">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>경제일정 × 내 관심종목 호재·악재 진단</span>
                    </span>
                    <span className="text-[11px] font-bold text-cyan-200/90">
                        {data ? `${data.date_str ? `${data.date_str} ` : ''}${data.day_label} 일정 기준` : '오늘 핵심 경제지표 교차 분석'}
                    </span>
                    <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-400/30">
                        AI 비용 0원 · 실시간
                    </span>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                    {weeklyDays.length > 0 && (
                        <div className="flex items-center gap-1 bg-black/50 p-0.5 rounded-lg border border-white/10">
                            {weeklyDays.map((d: any, idx: number) => {
                                const isActive =
                                    selectedDayIdx === idx ||
                                    (selectedDayIdx === -1 && d?.is_today);
                                const shortDay = String(d?.day_name || '').slice(0, 1) || ['월', '화', '수', '목', '금'][idx];
                                return (
                                    <button
                                        key={idx}
                                        type="button"
                                        onClick={() => setSelectedDayIdx(idx)}
                                        className={`px-2 py-0.5 rounded-md text-[11px] font-black transition-all cursor-pointer ${
                                            isActive
                                                ? 'bg-cyan-400 text-slate-950 shadow-sm'
                                                : 'text-zinc-400 hover:text-white hover:bg-white/10'
                                        }`}
                                    >
                                        {shortDay}
                                        {d?.is_today ? '(오늘)' : ''}
                                    </button>
                                );
                            })}
                        </div>
                    )}

                    <button
                        type="button"
                        onClick={() => {
                            onRefreshWatchlist?.();
                            runAnalysis();
                        }}
                        disabled={loading}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-[11px] font-bold text-zinc-200 transition-colors cursor-pointer disabled:opacity-50"
                    >
                        <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
                        <span>새로고침</span>
                    </button>
                </div>
            </div>

            {/* 오늘(선택일) 분석 기준 지표 칩 스트립 */}
            {data && data.events_overview && data.events_overview.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 bg-black/40 border border-white/10 rounded-xl px-2.5 py-2">
                    <span className="text-[10.5px] font-black text-zinc-400 shrink-0 mr-1">
                        📅 반영된 지표 ({data.released_count}건 발표 / {data.pending_count}건 예정):
                    </span>
                    {data.events_overview.map((ev, idx) => (
                        <span
                            key={idx}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-bold border ${
                                ev.status === 'released'
                                    ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                                    : 'bg-amber-500/10 border-amber-400/30 text-amber-200'
                            }`}
                        >
                            <span>{ev.status === 'released' ? '✅' : '⏳'}</span>
                            <span>{ev.country?.split(' ')[0]} {ev.name}</span>
                            {ev.time && <span className="text-[10px] opacity-80">({ev.time})</span>}
                        </span>
                    ))}
                </div>
            )}

            {/* 종합 판정 요약 배너 + 필터 + 즉석 종목 추가 */}
            {data && (
                <div className="rounded-xl bg-gradient-to-r from-cyan-950/35 via-slate-900/80 to-indigo-950/30 border border-cyan-500/30 p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs sm:text-[13px] font-bold text-zinc-100 leading-snug break-keep flex-1 min-w-[220px]">
                            <span className="text-cyan-300 font-black mr-1.5">👩💼 윤서아 팀장 핵심 요약:</span>
                            {data.summary.overall_summary}
                        </p>

                        {/* 호재/중립/주의 원클릭 필터 뱃지 */}
                        <div className="flex items-center gap-1.5 flex-wrap">
                            <button
                                type="button"
                                onClick={() => setFilterVerdict('ALL')}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-black border transition-all cursor-pointer ${
                                    filterVerdict === 'ALL'
                                        ? 'bg-white text-slate-950 border-white'
                                        : 'bg-black/50 text-zinc-300 border-white/15 hover:bg-white/10'
                                }`}
                            >
                                전체 {data.summary.total}
                            </button>
                            <button
                                type="button"
                                onClick={() => setFilterVerdict('BULL')}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-black border transition-all cursor-pointer ${
                                    filterVerdict === 'BULL'
                                        ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                                        : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/25'
                                }`}
                            >
                                🟢 호재 {data.summary.bull_count}
                            </button>
                            <button
                                type="button"
                                onClick={() => setFilterVerdict('MIXED')}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-black border transition-all cursor-pointer ${
                                    filterVerdict === 'MIXED'
                                        ? 'bg-amber-400 text-slate-950 border-amber-300'
                                        : 'bg-amber-500/15 text-amber-300 border-amber-500/40 hover:bg-amber-500/25'
                                }`}
                            >
                                🟡 중립·확인 {data.summary.mixed_count}
                            </button>
                            <button
                                type="button"
                                onClick={() => setFilterVerdict('BEAR')}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-black border transition-all cursor-pointer ${
                                    filterVerdict === 'BEAR'
                                        ? 'bg-rose-400 text-slate-950 border-rose-300'
                                        : 'bg-rose-500/15 text-rose-300 border-rose-500/40 hover:bg-rose-500/25'
                                }`}
                            >
                                🔴 주의 {data.summary.bear_count}
                            </button>
                        </div>
                    </div>

                    {/* 관심종목 외 궁금한 종목 즉석 추가 검색 바 */}
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
                        <div className="relative flex-1 min-w-[200px] max-w-sm">
                            <div className="flex items-center gap-1.5 bg-black/60 border border-white/15 focus-within:border-cyan-400/60 rounded-lg px-2.5 py-1.5">
                                <Search className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                                <input
                                    type="text"
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    onFocus={() => searchResults.length > 0 && setSearchOpen(true)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' && searchQuery.trim()) {
                                            e.preventDefault();
                                            if (searchResults.length > 0) {
                                                handleAddCustomStock(searchResults[0].symbol, searchResults[0].name);
                                            } else {
                                                handleAddCustomStock(searchQuery.trim(), searchQuery.trim());
                                            }
                                        }
                                    }}
                                    placeholder="관심종목 외 궁금한 종목 즉석 추가 (예: 삼성전자, NVDA)"
                                    className="bg-transparent text-xs text-white placeholder-zinc-500 focus:outline-none w-full"
                                />
                                {searchQuery.trim() && (
                                    <button
                                        type="button"
                                        onClick={() =>
                                            searchResults.length > 0
                                                ? handleAddCustomStock(searchResults[0].symbol, searchResults[0].name)
                                                : handleAddCustomStock(searchQuery.trim(), searchQuery.trim())
                                        }
                                        className="px-2 py-0.5 rounded bg-cyan-400 text-slate-950 text-[10.5px] font-black shrink-0 cursor-pointer hover:bg-cyan-300 inline-flex items-center gap-0.5"
                                    >
                                        <Plus className="w-3 h-3" />
                                        추가
                                    </button>
                                )}
                            </div>

                            {searchOpen && searchResults.length > 0 && (
                                <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-slate-900 border border-cyan-400/40 rounded-xl shadow-2xl overflow-hidden">
                                    {searchResults.map((r, idx) => (
                                        <button
                                            key={`${r.symbol}-${idx}`}
                                            type="button"
                                            onClick={() => handleAddCustomStock(r.symbol, r.name)}
                                            className="w-full px-3 py-2 text-left text-xs hover:bg-cyan-500/20 flex items-center justify-between gap-2 border-b border-white/5 last:border-0 cursor-pointer"
                                        >
                                            <span className="font-bold text-white truncate">{r.name}</span>
                                            <span className="font-mono text-[11px] text-cyan-300 shrink-0">
                                                {r.symbol} {r.market ? `· ${r.market}` : ''}
                                            </span>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>

                        {customStocks.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1">
                                <span className="text-[10.5px] text-zinc-400 font-bold">즉석 비교:</span>
                                {customStocks.map((cs) => (
                                    <span
                                        key={cs.symbol}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-400/35 text-cyan-200 text-[10.5px] font-bold"
                                    >
                                        <span>{cs.name}</span>
                                        <button
                                            type="button"
                                            onClick={() => handleRemoveCustomStock(cs.symbol)}
                                            className="text-cyan-300 hover:text-white cursor-pointer"
                                            title="즉석 비교에서 제거"
                                        >
                                            <X className="w-3 h-3" />
                                        </button>
                                    </span>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* 에러 / 로딩 상태 */}
            {errorMsg && (
                <div className="text-xs text-rose-300 bg-rose-950/40 border border-rose-500/40 rounded-xl p-3 font-bold">
                    ⚠️ {errorMsg}
                </div>
            )}

            {loading && !data && (
                <div className="flex items-center justify-center gap-2 py-6 text-xs font-bold text-cyan-300">
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>대표님 관심종목과 오늘 경제일정을 교차 분석하고 있습니다...</span>
                </div>
            )}

            {/* 관심종목이 하나도 없을 때 가이드 */}
            {!loading && data && data.items.length === 0 && (
                <div className="rounded-xl bg-black/50 border border-dashed border-cyan-500/35 p-4 text-center space-y-2.5">
                    <p className="text-xs text-zinc-300 font-semibold">
                        아직 불러온 관심종목이 없습니다. 위 검색창에서 궁금한 종목을 바로 추가하거나, 대표 종목 5개로 먼저 체험해 보세요!
                    </p>
                    <button
                        type="button"
                        onClick={handleAddSampleStocks}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-black cursor-pointer shadow-sm"
                    >
                        <span>✨ 대표 종목 5개로 바로 체험하기</span>
                    </button>
                </div>
            )}

            {/* 종목별 호재/악재 성적표 카드 그리드 */}
            {data && filteredItems.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {filteredItems.map((item) => {
                        const isBull = item.verdict === 'BULL';
                        const isBear = item.verdict === 'BEAR';
                        const isExpanded = !!expandedSymbols[item.symbol];

                        const cardTheme = isBull
                            ? 'border-emerald-500/40 bg-gradient-to-br from-emerald-950/25 via-slate-950/90 to-black'
                            : isBear
                            ? 'border-rose-500/45 bg-gradient-to-br from-rose-950/25 via-slate-950/90 to-black'
                            : 'border-amber-500/35 bg-gradient-to-br from-amber-950/20 via-slate-950/90 to-black';

                        const verdictBadgeTheme = isBull
                            ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50'
                            : isBear
                            ? 'bg-rose-500/20 text-rose-200 border-rose-400/50'
                            : 'bg-amber-500/20 text-amber-200 border-amber-400/50';

                        const visibleEvents = isExpanded ? item.event_impacts : item.event_impacts.slice(0, 2);

                        return (
                            <div
                                key={item.symbol}
                                className={`rounded-xl border p-3 space-y-2.5 shadow-lg transition-all ${cardTheme}`}
                            >
                                {/* 카드 상단: 종목명 + 업종 + 신호등 판정 */}
                                <div className="flex items-start justify-between gap-2 pb-2 border-b border-white/10">
                                    <div className="min-w-0 space-y-1">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                            <span className="text-sm">{item.sector_icon}</span>
                                            <span className="text-sm font-black text-white truncate">{item.name}</span>
                                            <span className="text-[10.5px] font-mono text-zinc-400">{item.symbol}</span>
                                            {item.is_custom && (
                                                <span className="text-[9.5px] px-1.5 py-0.2 rounded bg-cyan-500/20 text-cyan-200 border border-cyan-400/30 font-bold">
                                                    즉석추가
                                                </span>
                                            )}
                                        </div>
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                            <span className="text-[10.5px] font-bold text-zinc-300 bg-white/5 px-1.5 py-0.5 rounded border border-white/10">
                                                {item.sector_label}
                                            </span>
                                            {item.impact_tags.slice(0, 2).map((tg, tIdx) => (
                                                <span
                                                    key={tIdx}
                                                    className="text-[10px] font-bold text-sky-200 bg-sky-500/10 px-1.5 py-0.5 rounded border border-sky-400/25"
                                                >
                                                    {tg}
                                                </span>
                                            ))}
                                        </div>
                                    </div>

                                    <div className="flex flex-col items-end gap-1 shrink-0">
                                        <span className={`px-2.5 py-1 rounded-lg border text-xs font-black shadow-sm whitespace-nowrap ${verdictBadgeTheme}`}>
                                            {item.verdict_badge}
                                        </span>
                                        <span className="text-[10px] font-mono font-bold text-zinc-400">
                                            영향지수 {item.impact_score > 0 ? `+${item.impact_score}` : item.impact_score}점
                                        </span>
                                    </div>
                                </div>

                                {/* 1초 핵심 판정 */}
                                <div className="bg-black/55 border border-white/10 rounded-lg p-2.5 text-xs text-zinc-100 leading-relaxed break-keep font-medium">
                                    <span className="text-amber-300 font-black mr-1">💬 1초 결론:</span>
                                    {item.one_liner}
                                </div>

                                {/* 오늘 지표별 상세 인과관계 + IF-THEN 시나리오 */}
                                {visibleEvents.length > 0 && (
                                    <div className="space-y-1.5">
                                        {visibleEvents.map((ev, eIdx) => (
                                            <div
                                                key={eIdx}
                                                className="rounded-lg bg-white/[0.03] border border-white/10 p-2 space-y-1 text-[11px]"
                                            >
                                                <div className="flex items-center justify-between gap-1.5 flex-wrap">
                                                    <span className="font-extrabold text-zinc-200 flex items-center gap-1">
                                                        <span>{ev.is_released ? '✅' : '⏳'}</span>
                                                        <span>{ev.event_name}</span>
                                                        {ev.time && (
                                                            <span className="text-[10px] text-zinc-400 font-mono">({ev.time})</span>
                                                        )}
                                                    </span>
                                                    <span
                                                        className={`px-1.5 py-0.5 rounded text-[10px] font-black border ${
                                                            ev.verdict === 'BULL'
                                                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                                                                : ev.verdict === 'BEAR'
                                                                ? 'bg-rose-500/20 text-rose-300 border-rose-400/40'
                                                                : 'bg-amber-500/15 text-amber-200 border-amber-400/35'
                                                        }`}
                                                    >
                                                        {ev.is_released ? `발표완료 · ${ev.verdict_label}` : `발표예정 · ${ev.verdict_label}`}
                                                    </span>
                                                </div>

                                                {ev.is_released ? (
                                                    <p className="text-zinc-300 leading-snug break-keep">
                                                        {ev.reason}
                                                    </p>
                                                ) : (
                                                    <div className="space-y-0.5 text-[10.5px] leading-snug break-keep">
                                                        {ev.if_high && (
                                                            <p className="text-sky-200">
                                                                <strong className="text-sky-300">📈 높게 나오면:</strong> {ev.if_high}
                                                            </p>
                                                        )}
                                                        {ev.if_low && (
                                                            <p className="text-emerald-200">
                                                                <strong className="text-emerald-300">📉 낮게 나오면:</strong> {ev.if_low}
                                                            </p>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        ))}

                                        {item.event_impacts.length > 2 && (
                                            <button
                                                type="button"
                                                onClick={() => toggleExpand(item.symbol)}
                                                className="w-full py-1 text-[10.5px] font-bold text-cyan-300 hover:text-cyan-200 flex items-center justify-center gap-1 cursor-pointer"
                                            >
                                                {isExpanded ? (
                                                    <>
                                                        <ChevronUp className="w-3 h-3" />
                                                        <span>나머지 지표 접기</span>
                                                    </>
                                                ) : (
                                                    <>
                                                        <ChevronDown className="w-3 h-3" />
                                                        <span>나머지 지표 {item.event_impacts.length - 2}건 더 보기</span>
                                                    </>
                                                )}
                                            </button>
                                        )}
                                    </div>
                                )}

                                {/* 하단 실전 행동 1줄 + 임원회의 원클릭 연결 */}
                                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
                                    <p className="text-[11px] font-bold text-zinc-200 break-keep flex-1 min-w-[160px]">
                                        <span className="text-purple-300 font-black mr-1">👉 대응:</span>
                                        {item.action_tip}
                                    </p>

                                    {onOpenBoardroom && (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                onOpenBoardroom({
                                                    symbol: item.symbol,
                                                    name: item.name,
                                                    added_price: item.added_price,
                                                    quantity: item.quantity,
                                                })
                                            }
                                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-purple-500/20 hover:bg-purple-500/35 border border-purple-400/45 text-purple-200 text-[11px] font-black transition-colors cursor-pointer shrink-0"
                                        >
                                            <MessageSquare className="w-3 h-3" />
                                            <span>임원회의 소집</span>
                                        </button>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {data && data.items.length > 0 && filteredItems.length === 0 && (
                <div className="text-center py-4 text-xs text-zinc-400 font-bold">
                    선택하신 판정 필터에 해당하는 관심종목이 없습니다. 상단 [전체]를 눌러보세요.
                </div>
            )}
        </div>
    );
}

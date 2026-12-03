'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { API_BASE_URL } from '@/lib/config';
import TradingOfficeAnimation, { OfficeAgentSummary, OfficeConsoleLog } from '@/components/TradingOfficeAnimation';
import {
    Search,
    RefreshCw,
    Shield,
    Zap,
    TrendingUp,
    TrendingDown,
    CheckCircle2,
    AlertTriangle,
    Sparkles,
    Users,
    Clock,
    Loader2,
    ExternalLink,
    Newspaper,
    HelpCircle,
    X,
    Trophy,
} from 'lucide-react';

interface ChartBar {
    date: string;
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
    ma5?: number;
    ma20?: number;
    ma50?: number;
    ma60?: number;
}

interface AnalystItem {
    id: string;
    name: string;
    role: string;
    icon: string;
    stance: 'BULL' | 'NEUTRAL' | 'BEAR';
    score: number;
    summary: string;
}

interface RiskVoteItem {
    id: string;
    name: string;
    role: string;
    icon: string;
    vote: 'APPROVE' | 'REDUCE' | 'REJECT';
    comment: string;
}

interface NewsArticleItem {
    title: string;
    press: string;
    datetime: string;
    url?: string | null;
    source: string;
    snippet?: string;
    body_scanned?: boolean;
}

interface NewsScanStats {
    total?: number;
    google_count?: number;
    primary_count?: number;
    body_scanned_count?: number;
}

interface HedgeFundResult {
    status: string;
    id: string;
    analyzed_at: string;
    elapsed_sec: number;
    source: string;
    from_cache?: boolean;
    symbol: string;
    name: string;
    is_us: boolean;
    market_badge: string;
    tech: {
        price: number;
        change_pct: number;
        ma5: number;
        ma20: number;
        ma50?: number;
        ma60: number;
        rsi14: number;
        vol_ratio: number;
        atr_pct: number;
        trend_state: string;
    };
    chart_bars: ChartBar[];
    trade_plan: {
        current_price: number;
        entry_price: number;
        target_1_price: number;
        target_price: number;
        stop_loss_price: number;
        entry_str: string;
        target_1_str: string;
        target_str: string;
        stop_loss_str: string;
        tp1_pct: number;
        tp_final_pct: number;
        sl_pct: number;
        risk_reward_ratio: number;
        capital_krw: number;
        shares: number;
        invest_krw: number;
        expected_profit_t1_krw: number;
        expected_profit_krw: number;
        max_loss_krw: number;
        price_exceeds_budget: boolean;
    };
    analysts: AnalystItem[];
    debate: {
        bull: { name: string; role: string; icon: string; points: string[] };
        bear: { name: string; role: string; icon: string; points: string[] };
        manager: { name: string; role: string; icon: string; winner: 'BULL' | 'TIE' | 'BEAR'; verdict: string };
    };
    trader: { name: string; role: string; icon: string; proposal: string };
    risk_committee: RiskVoteItem[];
    pm: {
        name: string;
        role: string;
        icon: string;
        decision: 'BUY' | 'HOLD' | 'SELL';
        decision_badge: string;
        confidence: number;
        final_reason: string;
        risk_level: string;
    };
    execution: {
        ready_to_execute: boolean;
        status_text: string;
        deploy_params: any;
    };
    news_articles?: NewsArticleItem[];
    news_scan_stats?: NewsScanStats;
    ai_powered?: boolean;
    ai_model?: string;
}

interface GateLogItem {
    id: string;
    timestamp: string;
    symbol: string;
    name: string;
    trade_mode: string;
    decision: string;
    decision_badge: string;
    confidence: number;
    approved: boolean;
    reason: string;
}

interface Top3PickItem {
    rank: number;
    rank_badge: string;
    rank_tone: 'gold' | 'silver' | 'bronze';
    symbol: string;
    name: string;
    is_us: boolean;
    market_badge: string;
    source_tag: string;
    price: number;
    change_pct: number;
    ma50_badge: string;
    ma50_tone: string;
    decision: 'BUY' | 'HOLD' | 'SELL';
    decision_badge: string;
    confidence: number;
    final_reason: string;
    news_highlight?: string;
    news_count?: number;
    trade_plan: HedgeFundResult['trade_plan'];
    full_result: HedgeFundResult;
}

interface TradingAgentsFloorWidgetProps {
    adminHeaders: Record<string, string>;
    userId?: string;
    ceoProposals?: { symbol: string; name: string; badge?: string }[];
    quickCandidates?: { symbol: string; name: string; badge?: string }[];
    initialTarget?: string;
    autoRunInitial?: boolean;
    onDeployed?: () => void;
}

function PriceOverlayCandleChart({
    bars,
    plan,
    isUs,
}: {
    bars: ChartBar[];
    plan: HedgeFundResult['trade_plan'];
    isUs: boolean;
}) {
    type GuideTarget = 'target' | 'target1' | 'entry' | 'stop' | 'ma20' | 'ma50' | null;
    const [hoverIdx, setHoverIdx] = useState<number | null>(null);
    const [hoveredTarget, setHoveredTarget] = useState<GuideTarget>(null);
    const [pinnedTarget, setPinnedTarget] = useState<GuideTarget>(null);
    const [showGuide, setShowGuide] = useState<boolean>(false);
    const activeTarget: GuideTarget = hoveredTarget ?? pinnedTarget;
    const togglePin = (key: Exclude<GuideTarget, null>) =>
        setPinnedTarget((prev) => (prev === key ? null : key));

    const fmt = (p: number) => (isUs ? `$${p.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : `${Math.round(p).toLocaleString()}원`);

    const chartData = useMemo(() => {
        if (!bars || bars.length === 0) return null;
        const W = 720;
        const H = 290;
        const padL = 14;
        const padR = 122;
        const padT = 18;
        const padB = 34;
        const plotW = W - padL - padR;
        const plotH = H - padT - padB;

        const allPrices: number[] = [];
        bars.forEach((b) => {
            allPrices.push(b.high, b.low);
            if (b.ma20) allPrices.push(b.ma20);
            const m50 = b.ma50 ?? b.ma60;
            if (m50) allPrices.push(m50);
        });
        allPrices.push(plan.entry_price, plan.target_1_price, plan.stop_loss_price);
        // 최종 목표가가 지나치게 멀리(현재가의 1.6배 초과) 있으면 차트 찌그러짐 방지를 위해 1차 익절까지만 우선 스케일 포함
        if (plan.target_price <= plan.current_price * 1.45) {
            allPrices.push(plan.target_price);
        }

        const rawMin = Math.min(...allPrices);
        const rawMax = Math.max(...allPrices);
        const span = Math.max(rawMax - rawMin, plan.current_price * 0.04, 1);
        const minP = rawMin - span * 0.08;
        const maxP = rawMax + span * 0.08;

        const yOf = (p: number) => {
            const clamped = Math.max(minP, Math.min(maxP, p));
            return padT + ((maxP - clamped) / (maxP - minP)) * plotH;
        };

        const stepX = plotW / Math.max(1, bars.length);
        const candleW = Math.max(3, Math.min(10, stepX * 0.62));
        const maxVol = Math.max(1, ...bars.map((b) => b.volume || 0));
        const avgVol = Math.max(1, bars.reduce((acc, b) => acc + (b.volume || 0), 0) / Math.max(1, bars.length));

        const ma20Pts = bars
            .map((b, i) => (b.ma20 ? `${(padL + i * stepX + stepX / 2).toFixed(1)},${yOf(b.ma20).toFixed(1)}` : null))
            .filter(Boolean)
            .join(' ');

        const ma50Pts = bars
            .map((b, i) => {
                const v = b.ma50 ?? b.ma60;
                return v ? `${(padL + i * stepX + stepX / 2).toFixed(1)},${yOf(v).toFixed(1)}` : null;
            })
            .filter(Boolean)
            .join(' ');

        return { W, H, padL, padR, padT, padB, plotW, plotH, minP, maxP, yOf, stepX, candleW, maxVol, avgVol, ma20Pts, ma50Pts };
    }, [bars, plan]);

    if (!chartData || bars.length === 0) {
        return (
            <div className="h-[260px] flex items-center justify-center rounded-xl bg-black/50 border border-white/10 text-xs text-zinc-400">
                실시간 일봉 차트 데이터를 불러오는 중이거나 지원되지 않는 종목입니다.
            </div>
        );
    }

    const { W, H, padL, padT, plotW, plotH, yOf, stepX, candleW, maxVol, avgVol, ma20Pts, ma50Pts } = chartData;
    const hovered = hoverIdx !== null ? bars[hoverIdx] : bars[bars.length - 1];
    const latestBar = bars[bars.length - 1];
    const latestMa20 = latestBar?.ma20;
    const latestMa50 = latestBar?.ma50 ?? latestBar?.ma60;
    const isAboveMa20 = latestMa20 ? plan.current_price >= latestMa20 : null;
    const isAboveMa50 = latestMa50 ? plan.current_price >= latestMa50 : null;
    const isGoldenCross = latestMa20 && latestMa50 ? latestMa20 >= latestMa50 : null;

    // 20일선 vs 50일선(큰손 방어선) 1초 자동 판독 배지
    const ma50Diagnosis = (() => {
        if (isGoldenCross === null || isAboveMa50 === null) return null;
        if (isGoldenCross && isAboveMa20) {
            return {
                badge: '🟢 골든크로스 상승장 · 50일 큰손선 지지',
                shortTag: '🟢 골든크로스 (20일 > 50일)',
                badgeClass: 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200',
                detail: '노란 20일선이 보라 50일선 위(골든크로스 상승장)에 있고, 주가도 두 선 위에서 탄탄하게 지지받고 있습니다!',
            };
        }
        if (isGoldenCross && !isAboveMa20 && isAboveMa50) {
            return {
                badge: '🟣 골든크로스 눌림목 · 50일 큰손선 방어',
                shortTag: '🟣 골든크로스 · 50일선 방어',
                badgeClass: 'bg-purple-500/20 border-purple-400/50 text-purple-200',
                detail: '20일선은 잠깐 깨졌지만 기관·외인 큰손이 지키는 보라 50일선 위에서 버티고 있는 ‘건강한 눌림목’ 자리입니다! (노란 20일선 > 보라 50일선 상승장 유지)',
            };
        }
        if (!isGoldenCross && isAboveMa50) {
            return {
                badge: '🟡 50일 큰손선 돌파 · 골든크로스 임박!',
                shortTag: '🟡 50일선 돌파 · 전환 시도',
                badgeClass: 'bg-amber-500/15 border-amber-400/45 text-amber-200',
                detail: '아직 노란 20일선이 보라 50일선 아래지만, 주가가 먼저 보라 50일 큰손선 위로 올라서며 골든크로스 전환을 시도 중입니다!',
            };
        }
        if (isGoldenCross && !isAboveMa50) {
            return {
                badge: '🟠 50일 큰손선 이탈 경계 · 바닥 확인',
                shortTag: '🟠 50일선 이탈 경계',
                badgeClass: 'bg-orange-500/15 border-orange-400/45 text-orange-200',
                detail: '노란 20일선은 아직 위에 있지만 주가가 보라 50일 큰손선 아래로 내려와 주의가 필요합니다. 50일선 회복 여부를 확인하세요.',
            };
        }
        if (!isGoldenCross && isAboveMa20) {
            return {
                badge: '🟠 단기 반등(20일선↑) · 50일선 아래(역배열)',
                shortTag: '🟠 역배열 속 20일선 돌파 반등',
                badgeClass: 'bg-orange-500/15 border-orange-400/45 text-orange-200',
                detail: '아직 노란 20일선이 보라 50일선 아래(데드크로스·역배열)이지만, 주가가 먼저 노란 20일선을 뚫고 단기 반등을 시작했습니다. 보라 50일선 돌파 전까지는 분할 매수가 안전합니다!',
            };
        }
        return {
            badge: '🔴 데드크로스(역배열) · 50일 큰손선 아래',
            shortTag: '🔴 데드크로스 (20일 < 50일)',
            badgeClass: 'bg-rose-500/15 border-rose-400/45 text-rose-200',
            detail: '노란 20일선과 주가 모두 보라 50일 큰손선 아래(데드크로스·하락장)에 있습니다. 몰빵은 절대 금물이며 소액 분할·손절선 엄수가 안전합니다!',
        };
    })();

    const levelLines: {
        key: 'target' | 'target1' | 'entry' | 'stop';
        label: string;
        price: number;
        color: string;
        dash: string;
        bg: string;
    }[] = [
        { key: 'target', label: `🏆 최종목표`, price: plan.target_price, color: '#fbbf24', dash: '5 3', bg: '#78350f' },
        { key: 'target1', label: `🎯 1차익절`, price: plan.target_1_price, color: '#34d399', dash: '4 3', bg: '#064e3b' },
        { key: 'entry', label: `🟢 진입가`, price: plan.entry_price, color: '#38bdf8', dash: '', bg: '#0c4a6e' },
        { key: 'stop', label: `🛡️ 손절선`, price: plan.stop_loss_price, color: '#fb7185', dash: '4 3', bg: '#881337' },
    ];

    const liveCallout = (() => {
        if (activeTarget === 'target') {
            return {
                boxClass: 'bg-amber-950/50 border-amber-400/55 text-amber-100',
                titleClass: 'text-amber-300',
                title: `🏆 주황 점선 · 최종 목표선 (${plan.target_str} / +${plan.tp_final_pct}%)`,
                body: `증권사 목표가 등을 반영한 꼭대기 깃발입니다. 여기까지 오르면 큰 수익 목표 달성! (틀릴 때 손실 대비 약 ${plan.risk_reward_ratio}배 수익 구간)`,
            };
        }
        if (activeTarget === 'target1') {
            return {
                boxClass: 'bg-emerald-950/50 border-emerald-400/55 text-emerald-100',
                titleClass: 'text-emerald-300',
                title: `🎯 초록 점선 · 1차 반팔기선 (${plan.target_1_str} / +${plan.tp1_pct}%)`,
                body: `끝까지 기다리다 수익을 다 반납하지 않도록, 이 선에 닿으면 보유량의 절반을 먼저 팔아 수익을 주머니에 안전하게 챙기는 익절선입니다.`,
            };
        }
        if (activeTarget === 'entry') {
            return {
                boxClass: 'bg-sky-950/50 border-sky-400/55 text-sky-100',
                titleClass: 'text-sky-300',
                title: `🔵 하늘 실선 · 추천 진입선 (${plan.entry_str})`,
                body: `현재가(${fmt(plan.current_price)})에 급하게 따라 사지 말고, 주가가 잠깐 숨 고르며 이 선 근처로 눌렸을 때 나눠 사기 좋은 매수 대기선입니다.`,
            };
        }
        if (activeTarget === 'stop') {
            return {
                boxClass: 'bg-rose-950/50 border-rose-400/55 text-rose-100',
                titleClass: 'text-rose-300',
                title: `🔴 빨간 점선 · 손절 안전벨트 (${plan.stop_loss_str} / ${plan.sl_pct}%)`,
                body: `예상이 빗나가 주가가 이 선 아래로 무너지면, 더 큰 손실로 번지기 전에 미련 없이 빠져나오는 원금 보호 방어선입니다.`,
            };
        }
        if (activeTarget === 'ma20') {
            return {
                boxClass: 'bg-yellow-950/45 border-yellow-400/55 text-yellow-100',
                titleClass: 'text-yellow-300',
                title: `🟨 노란 곡선 · 20일 단기 생명선 (${latestMa20 ? fmt(latestMa20) : '최근 한 달 평균'})`,
                body:
                    `최근 20거래일(약 한 달) 주가의 평균선입니다. ` +
                    (isGoldenCross === true
                        ? `보라색 50일선 위(골든크로스 상승장)에 자리 잡고 있습니다! `
                        : isGoldenCross === false
                        ? `아직 보라색 50일선 아래(역배열)에 있습니다. `
                        : '') +
                    (isAboveMa20 === true
                        ? `지금 주가도 노란 선 위에 있어 단기 상승 분위기가 살아 있습니다!`
                        : isAboveMa20 === false
                        ? `지금 주가는 노란 선 아래이므로 보라 50일선 방어 여부를 함께 보세요!`
                        : `주가가 이 선 위면 상승 분위기, 아래면 조정 구간입니다.`),
            };
        }
        if (activeTarget === 'ma50') {
            return {
                boxClass: 'bg-purple-950/50 border-purple-400/55 text-purple-100',
                titleClass: 'text-purple-300',
                title: `🟣 보라 곡선 · 50일 큰손 방어선 (${latestMa50 ? fmt(latestMa50) : '최근 2달 반 평균'})${ma50Diagnosis ? ` — ${ma50Diagnosis.badge}` : ''}`,
                body:
                    `미국 월스트리트·기관 큰손들이 가장 중요하게 보는 약 2달 반 평균선입니다. ` +
                    (ma50Diagnosis
                        ? ma50Diagnosis.detail
                        : `노란 20일선이 이 선 위에 있으면 상승장(골든크로스), 아래에 있으면 하락장으로 1초 만에 구분합니다.`),
            };
        }
        if (hoverIdx !== null && bars[hoverIdx]) {
            const b = bars[hoverIdx];
            const isUp = b.close >= b.open;
            const dayPct = b.open > 0 ? ((b.close - b.open) / b.open) * 100 : 0;
            const volRatio = (b.volume || 0) / avgVol;
            const volMsg =
                volRatio >= 1.5
                    ? ` 이날은 거래량이 평소 대비 ${volRatio.toFixed(1)}배로 돈이 크게 몰렸습니다.`
                    : '';
            const maMsg = b.ma20
                ? b.close >= b.ma20
                    ? ` 노란 20일 평균선(${fmt(b.ma20)}) 위 강세 구간!`
                    : ` 노란 20일 평균선(${fmt(b.ma20)}) 아래 조정 구간!`
                : '';
            return {
                boxClass: isUp
                    ? 'bg-rose-950/35 border-rose-400/40 text-zinc-100'
                    : 'bg-sky-950/35 border-sky-400/40 text-zinc-100',
                titleClass: isUp ? 'text-rose-300' : 'text-sky-300',
                title: `${isUp ? '🟥' : '🟦'} ${b.date} 막대 (${isUp ? '시작가보다 오른 날' : '시작가보다 내린 날'} · ${dayPct >= 0 ? '+' : ''}${dayPct.toFixed(1)}%)`,
                body: `아침 ${fmt(b.open)}에 시작해 최고 ${fmt(b.high)} · 최저 ${fmt(b.low)}를 오간 뒤 ${fmt(b.close)}로 마감했습니다.${volMsg}${maMsg}`,
            };
        }
        return null;
    })();

    // 우측 라벨 겹침 방지 간격 보정
    const positionedLevels = levelLines
        .map((lv) => ({ ...lv, y: yOf(lv.price), labelY: yOf(lv.price) }))
        .sort((a, b) => a.y - b.y);
    for (let i = 1; i < positionedLevels.length; i++) {
        if (positionedLevels[i].labelY - positionedLevels[i - 1].labelY < 20) {
            positionedLevels[i].labelY = positionedLevels[i - 1].labelY + 20;
        }
    }

    return (
        <div className="bg-black/60 border border-white/10 rounded-xl p-2.5 space-y-2">
            {/* 상단 실시간 캔들 정보 바 + 50일 큰손선·골든크로스 1초 자동 판독 배지 + 초보자 안내 버튼 */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px]">
                <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-black text-cyan-300">📈 진입·목표·손절 가격 차트 (최근 {bars.length}거래일)</span>
                    <span className="text-zinc-400 font-mono">{hovered?.date}</span>
                    {ma50Diagnosis && (
                        <button
                            type="button"
                            onMouseEnter={() => setHoveredTarget('ma50')}
                            onMouseLeave={() => setHoveredTarget((prev) => (prev === 'ma50' ? null : prev))}
                            onClick={() => togglePin('ma50')}
                            className={`inline-flex items-center px-2 py-0.5 rounded-lg border text-[10.5px] font-black transition-all cursor-pointer ${ma50Diagnosis.badgeClass}`}
                            title="마우스를 올리거나 클릭하면 50일 큰손선·골든크로스 쉬운 설명이 뜹니다"
                        >
                            {ma50Diagnosis.badge}
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => setShowGuide((prev) => !prev)}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10.5px] font-black transition-all cursor-pointer ${
                            showGuide
                                ? 'bg-amber-400 text-slate-950 border-amber-300 shadow-sm'
                                : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border-amber-400/40'
                        }`}
                    >
                        {showGuide ? <X className="w-3 h-3" /> : <HelpCircle className="w-3 h-3" />}
                        <span>{showGuide ? '안내 닫기' : '차트 보는 법'}</span>
                    </button>
                </div>
                {hovered && (
                    <div className="flex items-center gap-2 font-mono text-[10.5px] text-zinc-300 flex-wrap">
                        <span>시 <strong className="text-white">{fmt(hovered.open)}</strong></span>
                        <span>고 <strong className="text-rose-300">{fmt(hovered.high)}</strong></span>
                        <span>저 <strong className="text-sky-300">{fmt(hovered.low)}</strong></span>
                        <span>종 <strong className="text-amber-300">{fmt(hovered.close)}</strong></span>
                    </div>
                )}
            </div>

            {/* 초보자용 10초 차트 보는 법 안내 카드 (현재 종목 실제 가격·20일선 위치 자동 반영) */}
            {showGuide && (
                <div className="rounded-xl bg-slate-950/95 border border-amber-400/40 p-3 space-y-2.5 text-[11.5px] leading-relaxed shadow-lg">
                    <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
                        <span className="font-black text-amber-300">
                            🗺️ 초보자 10초 차트 보는 법 — “어디서 사고, 어디서 팔고, 틀리면 어디서 나올까?”
                        </span>
                        <button
                            type="button"
                            onClick={() => setShowGuide(false)}
                            className="text-zinc-400 hover:text-white text-[11px] font-bold px-1.5 py-0.5 rounded bg-white/5 cursor-pointer"
                        >
                            닫기 ✕
                        </button>
                    </div>

                    {/* 가로 4줄 가격선 설명 */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div className="rounded-lg bg-amber-950/35 border border-amber-400/30 p-2 break-keep">
                            <div className="font-black text-amber-300">🏆 주황 점선 · 최종 목표 ({plan.target_str} / +{plan.tp_final_pct}%)</div>
                            <p className="text-zinc-200 text-[11px] mt-0.5">증권사 목표가 등을 반영한 꼭대기 깃발입니다. 여기까지 오르면 대박 목표 달성!</p>
                        </div>
                        <div className="rounded-lg bg-emerald-950/35 border border-emerald-400/30 p-2 break-keep">
                            <div className="font-black text-emerald-300">🎯 초록 점선 · 1차 반팔기 ({plan.target_1_str} / +{plan.tp1_pct}%)</div>
                            <p className="text-zinc-200 text-[11px] mt-0.5">욕심부리다 수익을 놓치지 않게, 절반을 먼저 팔아 수익을 주머니에 챙기는 자리입니다.</p>
                        </div>
                        <div className="rounded-lg bg-sky-950/35 border border-sky-400/35 p-2 break-keep">
                            <div className="font-black text-sky-300">🔵 하늘 실선 · 추천 진입가 ({plan.entry_str})</div>
                            <p className="text-zinc-200 text-[11px] mt-0.5">지금 급하게 따라 사지 말고, 주가가 살짝 눌려 이 선 근처에 올 때 나눠 사는 대기선입니다.</p>
                        </div>
                        <div className="rounded-lg bg-rose-950/35 border border-rose-400/35 p-2 break-keep">
                            <div className="font-black text-rose-300">🔴 빨간 점선 · 손절 안전벨트 ({plan.stop_loss_str} / {plan.sl_pct}%)</div>
                            <p className="text-zinc-200 text-[11px] mt-0.5">예상이 빗나가 이 선 밑으로 내려가면, 더 큰 손실을 막기 위해 빠져나오는 방어선입니다.</p>
                        </div>
                    </div>

                    {/* 막대 · 노란 20일 평균선 · 거래량 · 손익비 쉬운 설명 */}
                    <div className="rounded-lg bg-white/[0.04] border border-white/10 p-2.5 space-y-1.5 text-[11px] text-zinc-200 break-keep">
                        <div>
                            <strong className="text-white">🟥 빨간 막대 / 🟦 파란 막대:</strong>{' '}
                            그날 시작가보다 <span className="text-rose-300 font-bold">올라서 끝나면 빨강</span>,{' '}
                            <span className="text-sky-300 font-bold">내려서 끝나면 파랑</span>입니다. 맨 아래 짙은 막대는{' '}
                            <span className="text-cyan-300 font-bold">거래량</span>(높을수록 돈이 많이 몰린 날!)이며, 막대에 마우스를 올리면 그날의 시·고·저·종가가 보입니다.
                        </div>
                        <div>
                            <strong className="text-yellow-300">🟨 노란 곡선 (20일선) vs 🟣 보라 곡선 (50일 큰손 방어선):</strong>{' '}
                            노란 20일선은 <strong>한 달 단기 생명선</strong>, 보라 50일선은 월스트리트·기관 큰손들이 지키는 <strong>중기 방어선</strong>입니다.{' '}
                            <span className="text-purple-200 font-bold">노란 선이 보라 선 위면 상승장(골든크로스), 아래면 하락장</span>으로 1초 만에 구분할 수 있으며,{' '}
                            {ma50Diagnosis ? (
                                <span className="text-amber-300 font-bold">
                                    현재 상태: [{ma50Diagnosis.badge}] — {ma50Diagnosis.detail}
                                </span>
                            ) : (
                                <span>20일선이 잠깐 깨져도 보라 50일선 위에서 버티면 건강한 눌림목입니다!</span>
                            )}
                        </div>
                        <div>
                            <strong className="text-cyan-300">⚖️ 손익비 1 : {plan.risk_reward_ratio}:</strong>{' '}
                            틀렸을 때 <strong>1만 원</strong> 잃는다면, 최종 목표까지 맞았을 때 약{' '}
                            <strong className="text-amber-300">{plan.risk_reward_ratio}만 원</strong> 버는 싸움이라는 뜻입니다. (보통 1 : 2 이상이면 유리한 자리!)
                        </div>
                    </div>
                </div>
            )}

            <div className="w-full overflow-x-auto">
                <svg
                    viewBox={`0 0 ${W} ${H}`}
                    className="w-full h-auto min-w-[500px] select-none"
                    onMouseLeave={() => {
                        setHoverIdx(null);
                        setHoveredTarget(null);
                    }}
                >
                    {/* 가로 보조 그리드 */}
                    {[0.2, 0.4, 0.6, 0.8].map((r) => {
                        const gy = padT + plotH * r;
                        return (
                            <line
                                key={r}
                                x1={padL}
                                x2={padL + plotW}
                                y1={gy}
                                y2={gy}
                                stroke="rgba(255,255,255,0.06)"
                                strokeWidth={1}
                            />
                        );
                    })}

                    {/* 하단 거래량 막대 */}
                    {bars.map((b, i) => {
                        const x = padL + i * stepX + (stepX - candleW) / 2;
                        const vh = Math.max(2, ((b.volume || 0) / maxVol) * 34);
                        const isUp = b.close >= b.open;
                        return (
                            <rect
                                key={`vol-${i}`}
                                x={x}
                                y={padT + plotH - vh}
                                width={candleW}
                                height={vh}
                                fill={isUp ? 'rgba(244,63,94,0.22)' : 'rgba(56,189,248,0.22)'}
                            />
                        );
                    })}

                    {/* 캔들스틱 (마우스 호버·모바일 터치 시 해당 날짜 쉬운 설명) */}
                    {bars.map((b, i) => {
                        const cx = padL + i * stepX + stepX / 2;
                        const x = cx - candleW / 2;
                        const yHigh = yOf(b.high);
                        const yLow = yOf(b.low);
                        const yOpen = yOf(b.open);
                        const yClose = yOf(b.close);
                        const isUp = b.close >= b.open;
                        const color = isUp ? '#f43f5e' : '#38bdf8';
                        const bodyTop = Math.min(yOpen, yClose);
                        const bodyH = Math.max(1.5, Math.abs(yClose - yOpen));
                        const isHov = hoverIdx === i;

                        return (
                            <g
                                key={`c-${i}`}
                                onMouseEnter={() => {
                                    setHoverIdx(i);
                                    setHoveredTarget(null);
                                }}
                                onClick={() => {
                                    setHoverIdx(i);
                                    setPinnedTarget(null);
                                }}
                                className="cursor-crosshair"
                            >
                                {isHov && (
                                    <line
                                        x1={cx}
                                        x2={cx}
                                        y1={padT}
                                        y2={padT + plotH}
                                        stroke="rgba(255,255,255,0.28)"
                                        strokeDasharray="3 3"
                                    />
                                )}
                                <line x1={cx} x2={cx} y1={yHigh} y2={yLow} stroke={color} strokeWidth={isHov ? 2 : 1.2} />
                                <rect x={x} y={bodyTop} width={candleW} height={bodyH} fill={color} rx={1} />
                                <rect x={padL + i * stepX} y={padT} width={stepX} height={plotH} fill="transparent" />
                            </g>
                        );
                    })}

                    {/* 50일 이동평균선 (큰손 방어선 · 보라색 곡선 + 두꺼운 투명 터치·호버 영역) */}
                    {ma50Pts && (
                        <g
                            className="cursor-pointer"
                            onMouseEnter={() => setHoveredTarget('ma50')}
                            onMouseLeave={() => setHoveredTarget((prev) => (prev === 'ma50' ? null : prev))}
                            onClick={(e) => {
                                e.stopPropagation();
                                togglePin('ma50');
                            }}
                        >
                            <polyline
                                fill="none"
                                stroke="#c084fc"
                                strokeWidth={activeTarget === 'ma50' ? 3.2 : 1.7}
                                strokeOpacity={
                                    activeTarget && activeTarget !== 'ma50' && activeTarget !== 'ma20'
                                        ? 0.25
                                        : activeTarget === 'ma50'
                                        ? 1
                                        : 0.85
                                }
                                points={ma50Pts}
                            />
                            <polyline
                                fill="none"
                                stroke="transparent"
                                strokeWidth={14}
                                points={ma50Pts}
                            />
                        </g>
                    )}

                    {/* 20일 이동평균선 (두꺼운 투명 터치·호버 영역 포함) */}
                    {ma20Pts && (
                        <g
                            className="cursor-pointer"
                            onMouseEnter={() => setHoveredTarget('ma20')}
                            onMouseLeave={() => setHoveredTarget((prev) => (prev === 'ma20' ? null : prev))}
                            onClick={(e) => {
                                e.stopPropagation();
                                togglePin('ma20');
                            }}
                        >
                            <polyline
                                fill="none"
                                stroke="#facc15"
                                strokeWidth={activeTarget === 'ma20' ? 3.2 : 1.7}
                                strokeOpacity={
                                    activeTarget && activeTarget !== 'ma20' && activeTarget !== 'ma50'
                                        ? 0.25
                                        : activeTarget === 'ma20'
                                        ? 1
                                        : 0.85
                                }
                                points={ma20Pts}
                            />
                            <polyline
                                fill="none"
                                stroke="transparent"
                                strokeWidth={14}
                                points={ma20Pts}
                            />
                        </g>
                    )}

                    {/* 진입가 · 1차익절 · 최종목표 · 손절선 오버레이 (선/배지 호버·터치 시 강조 + 설명) */}
                    {positionedLevels.map((lv) => {
                        const isFocused = activeTarget === lv.key;
                        const isDimmed = activeTarget !== null && !isFocused;
                        return (
                            <g
                                key={`lv-${lv.key}`}
                                className="cursor-pointer"
                                onMouseEnter={() => setHoveredTarget(lv.key)}
                                onMouseLeave={() => setHoveredTarget((prev) => (prev === lv.key ? null : prev))}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    togglePin(lv.key);
                                }}
                            >
                                {/* 쉬운 마우스/터치 감지를 위한 투명 12px 히트 라인 */}
                                <line
                                    x1={padL}
                                    x2={padL + plotW}
                                    y1={lv.y}
                                    y2={lv.y}
                                    stroke="transparent"
                                    strokeWidth={12}
                                />
                                <line
                                    x1={padL}
                                    x2={padL + plotW}
                                    y1={lv.y}
                                    y2={lv.y}
                                    stroke={lv.color}
                                    strokeWidth={isFocused ? 3.0 : lv.dash ? 1.4 : 1.9}
                                    strokeDasharray={lv.dash || undefined}
                                    strokeOpacity={isDimmed ? 0.28 : 0.96}
                                />
                                <rect
                                    x={padL + plotW + 4}
                                    y={lv.labelY - 9}
                                    width={114}
                                    height={18}
                                    rx={4}
                                    fill={lv.bg}
                                    stroke={lv.color}
                                    strokeWidth={isFocused ? 2.0 : 0.9}
                                    opacity={isDimmed ? 0.45 : 1}
                                />
                                <text
                                    x={padL + plotW + 9}
                                    y={lv.labelY + 3.5}
                                    fill="#ffffff"
                                    fontSize={9.5}
                                    fontWeight={700}
                                    fontFamily="monospace"
                                    opacity={isDimmed ? 0.55 : 1}
                                >
                                    {lv.label.split(' ')[0]} {fmt(lv.price)}
                                </text>
                            </g>
                        );
                    })}

                    {/* X축 시작/중간/끝 날짜 라벨 */}
                    {[0, Math.floor(bars.length / 2), bars.length - 1].map((idx) => {
                        const b = bars[idx];
                        if (!b) return null;
                        const x = padL + idx * stepX + stepX / 2;
                        return (
                            <text
                                key={`dt-${idx}`}
                                x={x}
                                y={H - 10}
                                fill="#94a3b8"
                                fontSize={10}
                                textAnchor="middle"
                                fontFamily="monospace"
                            >
                                {b.date.slice(5)}
                            </text>
                        );
                    })}
                </svg>
            </div>

            {/* 마우스 호버 · 손가락 터치 실시간 초보자 쉬운 설명 리본 */}
            <div
                className={`rounded-lg border px-2.5 py-2 text-[11px] leading-snug transition-colors ${
                    liveCallout
                        ? liveCallout.boxClass
                        : 'bg-white/[0.03] border-white/10 text-zinc-400'
                }`}
            >
                {liveCallout ? (
                    <div className="flex items-start justify-between gap-2">
                        <div className="space-y-0.5 break-keep">
                            <div className={`font-black text-[11.5px] ${liveCallout.titleClass}`}>
                                {liveCallout.title}
                            </div>
                            <div className="text-[11px] text-zinc-200">{liveCallout.body}</div>
                        </div>
                        {pinnedTarget && (
                            <button
                                type="button"
                                onClick={() => setPinnedTarget(null)}
                                className="text-[10px] px-1.5 py-0.5 rounded bg-black/40 text-zinc-300 hover:text-white shrink-0 cursor-pointer"
                            >
                                ✕
                            </button>
                        )}
                    </div>
                ) : (
                    <div className="flex items-center gap-1.5 break-keep">
                        <span>👆</span>
                        <span>
                            차트 위의 <strong className="text-zinc-200">가로선(목표·1차·진입·손절)·노란 20일선·보라 50일선·막대</strong>나 아래 항목에 마우스·손가락을 대면 초보자 쉬운 설명이 바로 뜹니다!
                        </span>
                    </div>
                )}
            </div>

            {/* 차트 하단 범례 (1줄: 매매 가격선 4개 / 2줄: 추세 곡선 2개 + 골든크로스 요약 — 혼자 떨어짐 방지!) */}
            <div className="space-y-1.5 px-1 pt-1.5 border-t border-white/5 text-[10px] font-bold text-zinc-300">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    {[
                        { key: 'target' as const, cls: 'text-amber-300', activeBg: 'bg-amber-500/20 border-amber-400/50', text: `━ 🏆 목표 ${plan.target_str} (+${plan.tp_final_pct}%)` },
                        { key: 'target1' as const, cls: 'text-emerald-300', activeBg: 'bg-emerald-500/20 border-emerald-400/50', text: `━ 🎯 1차 ${plan.target_1_str} (+${plan.tp1_pct}%)` },
                        { key: 'entry' as const, cls: 'text-sky-300', activeBg: 'bg-sky-500/20 border-sky-400/50', text: `━ 🟢 진입 ${plan.entry_str}` },
                        { key: 'stop' as const, cls: 'text-rose-300', activeBg: 'bg-rose-500/20 border-rose-400/50', text: `━ 🛡️ 손절 ${plan.stop_loss_str} (${plan.sl_pct}%)` },
                    ].map((item) => {
                        const isAct = activeTarget === item.key;
                        return (
                            <button
                                key={item.key}
                                type="button"
                                onMouseEnter={() => setHoveredTarget(item.key)}
                                onMouseLeave={() => setHoveredTarget((prev) => (prev === item.key ? null : prev))}
                                onClick={() => togglePin(item.key)}
                                className={`whitespace-nowrap px-1.5 py-0.5 rounded border transition-all cursor-pointer ${item.cls} ${
                                    isAct ? item.activeBg : 'border-transparent hover:bg-white/5'
                                }`}
                            >
                                {item.text}
                            </button>
                        );
                    })}
                </div>

                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-1 border-t border-white/[0.04]">
                    {[
                        {
                            key: 'ma20' as const,
                            cls: 'text-yellow-300',
                            activeBg: 'bg-yellow-500/20 border-yellow-400/50',
                            text: `━ 20일 단기선${latestMa20 ? ` (${fmt(latestMa20)})` : ''}`,
                        },
                        {
                            key: 'ma50' as const,
                            cls: 'text-purple-300',
                            activeBg: 'bg-purple-500/25 border-purple-400/55',
                            text: `━ 50일 큰손선${latestMa50 ? ` (${fmt(latestMa50)})` : ''}`,
                        },
                    ].map((item) => {
                        const isAct = activeTarget === item.key;
                        return (
                            <button
                                key={item.key}
                                type="button"
                                onMouseEnter={() => setHoveredTarget(item.key)}
                                onMouseLeave={() => setHoveredTarget((prev) => (prev === item.key ? null : prev))}
                                onClick={() => togglePin(item.key)}
                                className={`whitespace-nowrap px-1.5 py-0.5 rounded border transition-all cursor-pointer ${item.cls} ${
                                    isAct ? item.activeBg : 'border-transparent hover:bg-white/5'
                                }`}
                            >
                                {item.text}
                            </button>
                        );
                    })}
                    {ma50Diagnosis && (
                        <button
                            type="button"
                            onMouseEnter={() => setHoveredTarget('ma50')}
                            onMouseLeave={() => setHoveredTarget((prev) => (prev === 'ma50' ? null : prev))}
                            onClick={() => togglePin('ma50')}
                            className={`whitespace-nowrap px-2 py-0.5 rounded-md border text-[10px] font-black transition-all cursor-pointer ${ma50Diagnosis.badgeClass}`}
                        >
                            {ma50Diagnosis.shortTag}
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}

export default function TradingAgentsFloorWidget({
    adminHeaders,
    userId = '',
    ceoProposals = [],
    quickCandidates = [],
    initialTarget = '',
    autoRunInitial = false,
    onDeployed,
}: TradingAgentsFloorWidgetProps) {
    const [query, setQuery] = useState<string>('');
    const [searchResults, setSearchResults] = useState<{ symbol: string; name: string; market?: string }[]>([]);
    const [searchOpen, setSearchOpen] = useState<boolean>(false);
    const [capitalKrw, setCapitalKrw] = useState<number>(100000);

    const [loading, setLoading] = useState<boolean>(false);
    const [loadingStage, setLoadingStage] = useState<number>(0); // 1~4 단계 불빛 애니메이션
    const [postFinishStage, setPostFinishStage] = useState<number>(0); // 완료 직후 4단계 PM 도장 3.5초 유지
    const [errorMsg, setErrorMsg] = useState<string>('');
    const [result, setResult] = useState<HedgeFundResult | null>(null);

    const [detailTab, setDetailTab] = useState<'analysts' | 'debate' | 'risk' | 'history'>('analysts');
    const [gateEnabled, setGateEnabled] = useState<boolean>(false);
    const [gateMinConf, setGateMinConf] = useState<number>(60);
    const [gateLoading, setGateLoading] = useState<boolean>(false);
    const [gateLogs, setGateLogs] = useState<GateLogItem[]>([]);
    const [historyList, setHistoryList] = useState<HedgeFundResult[]>([]);

    const [watchlistChips, setWatchlistChips] = useState<{ symbol: string; name: string }[]>([]);
    const [deployingMode, setDeployingMode] = useState<'' | 'PAPER' | 'REAL'>('');
    const [deployMsg, setDeployMsg] = useState<string>('');

    // 🏆 오늘의 13인 AI 헤지펀드 엄선 TOP 3 추천 상태
    const [top3Items, setTop3Items] = useState<Top3PickItem[]>([]);
    const [top3Meta, setTop3Meta] = useState<{
        generatedAt?: string;
        scannedCount?: number;
        elapsedSec?: number;
        fromCache?: boolean;
    }>({});
    const [top3Loading, setTop3Loading] = useState<boolean>(false);
    const [top3Error, setTop3Error] = useState<string>('');
    const [top3Collapsed, setTop3Collapsed] = useState<boolean>(false);
    const [top3DeployBusy, setTop3DeployBusy] = useState<string>('');
    const [top3DeployMsg, setTop3DeployMsg] = useState<string>('');
    const didInitTop3Ref = useRef<boolean>(false);

    // 📡 30초 0원 실시간 주가 라이브 + ⏱️ 똑똑한 5분 조건부 자동 재회의 상태
    const [livePriceEnabled, setLivePriceEnabled] = useState<boolean>(true);
    const [smartAutoEnabled, setSmartAutoEnabled] = useState<boolean>(false);
    const [liveCountdownSec, setLiveCountdownSec] = useState<number>(30);
    const [smartCountdownSec, setSmartCountdownSec] = useState<number>(300);
    const [liveTickBusy, setLiveTickBusy] = useState<boolean>(false);
    const [liveTickInfo, setLiveTickInfo] = useState<{
        checkedAt: string;
        zoneAlert: string;
        zoneLevel: 'normal' | 'entry' | 'profit' | 'win' | 'danger';
        movePct: number;
        lastCheckNote: string;
    } | null>(null);
    const [autoReanalyzeCount, setAutoReanalyzeCount] = useState<number>(0);
    const [smartPassCount, setSmartPassCount] = useState<number>(0);
    const [liveActivityLogs, setLiveActivityLogs] = useState<OfficeConsoleLog[]>([]);

    const resultRef = useRef<HedgeFundResult | null>(null);
    const loadingRef = useRef<boolean>(false);
    const basePriceRef = useRef<number>(0);
    const tickBusyRef = useRef<boolean>(false);
    const didAutoRunTargetRef = useRef<string>('');
    const runAnalysisRef = useRef<(targetOverride?: string, forceRefresh?: boolean) => Promise<void>>(async () => {});

    useEffect(() => {
        resultRef.current = result;
    }, [result]);
    useEffect(() => {
        loadingRef.current = loading;
    }, [loading]);

    // 종목이 바뀔 때만 이전 종목의 라이브 활동 로그 초기화 (같은 종목 재회의 시에는 발동 로그 유지!)
    useEffect(() => {
        setLiveActivityLogs([]);
    }, [result?.symbol]);

    // 새 분석 결과가 나올 때마다 5분 변동 비교 기준가와 타이머 리셋 (30초 시세 갱신 때는 id가 같아 유지됨!)
    useEffect(() => {
        if (result?.id) {
            basePriceRef.current = Number(result.tech?.price || 0);
            setLiveCountdownSec(30);
            setSmartCountdownSec(300);
            setLiveTickInfo(null);
        }
    }, [result?.id]);

    // 히스토리 & 게이트 상태 초기 로드
    const loadHistoryAndGate = useCallback(async () => {
        try {
            const res = await fetch(`${API_BASE_URL}/api/system/admin/auto-trader/hedge-fund/history`, {
                headers: adminHeaders,
                cache: 'no-store',
            });
            if (res.ok) {
                const json = await res.json();
                if (json?.status === 'success') {
                    setGateEnabled(!!json.gate_enabled);
                    if (typeof json.gate_min_confidence === 'number') setGateMinConf(json.gate_min_confidence);
                    if (Array.isArray(json.gate_logs)) setGateLogs(json.gate_logs);
                    if (Array.isArray(json.history)) {
                        setHistoryList(json.history);
                        if (!result && !autoRunInitial && !initialTarget && json.history.length > 0) {
                            setResult(json.history[0]);
                        }
                    }
                }
            }
        } catch {
            // ignore
        }
    }, [adminHeaders]); // eslint-disable-line react-hooks/exhaustive-deps

    // 내 관심종목 칩 로드
    useEffect(() => {
        loadHistoryAndGate();
        const loadWatch = async () => {
            try {
                const cached = localStorage.getItem('cached_watchlist');
                if (cached) {
                    const arr = JSON.parse(cached);
                    if (Array.isArray(arr) && arr.length > 0) {
                        setWatchlistChips(
                            arr.slice(0, 10).map((it: any) => ({
                                symbol: String(it?.symbol || it?.code || it || '').replace(/\.(KS|KQ)$/i, ''),
                                name: String(it?.name || it?.symbol || it || ''),
                            }))
                        );
                    }
                }
            } catch {
                // ignore
            }
            if (!userId) return;
            try {
                const res = await fetch(`${API_BASE_URL}/api/watchlist`, {
                    headers: { 'X-User-ID': userId },
                    cache: 'no-store',
                });
                if (res.ok) {
                    const json = await res.json();
                    if (json?.status === 'success' && Array.isArray(json.data) && json.data.length > 0) {
                        setWatchlistChips(
                            json.data.slice(0, 10).map((it: any) => ({
                                symbol: String(it?.symbol || it || '').replace(/\.(KS|KQ)$/i, ''),
                                name: String(it?.name || it?.symbol || it || ''),
                            }))
                        );
                    }
                }
            } catch {
                // ignore
            }
        };
        loadWatch();
    }, [userId, loadHistoryAndGate]);

    // 국내·미국 전 종목 자동완성 검색
    useEffect(() => {
        const q = query.trim();
        if (!q || q.length < 1) {
            setSearchResults([]);
            return;
        }
        const timer = setTimeout(async () => {
            try {
                const res = await fetch(`${API_BASE_URL}/api/strategy-lab/search-stocks?q=${encodeURIComponent(q)}&limit=7`);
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
        }, 180);
        return () => clearTimeout(timer);
    }, [query]);

    // 13인 헤지펀드 분석 실행
    const runAnalysis = async (targetOverride?: string, forceRefresh = false) => {
        const target = (targetOverride ?? query).trim();
        if (!target) {
            setErrorMsg('분석할 종목명 또는 코드(예: 삼성중공업, 파라다이스, NVDA)를 입력하거나 아래 칩을 눌러주세요.');
            return;
        }
        setSearchOpen(false);
        setErrorMsg('');
        setDeployMsg('');
        setLoading(true);
        setPostFinishStage(0);
        setLoadingStage(1);

        const t1 = setTimeout(() => setLoadingStage(2), 1100);
        const t2 = setTimeout(() => setLoadingStage(3), 2300);
        const t3 = setTimeout(() => setLoadingStage(4), 3400);

        try {
            const res = await fetch(`${API_BASE_URL}/api/system/admin/auto-trader/hedge-fund/analyze`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...adminHeaders },
                body: JSON.stringify({
                    target,
                    capital_krw: capitalKrw,
                    force_refresh: forceRefresh,
                }),
                cache: 'no-store',
            });
            if (!res.ok) {
                throw new Error(`HTTP ${res.status}`);
            }
            const json = await res.json();
            if (json?.status === 'success') {
                setResult(json);
                setQuery(`${json.name} (${json.symbol})`);
                loadHistoryAndGate();
                setPostFinishStage(4);
                setTimeout(() => setPostFinishStage(0), 3800);
            } else {
                setErrorMsg(json?.message || '13인 헤지펀드 분석을 완료하지 못했습니다.');
            }
        } catch (err: any) {
            setErrorMsg(`분석 오류: ${err?.message || '잠시 후 다시 시도해 주세요.'}`);
        } finally {
            clearTimeout(t1);
            clearTimeout(t2);
            clearTimeout(t3);
            setLoading(false);
            setLoadingStage(0);
        }
    };

    runAnalysisRef.current = runAnalysis;

    // 🔗 대표이사 집무실 등 외부 링크(?target=...)에서 1클릭 전송으로 도착하면 즉시 13인 정밀심사 자동 실행
    useEffect(() => {
        const cleanTarget = (initialTarget || '').trim();
        if (!autoRunInitial || !cleanTarget) return;
        if (didAutoRunTargetRef.current === cleanTarget) return;
        didAutoRunTargetRef.current = cleanTarget;
        setQuery(cleanTarget);
        const timer = setTimeout(() => {
            runAnalysisRef.current(cleanTarget, false);
        }, 150);
        return () => clearTimeout(timer);
    }, [initialTarget, autoRunInitial]);

    // 📡 완전 0원 실시간 주가 틱 & 똑똑한 5분 조건부 재회의 감지기
    const performLiveTick = useCallback(
        async (checkNews: boolean) => {
            const cur = resultRef.current;
            if (!cur || loadingRef.current || tickBusyRef.current) return;
            if (typeof document !== 'undefined' && document.hidden) return;
            tickBusyRef.current = true;
            setLiveTickBusy(true);
            try {
                const res = await fetch(`${API_BASE_URL}/api/system/admin/auto-trader/hedge-fund/live-tick`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', ...adminHeaders },
                    body: JSON.stringify({
                        symbol: cur.symbol,
                        name: cur.name,
                        is_us: cur.is_us,
                        last_price: basePriceRef.current || cur.tech.price,
                        known_titles: (cur.news_articles || []).map((a) => a.title),
                        check_news: checkNews,
                        entry_price: cur.trade_plan.entry_price,
                        target_1_price: cur.trade_plan.target_1_price,
                        target_price: cur.trade_plan.target_price,
                        stop_loss_price: cur.trade_plan.stop_loss_price,
                        move_threshold_pct: 0.8,
                    }),
                    cache: 'no-store',
                });
                if (!res.ok) return;
                const json = await res.json();
                if (json?.status !== 'success') return;

                const newPrice = Number(json.price || 0);
                const newChg = typeof json.change_pct === 'number' ? json.change_pct : cur.tech.change_pct;
                const movePct = Number(json.move_from_analysis_pct || 0);
                const checkedAt = String(json.checked_at || '');

                if (newPrice > 0) {
                    setResult((prev) => {
                        if (!prev || prev.id !== cur.id) return prev;
                        const nextBars = Array.isArray(prev.chart_bars) && prev.chart_bars.length > 0
                            ? prev.chart_bars.map((b, idx) =>
                                  idx === prev.chart_bars.length - 1
                                      ? {
                                            ...b,
                                            close: newPrice,
                                            high: Math.max(b.high, newPrice),
                                            low: Math.min(b.low, newPrice),
                                        }
                                      : b
                              )
                            : prev.chart_bars;
                        return {
                            ...prev,
                            tech: {
                                ...prev.tech,
                                price: newPrice,
                                change_pct: newChg,
                            },
                            trade_plan: {
                                ...prev.trade_plan,
                                current_price: newPrice,
                            },
                            chart_bars: nextBars,
                        };
                    });
                }

                setLiveTickInfo({
                    checkedAt,
                    zoneAlert: String(json.zone_alert || '📡 30초 실시간 시세 정상 감시 중'),
                    zoneLevel: (json.zone_level || 'normal') as 'normal' | 'entry' | 'profit' | 'win' | 'danger',
                    movePct,
                    lastCheckNote: String(json.trigger_reason || ''),
                });

                if (checkNews) {
                    if (json.should_reanalyze) {
                        setAutoReanalyzeCount((c) => c + 1);
                        setLiveActivityLogs((prev) =>
                            [
                                {
                                    category: 'all' as const,
                                    title: `⚡ [똑똑한 5분 재회의 발동 · ${checkedAt}]`,
                                    body: `${json.trigger_reason} ➔ 13인 AI 긴급 재소집 실행!`,
                                    tone: 'gold' as const,
                                },
                                ...prev,
                            ].slice(0, 6)
                        );
                        runAnalysisRef.current(`${cur.name} (${cur.symbol})`, true);
                    } else {
                        setSmartPassCount((c) => c + 1);
                        setLiveActivityLogs((prev) =>
                            [
                                {
                                    category: 'all' as const,
                                    title: `🛡️ [5분 자동점검 · 0원 패스 · ${checkedAt}]`,
                                    body: String(json.trigger_reason || '주가 변동 미미 · 새 속보 없음 → 기존 판정 유지'),
                                    tone: 'neutral' as const,
                                },
                                ...prev,
                            ].slice(0, 6)
                        );
                    }
                }
            } catch {
                // 네트워크 일시 오류 시 조용히 다음 틱 대기
            } finally {
                tickBusyRef.current = false;
                setLiveTickBusy(false);
            }
        },
        [adminHeaders]
    );

    // 1초 카운트다운 엔진 (브라우저 탭 숨김·분석 중에는 자동 일시정지!)
    useEffect(() => {
        if (!result?.symbol) return;
        if (!livePriceEnabled && !smartAutoEnabled) return;

        const iv = setInterval(() => {
            if (typeof document !== 'undefined' && document.hidden) return;
            if (loadingRef.current) return;

            if (livePriceEnabled) {
                setLiveCountdownSec((prev) => {
                    if (prev <= 1) {
                        performLiveTick(false);
                        return 30;
                    }
                    return prev - 1;
                });
            }
            if (smartAutoEnabled) {
                setSmartCountdownSec((prev) => {
                    if (prev <= 1) {
                        performLiveTick(true);
                        return 300;
                    }
                    return prev - 1;
                });
            }
        }, 1000);

        return () => clearInterval(iv);
    }, [result?.symbol, livePriceEnabled, smartAutoEnabled, performLiveTick]);

    // 자동매매 매수 직전 13인 자동 심사 스위치 토글
    const handleToggleGate = async (nextEnabled?: boolean, nextMinConf?: number) => {
        setGateLoading(true);
        try {
            const res = await fetch(`${API_BASE_URL}/api/system/admin/auto-trader/hedge-fund/gate-toggle`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...adminHeaders },
                body: JSON.stringify({
                    enabled: nextEnabled !== undefined ? nextEnabled : !gateEnabled,
                    min_confidence: nextMinConf !== undefined ? nextMinConf : gateMinConf,
                }),
            });
            if (res.ok) {
                const json = await res.json();
                if (json?.status === 'success' && json.data) {
                    setGateEnabled(!!json.data.hedge_fund_gate_enabled);
                    setGateMinConf(Number(json.data.hedge_fund_gate_min_confidence || 60));
                    if (Array.isArray(json.data.gate_logs)) setGateLogs(json.data.gate_logs);
                }
            }
        } catch {
            // ignore
        } finally {
            setGateLoading(false);
        }
    };

    // 🏆 오늘의 13인 헤지펀드 엄선 TOP 3 스캔 실행
    const scanTop3 = useCallback(
        async (forceRefresh = true) => {
            setTop3Loading(true);
            setTop3Error('');
            try {
                const watchSyms = watchlistChips
                    .slice(0, 4)
                    .map((w) => (w.symbol && w.name && w.symbol !== w.name ? `${w.name} (${w.symbol})` : w.name || w.symbol));
                const res = await fetch(`${API_BASE_URL}/api/system/admin/auto-trader/hedge-fund/top3/scan`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', ...adminHeaders },
                    body: JSON.stringify({
                        capital_krw: capitalKrw,
                        watchlist_symbols: watchSyms,
                        force_refresh: forceRefresh,
                    }),
                    cache: 'no-store',
                });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const json = await res.json();
                if (json?.status === 'success' && Array.isArray(json.items)) {
                    setTop3Items(json.items);
                    setTop3Meta({
                        generatedAt: json.generated_at || '',
                        scannedCount: Number(json.scanned_count || 0),
                        elapsedSec: Number(json.elapsed_sec || 0),
                        fromCache: Boolean(json.from_cache),
                    });
                } else {
                    setTop3Error('TOP 3 추천 종목을 산출하지 못했습니다.');
                }
            } catch (err: any) {
                setTop3Error(`TOP 3 스캔 지연: ${err?.message || '잠시 후 다시 시도해 주세요.'}`);
            } finally {
                setTop3Loading(false);
            }
        },
        [adminHeaders, capitalKrw, watchlistChips]
    );

    // 페이지 진입 시 0.01초 캐시 TOP 3 즉시 로드 (캐시 없으면 1회 자동 스캔)
    useEffect(() => {
        if (didInitTop3Ref.current) return;
        didInitTop3Ref.current = true;
        const loadCachedTop3 = async () => {
            try {
                const res = await fetch(`${API_BASE_URL}/api/system/admin/auto-trader/hedge-fund/top3`, {
                    headers: adminHeaders,
                    cache: 'no-store',
                });
                if (res.ok) {
                    const json = await res.json();
                    if (json?.status === 'success' && Array.isArray(json.items) && json.items.length > 0) {
                        setTop3Items(json.items);
                        setTop3Meta({
                            generatedAt: json.generated_at || '',
                            scannedCount: Number(json.scanned_count || 0),
                            elapsedSec: Number(json.elapsed_sec || 0),
                            fromCache: true,
                        });
                        return;
                    }
                }
                scanTop3(false);
            } catch {
                // ignore
            }
        };
        loadCachedTop3();
    }, [adminHeaders, scanTop3]);

    // 🏆 추천 카드 클릭 시 0초 즉시 픽셀 오피스 + 차트에 상세 회의 로드
    const handleSelectTop3 = (pick: Top3PickItem) => {
        if (pick.full_result) {
            setResult(pick.full_result);
            setQuery(`${pick.name} (${pick.symbol})`);
            setDetailTab('analysts');
            setPostFinishStage(4);
            setTimeout(() => setPostFinishStage(0), 3600);
        } else {
            runAnalysis(`${pick.name} (${pick.symbol})`, false);
        }
    };

    // 🏆 추천 카드에서 1클릭 가상매매 투입
    const handleQuickDeployTop3 = async (pick: Top3PickItem) => {
        setTop3DeployBusy(pick.symbol);
        setTop3DeployMsg('');
        try {
            const tp = pick.trade_plan;
            const res = await fetch(`${API_BASE_URL}/api/system/admin/auto-trader/hedge-fund/deploy`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...adminHeaders },
                body: JSON.stringify({
                    symbol: pick.symbol,
                    name: pick.name,
                    trade_mode: 'PAPER',
                    allocation_krw: capitalKrw,
                    entry_price: tp.entry_price,
                    target_price: tp.target_price,
                    stop_loss_price: tp.stop_loss_price,
                    take_profit_pct: tp.tp1_pct,
                    stop_loss_pct: Math.abs(tp.sl_pct),
                    pm_confidence: pick.confidence,
                    pm_decision: pick.decision,
                    auto_enable_master: true,
                }),
            });
            const json = await res.json();
            if (res.ok && json?.status === 'success') {
                setTop3DeployMsg(`✅ [${pick.name}] 가상 자동매매에 즉시 등록 완료! (진입 ${tp.entry_str} · 손절 ${tp.stop_loss_str})`);
                onDeployed?.();
                setTimeout(() => setTop3DeployMsg(''), 6000);
            } else {
                setTop3DeployMsg(`⚠️ [${pick.name}] 등록 실패: ${json?.detail || json?.message || '다시 시도해 주세요.'}`);
            }
        } catch (err: any) {
            setTop3DeployMsg(`⚠️ [${pick.name}] 등록 오류: ${err?.message || '네트워크 확인'}`);
        } finally {
            setTop3DeployBusy('');
        }
    };

    // 원클릭 가상/실전 자동매매 등록
    const handleDeploy = async (mode: 'PAPER' | 'REAL') => {
        if (!result) return;
        if (mode === 'REAL') {
            const ok = window.confirm(
                `🔥 [실전매매 등록 확인]\n'${result.name} (${result.symbol})'을 한국투자증권 실전 자동매매 감시 엔진에 등록할까요?\n\n` +
                    `• 투자 한도: ${capitalKrw.toLocaleString()}원\n` +
                    `• 추천 진입가: ${result.trade_plan.entry_str}\n` +
                    `• 1차 익절가: ${result.trade_plan.target_1_str} (+${result.trade_plan.tp1_pct}%)\n` +
                    `• 손절 방어선: ${result.trade_plan.stop_loss_str} (${result.trade_plan.sl_pct}%)`
            );
            if (!ok) return;
        }
        setDeployingMode(mode);
        setDeployMsg('');
        try {
            const res = await fetch(`${API_BASE_URL}/api/system/admin/auto-trader/hedge-fund/deploy`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...adminHeaders },
                body: JSON.stringify({
                    symbol: result.symbol,
                    name: result.name,
                    trade_mode: mode,
                    allocation_krw: capitalKrw,
                    entry_price: result.trade_plan.entry_price,
                    target_price: result.trade_plan.target_price,
                    stop_loss_price: result.trade_plan.stop_loss_price,
                    take_profit_pct: result.trade_plan.tp1_pct,
                    stop_loss_pct: Math.abs(result.trade_plan.sl_pct),
                    pm_confidence: result.pm.confidence,
                    pm_decision: result.pm.decision,
                    auto_enable_master: mode === 'PAPER',
                }),
            });
            const json = await res.json();
            if (res.ok && json?.status === 'success') {
                setDeployMsg(json.message || '자동매매 엔진에 등록 완료!');
                onDeployed?.();
            } else {
                setDeployMsg(`⚠️ 등록 실패: ${json?.detail || json?.message || '다시 시도해 주세요.'}`);
            }
        } catch (err: any) {
            setDeployMsg(`⚠️ 등록 오류: ${err?.message || '네트워크 확인 필요'}`);
        } finally {
            setDeployingMode('');
        }
    };

    const pmDec = result?.pm?.decision || 'HOLD';
    const pmTheme =
        pmDec === 'BUY'
            ? 'from-emerald-950/50 via-[#071a14] to-black border-emerald-400/60'
            : pmDec === 'SELL'
            ? 'from-rose-950/50 via-[#1c0910] to-black border-rose-500/60'
            : 'from-amber-950/40 via-[#1a1407] to-black border-amber-400/50';

    const stageActive = (s: number) => (loading ? loadingStage >= s : !!result);

    return (
        <section className="rounded-3xl bg-gradient-to-br from-[#070d1d] via-[#0b132b] to-[#070b16] border-2 border-indigo-400/40 shadow-2xl p-4 sm:p-6 space-y-4 relative overflow-hidden">
            {/* 상단 관제실 헤더 & 자동매매 매수 게이트 마스터 스위치 */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3.5 border-b border-white/10">
                <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="px-3 py-1 rounded-xl bg-gradient-to-r from-indigo-400 via-cyan-300 to-emerald-300 text-slate-950 font-black text-xs inline-flex items-center gap-1.5 shadow-md">
                            <Users className="w-3.5 h-3.5" />
                            <span>TradingAgents · AI 직원 13인 헤지펀드 관제실</span>
                        </span>
                        <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-cyan-500/15 text-cyan-200 border border-cyan-400/35">
                            국내·미국 전 종목 + 진입·목표·손절 차트
                        </span>
                    </div>
                    <p className="text-xs text-zinc-300 break-keep">
                        애널리스트 4인(차트·수급·뉴스·재무) ➔ 매수파 vs 매도파 끝장토론 ➔ 트레이더 &amp; 리스크 위원회 3인 ➔ PM 최종 결재까지 한 번에 돌리고, 바로 가상·실전 자동매매에 투입합니다.
                    </p>
                </div>

                {/* 🛡️ 자동매매 매수 직전 AI 13인 자동 심사 스위치 (ON/OFF) */}
                <div className={`rounded-2xl border p-3 flex flex-wrap items-center gap-3 shrink-0 transition-all ${
                    gateEnabled
                        ? 'bg-emerald-950/40 border-emerald-400/55 shadow-lg shadow-emerald-950/40'
                        : 'bg-black/50 border-white/15'
                }`}>
                    <div className="space-y-0.5">
                        <div className="flex items-center gap-1.5 text-xs font-black text-white">
                            <Shield className={`w-4 h-4 ${gateEnabled ? 'text-emerald-400' : 'text-zinc-400'}`} />
                            <span>자동매매 매수 직전 13인 자동 심사</span>
                        </div>
                        <div className="text-[10.5px] font-semibold text-zinc-300">
                            {gateEnabled
                                ? `🟢 ON · PM '매수 승인(${gateMinConf}점↑)' 종목만 자동매수 통과`
                                : '⚪ OFF · 지금은 수동 분석실로만 작동 (켜면 매수 전 자동 심사)'}
                        </div>
                    </div>

                    <div className="flex items-center gap-2 ml-auto">
                        <select
                            value={gateMinConf}
                            onChange={(e) => handleToggleGate(gateEnabled, Number(e.target.value))}
                            disabled={gateLoading}
                            className="bg-slate-900 border border-white/20 text-[11px] font-bold text-amber-200 rounded-lg px-2 py-1 focus:outline-none"
                            title="자동매수 통과 최소 확신도"
                        >
                            <option value={55}>기준 55점↑</option>
                            <option value={60}>기준 60점↑(권장)</option>
                            <option value={70}>기준 70점↑(깐깐)</option>
                        </select>

                        <button
                            type="button"
                            disabled={gateLoading}
                            onClick={() => handleToggleGate(!gateEnabled)}
                            className={`px-3.5 py-1.5 rounded-xl font-black text-xs transition-all cursor-pointer shadow-sm ${
                                gateEnabled
                                    ? 'bg-emerald-400 hover:bg-emerald-300 text-slate-950'
                                    : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-white/15'
                            }`}
                        >
                            {gateLoading ? '저장 중…' : gateEnabled ? '🟢 게이트 ON' : '⚪ 게이트 OFF'}
                        </button>
                    </div>
                </div>
            </div>

            {/* 종목 검색 투입 바 + 투자금 설정 + 빠른 선택 칩 */}
            <div className="bg-black/45 border border-white/10 rounded-2xl p-3.5 space-y-3">
                <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2">
                    <div className="relative flex-1">
                        <div className="flex items-center gap-2 bg-slate-950 border border-indigo-400/40 focus-within:border-cyan-400 rounded-xl px-3 py-2">
                            <Search className="w-4 h-4 text-cyan-300 shrink-0" />
                            <input
                                type="text"
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                                onFocus={() => searchResults.length > 0 && setSearchOpen(true)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                        e.preventDefault();
                                        if (searchResults.length > 0 && searchOpen) {
                                            runAnalysis(`${searchResults[0].name} (${searchResults[0].symbol})`);
                                        } else {
                                            runAnalysis();
                                        }
                                    }
                                }}
                                placeholder="국내·미국 전 종목 검색 (예: 클래시스, 두산에너빌리티, 파라다이스, NVDA, TSLA)"
                                className="bg-transparent text-xs sm:text-sm font-bold text-white placeholder-zinc-500 focus:outline-none w-full"
                            />
                        </div>

                        {searchOpen && searchResults.length > 0 && (
                            <div className="absolute left-0 right-0 top-full mt-1 z-40 bg-slate-900 border border-cyan-400/45 rounded-xl shadow-2xl overflow-hidden">
                                {searchResults.map((item, idx) => (
                                    <button
                                        key={`${item.symbol}-${idx}`}
                                        type="button"
                                        onClick={() => runAnalysis(`${item.name} (${item.symbol})`)}
                                        className="w-full px-3 py-2 text-left text-xs hover:bg-cyan-500/20 flex items-center justify-between gap-2 border-b border-white/5 last:border-0 cursor-pointer"
                                    >
                                        <span className="font-black text-white">{item.name}</span>
                                        <span className="font-mono text-cyan-300 text-[11px]">
                                            {item.symbol} {item.market ? `· ${item.market}` : ''}
                                        </span>
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    <div className="flex items-center gap-1.5 bg-slate-950 border border-white/15 rounded-xl px-3 py-2 shrink-0">
                        <span className="text-[11px] font-bold text-amber-300">🪙 예산</span>
                        <select
                            value={capitalKrw}
                            onChange={(e) => setCapitalKrw(Number(e.target.value))}
                            className="bg-transparent text-xs font-mono font-black text-white focus:outline-none cursor-pointer"
                        >
                            <option value={50000} className="bg-slate-900">5만원</option>
                            <option value={100000} className="bg-slate-900">10만원 (기본)</option>
                            <option value={200000} className="bg-slate-900">20만원</option>
                            <option value={300000} className="bg-slate-900">30만원</option>
                            <option value={500000} className="bg-slate-900">50만원</option>
                            <option value={1000000} className="bg-slate-900">100만원</option>
                        </select>
                    </div>

                    <button
                        type="button"
                        disabled={loading}
                        onClick={() => runAnalysis(undefined, true)}
                        className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-500 via-cyan-400 to-emerald-400 hover:brightness-110 text-slate-950 font-black text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 shadow-lg cursor-pointer disabled:opacity-60 shrink-0"
                    >
                        {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                        <span>{loading ? '13인 회의 진행 중…' : '🚀 13인 헤지펀드 회의 소집'}</span>
                    </button>
                </div>

                {/* 원클릭 퀵 칩 (집무실 오늘 상정 안건 + 내 관심종목 + 자동매매 사령부 후보/보유) */}
                <div className="space-y-1.5">
                    {ceoProposals.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10.5px] font-black text-indigo-300 shrink-0">📋 오늘 집무실 상정 안건:</span>
                            {ceoProposals.map((p, idx) => {
                                const targetArg =
                                    p.symbol && p.name && p.symbol.toUpperCase() !== p.name.toUpperCase()
                                        ? `${p.name} (${p.symbol})`
                                        : p.name || p.symbol;
                                return (
                                    <button
                                        key={`ceo-${p.symbol}-${idx}`}
                                        type="button"
                                        disabled={loading}
                                        onClick={() => runAnalysis(targetArg)}
                                        className="px-2 py-0.5 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/35 border border-indigo-400/45 text-indigo-100 text-[11px] font-bold cursor-pointer transition-colors"
                                    >
                                        👑 {p.name} {p.badge ? `(${p.badge})` : ''}
                                    </button>
                                );
                            })}
                        </div>
                    )}

                    {watchlistChips.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10.5px] font-black text-amber-300 shrink-0">⭐ 내 관심종목:</span>
                            {watchlistChips.map((w, idx) => (
                                <button
                                    key={`w-${w.symbol}-${idx}`}
                                    type="button"
                                    disabled={loading}
                                    onClick={() => runAnalysis(`${w.name} (${w.symbol})`)}
                                    className="px-2 py-0.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-amber-200 text-[11px] font-bold cursor-pointer transition-colors"
                                >
                                    {w.name}
                                </button>
                            ))}
                        </div>
                    )}

                    {quickCandidates.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10.5px] font-black text-cyan-300 shrink-0">🤖 사령부 후보·보유:</span>
                            {quickCandidates.slice(0, 8).map((c, idx) => (
                                <button
                                    key={`c-${c.symbol}-${idx}`}
                                    type="button"
                                    disabled={loading}
                                    onClick={() => runAnalysis(`${c.name} (${c.symbol})`)}
                                    className="px-2 py-0.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/35 text-cyan-200 text-[11px] font-bold cursor-pointer transition-colors"
                                >
                                    {c.name} {c.badge ? `(${c.badge})` : ''}
                                </button>
                            ))}
                        </div>
                    )}

                    {ceoProposals.length === 0 && watchlistChips.length === 0 && quickCandidates.length === 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10.5px] font-black text-zinc-400">🔥 인기 종목 바로 맡기기:</span>
                            {['클래시스 (214150)', '두산에너빌리티 (034020)', '삼성중공업 (010140)', '파라다이스 (034230)', '엔비디아 (NVDA)', '테슬라 (TSLA)'].map((s) => (
                                <button
                                    key={s}
                                    type="button"
                                    disabled={loading}
                                    onClick={() => runAnalysis(s)}
                                    className="px-2 py-0.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/15 text-zinc-200 text-[11px] font-bold cursor-pointer"
                                >
                                    {s.split(' ')[0]}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {errorMsg && (
                <div className="rounded-xl bg-rose-950/50 border border-rose-500/45 px-3.5 py-2.5 text-xs font-bold text-rose-200">
                    ⚠️ {errorMsg}
                </div>
            )}

            {/* 🏆 오늘의 13인 AI 헤지펀드 엄선 TOP 3 추천 덱 */}
            <div className="rounded-2xl bg-gradient-to-br from-amber-950/25 via-slate-950/90 to-indigo-950/35 border border-amber-400/35 p-3.5 sm:p-4 space-y-3 shadow-xl">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-950 font-black text-xs shadow-sm">
                            <Trophy className="w-3.5 h-3.5" />
                            <span>오늘의 13인 AI 엄선 TOP 3 추천</span>
                        </span>
                        <span className="text-[11px] font-bold text-zinc-300">
                            {top3Meta.scannedCount
                                ? `집무실·사령부·관심종목 ${top3Meta.scannedCount}개 후보 중 실시간 엄선`
                                : '집무실·사령부·관심종목 후보에서 13인 AI가 최상위 3종목을 자동 선별합니다'}
                        </span>
                        {top3Meta.generatedAt && (
                            <span className="text-[10.5px] font-mono text-zinc-400">
                                ({top3Meta.generatedAt.slice(5, 16)}{top3Meta.fromCache ? ' · 캐시' : top3Meta.elapsedSec ? ` · ${top3Meta.elapsedSec}초` : ''})
                            </span>
                        )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                        <button
                            type="button"
                            disabled={top3Loading}
                            onClick={() => scanTop3(true)}
                            className="px-3 py-1.5 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/50 text-amber-200 font-black text-[11px] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition-all"
                        >
                            <RefreshCw className={`w-3.5 h-3.5 ${top3Loading ? 'animate-spin' : ''}`} />
                            <span>{top3Loading ? 'TOP 3 발굴 중…' : '🔍 TOP 3 새로 발굴'}</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setTop3Collapsed((p) => !p)}
                            className="px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-300 font-bold text-[11px] cursor-pointer"
                        >
                            {top3Collapsed ? '▼ 펼치기' : '▲ 접기'}
                        </button>
                    </div>
                </div>

                {top3DeployMsg && (
                    <div className="rounded-xl bg-emerald-950/60 border border-emerald-400/45 px-3 py-2 text-xs font-bold text-emerald-200">
                        {top3DeployMsg}
                    </div>
                )}

                {top3Error && (
                    <div className="rounded-xl bg-rose-950/45 border border-rose-500/40 px-3 py-2 text-xs font-bold text-rose-200">
                        ⚠️ {top3Error}
                    </div>
                )}

                {!top3Collapsed && (
                    <>
                        {top3Loading && top3Items.length === 0 ? (
                            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                                {[1, 2, 3].map((n) => (
                                    <div key={n} className="rounded-xl bg-black/45 border border-white/10 p-3.5 space-y-2.5 animate-pulse">
                                        <div className="flex items-center justify-between">
                                            <div className="h-4 w-28 bg-amber-500/20 rounded" />
                                            <div className="h-4 w-16 bg-white/10 rounded" />
                                        </div>
                                        <div className="h-6 w-36 bg-white/10 rounded" />
                                        <div className="h-12 w-full bg-white/5 rounded-lg" />
                                        <div className="h-8 w-full bg-white/5 rounded-lg" />
                                    </div>
                                ))}
                            </div>
                        ) : top3Items.length > 0 ? (
                            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                                {top3Items.map((pick) => {
                                    const cardBorder =
                                        pick.rank === 1
                                            ? 'border-amber-400/60 bg-gradient-to-b from-amber-950/35 via-slate-950/90 to-black shadow-lg shadow-amber-950/30'
                                            : pick.rank === 2
                                            ? 'border-cyan-400/45 bg-gradient-to-b from-cyan-950/25 via-slate-950/90 to-black'
                                            : 'border-indigo-400/40 bg-gradient-to-b from-indigo-950/25 via-slate-950/90 to-black';
                                    const decCls =
                                        pick.decision === 'BUY'
                                            ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
                                            : pick.decision === 'SELL'
                                            ? 'bg-rose-500/20 border-rose-400/45 text-rose-200'
                                            : 'bg-amber-500/20 border-amber-400/45 text-amber-200';
                                    const ma50Cls =
                                        pick.ma50_tone === 'bull'
                                            ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                                            : pick.ma50_tone === 'purple'
                                            ? 'bg-purple-500/20 border-purple-400/45 text-purple-200'
                                            : pick.ma50_tone === 'gold'
                                            ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                                            : pick.ma50_tone === 'bear'
                                            ? 'bg-rose-500/15 border-rose-400/40 text-rose-200'
                                            : 'bg-orange-500/15 border-orange-400/40 text-orange-200';
                                    const isSelectedNow = result?.symbol?.toUpperCase() === pick.symbol.toUpperCase();
                                    return (
                                        <div
                                            key={`${pick.symbol}-${pick.rank}`}
                                            className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-2.5 transition-all ${cardBorder} ${
                                                isSelectedNow ? 'ring-2 ring-cyan-400/70' : ''
                                            }`}
                                        >
                                            <div className="space-y-2">
                                                {/* 1줄: 순위 메달 · 출처 · PM 판정/확신도 */}
                                                <div className="flex flex-wrap items-center justify-between gap-1.5">
                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                        <span className="text-[11px] font-black text-amber-300">
                                                            {pick.rank_badge}
                                                        </span>
                                                        <span className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-[9.5px] font-bold text-zinc-300">
                                                            {pick.source_tag}
                                                        </span>
                                                    </div>
                                                    <span className={`px-2 py-0.5 rounded-lg border text-[10.5px] font-black ${decCls}`}>
                                                        {pick.decision === 'BUY' ? '🟢 매수승인' : pick.decision === 'SELL' ? '🔴 주의' : '🟡 관망'} {pick.confidence}점
                                                    </span>
                                                </div>

                                                {/* 2줄: 종목명 · 코드 · 현재가 · 50일선 배지 */}
                                                <div className="flex items-baseline justify-between gap-2">
                                                    <div className="flex items-center gap-1.5 min-w-0">
                                                        <span className="text-base font-black text-white truncate">{pick.name}</span>
                                                        <span className="font-mono text-[10.5px] text-cyan-300 bg-cyan-500/15 px-1.5 py-0.5 rounded border border-cyan-400/30 shrink-0">
                                                            {pick.symbol}
                                                        </span>
                                                    </div>
                                                    <span className={`text-xs font-mono font-black shrink-0 ${pick.change_pct >= 0 ? 'text-rose-400' : 'text-sky-400'}`}>
                                                        {pick.is_us ? `$${pick.price.toFixed(2)}` : `${Math.round(pick.price).toLocaleString()}원`} ({pick.change_pct >= 0 ? '+' : ''}{pick.change_pct}%)
                                                    </span>
                                                </div>

                                                <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px]">
                                                    <span className={`px-2 py-0.5 rounded-md border font-black ${ma50Cls}`}>
                                                        {pick.ma50_badge}
                                                    </span>
                                                    <span className="font-mono text-zinc-400">
                                                        손익비 <strong className="text-cyan-300">1:{pick.trade_plan.risk_reward_ratio}</strong> · 10만원={pick.trade_plan.shares > 0 ? `${pick.trade_plan.shares}주` : '소수점'}
                                                    </span>
                                                </div>

                                                {/* 3줄: 진입 · 1차 · 목표 · 손절 4칸 미니 플랜 */}
                                                <div className="grid grid-cols-4 gap-1 bg-black/55 border border-white/10 rounded-xl p-2 text-center font-mono">
                                                    <div>
                                                        <div className="text-[9px] text-sky-300 font-bold">진입가</div>
                                                        <div className="text-[10.5px] font-black text-white truncate">{pick.trade_plan.entry_str}</div>
                                                    </div>
                                                    <div>
                                                        <div className="text-[9px] text-emerald-300 font-bold">1차(+{pick.trade_plan.tp1_pct}%)</div>
                                                        <div className="text-[10.5px] font-black text-emerald-300 truncate">{pick.trade_plan.target_1_str}</div>
                                                    </div>
                                                    <div>
                                                        <div className="text-[9px] text-amber-300 font-bold">목표(+{pick.trade_plan.tp_final_pct}%)</div>
                                                        <div className="text-[10.5px] font-black text-amber-300 truncate">{pick.trade_plan.target_str}</div>
                                                    </div>
                                                    <div>
                                                        <div className="text-[9px] text-rose-300 font-bold">손절({pick.trade_plan.sl_pct}%)</div>
                                                        <div className="text-[10.5px] font-black text-rose-300 truncate">{pick.trade_plan.stop_loss_str}</div>
                                                    </div>
                                                </div>

                                                {/* 4줄: PM 쉬운 1~2줄 추천 사유 */}
                                                <p className="text-[11px] text-zinc-200 leading-relaxed break-keep line-clamp-2 bg-white/[0.03] rounded-lg px-2.5 py-1.5 border border-white/5">
                                                    💬 {pick.final_reason}
                                                </p>
                                            </div>

                                            {/* 하단 1클릭 액션 버튼 2종 */}
                                            <div className="grid grid-cols-2 gap-1.5 pt-1">
                                                <button
                                                    type="button"
                                                    onClick={() => handleSelectTop3(pick)}
                                                    className="py-1.5 px-2 rounded-xl bg-indigo-500/25 hover:bg-indigo-500/40 border border-indigo-400/50 text-indigo-100 font-black text-[11px] cursor-pointer transition-all"
                                                >
                                                    🏢 13인 회의 보기
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={top3DeployBusy === pick.symbol}
                                                    onClick={() => handleQuickDeployTop3(pick)}
                                                    className="py-1.5 px-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-[11px] cursor-pointer disabled:opacity-60 transition-all"
                                                >
                                                    {top3DeployBusy === pick.symbol ? '등록 중…' : '🧪 가상매매 투입'}
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="text-xs text-zinc-400 py-3 text-center">
                                우측 상단 <strong className="text-amber-300">[🔍 TOP 3 새로 발굴]</strong> 버튼을 누르시면 13인 AI가 오늘의 최우선 3종목을 엄선해 드립니다.
                            </div>
                        )}
                    </>
                )}
            </div>

            {/* 📡 30초 0원 실시간 주가 라이브 + ⏱️ 똑똑한 5분 조건부 자동 재회의 제어 바 */}
            {result && (
                <div className="rounded-2xl bg-slate-950/85 border border-cyan-500/30 px-3.5 py-2.5 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 shadow-md">
                    {/* 좌측: 30초 0원 실시간 주가 라이브 상태 + 목표/손절 도달 배지 */}
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <button
                            type="button"
                            onClick={() => {
                                const next = !livePriceEnabled;
                                setLivePriceEnabled(next);
                                if (next) {
                                    setLiveCountdownSec(30);
                                    performLiveTick(false);
                                }
                            }}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border font-black cursor-pointer transition-all ${
                                livePriceEnabled
                                    ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200'
                                    : 'bg-zinc-900 border-white/15 text-zinc-400'
                            }`}
                            title="AI 비용 0원으로 30초마다 실시간 현재가·등락률·목표/손절 도달 여부를 자동 갱신합니다"
                        >
                            <span className="relative flex h-2 w-2">
                                {livePriceEnabled && (
                                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                                )}
                                <span className={`relative inline-flex rounded-full h-2 w-2 ${livePriceEnabled ? 'bg-emerald-400' : 'bg-zinc-500'}`} />
                            </span>
                            <span>
                                30초 0원 실시간 시세 {livePriceEnabled ? `ON (${liveCountdownSec}초)` : 'OFF'}
                            </span>
                        </button>

                        {liveTickInfo ? (
                            <span
                                className={`px-2.5 py-1 rounded-xl border font-black ${
                                    liveTickInfo.zoneLevel === 'danger'
                                        ? 'bg-rose-500/20 border-rose-400/55 text-rose-200 animate-pulse'
                                        : liveTickInfo.zoneLevel === 'win' || liveTickInfo.zoneLevel === 'profit'
                                        ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                                        : liveTickInfo.zoneLevel === 'entry'
                                        ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                                        : 'bg-white/5 border-white/10 text-zinc-200'
                                }`}
                            >
                                {liveTickInfo.zoneAlert}
                                <span className="ml-1.5 font-mono text-[10px] text-zinc-400">
                                    ({liveTickInfo.checkedAt} · 분석대비 {liveTickInfo.movePct >= 0 ? '+' : ''}{liveTickInfo.movePct}%)
                                </span>
                            </span>
                        ) : (
                            <span className="text-zinc-400 font-semibold">
                                {liveTickBusy ? '실시간 시세 조회 중…' : '현재 보고 있는 종목의 시세를 30초마다 0원으로 자동 갱신합니다'}
                            </span>
                        )}
                    </div>

                    {/* 우측: 똑똑한 5분 조건부 자동 재회의 스위치 + 지금 즉시 재회의 버튼 */}
                    <div className="flex flex-wrap items-center gap-2 text-[11px] shrink-0">
                        <button
                            type="button"
                            onClick={() => {
                                const next = !smartAutoEnabled;
                                setSmartAutoEnabled(next);
                                if (next) {
                                    setSmartCountdownSec(300);
                                }
                            }}
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl border font-black cursor-pointer transition-all ${
                                smartAutoEnabled
                                    ? 'bg-amber-500/20 border-amber-400/55 text-amber-200 shadow-sm'
                                    : 'bg-white/5 hover:bg-white/10 border-white/15 text-zinc-300'
                            }`}
                            title="5분마다 0원으로 주가 ±0.8% 변동·새 속보 여부를 체크해 변화가 있을 때만 13인 AI 재회의를 돌립니다 (탭 닫으면 자동 정지)"
                        >
                            <Clock className="w-3.5 h-3.5" />
                            <span>
                                {smartAutoEnabled
                                    ? `⏱️ 똑똑한 5분 재회의 ON (${String(Math.floor(smartCountdownSec / 60)).padStart(2, '0')}:${String(smartCountdownSec % 60).padStart(2, '0')})`
                                    : '⏱️ 똑똑한 5분 자동 재회의 OFF'}
                            </span>
                        </button>

                        {smartAutoEnabled && (
                            <span className="px-2 py-1 rounded-lg bg-black/50 border border-white/10 font-mono text-[10px] text-zinc-300">
                                AI재회의 <strong className="text-amber-300">{autoReanalyzeCount}</strong>회 · 0원패스 <strong className="text-emerald-300">{smartPassCount}</strong>회
                            </span>
                        )}

                        <button
                            type="button"
                            disabled={loading}
                            onClick={() => runAnalysis(`${result.name} (${result.symbol})`, true)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-cyan-200 font-black cursor-pointer disabled:opacity-50"
                            title="현재 종목을 최신 시세·뉴스로 지금 바로 다시 13인 회의 소집"
                        >
                            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
                            <span>지금 즉시 재회의</span>
                        </button>
                    </div>
                </div>
            )}

            {/* 🏢 2D 픽셀 라이브 트레이딩 오피스 (우드 마루 평면도 + 13명 이동 + AGENT CONSOLE!) */}
            <TradingOfficeAnimation
                isAnalyzing={loading || postFinishStage > 0}
                activeStage={loading ? loadingStage : postFinishStage}
                stockLabel={result ? `${result.name} (${result.symbol})` : query}
                priceLabel={
                    result
                        ? `${result.is_us ? `$${result.tech.price.toFixed(2)}` : `${Math.round(result.tech.price).toLocaleString()}원`} (${result.tech.change_pct >= 0 ? '+' : ''}${result.tech.change_pct}%)`
                        : ''
                }
                pmDecision={result?.pm?.decision || null}
                pmConfidence={result?.pm?.confidence || 0}
                entryLabel={result?.trade_plan?.entry_str || ''}
                targetLabel={result?.trade_plan?.target_str || ''}
                stopLabel={result?.trade_plan?.stop_loss_str || ''}
                rrRatio={result?.trade_plan?.risk_reward_ratio || 0}
                agentSummaries={(() => {
                    if (!result) return [] as OfficeAgentSummary[];
                    const list: OfficeAgentSummary[] = [];
                    (result.analysts || []).forEach((an) => {
                        const stTxt = an.stance === 'BULL' ? '🟢 긍정' : an.stance === 'BEAR' ? '🔴 주의' : '🟡 중립';
                        list.push({
                            id: an.id,
                            name: an.name,
                            role: an.role,
                            icon: an.icon,
                            stage: 1,
                            badge: `${stTxt} ${an.score}점`,
                        });
                    });
                    if (result.debate?.manager) {
                        const w = result.debate.manager.winner;
                        list.push({
                            id: 'research_manager',
                            name: result.debate.manager.name,
                            role: result.debate.manager.role,
                            icon: result.debate.manager.icon,
                            stage: 2,
                            badge: w === 'BULL' ? '🐂 매수파 승리!' : w === 'BEAR' ? '🐻 매도파 승리!' : '⚖️ 팽팽(관망)',
                        });
                    }
                    (result.risk_committee || []).forEach((rc) => {
                        list.push({
                            id: rc.id,
                            name: rc.name,
                            role: rc.role,
                            icon: rc.icon,
                            stage: 3,
                            badge: rc.vote === 'APPROVE' ? '✅ 승인' : rc.vote === 'REJECT' ? '⛔ 반대' : '⚠️ 신중',
                        });
                    });
                    return list;
                })()}
                consoleLogs={(() => {
                    if (!result) return [] as OfficeConsoleLog[];
                    const logs: OfficeConsoleLog[] = [...liveActivityLogs];
                    logs.push({
                        category: 'all',
                        title: `최종 판정: ${result.pm.decision_badge} (${result.pm.confidence}점)`,
                        body: result.pm.final_reason,
                        tone: result.pm.decision === 'BUY' ? 'bull' : result.pm.decision === 'SELL' ? 'bear' : 'gold',
                    });
                    logs.push({
                        category: 'all',
                        title: `트레이더 가격안 (손익비 1:${result.trade_plan.risk_reward_ratio})`,
                        body: result.trader.proposal,
                        tone: 'neutral',
                    });
                    if (result.news_articles?.length) {
                        const st = result.news_scan_stats || {};
                        const gCnt = st.google_count ?? result.news_articles.filter((a) => a.source === '구글뉴스').length;
                        const bCnt = st.body_scanned_count ?? result.news_articles.filter((a) => a.body_scanned).length;
                        const pCnt = st.primary_count ?? Math.max(0, result.news_articles.length - gCnt);
                        const primaryLabel = result.is_us ? '야후' : '네이버';
                        const previewHeadlines = result.news_articles
                            .slice(0, 2)
                            .map((a) => `[${a.source}] ${a.title}${a.body_scanned ? ' (본문스캔)' : ''}`)
                            .join(' / ');
                        logs.push({
                            category: 'all',
                            title: `📰 실시간 인터넷 기사 ${result.news_articles.length}건 스캔 (${primaryLabel} ${pCnt} · 구글 ${gCnt} · 본문읽기 ${bCnt}건)`,
                            body: previewHeadlines,
                            tone: 'neutral',
                        });
                    }
                    if (result.debate?.bull?.points?.length) {
                        logs.push({
                            category: 'debate',
                            title: `🐂 매수파(${result.debate.bull.name}) 핵심 주장`,
                            body: result.debate.bull.points[0],
                            tone: 'bull',
                        });
                    }
                    if (result.debate?.bear?.points?.length) {
                        logs.push({
                            category: 'debate',
                            title: `🐻 매도파(${result.debate.bear.name}) 핵심 반박`,
                            body: result.debate.bear.points[0],
                            tone: 'bear',
                        });
                    }
                    if (result.debate?.manager?.verdict) {
                        logs.push({
                            category: 'debate',
                            title: `⚖️ 리서치 팀장(${result.debate.manager.name}) 판결`,
                            body: result.debate.manager.verdict,
                            tone: 'gold',
                        });
                    }
                    (result.risk_committee || []).forEach((rc) => {
                        const vKo = rc.vote === 'APPROVE' ? '승인' : rc.vote === 'REJECT' ? '반대' : '신중';
                        logs.push({
                            category: 'risk',
                            title: `${rc.icon} ${rc.name}(${rc.role}) · ${vKo}`,
                            body: rc.comment,
                            tone: rc.vote === 'APPROVE' ? 'bull' : rc.vote === 'REJECT' ? 'bear' : 'gold',
                        });
                    });
                    (result.analysts || []).forEach((an) => {
                        logs.push({
                            category: 'all',
                            title: `${an.icon} ${an.name}(${an.role}) · ${an.score}점`,
                            body: an.summary,
                            tone: an.stance === 'BULL' ? 'bull' : an.stance === 'BEAR' ? 'bear' : 'neutral',
                        });
                    });
                    return logs;
                })()}
                onSelectAgent={(_agentId, stage) => {
                    if (stage === 1) setDetailTab('analysts');
                    else if (stage === 2) setDetailTab('debate');
                    else if (stage === 3) setDetailTab('risk');
                    else setDetailTab('history');
                }}
            />

            {/* 4단계 13인 헤지펀드 조직도 라이브 파이프라인 */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                {[
                    {
                        step: 1,
                        title: '1단계 · 애널리스트 (4인)',
                        members: '📈차트 · 💰수급 · 📰뉴스 · 🏢재무',
                        status: loading && loadingStage === 1
                            ? '실시간 데이터 수집 중…'
                            : result
                            ? `평균 ${Math.round(result.analysts.reduce((a, b) => a + b.score, 0) / Math.max(1, result.analysts.length))}점`
                            : '대기 중',
                    },
                    {
                        step: 2,
                        title: '2단계 · 리서치 토론 (3인)',
                        members: '🐂매수파 vs 🐻매도파 ➔ ⚖️팀장',
                        status: loading && loadingStage === 2
                            ? '찬반 끝장토론 중…'
                            : result
                            ? (result.debate.manager.winner === 'BULL' ? '🐂 매수파 우세' : result.debate.manager.winner === 'BEAR' ? '🐻 매도파 우세' : '⚖️ 팽팽함')
                            : '대기 중',
                    },
                    {
                        step: 3,
                        title: '3단계 · 트레이더·리스크 (4인)',
                        members: '💼트레이더 + 🔥공격 · ⚖️중립 · 🛡️보수',
                        status: loading && loadingStage === 3
                            ? '가격·위험 심사 중…'
                            : result
                            ? `승인 ${result.risk_committee.filter((r) => r.vote === 'APPROVE').length}/3명`
                            : '대기 중',
                    },
                    {
                        step: 4,
                        title: '4단계 · PM 결재·집행 (2인)',
                        members: '👔PM 최종 결재 ➔ ⚡자동매매',
                        status: loading && loadingStage === 4
                            ? 'PM 최종 결재 중…'
                            : result
                            ? result.pm.decision_badge
                            : '대기 중',
                    },
                ].map((st) => {
                    const isCurrent = loading && loadingStage === st.step;
                    const isDone = stageActive(st.step) && !isCurrent;
                    return (
                        <div
                            key={st.step}
                            className={`rounded-xl border p-2.5 transition-all ${
                                isCurrent
                                    ? 'bg-cyan-500/20 border-cyan-400 shadow-lg shadow-cyan-500/20 animate-pulse'
                                    : isDone
                                    ? 'bg-white/[0.04] border-emerald-500/40'
                                    : 'bg-black/40 border-white/10 opacity-75'
                            }`}
                        >
                            <div className="flex items-center justify-between gap-1">
                                <span className="text-[11px] font-black text-white">{st.title}</span>
                                <span className={`w-2 h-2 rounded-full ${isCurrent ? 'bg-cyan-300' : isDone ? 'bg-emerald-400' : 'bg-zinc-600'}`} />
                            </div>
                            <div className="text-[10px] text-zinc-400 mt-0.5 truncate">{st.members}</div>
                            <div className="text-[11px] font-black text-amber-300 mt-1 truncate">{st.status}</div>
                        </div>
                    );
                })}
            </div>

            {/* 메인 결과 보드: [좌] 진입·목표·손절 캔들 차트  |  [우] PM 최종 결재 & 1클릭 자동매매 등록 */}
            {result && (
                <div className="space-y-4">
                    <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5">
                        {/* 좌측 7칸: 실시간 주가 차트 + 가격선 오버레이 */}
                        <div className="xl:col-span-7 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-lg font-black text-white">{result.name}</span>
                                    <span className="font-mono text-xs text-cyan-300 bg-cyan-500/15 px-2 py-0.5 rounded border border-cyan-400/30">
                                        {result.symbol}
                                    </span>
                                    <span className="text-xs font-bold text-zinc-300">{result.market_badge}</span>
                                    <span className={`text-xs font-mono font-black ${result.tech.change_pct >= 0 ? 'text-rose-400' : 'text-sky-400'}`}>
                                        {result.is_us ? `$${result.tech.price.toFixed(2)}` : `${Math.round(result.tech.price).toLocaleString()}원`} ({result.tech.change_pct >= 0 ? '+' : ''}{result.tech.change_pct}%)
                                    </span>
                                </div>
                                <div className="text-[10.5px] text-zinc-400 font-mono flex items-center gap-1.5">
                                    <Clock className="w-3 h-3" />
                                    <span>{result.analyzed_at} ({result.elapsed_sec}초 · {result.ai_powered ? 'Gemini AI' : '정밀 퀀트'})</span>
                                </div>
                            </div>

                            <PriceOverlayCandleChart
                                bars={result.chart_bars}
                                plan={result.trade_plan}
                                isUs={result.is_us}
                            />
                        </div>

                        {/* 우측 5칸: PM 최종 결재서 + 10만원 플랜 + 1클릭 자동매매 등록 */}
                        <div className={`xl:col-span-5 rounded-2xl border-2 bg-gradient-to-br p-4 flex flex-col justify-between space-y-3 shadow-xl ${pmTheme}`}>
                            <div className="space-y-3">
                                <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-white/10">
                                    <div>
                                        <div className="text-[11px] font-bold text-zinc-300 flex items-center gap-1">
                                            <span>{result.pm.icon}</span>
                                            <span>{result.pm.name} · {result.pm.role}</span>
                                        </div>
                                        <div className="text-lg sm:text-xl font-black text-white mt-0.5">
                                            {result.pm.decision_badge}
                                        </div>
                                    </div>
                                    <div className="text-right shrink-0">
                                        <div className="text-[10px] text-zinc-400 font-bold">PM 확신도</div>
                                        <div className="text-2xl font-mono font-black text-amber-300 leading-none">
                                            {result.pm.confidence}<span className="text-xs text-zinc-400">점</span>
                                        </div>
                                        <div className="text-[10px] text-zinc-300 font-bold mt-0.5">위험도: {result.pm.risk_level}</div>
                                    </div>
                                </div>

                                <p className="text-xs sm:text-[13px] font-semibold text-zinc-100 leading-relaxed break-keep bg-black/50 border border-white/10 rounded-xl p-3">
                                    💬 {result.pm.final_reason}
                                </p>

                                {/* 진입 / 1차익절 / 최종목표 / 손절 4칸 */}
                                <div className="grid grid-cols-2 gap-2 text-xs">
                                    <div className="bg-black/50 border border-sky-400/35 rounded-xl p-2">
                                        <div className="text-[10px] text-sky-300 font-bold">🟢 추천 진입가</div>
                                        <div className="font-mono font-black text-white text-sm">{result.trade_plan.entry_str}</div>
                                    </div>
                                    <div className="bg-black/50 border border-rose-400/35 rounded-xl p-2">
                                        <div className="text-[10px] text-rose-300 font-bold">🛡️ 손절 방어선 ({result.trade_plan.sl_pct}%)</div>
                                        <div className="font-mono font-black text-rose-300 text-sm">{result.trade_plan.stop_loss_str}</div>
                                    </div>
                                    <div className="bg-black/50 border border-emerald-400/35 rounded-xl p-2">
                                        <div className="text-[10px] text-emerald-300 font-bold">🎯 1차 반팔기 (+{result.trade_plan.tp1_pct}%)</div>
                                        <div className="font-mono font-black text-emerald-300 text-sm">{result.trade_plan.target_1_str}</div>
                                    </div>
                                    <div className="bg-black/50 border border-amber-400/35 rounded-xl p-2">
                                        <div className="text-[10px] text-amber-300 font-bold">🏆 최종 목표 (+{result.trade_plan.tp_final_pct}%)</div>
                                        <div className="font-mono font-black text-amber-300 text-sm">{result.trade_plan.target_str}</div>
                                    </div>
                                </div>

                                {/* 대표님 투자금(10만원) 실전 계산표 */}
                                <div className="bg-white/[0.04] border border-white/10 rounded-xl p-2.5 text-[11px] space-y-1">
                                    <div className="flex items-center justify-between font-black text-amber-300">
                                        <span>🪙 예산 {(result.trade_plan.capital_krw / 10000).toLocaleString()}만원 실전 플랜</span>
                                        <span className="font-mono text-cyan-300">손익비 1 : {result.trade_plan.risk_reward_ratio}</span>
                                    </div>
                                    {result.trade_plan.price_exceeds_budget ? (
                                        <div className="text-rose-300 font-bold">
                                            1주 가격이 설정 예산보다 높아 예산을 높이거나 소수점 매수가 필요합니다.
                                        </div>
                                    ) : (
                                        <div className="flex flex-wrap items-center justify-between gap-1 text-zinc-200 font-mono">
                                            <span>딱 <strong className="text-white">{result.trade_plan.shares}주</strong> ({result.trade_plan.invest_krw.toLocaleString()}원)</span>
                                            <span className="text-emerald-300">목표 +{result.trade_plan.expected_profit_krw.toLocaleString()}원</span>
                                            <span className="text-rose-300">손절 -{result.trade_plan.max_loss_krw.toLocaleString()}원</span>
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* 원클릭 가상매매 / 실전매매 즉시 등록 버튼 */}
                            <div className="space-y-2 pt-2 border-t border-white/10">
                                <div className="grid grid-cols-2 gap-2">
                                    <button
                                        type="button"
                                        disabled={!!deployingMode}
                                        onClick={() => handleDeploy('PAPER')}
                                        className="py-2.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs cursor-pointer transition-all shadow-md disabled:opacity-60 inline-flex items-center justify-center gap-1"
                                    >
                                        <Zap className="w-3.5 h-3.5" />
                                        <span>{deployingMode === 'PAPER' ? '등록 중…' : '🧪 가상매매 등록'}</span>
                                    </button>
                                    <button
                                        type="button"
                                        disabled={!!deployingMode}
                                        onClick={() => handleDeploy('REAL')}
                                        className="py-2.5 px-3 rounded-xl bg-gradient-to-r from-rose-500 to-amber-500 hover:brightness-110 text-white font-black text-xs cursor-pointer transition-all shadow-md disabled:opacity-60 inline-flex items-center justify-center gap-1"
                                    >
                                        <Zap className="w-3.5 h-3.5" />
                                        <span>{deployingMode === 'REAL' ? '등록 중…' : '🔥 실전매매 등록'}</span>
                                    </button>
                                </div>
                                {deployMsg && (
                                    <div className="text-[11px] font-bold text-emerald-200 bg-emerald-950/50 border border-emerald-500/40 rounded-lg px-2.5 py-1.5 break-keep">
                                        {deployMsg}
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* 하단 13인 부서별 상세 회의록 (4개 탭) */}
                    <div className="bg-black/45 border border-white/10 rounded-2xl p-3.5 space-y-3">
                        <div className="flex flex-wrap items-center gap-1.5 border-b border-white/10 pb-2.5">
                            {[
                                {
                                    id: 'analysts',
                                    label: result.news_articles?.length
                                        ? `📊 애널리스트 4인 · 📰 기사 ${result.news_articles.length}건`
                                        : '📊 애널리스트 4인 보고서',
                                },
                                { id: 'debate', label: '⚔️ 매수파 vs 매도파 끝장토론 (3인)' },
                                { id: 'risk', label: '🛡️ 트레이더 & 리스크 위원회 (4인)' },
                                { id: 'history', label: `📜 심사 기록 (${historyList.length}) · 게이트 로그 (${gateLogs.length})` },
                            ].map((t) => (
                                <button
                                    key={t.id}
                                    type="button"
                                    onClick={() => setDetailTab(t.id as any)}
                                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                                        detailTab === t.id
                                            ? 'bg-indigo-500 text-white shadow-md'
                                            : 'bg-white/5 text-zinc-300 hover:bg-white/10 border border-white/10'
                                    }`}
                                >
                                    {t.label}
                                </button>
                            ))}
                        </div>

                        {/* 탭 1: 애널리스트 4인 + 방금 읽은 실시간 인터넷 기사 보드 */}
                        {detailTab === 'analysts' && (
                            <div className="space-y-3">
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                                    {result.analysts.map((an) => {
                                        const badgeStyle =
                                            an.stance === 'BULL'
                                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                                                : an.stance === 'BEAR'
                                                ? 'bg-rose-500/20 text-rose-300 border-rose-400/40'
                                                : 'bg-amber-500/20 text-amber-200 border-amber-400/40';
                                        const stanceKo = an.stance === 'BULL' ? '🟢 긍정' : an.stance === 'BEAR' ? '🔴 주의' : '🟡 중립';
                                        return (
                                            <div key={an.id} className="rounded-xl bg-slate-950/90 border border-white/10 p-3 space-y-2">
                                                <div className="flex items-center justify-between gap-1">
                                                    <div className="flex items-center gap-1.5">
                                                        <span className="text-base">{an.icon}</span>
                                                        <div>
                                                            <div className="text-xs font-black text-white">{an.name}</div>
                                                            <div className="text-[10px] text-zinc-400 font-bold">{an.role}</div>
                                                        </div>
                                                    </div>
                                                    <span className={`px-2 py-0.5 rounded-lg border text-[10.5px] font-black ${badgeStyle}`}>
                                                        {stanceKo} {an.score}점
                                                    </span>
                                                </div>
                                                <p className="text-xs text-zinc-200 leading-relaxed break-keep">{an.summary}</p>
                                            </div>
                                        );
                                    })}
                                </div>

                                {/* 실시간 인터넷 기사 스캔 보드 (네이버/야후 + 구글 뉴스 RSS + 핵심 본문 스캔) */}
                                <div className="rounded-xl bg-slate-950/85 border border-cyan-500/25 p-3 space-y-2.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex items-center gap-1.5 text-xs font-black text-cyan-200">
                                            <Newspaper className="w-4 h-4 text-cyan-300 shrink-0" />
                                            <span>박준영 뉴스 애널리스트가 방금 읽은 실시간 인터넷 기사</span>
                                        </div>
                                        {(() => {
                                            const arts = result.news_articles || [];
                                            const st = result.news_scan_stats || {};
                                            const totalCnt = st.total ?? arts.length;
                                            const gCnt = st.google_count ?? arts.filter((a) => a.source === '구글뉴스').length;
                                            const pCnt = st.primary_count ?? Math.max(0, totalCnt - gCnt);
                                            const bCnt = st.body_scanned_count ?? arts.filter((a) => a.body_scanned).length;
                                            return (
                                                <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-bold">
                                                    <span className="px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-zinc-200">
                                                        총 {totalCnt}건
                                                    </span>
                                                    <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/30 text-emerald-300">
                                                        {result.is_us ? '🟣 야후파이낸스' : '🟢 네이버뉴스'} {pCnt}건
                                                    </span>
                                                    <span className="px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-400/30 text-sky-300">
                                                        🔵 구글뉴스 {gCnt}건
                                                    </span>
                                                    <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/40 text-amber-200">
                                                        📄 본문 정밀읽기 {bCnt}건
                                                    </span>
                                                </div>
                                            );
                                        })()}
                                    </div>

                                    {result.news_articles && result.news_articles.length > 0 ? (
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                            {result.news_articles.map((art, idx) => {
                                                const srcBadge =
                                                    art.source === '구글뉴스'
                                                        ? 'bg-sky-500/20 text-sky-200 border-sky-400/40'
                                                        : art.source === '야후파이낸스'
                                                        ? 'bg-violet-500/20 text-violet-200 border-violet-400/40'
                                                        : 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40';
                                                return (
                                                    <div
                                                        key={`${art.title}-${idx}`}
                                                        className={`rounded-lg border p-2.5 space-y-1.5 transition-colors ${
                                                            art.body_scanned
                                                                ? 'bg-cyan-950/25 border-cyan-400/35'
                                                                : 'bg-black/45 border-white/10'
                                                        }`}
                                                    >
                                                        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px]">
                                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                                <span className={`px-1.5 py-0.5 rounded border font-black ${srcBadge}`}>
                                                                    {art.source}
                                                                </span>
                                                                {art.body_scanned && (
                                                                    <span className="px-1.5 py-0.5 rounded border bg-amber-500/20 border-amber-400/40 text-amber-200 font-black">
                                                                        📄 본문 스캔 완료
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <span className="text-zinc-400 font-mono truncate max-w-[160px]">
                                                                {art.press}{art.datetime ? ` · ${art.datetime}` : ''}
                                                            </span>
                                                        </div>

                                                        {art.url ? (
                                                            <a
                                                                href={art.url}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                className="block text-xs font-bold text-white hover:text-cyan-300 transition-colors leading-snug break-keep group"
                                                            >
                                                                <span>{art.title}</span>
                                                                <ExternalLink className="w-3 h-3 inline-block ml-1 mb-0.5 text-zinc-400 group-hover:text-cyan-300" />
                                                            </a>
                                                        ) : (
                                                            <div className="text-xs font-bold text-white leading-snug break-keep">
                                                                {art.title}
                                                            </div>
                                                        )}

                                                        {art.snippet && (
                                                            <div className="text-[11px] text-zinc-300 bg-black/55 border border-white/10 rounded-md px-2 py-1.5 leading-relaxed break-keep line-clamp-3">
                                                                <span className="text-cyan-300 font-black mr-1">
                                                                    {art.body_scanned ? 'AI가 읽은 본문:' : '기사 요약:'}
                                                                </span>
                                                                {art.snippet}
                                                            </div>
                                                        )}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    ) : (
                                        <div className="text-xs text-zinc-400 py-2">
                                            최근 7일 내 검색된 주요 인터넷 속보 기사가 없어 차트·수급·재무 팩트를 중심으로 분석했습니다.
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}

                        {/* 탭 2: 매수파 vs 매도파 끝장토론 */}
                        {detailTab === 'debate' && (
                            <div className="space-y-3">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    <div className="rounded-xl bg-emerald-950/25 border border-emerald-500/35 p-3.5 space-y-2">
                                        <div className="flex items-center gap-2 text-xs font-black text-emerald-300">
                                            <span>{result.debate.bull.icon}</span>
                                            <span>{result.debate.bull.name} · {result.debate.bull.role}</span>
                                        </div>
                                        <ul className="space-y-1.5 text-xs text-zinc-100 leading-relaxed">
                                            {result.debate.bull.points.map((pt, i) => (
                                                <li key={i} className="flex items-start gap-1.5 break-keep">
                                                    <TrendingUp className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                                                    <span>{pt}</span>
                                                </li>
                                            ))}
                                        </ul>
                                    </div>

                                    <div className="rounded-xl bg-rose-950/25 border border-rose-500/35 p-3.5 space-y-2">
                                        <div className="flex items-center gap-2 text-xs font-black text-rose-300">
                                            <span>{result.debate.bear.icon}</span>
                                            <span>{result.debate.bear.name} · {result.debate.bear.role}</span>
                                        </div>
                                        <ul className="space-y-1.5 text-xs text-zinc-100 leading-relaxed">
                                            {result.debate.bear.points.map((pt, i) => (
                                                <li key={i} className="flex items-start gap-1.5 break-keep">
                                                    <TrendingDown className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                                                    <span>{pt}</span>
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                </div>

                                <div className="rounded-xl bg-indigo-950/35 border border-indigo-400/40 p-3 flex flex-wrap items-center gap-2 text-xs text-indigo-100">
                                    <span className="px-2.5 py-0.5 rounded-lg bg-indigo-500/30 border border-indigo-400/50 text-indigo-200 font-black shrink-0">
                                        {result.debate.manager.icon} {result.debate.manager.name} 팀장 판결
                                    </span>
                                    <span className="font-semibold break-keep flex-1">{result.debate.manager.verdict}</span>
                                </div>
                            </div>
                        )}

                        {/* 탭 3: 트레이더 & 리스크 위원회 3인 */}
                        {detailTab === 'risk' && (
                            <div className="space-y-3">
                                <div className="rounded-xl bg-sky-950/30 border border-sky-400/35 p-3 text-xs text-sky-100">
                                    <span className="font-black text-sky-300 mr-1.5">
                                        {result.trader.icon} {result.trader.name} ({result.trader.role}) 제안:
                                    </span>
                                    <span className="font-semibold break-keep">{result.trader.proposal}</span>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                                    {result.risk_committee.map((rc) => {
                                        const vStyle =
                                            rc.vote === 'APPROVE'
                                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                                                : rc.vote === 'REJECT'
                                                ? 'bg-rose-500/20 text-rose-300 border-rose-400/40'
                                                : 'bg-amber-500/20 text-amber-200 border-amber-400/40';
                                        const vLabel = rc.vote === 'APPROVE' ? '✅ 승인' : rc.vote === 'REJECT' ? '⛔ 반대' : '⚠️ 소액/신중';
                                        return (
                                            <div key={rc.id} className="rounded-xl bg-slate-950/90 border border-white/10 p-3 space-y-1.5">
                                                <div className="flex items-center justify-between gap-1">
                                                    <span className="text-xs font-black text-white">
                                                        {rc.icon} {rc.name} <span className="text-[10px] text-zinc-400 font-bold">({rc.role})</span>
                                                    </span>
                                                    <span className={`px-2 py-0.5 rounded-md border text-[10.5px] font-black ${vStyle}`}>
                                                        {vLabel}
                                                    </span>
                                                </div>
                                                <p className="text-xs text-zinc-300 leading-relaxed break-keep">{rc.comment}</p>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        {/* 탭 4: 최근 심사 기록 & 자동매매 게이트 통과/차단 로그 */}
                        {detailTab === 'history' && (
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                                <div className="space-y-1.5">
                                    <div className="text-xs font-black text-cyan-300">📜 최근 13인 헤지펀드 심사 기록 (클릭 시 다시 보기)</div>
                                    {historyList.length === 0 ? (
                                        <div className="text-xs text-zinc-400 py-3">아직 심사 기록이 없습니다.</div>
                                    ) : (
                                        <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                                            {historyList.map((h) => (
                                                <button
                                                    key={h.id}
                                                    type="button"
                                                    onClick={() => {
                                                        setResult(h);
                                                        setDetailTab('analysts');
                                                    }}
                                                    className="w-full text-left rounded-xl bg-white/[0.03] hover:bg-white/10 border border-white/10 px-3 py-2 flex items-center justify-between gap-2 text-xs cursor-pointer"
                                                >
                                                    <div className="min-w-0">
                                                        <span className="font-black text-white">{h.name}</span>{' '}
                                                        <span className="font-mono text-[10.5px] text-zinc-400">{h.symbol}</span>
                                                        <div className="text-[10px] text-zinc-400 font-mono">{h.analyzed_at}</div>
                                                    </div>
                                                    <span className="font-black text-[11px] shrink-0 text-amber-300">
                                                        {h.pm?.decision_badge} ({h.pm?.confidence}점)
                                                    </span>
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </div>

                                <div className="space-y-1.5">
                                    <div className="text-xs font-black text-emerald-300">🛡️ 자동매매 매수 직전 13인 게이트 통과/차단 로그</div>
                                    {gateLogs.length === 0 ? (
                                        <div className="text-xs text-zinc-400 py-3">
                                            게이트 스위치를 ON으로 켜두시면, 자동매매가 매수 직전 13인 헤지펀드에 심사한 통과/차단 내역이 여기에 실시간 기록됩니다.
                                        </div>
                                    ) : (
                                        <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                                            {gateLogs.map((gl) => (
                                                <div
                                                    key={gl.id}
                                                    className={`rounded-xl border px-3 py-2 text-[11px] space-y-0.5 ${
                                                        gl.approved
                                                            ? 'bg-emerald-950/30 border-emerald-500/35'
                                                            : 'bg-rose-950/30 border-rose-500/35'
                                                    }`}
                                                >
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="font-black text-white">
                                                            {gl.approved ? <CheckCircle2 className="w-3.5 h-3.5 inline text-emerald-400 mr-1" /> : <AlertTriangle className="w-3.5 h-3.5 inline text-rose-400 mr-1" />}
                                                            {gl.name} ({gl.symbol}) · {gl.approved ? '매수 통과' : '매수 차단'}
                                                        </span>
                                                        <span className="font-mono text-[10px] text-zinc-400">{gl.timestamp}</span>
                                                    </div>
                                                    <div className="text-zinc-300 break-keep">
                                                        {gl.decision_badge} ({gl.confidence}점) — {gl.reason}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </section>
    );
}

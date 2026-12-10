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
    Wallet,
    Pencil,
    Plus,
    Save,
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

interface UserPositionAnalysis {
    has_position: boolean;
    source?: string;
    source_label?: string;
    is_us?: boolean;
    fx_rate?: number;
    avg_price: number;
    avg_price_str: string;
    quantity: number;
    current_price: number;
    prev_close: number;
    day_change_amt: number;
    cost_basis: number;
    eval_value: number;
    total_pnl: number;
    total_pnl_pct: number;
    today_pnl: number;
    today_pnl_pct: number;
    cost_basis_krw: number;
    eval_value_krw: number;
    total_pnl_krw: number;
    today_pnl_krw: number;
    to_breakeven_pct?: number;
    at_target1_pnl_krw?: number;
    at_target_pnl_krw?: number;
    at_stop_pnl_krw?: number;
    holder_action?: string;
    holder_badge?: string;
    holder_tone?: 'win' | 'bull' | 'neutral' | 'purple' | 'danger' | string;
    holder_verdict?: string;
}

interface WatchlistChipItem {
    symbol: string;
    rawSymbol: string;
    name: string;
    avgPrice: number;
    quantity: number;
}

interface WatchlistPnlItem {
    symbol: string;
    raw_symbol: string;
    name: string;
    is_us: boolean;
    market_session?: string;
    fx_rate: number;
    avg_price: number;
    quantity: number;
    has_position: boolean;
    current_price: number;
    prev_close: number;
    day_change_amt: number;
    change_pct: number;
    cost_basis: number;
    eval_value: number;
    total_pnl: number;
    total_pnl_pct: number;
    today_pnl: number;
    cost_basis_krw: number;
    eval_value_krw: number;
    total_pnl_krw: number;
    today_pnl_krw: number;
}

interface WatchlistPnlSummary {
    total_count: number;
    holding_count: number;
    total_cost_krw: number;
    total_eval_krw: number;
    total_pnl_krw: number;
    total_pnl_pct: number;
    today_pnl_krw: number;
    today_pnl_pct: number;
    checked_at?: string;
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
        prev_close?: number;
        day_change_amt?: number;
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
    user_position?: UserPositionAnalysis | null;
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
    intelligence?: {
        updated_at?: string;
        investor_flow?: {
            is_us?: boolean;
            foreign_5d_eok?: number;
            inst_5d_eok?: number;
            foreign_streak?: number;
            inst_streak?: number;
            foreign_hold_ratio?: string;
            is_twin_buy?: boolean;
            flow_badge?: string;
            flow_tone?: string;
            easy_note?: string;
            daily_rows?: { date: string; foreign_qty: number; inst_qty: number }[];
        };
        events_dart?: {
            dart_count_7d?: number;
            latest_disclosures?: { date: string; title: string }[];
            dividend_yield_pct?: number;
            market_cap_str?: string;
            event_badges?: string[];
            easy_event_note?: string;
        };
        valuation?: {
            per?: number | null;
            pbr?: number | null;
            industry_per?: number | null;
            per_gap_pct?: number | null;
            val_light?: 'green' | 'yellow' | 'red' | string;
            val_badge?: string;
            easy_val_note?: string;
            peers?: { symbol: string; name: string; price_str: string; change_pct: number }[];
        };
        orderbook?: {
            buy_power_pct?: number;
            strength_pct?: number;
            total_buy_qty?: number;
            total_sell_qty?: number;
            strength_badge?: string;
            strength_tone?: string;
            easy_note?: string;
        };
        us_butterfly?: {
            theme_label?: string;
            leaders?: { symbol: string; name: string; price_str: string; change_pct: number }[];
            avg_us_chg_pct?: number;
            fx_rate?: number;
            fx_chg_pct?: number;
            wind_badge?: string;
            wind_tone?: string;
            easy_note?: string;
        };
    } | null;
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

interface HealthCheckCrossEvent {
    type: 'golden' | 'dead';
    badge: string;
    date: string;
    days_ago: number;
}

interface HealthCheckItem {
    symbol: string;
    raw_symbol: string;
    name: string;
    is_us: boolean;
    source_group?: 'watchlist' | 'paper' | string;
    source_badge?: string;
    market_session?: string;
    current_price: number;
    current_price_str: string;
    change_pct: number;
    has_position: boolean;
    avg_price: number;
    avg_price_str: string;
    quantity: number;
    pnl_pct: number | null;
    pnl_krw: number | null;
    cost_basis_krw: number;
    ma20: number;
    ma50: number;
    ma50_str: string;
    ma50_gap_pct: number | null;
    ma50_tag: string;
    ma50_tone: 'bull' | 'bear' | 'neutral' | string;
    cross_event?: HealthCheckCrossEvent | null;
    rsi14: number;
    rsi_label: string;
    rsi_tone: 'danger' | 'bull' | 'neutral' | string;
    vol_ratio: number;
    stop_loss_price: number;
    stop_loss_str: string;
    stop_buffer_pct: number | null;
    recent_dart_count: number;
    latest_dart_title?: string | null;
    latest_dart_date?: string | null;
    latest_dart_tone?: string | null;
    traffic_light: 'red' | 'yellow' | 'green';
    light_badge: string;
    reasons: string[];
    action_guide: string;
}

interface HealthCheckSummary {
    total: number;
    holding: number;
    green: number;
    yellow: number;
    red: number;
    total_pnl_krw: number;
    total_pnl_pct: number;
    overall_diagnosis: string;
}

interface HealthCheckResponse {
    status: string;
    checked_at?: string;
    elapsed_sec?: number;
    items: HealthCheckItem[];
    summary: HealthCheckSummary;
}

interface ScorecardItem {
    id?: string;
    symbol: string;
    name: string;
    is_us: boolean;
    analyzed_at: string;
    action: string;
    confidence: number;
    review_price: number;
    review_price_str: string;
    live_price: number;
    live_price_str: string;
    live_day_chg: number;
    actual_return_pct: number;
    target_1_str: string;
    target_str: string;
    stop_loss_str: string;
    outcome_status: 'hit' | 'miss' | 'neutral' | string;
    outcome_badge: string;
    easy_note: string;
}

interface ScorecardAnalystStat {
    label: string;
    icon: string;
    hits: number;
    total: number;
    hit_rate_pct: number | null;
}

interface ScorecardSummary {
    total_graded: number;
    buy_count: number;
    buy_win_count: number;
    buy_win_rate_pct: number;
    buy_avg_return_pct: number;
    hold_count: number;
    hold_defense_count: number;
    hold_defense_rate_pct: number;
    overall_hit_rate_pct: number;
    best_pick?: { name: string; return_pct: number; action: string } | null;
    worst_pick?: { name: string; return_pct: number; action: string } | null;
    easy_verdict: string;
}

interface ScorecardResponse {
    status: string;
    checked_at?: string;
    elapsed_sec?: number;
    items: ScorecardItem[];
    analyst_leaderboard: ScorecardAnalystStat[];
    summary: ScorecardSummary;
}

function detectRecentCrossFromBars(bars?: ChartBar[]): { type: 'golden' | 'dead'; badge: string; date: string } | null {
    if (!bars || bars.length < 3) return null;
    const tail = bars.slice(-16);
    for (let i = tail.length - 1; i >= 1; i--) {
        const prev = tail[i - 1];
        const curr = tail[i];
        const p20 = Number(prev?.ma20 || 0);
        const p50 = Number(prev?.ma50 || prev?.ma60 || 0);
        const c20 = Number(curr?.ma20 || 0);
        const c50 = Number(curr?.ma50 || curr?.ma60 || 0);
        if (p20 > 0 && p50 > 0 && c20 > 0 && c50 > 0) {
            if (p20 <= p50 && c20 > c50) {
                return { type: 'golden', badge: '✨ 골든크로스 (상승 전환)', date: curr.date || '' };
            }
            if (p20 >= p50 && c20 < c50) {
                return { type: 'dead', badge: '⚠️ 데드크로스 (하락 전환)', date: curr.date || '' };
            }
        }
    }
    return null;
}

function getComparisonMetrics(item: HedgeFundResult) {
    const analysts = item.analysts || [];
    const bullAnalysts = analysts.filter((a) => a.stance === 'BULL').length;
    const bearAnalysts = analysts.filter((a) => a.stance === 'BEAR').length;
    const avgAnalystScore = analysts.length > 0
        ? Math.round(analysts.reduce((acc, a) => acc + Number(a.score || 50), 0) / analysts.length)
        : 50;

    const risks = item.risk_committee || [];
    const approveRisks = risks.filter((r) => r.vote === 'APPROVE').length;
    const rejectRisks = risks.filter((r) => r.vote === 'REJECT').length;

    const price = Number(item.tech?.price || item.trade_plan?.current_price || 0);
    const ma50 = Number(item.tech?.ma50 || item.tech?.ma60 || 0);
    const ma50Gap = price > 0 && ma50 > 0 ? Number((((price - ma50) / ma50) * 100).toFixed(2)) : null;
    const cross = detectRecentCrossFromBars(item.chart_bars);
    const tpFinal = Number(item.trade_plan?.tp_final_pct || 0);
    const tp1 = Number(item.trade_plan?.tp1_pct || 0);
    const rr = Number(item.trade_plan?.risk_reward_ratio || 0);
    const conf = Number(item.pm?.confidence || 0);
    const rsi = Number(item.tech?.rsi14 || 50);
    const volRatio = Number(item.tech?.vol_ratio || 1);

    // 13인 기준 찬성 환산 점수 (직관적 비교용)
    const pmBoost = item.pm?.decision === 'BUY' ? 1 : item.pm?.decision === 'SELL' ? -1 : 0;
    const debateBoost = item.debate?.manager?.winner === 'BULL' ? 1 : item.debate?.manager?.winner === 'BEAR' ? -1 : 0;
    const agreeRate = Math.max(
        5,
        Math.min(
            98,
            Math.round(((bullAnalysts * 1.4 + approveRisks * 1.3 + (pmBoost > 0 ? 2 : 0) + (debateBoost > 0 ? 1 : 0)) / 12.5) * 100)
        )
    );

    const rsiEasy =
        rsi >= 72 ? '🔥 과열 주의' : rsi >= 60 ? '⚡ 강세 탄력' : rsi <= 30 ? '❄️ 과매도 반등권' : '✅ 적정 안정권';

    return {
        bullAnalysts,
        bearAnalysts,
        avgAnalystScore,
        approveRisks,
        rejectRisks,
        agreeRate,
        price,
        ma50,
        ma50Gap,
        cross,
        tp1,
        tpFinal,
        rr,
        conf,
        rsi,
        rsiEasy,
        volRatio,
    };
}

interface TradingAgentsFloorWidgetProps {
    adminHeaders: Record<string, string>;
    userId?: string;
    ceoProposals?: { symbol: string; name: string; badge?: string }[];
    quickCandidates?: { symbol: string; name: string; badge?: string; avgPrice?: number; quantity?: number; positionSource?: string }[];
    initialTarget?: string;
    autoRunInitial?: boolean;
    onDeployed?: () => void;
}

function PriceOverlayCandleChart({
    bars,
    plan,
    isUs,
    userPosition,
}: {
    bars: ChartBar[];
    plan: HedgeFundResult['trade_plan'];
    isUs: boolean;
    userPosition?: UserPositionAnalysis | null;
}) {
    type GuideTarget = 'target' | 'target1' | 'entry' | 'stop' | 'myavg' | 'ma20' | 'ma50' | 'gc' | 'dc' | null;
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
        const W = 780;
        const H = 385;
        const padL = 16;
        const padR = 132;
        const padT = 20;
        const padB = 36;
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
        if (
            userPosition?.has_position &&
            userPosition.avg_price > 0 &&
            userPosition.avg_price >= plan.current_price * 0.55 &&
            userPosition.avg_price <= plan.current_price * 1.55
        ) {
            allPrices.push(userPosition.avg_price);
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

        // 20일 단기선 × 50일 큰손선 실제 교차점 (⭐골든크로스 / 🔻데드크로스) 정밀 검출
        type CrossEvent = {
            type: 'golden' | 'dead';
            barIdx: number;
            date: string;
            shortDate: string;
            price: number;
            x: number;
            y: number;
            pillX: number;
            pillY: number;
        };
        const rawCrosses: CrossEvent[] = [];
        for (let i = 1; i < bars.length; i++) {
            const p20 = bars[i - 1]?.ma20;
            const p50 = bars[i - 1]?.ma50 ?? bars[i - 1]?.ma60;
            const c20 = bars[i]?.ma20;
            const c50 = bars[i]?.ma50 ?? bars[i]?.ma60;
            if (!p20 || !p50 || !c20 || !c50) continue;
            const prevDiff = p20 - p50;
            const currDiff = c20 - c50;
            let cType: 'golden' | 'dead' | null = null;
            if (prevDiff <= 0 && currDiff > 0) cType = 'golden';
            else if (prevDiff >= 0 && currDiff < 0) cType = 'dead';
            if (!cType) continue;

            const denom = Math.abs(prevDiff) + Math.abs(currDiff);
            const t = denom > 0 ? Math.max(0, Math.min(1, Math.abs(prevDiff) / denom)) : 0.5;
            const cx = padL + (i - 1 + t) * stepX + stepX / 2;
            const cPrice = p20 + t * (c20 - p20);
            const cy = yOf(cPrice);
            const dt = String(bars[i].date || '');
            const shortDate = dt.length >= 10 ? dt.slice(5, 10) : dt;
            rawCrosses.push({
                type: cType,
                barIdx: i,
                date: dt,
                shortDate,
                price: cPrice,
                x: cx,
                y: cy,
                pillX: Math.max(padL + 42, Math.min(padL + plotW - 42, cx)),
                pillY: cy,
            });
        }

        // 초단기 노이즈(2봉 이내 잦은 교차) 정리 & 라벨 겹침 방지 배치
        const crossEvents: CrossEvent[] = [];
        for (const ev of rawCrosses) {
            const prev = crossEvents[crossEvents.length - 1];
            if (prev && ev.barIdx - prev.barIdx <= 2) {
                crossEvents[crossEvents.length - 1] = ev; // 더 최근의 확실한 교차만 유지
            } else {
                crossEvents.push(ev);
            }
        }
        crossEvents.forEach((ev, idx) => {
            const preferAbove = ev.type === 'golden';
            let py = preferAbove ? ev.y - 26 : ev.y + 26;
            if (py < padT + 12) py = ev.y + 26;
            if (py > padT + plotH - 12) py = ev.y - 26;
            // 이전 라벨과 X·Y가 가까우면 반대 방향으로 살짝 비켜서 겹침 0% 보장
            if (idx > 0) {
                const prevEv = crossEvents[idx - 1];
                if (Math.abs(ev.pillX - prevEv.pillX) < 82 && Math.abs(py - prevEv.pillY) < 20) {
                    const altY = py < ev.y ? ev.y + 26 : ev.y - 26;
                    if (altY >= padT + 12 && altY <= padT + plotH - 12) {
                        py = altY;
                    }
                }
            }
            ev.pillY = Math.max(padT + 12, Math.min(padT + plotH - 12, py));
        });

        return { W, H, padL, padR, padT, padB, plotW, plotH, minP, maxP, yOf, stepX, candleW, maxVol, avgVol, ma20Pts, ma50Pts, crossEvents };
    }, [bars, plan, userPosition?.has_position, userPosition?.avg_price]);

    if (!chartData || bars.length === 0) {
        return (
            <div className="h-[260px] flex items-center justify-center rounded-xl bg-black/50 border border-white/10 text-xs text-zinc-400">
                실시간 일봉 차트 데이터를 불러오는 중이거나 지원되지 않는 종목입니다.
            </div>
        );
    }

    const { W, H, padL, padT, plotW, plotH, yOf, stepX, candleW, maxVol, avgVol, ma20Pts, ma50Pts, crossEvents } = chartData;
    const latestGoldenCross = [...crossEvents].reverse().find((c) => c.type === 'golden') || null;
    const latestDeadCross = [...crossEvents].reverse().find((c) => c.type === 'dead') || null;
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
        key: 'target' | 'target1' | 'entry' | 'stop' | 'myavg';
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
        ...(userPosition?.has_position && userPosition.avg_price > 0
            ? [{ key: 'myavg' as const, label: `📍 내평단`, price: userPosition.avg_price, color: '#e879f9', dash: '6 2', bg: '#581c87' }]
            : []),
    ];

    const liveCallout = (() => {
        if (activeTarget === 'myavg' && userPosition?.has_position) {
            const pnlSign = userPosition.total_pnl_krw >= 0 ? '+' : '';
            const daySign = userPosition.today_pnl_krw >= 0 ? '+' : '';
            return {
                titleClass: 'text-fuchsia-300',
                title: `📍 보라 핑크선 · 대표님 내 평단가 (${userPosition.avg_price_str} · ${userPosition.quantity}주 보유)`,
                body: `현재가(${fmt(plan.current_price)}) 기준 총 손익 ${pnlSign}${userPosition.total_pnl_krw.toLocaleString()}원(${userPosition.total_pnl_pct >= 0 ? '+' : ''}${userPosition.total_pnl_pct}%) · 오늘 하루 ${daySign}${userPosition.today_pnl_krw.toLocaleString()}원`,
            };
        }
        if (activeTarget === 'target') {
            return {
                titleClass: 'text-amber-300',
                title: `🏆 주황 점선 · 최종 목표선 (${plan.target_str} / +${plan.tp_final_pct}%)`,
                body: `증권사 목표가 등을 반영한 꼭대기 깃발! 여기까지 오르면 큰 수익 달성 (손절 대비 약 ${plan.risk_reward_ratio}배 구간)`,
            };
        }
        if (activeTarget === 'target1') {
            return {
                titleClass: 'text-emerald-300',
                title: `🎯 초록 점선 · 1차 반팔기선 (${plan.target_1_str} / +${plan.tp1_pct}%)`,
                body: `수익을 놓치지 않도록 이 선에 닿으면 절반을 먼저 팔아 수익을 안전하게 주머니에 챙기는 익절선입니다.`,
            };
        }
        if (activeTarget === 'entry') {
            return {
                titleClass: 'text-sky-300',
                title: `🔵 하늘 실선 · 추천 진입선 (${plan.entry_str})`,
                body: `현재가(${fmt(plan.current_price)})에 급하게 따라 사지 말고, 살짝 눌려 이 선 근처에 올 때 나눠 사는 매수 대기선입니다.`,
            };
        }
        if (activeTarget === 'stop') {
            return {
                titleClass: 'text-rose-300',
                title: `🔴 빨간 점선 · 손절 안전벨트 (${plan.stop_loss_str} / ${plan.sl_pct}%)`,
                body: `예상이 빗나가 이 선 아래로 무너지면, 더 큰 손실로 번지기 전에 빠져나오는 원금 보호 방어선입니다.`,
            };
        }
        if (activeTarget === 'gc' && latestGoldenCross) {
            return {
                titleClass: 'text-amber-300',
                title: `⭐ 골든크로스 포착 (${latestGoldenCross.date} · 약 ${fmt(latestGoldenCross.price)} 부근)`,
                body: `노란 20일 단기선이 보라 50일 큰손선을 아래에서 위로 뚫고 올라간 대표적인 상승 추세 전환(골든크로스) 지점입니다!`,
            };
        }
        if (activeTarget === 'dc' && latestDeadCross) {
            return {
                titleClass: 'text-rose-300',
                title: `🔻 데드크로스 경계 (${latestDeadCross.date} · 약 ${fmt(latestDeadCross.price)} 부근)`,
                body: `노란 20일 단기선이 보라 50일 큰손선 아래로 꺾여 내려간 하락 경계 신호입니다. 추격매수 금지·손절 방어선 엄수가 중요합니다!`,
            };
        }
        if (activeTarget === 'ma20') {
            return {
                titleClass: 'text-yellow-300',
                title: `🟨 노란 곡선 · 20일 단기 생명선 (${latestMa20 ? fmt(latestMa20) : '최근 1달 평균'})`,
                body:
                    isAboveMa20 === true
                        ? `최근 한 달 평균선이며, 지금 주가가 노란 선 위에 있어 단기 상승 분위기가 살아 있습니다.`
                        : `최근 한 달 평균선이며, 지금 주가가 노란 선 아래이므로 보라 50일선 방어 여부를 함께 보세요.`,
            };
        }
        if (activeTarget === 'ma50') {
            return {
                titleClass: 'text-purple-300',
                title: `🟣 보라 곡선 · 50일 큰손 방어선 (${latestMa50 ? fmt(latestMa50) : '최근 2달 반 평균'})`,
                body: ma50Diagnosis
                    ? ma50Diagnosis.detail
                    : `기관·외인 큰손이 지키는 중기 방어선! 노란 20일선이 이 선 위면 상승장(골든크로스), 아래면 하락장입니다.`,
            };
        }
        if (hoverIdx !== null && bars[hoverIdx]) {
            const b = bars[hoverIdx];
            const isUp = b.close >= b.open;
            const dayPct = b.open > 0 ? ((b.close - b.open) / b.open) * 100 : 0;
            const volRatio = (b.volume || 0) / avgVol;
            const volMsg = volRatio >= 1.5 ? ` · 거래량 평소 ${volRatio.toFixed(1)}배 집중!` : '';
            return {
                titleClass: isUp ? 'text-rose-300' : 'text-sky-300',
                title: `${isUp ? '🟥' : '🟦'} ${b.date} (${isUp ? '오른 날' : '내린 날'} · ${dayPct >= 0 ? '+' : ''}${dayPct.toFixed(1)}%)`,
                body: `시작 ${fmt(b.open)} → 최고 ${fmt(b.high)} / 최저 ${fmt(b.low)} → 마감 ${fmt(b.close)}${volMsg}`,
            };
        }
        return null;
    })();

    // 우측 라벨 겹침 방지 간격 보정
    const positionedLevels = levelLines
        .map((lv) => ({ ...lv, y: yOf(lv.price), labelY: yOf(lv.price) }))
        .sort((a, b) => a.y - b.y);
    // 우측 가격표 배지 겹침 완전 방지 (최소 26px 간격 확보 + 상·하단 경계 안쪽 정렬)
    const minLabelGap = 26;
    const minLabelY = padT + 10;
    const maxLabelY = padT + plotH - 6;
    for (let i = 0; i < positionedLevels.length; i++) {
        positionedLevels[i].labelY = Math.max(minLabelY, Math.min(maxLabelY, positionedLevels[i].labelY));
        if (i > 0 && positionedLevels[i].labelY - positionedLevels[i - 1].labelY < minLabelGap) {
            positionedLevels[i].labelY = positionedLevels[i - 1].labelY + minLabelGap;
        }
    }
    if (positionedLevels.length > 0 && positionedLevels[positionedLevels.length - 1].labelY > maxLabelY) {
        positionedLevels[positionedLevels.length - 1].labelY = maxLabelY;
        for (let i = positionedLevels.length - 2; i >= 0; i--) {
            if (positionedLevels[i + 1].labelY - positionedLevels[i].labelY < minLabelGap) {
                positionedLevels[i].labelY = Math.max(minLabelY, positionedLevels[i + 1].labelY - minLabelGap);
            }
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
                    <div className="flex items-center gap-2.5 font-mono text-[10.5px] text-zinc-300 flex-wrap bg-white/[0.04] border border-white/10 rounded-lg px-2.5 py-1">
                        <span>시 <strong className="text-white">{fmt(hovered.open)}</strong></span>
                        <span className="text-white/15">|</span>
                        <span>고 <strong className="text-rose-300">{fmt(hovered.high)}</strong></span>
                        <span className="text-white/15">|</span>
                        <span>저 <strong className="text-sky-300">{fmt(hovered.low)}</strong></span>
                        <span className="text-white/15">|</span>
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

                    {/* 50일 이동평균선 (큰손 방어선 · 보라색 곡선 — 마우스 통과 시 깜빡임 방지, 선택 시 부드럽게 굵어짐) */}
                    {ma50Pts && (
                        <polyline
                            fill="none"
                            stroke="#c084fc"
                            strokeWidth={activeTarget === 'ma50' || activeTarget === 'gc' || activeTarget === 'dc' ? 2.8 : 1.6}
                            strokeOpacity={activeTarget === 'ma50' || activeTarget === 'gc' || activeTarget === 'dc' ? 1 : 0.85}
                            points={ma50Pts}
                            pointerEvents="none"
                        />
                    )}

                    {/* 20일 이동평균선 (노란색 곡선 — 마우스 통과 시 깜빡임 방지, 선택 시 부드럽게 굵어짐) */}
                    {ma20Pts && (
                        <polyline
                            fill="none"
                            stroke="#facc15"
                            strokeWidth={activeTarget === 'ma20' || activeTarget === 'gc' || activeTarget === 'dc' ? 2.8 : 1.6}
                            strokeOpacity={activeTarget === 'ma20' || activeTarget === 'gc' || activeTarget === 'dc' ? 1 : 0.85}
                            points={ma20Pts}
                            pointerEvents="none"
                        />
                    )}

                    {/* ⭐골든크로스 / 🔻데드크로스 실제 교차점 강조 마커 (육안으로 1초 만에 식별!) */}
                    {crossEvents.map((ev, cIdx) => {
                        const isGolden = ev.type === 'golden';
                        const targetKey = isGolden ? 'gc' : 'dc';
                        const isFocused = activeTarget === targetKey;
                        const accent = isGolden ? '#facc15' : '#fb7185';
                        const bgFill = isGolden ? '#713f12' : '#4c0519';
                        const txtFill = isGolden ? '#fef08a' : '#fecdd3';
                        const pillW = 78;
                        const pillH = 18;
                        const labelText = `${isGolden ? '⭐골든' : '🔻데드'} ${ev.shortDate}`;
                        return (
                            <g
                                key={`cross-${ev.type}-${cIdx}`}
                                className="cursor-pointer"
                                onMouseEnter={() => setHoveredTarget(targetKey)}
                                onMouseLeave={() => setHoveredTarget((prev) => (prev === targetKey ? null : prev))}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    togglePin(targetKey);
                                }}
                            >
                                {/* 교차점 발광 링 + 선명한 중심 점 */}
                                <circle
                                    cx={ev.x}
                                    cy={ev.y}
                                    r={isFocused ? 12 : 9.5}
                                    fill={accent}
                                    fillOpacity={isFocused ? 0.34 : 0.22}
                                />
                                <circle
                                    cx={ev.x}
                                    cy={ev.y}
                                    r={isFocused ? 5.2 : 4.2}
                                    fill={accent}
                                    stroke="#ffffff"
                                    strokeWidth={1.6}
                                />
                                {/* 교차점 ↔ 라벨 연결선 */}
                                <line
                                    x1={ev.x}
                                    y1={ev.y}
                                    x2={ev.pillX}
                                    y2={ev.pillY > ev.y ? ev.pillY - pillH / 2 : ev.pillY + pillH / 2}
                                    stroke={accent}
                                    strokeWidth={isFocused ? 1.8 : 1.2}
                                    strokeDasharray="2 2"
                                />
                                {/* ⭐골든 / 🔻데드 고대비 배지 */}
                                <rect
                                    x={ev.pillX - pillW / 2}
                                    y={ev.pillY - pillH / 2}
                                    width={pillW}
                                    height={pillH}
                                    rx={9}
                                    fill={bgFill}
                                    fillOpacity={0.95}
                                    stroke={accent}
                                    strokeWidth={isFocused ? 2 : 1.2}
                                />
                                <text
                                    x={ev.pillX}
                                    y={ev.pillY + 3.5}
                                    textAnchor="middle"
                                    fill={txtFill}
                                    fontSize={9.2}
                                    fontWeight={800}
                                >
                                    {labelText}
                                </text>
                            </g>
                        );
                    })}

                    {/* 진입가 · 1차익절 · 최종목표 · 손절선 오버레이 (우측 가격표 배지에 마우스/터치 시 부드럽게 강조 · 깜빡임 없음) */}
                    {positionedLevels.map((lv) => {
                        const isFocused = activeTarget === lv.key;
                        return (
                            <g key={`lv-${lv.key}`}>
                                <line
                                    x1={padL}
                                    x2={padL + plotW}
                                    y1={lv.y}
                                    y2={lv.y}
                                    stroke={lv.color}
                                    strokeWidth={isFocused ? 2.4 : lv.dash ? 1.3 : 1.7}
                                    strokeDasharray={lv.dash || undefined}
                                    strokeOpacity={isFocused ? 1 : 0.85}
                                    pointerEvents="none"
                                />
                                {/* 가격선 끝과 우측 정렬 배지를 깔끔하게 이어주는 지시선 */}
                                <line
                                    x1={padL + plotW}
                                    y1={lv.y}
                                    x2={padL + plotW + 6}
                                    y2={lv.labelY}
                                    stroke={lv.color}
                                    strokeWidth={isFocused ? 1.6 : 1}
                                    strokeOpacity={0.7}
                                    pointerEvents="none"
                                />
                                <g
                                    className="cursor-pointer"
                                    onMouseEnter={() => setHoveredTarget(lv.key)}
                                    onMouseLeave={() => setHoveredTarget((prev) => (prev === lv.key ? null : prev))}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        togglePin(lv.key);
                                    }}
                                >
                                    <rect
                                        x={padL + plotW + 6}
                                        y={lv.labelY - 11}
                                        width={122}
                                        height={22}
                                        rx={5}
                                        fill={lv.bg}
                                        fillOpacity={0.95}
                                        stroke={lv.color}
                                        strokeWidth={isFocused ? 1.8 : 1}
                                    />
                                    <text
                                        x={padL + plotW + 13}
                                        y={lv.labelY + 4}
                                        fill="#ffffff"
                                        fontSize={10.5}
                                        fontWeight={800}
                                        fontFamily="monospace"
                                    >
                                        {lv.label.split(' ')[0]} {fmt(lv.price)}
                                    </text>
                                </g>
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

            {/* 고정 높이(흔들림 0px) · 차분한 다크 고정 초보자 설명 리본 */}
            <div className="h-[62px] overflow-hidden flex items-center rounded-lg border border-white/10 bg-slate-950/90 px-3 py-1.5 text-[11px] leading-snug">
                {liveCallout ? (
                    <div className="flex items-center justify-between gap-2 w-full">
                        <div className="space-y-0.5 min-w-0 flex-1 break-keep">
                            <div className={`font-black text-[11.5px] truncate ${liveCallout.titleClass}`}>
                                {liveCallout.title}
                            </div>
                            <div className="text-[11px] text-zinc-200 line-clamp-2">{liveCallout.body}</div>
                        </div>
                        {pinnedTarget && (
                            <button
                                type="button"
                                onClick={() => setPinnedTarget(null)}
                                className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-zinc-300 hover:text-white shrink-0 cursor-pointer"
                            >
                                ✕
                            </button>
                        )}
                    </div>
                ) : (
                    <div className="space-y-0.5 text-zinc-400 break-keep">
                        <div className="font-bold text-zinc-200 text-[11px]">
                            👆 우측 가격표 배지나 아래 항목(목표·1차·진입·손절·20일선·50일선)에 마우스·손가락을 대보세요!
                        </div>
                        <div className="text-[10.5px] text-zinc-400">
                            차트 막대 위에 마우스를 올리면 날짜별 시·고·저·종가가 흔들림 없이 부드럽게 표시됩니다.
                        </div>
                    </div>
                )}
            </div>

            {/* 차트 하단 범례 (균등 그리드 카드 정렬 — 줄바꿈 어긋남 없이 반듯하게!) */}
            <div className="space-y-2 px-1 pt-2 border-t border-white/10 text-[10px] font-bold text-zinc-300">
                <div className={`grid gap-1.5 ${
                    userPosition?.has_position && userPosition.avg_price > 0
                        ? 'grid-cols-2 sm:grid-cols-3 xl:grid-cols-5'
                        : 'grid-cols-2 sm:grid-cols-4'
                }`}>
                    {[
                        { key: 'target' as const, cls: 'text-amber-300', idleBg: 'bg-amber-950/20 border-amber-500/25', activeBg: 'bg-amber-500/25 border-amber-400/60', title: '🏆 목표', val: `${plan.target_str} (+${plan.tp_final_pct}%)` },
                        { key: 'target1' as const, cls: 'text-emerald-300', idleBg: 'bg-emerald-950/20 border-emerald-500/25', activeBg: 'bg-emerald-500/25 border-emerald-400/60', title: '🎯 1차 반팔기', val: `${plan.target_1_str} (+${plan.tp1_pct}%)` },
                        { key: 'entry' as const, cls: 'text-sky-300', idleBg: 'bg-sky-950/20 border-sky-500/25', activeBg: 'bg-sky-500/25 border-sky-400/60', title: '🟢 진입가', val: plan.entry_str },
                        { key: 'stop' as const, cls: 'text-rose-300', idleBg: 'bg-rose-950/20 border-rose-500/25', activeBg: 'bg-rose-500/25 border-rose-400/60', title: '🛡️ 손절선', val: `${plan.stop_loss_str} (${plan.sl_pct}%)` },
                        ...(userPosition?.has_position && userPosition.avg_price > 0
                            ? [
                                  {
                                      key: 'myavg' as const,
                                      cls: 'text-fuchsia-300',
                                      idleBg: 'bg-fuchsia-950/25 border-fuchsia-500/30',
                                      activeBg: 'bg-fuchsia-500/30 border-fuchsia-400/65',
                                      title: '📍 내 평단가',
                                      val: `${userPosition.avg_price_str} (${userPosition.total_pnl_pct >= 0 ? '+' : ''}${userPosition.total_pnl_pct}%)`,
                                  },
                              ]
                            : []),
                    ].map((item) => {
                        const isAct = activeTarget === item.key;
                        return (
                            <button
                                key={item.key}
                                type="button"
                                onMouseEnter={() => setHoveredTarget(item.key)}
                                onMouseLeave={() => setHoveredTarget((prev) => (prev === item.key ? null : prev))}
                                onClick={() => togglePin(item.key)}
                                className={`text-left px-2 py-1.5 rounded-lg border transition-all cursor-pointer ${item.cls} ${
                                    isAct ? item.activeBg : `${item.idleBg} hover:brightness-125`
                                }`}
                            >
                                <div className="text-[9.5px] opacity-90">{item.title}</div>
                                <div className="font-mono font-black text-[10.5px] text-white truncate mt-0.5">{item.val}</div>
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
                    {latestGoldenCross && (
                        <button
                            type="button"
                            onMouseEnter={() => setHoveredTarget('gc')}
                            onMouseLeave={() => setHoveredTarget((prev) => (prev === 'gc' ? null : prev))}
                            onClick={() => togglePin('gc')}
                            className={`whitespace-nowrap px-2 py-0.5 rounded-md border text-[10px] font-black transition-all cursor-pointer ${
                                activeTarget === 'gc'
                                    ? 'bg-amber-500/35 border-amber-300 text-amber-100'
                                    : 'bg-amber-500/15 border-amber-400/45 text-amber-200 hover:bg-amber-500/25'
                            }`}
                        >
                            ⭐ 골든 {latestGoldenCross.shortDate}
                        </button>
                    )}
                    {latestDeadCross && (
                        <button
                            type="button"
                            onMouseEnter={() => setHoveredTarget('dc')}
                            onMouseLeave={() => setHoveredTarget((prev) => (prev === 'dc' ? null : prev))}
                            onClick={() => togglePin('dc')}
                            className={`whitespace-nowrap px-2 py-0.5 rounded-md border text-[10px] font-black transition-all cursor-pointer ${
                                activeTarget === 'dc'
                                    ? 'bg-rose-500/35 border-rose-300 text-rose-100'
                                    : 'bg-rose-500/15 border-rose-400/45 text-rose-200 hover:bg-rose-500/25'
                            }`}
                        >
                            🔻 데드 {latestDeadCross.shortDate}
                        </button>
                    )}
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

    const [watchlistChips, setWatchlistChips] = useState<WatchlistChipItem[]>([]);
    const [watchlistPnlMap, setWatchlistPnlMap] = useState<Record<string, WatchlistPnlItem>>({});
    const [watchlistPnlSummary, setWatchlistPnlSummary] = useState<WatchlistPnlSummary | null>(null);
    const [watchlistPnlLoading, setWatchlistPnlLoading] = useState<boolean>(false);
    const [watchlistPnlError, setWatchlistPnlError] = useState<string>('');
    const [watchlistAutoLive, setWatchlistAutoLive] = useState<boolean>(true);
    const [watchlistCountdownSec, setWatchlistCountdownSec] = useState<number>(30);
    const [holdingBoardCollapsed, setHoldingBoardCollapsed] = useState<boolean>(false);
    const [editingHolding, setEditingHolding] = useState<{
        symbol: string;
        rawSymbol: string;
        name: string;
        isUs?: boolean;
    } | null>(null);
    const [editAvgInput, setEditAvgInput] = useState<string>('');
    const [editQtyInput, setEditQtyInput] = useState<string>('');
    const [savingHolding, setSavingHolding] = useState<boolean>(false);
    const [holdingFeedback, setHoldingFeedback] = useState<string>('');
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
    const [newsExpanded, setNewsExpanded] = useState<boolean>(false);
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

    // 🛠️ 실전 관제 3대 도구함 (신호등 건강검진 · 1:1 정면 대결 · 13인 적중률 성적표)
    const [activeToolTab, setActiveToolTab] = useState<null | 'health' | 'compare' | 'scorecard'>(null);
    const [healthLoading, setHealthLoading] = useState<boolean>(false);
    const [healthData, setHealthData] = useState<HealthCheckResponse | null>(null);
    const [healthError, setHealthError] = useState<string>('');
    const [healthScope, setHealthScope] = useState<'watchlist' | 'paper' | 'all'>('watchlist');
    const [compareSymA, setCompareSymA] = useState<string>('');
    const [compareSymB, setCompareSymB] = useState<string>('');
    const [scorecardLoading, setScorecardLoading] = useState<boolean>(false);
    const [scorecardData, setScorecardData] = useState<ScorecardResponse | null>(null);
    const [scorecardError, setScorecardError] = useState<string>('');

    // 히스토리 + 현재 결과에서 종목별 최신 1건씩 중복 제거 목록 (1:1 비교용)
    const uniqueHistoryItems = useMemo(() => {
        const map = new Map<string, HedgeFundResult>();
        if (result?.symbol) {
            map.set(result.symbol, result);
        }
        for (const h of historyList) {
            if (h?.symbol && !map.has(h.symbol)) {
                map.set(h.symbol, h);
            }
        }
        return Array.from(map.values());
    }, [historyList, result]);

    // 1:1 비교 패널 열릴 때 기본 2종목 자동 선택
    useEffect(() => {
        if (activeToolTab === 'compare' && uniqueHistoryItems.length >= 2) {
            if (!compareSymA || !uniqueHistoryItems.some((x) => x.symbol === compareSymA)) {
                setCompareSymA(uniqueHistoryItems[0].symbol);
            }
            if (!compareSymB || !uniqueHistoryItems.some((x) => x.symbol === compareSymB) || compareSymB === compareSymA) {
                const second = uniqueHistoryItems.find((x) => x.symbol !== (compareSymA || uniqueHistoryItems[0].symbol));
                if (second) setCompareSymB(second.symbol);
            }
        }
    }, [activeToolTab, uniqueHistoryItems, compareSymA, compareSymB]);

    // 🩺 보유·관심종목 전체 1클릭 신호등 건강검진 실행 (내 실제 관심·보유 vs 가상자동매매 분리 태그 포함)
    const runHealthCheck = useCallback(async () => {
        setHealthLoading(true);
        setHealthError('');
        try {
            const merged: {
                symbol: string;
                raw_symbol: string;
                name: string;
                avg_price: number;
                quantity: number;
                source_group: 'watchlist' | 'paper';
                source_badge: string;
            }[] = [];
            const seenWatch = new Set<string>();
            const seenPaper = new Set<string>();

            for (const w of watchlistChipsRef.current) {
                const key = (w.symbol || w.rawSymbol || '').toUpperCase();
                if (!key || seenWatch.has(key)) continue;
                seenWatch.add(key);
                const hasHold = Number(w.avgPrice || 0) > 0 && Number(w.quantity || 0) > 0;
                merged.push({
                    symbol: w.symbol,
                    raw_symbol: w.rawSymbol || w.symbol,
                    name: w.name,
                    avg_price: Number(w.avgPrice || 0),
                    quantity: Number(w.quantity || 0),
                    source_group: 'watchlist',
                    source_badge: hasHold ? '⭐ 내 실제 보유' : '⭐ 내 실제 관심',
                });
            }
            for (const c of quickCandidates) {
                const key = (c.symbol || '').toUpperCase();
                if (!key || seenPaper.has(key)) continue;
                seenPaper.add(key);
                const hasHold = Number(c.avgPrice || 0) > 0 && Number(c.quantity || 0) > 0;
                merged.push({
                    symbol: c.symbol,
                    raw_symbol: c.symbol,
                    name: c.name,
                    avg_price: Number(c.avgPrice || 0),
                    quantity: Number(c.quantity || 0),
                    source_group: 'paper',
                    source_badge: c.badge ? `🤖 ${c.badge}` : hasHold ? '🤖 가상 보유' : '🤖 가상 후보',
                });
            }
            if (merged.length === 0) {
                setHealthError('점검할 보유·관심종목이 아직 없습니다. 관심종목을 추가하거나 상단에서 종목을 먼저 검색해 보세요.');
                setHealthLoading(false);
                return;
            }
            // 실제 관심종목이 없으면 가상자동매매 탭으로 자동 전환
            if (seenWatch.size === 0 && seenPaper.size > 0) {
                setHealthScope('paper');
            }
            const res = await fetch(`${API_BASE_URL}/api/system/admin/auto-trader/hedge-fund/health-check`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...adminHeaders },
                body: JSON.stringify({ items: merged.slice(0, 24) }),
                cache: 'no-store',
            });
            const json = await res.json();
            if (res.ok && json?.status === 'success') {
                setHealthData(json as HealthCheckResponse);
            } else {
                setHealthError(json?.message || json?.detail || '건강검진 데이터를 불러오지 못했습니다.');
            }
        } catch (err: any) {
            setHealthError(err?.message || '건강검진 요청 중 네트워크 오류가 발생했습니다.');
        } finally {
            setHealthLoading(false);
        }
    }, [adminHeaders, quickCandidates]);

    // 🎯 13인 AI 과거 심사 적중률 성적표 조회
    const runScorecard = useCallback(async () => {
        setScorecardLoading(true);
        setScorecardError('');
        try {
            const res = await fetch(`${API_BASE_URL}/api/system/admin/auto-trader/hedge-fund/scorecard?limit=20`, {
                headers: adminHeaders,
                cache: 'no-store',
            });
            const json = await res.json();
            if (res.ok && json?.status === 'success') {
                setScorecardData(json as ScorecardResponse);
            } else {
                setScorecardError(json?.message || json?.detail || '성적표 데이터를 불러오지 못했습니다.');
            }
        } catch (err: any) {
            setScorecardError(err?.message || '성적표 조회 중 네트워크 오류가 발생했습니다.');
        } finally {
            setScorecardLoading(false);
        }
    }, [adminHeaders]);

    const toggleToolTab = useCallback(
        (tab: 'health' | 'compare' | 'scorecard') => {
            setActiveToolTab((prev) => {
                const next = prev === tab ? null : tab;
                if (next === 'health' && !healthData && !healthLoading) {
                    setTimeout(() => runHealthCheck(), 0);
                } else if (next === 'scorecard' && !scorecardData && !scorecardLoading) {
                    setTimeout(() => runScorecard(), 0);
                }
                return next;
            });
        },
        [healthData, healthLoading, runHealthCheck, scorecardData, scorecardLoading, runScorecard]
    );

    const resultRef = useRef<HedgeFundResult | null>(null);
    const loadingRef = useRef<boolean>(false);
    const basePriceRef = useRef<number>(0);
    const tickBusyRef = useRef<boolean>(false);
    const watchlistChipsRef = useRef<WatchlistChipItem[]>([]);
    const watchlistPnlBusyRef = useRef<boolean>(false);
    const editingHoldingOpenRef = useRef<boolean>(false);
    const didAutoRunTargetRef = useRef<string>('');
    const runAnalysisRef = useRef<(targetOverride?: string, forceRefresh?: boolean) => Promise<void>>(async () => {});

    useEffect(() => {
        resultRef.current = result;
    }, [result]);
    useEffect(() => {
        loadingRef.current = loading;
    }, [loading]);
    useEffect(() => {
        watchlistChipsRef.current = watchlistChips;
    }, [watchlistChips]);
    useEffect(() => {
        watchlistPnlBusyRef.current = watchlistPnlLoading;
    }, [watchlistPnlLoading]);
    useEffect(() => {
        editingHoldingOpenRef.current = !!editingHolding;
    }, [editingHolding]);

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

    // 💼 내 관심종목 전체 실시간 손익(오늘 손익 · 누적 손익) 0원 병렬 계산 (일시 지연 시 1회 자동 재시도)
    const fetchWatchlistPnl = useCallback(
        async (chips: WatchlistChipItem[], attempt = 0) => {
            if (!chips || chips.length === 0) {
                setWatchlistPnlMap({});
                setWatchlistPnlSummary(null);
                setWatchlistPnlError('');
                return;
            }
            setWatchlistPnlLoading(true);
            if (attempt === 0) setWatchlistPnlError('');
            try {
                const res = await fetch(`${API_BASE_URL}/api/system/admin/auto-trader/hedge-fund/watchlist-pnl`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', ...adminHeaders },
                    body: JSON.stringify({
                        items: chips.map((c) => ({
                            symbol: c.symbol,
                            raw_symbol: c.rawSymbol,
                            name: c.name,
                            avg_price: c.avgPrice,
                            quantity: c.quantity,
                        })),
                    }),
                    cache: 'no-store',
                });
                if (res.ok) {
                    const json = await res.json();
                    if (json?.status === 'success' && Array.isArray(json.items)) {
                        const map: Record<string, WatchlistPnlItem> = {};
                        json.items.forEach((it: WatchlistPnlItem) => {
                            if (it?.symbol) map[it.symbol.toUpperCase()] = it;
                        });
                        setWatchlistPnlMap(map);
                        if (json.summary) {
                            setWatchlistPnlSummary({
                                ...json.summary,
                                checked_at: json.checked_at,
                            });
                        }
                        setWatchlistPnlError('');
                        setWatchlistPnlLoading(false);
                        return;
                    }
                }
                if (attempt < 1) {
                    setTimeout(() => {
                        fetchWatchlistPnl(chips, attempt + 1);
                    }, 1500);
                    return;
                }
                setWatchlistPnlError('일시적으로 시세 조회가 지연되었습니다. 우측 [손익 갱신] 버튼을 눌러주세요.');
            } catch {
                if (attempt < 1) {
                    setTimeout(() => {
                        fetchWatchlistPnl(chips, attempt + 1);
                    }, 1500);
                    return;
                }
                setWatchlistPnlError('일시적으로 시세 조회가 지연되었습니다. 우측 [손익 갱신] 버튼을 눌러주세요.');
            }
            setWatchlistPnlLoading(false);
        },
        [adminHeaders]
    );

    // 내 관심종목 칩(평단가·보유주수 포함!) 로드
    useEffect(() => {
        loadHistoryAndGate();
        const parseChips = (arr: any[]): WatchlistChipItem[] =>
            arr.slice(0, 12).map((it: any) => {
                const rawSym = String(it?.symbol || it?.code || it || '').trim();
                const cleanSym = rawSym.replace(/\.(KS|KQ)$/i, '').toUpperCase();
                return {
                    symbol: cleanSym,
                    rawSymbol: rawSym || cleanSym,
                    name: String(it?.name || cleanSym),
                    avgPrice: Number(it?.added_price ?? it?.avg_price ?? it?.buy_price ?? 0) || 0,
                    quantity: Number(it?.quantity ?? it?.qty ?? 0) || 0,
                };
            }).filter((x) => !!x.symbol);

        const loadWatch = async () => {
            let localChips: WatchlistChipItem[] = [];
            try {
                const cached = localStorage.getItem('cached_watchlist');
                if (cached) {
                    const arr = JSON.parse(cached);
                    if (Array.isArray(arr) && arr.length > 0) {
                        localChips = parseChips(arr);
                        setWatchlistChips(localChips);
                    }
                }
            } catch {
                // ignore
            }
            if (!userId) {
                if (localChips.length > 0) fetchWatchlistPnl(localChips);
                return;
            }
            try {
                const res = await fetch(`${API_BASE_URL}/api/watchlist`, {
                    headers: { 'X-User-ID': userId },
                    cache: 'no-store',
                });
                if (res.ok) {
                    const json = await res.json();
                    if (json?.status === 'success' && Array.isArray(json.data)) {
                        const freshChips = parseChips(json.data);
                        setWatchlistChips(freshChips);
                        try {
                            localStorage.setItem('cached_watchlist', JSON.stringify(json.data));
                        } catch {
                            // ignore
                        }
                        if (freshChips.length > 0) {
                            fetchWatchlistPnl(freshChips);
                        }
                        return;
                    }
                }
            } catch {
                // ignore
            }
            if (localChips.length > 0) {
                fetchWatchlistPnl(localChips);
            }
        };
        loadWatch();
    }, [userId, loadHistoryAndGate, fetchWatchlistPnl]);

    // 📡 내 관심종목 손익 보드 30초 0원 자동 실시간 갱신 (장중·애프터마켓 내내 자동 업데이트 · 탭 숨김/편집 중 자동 일시정지)
    useEffect(() => {
        if (!watchlistAutoLive || watchlistChips.length === 0) return;
        const iv = setInterval(() => {
            if (typeof document !== 'undefined' && document.hidden) return;
            if (watchlistPnlBusyRef.current || editingHoldingOpenRef.current) return;
            setWatchlistCountdownSec((prev) => {
                if (prev <= 1) {
                    const curChips = watchlistChipsRef.current;
                    if (curChips.length > 0) {
                        fetchWatchlistPnl(curChips, 0);
                    }
                    return 30;
                }
                return prev - 1;
            });
        }, 1000);
        return () => clearInterval(iv);
    }, [watchlistAutoLive, watchlistChips.length, fetchWatchlistPnl]);

    // 대상 문자열에서 보유 평단가·수량 자동 매칭 (관심종목 우선 -> 사령부 보유 종목 fallback)
    const resolveHoldingForTarget = useCallback(
        (targetText: string): { avgPrice: number; quantity: number; source: string } => {
            const raw = (targetText || '').trim();
            if (!raw) return { avgPrice: 0, quantity: 0, source: '' };
            const mParen = raw.match(/\(([0-9A-Za-z.\-]+)\)/);
            const codeKey = (mParen ? mParen[1] : raw).replace(/\.(KS|KQ)$/i, '').trim().toUpperCase();
            const nameKey = raw.replace(/\([^)]*\)/g, '').trim().toUpperCase();

            const wHit = watchlistChips.find(
                (w) =>
                    w.symbol.toUpperCase() === codeKey ||
                    w.name.toUpperCase() === nameKey ||
                    w.name.toUpperCase() === raw.toUpperCase()
            );
            if (wHit && wHit.avgPrice > 0 && wHit.quantity > 0) {
                return { avgPrice: wHit.avgPrice, quantity: wHit.quantity, source: 'WATCHLIST' };
            }

            const qHit = quickCandidates.find(
                (c) =>
                    c.symbol.replace(/\.(KS|KQ)$/i, '').toUpperCase() === codeKey ||
                    c.name.toUpperCase() === nameKey ||
                    c.name.toUpperCase() === raw.toUpperCase()
            );
            if (qHit && (qHit.avgPrice || 0) > 0 && (qHit.quantity || 0) > 0) {
                return {
                    avgPrice: Number(qHit.avgPrice || 0),
                    quantity: Number(qHit.quantity || 0),
                    source: qHit.positionSource || 'AUTO_TRADER_PAPER',
                };
            }
            return { avgPrice: 0, quantity: 0, source: '' };
        },
        [watchlistChips, quickCandidates]
    );

    // ✏️ 평단가·보유 주수 인라인 편집기 열기
    const openHoldingEditor = (item: { symbol: string; rawSymbol?: string; name: string; avgPrice?: number; quantity?: number; isUs?: boolean }) => {
        const cleanSym = item.symbol.replace(/\.(KS|KQ)$/i, '').toUpperCase();
        const existing = watchlistChips.find((w) => w.symbol.toUpperCase() === cleanSym);
        const curAvg = item.avgPrice ?? existing?.avgPrice ?? 0;
        const curQty = item.quantity ?? existing?.quantity ?? 0;
        setEditingHolding({
            symbol: cleanSym,
            rawSymbol: item.rawSymbol || existing?.rawSymbol || cleanSym,
            name: item.name || existing?.name || cleanSym,
            isUs: item.isUs ?? !/^\d{6}$/.test(cleanSym),
        });
        setEditAvgInput(curAvg > 0 ? String(curAvg) : '');
        setEditQtyInput(curQty > 0 ? String(curQty) : '');
        setHoldingFeedback('');
    };

    // 💾 평단가·보유 주수 DB 저장 (/watchlist 100% 동기화) + 즉시 손익 재계산 (+ 선택 시 13인 보유자 재분석!)
    const handleSaveHolding = async (andAnalyze = false) => {
        if (!editingHolding) return;
        const avgNum = Number(String(editAvgInput || '0').replace(/,/g, '').trim());
        const qtyNum = Number(String(editQtyInput || '0').replace(/,/g, '').trim());
        if (Number.isNaN(avgNum) || Number.isNaN(qtyNum) || avgNum < 0 || qtyNum < 0) {
            setHoldingFeedback('⚠️ 평단가와 보유 주수는 0 이상의 숫자로 입력해 주세요.');
            return;
        }
        if ((avgNum > 0 && qtyNum <= 0) || (qtyNum > 0 && avgNum <= 0)) {
            setHoldingFeedback('⚠️ 매수가(평단가)와 보유 주수를 둘 다 입력해 주세요. (보유 해제 시 둘 다 0 입력)');
            return;
        }

        setSavingHolding(true);
        setHoldingFeedback('');
        try {
            let savedSym = editingHolding.rawSymbol || editingHolding.symbol;
            if (userId) {
                const res = await fetch(`${API_BASE_URL}/api/watchlist/holding`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'X-User-ID': userId },
                    body: JSON.stringify({
                        symbol: savedSym,
                        avg_price: avgNum,
                        quantity: qtyNum,
                    }),
                });
                const json = await res.json();
                if (!res.ok || json?.status !== 'success') {
                    setHoldingFeedback(`⚠️ 저장 실패: ${json?.message || '다시 시도해 주세요.'}`);
                    return;
                }
                if (json?.data?.symbol) savedSym = String(json.data.symbol);
            }

            // 로컬 watchlistChips + localStorage 즉시 동기화
            const exists = watchlistChips.some((w) => w.symbol.toUpperCase() === editingHolding.symbol.toUpperCase());
            const nextChips: WatchlistChipItem[] = exists
                ? watchlistChips.map((w) =>
                      w.symbol.toUpperCase() === editingHolding.symbol.toUpperCase()
                          ? { ...w, rawSymbol: savedSym, avgPrice: avgNum, quantity: qtyNum }
                          : w
                  )
                : [
                      {
                          symbol: editingHolding.symbol,
                          rawSymbol: savedSym,
                          name: editingHolding.name,
                          avgPrice: avgNum,
                          quantity: qtyNum,
                      },
                      ...watchlistChips,
                  ];
            setWatchlistChips(nextChips);
            try {
                localStorage.setItem(
                    'cached_watchlist',
                    JSON.stringify(
                        nextChips.map((c) => ({
                            symbol: c.rawSymbol,
                            name: c.name,
                            added_price: c.avgPrice,
                            quantity: c.quantity,
                        }))
                    )
                );
            } catch {
                // ignore
            }

            // 0원 실시간 손익 보드 즉시 재계산
            fetchWatchlistPnl(nextChips);

            const targetLabel = `${editingHolding.name} (${editingHolding.symbol})`;
            const isClearing = avgNum === 0 || qtyNum === 0;
            setHoldingFeedback(
                isClearing
                    ? `✅ [${editingHolding.name}] 보유 기록을 초기화했습니다.`
                    : `✅ [${editingHolding.name}] 평단가 ${editingHolding.isUs ? `$${avgNum.toLocaleString()}` : `${Math.round(avgNum).toLocaleString()}원`} · ${qtyNum}주 저장 완료! (관심종목 DB 자동 동기화)`
            );
            setEditingHolding(null);

            if (andAnalyze && !isClearing) {
                runAnalysis(targetLabel, true, {
                    avgPrice: avgNum,
                    quantity: qtyNum,
                    source: 'WATCHLIST',
                });
            } else if (result && result.symbol.toUpperCase() === editingHolding.symbol.toUpperCase()) {
                if (isClearing) {
                    setResult((prev) => (prev ? { ...prev, user_position: null } : prev));
                } else {
                    setResult((prev) => {
                        if (!prev) return prev;
                        const curr = Number(prev.tech?.price || prev.trade_plan?.current_price || 0);
                        if (curr <= 0) return prev;
                        const chgPct = Number(prev.tech?.change_pct || 0);
                        const pc =
                            Number(prev.tech?.prev_close || 0) ||
                            (100 + chgPct > 0 ? curr / (1 + chgPct / 100) : curr);
                        const dayDiff =
                            typeof prev.tech?.day_change_amt === 'number' ? prev.tech.day_change_amt : curr - pc;
                        const fx = prev.is_us ? 1350 : 1;
                        const cost = avgNum * qtyNum;
                        const ev = curr * qtyNum;
                        const totPnl = ev - cost;
                        const totPct = cost > 0 ? Number(((totPnl / cost) * 100).toFixed(2)) : 0;
                        const dayPnl = dayDiff * qtyNum;
                        return {
                            ...prev,
                            user_position: {
                                has_position: true,
                                source: 'WATCHLIST',
                                source_label: '내 관심종목 보유',
                                is_us: prev.is_us,
                                fx_rate: fx,
                                avg_price: avgNum,
                                avg_price_str: prev.is_us
                                    ? `$${avgNum.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                                    : `${Math.round(avgNum).toLocaleString()}원`,
                                quantity: qtyNum,
                                current_price: curr,
                                prev_close: pc,
                                day_change_amt: dayDiff,
                                cost_basis: cost,
                                eval_value: ev,
                                total_pnl: totPnl,
                                total_pnl_pct: totPct,
                                today_pnl: dayPnl,
                                today_pnl_pct: chgPct,
                                cost_basis_krw: Math.round(cost * fx),
                                eval_value_krw: Math.round(ev * fx),
                                total_pnl_krw: Math.round(totPnl * fx),
                                today_pnl_krw: Math.round(dayPnl * fx),
                                to_breakeven_pct: avgNum > curr ? Number((((avgNum - curr) / curr) * 100).toFixed(2)) : 0,
                                at_target1_pnl_krw: Math.round((prev.trade_plan.target_1_price - avgNum) * qtyNum * fx),
                                at_target_pnl_krw: Math.round((prev.trade_plan.target_price - avgNum) * qtyNum * fx),
                                at_stop_pnl_krw: Math.round((prev.trade_plan.stop_loss_price - avgNum) * qtyNum * fx),
                                holder_badge: totPct >= 2 ? '📈 수익 구간 · 실시간 반영' : totPct >= -3.5 ? '⚖️ 본전권 · 실시간 반영' : '🛡️ 손실 구간 · 13인 재분석 권장',
                                holder_tone: totPct >= 2 ? 'bull' : totPct >= -3.5 ? 'neutral' : 'danger',
                                holder_verdict: '방금 입력하신 평단가·수량으로 손익과 차트 평단가선을 즉시 반영했습니다. 상단 [지금 즉시 재회의]를 누르시면 13인 AI가 이 평단가 기준으로 맞춤 처방을 작성합니다!',
                            },
                        };
                    });
                }
            }
        } catch (err: any) {
            setHoldingFeedback(`⚠️ 저장 오류: ${err?.message || '네트워크 확인 필요'}`);
        } finally {
            setSavingHolding(false);
        }
    };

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

    // 13인 헤지펀드 분석 실행 (보유 평단가·주수가 있으면 자동으로 보유자 맞춤 손익·전략까지 동시 분석!)
    const runAnalysis = async (
        targetOverride?: string,
        forceRefresh = false,
        holdingOverride?: { avgPrice: number; quantity: number; source?: string }
    ) => {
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

        const resolvedHold = holdingOverride ?? resolveHoldingForTarget(target);

        const t1 = setTimeout(() => setLoadingStage(2), 1100);
        const t2 = setTimeout(() => setLoadingStage(3), 2300);
        const t3 = setTimeout(() => setLoadingStage(4), 3400);

        try {
            const headers: Record<string, string> = { 'Content-Type': 'application/json', ...adminHeaders };
            if (userId) headers['X-User-ID'] = userId;
            const res = await fetch(`${API_BASE_URL}/api/system/admin/auto-trader/hedge-fund/analyze`, {
                method: 'POST',
                headers,
                body: JSON.stringify({
                    target,
                    capital_krw: capitalKrw,
                    force_refresh: forceRefresh,
                    user_id: userId || '',
                    user_avg_price: resolvedHold.avgPrice || 0,
                    user_quantity: resolvedHold.quantity || 0,
                    position_source: resolvedHold.source || '',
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
                const newPrevClose = Number(json.prev_close || 0);
                const newDayAmt = typeof json.day_change_amt === 'number' ? json.day_change_amt : null;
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

                        let nextUserPos = prev.user_position;
                        if (prev.user_position?.has_position && prev.user_position.avg_price > 0 && prev.user_position.quantity > 0) {
                            const up = prev.user_position;
                            const fx = Number(up.fx_rate || (prev.is_us ? 1350 : 1));
                            const qty = up.quantity;
                            const avgP = up.avg_price;
                            const pc = newPrevClose > 0 ? newPrevClose : up.prev_close || newPrice;
                            const dayDiff = newDayAmt !== null ? newDayAmt : newPrice - pc;
                            const costBasis = avgP * qty;
                            const evalVal = newPrice * qty;
                            const totPnl = evalVal - costBasis;
                            const totPnlPct = costBasis > 0 ? Number(((totPnl / costBasis) * 100).toFixed(2)) : 0;
                            const dayPnl = dayDiff * qty;
                            nextUserPos = {
                                ...up,
                                current_price: newPrice,
                                prev_close: pc,
                                day_change_amt: dayDiff,
                                eval_value: evalVal,
                                total_pnl: totPnl,
                                total_pnl_pct: totPnlPct,
                                today_pnl: dayPnl,
                                today_pnl_pct: newChg,
                                eval_value_krw: Math.round(evalVal * fx),
                                total_pnl_krw: Math.round(totPnl * fx),
                                today_pnl_krw: Math.round(dayPnl * fx),
                            };
                        }

                        return {
                            ...prev,
                            tech: {
                                ...prev.tech,
                                price: newPrice,
                                prev_close: newPrevClose > 0 ? newPrevClose : prev.tech.prev_close,
                                day_change_amt: newDayAmt !== null ? newDayAmt : prev.tech.day_change_amt,
                                change_pct: newChg,
                            },
                            trade_plan: {
                                ...prev.trade_plan,
                                current_price: newPrice,
                            },
                            user_position: nextUserPos,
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
                // 스캔 지연 시 최신 캐시 TOP 3라도 먼저 불러와 빈 화면·503 노출 최소화
                try {
                    const fb = await fetch(`${API_BASE_URL}/api/system/admin/auto-trader/hedge-fund/top3`, {
                        headers: adminHeaders,
                        cache: 'no-store',
                    });
                    if (fb.ok) {
                        const fbJson = await fb.json();
                        if (fbJson?.status === 'success' && Array.isArray(fbJson.items) && fbJson.items.length > 0) {
                            setTop3Items(fbJson.items);
                            setTop3Meta({
                                generatedAt: fbJson.generated_at || '',
                                scannedCount: Number(fbJson.scanned_count || 0),
                                elapsedSec: Number(fbJson.elapsed_sec || 0),
                                fromCache: true,
                            });
                            setTop3Error('');
                            return;
                        }
                    }
                } catch {
                    // ignore
                }
                setTop3Error('서버가 잠시 혼잡해 스캔이 지연되었습니다. 우측 [🔍 TOP 3 새로 발굴]을 다시 눌러주세요.');
            } finally {
                setTop3Loading(false);
            }
        },
        [adminHeaders, capitalKrw, watchlistChips]
    );

    // 페이지 진입 시 0.01초 캐시 TOP 3 즉시 로드 (일시 지연 시 가벼운 캐시 1회 재시도, 진짜 캐시 없을 때만 자동 스캔)
    useEffect(() => {
        if (didInitTop3Ref.current) return;
        didInitTop3Ref.current = true;
        const loadCachedTop3 = async (attempt = 0) => {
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
                        setTop3Error('');
                        // 어제 이전 날짜 캐시라면 기존 카드를 먼저 보여주되 백그라운드에서 오늘 날짜 새 TOP 3 자동 발굴!
                        if (json.is_stale_day) {
                            scanTop3(true);
                        }
                        return;
                    }
                    // 서버가 정상 응답했는데 캐시가 아예 비어 있을 때만 1회 스캔
                    scanTop3(false);
                    return;
                }
                if (attempt < 1) {
                    setTimeout(() => loadCachedTop3(attempt + 1), 1500);
                }
            } catch {
                if (attempt < 1) {
                    setTimeout(() => loadCachedTop3(attempt + 1), 1500);
                }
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
                            {watchlistChips.map((w, idx) => {
                                const pnl = watchlistPnlMap[w.symbol.toUpperCase()];
                                const hasHold = w.avgPrice > 0 && w.quantity > 0;
                                return (
                                    <button
                                        key={`w-${w.symbol}-${idx}`}
                                        type="button"
                                        disabled={loading}
                                        onClick={() =>
                                            runAnalysis(`${w.name} (${w.symbol})`, false, hasHold ? { avgPrice: w.avgPrice, quantity: w.quantity, source: 'WATCHLIST' } : undefined)
                                        }
                                        className={`px-2 py-0.5 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors inline-flex items-center gap-1 ${
                                            hasHold
                                                ? 'bg-fuchsia-500/15 hover:bg-fuchsia-500/25 border-fuchsia-400/45 text-fuchsia-100'
                                                : 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/35 text-amber-200'
                                        }`}
                                        title={hasHold ? `내 평단가 ${w.avgPrice.toLocaleString()} · ${w.quantity}주 보유 중 (클릭 시 13인 보유자 정밀분석)` : '클릭 시 13인 정밀분석 (아래 보드에서 내 매수가·주수 입력 가능)'}
                                    >
                                        <span>{w.name}</span>
                                        {hasHold && (
                                            <span className="text-[10px] font-mono opacity-90">
                                                · {w.quantity}주
                                                {pnl?.has_position && (
                                                    <span className={pnl.total_pnl_krw >= 0 ? 'text-emerald-300 ml-1' : 'text-rose-300 ml-1'}>
                                                        {pnl.total_pnl_pct >= 0 ? '+' : ''}{pnl.total_pnl_pct}%
                                                    </span>
                                                )}
                                            </span>
                                        )}
                                    </button>
                                );
                            })}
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

            {/* 🛠️ 실전 관제 3대 도구함: 🩺 신호등 건강검진 · ⚖️ 1:1 정면 대결 · 🎯 13인 적중률 성적표 */}
            <div className="rounded-2xl bg-gradient-to-r from-slate-900/95 via-indigo-950/35 to-slate-900/95 border border-indigo-400/30 p-3 sm:p-3.5 space-y-3 shadow-lg">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <span className="text-[11px] font-black text-indigo-300 uppercase tracking-wider">⚡ 대표님 실전 관제 3대 도구</span>
                        <span className="text-[10.5px] text-zinc-400 hidden sm:inline">원하는 버튼을 누르면 아래에 펼쳐집니다</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <button
                            type="button"
                            onClick={() => toggleToolTab('health')}
                            className={`px-3 py-1.5 rounded-xl text-xs font-black border transition-all cursor-pointer flex items-center gap-1.5 ${
                                activeToolTab === 'health'
                                    ? 'bg-emerald-500 text-slate-950 border-emerald-300 shadow-md shadow-emerald-500/20'
                                    : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border-emerald-400/40'
                            }`}
                        >
                            <span>🩺 보유·관심 신호등 건강검진</span>
                            {healthData?.summary && (
                                <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono ${
                                    activeToolTab === 'health' ? 'bg-slate-950/20 text-slate-950' : 'bg-black/40 text-white'
                                }`}>
                                    🔴{healthData.summary.red} 🟡{healthData.summary.yellow} 🟢{healthData.summary.green}
                                </span>
                            )}
                        </button>
                        <button
                            type="button"
                            onClick={() => toggleToolTab('compare')}
                            className={`px-3 py-1.5 rounded-xl text-xs font-black border transition-all cursor-pointer flex items-center gap-1.5 ${
                                activeToolTab === 'compare'
                                    ? 'bg-cyan-400 text-slate-950 border-cyan-200 shadow-md shadow-cyan-400/20'
                                    : 'bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border-cyan-400/40'
                            }`}
                        >
                            <span>⚖️ 두 종목 1:1 정면 대결</span>
                            <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono ${
                                activeToolTab === 'compare' ? 'bg-slate-950/20 text-slate-950' : 'bg-black/40 text-cyan-200'
                            }`}>
                                {uniqueHistoryItems.length}종목
                            </span>
                        </button>
                        <button
                            type="button"
                            onClick={() => toggleToolTab('scorecard')}
                            className={`px-3 py-1.5 rounded-xl text-xs font-black border transition-all cursor-pointer flex items-center gap-1.5 ${
                                activeToolTab === 'scorecard'
                                    ? 'bg-amber-400 text-slate-950 border-amber-200 shadow-md shadow-amber-400/20'
                                    : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border-amber-400/40'
                            }`}
                        >
                            <span>🎯 13인 적중률 성적표</span>
                            {scorecardData?.summary && (
                                <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono ${
                                    activeToolTab === 'scorecard' ? 'bg-slate-950/20 text-slate-950' : 'bg-black/40 text-amber-200'
                                }`}>
                                    {scorecardData.summary.overall_hit_rate_pct}%
                                </span>
                            )}
                        </button>
                    </div>
                </div>

                {/* ===================================================================== */}
                {/* PANEL 1: 🩺 내 보유·관심종목 전체 1클릭 신호등 건강검진                 */}
                {/* ===================================================================== */}
                {activeToolTab === 'health' && (
                    <div className="rounded-2xl bg-slate-950/90 border border-emerald-400/35 p-3.5 sm:p-4 space-y-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <h4 className="text-sm font-black text-emerald-300 flex items-center gap-1.5">
                                    <span>🩺 보유·관심종목 전체 1클릭 신호등 건강검진</span>
                                    {healthData?.checked_at && (
                                        <span className="text-[10.5px] font-mono font-semibold text-zinc-400">
                                            ({healthData.checked_at} · {healthData.elapsed_sec}초 완료)
                                        </span>
                                    )}
                                </h4>
                                <p className="text-[11px] text-zinc-400 mt-0.5">
                                    손익 · 50일 큰손선 이탈 · 골든/데드크로스 · RSI 과열/침체 · 손절 여유(%) · 최근 7일 DART 공시를 한 번에 진단합니다.
                                </p>
                            </div>
                            <button
                                type="button"
                                disabled={healthLoading}
                                onClick={runHealthCheck}
                                className="px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-emerald-200 text-xs font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                                <RefreshCw className={`w-3.5 h-3.5 ${healthLoading ? 'animate-spin' : ''}`} />
                                <span>{healthLoading ? '전체 검진 중...' : '전체 다시 검진'}</span>
                            </button>
                        </div>

                        {healthError && (
                            <div className="rounded-xl bg-rose-950/50 border border-rose-500/40 px-3 py-2 text-xs text-rose-200 font-bold">
                                ⚠️ {healthError}
                            </div>
                        )}

                        {healthLoading && !healthData && (
                            <div className="py-8 flex flex-col items-center justify-center gap-2 text-emerald-300">
                                <Loader2 className="w-6 h-6 animate-spin" />
                                <p className="text-xs font-bold">보유·관심종목의 실시간 시세, 50일선, 골든/데드크로스, DART 공시를 병렬 진단 중입니다...</p>
                            </div>
                        )}

                        {healthData && (() => {
                            const allItems = healthData.items || [];
                            const watchItems = allItems.filter((x) => (x.source_group || 'watchlist') === 'watchlist');
                            const paperItems = allItems.filter((x) => x.source_group === 'paper');
                            const visibleItems =
                                healthScope === 'watchlist'
                                    ? watchItems
                                    : healthScope === 'paper'
                                    ? paperItems
                                    : allItems;

                            const vRed = visibleItems.filter((x) => x.traffic_light === 'red').length;
                            const vYellow = visibleItems.filter((x) => x.traffic_light === 'yellow').length;
                            const vGreen = visibleItems.filter((x) => x.traffic_light === 'green').length;
                            const vHoldings = visibleItems.filter((x) => x.has_position);
                            const vCost = vHoldings.reduce((acc, x) => acc + Number(x.cost_basis_krw || 0), 0);
                            const vPnl = vHoldings.reduce((acc, x) => acc + Number(x.pnl_krw || 0), 0);
                            const vPnlPct = vCost > 0 ? Number(((vPnl / vCost) * 100).toFixed(2)) : 0;

                            const scopeTitle =
                                healthScope === 'watchlist'
                                    ? '⭐ 내 실제 관심·보유종목'
                                    : healthScope === 'paper'
                                    ? '🤖 가상자동매매(사령부) 종목'
                                    : '📊 전체 통합 종목';

                            const scopedDiagnosis =
                                visibleItems.length === 0
                                    ? `${scopeTitle}에 등록된 종목이 아직 없습니다.`
                                    : vRed > 0
                                    ? `🔴 [${scopeTitle}] 긴급 점검 대상 ${vRed}종목(${visibleItems.filter((x) => x.traffic_light === 'red').map((x) => x.name).join(', ')})이 포착되었습니다. 손절선과 50일선 이탈 여부를 최우선 확인하세요.`
                                    : vYellow > 0
                                    ? `🟡 [${scopeTitle}] 안전 ${vGreen}종목 · 주의 ${vYellow}종목입니다. 주의 종목의 50일 큰손선 지지와 거래량 변화를 체크하세요.`
                                    : `🟢 [${scopeTitle}] 점검한 ${visibleItems.length}종목 모두 양호한 추세입니다! 기존 손절 안전벨트만 지키며 여유 있게 운용하세요.`;

                            return (
                            <div className="space-y-3">
                                {/* 🔀 내 실제 관심·보유 vs 가상자동매매 분리 필터 탭 */}
                                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-900/80 border border-white/10 p-2">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <button
                                            type="button"
                                            onClick={() => setHealthScope('watchlist')}
                                            className={`px-3 py-1.5 rounded-lg text-xs font-black border transition-all cursor-pointer flex items-center gap-1.5 ${
                                                healthScope === 'watchlist'
                                                    ? 'bg-amber-400 text-slate-950 border-amber-200 shadow-sm'
                                                    : 'bg-amber-500/10 hover:bg-amber-500/20 text-amber-200 border-amber-400/30'
                                            }`}
                                        >
                                            <span>⭐ 내 실제 관심·보유</span>
                                            <span className={`px-1.5 py-0.2 rounded text-[10px] font-mono ${
                                                healthScope === 'watchlist' ? 'bg-slate-950/20 text-slate-950' : 'bg-black/40 text-amber-200'
                                            }`}>
                                                {watchItems.length}
                                            </span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setHealthScope('paper')}
                                            className={`px-3 py-1.5 rounded-lg text-xs font-black border transition-all cursor-pointer flex items-center gap-1.5 ${
                                                healthScope === 'paper'
                                                    ? 'bg-cyan-400 text-slate-950 border-cyan-200 shadow-sm'
                                                    : 'bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-200 border-cyan-400/30'
                                            }`}
                                        >
                                            <span>🤖 가상자동매매</span>
                                            <span className={`px-1.5 py-0.2 rounded text-[10px] font-mono ${
                                                healthScope === 'paper' ? 'bg-slate-950/20 text-slate-950' : 'bg-black/40 text-cyan-200'
                                            }`}>
                                                {paperItems.length}
                                            </span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setHealthScope('all')}
                                            className={`px-3 py-1.5 rounded-lg text-xs font-black border transition-all cursor-pointer flex items-center gap-1.5 ${
                                                healthScope === 'all'
                                                    ? 'bg-indigo-400 text-slate-950 border-indigo-200 shadow-sm'
                                                    : 'bg-white/5 hover:bg-white/10 text-zinc-200 border-white/15'
                                            }`}
                                        >
                                            <span>📊 전체 합산</span>
                                            <span className={`px-1.5 py-0.2 rounded text-[10px] font-mono ${
                                                healthScope === 'all' ? 'bg-slate-950/20 text-slate-950' : 'bg-black/40 text-zinc-300'
                                            }`}>
                                                {allItems.length}
                                            </span>
                                        </button>
                                    </div>
                                    <span className="text-[10.5px] text-zinc-400 font-semibold">
                                        {healthScope === 'watchlist'
                                            ? '가상자동매매를 제외하고 대표님 실제 관심·보유종목만 따로 집계합니다.'
                                            : healthScope === 'paper'
                                            ? 'AI 가상자동매매(사령부) 보유·후보 종목만 따로 모아 진단합니다.'
                                            : '내 실제 관심·보유와 가상자동매매 종목을 한 화면에 함께 표시합니다.'}
                                    </span>
                                </div>

                                {/* 상단 종합 KPI 요약 + 1줄 진단 (선택된 탭 기준 실시간 집계) */}
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                    <div className="rounded-xl bg-rose-950/35 border border-rose-500/35 px-3 py-2">
                                        <div className="text-[10px] font-bold text-rose-300">🔴 위험 · 손절 임박</div>
                                        <div className="text-lg font-black text-rose-200 font-mono">{vRed}종목</div>
                                        <div className="text-[10px] text-zinc-400">손절선 근접·이탈 / 데드크로스</div>
                                    </div>
                                    <div className="rounded-xl bg-amber-950/35 border border-amber-500/35 px-3 py-2">
                                        <div className="text-[10px] font-bold text-amber-300">🟡 주의 · 점검 필요</div>
                                        <div className="text-lg font-black text-amber-200 font-mono">{vYellow}종목</div>
                                        <div className="text-[10px] text-zinc-400">50일선 아래 / 단기 과열·공시</div>
                                    </div>
                                    <div className="rounded-xl bg-emerald-950/35 border border-emerald-500/35 px-3 py-2">
                                        <div className="text-[10px] font-bold text-emerald-300">🟢 안전 · 추세 양호</div>
                                        <div className="text-lg font-black text-emerald-200 font-mono">{vGreen}종목</div>
                                        <div className="text-[10px] text-zinc-400">50일 큰손선 위 안정 흐름</div>
                                    </div>
                                    <div className="rounded-xl bg-slate-900/80 border border-white/15 px-3 py-2">
                                        <div className="text-[10px] font-bold text-zinc-300">
                                            {healthScope === 'paper' ? '🤖 가상 보유 합산 손익' : '💼 보유종목 합산 손익'}
                                        </div>
                                        <div className={`text-lg font-black font-mono ${
                                            vPnl >= 0 ? 'text-emerald-300' : 'text-rose-300'
                                        }`}>
                                            {vHoldings.length > 0
                                                ? `${vPnlPct >= 0 ? '+' : ''}${vPnlPct}%`
                                                : `${visibleItems.length}종목`}
                                        </div>
                                        <div className="text-[10px] text-zinc-400 font-mono">
                                            {vHoldings.length > 0
                                                ? `${vPnl >= 0 ? '+' : ''}${vPnl.toLocaleString()}원 (${vHoldings.length}종목 보유)`
                                                : '관심·후보 기준 점검'}
                                        </div>
                                    </div>
                                </div>

                                <div className="rounded-xl bg-indigo-950/40 border border-indigo-400/30 px-3.5 py-2.5 text-xs font-bold text-indigo-100">
                                    💡 종합 진단: {scopedDiagnosis}
                                </div>

                                {/* 종목별 신호등 정밀 카드 리스트 */}
                                {visibleItems.length === 0 ? (
                                    <div className="rounded-xl bg-slate-900/70 border border-white/10 p-6 text-center text-xs text-zinc-400">
                                        {healthScope === 'watchlist'
                                            ? '등록된 실제 관심·보유종목이 아직 없습니다. 상단에서 관심종목을 등록하거나 🤖 가상자동매매 탭을 확인해 보세요.'
                                            : '현재 가상자동매매(사령부)에 등록된 보유·후보 종목이 없습니다.'}
                                    </div>
                                ) : (
                                <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-1">
                                    {visibleItems.map((item) => {
                                        const cardTone =
                                            item.traffic_light === 'red'
                                                ? 'border-rose-500/45 bg-rose-950/15'
                                                : item.traffic_light === 'yellow'
                                                ? 'border-amber-500/40 bg-amber-950/15'
                                                : 'border-emerald-500/35 bg-emerald-950/10';
                                        const badgeTone =
                                            item.traffic_light === 'red'
                                                ? 'bg-rose-500/25 border-rose-400/50 text-rose-200'
                                                : item.traffic_light === 'yellow'
                                                ? 'bg-amber-500/25 border-amber-400/50 text-amber-200'
                                                : 'bg-emerald-500/25 border-emerald-400/50 text-emerald-200';
                                        const isPaperItem = item.source_group === 'paper';
                                        return (
                                            <div key={`hc-${item.source_group || 'watchlist'}-${item.symbol}`} className={`rounded-xl border p-3 space-y-2.5 ${cardTone}`}>
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <span className={`px-2 py-0.5 rounded-lg border text-[11px] font-black ${badgeTone}`}>
                                                            {item.light_badge}
                                                        </span>
                                                        <span className={`px-1.5 py-0.5 rounded-md border text-[10px] font-black ${
                                                            isPaperItem
                                                                ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-200'
                                                                : 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                                                        }`}>
                                                            {item.source_badge || (isPaperItem ? '🤖 가상자동매매' : '⭐ 내 실제 관심')}
                                                        </span>
                                                        <span className="text-sm font-black text-white">{item.name}</span>
                                                        <span className="text-[11px] font-mono text-zinc-400">{item.raw_symbol}</span>
                                                        <span className="text-xs font-mono font-bold text-zinc-100">
                                                            {item.current_price_str}
                                                            <span className={`ml-1 ${item.change_pct >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                                                                ({item.change_pct >= 0 ? '+' : ''}{item.change_pct}%)
                                                            </span>
                                                        </span>
                                                        {item.has_position && item.pnl_pct !== null && (
                                                            <span className={`px-2 py-0.5 rounded-lg text-[11px] font-mono font-black border ${
                                                                item.pnl_pct >= 0
                                                                    ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                                                                    : 'bg-rose-500/20 border-rose-400/40 text-rose-200'
                                                            }`}>
                                                                내 손익 {item.pnl_pct >= 0 ? '+' : ''}{item.pnl_pct}% ({(item.pnl_krw || 0) >= 0 ? '+' : ''}{(item.pnl_krw || 0).toLocaleString()}원 · {item.quantity}주)
                                                            </span>
                                                        )}
                                                    </div>
                                                    <button
                                                        type="button"
                                                        disabled={loading}
                                                        onClick={() => {
                                                            setActiveToolTab(null);
                                                            runAnalysis(`${item.name} (${item.raw_symbol})`);
                                                        }}
                                                        className="px-2.5 py-1 rounded-lg bg-indigo-500/25 hover:bg-indigo-500/40 border border-indigo-400/45 text-indigo-100 text-[11px] font-black cursor-pointer"
                                                    >
                                                        🔍 13인 정밀분석
                                                    </button>
                                                </div>

                                                {/* 5대 핵심 건강 지표 그리드 */}
                                                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]">
                                                    <div className="rounded-lg bg-black/35 border border-white/10 p-2">
                                                        <div className="text-[10px] text-zinc-400 font-bold">50일 큰손선 추세</div>
                                                        <div className={`font-black mt-0.5 ${
                                                            item.ma50_tone === 'bull' ? 'text-emerald-300' : item.ma50_tone === 'bear' ? 'text-rose-300' : 'text-zinc-200'
                                                        }`}>
                                                            {item.ma50_tag}
                                                        </div>
                                                        <div className="text-[10px] text-zinc-400 font-mono">
                                                            50일선 {item.ma50_str}{item.ma50_gap_pct !== null ? ` (${item.ma50_gap_pct >= 0 ? '+' : ''}${item.ma50_gap_pct}%)` : ''}
                                                        </div>
                                                    </div>
                                                    <div className="rounded-lg bg-black/35 border border-white/10 p-2">
                                                        <div className="text-[10px] text-zinc-400 font-bold">골든·데드크로스</div>
                                                        <div className={`font-black mt-0.5 ${
                                                            item.cross_event?.type === 'golden'
                                                                ? 'text-amber-300'
                                                                : item.cross_event?.type === 'dead'
                                                                ? 'text-rose-300'
                                                                : 'text-zinc-300'
                                                        }`}>
                                                            {item.cross_event ? item.cross_event.badge : '➖ 특이 교차 없음'}
                                                        </div>
                                                        <div className="text-[10px] text-zinc-400">
                                                            {item.cross_event ? `${item.cross_event.days_ago}거래일 전 발생` : '최근 15거래일 기준'}
                                                        </div>
                                                    </div>
                                                    <div className="rounded-lg bg-black/35 border border-white/10 p-2">
                                                        <div className="text-[10px] text-zinc-400 font-bold">과열·침체(RSI) & 거래량</div>
                                                        <div className={`font-black mt-0.5 ${
                                                            item.rsi_tone === 'danger' ? 'text-rose-300' : item.rsi_tone === 'bull' ? 'text-cyan-300' : 'text-zinc-200'
                                                        }`}>
                                                            RSI {item.rsi14} ({item.rsi_label})
                                                        </div>
                                                        <div className="text-[10px] text-zinc-400 font-mono">
                                                            평균 대비 거래량 {item.vol_ratio}배
                                                        </div>
                                                    </div>
                                                    <div className="rounded-lg bg-black/35 border border-white/10 p-2">
                                                        <div className="text-[10px] text-zinc-400 font-bold">손절 안전벨트 여유</div>
                                                        <div className={`font-black mt-0.5 font-mono ${
                                                            item.stop_buffer_pct !== null && item.stop_buffer_pct <= 2.5
                                                                ? 'text-rose-300'
                                                                : item.stop_buffer_pct !== null && item.stop_buffer_pct <= 5
                                                                ? 'text-amber-300'
                                                                : 'text-emerald-300'
                                                        }`}>
                                                            {item.stop_buffer_pct !== null
                                                                ? (item.stop_buffer_pct <= 0 ? `🚨 이탈 (${item.stop_buffer_pct}%)` : `여유 +${item.stop_buffer_pct}%`)
                                                                : '-'}
                                                        </div>
                                                        <div className="text-[10px] text-zinc-400 font-mono">
                                                            기준 손절가 {item.stop_loss_str}
                                                        </div>
                                                    </div>
                                                    <div className="rounded-lg bg-black/35 border border-white/10 p-2 col-span-2 sm:col-span-1">
                                                        <div className="text-[10px] text-zinc-400 font-bold">최근 7일 DART 공시</div>
                                                        <div className={`font-black mt-0.5 ${
                                                            item.recent_dart_count > 0 ? 'text-amber-300' : 'text-zinc-400'
                                                        }`}>
                                                            {item.recent_dart_count > 0 ? `📢 ${item.recent_dart_count}건 접수` : '✅ 특이 공시 없음'}
                                                        </div>
                                                        <div className="text-[10px] text-zinc-400 truncate" title={item.latest_dart_title || ''}>
                                                            {item.latest_dart_title ? item.latest_dart_title : (item.is_us ? '미국 종목 (SEC 별도)' : '최근 7일 조용함')}
                                                        </div>
                                                    </div>
                                                </div>

                                                {/* 감지 사유 + 초보자 맞춤 처방 */}
                                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 border-t border-white/10 text-[11px]">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        {item.reasons.map((r, rIdx) => (
                                                            <span key={rIdx} className="px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-zinc-200 font-semibold">
                                                                • {r}
                                                            </span>
                                                        ))}
                                                    </div>
                                                    <div className="text-amber-200 font-bold shrink-0">
                                                        💊 처방: {item.action_guide}
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                                )}
                            </div>
                            );
                        })()}
                    </div>
                )}

                {/* ===================================================================== */}
                {/* PANEL 2: ⚖️ 두 종목 1:1 정면 대결 비교 모드                             */}
                {/* ===================================================================== */}
                {activeToolTab === 'compare' && (() => {
                    const itemA = uniqueHistoryItems.find((x) => x.symbol === compareSymA) || uniqueHistoryItems[0];
                    const itemB = uniqueHistoryItems.find((x) => x.symbol === compareSymB && x.symbol !== itemA?.symbol) || uniqueHistoryItems[1];
                    const mA = itemA ? getComparisonMetrics(itemA) : null;
                    const mB = itemB ? getComparisonMetrics(itemB) : null;

                    let scoreA = 0;
                    let scoreB = 0;
                    const winReasonsA: string[] = [];
                    const winReasonsB: string[] = [];
                    if (mA && mB && itemA && itemB) {
                        const pmRank = (d: string) => (d === 'BUY' ? 3 : d === 'HOLD' ? 2 : 1);
                        const pScoreA = pmRank(itemA.pm.decision) * 100 + mA.conf;
                        const pScoreB = pmRank(itemB.pm.decision) * 100 + mB.conf;
                        if (pScoreA > pScoreB) { scoreA++; winReasonsA.push('PM 결재·확신도 우세'); }
                        else if (pScoreB > pScoreA) { scoreB++; winReasonsB.push('PM 결재·확신도 우세'); }

                        if (mA.agreeRate > mB.agreeRate) { scoreA++; winReasonsA.push('13인 찬성률 우세'); }
                        else if (mB.agreeRate > mA.agreeRate) { scoreB++; winReasonsB.push('13인 찬성률 우세'); }

                        if (mA.tpFinal > mB.tpFinal) { scoreA++; winReasonsA.push('기대수익률 우세'); }
                        else if (mB.tpFinal > mA.tpFinal) { scoreB++; winReasonsB.push('기대수익률 우세'); }

                        if (mA.rr > mB.rr) { scoreA++; winReasonsA.push('손익비(R:R) 유리'); }
                        else if (mB.rr > mA.rr) { scoreB++; winReasonsB.push('손익비(R:R) 유리'); }

                        if (mA.avgAnalystScore > mB.avgAnalystScore) { scoreA++; winReasonsA.push('애널리스트 4인 평균점수 우세'); }
                        else if (mB.avgAnalystScore > mA.avgAnalystScore) { scoreB++; winReasonsB.push('애널리스트 4인 평균점수 우세'); }

                        const trendScore = (m: ReturnType<typeof getComparisonMetrics>) =>
                            (m.ma50Gap !== null && m.ma50Gap > 0 ? 2 : 0) + (m.cross?.type === 'golden' ? 2 : m.cross?.type === 'dead' ? -2 : 0);
                        if (trendScore(mA) > trendScore(mB)) { scoreA++; winReasonsA.push('50일선·크로스 추세 양호'); }
                        else if (trendScore(mB) > trendScore(mA)) { scoreB++; winReasonsB.push('50일선·크로스 추세 양호'); }
                    }

                    const winnerName = !itemA || !itemB ? '' : scoreA > scoreB ? itemA.name : scoreB > scoreA ? itemB.name : '박빙 무승부';
                    const winnerReasons = scoreA > scoreB ? winReasonsA : scoreB > scoreA ? winReasonsB : ['두 종목의 강점이 비슷해 분할 진입이나 관심 관찰이 적합합니다'];

                    return (
                        <div className="rounded-2xl bg-slate-950/90 border border-cyan-400/35 p-3.5 sm:p-4 space-y-3.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                    <h4 className="text-sm font-black text-cyan-300">⚖️ 두 종목 1:1 정면 대결 비교 모드</h4>
                                    <p className="text-[11px] text-zinc-400 mt-0.5">
                                        &ldquo;남은 예산으로 A종목을 살까, B종목을 살까?&rdquo; 13인 심사 기록을 나란히 놓고 10가지 핵심 지표를 쉽게 비교합니다.
                                    </p>
                                </div>
                            </div>

                            {uniqueHistoryItems.length < 2 ? (
                                <div className="rounded-xl bg-slate-900/80 border border-white/15 p-4 space-y-2.5 text-center">
                                    <p className="text-xs font-bold text-zinc-200">
                                        1:1 대결을 하려면 최소 2개 종목의 13인 심사 기록이 필요합니다! (현재 {uniqueHistoryItems.length}종목 완료)
                                    </p>
                                    <p className="text-[11px] text-zinc-400">
                                        아래 관심종목 버튼을 1번만 누르시면 13인 심사가 끝나자마자 바로 대결 화면에 올라옵니다.
                                    </p>
                                    {watchlistChips.length > 0 && (
                                        <div className="flex flex-wrap justify-center gap-1.5 pt-1">
                                            {watchlistChips.slice(0, 6).map((w) => (
                                                <button
                                                    key={`cmp-add-${w.symbol}`}
                                                    type="button"
                                                    disabled={loading}
                                                    onClick={() => runAnalysis(`${w.name} (${w.rawSymbol})`)}
                                                    className="px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-200 text-xs font-bold cursor-pointer"
                                                >
                                                    + {w.name} 심사 돌리기
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            ) : itemA && itemB && mA && mB ? (
                                <div className="space-y-3">
                                    {/* 종목 A vs B 선택 드롭다운 */}
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                        <div className="rounded-xl bg-sky-950/35 border border-sky-400/40 p-2.5">
                                            <label className="text-[10.5px] font-black text-sky-300 block mb-1">🔵 A 선수 (종목 선택)</label>
                                            <select
                                                value={itemA.symbol}
                                                onChange={(e) => setCompareSymA(e.target.value)}
                                                className="w-full rounded-lg bg-slate-900 border border-sky-400/35 px-2.5 py-1.5 text-xs font-black text-white outline-none"
                                            >
                                                {uniqueHistoryItems.map((h) => (
                                                    <option key={`selA-${h.symbol}`} value={h.symbol}>
                                                        {h.name} ({h.symbol}) · {h.pm.decision_badge} ({h.pm.confidence}%)
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                        <div className="rounded-xl bg-fuchsia-950/35 border border-fuchsia-400/40 p-2.5">
                                            <label className="text-[10.5px] font-black text-fuchsia-300 block mb-1">🟣 B 선수 (상대 종목 선택)</label>
                                            <select
                                                value={itemB.symbol}
                                                onChange={(e) => setCompareSymB(e.target.value)}
                                                className="w-full rounded-lg bg-slate-900 border border-fuchsia-400/35 px-2.5 py-1.5 text-xs font-black text-white outline-none"
                                            >
                                                {uniqueHistoryItems.map((h) => (
                                                    <option key={`selB-${h.symbol}`} value={h.symbol}>
                                                        {h.name} ({h.symbol}) · {h.pm.decision_badge} ({h.pm.confidence}%)
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                    </div>

                                    {/* 🏆 AI 종합 승자 판정 배너 */}
                                    <div className="rounded-xl bg-gradient-to-r from-amber-500/20 via-cyan-500/15 to-fuchsia-500/20 border border-amber-400/45 p-3 flex flex-wrap items-center justify-between gap-2">
                                        <div className="space-y-0.5">
                                            <div className="text-xs font-black text-amber-200 flex items-center gap-1.5">
                                                <Trophy className="w-4 h-4 text-amber-300" />
                                                <span>
                                                    13인 종합 판정: {winnerName === '박빙 무승부' ? '🤝 박빙 무승부' : `🏆 ${winnerName} 우세`}
                                                </span>
                                                <span className="px-2 py-0.5 rounded-md bg-black/40 text-white font-mono text-[11px]">
                                                    {itemA.name} {scoreA}승 vs {itemB.name} {scoreB}승
                                                </span>
                                            </div>
                                            <p className="text-[11px] text-zinc-200">
                                                핵심 근거: {winnerReasons.join(' · ')}
                                            </p>
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                            <button
                                                type="button"
                                                onClick={() => { setResult(itemA); setActiveToolTab(null); }}
                                                className="px-2.5 py-1 rounded-lg bg-sky-500/25 hover:bg-sky-500/40 border border-sky-400/45 text-sky-100 text-[11px] font-black cursor-pointer"
                                            >
                                                🔵 {itemA.name} 보기
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => { setResult(itemB); setActiveToolTab(null); }}
                                                className="px-2.5 py-1 rounded-lg bg-fuchsia-500/25 hover:bg-fuchsia-500/40 border border-fuchsia-400/45 text-fuchsia-100 text-[11px] font-black cursor-pointer"
                                            >
                                                🟣 {itemB.name} 보기
                                            </button>
                                        </div>
                                    </div>

                                    {/* 10대 핵심 항목 1:1 정밀 비교표 */}
                                    <div className="overflow-x-auto rounded-xl border border-white/15">
                                        <table className="w-full text-left border-collapse text-xs">
                                            <thead>
                                                <tr className="bg-slate-900/95 border-b border-white/15 text-[11px]">
                                                    <th className="py-2.5 px-3 text-zinc-400 font-black w-[28%]">비교 항목 (초보자 설명)</th>
                                                    <th className="py-2.5 px-3 text-sky-300 font-black w-[36%]">🔵 {itemA.name} ({itemA.symbol})</th>
                                                    <th className="py-2.5 px-3 text-fuchsia-300 font-black w-[36%]">🟣 {itemB.name} ({itemB.symbol})</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-white/10 bg-slate-950/70">
                                                {/* 1. PM 최종 결재 & 확신도 */}
                                                <tr>
                                                    <td className="py-2.5 px-3">
                                                        <div className="font-black text-zinc-200">1. PM 최종 결재</div>
                                                        <div className="text-[10px] text-zinc-400">13인 회의 최종 결론과 확신 정도</div>
                                                    </td>
                                                    <td className="py-2.5 px-3">
                                                        <div className="font-black text-white flex items-center gap-1.5 flex-wrap">
                                                            <span>{itemA.pm.decision_badge}</span>
                                                            <span className="font-mono text-sky-300">확신도 {mA.conf}%</span>
                                                            {mA.conf > mB.conf && <span className="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-200 text-[10px]">👑 우세</span>}
                                                        </div>
                                                        <div className="text-[10.5px] text-zinc-400 mt-0.5">위험등급: {itemA.pm.risk_level}</div>
                                                    </td>
                                                    <td className="py-2.5 px-3">
                                                        <div className="font-black text-white flex items-center gap-1.5 flex-wrap">
                                                            <span>{itemB.pm.decision_badge}</span>
                                                            <span className="font-mono text-fuchsia-300">확신도 {mB.conf}%</span>
                                                            {mB.conf > mA.conf && <span className="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-200 text-[10px]">👑 우세</span>}
                                                        </div>
                                                        <div className="text-[10.5px] text-zinc-400 mt-0.5">위험등급: {itemB.pm.risk_level}</div>
                                                    </td>
                                                </tr>

                                                {/* 2. 13인 찬성률 & 리스크 위원회 */}
                                                <tr>
                                                    <td className="py-2.5 px-3">
                                                        <div className="font-black text-zinc-200">2. 13인 AI 찬성률</div>
                                                        <div className="text-[10px] text-zinc-400">애널리스트·토론·리스크 위원회 종합 동의도</div>
                                                    </td>
                                                    <td className="py-2.5 px-3">
                                                        <div className="font-black text-emerald-300 font-mono flex items-center gap-1.5">
                                                            <span>찬성도 {mA.agreeRate}%</span>
                                                            {mA.agreeRate > mB.agreeRate && <span className="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-200 text-[10px]">👑 우세</span>}
                                                        </div>
                                                        <div className="text-[10.5px] text-zinc-400 mt-0.5">
                                                            애널 강세 {mA.bullAnalysts}/4 · 리스크 승인 {mA.approveRisks}/3 · 토론 {itemA.debate?.manager?.winner === 'BULL' ? '매수파 승' : itemA.debate?.manager?.winner === 'BEAR' ? '매도파 승' : '무승부'}
                                                        </div>
                                                    </td>
                                                    <td className="py-2.5 px-3">
                                                        <div className="font-black text-emerald-300 font-mono flex items-center gap-1.5">
                                                            <span>찬성도 {mB.agreeRate}%</span>
                                                            {mB.agreeRate > mA.agreeRate && <span className="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-200 text-[10px]">👑 우세</span>}
                                                        </div>
                                                        <div className="text-[10.5px] text-zinc-400 mt-0.5">
                                                            애널 강세 {mB.bullAnalysts}/4 · 리스크 승인 {mB.approveRisks}/3 · 토론 {itemB.debate?.manager?.winner === 'BULL' ? '매수파 승' : itemB.debate?.manager?.winner === 'BEAR' ? '매도파 승' : '무승부'}
                                                        </div>
                                                    </td>
                                                </tr>

                                                {/* 3. 기대 수익률 & 목표가 */}
                                                <tr>
                                                    <td className="py-2.5 px-3">
                                                        <div className="font-black text-zinc-200">3. 목표가 · 기대수익률</div>
                                                        <div className="text-[10px] text-zinc-400">진입가 대비 1차 익절·최종 목표 상승 여력</div>
                                                    </td>
                                                    <td className="py-2.5 px-3 font-mono">
                                                        <div className="font-black text-emerald-300 flex items-center gap-1.5">
                                                            <span>최종 +{mA.tpFinal}% (1차 +{mA.tp1}%)</span>
                                                            {mA.tpFinal > mB.tpFinal && <span className="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-200 text-[10px]">👑 우세</span>}
                                                        </div>
                                                        <div className="text-[10.5px] text-zinc-400 mt-0.5">
                                                            진입 {itemA.trade_plan.entry_str} → 1차 {itemA.trade_plan.target_1_str} → 최종 {itemA.trade_plan.target_str}
                                                        </div>
                                                    </td>
                                                    <td className="py-2.5 px-3 font-mono">
                                                        <div className="font-black text-emerald-300 flex items-center gap-1.5">
                                                            <span>최종 +{mB.tpFinal}% (1차 +{mB.tp1}%)</span>
                                                            {mB.tpFinal > mA.tpFinal && <span className="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-200 text-[10px]">👑 우세</span>}
                                                        </div>
                                                        <div className="text-[10.5px] text-zinc-400 mt-0.5">
                                                            진입 {itemB.trade_plan.entry_str} → 1차 {itemB.trade_plan.target_1_str} → 최종 {itemB.trade_plan.target_str}
                                                        </div>
                                                    </td>
                                                </tr>

                                                {/* 4. 손절선 & 손익비 (R:R) */}
                                                <tr>
                                                    <td className="py-2.5 px-3">
                                                        <div className="font-black text-zinc-200">4. 손익비 (가성비)</div>
                                                        <div className="text-[10px] text-zinc-400">1만원 손절 각오 시 기대 수익(높을수록 유리)</div>
                                                    </td>
                                                    <td className="py-2.5 px-3">
                                                        <div className="font-black text-amber-200 font-mono flex items-center gap-1.5">
                                                            <span>1 : {mA.rr}</span>
                                                            {mA.rr > mB.rr && <span className="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-200 text-[10px]">👑 우세</span>}
                                                        </div>
                                                        <div className="text-[10.5px] text-zinc-400 mt-0.5">
                                                            1만원 위험 시 약 {Math.round(mA.rr * 10000).toLocaleString()}원 수익 기대 · 손절 {itemA.trade_plan.stop_loss_str} ({itemA.trade_plan.sl_pct}%)
                                                        </div>
                                                    </td>
                                                    <td className="py-2.5 px-3">
                                                        <div className="font-black text-amber-200 font-mono flex items-center gap-1.5">
                                                            <span>1 : {mB.rr}</span>
                                                            {mB.rr > mA.rr && <span className="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-200 text-[10px]">👑 우세</span>}
                                                        </div>
                                                        <div className="text-[10.5px] text-zinc-400 mt-0.5">
                                                            1만원 위험 시 약 {Math.round(mB.rr * 10000).toLocaleString()}원 수익 기대 · 손절 {itemB.trade_plan.stop_loss_str} ({itemB.trade_plan.sl_pct}%)
                                                        </div>
                                                    </td>
                                                </tr>

                                                {/* 5. 50일선 추세 & 골든/데드크로스 */}
                                                <tr>
                                                    <td className="py-2.5 px-3">
                                                        <div className="font-black text-zinc-200">5. 50일선 · 크로스</div>
                                                        <div className="text-[10px] text-zinc-400">기관·외인 큰손 지지선 위 여부 및 최근 추세 전환</div>
                                                    </td>
                                                    <td className="py-2.5 px-3">
                                                        <div className={`font-black ${mA.ma50Gap !== null && mA.ma50Gap >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                                                            {mA.ma50Gap !== null ? `50일선 대비 ${mA.ma50Gap >= 0 ? '+' : ''}${mA.ma50Gap}%` : itemA.tech.trend_state}
                                                        </div>
                                                        <div className="text-[10.5px] text-zinc-400 mt-0.5">
                                                            {mA.cross ? mA.cross.badge : `추세: ${itemA.tech.trend_state}`}
                                                        </div>
                                                    </td>
                                                    <td className="py-2.5 px-3">
                                                        <div className={`font-black ${mB.ma50Gap !== null && mB.ma50Gap >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                                                            {mB.ma50Gap !== null ? `50일선 대비 ${mB.ma50Gap >= 0 ? '+' : ''}${mB.ma50Gap}%` : itemB.tech.trend_state}
                                                        </div>
                                                        <div className="text-[10.5px] text-zinc-400 mt-0.5">
                                                            {mB.cross ? mB.cross.badge : `추세: ${itemB.tech.trend_state}`}
                                                        </div>
                                                    </td>
                                                </tr>

                                                {/* 6. RSI & 거래량 에너지 */}
                                                <tr>
                                                    <td className="py-2.5 px-3">
                                                        <div className="font-black text-zinc-200">6. RSI 과열 · 거래량</div>
                                                        <div className="text-[10px] text-zinc-400">단기 과열(70↑) 여부와 평소 대비 거래 활기</div>
                                                    </td>
                                                    <td className="py-2.5 px-3 font-mono">
                                                        <div className="font-bold text-zinc-100">RSI {mA.rsi} ({mA.rsiEasy})</div>
                                                        <div className="text-[10.5px] text-zinc-400 mt-0.5">거래량 평소 대비 {mA.volRatio}배 · 일간변동(ATR) {itemA.tech.atr_pct}%</div>
                                                    </td>
                                                    <td className="py-2.5 px-3 font-mono">
                                                        <div className="font-bold text-zinc-100">RSI {mB.rsi} ({mB.rsiEasy})</div>
                                                        <div className="text-[10.5px] text-zinc-400 mt-0.5">거래량 평소 대비 {mB.volRatio}배 · 일간변동(ATR) {itemB.tech.atr_pct}%</div>
                                                    </td>
                                                </tr>

                                                {/* 7. 애널리스트 4인 개별 점수 */}
                                                <tr>
                                                    <td className="py-2.5 px-3">
                                                        <div className="font-black text-zinc-200">7. 애널리스트 4인 점수</div>
                                                        <div className="text-[10px] text-zinc-400">차트 · 수급 · 뉴스 · 재무 4명의 채점 (100점 만점)</div>
                                                    </td>
                                                    <td className="py-2.5 px-3">
                                                        <div className="font-black text-sky-200 mb-1">
                                                            평균 {mA.avgAnalystScore}점 {mA.avgAnalystScore > mB.avgAnalystScore && '👑'}
                                                        </div>
                                                        <div className="flex flex-wrap gap-1">
                                                            {(itemA.analysts || []).map((a) => (
                                                                <span key={a.id} className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-[10px] font-bold text-zinc-200">
                                                                    {a.icon} {a.role.split(' ')[0]} {a.score}점
                                                                </span>
                                                            ))}
                                                        </div>
                                                    </td>
                                                    <td className="py-2.5 px-3">
                                                        <div className="font-black text-fuchsia-200 mb-1">
                                                            평균 {mB.avgAnalystScore}점 {mB.avgAnalystScore > mA.avgAnalystScore && '👑'}
                                                        </div>
                                                        <div className="flex flex-wrap gap-1">
                                                            {(itemB.analysts || []).map((a) => (
                                                                <span key={a.id} className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-[10px] font-bold text-zinc-200">
                                                                    {a.icon} {a.role.split(' ')[0]} {a.score}점
                                                                </span>
                                                            ))}
                                                        </div>
                                                    </td>
                                                </tr>

                                                {/* 8. 핵심 강점 vs 핵심 주의점 */}
                                                <tr>
                                                    <td className="py-2.5 px-3">
                                                        <div className="font-black text-zinc-200">8. 최대 강점 & 주의점</div>
                                                        <div className="text-[10px] text-zinc-400">매수파 vs 매도파 끝장토론 핵심 1줄</div>
                                                    </td>
                                                    <td className="py-2.5 px-3 space-y-1 text-[11px]">
                                                        <div className="text-emerald-200">✅ {itemA.debate?.bull?.points?.[0] || itemA.pm.final_reason}</div>
                                                        <div className="text-rose-300">⚠️ {itemA.debate?.bear?.points?.[0] || '단기 변동성 유의'}</div>
                                                    </td>
                                                    <td className="py-2.5 px-3 space-y-1 text-[11px]">
                                                        <div className="text-emerald-200">✅ {itemB.debate?.bull?.points?.[0] || itemB.pm.final_reason}</div>
                                                        <div className="text-rose-300">⚠️ {itemB.debate?.bear?.points?.[0] || '단기 변동성 유의'}</div>
                                                    </td>
                                                </tr>
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            ) : null}
                        </div>
                    );
                })()}

                {/* ===================================================================== */}
                {/* PANEL 3: 🎯 13인 AI 과거 심사 적중률 성적표 (자동 채점)                 */}
                {/* ===================================================================== */}
                {activeToolTab === 'scorecard' && (
                    <div className="rounded-2xl bg-slate-950/90 border border-amber-400/35 p-3.5 sm:p-4 space-y-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <h4 className="text-sm font-black text-amber-300 flex items-center gap-1.5">
                                    <span>🎯 13인 AI 과거 심사 적중률 성적표 (실시간 자동 채점)</span>
                                    {scorecardData?.checked_at && (
                                        <span className="text-[10.5px] font-mono font-semibold text-zinc-400">
                                            ({scorecardData.checked_at} · {scorecardData.elapsed_sec}초 채점)
                                        </span>
                                    )}
                                </h4>
                                <p className="text-[11px] text-zinc-400 mt-0.5">
                                    과거에 13인 AI가 내린 매수 승인·보류 판정이 실제 현재가 대비 맞았는지 자동으로 채점해 신뢰도를 검증합니다.
                                </p>
                            </div>
                            <button
                                type="button"
                                disabled={scorecardLoading}
                                onClick={runScorecard}
                                className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-200 text-xs font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                                <RefreshCw className={`w-3.5 h-3.5 ${scorecardLoading ? 'animate-spin' : ''}`} />
                                <span>{scorecardLoading ? '실시간 채점 중...' : '최신가로 재채점'}</span>
                            </button>
                        </div>

                        {scorecardError && (
                            <div className="rounded-xl bg-rose-950/50 border border-rose-500/40 px-3 py-2 text-xs text-rose-200 font-bold">
                                ⚠️ {scorecardError}
                            </div>
                        )}

                        {scorecardLoading && !scorecardData && (
                            <div className="py-8 flex flex-col items-center justify-center gap-2 text-amber-300">
                                <Loader2 className="w-6 h-6 animate-spin" />
                                <p className="text-xs font-bold">과거 심사 종목들의 최신 주가를 불러와 13인 AI 성적표를 자동 채점 중입니다...</p>
                            </div>
                        )}

                        {scorecardData && (
                            <div className="space-y-3">
                                {/* 4대 성적 KPI */}
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                    <div className="rounded-xl bg-amber-950/35 border border-amber-500/40 px-3 py-2">
                                        <div className="text-[10px] font-bold text-amber-300">🏆 13인 종합 적중률</div>
                                        <div className="text-lg font-black text-amber-200 font-mono">
                                            {scorecardData.summary.overall_hit_rate_pct}%
                                        </div>
                                        <div className="text-[10px] text-zinc-400">총 {scorecardData.summary.total_graded}건 자동 채점</div>
                                    </div>
                                    <div className="rounded-xl bg-emerald-950/35 border border-emerald-500/40 px-3 py-2">
                                        <div className="text-[10px] font-bold text-emerald-300">📈 매수 승인 승률</div>
                                        <div className="text-lg font-black text-emerald-200 font-mono">
                                            {scorecardData.summary.buy_win_rate_pct}%
                                        </div>
                                        <div className="text-[10px] text-zinc-400 font-mono">
                                            {scorecardData.summary.buy_win_count}/{scorecardData.summary.buy_count}승 · 평균 {scorecardData.summary.buy_avg_return_pct >= 0 ? '+' : ''}{scorecardData.summary.buy_avg_return_pct}%
                                        </div>
                                    </div>
                                    <div className="rounded-xl bg-sky-950/35 border border-sky-500/40 px-3 py-2">
                                        <div className="text-[10px] font-bold text-sky-300">🛡️ 보류 하락 방어율</div>
                                        <div className="text-lg font-black text-sky-200 font-mono">
                                            {scorecardData.summary.hold_defense_rate_pct}%
                                        </div>
                                        <div className="text-[10px] text-zinc-400 font-mono">
                                            보류 {scorecardData.summary.hold_count}건 중 {scorecardData.summary.hold_defense_count}건 하락 회피
                                        </div>
                                    </div>
                                    <div className="rounded-xl bg-slate-900/80 border border-white/15 px-3 py-2">
                                        <div className="text-[10px] font-bold text-zinc-300">🥇 최고 / 📉 최저 종목</div>
                                        <div className="text-xs font-black text-emerald-300 truncate mt-0.5">
                                            {scorecardData.summary.best_pick
                                                ? `🥇 ${scorecardData.summary.best_pick.name} (${scorecardData.summary.best_pick.return_pct >= 0 ? '+' : ''}${scorecardData.summary.best_pick.return_pct}%)`
                                                : '-'}
                                        </div>
                                        <div className="text-[10.5px] font-bold text-rose-300 truncate">
                                            {scorecardData.summary.worst_pick
                                                ? `📉 ${scorecardData.summary.worst_pick.name} (${scorecardData.summary.worst_pick.return_pct >= 0 ? '+' : ''}${scorecardData.summary.worst_pick.return_pct}%)`
                                                : '-'}
                                        </div>
                                    </div>
                                </div>

                                {/* 1줄 쉬운 총평 */}
                                <div className="rounded-xl bg-indigo-950/40 border border-indigo-400/30 px-3.5 py-2.5 text-xs font-bold text-indigo-100">
                                    💡 AI 성적표 1줄 요약: {scorecardData.summary.easy_verdict}
                                </div>

                                {/* 애널리스트 4인별 적중률 리더보드 */}
                                {scorecardData.analyst_leaderboard.length > 0 && (
                                    <div className="rounded-xl bg-slate-900/80 border border-white/10 p-3 space-y-2">
                                        <div className="text-[11px] font-black text-zinc-300">🏅 애널리스트 4인별 개인 적중률 리더보드</div>
                                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                                            {scorecardData.analyst_leaderboard.map((st, idx) => (
                                                <div key={`lb-${idx}`} className="rounded-lg bg-black/35 border border-white/10 p-2 space-y-1">
                                                    <div className="flex items-center justify-between text-[11px] font-black">
                                                        <span className="text-zinc-200">{st.icon} {st.label}</span>
                                                        <span className="font-mono text-amber-300">
                                                            {st.hit_rate_pct !== null ? `${st.hit_rate_pct}%` : '표본 수집중'}
                                                        </span>
                                                    </div>
                                                    <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                                                        <div
                                                            className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400"
                                                            style={{ width: `${Math.min(100, Math.max(4, st.hit_rate_pct || 0))}%` }}
                                                        />
                                                    </div>
                                                    <div className="text-[10px] text-zinc-400 font-mono">
                                                        적중 {st.hits}건 / 총 {st.total}건
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {/* 종목별 과거 심사 자동 채점표 */}
                                {scorecardData.items.length > 0 ? (
                                    <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                                        {scorecardData.items.map((row, idx) => {
                                            const rowTone =
                                                row.outcome_status === 'hit'
                                                    ? 'border-emerald-500/35 bg-emerald-950/15'
                                                    : row.outcome_status === 'miss'
                                                    ? 'border-rose-500/35 bg-rose-950/15'
                                                    : 'border-white/10 bg-slate-900/50';
                                            return (
                                                <div key={`sc-${row.symbol}-${idx}`} className={`rounded-xl border p-2.5 sm:p-3 space-y-1.5 ${rowTone}`}>
                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <span className={`px-2 py-0.5 rounded-md text-[10.5px] font-black ${
                                                                row.action === 'BUY' || row.action === 'STRONG_BUY'
                                                                    ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/40'
                                                                    : 'bg-zinc-700/60 text-zinc-200 border border-white/15'
                                                            }`}>
                                                                {row.action === 'BUY' || row.action === 'STRONG_BUY' ? '매수 승인' : '보류·경계'} ({row.confidence}%)
                                                            </span>
                                                            <span className="text-xs font-black text-white">{row.name}</span>
                                                            <span className="text-[10.5px] font-mono text-zinc-400">{row.symbol}</span>
                                                            <span className="text-[10px] text-zinc-500">{row.analyzed_at}</span>
                                                        </div>
                                                        <div className="flex items-center gap-2">
                                                            <span className="text-xs font-black text-white">{row.outcome_badge}</span>
                                                            <button
                                                                type="button"
                                                                disabled={loading}
                                                                onClick={() => {
                                                                    setActiveToolTab(null);
                                                                    runAnalysis(`${row.name} (${row.symbol})`);
                                                                }}
                                                                className="px-2 py-0.5 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-100 text-[10.5px] font-bold cursor-pointer"
                                                            >
                                                                🔄 재분석
                                                            </button>
                                                        </div>
                                                    </div>
                                                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                                        <div className="font-mono text-zinc-300">
                                                            심사 당시 <strong className="text-white">{row.review_price_str}</strong> ➔ 현재 <strong className="text-white">{row.live_price_str}</strong>
                                                            <span className={`ml-1.5 font-black ${row.actual_return_pct >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                                                                ({row.actual_return_pct >= 0 ? '+' : ''}{row.actual_return_pct}%)
                                                            </span>
                                                            <span className="text-zinc-500 ml-2">
                                                                1차목표 {row.target_1_str} · 손절 {row.stop_loss_str}
                                                            </span>
                                                        </div>
                                                        <div className="text-zinc-300 font-semibold">{row.easy_note}</div>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                ) : (
                                    <div className="rounded-xl bg-slate-900/70 border border-white/10 p-4 text-center text-xs text-zinc-400">
                                        아직 채점할 과거 13인 심사 히스토리가 없습니다. 종목을 분석하면 자동으로 누적·채점됩니다.
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* 💼 내 관심종목 실시간 보유 손익 보드 & 평단가·주수 즉시 관리 (0원 실시간 계산 + 관심종목 DB 100% 동기화) */}
            {watchlistChips.length > 0 && (
                <div className="rounded-2xl bg-gradient-to-br from-fuchsia-950/25 via-slate-950/90 to-slate-950 border border-fuchsia-400/35 p-3.5 sm:p-4 space-y-3 shadow-xl">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-gradient-to-r from-fuchsia-400 to-pink-300 text-slate-950 font-black text-xs shadow-sm">
                                <Wallet className="w-3.5 h-3.5" />
                                <span>내 관심종목 실시간 손익 · 평단가 관리</span>
                            </span>
                            {watchlistPnlSummary && watchlistPnlSummary.holding_count > 0 ? (
                                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono font-bold">
                                    <span className="px-2 py-0.5 rounded-lg bg-white/5 border border-white/10 text-zinc-200">
                                        보유 <strong className="text-white">{watchlistPnlSummary.holding_count}</strong>/{watchlistPnlSummary.total_count}종목
                                    </span>
                                    <span className={`px-2 py-0.5 rounded-lg border ${
                                        watchlistPnlSummary.today_pnl_krw >= 0
                                            ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                                            : 'bg-rose-500/15 border-rose-400/40 text-rose-300'
                                    }`}>
                                        오늘 {watchlistPnlSummary.today_pnl_krw >= 0 ? '+' : ''}{watchlistPnlSummary.today_pnl_krw.toLocaleString()}원 ({watchlistPnlSummary.today_pnl_pct >= 0 ? '+' : ''}{watchlistPnlSummary.today_pnl_pct}%)
                                    </span>
                                    <span className={`px-2 py-0.5 rounded-lg border ${
                                        watchlistPnlSummary.total_pnl_krw >= 0
                                            ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                                            : 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                                    }`}>
                                        총 손익 {watchlistPnlSummary.total_pnl_krw >= 0 ? '+' : ''}{watchlistPnlSummary.total_pnl_krw.toLocaleString()}원 ({watchlistPnlSummary.total_pnl_pct >= 0 ? '+' : ''}{watchlistPnlSummary.total_pnl_pct}%)
                                    </span>
                                    {watchlistPnlSummary.checked_at && (
                                        <span className="text-[10px] text-zinc-400">({watchlistPnlSummary.checked_at} · 0원)</span>
                                    )}
                                </div>
                            ) : (
                                <span className="text-[11px] font-semibold text-zinc-300">
                                    각 종목의 <strong className="text-fuchsia-300">매수가(평단가) · 보유 주수</strong>를 적어두시면 오늘 손익·누적 손익·13인 보유자 맞춤 처방이 자동으로 열립니다!
                                </span>
                            )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <button
                                type="button"
                                onClick={() => {
                                    const next = !watchlistAutoLive;
                                    setWatchlistAutoLive(next);
                                    if (next) {
                                        setWatchlistCountdownSec(30);
                                        fetchWatchlistPnl(watchlistChips, 0);
                                    }
                                }}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border font-black text-[11px] cursor-pointer transition-all ${
                                    watchlistAutoLive
                                        ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200'
                                        : 'bg-zinc-900 border-white/15 text-zinc-400'
                                }`}
                                title="AI 비용 0원으로 30초마다 내 관심종목 주가·오늘 손익·총 누적 손익을 자동 갱신합니다 (탭 숨기면 자동 일시정지)"
                            >
                                <span className="relative flex h-2 w-2">
                                    {watchlistAutoLive && (
                                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                                    )}
                                    <span className={`relative inline-flex rounded-full h-2 w-2 ${watchlistAutoLive ? 'bg-emerald-400' : 'bg-zinc-500'}`} />
                                </span>
                                <span>
                                    30초 자동 {watchlistAutoLive ? `ON (${watchlistCountdownSec}초)` : 'OFF'}
                                </span>
                            </button>
                            <button
                                type="button"
                                disabled={watchlistPnlLoading}
                                onClick={() => {
                                    setWatchlistCountdownSec(30);
                                    fetchWatchlistPnl(watchlistChips, 0);
                                }}
                                className="px-2.5 py-1 rounded-xl bg-fuchsia-500/15 hover:bg-fuchsia-500/25 border border-fuchsia-400/40 text-fuchsia-200 font-black text-[11px] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                                <RefreshCw className={`w-3 h-3 ${watchlistPnlLoading ? 'animate-spin' : ''}`} />
                                <span>{watchlistPnlLoading ? '갱신 중…' : '지금 갱신'}</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setHoldingBoardCollapsed((p) => !p)}
                                className="px-2.5 py-1 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-300 font-bold text-[11px] cursor-pointer"
                            >
                                {holdingBoardCollapsed ? '▼ 펼치기' : '▲ 접기'}
                            </button>
                        </div>
                    </div>

                    {holdingFeedback && (
                        <div className="rounded-xl bg-emerald-950/50 border border-emerald-400/40 px-3 py-2 text-xs font-bold text-emerald-200 flex items-center justify-between gap-2">
                            <span>{holdingFeedback}</span>
                            <button
                                type="button"
                                onClick={() => setHoldingFeedback('')}
                                className="text-zinc-400 hover:text-white cursor-pointer"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        </div>
                    )}

                    {!holdingBoardCollapsed && (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                            {watchlistChips.map((w, idx) => {
                                const pnl = watchlistPnlMap[w.symbol.toUpperCase()];
                                const isUsItem = pnl?.is_us ?? !/^\d{6}$/.test(w.symbol);
                                const hasHold = w.avgPrice > 0 && w.quantity > 0;
                                const fmtP = (v: number) =>
                                    isUsItem
                                        ? `$${v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                                        : `${Math.round(v).toLocaleString()}원`;
                                const isCurrent = result?.symbol?.toUpperCase() === w.symbol.toUpperCase();
                                return (
                                    <div
                                        key={`hold-${w.symbol}-${idx}`}
                                        className={`rounded-xl border p-3 flex flex-col justify-between gap-2 transition-all ${
                                            hasHold
                                                ? 'bg-black/55 border-fuchsia-400/35'
                                                : 'bg-black/35 border-white/10'
                                        } ${isCurrent ? 'ring-1 ring-cyan-400/60' : ''}`}
                                    >
                                        <div className="space-y-1.5">
                                            <div className="flex items-center justify-between gap-2">
                                                <div className="flex items-center gap-1.5 min-w-0">
                                                    <span className="text-sm font-black text-white truncate">{w.name}</span>
                                                    <span className="font-mono text-[10px] text-zinc-400 shrink-0">{w.symbol}</span>
                                                    {pnl?.market_session === 'AFTER_MARKET' && (
                                                        <span className="px-1.5 py-0.5 rounded bg-indigo-500/20 border border-indigo-400/40 text-indigo-200 text-[9px] font-black shrink-0">
                                                            🌙 애프터
                                                        </span>
                                                    )}
                                                    {pnl?.market_session === 'PRE_MARKET' && (
                                                        <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[9px] font-black shrink-0">
                                                            🌅 프리
                                                        </span>
                                                    )}
                                                </div>
                                                {pnl && pnl.current_price > 0 ? (
                                                    <span className={`font-mono text-xs font-black shrink-0 ${pnl.change_pct >= 0 ? 'text-rose-300' : 'text-sky-300'}`}>
                                                        {fmtP(pnl.current_price)} ({pnl.change_pct >= 0 ? '+' : ''}{pnl.change_pct}%)
                                                    </span>
                                                ) : (
                                                    <span className="text-[10.5px] text-zinc-500 font-mono">시세 확인 중…</span>
                                                )}
                                            </div>

                                            {hasHold ? (
                                                <div className="space-y-1.5">
                                                    <div className="text-[11px] text-zinc-300 font-mono flex items-center justify-between gap-1">
                                                        <span>
                                                            평단 <strong className="text-fuchsia-200">{fmtP(w.avgPrice)}</strong> × <strong className="text-white">{w.quantity}주</strong>
                                                        </span>
                                                        {pnl?.has_position && (
                                                            <span className="text-[10.5px] text-zinc-400">
                                                                평가 {pnl.eval_value_krw.toLocaleString()}원
                                                            </span>
                                                        )}
                                                    </div>
                                                    {pnl?.has_position ? (
                                                        <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px]">
                                                            <div className={`rounded-lg px-2 py-1 border ${
                                                                pnl.today_pnl_krw >= 0
                                                                    ? 'bg-emerald-950/35 border-emerald-500/30 text-emerald-300'
                                                                    : 'bg-rose-950/35 border-rose-500/30 text-rose-300'
                                                            }`}>
                                                                <div className="text-[9.5px] text-zinc-400">오늘 하루 손익</div>
                                                                <div className="font-black truncate">
                                                                    {pnl.today_pnl_krw >= 0 ? '+' : ''}{pnl.today_pnl_krw.toLocaleString()}원
                                                                </div>
                                                            </div>
                                                            <div className={`rounded-lg px-2 py-1 border ${
                                                                pnl.total_pnl_krw >= 0
                                                                    ? 'bg-emerald-950/45 border-emerald-400/40 text-emerald-200'
                                                                    : 'bg-rose-950/45 border-rose-400/40 text-rose-200'
                                                            }`}>
                                                                <div className="text-[9.5px] text-zinc-400">총 누적 손익</div>
                                                                <div className="font-black truncate">
                                                                    {pnl.total_pnl_krw >= 0 ? '+' : ''}{pnl.total_pnl_krw.toLocaleString()}원 ({pnl.total_pnl_pct >= 0 ? '+' : ''}{pnl.total_pnl_pct}%)
                                                                </div>
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <div className="text-[11px] text-zinc-400">
                                                            {watchlistPnlError ? '일시 지연 · 상단 [손익 갱신] 클릭' : '실시간 손익 계산 중…'}
                                                        </div>
                                                    )}
                                                </div>
                                            ) : (
                                                <div className="rounded-lg bg-white/[0.03] border border-dashed border-white/15 px-2.5 py-2 text-[11px] text-zinc-400 break-keep">
                                                    아직 <strong className="text-zinc-200">얼마에 몇 주 샀는지</strong> 기록이 없습니다. 입력하시면 오늘 손익과 13인 보유자 맞춤 전략이 열립니다!
                                                </div>
                                            )}
                                        </div>

                                        <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    openHoldingEditor({
                                                        symbol: w.symbol,
                                                        rawSymbol: w.rawSymbol,
                                                        name: w.name,
                                                        avgPrice: w.avgPrice,
                                                        quantity: w.quantity,
                                                        isUs: isUsItem,
                                                    })
                                                }
                                                className="py-1.5 px-2 rounded-lg bg-white/5 hover:bg-white/15 border border-white/15 text-zinc-200 font-bold text-[11px] inline-flex items-center justify-center gap-1 cursor-pointer"
                                            >
                                                {hasHold ? <Pencil className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                                                <span>{hasHold ? '평단·주수 수정' : '매수가·주수 입력'}</span>
                                            </button>
                                            <button
                                                type="button"
                                                disabled={loading}
                                                onClick={() =>
                                                    runAnalysis(
                                                        `${w.name} (${w.symbol})`,
                                                        false,
                                                        hasHold ? { avgPrice: w.avgPrice, quantity: w.quantity, source: 'WATCHLIST' } : undefined
                                                    )
                                                }
                                                className="py-1.5 px-2 rounded-lg bg-indigo-500/25 hover:bg-indigo-500/40 border border-indigo-400/50 text-indigo-100 font-black text-[11px] inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                                            >
                                                <span>{hasHold ? '🏛️ 13인 보유분석' : '🏛️ 13인 정밀분석'}</span>
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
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
                                ? `매일 08:40·12:15 자동 갱신 · 오늘 급등 테마·집무실·사령부·관심종목 ${top3Meta.scannedCount}개 후보 중 엄선`
                                : '매일 08:40·12:15 자동 갱신 · 오늘 급등 테마·집무실·사령부 후보에서 13인 AI가 최상위 3종목을 선별합니다'}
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
                    const sName = result.name;
                    const cleanLine = (txt?: string, maxLen = 78) => {
                        const t = String(txt || '').replace(/\s+/g, ' ').trim();
                        if (!t) return '';
                        return t.length > maxLen ? `${t.slice(0, maxLen - 1)}…` : t;
                    };

                    // 1) 애널리스트 4인 보고 대화체
                    const analystPrefixes: Record<string, string> = {
                        chart_analyst: `${sName} 차트 브리핑드립니다.`,
                        sentiment_analyst: `수급 쪽 확인해 봤는데요,`,
                        news_analyst: `방금 뜬 실시간 기사 보고드립니다!`,
                        fundamental_analyst: `재무·밸류 기준으로 말씀드리면,`,
                    };
                    (result.analysts || []).forEach((an) => {
                        const stTxt = an.stance === 'BULL' ? '🟢 긍정' : an.stance === 'BEAR' ? '🔴 주의' : '🟡 중립';
                        const pref = analystPrefixes[an.id] || `${sName} 분석 보고드립니다.`;
                        list.push({
                            id: an.id,
                            name: an.name,
                            role: an.role,
                            icon: an.icon,
                            stage: 1,
                            badge: `${stTxt} ${an.score}점`,
                            speech: `${pref} ${cleanLine(an.summary, 68)}`,
                            tone: an.stance === 'BULL' ? 'bull' : an.stance === 'BEAR' ? 'bear' : 'neutral',
                        });
                    });

                    // 2) 매수파 vs 매도파 끝장토론 & 팀장 정리
                    if (result.debate?.bull) {
                        const bullPt = cleanLine(result.debate.bull.points?.[0], 68);
                        list.push({
                            id: 'bull_researcher',
                            name: result.debate.bull.name,
                            role: result.debate.bull.role,
                            icon: result.debate.bull.icon,
                            stage: 2,
                            badge: '🐂 매수 찬성!',
                            speech: bullPt ? `저는 ${sName} 매수 찬성입니다! ${bullPt}` : `${sName} 상승 여력이 충분해 매수 기회로 봅니다!`,
                            tone: 'bull',
                        });
                    }
                    if (result.debate?.bear) {
                        const bearPt = cleanLine(result.debate.bear.points?.[0], 68);
                        list.push({
                            id: 'bear_researcher',
                            name: result.debate.bear.name,
                            role: result.debate.bear.role,
                            icon: result.debate.bear.icon,
                            stage: 2,
                            badge: '🐻 리스크 경계!',
                            speech: bearPt ? `잠깐만요, 리스크도 짚고 가야죠! ${bearPt}` : `${sName} 단기 변동성 위험을 먼저 체크해야 합니다!`,
                            tone: 'bear',
                        });
                    }
                    if (result.debate?.manager) {
                        const w = result.debate.manager.winner;
                        list.push({
                            id: 'research_manager',
                            name: result.debate.manager.name,
                            role: result.debate.manager.role,
                            icon: result.debate.manager.icon,
                            stage: 2,
                            badge: w === 'BULL' ? '🐂 매수파 승리!' : w === 'BEAR' ? '🐻 매도파 승리!' : '⚖️ 팽팽(관망)',
                            speech: `양측 의견 잘 들었습니다. ${cleanLine(result.debate.manager.verdict, 68)}`,
                            tone: w === 'BULL' ? 'bull' : w === 'BEAR' ? 'bear' : 'neutral',
                        });
                    }

                    // 3) 트레이더 타점 제안 & 리스크 위원회 3인 심사
                    if (result.trader) {
                        list.push({
                            id: 'trader',
                            name: result.trader.name,
                            role: result.trader.role,
                            icon: result.trader.icon,
                            stage: 3,
                            badge: `진입 ${result.trade_plan.entry_str}`,
                            speech: `실전 매매안 올립니다! 진입 ${result.trade_plan.entry_str}, 1차 익절 ${result.trade_plan.target_1_str}, 손절 ${result.trade_plan.stop_loss_str} (손익비 1:${result.trade_plan.risk_reward_ratio}) 제안드립니다.`,
                            tone: 'neutral',
                        });
                    }
                    (result.risk_committee || []).forEach((rc) => {
                        const vLabel = rc.vote === 'APPROVE' ? '승인 의견입니다.' : rc.vote === 'REJECT' ? '보수적으로 반대합니다.' : '분할 접근이 안전합니다.';
                        list.push({
                            id: rc.id,
                            name: rc.name,
                            role: rc.role,
                            icon: rc.icon,
                            stage: 3,
                            badge: rc.vote === 'APPROVE' ? '✅ 승인' : rc.vote === 'REJECT' ? '⛔ 반대' : '⚠️ 신중',
                            speech: `${vLabel} ${cleanLine(rc.comment, 65)}`,
                            tone: rc.vote === 'APPROVE' ? 'bull' : rc.vote === 'REJECT' ? 'bear' : 'neutral',
                        });
                    });

                    // 4) PM 최종 결재 & 집행봇 복명
                    if (result.pm) {
                        list.push({
                            id: 'portfolio_manager',
                            name: result.pm.name,
                            role: result.pm.role,
                            icon: result.pm.icon,
                            stage: 4,
                            badge: `${result.pm.decision_badge} (${result.pm.confidence}점)`,
                            speech: `최종 결재 내리겠습니다! ${cleanLine(result.pm.final_reason, 72)}`,
                            tone: result.pm.decision === 'BUY' ? 'bull' : result.pm.decision === 'SELL' ? 'bear' : 'neutral',
                        });
                    }
                    list.push({
                        id: 'execution_engine',
                        name: '집행봇',
                        role: '자동매매',
                        icon: '🤖',
                        stage: 4,
                        badge: result.pm?.decision === 'BUY' ? '⚡ 매수 준비' : '🛡️ 안전 대기',
                        speech:
                            result.pm?.decision === 'BUY'
                                ? `네 PM실장님! ${sName} 진입가 ${result.trade_plan.entry_str}·손절선 ${result.trade_plan.stop_loss_str} 감시하며 자동매매 투입 준비 완료했습니다!`
                                : `알겠습니다 실장님! ${sName} 손절 방어선(${result.trade_plan.stop_loss_str}) 이탈 여부 실시간 감시하며 안전 대기하겠습니다!`,
                        tone: result.pm?.decision === 'BUY' ? 'bull' : 'neutral',
                    });

                    return list;
                })()}
                consoleLogs={(() => {
                    if (!result) return [] as OfficeConsoleLog[];
                    const logs: OfficeConsoleLog[] = [...liveActivityLogs];
                    if (result.user_position?.has_position) {
                        const up = result.user_position;
                        const pnlSign = up.total_pnl_krw >= 0 ? '+' : '';
                        const daySign = up.today_pnl_krw >= 0 ? '+' : '';
                        logs.push({
                            category: 'all',
                            title: `💼 내 보유 손익 (${up.avg_price_str} × ${up.quantity}주 · 총 ${pnlSign}${up.total_pnl_krw.toLocaleString()}원 / 오늘 ${daySign}${up.today_pnl_krw.toLocaleString()}원)`,
                            body: up.holder_verdict || up.holder_badge || '',
                            tone: up.total_pnl_krw >= 0 ? 'bull' : 'gold',
                        });
                    }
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

            {/* 메인 결과 보드: [상단] 내 보유 실시간 손익 & 13인 보유자 맞춤 처방 | [좌] 차트 | [우] PM 최종 결재 */}
            {result && (
                <div className="space-y-4">
                    {/* 💼 현재 분석 종목의 내 보유 실시간 손익 & 13인 보유자 맞춤 처방 카드 */}
                    {result.user_position?.has_position ? (
                        <div className="rounded-2xl bg-gradient-to-r from-fuchsia-950/40 via-slate-950/95 to-indigo-950/35 border-2 border-fuchsia-400/50 p-4 space-y-3 shadow-xl">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-fuchsia-400 text-slate-950 font-black text-xs">
                                        <Wallet className="w-3.5 h-3.5" />
                                        <span>대표님 실제 보유 분석 · {result.user_position.source_label || '내 관심종목 보유'}</span>
                                    </span>
                                    {result.user_position.holder_badge && (
                                        <span className={`px-2.5 py-1 rounded-xl border text-xs font-black ${
                                            result.user_position.holder_tone === 'win' || result.user_position.holder_tone === 'bull'
                                                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                                                : result.user_position.holder_tone === 'danger'
                                                ? 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                                                : result.user_position.holder_tone === 'purple'
                                                ? 'bg-purple-500/20 border-purple-400/50 text-purple-200'
                                                : 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                                        }`}>
                                            {result.user_position.holder_badge}
                                        </span>
                                    )}
                                </div>
                                <button
                                    type="button"
                                    onClick={() =>
                                        openHoldingEditor({
                                            symbol: result.symbol,
                                            name: result.name,
                                            avgPrice: result.user_position?.avg_price,
                                            quantity: result.user_position?.quantity,
                                            isUs: result.is_us,
                                        })
                                    }
                                    className="px-2.5 py-1 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-zinc-100 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                                >
                                    <Pencil className="w-3 h-3" />
                                    <span>내 평단·주수 수정</span>
                                </button>
                            </div>

                            {/* 4칸 실시간 손익 전광판 */}
                            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 font-mono">
                                <div className="rounded-xl bg-black/55 border border-fuchsia-400/30 p-2.5">
                                    <div className="text-[10.5px] font-sans font-bold text-fuchsia-300">📍 내 평단가 · 보유 주수</div>
                                    <div className="text-sm sm:text-base font-black text-white mt-0.5">
                                        {result.user_position.avg_price_str} × {result.user_position.quantity}주
                                    </div>
                                    <div className="text-[10.5px] text-zinc-400">
                                        총 매입원금 {result.user_position.cost_basis_krw.toLocaleString()}원
                                    </div>
                                </div>

                                <div className="rounded-xl bg-black/55 border border-white/15 p-2.5">
                                    <div className="text-[10.5px] font-sans font-bold text-cyan-300">💰 현재 평가금액</div>
                                    <div className="text-sm sm:text-base font-black text-white mt-0.5">
                                        {result.user_position.eval_value_krw.toLocaleString()}원
                                    </div>
                                    <div className="text-[10.5px] text-zinc-400">
                                        현재가 {result.is_us ? `$${result.tech.price.toFixed(2)}` : `${Math.round(result.tech.price).toLocaleString()}원`} 기준
                                    </div>
                                </div>

                                <div className={`rounded-xl border p-2.5 ${
                                    result.user_position.today_pnl_krw >= 0
                                        ? 'bg-emerald-950/35 border-emerald-400/40'
                                        : 'bg-rose-950/35 border-rose-400/40'
                                }`}>
                                    <div className="text-[10.5px] font-sans font-bold text-zinc-300">📆 오늘 하루 손익 (실시간)</div>
                                    <div className={`text-sm sm:text-base font-black mt-0.5 ${
                                        result.user_position.today_pnl_krw >= 0 ? 'text-emerald-300' : 'text-rose-300'
                                    }`}>
                                        {result.user_position.today_pnl_krw >= 0 ? '+' : ''}
                                        {result.user_position.today_pnl_krw.toLocaleString()}원
                                    </div>
                                    <div className={`text-[10.5px] font-bold ${
                                        result.user_position.today_pnl_pct >= 0 ? 'text-emerald-200/80' : 'text-rose-200/80'
                                    }`}>
                                        전일 대비 {result.user_position.today_pnl_pct >= 0 ? '+' : ''}{result.user_position.today_pnl_pct}%
                                    </div>
                                </div>

                                <div className={`rounded-xl border p-2.5 ${
                                    result.user_position.total_pnl_krw >= 0
                                        ? 'bg-emerald-950/45 border-emerald-400/55'
                                        : 'bg-rose-950/45 border-rose-400/55'
                                }`}>
                                    <div className="text-[10.5px] font-sans font-bold text-zinc-200">📊 총 누적 손익 (수익률)</div>
                                    <div className={`text-sm sm:text-base font-black mt-0.5 ${
                                        result.user_position.total_pnl_krw >= 0 ? 'text-emerald-300' : 'text-rose-300'
                                    }`}>
                                        {result.user_position.total_pnl_krw >= 0 ? '+' : ''}
                                        {result.user_position.total_pnl_krw.toLocaleString()}원
                                    </div>
                                    <div className={`text-[10.5px] font-black ${
                                        result.user_position.total_pnl_pct >= 0 ? 'text-emerald-200' : 'text-rose-200'
                                    }`}>
                                        {result.user_position.total_pnl_pct >= 0 ? '+' : ''}{result.user_position.total_pnl_pct}%
                                        {result.user_position.to_breakeven_pct && result.user_position.to_breakeven_pct > 0
                                            ? ` (본전까지 +${result.user_position.to_breakeven_pct}%)`
                                            : ''}
                                    </div>
                                </div>
                            </div>

                            {/* 13인 AI 보유자 맞춤 처방 + 목표/손절 도달 시 예상 내 손익 */}
                            {result.user_position.holder_verdict && (
                                <div className="rounded-xl bg-black/55 border border-fuchsia-400/35 px-3.5 py-2.5 text-xs sm:text-[13px] font-semibold text-zinc-100 leading-relaxed break-keep">
                                    <span className="font-black text-fuchsia-300 mr-1.5">🏛️ 13인 보유자 맞춤 처방:</span>
                                    {result.user_position.holder_verdict}
                                </div>
                            )}

                            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                                <span className="text-zinc-400 font-sans font-bold">내 보유 {result.user_position.quantity}주 기준 시뮬레이션:</span>
                                {typeof result.user_position.at_target1_pnl_krw === 'number' && (
                                    <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 font-bold">
                                        🎯 1차익절 도달 시 {result.user_position.at_target1_pnl_krw >= 0 ? '+' : ''}{result.user_position.at_target1_pnl_krw.toLocaleString()}원
                                    </span>
                                )}
                                {typeof result.user_position.at_target_pnl_krw === 'number' && (
                                    <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 border border-amber-400/35 text-amber-300 font-bold">
                                        🏆 최종목표 도달 시 {result.user_position.at_target_pnl_krw >= 0 ? '+' : ''}{result.user_position.at_target_pnl_krw.toLocaleString()}원
                                    </span>
                                )}
                                {typeof result.user_position.at_stop_pnl_krw === 'number' && (
                                    <span className="px-2 py-0.5 rounded-lg bg-rose-500/15 border border-rose-400/35 text-rose-300 font-bold">
                                        🛡️ 손절선 도달 시 {result.user_position.at_stop_pnl_krw >= 0 ? '+' : ''}{result.user_position.at_stop_pnl_krw.toLocaleString()}원
                                    </span>
                                )}
                            </div>

                            {/* 💎 보유자 전용 5대 심층 전략 브리핑 (위치 게이지 · 물타기 시뮬레이터 · 평단 기준 익절표 · 50일선 비교 · 세후 실수령/배당) */}
                            {(() => {
                                const up = result.user_position;
                                const isUs = Boolean(up.is_us || result.is_us);
                                const fx = Number(up.fx_rate || (isUs ? 1355 : 1));
                                const avgP = Number(up.avg_price || 0);
                                const curP = Number(up.current_price || result.tech?.price || 0);
                                const qty = Number(up.quantity || 0);
                                const slP = Number(result.trade_plan?.stop_loss_price || 0);
                                const tpP = Number(result.trade_plan?.target_price || 0);
                                const ma50 = Number(result.tech?.ma50 || result.tech?.ma60 || 0);
                                const divYield = Number(result.intelligence?.events_dart?.dividend_yield_pct || 0);

                                if (avgP <= 0 || curP <= 0 || qty <= 0) return null;

                                const fmtP = (v: number) =>
                                    isUs ? `$${v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : `${Math.round(v).toLocaleString()}원`;

                                // 1) 시각적 위치 게이지 범위 계산
                                const pts = [slP, curP, avgP, tpP].filter((x) => x > 0);
                                const minV = Math.min(...pts) * 0.985;
                                const maxV = Math.max(...pts) * 1.015;
                                const span = Math.max(1e-6, maxV - minV);
                                const pctOf = (v: number) => Math.max(2, Math.min(98, ((v - minV) / span) * 100));
                                const stopDistPct = slP > 0 ? Number((((slP - curP) / curP) * 100).toFixed(2)) : null;

                                // 2) 물타기 / 추가매수 시뮬레이션 (+5만원, +10만원, 1:1 동일 주수)
                                const unitKrw = curP * fx;
                                const rawScenarios = [
                                    { label: '+5만원 추매', addQty: unitKrw > 0 ? Math.max(1, Math.floor(50000 / unitKrw)) : 0 },
                                    { label: '+10만원 추매', addQty: unitKrw > 0 ? Math.max(1, Math.floor(100000 / unitKrw)) : 0 },
                                    { label: `1:1 동일 (${qty}주)`, addQty: qty },
                                ].filter((s) => s.addQty > 0);

                                const simRows = rawScenarios.map((s) => {
                                    const newQty = qty + s.addQty;
                                    const newAvg = (avgP * qty + curP * s.addQty) / newQty;
                                    const needPct = newAvg > curP ? Number((((newAvg - curP) / curP) * 100).toFixed(2)) : 0;
                                    const addKrw = Math.round(s.addQty * unitKrw);
                                    return {
                                        label: s.label,
                                        addQty: s.addQty,
                                        addKrw,
                                        newQty,
                                        newAvg,
                                        needPct,
                                    };
                                });

                                // 3) 내 평단 기준 맞춤 익절가표
                                const exitTargets = [
                                    { label: '본전(0%)', mult: 1.0 },
                                    { label: '+5% 익절', mult: 1.05 },
                                    { label: '+10% 익절', mult: 1.1 },
                                    { label: '+20% 익절', mult: 1.2 },
                                ].map((t) => {
                                    const targetP = avgP * t.mult;
                                    const profitKrw = Math.round((targetP - avgP) * qty * fx);
                                    const fromCurPct = Number((((targetP - curP) / curP) * 100).toFixed(1));
                                    return { ...t, targetP, profitKrw, fromCurPct };
                                });

                                // 4) 내 평단 vs 50일 큰손선 비교 (초보자 1줄 쉬운 번역)
                                const avgVsMa50Pct = ma50 > 0 ? Number((((avgP - ma50) / ma50) * 100).toFixed(2)) : null;
                                const toBreakevenWon = Math.round((avgP - curP) * fx);
                                const toBreakevenPct = curP < avgP ? Number((((avgP - curP) / curP) * 100).toFixed(1)) : 0;
                                const toStopWon = slP > 0 ? Math.round((curP - slP) * fx) : 0;
                                const toTargetPct = tpP > 0 ? Number((((tpP - curP) / curP) * 100).toFixed(1)) : null;

                                const easyPositionSentence = (() => {
                                    const parts: string[] = [];
                                    if (slP > 0 && stopDistPct !== null) {
                                        if (curP <= slP) {
                                            parts.push(`지금 주가(${fmtP(curP)})가 손절선(${fmtP(slP)}) 아래로 내려온 경계 구간이에요`);
                                        } else {
                                            parts.push(`손절선(${fmtP(slP)})까지 ${Math.abs(stopDistPct)}% 여유가 남아있어요`);
                                        }
                                    }
                                    if (curP < avgP) {
                                        parts.push(`본전(${fmtP(avgP)})까지는 +${toBreakevenPct}% 더 오르면 돼요`);
                                    } else {
                                        parts.push(`이미 내 매수가(${fmtP(avgP)})보다 위에서 수익 중이에요!`);
                                    }
                                    if (avgVsMa50Pct !== null) {
                                        if (avgVsMa50Pct > 5) {
                                            parts.push(`내 매수가는 기관 50일 평균선보다 +${avgVsMa50Pct}% 다소 높은 자리예요`);
                                        } else if (avgVsMa50Pct < -3) {
                                            parts.push(`내 매수가는 기관 50일 평균선보다 ${avgVsMa50Pct}% 싸게 잘 잡은 자리예요`);
                                        } else {
                                            parts.push(`내 매수가는 기관 50일 평균선과 비슷한 무난한 자리예요`);
                                        }
                                    }
                                    return parts.join(' · ') + '.';
                                })();

                                // 5) 수수료·세금 제외 실제 통장 순손익 & 예상 연간 배당금
                                const evalKrw = Number(up.eval_value_krw || Math.round(curP * qty * fx));
                                const costKrw = Number(up.cost_basis_krw || Math.round(avgP * qty * fx));
                                const feeRate = isUs ? 0.0025 : 0.002;
                                const estFeeKrw = Math.round(evalKrw * feeRate);
                                const netPnlKrw = evalKrw - costKrw - estFeeKrw;
                                const estAnnualDivKrw = divYield > 0 ? Math.round((evalKrw * divYield) / 100) : 0;

                                const slPctPos = slP > 0 ? pctOf(slP) : 0;
                                const avgPctPos = pctOf(avgP);
                                const curPctPos = pctOf(curP);
                                const tpPctPos = tpP > 0 ? pctOf(tpP) : 98;

                                return (
                                    <div className="pt-2.5 border-t border-fuchsia-400/25 space-y-2.5">
                                        {/* ① 초보자 3초 이해! 내 주가 위치 지도 (3색 구간 막대 + 4단계 설명 카드 + 쉬운 1줄 해석) */}
                                        <div className="rounded-xl bg-black/50 border border-white/10 p-3.5 space-y-3">
                                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                                                <span className="text-xs font-black text-fuchsia-300">
                                                    📍 지금 내 주식은 어디쯤 있을까? (손절 ➔ 현재가 ➔ 본전 ➔ 목표)
                                                </span>
                                                <span className="text-[10.5px] font-bold text-zinc-400">
                                                    왼쪽일수록 위험 · 오른쪽으로 갈수록 수익!
                                                </span>
                                            </div>

                                            {/* 3색 구간 직관 게이지 바 */}
                                            <div className="pt-5 pb-1">
                                                <div className="relative h-3.5 rounded-full bg-slate-800 border border-white/15 overflow-visible">
                                                    {/* 위험 구간 (0 ~ 손절) */}
                                                    {slP > 0 && (
                                                        <div
                                                            className="absolute inset-y-0 left-0 rounded-l-full bg-rose-500/45"
                                                            style={{ width: `${slPctPos}%` }}
                                                        />
                                                    )}
                                                    {/* 본전 회복 구간 (손절 ~ 내 평단) */}
                                                    <div
                                                        className="absolute inset-y-0 bg-fuchsia-500/35"
                                                        style={{
                                                            left: `${slPctPos}%`,
                                                            width: `${Math.max(0, avgPctPos - slPctPos)}%`,
                                                        }}
                                                    />
                                                    {/* 수익 구간 (내 평단 ~ 끝) */}
                                                    <div
                                                        className="absolute inset-y-0 right-0 rounded-r-full bg-emerald-500/40"
                                                        style={{ left: `${avgPctPos}%` }}
                                                    />

                                                    {/* 손절·내평단·목표 마커 */}
                                                    {slP > 0 && (
                                                        <div
                                                            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-4 rounded-sm bg-rose-400 border border-slate-950"
                                                            style={{ left: `${slPctPos}%` }}
                                                            title={`손절선 ${fmtP(slP)}`}
                                                        />
                                                    )}
                                                    <div
                                                        className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-4 rounded-sm bg-fuchsia-300 border border-slate-950"
                                                        style={{ left: `${avgPctPos}%` }}
                                                        title={`내 매수가(본전) ${fmtP(avgP)}`}
                                                    />
                                                    {tpP > 0 && (
                                                        <div
                                                            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-4 rounded-sm bg-amber-300 border border-slate-950"
                                                            style={{ left: `${tpPctPos}%` }}
                                                            title={`AI 최종목표 ${fmtP(tpP)}`}
                                                        />
                                                    )}

                                                    {/* 현재가 말풍선 핀 ('▼ 지금 여기') */}
                                                    <div
                                                        className="absolute -top-6 -translate-x-1/2 flex flex-col items-center pointer-events-none"
                                                        style={{ left: `${curPctPos}%` }}
                                                    >
                                                        <span className="px-1.5 py-0.2 rounded bg-cyan-400 text-slate-950 text-[9.5px] font-black whitespace-nowrap shadow">
                                                            지금 여기
                                                        </span>
                                                        <div className="w-0 h-0 border-l-[4px] border-r-[4px] border-t-[5px] border-l-transparent border-r-transparent border-t-cyan-400" />
                                                    </div>
                                                    <div
                                                        className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-4 h-4 rounded-full bg-cyan-400 border-2 border-white shadow-md"
                                                        style={{ left: `${curPctPos}%` }}
                                                    />
                                                </div>
                                            </div>

                                            {/* 4칸 초보자 맞춤 설명 카드 */}
                                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                                                <div className="rounded-lg bg-rose-950/30 border border-rose-500/30 px-2.5 py-2">
                                                    <div className="text-[10px] font-black text-rose-300">① 🔴 손절 안전선</div>
                                                    <div className="font-mono font-black text-white mt-0.5">{slP > 0 ? fmtP(slP) : '-'}</div>
                                                    <div className="text-[10px] text-zinc-400 mt-0.5">
                                                        {stopDistPct !== null
                                                            ? curP > slP
                                                                ? `지금보다 ${stopDistPct}% 여유`
                                                                : '🚨 손절선 이탈 주의'
                                                            : '방어 기준'}
                                                    </div>
                                                </div>
                                                <div className="rounded-lg bg-cyan-950/35 border border-cyan-400/45 px-2.5 py-2">
                                                    <div className="text-[10px] font-black text-cyan-300">② 🔵 지금 주가</div>
                                                    <div className="font-mono font-black text-cyan-100 mt-0.5">{fmtP(curP)}</div>
                                                    <div className="text-[10px] text-zinc-300 mt-0.5">
                                                        {curP < avgP
                                                            ? `본전까지 ${Math.abs(toBreakevenWon).toLocaleString()}원 남음`
                                                            : `손절선 위 +${Math.abs(toStopWon).toLocaleString()}원`}
                                                    </div>
                                                </div>
                                                <div className="rounded-lg bg-fuchsia-950/30 border border-fuchsia-400/35 px-2.5 py-2">
                                                    <div className="text-[10px] font-black text-fuchsia-300">③ 🟣 내 매수가 (본전)</div>
                                                    <div className="font-mono font-black text-white mt-0.5">{fmtP(avgP)}</div>
                                                    <div className="text-[10px] text-zinc-400 mt-0.5">
                                                        {curP < avgP ? `+${toBreakevenPct}% 오르면 본전` : '✅ 이미 본전 돌파!'}
                                                    </div>
                                                </div>
                                                <div className="rounded-lg bg-amber-950/30 border border-amber-400/35 px-2.5 py-2">
                                                    <div className="text-[10px] font-black text-amber-300">④ 🟡 AI 최종목표</div>
                                                    <div className="font-mono font-black text-white mt-0.5">{tpP > 0 ? fmtP(tpP) : '-'}</div>
                                                    <div className="text-[10px] text-zinc-400 mt-0.5">
                                                        {toTargetPct !== null ? `지금보다 +${toTargetPct}% 상승` : '목표 수익 구간'}
                                                    </div>
                                                </div>
                                            </div>

                                            {/* 초보자 3초 쉬운 1줄 해석 */}
                                            <div className="rounded-lg bg-indigo-950/40 border border-indigo-400/30 px-3 py-2 text-[11.5px] font-bold text-indigo-100 leading-relaxed break-keep">
                                                💡 <span className="text-amber-300">3초 쉬운 해석:</span> {easyPositionSentence}
                                            </div>
                                        </div>

                                        {/* ② 물타기(추가매수) 시뮬레이터 + ③ 평단 기준 맞춤 익절표 (2단 그리드) */}
                                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
                                            {/* 물타기 / 추가매수 평단가 자동 시뮬레이터 */}
                                            <div className="rounded-xl bg-black/45 border border-cyan-400/25 p-3 space-y-2">
                                                <div className="flex items-center justify-between gap-1">
                                                    <span className="text-[11px] font-black text-cyan-300">
                                                        {curP < avgP ? '💧 지금 가격 물타기 시뮬레이터 (평단 낮추기)' : '📈 지금 가격 추가매수(불타기) 시뮬레이터'}
                                                    </span>
                                                    <span className="text-[10px] font-mono text-zinc-400">현재가 {fmtP(curP)} 기준</span>
                                                </div>
                                                <div className="space-y-1.5">
                                                    {simRows.map((row, idx) => (
                                                        <div key={idx} className="flex flex-wrap items-center justify-between gap-1 rounded-lg bg-white/[0.04] border border-white/10 px-2.5 py-1.5 text-[11px] font-mono">
                                                            <span className="font-sans font-bold text-zinc-200">
                                                                {row.label} <span className="text-zinc-400 font-mono">(+{row.addQty}주 · {row.addKrw.toLocaleString()}원)</span>
                                                            </span>
                                                            <span className="text-cyan-200 font-black">
                                                                신평단 {fmtP(row.newAvg)}
                                                                {curP < avgP && (
                                                                    <span className="ml-1.5 text-emerald-300 font-bold">
                                                                        (본전 +{row.needPct}%)
                                                                    </span>
                                                                )}
                                                            </span>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>

                                            {/* 내 평단 기준 맞춤 탈출·익절가표 + 세후 실수령/배당 */}
                                            <div className="rounded-xl bg-black/45 border border-emerald-400/25 p-3 space-y-2">
                                                <span className="text-[11px] font-black text-emerald-300 block">
                                                    🎯 내 평단({fmtP(avgP)}) 기준 맞춤 탈출·익절 가격표
                                                </span>
                                                <div className="grid grid-cols-2 gap-1.5 text-[10.5px] font-mono">
                                                    {exitTargets.map((t, idx) => (
                                                        <div key={idx} className="rounded-lg bg-white/[0.04] border border-white/10 px-2 py-1.5">
                                                            <div className="flex items-center justify-between">
                                                                <span className="font-sans font-bold text-zinc-300">{t.label}</span>
                                                                <span className="text-zinc-400">({t.fromCurPct >= 0 ? `+${t.fromCurPct}%` : `${t.fromCurPct}%`})</span>
                                                            </div>
                                                            <div className="font-black text-white mt-0.5">
                                                                {fmtP(t.targetP)}{' '}
                                                                <span className={t.profitKrw > 0 ? 'text-emerald-300' : 'text-zinc-400'}>
                                                                    {t.profitKrw > 0 ? `+${t.profitKrw.toLocaleString()}원` : '본전'}
                                                                </span>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                                {/* ⑤ 세후 실수령 순손익 & 예상 연간 배당금 */}
                                                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-white/10 text-[10.5px] font-mono">
                                                    <span className="text-zinc-300">
                                                        🧾 수수료·세금({isUs ? '0.25%' : '0.2%'}) 제외 실수령:{' '}
                                                        <b className={netPnlKrw >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                                                            {netPnlKrw >= 0 ? `+${netPnlKrw.toLocaleString()}원` : `${netPnlKrw.toLocaleString()}원`}
                                                        </b>
                                                    </span>
                                                    {estAnnualDivKrw > 0 && (
                                                        <span className="text-amber-300 font-bold">
                                                            💰 보유 {qty}주 예상 연배당 약 {estAnnualDivKrw.toLocaleString()}원 ({divYield}%)
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })()}
                        </div>
                    ) : (
                        <div className="rounded-xl bg-fuchsia-950/20 border border-dashed border-fuchsia-400/40 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="text-zinc-200 break-keep">
                                <span className="font-black text-fuchsia-300 mr-1.5">💼 [{result.name}] 실제 보유 중이신가요?</span>
                                <span>내 평단가와 보유 주수를 적어두시면 <strong>오늘 하루 손익 · 총 누적 손익 · 차트 내 평단가선 · 13인 보유자 맞춤 처방</strong>까지 바로 계산해 드립니다.</span>
                            </div>
                            <button
                                type="button"
                                onClick={() =>
                                    openHoldingEditor({
                                        symbol: result.symbol,
                                        name: result.name,
                                        isUs: result.is_us,
                                    })
                                }
                                className="px-3 py-1.5 rounded-xl bg-fuchsia-500 hover:bg-fuchsia-400 text-slate-950 font-black text-xs inline-flex items-center gap-1 cursor-pointer shrink-0"
                            >
                                <Plus className="w-3.5 h-3.5" />
                                <span>내 매수가·주수 입력</span>
                            </button>
                        </div>
                    )}

                    <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5 items-stretch">
                        {/* 좌측 8칸: 실시간 주가 차트 + 가격선 오버레이 (시원하게 확대!) */}
                        <div className="xl:col-span-8 space-y-2">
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
                                userPosition={result.user_position}
                            />
                        </div>

                        {/* 우측 4칸: PM 최종 결재서 + 10만원 플랜 + 1클릭 자동매매 등록 */}
                        <div className={`xl:col-span-4 rounded-2xl border-2 bg-gradient-to-br p-4 flex flex-col justify-between space-y-3 shadow-xl ${pmTheme}`}>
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

                    {/* 📡 5대 실시간 인텔리전스 보드 (수급 · 공시/배당 · 업종 밸류/경쟁사 · 체결강도 · 미국 나비효과) */}
                    {result.intelligence && (() => {
                        const intel = result.intelligence;
                        const flow = intel.investor_flow;
                        const ev = intel.events_dart;
                        const val = intel.valuation;
                        const ob = intel.orderbook;
                        const us = intel.us_butterfly;
                        const buyPct = Math.max(5, Math.min(95, Number(ob?.buy_power_pct ?? 50)));
                        const sellPct = Math.round((100 - buyPct) * 10) / 10;

                        return (
                            <div className="rounded-2xl bg-gradient-to-br from-slate-950 via-indigo-950/25 to-slate-950 border border-cyan-400/30 p-3.5 sm:p-4 space-y-3 shadow-xl">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                        <span className="px-2.5 py-0.5 rounded-lg bg-gradient-to-r from-cyan-400 to-indigo-400 text-slate-950 text-[11px] font-black">
                                            📡 5대 실시간 심층 인텔리전스
                                        </span>
                                        <span className="text-xs font-bold text-zinc-300">
                                            외인·기관 수급 · D-Day/DART · 업종 밸류 · 실시간 힘겨루기 · 미국 나비효과
                                        </span>
                                    </div>
                                    {intel.updated_at && (
                                        <span className="text-[10.5px] font-mono text-zinc-400">실시간 집계 {intel.updated_at} · 0원</span>
                                    )}
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                                    {/* 1) 🐳 외국인·기관 5일 수급 */}
                                    {flow && (
                                        <div className="rounded-xl bg-black/45 border border-white/10 p-3 space-y-2">
                                            <div className="flex items-center justify-between gap-1">
                                                <span className="text-[11px] font-black text-cyan-300">① 🐳 외국인·기관 5일 수급</span>
                                                {flow.foreign_hold_ratio && (
                                                    <span className="text-[10px] font-mono text-zinc-400">외인지분 {flow.foreign_hold_ratio}</span>
                                                )}
                                            </div>
                                            <div className={`text-xs font-black ${
                                                flow.flow_tone === 'bull' ? 'text-emerald-300' : flow.flow_tone === 'bear' ? 'text-rose-300' : 'text-zinc-200'
                                            }`}>
                                                {flow.flow_badge}
                                            </div>
                                            {Array.isArray(flow.daily_rows) && flow.daily_rows.length > 0 && (
                                                <div className="grid grid-cols-5 gap-1 text-center font-mono text-[9.5px]">
                                                    {flow.daily_rows.slice(0, 5).map((r, i) => (
                                                        <div key={i} className="rounded bg-white/5 border border-white/5 py-1 px-0.5">
                                                            <div className="text-zinc-400">{r.date}</div>
                                                            <div className={r.foreign_qty >= 0 ? 'text-emerald-300 font-bold' : 'text-rose-300 font-bold'}>
                                                                외{r.foreign_qty >= 0 ? '+' : ''}{Math.abs(r.foreign_qty) >= 10000 ? `${Math.round(r.foreign_qty / 10000)}만` : r.foreign_qty}
                                                            </div>
                                                            <div className={r.inst_qty >= 0 ? 'text-sky-300 font-bold' : 'text-amber-300 font-bold'}>
                                                                기{r.inst_qty >= 0 ? '+' : ''}{Math.abs(r.inst_qty) >= 10000 ? `${Math.round(r.inst_qty / 10000)}만` : r.inst_qty}
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                            <p className="text-[11px] text-zinc-300 leading-snug">{flow.easy_note}</p>
                                        </div>
                                    )}

                                    {/* 2) 📅 D-Day 이벤트 · 배당 · DART 공시 */}
                                    {ev && (
                                        <div className="rounded-xl bg-black/45 border border-white/10 p-3 space-y-2">
                                            <span className="text-[11px] font-black text-amber-300 block">② 📅 이벤트 · 배당 · DART 공시</span>
                                            <div className="flex flex-wrap gap-1.5">
                                                {(ev.event_badges || []).map((b, i) => (
                                                    <span key={i} className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/35 text-amber-200 text-[10.5px] font-bold">
                                                        {b}
                                                    </span>
                                                ))}
                                            </div>
                                            {Array.isArray(ev.latest_disclosures) && ev.latest_disclosures.length > 0 && (
                                                <div className="space-y-1 text-[10.5px]">
                                                    {ev.latest_disclosures.slice(0, 2).map((d, i) => (
                                                        <div key={i} className="truncate text-zinc-200 bg-white/5 rounded px-2 py-0.5" title={d.title}>
                                                            <span className="text-zinc-400 font-mono mr-1">{d.date.slice(5)}</span>
                                                            {d.title}
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                            <p className="text-[11px] text-zinc-300 leading-snug">{ev.easy_event_note}</p>
                                        </div>
                                    )}

                                    {/* 3) ⚖️ 업종 대비 저평가/고평가 & 경쟁사 비교 */}
                                    {val && (
                                        <div className="rounded-xl bg-black/45 border border-white/10 p-3 space-y-2">
                                            <span className="text-[11px] font-black text-emerald-300 block">③ ⚖️ 업종 밸류 & 경쟁사 비교</span>
                                            <div className={`text-xs font-black ${
                                                val.val_light === 'green' ? 'text-emerald-300' : val.val_light === 'red' ? 'text-rose-300' : 'text-amber-200'
                                            }`}>
                                                {val.val_badge}
                                            </div>
                                            {Array.isArray(val.peers) && val.peers.length > 0 && (
                                                <div className="flex flex-wrap gap-1.5">
                                                    {val.peers.map((p, i) => (
                                                        <span key={i} className="px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-[10.5px] font-mono text-zinc-200">
                                                            {p.name}{' '}
                                                            <b className={p.change_pct >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                                                                {p.change_pct >= 0 ? '+' : ''}{p.change_pct}%
                                                            </b>
                                                        </span>
                                                    ))}
                                                </div>
                                            )}
                                            <p className="text-[11px] text-zinc-300 leading-snug">{val.easy_val_note}</p>
                                        </div>
                                    )}

                                    {/* 4) ⚡ 실시간 매수/매도 힘겨루기 & 체결강도 */}
                                    {ob && (
                                        <div className="rounded-xl bg-black/45 border border-white/10 p-3 space-y-2">
                                            <span className="text-[11px] font-black text-fuchsia-300 block">④ ⚡ 실시간 매수·매도 힘겨루기</span>
                                            <div className={`text-xs font-black ${
                                                ob.strength_tone === 'bull' ? 'text-emerald-300' : ob.strength_tone === 'bear' ? 'text-rose-300' : 'text-zinc-200'
                                            }`}>
                                                {ob.strength_badge}
                                            </div>
                                            <div className="space-y-1">
                                                <div className="h-2.5 w-full rounded-full bg-rose-500/40 overflow-hidden flex border border-white/10">
                                                    <div className="h-full bg-gradient-to-r from-emerald-400 to-cyan-400" style={{ width: `${buyPct}%` }} />
                                                </div>
                                                <div className="flex justify-between text-[10px] font-mono font-bold">
                                                    <span className="text-emerald-300">매수 힘 {buyPct}%</span>
                                                    <span className="text-rose-300">매도 벽 {sellPct}%</span>
                                                </div>
                                            </div>
                                            <p className="text-[11px] text-zinc-300 leading-snug">{ob.easy_note}</p>
                                        </div>
                                    )}

                                    {/* 5) 🌍 어젯밤 미국 대장주 & 환율 나비효과 */}
                                    {us && (
                                        <div className="rounded-xl bg-black/45 border border-white/10 p-3 space-y-2 md:col-span-1 lg:col-span-2">
                                            <div className="flex flex-wrap items-center justify-between gap-1">
                                                <span className="text-[11px] font-black text-sky-300">⑤ 🌍 어젯밤 미국 연관 대장주 & 환율 나비효과</span>
                                                {us.fx_rate && (
                                                    <span className="text-[10.5px] font-mono font-bold text-amber-200">
                                                        원/달러 {Number(us.fx_rate).toLocaleString()}원 ({Number(us.fx_chg_pct || 0) >= 0 ? '+' : ''}{us.fx_chg_pct}%)
                                                    </span>
                                                )}
                                            </div>
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className={`text-xs font-black ${
                                                    us.wind_tone === 'bull' ? 'text-emerald-300' : us.wind_tone === 'bear' ? 'text-rose-300' : 'text-zinc-200'
                                                }`}>
                                                    {us.wind_badge}
                                                </span>
                                                {(us.leaders || []).map((ld, i) => (
                                                    <span key={i} className="px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-400/35 text-[10.5px] font-mono text-sky-100">
                                                        🇺🇸 {ld.name}({ld.symbol}) {ld.price_str}{' '}
                                                        <b className={ld.change_pct >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                                                            {ld.change_pct >= 0 ? '+' : ''}{ld.change_pct}%
                                                        </b>
                                                    </span>
                                                ))}
                                            </div>
                                            <p className="text-[11px] text-zinc-300 leading-snug">{us.easy_note}</p>
                                        </div>
                                    )}
                                </div>
                            </div>
                        );
                    })()}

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

                                    {result.news_articles && result.news_articles.length > 0 ? (() => {
                                        const newsAn = (result.analysts || []).find((a) => a.id === 'news_analyst');
                                        const arts = result.news_articles || [];
                                        return (
                                            <div className="space-y-2.5">
                                                {/* ⚡ AI 뉴스 3초 핵심 요약 카드 (길게 나열하지 않고 핵심만 한눈에!) */}
                                                <div className="rounded-xl bg-cyan-950/30 border border-cyan-400/35 p-3 space-y-2">
                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                        <span className="text-[11px] font-black text-cyan-300">
                                                            ⚡ AI 뉴스 3초 핵심 요약
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={() => setNewsExpanded((prev) => !prev)}
                                                            className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 border border-cyan-400/35 text-cyan-100 text-[10.5px] font-black cursor-pointer transition-colors"
                                                        >
                                                            {newsExpanded ? `🔼 상세 기사 접기` : `📂 전체 기사 ${arts.length}건 상세 보기`}
                                                        </button>
                                                    </div>
                                                    {newsAn?.summary && (
                                                        <p className="text-xs font-bold text-white leading-relaxed break-keep">
                                                            💡 {newsAn.summary}
                                                        </p>
                                                    )}
                                                    {/* 상위 핵심 헤드라인 3줄만 초간결 표시 */}
                                                    <div className="space-y-1 pt-1 border-t border-white/10">
                                                        {arts.slice(0, 3).map((art, idx) => (
                                                            <div key={`brief-${idx}`} className="flex items-center justify-between gap-2 text-[11px]">
                                                                <a
                                                                    href={art.url || '#'}
                                                                    target="_blank"
                                                                    rel="noopener noreferrer"
                                                                    className="flex items-center gap-1.5 min-w-0 text-zinc-200 hover:text-cyan-300 transition-colors"
                                                                >
                                                                    <span className="text-cyan-400 font-black shrink-0">{idx + 1}.</span>
                                                                    <span className="truncate font-semibold">{art.title}</span>
                                                                    {art.url && <ExternalLink className="w-3 h-3 text-zinc-400 shrink-0" />}
                                                                </a>
                                                                <span className="text-[10px] font-mono text-zinc-400 shrink-0 hidden sm:inline">
                                                                    {art.press} · {art.datetime}
                                                                </span>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>

                                                {/* 전체 상세 기사 카드 (기본 접힘 · 버튼 클릭 시 펼침) */}
                                                {newsExpanded && (
                                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                                        {arts.map((art, idx) => {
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
                                                )}
                                            </div>
                                        );
                                    })() : (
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

            {/* ✏️ 내 매수가(평단가) · 보유 주수 빠른 입력/수정 모달 (어느 위치에서 클릭해도 즉시 화면 중앙 오픈!) */}
            {editingHolding && (
                <div
                    className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
                    onClick={() => !savingHolding && setEditingHolding(null)}
                >
                    <div
                        className="w-full max-w-md rounded-2xl bg-slate-950 border-2 border-fuchsia-400/60 p-4 sm:p-5 space-y-4 shadow-2xl"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-start justify-between gap-2 border-b border-white/10 pb-3">
                            <div>
                                <div className="inline-flex items-center gap-1.5 text-xs font-black text-fuchsia-300">
                                    <Wallet className="w-4 h-4" />
                                    <span>내 보유 매수가 · 주수 입력</span>
                                </div>
                                <div className="text-base font-black text-white mt-0.5">
                                    {editingHolding.name}{' '}
                                    <span className="font-mono text-xs text-cyan-300">({editingHolding.symbol})</span>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setEditingHolding(null)}
                                className="p-1 rounded-lg bg-white/5 hover:bg-white/15 text-zinc-400 hover:text-white cursor-pointer"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <div className="space-y-3">
                            <div>
                                <label className="block text-xs font-bold text-zinc-200 mb-1">
                                    내 평균 매수가 ({editingHolding.isUs ? '달러 $' : '원'})
                                </label>
                                <input
                                    type="text"
                                    inputMode="decimal"
                                    autoFocus
                                    value={editAvgInput}
                                    onChange={(e) => setEditAvgInput(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') handleSaveHolding(true);
                                    }}
                                    placeholder={editingHolding.isUs ? '예: 135.50' : '예: 16500'}
                                    className="w-full rounded-xl bg-slate-900 border border-white/20 focus:border-fuchsia-400 px-3 py-2 text-sm font-mono font-black text-white focus:outline-none"
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-zinc-200 mb-1">
                                    보유 주수 (주)
                                </label>
                                <input
                                    type="text"
                                    inputMode="decimal"
                                    value={editQtyInput}
                                    onChange={(e) => setEditQtyInput(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') handleSaveHolding(true);
                                    }}
                                    placeholder="예: 50"
                                    className="w-full rounded-xl bg-slate-900 border border-white/20 focus:border-fuchsia-400 px-3 py-2 text-sm font-mono font-black text-white focus:outline-none"
                                />
                            </div>

                            {(() => {
                                const a = Number(String(editAvgInput || '0').replace(/,/g, ''));
                                const q = Number(String(editQtyInput || '0').replace(/,/g, ''));
                                if (!Number.isNaN(a) && !Number.isNaN(q) && a > 0 && q > 0) {
                                    const tot = a * q;
                                    return (
                                        <div className="rounded-xl bg-fuchsia-950/30 border border-fuchsia-400/30 px-3 py-2 text-xs font-mono text-fuchsia-200 flex items-center justify-between">
                                            <span className="font-sans font-bold">총 매입원금 미리보기</span>
                                            <strong className="text-white">
                                                {editingHolding.isUs
                                                    ? `$${tot.toLocaleString(undefined, { maximumFractionDigits: 2 })}`
                                                    : `${Math.round(tot).toLocaleString()}원`}
                                            </strong>
                                        </div>
                                    );
                                }
                                return null;
                            })()}

                            {holdingFeedback && (
                                <div className="rounded-lg bg-rose-950/50 border border-rose-400/40 px-2.5 py-1.5 text-xs font-bold text-rose-200">
                                    {holdingFeedback}
                                </div>
                            )}
                        </div>

                        <div className="grid grid-cols-2 gap-2 pt-1">
                            <button
                                type="button"
                                disabled={savingHolding}
                                onClick={() => handleSaveHolding(false)}
                                className="py-2.5 px-3 rounded-xl bg-fuchsia-500 hover:bg-fuchsia-400 text-slate-950 font-black text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                                <Save className="w-3.5 h-3.5" />
                                <span>{savingHolding ? '저장 중…' : '💾 저장만 하기'}</span>
                            </button>
                            <button
                                type="button"
                                disabled={savingHolding || loading}
                                onClick={() => handleSaveHolding(true)}
                                className="py-2.5 px-3 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 hover:brightness-110 text-slate-950 font-black text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                                <Sparkles className="w-3.5 h-3.5" />
                                <span>🚀 저장 + 13인 분석</span>
                            </button>
                        </div>

                        <p className="text-[11px] text-zinc-400 leading-relaxed break-keep">
                            💡 여기서 저장하면 <strong className="text-zinc-200">스마트 관심종목(/watchlist)</strong> DB와 100% 자동 동기화됩니다. 보유 기록을 지우려면 둘 다 <code className="text-zinc-200">0</code>을 입력해 저장하세요.
                        </p>
                    </div>
                </div>
            )}
        </section>
    );
}

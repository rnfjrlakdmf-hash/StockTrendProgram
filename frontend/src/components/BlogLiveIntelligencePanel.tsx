"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
    Activity,
    BookOpen,
    CheckCircle2,
    Flame,
    Globe,
    RefreshCw,
    Sparkles,
    TrendingDown,
    TrendingUp,
    ArrowUpRight,
} from "lucide-react";
import { API_BASE_URL } from "@/lib/config";

interface MacroIndexItem {
    key: string;
    label: string;
    value: number;
    value_str: string;
    change_pct: number;
}

interface RelatedStockItem {
    code: string;
    name: string;
    market: "KR" | "US";
    role: string;
    price: number;
    price_str: string;
    change_pct: number;
}

interface HotThemeItem {
    name: string;
    change_str: string;
    change_pct: number;
    leaders: string[];
}

interface GlossaryItem {
    term: string;
    desc: string;
}

interface BlogLiveContextData {
    status: string;
    updated_at: string;
    topic_label: string;
    macro: {
        indices: MacroIndexItem[];
        mood: {
            badge: string;
            tone: "bull" | "bear" | "neutral";
            summary: string;
            avg_change_pct: number;
        };
    };
    related_stocks: RelatedStockItem[];
    hot_themes: HotThemeItem[];
    summary_points: string[];
    glossary: GlossaryItem[];
    checklist: string[];
}

// 상단(top)·하단(bottom) 패널이 동일 slug 데이터를 1회만 요청하도록 모듈 단위 캐시/진행중 Promise 공유
const clientCache = new Map<string, { ts: number; data: BlogLiveContextData }>();
const inflightMap = new Map<string, Promise<BlogLiveContextData | null>>();

async function fetchBlogLiveContext(
    slug: string,
    title: string,
    tags: string[],
    forceRefresh = false
): Promise<BlogLiveContextData | null> {
    const key = `${slug}::${tags.join(",")}`;
    const now = Date.now();
    if (!forceRefresh) {
        const cached = clientCache.get(key);
        if (cached && now - cached.ts < 180_000) {
            return cached.data;
        }
        const existing = inflightMap.get(key);
        if (existing) return existing;
    }

    const p = (async () => {
        try {
            const params = new URLSearchParams({
                slug: slug || "",
                title: title || "",
                tags: (tags || []).join(","),
            });
            const url = `${API_BASE_URL || ""}/api/blog/live-context?${params.toString()}`;
            const res = await fetch(url, { cache: "no-store" });
            if (!res.ok) return null;
            const json = await res.json();
            if (json?.status === "ok") {
                clientCache.set(key, { ts: Date.now(), data: json });
                return json as BlogLiveContextData;
            }
            return null;
        } catch {
            return null;
        } finally {
            inflightMap.delete(key);
        }
    })();

    inflightMap.set(key, p);
    return p;
}

interface Props {
    slug: string;
    title: string;
    tags?: string[];
    section: "top" | "bottom";
}

export default function BlogLiveIntelligencePanel({ slug, title, tags = [], section }: Props) {
    const [data, setData] = useState<BlogLiveContextData | null>(null);
    const [loading, setLoading] = useState<boolean>(true);
    const [refreshing, setRefreshing] = useState<boolean>(false);

    const loadData = useCallback(
        async (force = false) => {
            if (force) setRefreshing(true);
            else setLoading(true);
            const res = await fetchBlogLiveContext(slug, title, tags, force);
            if (res) setData(res);
            setLoading(false);
            setRefreshing(false);
        },
        [slug, title, tags]
    );

    useEffect(() => {
        loadData(false);
    }, [loadData]);

    if (loading && !data) {
        return (
            <div className="my-8 rounded-3xl bg-white/[0.03] border border-white/10 p-5 animate-pulse space-y-3">
                <div className="h-4 w-48 bg-white/10 rounded" />
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {[1, 2, 3].map((i) => (
                        <div key={i} className="h-16 bg-white/5 rounded-2xl" />
                    ))}
                </div>
            </div>
        );
    }

    if (!data) return null;

    if (section === "top") {
        const moodTone = data.macro?.mood?.tone || "neutral";
        const moodBoxCls =
            moodTone === "bull"
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-200"
                : moodTone === "bear"
                ? "bg-rose-500/10 border-rose-500/30 text-rose-200"
                : "bg-amber-500/10 border-amber-500/30 text-amber-200";

        return (
            <section className="mb-10 space-y-5">
                {/* 1. 3초 핵심 요약 카드 */}
                {data.summary_points?.length > 0 && (
                    <div className="rounded-3xl bg-gradient-to-br from-blue-950/40 via-slate-900/90 to-indigo-950/30 border border-blue-500/25 p-5 sm:p-6 shadow-xl">
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
                            <div className="flex items-center gap-2">
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-blue-500/20 border border-blue-400/30 text-blue-200 text-xs font-black">
                                    <Sparkles className="w-3.5 h-3.5" />
                                    이 칼럼 3초 핵심 요약
                                </span>
                                <span className="text-xs font-bold text-slate-400">{data.topic_label}</span>
                            </div>
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-1 rounded-full">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                                LIVE 데이터 연동 · {data.updated_at}
                            </span>
                        </div>
                        <ul className="space-y-2">
                            {data.summary_points.map((pt, idx) => (
                                <li key={idx} className="flex items-start gap-2.5 text-sm text-slate-100 leading-relaxed font-medium break-keep">
                                    <span className="w-5 h-5 rounded-full bg-blue-500/20 text-blue-300 text-xs font-black flex items-center justify-center shrink-0 mt-0.5">
                                        {idx + 1}
                                    </span>
                                    <span>{pt}</span>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}

                {/* 2. 오늘의 글로벌 시장 체온계 (실시간 6대 지표) */}
                {data.macro?.indices?.length > 0 && (
                    <div className="rounded-3xl bg-zinc-950/90 border border-white/10 p-5 sm:p-6 shadow-xl space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                                <Globe className="w-4 h-4 text-cyan-400" />
                                <h2 className="text-base sm:text-lg font-black text-white">
                                    오늘의 글로벌 시장 체온계 (실시간 집계)
                                </h2>
                            </div>
                            <button
                                type="button"
                                onClick={() => loadData(true)}
                                disabled={refreshing}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-bold text-zinc-300 transition-colors cursor-pointer"
                            >
                                <RefreshCw className={`w-3 h-3 ${refreshing ? "animate-spin text-cyan-300" : ""}`} />
                                <span>{refreshing ? "갱신 중..." : "시세 새로고침"}</span>
                            </button>
                        </div>

                        {/* 시장 온도 1줄 진단 */}
                        <div className={`rounded-2xl border px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3 ${moodBoxCls}`}>
                            <span className="text-xs font-black shrink-0">{data.macro.mood.badge}</span>
                            <span className="text-xs sm:text-[13px] font-semibold leading-snug break-keep">
                                {data.macro.mood.summary}
                            </span>
                        </div>

                        {/* 6대 지표 그리드 */}
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                            {data.macro.indices.map((idxItem) => {
                                const isUp = idxItem.change_pct > 0;
                                const isDown = idxItem.change_pct < 0;
                                return (
                                    <div
                                        key={idxItem.key}
                                        className="rounded-2xl bg-white/[0.03] border border-white/10 p-3 flex flex-col justify-between"
                                    >
                                        <span className="text-[11px] font-bold text-zinc-400 truncate">
                                            {idxItem.label}
                                        </span>
                                        <div className="text-sm sm:text-[15px] font-black text-white font-mono mt-1">
                                            {idxItem.value_str}
                                        </div>
                                        <div
                                            className={`text-[11px] font-mono font-black mt-0.5 flex items-center gap-0.5 ${
                                                isUp ? "text-rose-400" : isDown ? "text-sky-400" : "text-zinc-400"
                                            }`}
                                        >
                                            {isUp ? (
                                                <TrendingUp className="w-3 h-3" />
                                            ) : isDown ? (
                                                <TrendingDown className="w-3 h-3" />
                                            ) : null}
                                            <span>
                                                {idxItem.change_pct >= 0 ? "+" : ""}
                                                {idxItem.change_pct.toFixed(2)}%
                                            </span>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}

                {/* 3. 이 글과 연결된 핵심 종목 실시간 시세판 */}
                {data.related_stocks?.length > 0 && (
                    <div className="rounded-3xl bg-zinc-950/90 border border-white/10 p-5 sm:p-6 shadow-xl space-y-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                                <Activity className="w-4 h-4 text-violet-400" />
                                <h2 className="text-base sm:text-lg font-black text-white">
                                    이 칼럼 핵심 연관 종목 실시간 시세
                                </h2>
                                <span className="px-2 py-0.5 rounded-lg bg-violet-500/15 border border-violet-400/30 text-[11px] font-bold text-violet-200">
                                    {data.topic_label}
                                </span>
                            </div>
                            <span className="text-[11px] text-zinc-400 font-medium">
                                종목 클릭 시 AI 정밀 분석으로 이동
                            </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                            {data.related_stocks.map((st) => {
                                const isUp = st.change_pct > 0;
                                const isDown = st.change_pct < 0;
                                const isCryptoTicker = st.code.includes("-USD");
                                const href = isCryptoTicker
                                    ? "/signals"
                                    : `/discovery?q=${encodeURIComponent(st.code)}`;
                                return (
                                    <Link
                                        key={st.code}
                                        href={href}
                                        className="group rounded-2xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/10 hover:border-violet-400/40 p-3.5 transition-all flex items-center justify-between gap-2"
                                    >
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-1.5">
                                                <span
                                                    className={`text-[10px] font-black px-1.5 py-0.5 rounded ${
                                                        st.market === "KR"
                                                            ? "bg-blue-500/15 text-blue-300 border border-blue-500/30"
                                                            : "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                                                    }`}
                                                >
                                                    {st.market === "KR" ? "국내" : "미국"}
                                                </span>
                                                <span className="text-sm font-black text-white group-hover:text-violet-200 truncate">
                                                    {st.name}
                                                </span>
                                            </div>
                                            <div className="text-[11px] text-zinc-400 font-medium mt-1 truncate">
                                                {st.role}
                                            </div>
                                        </div>

                                        <div className="text-right shrink-0">
                                            <div className="text-sm font-black text-white font-mono">
                                                {st.price_str}
                                            </div>
                                            <div
                                                className={`text-xs font-mono font-black flex items-center justify-end gap-0.5 ${
                                                    isUp ? "text-rose-400" : isDown ? "text-sky-400" : "text-zinc-400"
                                                }`}
                                            >
                                                <span>
                                                    {st.change_pct >= 0 ? "+" : ""}
                                                    {st.change_pct.toFixed(2)}%
                                                </span>
                                                <ArrowUpRight className="w-3 h-3 opacity-60 group-hover:opacity-100" />
                                            </div>
                                        </div>
                                    </Link>
                                );
                            })}
                        </div>
                    </div>
                )}
            </section>
        );
    }

    // section === "bottom" (칼럼 본문 직후: 실시간 급등 테마 TOP 5 + 초보자 3초 용어풀이 + 실전 체크리스트)
    return (
        <section className="mt-12 space-y-6">
            {/* 4. 지금 이 시각 실시간 급등 테마 TOP 5 */}
            {data.hot_themes?.length > 0 && (
                <div className="rounded-3xl bg-gradient-to-br from-rose-950/25 via-zinc-950 to-zinc-950 border border-rose-500/25 p-5 sm:p-6 shadow-xl space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                            <Flame className="w-4 h-4 text-rose-400" />
                            <h3 className="text-base sm:text-lg font-black text-white">
                                지금 이 시각 실시간 급등 테마 TOP 5
                            </h3>
                        </div>
                        <span className="text-[11px] font-mono text-zinc-400">
                            네이버 금융 실시간 집계 · {data.updated_at}
                        </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                        {data.hot_themes.map((th, idx) => (
                            <Link
                                key={th.name}
                                href={`/theme?q=${encodeURIComponent(th.name)}`}
                                className="group rounded-2xl bg-white/[0.03] hover:bg-rose-500/10 border border-white/10 hover:border-rose-400/40 p-3.5 transition-all flex flex-col justify-between gap-2"
                            >
                                <div className="flex items-center justify-between gap-1">
                                    <span className="text-[11px] font-black text-rose-300">
                                        {idx + 1}위
                                    </span>
                                    <span
                                        className={`text-xs font-mono font-black ${
                                            th.change_pct >= 0 ? "text-rose-400" : "text-sky-400"
                                        }`}
                                    >
                                        {th.change_str}
                                    </span>
                                </div>
                                <div className="text-sm font-black text-white group-hover:text-rose-200 line-clamp-2 leading-snug">
                                    {th.name}
                                </div>
                                {th.leaders?.length > 0 && (
                                    <div className="text-[11px] text-zinc-400 truncate">
                                        주도: {th.leaders.join(" · ")}
                                    </div>
                                )}
                            </Link>
                        ))}
                    </div>
                </div>
            )}

            {/* 5. 초보자 3초 용어풀이 & 실전 체크리스트 */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {data.glossary?.length > 0 && (
                    <div className="rounded-3xl bg-zinc-950/90 border border-white/10 p-5 space-y-3">
                        <div className="flex items-center gap-2">
                            <BookOpen className="w-4 h-4 text-amber-400" />
                            <h3 className="text-base font-black text-white">
                                초보자 3초 핵심 용어풀이
                            </h3>
                        </div>
                        <div className="space-y-2.5">
                            {data.glossary.map((g, i) => (
                                <div
                                    key={i}
                                    className="rounded-2xl bg-white/[0.03] border border-white/10 p-3"
                                >
                                    <div className="text-xs font-black text-amber-300 mb-1">
                                        {g.term}
                                    </div>
                                    <p className="text-xs text-zinc-300 leading-relaxed break-keep">
                                        {g.desc}
                                    </p>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {data.checklist?.length > 0 && (
                    <div className="rounded-3xl bg-zinc-950/90 border border-white/10 p-5 space-y-3">
                        <div className="flex items-center gap-2">
                            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                            <h3 className="text-base font-black text-white">
                                오늘 점검해 볼 실전 체크리스트
                            </h3>
                        </div>
                        <ul className="space-y-2.5">
                            {data.checklist.map((item, i) => (
                                <li
                                    key={i}
                                    className="rounded-2xl bg-emerald-500/[0.06] border border-emerald-500/20 p-3 flex items-start gap-2.5 text-xs sm:text-[13px] text-zinc-100 leading-relaxed font-medium break-keep"
                                >
                                    <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-300 text-[11px] font-black flex items-center justify-center shrink-0 mt-0.5">
                                        {i + 1}
                                    </span>
                                    <span>{item}</span>
                                </li>
                            ))}
                        </ul>
                        <p className="text-[11px] text-zinc-500 pt-1">
                            ※ 본 실시간 지표·종목 정보는 교육 및 시장 이해를 돕기 위한 객관적 참고 자료이며 투자 권유가 아닙니다.
                        </p>
                    </div>
                )}
            </div>
        </section>
    );
}

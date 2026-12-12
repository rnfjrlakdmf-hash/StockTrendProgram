"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
    Globe,
    Lightbulb,
    Newspaper,
    RefreshCw,
    TrendingDown,
    TrendingUp,
    Wallet,
    LineChart,
    Compass,
    BookOpen,
    ArrowRight,
} from "lucide-react";
import { API_BASE_URL } from "@/lib/config";

interface MacroIndexItem {
    key: string;
    label: string;
    value: number;
    value_str: string;
    change_pct: number;
}

interface MacroPayload {
    updated_at: string;
    indices: MacroIndexItem[];
    mood: {
        badge: string;
        tone: "bull" | "bear" | "neutral";
        summary: string;
    };
}

let cachedMacro: { ts: number; data: MacroPayload } | null = null;
let inflightMacro: Promise<MacroPayload | null> | null = null;

async function fetchLiveMacro(force = false): Promise<MacroPayload | null> {
    if (!force && cachedMacro && Date.now() - cachedMacro.ts < 180_000) {
        return cachedMacro.data;
    }
    if (!force && inflightMacro) return inflightMacro;

    inflightMacro = (async () => {
        try {
            const url = `${API_BASE_URL || ""}/api/blog/live-context?slug=investing-macro-interest-rates-deep`;
            const res = await fetch(url, { cache: "no-store" });
            if (!res.ok) return null;
            const json = await res.json();
            if (json?.status === "ok" && json.macro) {
                const payload: MacroPayload = {
                    updated_at: json.updated_at || "",
                    indices: json.macro.indices || [],
                    mood: json.macro.mood || { badge: "", tone: "neutral", summary: "" },
                };
                cachedMacro = { ts: Date.now(), data: payload };
                return payload;
            }
            return null;
        } catch {
            return null;
        } finally {
            inflightMacro = null;
        }
    })();

    return inflightMacro;
}

const ECON_CHEAT_SHEET = [
    {
        title: "금리 ⬆️ ➔ 채권가격 ⬇️",
        badge: "화폐·금리",
        cls: "text-emerald-300 bg-emerald-500/15 border-emerald-500/30",
        desc: "금리가 오르면 예금 이자는 늘어나지만, 기존 채권 가격과 미래 성장주(기술주)에는 단기 부담이 커집니다.",
    },
    {
        title: "원/달러 환율 ⬆️ ➔ 수출 유리",
        badge: "환율·무역",
        cls: "text-violet-300 bg-violet-500/15 border-violet-500/30",
        desc: "달러가 비싸지면 반도체·자동차 수출 기업 실적엔 유리하지만, 해외여행·수입 물가와 외국인 수급엔 부담이 됩니다.",
    },
    {
        title: "인플레이션 ⬆️ ➔ 현금가치 ⬇️",
        badge: "거시경제",
        cls: "text-sky-300 bg-sky-500/15 border-sky-500/30",
        desc: "물가가 계속 오르면 통장 현금의 구매력이 줄어들어 금·우량 주식·배당 자산처럼 인플레를 방어할 자산이 주목받습니다.",
    },
    {
        title: "수요 ⬆️ · 공급 ⬇️ ➔ 가격 ⬆️",
        badge: "생활 미시",
        cls: "text-amber-300 bg-amber-500/15 border-amber-500/30",
        desc: "사고 싶은 사람은 많은데 물건(또는 주식·반도체)이 부족할수록 가격이 오르는 모든 시장의 가장 기본 원리입니다.",
    },
    {
        title: "기회비용 = 포기한 최선의 가치",
        badge: "합리적 선택",
        cls: "text-rose-300 bg-rose-500/15 border-rose-500/30",
        desc: "1,000만 원을 연 3% 예금에 넣는 순간, 다른 우량 자산에 투자해 얻을 수 있었던 기대수익이 기회비용이 됩니다.",
    },
    {
        title: "복리 + 분산 = 장기 생존 공식",
        badge: "자산 증식",
        cls: "text-orange-300 bg-orange-500/15 border-orange-500/30",
        desc: "원금과 이자가 함께 불어나는 복리는 '큰 손실(-50%)'을 피할 때 가장 강력해집니다. 자산 분산이 필수인 이유입니다.",
    },
];

interface WalletImpactPack {
    label: string;
    wallet: string;
    stock: string;
    newsKeyword: string;
}

function resolveWalletImpact(category?: string, title?: string): WalletImpactPack {
    const cat = (category || "").toLowerCase();
    const t = (title || "").toLowerCase();

    if (cat === "money" || t.includes("금리") || t.includes("채권") || t.includes("통화") || t.includes("중앙은행") || t.includes("유동성")) {
        return {
            label: "금리 · 화폐 · 채권",
            wallet: "기준금리 방향은 내 주택담보대출·신용대출 이자와 은행 예적금 금리를 가장 직접적으로 바꿉니다.",
            stock: "금리 인상기엔 은행·보험·현금 많은 가치주가 강하고, 금리 인하기엔 AI·기술 성장주와 장기 채권 ETF(TLT)가 주목받습니다.",
            newsKeyword: "FOMC 점도표 · 미 10년물 국채금리 · 한국은행 기준금리 · 매파/비둘기파",
        };
    }
    if (cat === "global" || t.includes("환율") || t.includes("달러") || t.includes("무역") || t.includes("관세") || t.includes("수출")) {
        return {
            label: "환율 · 글로벌 경제",
            wallet: "원/달러 환율이 오르면 해외직구·유학·여행비와 수입 식료품·기름값 부담이 커지고, 달러 예금·미국 주식 원화 환산 가치는 높아집니다.",
            stock: "환율 급등(원화 약세) 시 외국인 자금이 코스피에서 이탈하기 쉽고, 환율이 안정될 때 국내 대형 수출주로 수급이 돌아옵니다.",
            newsKeyword: "원/달러 환율 · 달러인덱스(DXY) · 무역수지 · 미국 관세 정책",
        };
    }
    if (cat === "macro" || t.includes("인플레") || t.includes("물가") || t.includes("gdp") || t.includes("경기") || t.includes("고용") || t.includes("실업")) {
        return {
            label: "거시경제 · 경기 사이클",
            wallet: "물가(CPI)가 월급 상승률보다 빠르게 오르면 실질 소득이 줄어들어, 현금만 쥐고 있으면 구매력이 서서히 녹아내립니다.",
            stock: "경기 회복기엔 반도체·산업재가, 경기 둔화 우려 시엔 필수소비재·헬스케어·배당주·국채가 포트폴리오 방어 역할을 합니다.",
            newsKeyword: "미국 CPI(소비자물가) · 비농업 고용(NFP) · GDP 성장률 · 연착륙/경착륙",
        };
    }
    if (cat === "behavior" || t.includes("심리") || t.includes("편향") || t.includes("매몰") || t.includes("손실") || t.includes("fomo")) {
        return {
            label: "행동경제학 · 투자 심리",
            wallet: "할인 쿠폰이나 한정판 마케팅에 흔들리는 소비 습관, 손실 난 물건을 못 버리는 심리 모두 행동경제학 편향에서 비롯됩니다.",
            stock: "손실 회피 편향 때문에 하락 종목은 방치하고 수익 종목은 너무 일찍 파는 실수를 막으려면 미리 목표·손절 기준을 정해야 합니다.",
            newsKeyword: "공포·탐욕 지수(Fear & Greed) · FOMO · 손실 회피 · 확증 편향",
        };
    }
    if (cat === "history" || t.includes("버블") || t.includes("위기") || t.includes("대공황") || t.includes("리먼") || t.includes("역사")) {
        return {
            label: "세계 경제사 · 위기 교훈",
            wallet: "역대 모든 금융 위기 직전에는 '이번엔 다르다'는 낙관론과 과도한 빚(레버리지)이 공통적으로 나타났습니다.",
            stock: "거품 붕괴는 무섭지만, 과도한 빚 없이 현금 비중을 지킨 투자자에게는 우량 자산을 저평가에 담는 역사적 기회가 되었습니다.",
            newsKeyword: "신용융자 잔고 · 부채비율 · 신용 스프레드 · 안전자산 선호",
        };
    }
    return {
        label: "생활 미시경제 · 시장 원리",
        wallet: "수요·공급과 기회비용 개념을 알면 소비할 때 '진짜 가성비'를 판단하고 불필요한 지출을 줄이는 눈이 생깁니다.",
        stock: "독점적 가격 결정력(경제적 해자)을 가진 기업은 원가가 올라도 가격을 소비자에게 전가해 높은 영업이익률을 유지합니다.",
        newsKeyword: "가격 결정력(Pricing Power) · 영업이익률 · 시장 점유율 · 진입장벽",
    };
}

interface Props {
    mode: "list" | "detail";
    category?: string;
    title?: string;
}

export default function EconomicsLiveCompanion({ mode, category, title }: Props) {
    const [macro, setMacro] = useState<MacroPayload | null>(null);
    const [refreshing, setRefreshing] = useState(false);
    const [showCheatSheet, setShowCheatSheet] = useState(true);

    const loadMacro = useCallback(async (force = false) => {
        if (force) setRefreshing(true);
        const res = await fetchLiveMacro(force);
        if (res) setMacro(res);
        setRefreshing(false);
    }, []);

    useEffect(() => {
        loadMacro(false);
    }, [loadMacro]);

    if (mode === "list") {
        const moodTone = macro?.mood?.tone || "neutral";
        const moodCls =
            moodTone === "bull"
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-200"
                : moodTone === "bear"
                ? "bg-rose-500/10 border-rose-500/30 text-rose-200"
                : "bg-amber-500/10 border-amber-500/30 text-amber-200";

        return (
            <section className="mb-8 space-y-5">
                {/* 1. 오늘의 실시간 경제 체온계 */}
                <div className="rounded-3xl bg-zinc-950/90 border border-amber-500/25 p-5 sm:p-6 shadow-xl space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                            <Globe className="w-4 h-4 text-amber-400" />
                            <h2 className="text-base sm:text-lg font-black text-white">
                                오늘의 실시간 경제 체온계
                            </h2>
                            {macro?.updated_at && (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-[11px] font-mono font-bold text-emerald-300">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                                    LIVE · {macro.updated_at}
                                </span>
                            )}
                        </div>
                        <button
                            type="button"
                            onClick={() => loadMacro(true)}
                            disabled={refreshing}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-bold text-zinc-300 cursor-pointer transition-colors"
                        >
                            <RefreshCw className={`w-3 h-3 ${refreshing ? "animate-spin text-amber-300" : ""}`} />
                            <span>{refreshing ? "갱신 중..." : "지표 새로고침"}</span>
                        </button>
                    </div>

                    {macro?.mood?.summary && (
                        <div className={`rounded-2xl border px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3 ${moodCls}`}>
                            <span className="text-xs font-black shrink-0">{macro.mood.badge}</span>
                            <span className="text-xs sm:text-[13px] font-semibold leading-snug break-keep">
                                {macro.mood.summary}
                            </span>
                        </div>
                    )}

                    {macro?.indices?.length ? (
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                            {macro.indices.map((idx) => {
                                const isUp = idx.change_pct > 0;
                                const isDown = idx.change_pct < 0;
                                return (
                                    <div
                                        key={idx.key}
                                        className="rounded-2xl bg-white/[0.03] border border-white/10 p-3 flex flex-col justify-between"
                                    >
                                        <span className="text-[11px] font-bold text-zinc-400 truncate">{idx.label}</span>
                                        <div className="text-sm sm:text-[15px] font-black text-white font-mono mt-1">
                                            {idx.value_str}
                                        </div>
                                        <div
                                            className={`text-[11px] font-mono font-black mt-0.5 flex items-center gap-0.5 ${
                                                isUp ? "text-rose-400" : isDown ? "text-sky-400" : "text-zinc-400"
                                            }`}
                                        >
                                            {isUp ? <TrendingUp className="w-3 h-3" /> : isDown ? <TrendingDown className="w-3 h-3" /> : null}
                                            <span>
                                                {idx.change_pct >= 0 ? "+" : ""}
                                                {idx.change_pct.toFixed(2)}%
                                            </span>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    ) : (
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 animate-pulse">
                            {[1, 2, 3, 4, 5, 6].map((n) => (
                                <div key={n} className="h-16 rounded-2xl bg-white/5" />
                            ))}
                        </div>
                    )}
                </div>

                {/* 2. 왕초보 필수 경제 공식 6종 치트시트 */}
                <div className="rounded-3xl bg-gradient-to-br from-amber-950/30 via-zinc-900/90 to-slate-950 border border-amber-500/25 p-5 sm:p-6 shadow-xl space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                            <Lightbulb className="w-4 h-4 text-amber-400" />
                            <h2 className="text-base sm:text-lg font-black text-white">
                                왕초보 평생 써먹는 핵심 경제 공식 6선
                            </h2>
                        </div>
                        <button
                            type="button"
                            onClick={() => setShowCheatSheet((v) => !v)}
                            className="px-3 py-1 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-zinc-200 cursor-pointer"
                        >
                            {showCheatSheet ? "▲ 공식 치트시트 접기" : "▼ 공식 치트시트 열기"}
                        </button>
                    </div>

                    {showCheatSheet && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                            {ECON_CHEAT_SHEET.map((item, idx) => (
                                <div
                                    key={idx}
                                    className="rounded-2xl bg-[#070b14]/90 border border-white/10 p-3.5 space-y-1.5"
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-xs sm:text-[13px] font-black text-white">
                                            {item.title}
                                        </span>
                                        <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg border shrink-0 ${item.cls}`}>
                                            {item.badge}
                                        </span>
                                    </div>
                                    <p className="text-[11.5px] text-zinc-300 leading-relaxed break-keep">
                                        {item.desc}
                                    </p>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </section>
        );
    }

    // mode === "detail" (강의 상세 상단: 내 지갑 & 주식 계좌 영향 3초 정리 + 실시간 미니 지표)
    const impact = resolveWalletImpact(category, title);
    const keyIndices = (macro?.indices || []).filter((i) =>
        ["usdkrw", "us10y", "kospi", "nasdaq"].includes(i.key)
    );

    return (
        <section className="mb-10 space-y-4">
            <div className="rounded-3xl bg-gradient-to-br from-amber-950/35 via-zinc-900/95 to-slate-950 border border-amber-500/30 p-5 sm:p-6 shadow-xl space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-500/20 border border-amber-400/30 text-amber-200 text-xs font-black">
                            💼 내 지갑 &amp; 주식 계좌 3초 연결 정리
                        </span>
                        <span className="text-xs font-bold text-zinc-400">{impact.label}</span>
                    </div>
                    {macro?.updated_at && (
                        <span className="text-[11px] font-mono text-emerald-300 font-bold">
                            ● LIVE {macro.updated_at}
                        </span>
                    )}
                </div>

                {/* 3칸 실전 연결 카드 */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-3.5 space-y-1.5">
                        <div className="flex items-center gap-1.5 text-xs font-black text-amber-300">
                            <Wallet className="w-3.5 h-3.5" />
                            <span>내 예적금 · 대출 · 생활비</span>
                        </div>
                        <p className="text-xs text-zinc-200 leading-relaxed break-keep">
                            {impact.wallet}
                        </p>
                    </div>

                    <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-3.5 space-y-1.5">
                        <div className="flex items-center gap-1.5 text-xs font-black text-emerald-300">
                            <LineChart className="w-3.5 h-3.5" />
                            <span>내 주식 계좌 연결 포인트</span>
                        </div>
                        <p className="text-xs text-zinc-200 leading-relaxed break-keep">
                            {impact.stock}
                        </p>
                    </div>

                    <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-3.5 space-y-1.5">
                        <div className="flex items-center gap-1.5 text-xs font-black text-sky-300">
                            <Newspaper className="w-3.5 h-3.5" />
                            <span>오늘 뉴스 핵심 키워드</span>
                        </div>
                        <p className="text-xs text-sky-100 leading-relaxed font-semibold break-keep">
                            {impact.newsKeyword}
                        </p>
                    </div>
                </div>

                {/* 실시간 미니 경제 지표 바 */}
                {keyIndices.length > 0 && (
                    <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                            {keyIndices.map((idx) => (
                                <span
                                    key={idx.key}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-black/40 border border-white/10 text-[11px] font-mono"
                                >
                                    <span className="text-zinc-400 font-sans font-bold">{idx.label}</span>
                                    <span className="text-white font-black">{idx.value_str}</span>
                                    <span
                                        className={`font-black ${
                                            idx.change_pct > 0
                                                ? "text-rose-400"
                                                : idx.change_pct < 0
                                                ? "text-sky-400"
                                                : "text-zinc-400"
                                        }`}
                                    >
                                        {idx.change_pct >= 0 ? "+" : ""}
                                        {idx.change_pct.toFixed(2)}%
                                    </span>
                                </span>
                            ))}
                        </div>
                        <div className="flex items-center gap-2">
                            <Link
                                href="/discovery"
                                className="inline-flex items-center gap-1 text-[11px] font-black text-amber-300 hover:text-amber-200"
                            >
                                <Compass className="w-3.5 h-3.5" />
                                <span>실시간 종목 분석</span>
                                <ArrowRight className="w-3 h-3" />
                            </Link>
                            <Link
                                href="/guide"
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-zinc-400 hover:text-white"
                            >
                                <BookOpen className="w-3.5 h-3.5" />
                                <span>용어사전</span>
                            </Link>
                        </div>
                    </div>
                )}
            </div>
        </section>
    );
}

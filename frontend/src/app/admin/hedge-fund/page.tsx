"use client";

export const dynamic = "force-dynamic";

import React, { useState, useEffect, useCallback, useMemo, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useAuth, isAdminEmail } from "@/context/AuthContext";
import { API_BASE_URL } from "@/lib/config";
import Header from "@/components/Header";
import TradingAgentsFloorWidget from "@/components/TradingAgentsFloorWidget";
import {
  ArrowLeft,
  Zap,
  Crown,
  FlaskConical,
  RefreshCw,
  CheckCircle2,
  Loader2,
  ShieldCheck,
  Users,
} from "lucide-react";

const ADMIN_KEY = "StockTrendSecretAdmin2026!";

function AdminHedgeFundInner() {
  const { user: currentUser, isLoading: authLoading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  const urlTarget = (searchParams.get("target") || "").trim();
  const fromSource = (searchParams.get("from") || "").trim();

  const [quickCandidates, setQuickCandidates] = useState<
    { symbol: string; name: string; badge?: string; avgPrice?: number; quantity?: number; positionSource?: string }[]
  >([]);
  const [ceoProposals, setCeoProposals] = useState<
    { symbol: string; name: string; badge?: string }[]
  >([]);
  const [autoTraderSummary, setAutoTraderSummary] = useState<{
    enabled?: boolean;
    mode?: string;
    positionsCount?: number;
    gateEnabled?: boolean;
  }>({});
  const [refreshing, setRefreshing] = useState(false);
  const [deployToast, setDeployToast] = useState<string | null>(null);

  const hfAdminHeaders = useMemo<Record<string, string>>(
    () => ({
      "X-Admin-Key": ADMIN_KEY,
      ...(currentUser?.email ? { "X-CEO-Email": currentUser.email } : {}),
    }),
    [currentUser?.email]
  );

  // [철통 보안] 관리자 이메일 외 접근 원천 차단
  useEffect(() => {
    if (!authLoading) {
      if (!currentUser) {
        router.push("/");
      } else {
        const email = currentUser.email?.toLowerCase() || "";
        const allowed =
          isAdminEmail(email) ||
          email === "rnfjr@gmail.com" ||
          email === "rnfjrlakdmf@gmail.com";
        if (!allowed) {
          alert("🛑 접근 권한이 없습니다. 대표님 전용 관리자 페이지입니다.");
          router.push("/");
        }
      }
    }
  }, [currentUser, authLoading, router]);

  // 🔗 [1↔2↔3단계 직통 파이프라인] 자동매매 사령부 보유/후보 + 대표이사 집무실 오늘 상정 안건을 초고속(0.05초) 동기화
  const fetchAutoTraderContext = useCallback(
    async (silent = false) => {
      if (!currentUser) return;
      if (!silent) setRefreshing(true);

      // 0ms 즉시 반응: 대표님이 방금 집무실에서 본 오늘 상정 안건 캐시가 브라우저에 있으면 0초 만에 먼저 표시!
      try {
        const rawCeo = localStorage.getItem("ceo_office_cache_v12");
        if (rawCeo) {
          const parsedCeo = JSON.parse(rawCeo);
          const docs = Array.isArray(parsedCeo?.auto_approvals) ? parsedCeo.auto_approvals : [];
          const excluded = ["전체 시장 시스템", "글로벌 매크로", "한주 경제일정", "오늘의 경제일정", "모닝 글로벌", "주간 복기"];
          const seenLocal = new Set<string>();
          const localProps: { symbol: string; name: string; badge?: string }[] = [];
          docs.forEach((doc: any) => {
            const name = String(doc?.stock_name || "").trim();
            const code = String(doc?.stock_code || "").replace(/\.(KS|KQ)$/i, "").trim();
            const cat = String(doc?.category_type || "");
            if (!name || excluded.some((ex) => name.includes(ex))) return;
            if (cat !== "kr_stock" && cat !== "us_stock" && !code) return;
            const k = (code || name).toUpperCase();
            if (seenLocal.has(k)) return;
            seenLocal.add(k);
            const upside = String(doc?.upside_pct || "").trim();
            localProps.push({
              symbol: code || name,
              name,
              badge: upside && upside.includes("%") ? upside : cat === "us_stock" ? "미국" : "국내",
            });
          });
          if (localProps.length > 0) {
            setCeoProposals(localProps.slice(0, 10));
          }
        }
      } catch {
        // ignore local cache read error
      }

      try {
        const ceoEmail = currentUser.email || "rnfjr@gmail.com";
        const [botRes, ceoRes] = await Promise.allSettled([
          fetch(`${API_BASE_URL}/api/system/admin/auto-trader/status`, {
            headers: hfAdminHeaders,
            cache: "no-store",
          }),
          fetch(
            `${API_BASE_URL}/api/market/ceo-office/proposals-quick?ceo_email=${encodeURIComponent(ceoEmail)}`,
            {
              headers: { "X-CEO-Email": ceoEmail },
              cache: "no-store",
            }
          ),
        ]);

        // 1) 자동매매 사령부 보유종목·후보
        if (botRes.status === "fulfilled" && botRes.value.ok) {
          const json = await botRes.value.json();
          const data = json?.data || json || {};

          const seen = new Set<string>();
          const cfgMode = String(data?.config?.mode || "AI_PAPER").toUpperCase();
          const posSource = cfgMode.includes("REAL") ? "AUTO_TRADER_REAL" : "AUTO_TRADER_PAPER";
          const list: { symbol: string; name: string; badge?: string; avgPrice?: number; quantity?: number; positionSource?: string }[] = [];
          (data?.positions || []).forEach((p: any) => {
            const s = String(p?.symbol || "").trim();
            if (s && !seen.has(s.toUpperCase())) {
              seen.add(s.toUpperCase());
              const avgP = Number(p?.avg_price || p?.buy_price || 0);
              const qty = Number(p?.qty || p?.quantity || 0);
              list.push({
                symbol: s,
                name: p?.name || s,
                badge: "보유",
                avgPrice: avgP > 0 ? avgP : undefined,
                quantity: qty > 0 ? qty : undefined,
                positionSource: posSource,
              });
            }
          });
          (data?.candidates || []).forEach((c: any) => {
            const s = String(c?.symbol || "").trim();
            if (s && !seen.has(s.toUpperCase())) {
              seen.add(s.toUpperCase());
              list.push({
                symbol: s,
                name: c?.name || s,
                badge: c?.ai_score ? `${c.ai_score}점` : "후보",
              });
            }
          });
          setQuickCandidates(list.slice(0, 10));

          const cfg = data?.config || {};
          setAutoTraderSummary({
            enabled: Boolean(cfg.enabled),
            mode: cfg.mode || "AI_PAPER",
            positionsCount: Array.isArray(data?.positions) ? data.positions.length : 0,
            gateEnabled: Boolean(cfg.hedge_fund_gate_enabled),
          });
        }

        // 2) 대표이사 집무실 오늘 상정 종목 초고속 동기화 (0.01초)
        if (ceoRes.status === "fulfilled" && ceoRes.value.ok) {
          const cjson = await ceoRes.value.json();
          const props = Array.isArray(cjson?.proposals) ? cjson.proposals : [];
          if (props.length > 0) {
            setCeoProposals((prev) =>
              cjson?.source === "memory" || cjson?.source === "disk" || prev.length === 0
                ? props.slice(0, 10)
                : prev
            );
          }
        }
      } catch {
        // 무시하고 기본 추천 종목 사용
      } finally {
        if (!silent) setRefreshing(false);
      }
    },
    [currentUser, hfAdminHeaders]
  );

  useEffect(() => {
    if (!authLoading && currentUser) {
      fetchAutoTraderContext(true);
    }
  }, [authLoading, currentUser, fetchAutoTraderContext]);

  const handleDeployed = useCallback(() => {
    fetchAutoTraderContext(true);
    setDeployToast("자동매매 사령부에 즉시 등록되었습니다! 사령부에서 보유·체결 현황을 확인하실 수 있습니다.");
    setTimeout(() => setDeployToast(null), 6000);
  }, [fetchAutoTraderContext]);

  if (authLoading || !currentUser) {
    return (
      <div className="min-h-screen bg-[#06070a] text-white flex items-center justify-center">
        <div className="flex items-center gap-3 text-cyan-300 font-bold text-sm">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span>대표님 전용 13인 AI 헤지펀드 관제실 보안 확인 중…</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#06070a] text-white pb-24">
      <Header />

      {deployToast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 w-full max-w-xl px-4 animate-in fade-in slide-in-from-top-4 duration-200">
          <div className="p-3.5 rounded-2xl bg-gradient-to-r from-emerald-400 via-teal-400 to-cyan-400 text-slate-950 font-black text-xs sm:text-sm shadow-2xl flex items-center justify-between gap-3 border border-white/40">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{deployToast}</span>
            </span>
            <Link
              href="/admin/auto-trade"
              className="px-2.5 py-1 rounded-lg bg-slate-950 text-emerald-300 text-[11px] font-black shrink-0 hover:bg-slate-900"
            >
              사령부 보기 →
            </Link>
          </div>
        </div>
      )}

      <div className="max-w-7xl mx-auto px-3 sm:px-6 py-5 space-y-4">
        {/* 상단 관리자 전용 내비게이션 & 1↔2↔3단계 직통 파이프라인 상태 바 */}
        <div className="rounded-2xl bg-gradient-to-r from-slate-950 via-indigo-950/40 to-slate-950 border border-indigo-500/30 p-3.5 sm:px-5 sm:py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shadow-xl">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => router.push("/admin")}
              className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-200 text-xs font-bold flex items-center gap-1.5 transition-all border border-white/10 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>관리자 홈</span>
            </button>

            <Link
              href="/ceo-office"
              className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-300 text-xs font-black flex items-center gap-1.5 transition-all"
            >
              <Crown className="w-3.5 h-3.5" />
              <span>1단계 · 👑 대표이사 집무실</span>
            </Link>

            <Link
              href="/admin/auto-trade"
              className="px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-emerald-300 text-xs font-black flex items-center gap-1.5 transition-all"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>3단계 · ⚡ 자동매매 사령부</span>
            </Link>

            <Link
              href="/ceo-office?tab=lab"
              className="px-3 py-1.5 rounded-xl bg-violet-500/15 hover:bg-violet-500/25 border border-violet-400/40 text-violet-300 text-xs font-black flex items-center gap-1.5 transition-all"
            >
              <FlaskConical className="w-3.5 h-3.5" />
              <span>🧪 전략 연습장</span>
            </Link>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-500/20 border border-indigo-400/40 text-indigo-200 font-black">
              <Users className="w-3.5 h-3.5" />
              <span>집무실 상정 {ceoProposals.length}건 연동</span>
            </span>

            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-bold ${
                autoTraderSummary.enabled
                  ? "bg-emerald-500/15 border-emerald-400/40 text-emerald-300"
                  : "bg-zinc-900 border-white/10 text-zinc-400"
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>
                자동매매 {autoTraderSummary.enabled ? "ON" : "OFF"} · 보유{" "}
                {autoTraderSummary.positionsCount ?? 0}종목
              </span>
            </span>

            <button
              type="button"
              onClick={() => fetchAutoTraderContext(false)}
              disabled={refreshing}
              className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-300 font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              title="집무실 상정 종목 및 자동매매 사령부 보유·후보 종목 새로고침"
            >
              <RefreshCw className={`w-3 h-3 ${refreshing ? "animate-spin" : ""}`} />
              <span>집무실·사령부 동기화</span>
            </button>
          </div>
        </div>

        {/* 집무실에서 1클릭 전송으로 도착했을 때 표시되는 직통 파이프라인 알림 바 */}
        {fromSource === "ceo-office" && urlTarget && (
          <div className="rounded-xl bg-gradient-to-r from-amber-500/15 via-indigo-500/15 to-cyan-500/15 border border-amber-400/40 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-black text-amber-200 break-keep">
              <span>🔗</span>
              <span>
                1단계 대표이사 집무실에서 전송된 <strong className="text-white">[{urlTarget}]</strong> 종목을 13인 AI 헤지펀드가 자동으로 정밀심사합니다! (통과 시 아래에서 1클릭 자동매매 투입 가능)
              </span>
            </div>
            <Link
              href="/ceo-office"
              className="text-[11px] font-bold text-amber-300 hover:underline shrink-0"
            >
              ← 집무실로 돌아가기
            </Link>
          </div>
        )}

        {/* 🏛️ [TradingAgents] AI 직원 13인 헤지펀드 관제실 풀사이즈 */}
        <TradingAgentsFloorWidget
          adminHeaders={hfAdminHeaders}
          userId={currentUser?.id || (currentUser as any)?.uid || ""}
          ceoProposals={ceoProposals}
          quickCandidates={quickCandidates}
          initialTarget={urlTarget}
          autoRunInitial={Boolean(urlTarget)}
          onDeployed={handleDeployed}
        />
      </div>
    </div>
  );
}

export default function AdminHedgeFundPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#06070a] text-white flex items-center justify-center">
          <div className="flex items-center gap-3 text-cyan-300 font-bold text-sm">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span>13인 AI 헤지펀드 관제실 불러오는 중…</span>
          </div>
        </div>
      }
    >
      <AdminHedgeFundInner />
    </Suspense>
  );
}

"use client";

export const dynamic = "force-dynamic";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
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

export default function AdminHedgeFundPage() {
  const { user: currentUser, isLoading: authLoading } = useAuth();
  const router = useRouter();

  const [quickCandidates, setQuickCandidates] = useState<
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

  // 자동매매 사령부의 보유종목·AI 추천 후보를 불러와 1클릭 빠른 분석 버튼에 연동
  const fetchAutoTraderContext = useCallback(
    async (silent = false) => {
      if (!currentUser) return;
      if (!silent) setRefreshing(true);
      try {
        const res = await fetch(`${API_BASE_URL}/api/system/admin/auto-trader/status`, {
          headers: hfAdminHeaders,
          cache: "no-store",
        });
        if (!res.ok) return;
        const json = await res.json();
        const data = json?.data || json || {};

        const seen = new Set<string>();
        const list: { symbol: string; name: string; badge?: string }[] = [];
        (data?.positions || []).forEach((p: any) => {
          const s = String(p?.symbol || "").trim();
          if (s && !seen.has(s.toUpperCase())) {
            seen.add(s.toUpperCase());
            list.push({ symbol: s, name: p?.name || s, badge: "보유" });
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

      <div className="max-w-7xl mx-auto px-3 sm:px-6 py-5 space-y-5">
        {/* 상단 관리자 전용 내비게이션 & 사령부 연동 상태 바 */}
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
              href="/admin/auto-trade"
              className="px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-emerald-300 text-xs font-black flex items-center gap-1.5 transition-all"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>⚡ AI 자동매매 사령부</span>
            </Link>

            <Link
              href="/ceo-office"
              className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-300 text-xs font-black flex items-center gap-1.5 transition-all"
            >
              <Crown className="w-3.5 h-3.5" />
              <span>👑 대표이사 집무실</span>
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
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/15 border border-cyan-400/35 text-cyan-200 font-black">
              <Users className="w-3.5 h-3.5" />
              <span>관리자 전용 독립 관제실</span>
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
              title="자동매매 사령부의 보유·후보 종목 목록 새로고침"
            >
              <RefreshCw className={`w-3 h-3 ${refreshing ? "animate-spin" : ""}`} />
              <span>보유종목 동기화</span>
            </button>
          </div>
        </div>

        {/* 🏛️ [TradingAgents] AI 직원 13인 헤지펀드 관제실 풀사이즈 */}
        <TradingAgentsFloorWidget
          adminHeaders={hfAdminHeaders}
          userId={currentUser?.id || (currentUser as any)?.uid || ""}
          quickCandidates={quickCandidates}
          onDeployed={handleDeployed}
        />
      </div>
    </div>
  );
}

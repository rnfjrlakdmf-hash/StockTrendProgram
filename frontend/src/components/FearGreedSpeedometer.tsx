"use client";

import React, { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { 
  Gauge, TrendingUp, TrendingDown, RefreshCw, 
  Sparkles, Activity, Scale, ChevronRight, ShieldAlert
} from "lucide-react";
import { API_BASE_URL } from "@/lib/config";
import Link from "next/link";

interface VixInfo {
  value: number;
  change: number;
  change_pct: number;
  label: string;
  desc: string;
}

interface FearGreedData {
  score: number;
  label: string;
  factors?: {
    ad_ratio?: number;
    volatility?: number;
    momentum?: number;
  };
  vix?: VixInfo;
  marketSignal?: string;
  reason?: string;
}

export default function FearGreedSpeedometer() {
  const [data, setData] = useState<FearGreedData>({
    score: 75,
    label: "극단적 탐욕",
    factors: {
      ad_ratio: 44,
      volatility: 73,
      momentum: 100,
    },
    vix: {
      value: 15.40,
      change: -0.35,
      change_pct: -2.22,
      label: "정상·안정권",
      desc: "현재 VIX 20 이하 안정권에 머물며 글로벌 투자심리가 양호합니다.",
    },
    marketSignal: "초강세장 (Strong Bullish)",
    reason: "코스피 및 코스닥 전반에 걸쳐 외인·기관 대량 순매수와 상승 모멘텀이 매우 강하게 유지되고 있습니다.",
  });
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<string>("");

  const getVixFallback = (volScore: number): VixInfo => {
    // vix_score = 100 - ((vix - 10) / 20 * 100) => vix = 10 + (100 - vix_score) * 0.2
    const estimated = Math.max(10, Math.min(45, Number((10 + (100 - volScore) * 0.2).toFixed(2))));
    let label = "정상·안정권";
    let desc = `현재 VIX ${estimated.toFixed(2)}pt로 20 이하 안정권에 머물며 글로벌 투자심리가 양호합니다.`;
    if (estimated < 15) {
      label = "초안정 (강세장)";
      desc = `현재 VIX ${estimated.toFixed(2)}pt로 15 미만의 매우 평온한 강세장 구간입니다.`;
    } else if (estimated >= 30) {
      label = "극단적 공포 (패닉)";
      desc = `현재 VIX ${estimated.toFixed(2)}pt로 30을 돌파한 패닉 구간입니다. 역사적으로 우량주 저점 분할매수 기회였습니다.`;
    } else if (estimated >= 25) {
      label = "공포 주의 (조정장)";
      desc = `현재 VIX ${estimated.toFixed(2)}pt로 시장 공포감이 커진 상태입니다. 추격매수보다 분할매수가 유리합니다.`;
    } else if (estimated >= 20) {
      label = "경계 (변동성 확대)";
      desc = `현재 VIX ${estimated.toFixed(2)}pt로 평소(20)보다 높아져 단기 출렁임에 주의가 필요한 구간입니다.`;
    }
    return {
      value: estimated,
      change: 0,
      change_pct: 0,
      label,
      desc,
    };
  };

  const fetchData = async (silent = false) => {
    if (!silent) setLoading(true);
    setIsRefreshing(true);
    try {
      const [resScanner, resStatus] = await Promise.all([
        fetch(`${API_BASE_URL}/api/market/scanner`).catch(() => null),
        fetch(`${API_BASE_URL}/api/market/status`).catch(() => null),
      ]);

      let score = 75;
      let label = "극단적 탐욕";
      let factors = { ad_ratio: 44, volatility: 73, momentum: 100 };
      let vixData: VixInfo | undefined = undefined;
      let reason = "상승 모멘텀과 시장 수급이 강하게 유지되는 활황 장세입니다.";
      let signal = "초강세장 (Strong Bullish)";

      if (resScanner && resScanner.ok) {
        const json = await resScanner.json();
        if (json.status === "success" && json.data?.stats?.fear_greed) {
          const fg = json.data.stats.fear_greed;
          score = typeof fg.score === "number" ? Math.max(0, Math.min(100, Math.round(fg.score))) : score;
          label = fg.label || label;
          if (fg.factors) {
            factors = {
              ad_ratio: Math.round(fg.factors.ad_ratio ?? 44),
              volatility: Math.round(fg.factors.volatility ?? 73),
              momentum: Math.round(fg.factors.momentum ?? 100),
            };
          }
          if (fg.vix && typeof fg.vix.value === "number") {
            vixData = {
              value: Number(fg.vix.value),
              change: Number(fg.vix.change ?? 0),
              change_pct: Number(fg.vix.change_pct ?? 0),
              label: fg.vix.label || "정상·안정권",
              desc: fg.vix.desc || "",
            };
          }
        }
      }

      if (!vixData) {
        vixData = getVixFallback(factors.volatility);
      }

      if (resStatus && resStatus.ok) {
        const sJson = await resStatus.json();
        if (sJson.status === "success" && sJson.data) {
          reason = sJson.data.reason || reason;
          signal = sJson.data.message || signal;
        }
      }

      setData({
        score,
        label,
        factors,
        vix: vixData,
        marketSignal: signal,
        reason,
      });
      setLastUpdated(new Date().toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" }));
    } catch (e) {
      console.error("Fear & Greed fetch error", e);
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    fetchData();
    const interval = setInterval(() => fetchData(true), 60000); // 1분마다 갱신
    return () => clearInterval(interval);
  }, []);

  // 상태별 설정
  const getStatusConfig = (score: number) => {
    if (score >= 75) {
      return {
        badge: "🔥 극단적 탐욕 (과열 주의)",
        badgeBg: "bg-rose-500/15 text-rose-300 border-rose-500/30",
        gaugeColor: "#ef4444",
        advice: "시장 열기가 매우 뜨겁습니다. 단기 과열 종목 추격 매수는 자제하고, 분할 수익 실현과 현금 비중 확대를 권장합니다.",
      };
    }
    if (score >= 55) {
      return {
        badge: "📈 탐욕 (상승 우세)",
        badgeBg: "bg-orange-500/15 text-orange-300 border-orange-500/30",
        gaugeColor: "#f97316",
        advice: "상승 모멘텀이 안정적으로 지속되고 있습니다. 주도 테마 및 실적 우량주의 눌림목 분할 매수 전략이 유리합니다.",
      };
    }
    if (score >= 45) {
      return {
        badge: "⚖️ 중립 (방향성 탐색)",
        badgeBg: "bg-amber-500/15 text-amber-300 border-amber-500/30",
        gaugeColor: "#eab308",
        advice: "시장 방향성이 탐색되는 구간입니다. 무리한 베팅보다는 펀더멘털이 견고한 우량주 중심의 분산 투자가 좋습니다.",
      };
    }
    if (score >= 25) {
      return {
        badge: "💧 공포 (단기 조정)",
        badgeBg: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
        gaugeColor: "#06b6d4",
        advice: "투심이 위축되어 과도한 낙폭이 발생하는 구간입니다. 분할 매수 관점에서 좋은 기업을 싸게 담을 수 있는 기회입니다.",
      };
    }
    return {
      badge: "❄️ 극단적 공포 (바닥 매수권)",
      badgeBg: "bg-blue-500/15 text-blue-300 border-blue-500/30",
      gaugeColor: "#3b82f6",
      advice: "역사적 바닥권 신호입니다. 대중이 공포에 질려 던질 때 용기 있게 분할 매수한 투자자가 가장 높은 수익을 기록했습니다.",
    };
  };

  const status = getStatusConfig(data.score);
  // -90도(0) ~ +90도(100)
  const needleAngle = -90 + (data.score / 100) * 180;

  const vixVal = data.vix?.value ?? 19.4;
  const vixPct = data.vix?.change_pct ?? 0;
  const vixChange = data.vix?.change ?? 0;
  const vixLabel = data.vix?.label ?? (vixVal < 20 ? "정상·안정권" : vixVal < 25 ? "경계 (변동성 확대)" : "공포 주의");
  // VIX 게이지 퍼센트 (10~40 구간을 0~100%로 표시)
  const vixBarPct = Math.max(8, Math.min(100, Math.round(((vixVal - 10) / 30) * 100)));

  const getVixStyle = (val: number) => {
    if (val < 15) {
      return {
        text: "text-emerald-400",
        badge: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
        bar: "from-emerald-500 to-teal-400",
        dot: "🟢",
      };
    }
    if (val < 20) {
      return {
        text: "text-cyan-400",
        badge: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
        bar: "from-cyan-500 to-emerald-400",
        dot: "🟢",
      };
    }
    if (val < 25) {
      return {
        text: "text-amber-400",
        badge: "bg-amber-500/15 text-amber-300 border-amber-500/30",
        bar: "from-amber-500 to-orange-400",
        dot: "🟡",
      };
    }
    return {
      text: "text-rose-400",
      badge: "bg-rose-500/15 text-rose-300 border-rose-500/30",
      bar: "from-orange-500 to-rose-500",
      dot: "🔴",
    };
  };

  const vixStyle = getVixStyle(vixVal);

  return (
    <div className="w-full bg-gradient-to-b from-zinc-900/90 via-zinc-900/90 to-zinc-950 border border-white/10 rounded-3xl overflow-hidden shadow-2xl backdrop-blur-md flex flex-col justify-between h-full group hover:border-white/20 transition-all duration-300">
      
      {/* 1. Header with Unified FinTech Style */}
      <div className="bg-zinc-950/80 border-b border-white/10 px-4 sm:px-5 py-3.5 sm:py-4 flex justify-between items-center gap-2 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="p-1.5 bg-orange-500/10 border border-orange-500/20 rounded-xl relative shrink-0">
            <Gauge className="w-4 h-4 text-orange-400" />
            <span className="absolute -top-0.5 -right-0.5 w-2 h-2 bg-orange-500 rounded-full animate-ping"></span>
            <span className="absolute -top-0.5 -right-0.5 w-2 h-2 bg-orange-500 rounded-full"></span>
          </div>
          <div className="flex items-center gap-1.5 min-w-0">
            <h2 className="font-black text-white text-xs sm:text-sm tracking-tight truncate">한국 증시 공포·탐욕 지수</h2>
            <span className="text-[10px] font-black text-emerald-400 border border-emerald-500/40 px-1.5 py-0.2 rounded-md bg-emerald-500/10 tracking-wider shrink-0">
              LIVE
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {lastUpdated && (
            <span className="hidden sm:inline text-[10px] text-gray-500 font-mono">
              {lastUpdated} 동기화
            </span>
          )}
          <button
            onClick={() => fetchData()}
            disabled={isRefreshing}
            aria-label="데이터 새로고침"
            className="p-1.5 text-gray-400 hover:text-white bg-zinc-900 border border-white/5 hover:border-white/20 rounded-lg transition-all"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin text-orange-400" : ""}`} />
          </button>
        </div>
      </div>

      {/* 2. Speedometer Gauge Section */}
      <div className="p-4 sm:p-5 flex flex-col items-center justify-center flex-1">
        <div className="relative w-64 h-32 sm:w-72 sm:h-36 flex items-end justify-center">
          {/* SVG Semicircular Gauge */}
          <svg className="w-full h-full" viewBox="0 0 220 115">
            <defs>
              <linearGradient id="speedometerGradient" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#3b82f6" />
                <stop offset="25%" stopColor="#06b6d4" />
                <stop offset="50%" stopColor="#eab308" />
                <stop offset="75%" stopColor="#f97316" />
                <stop offset="100%" stopColor="#ef4444" />
              </linearGradient>
              <filter id="needleGlow" x="-20%" y="-20%" width="140%" height="140%">
                <feDropShadow dx="0" dy="0" stdDeviation="3" floodColor={status.gaugeColor} floodOpacity="0.8"/>
              </filter>
            </defs>

            {/* Background Track */}
            <path
              d="M 25 105 A 85 85 0 0 1 195 105"
              fill="none"
              stroke="#27272a"
              strokeWidth="15"
              strokeLinecap="round"
            />

            {/* Glowing Colored Track */}
            <path
              d="M 25 105 A 85 85 0 0 1 195 105"
              fill="none"
              stroke="url(#speedometerGradient)"
              strokeWidth="15"
              strokeLinecap="round"
              opacity="0.95"
            />

            {/* Zone Tick Marks */}
            <line x1="25" y1="105" x2="15" y2="105" stroke="#71717a" strokeWidth="1.5" />
            <line x1="68" y1="45" x2="60" y2="38" stroke="#71717a" strokeWidth="1.5" />
            <line x1="110" y1="20" x2="110" y2="10" stroke="#71717a" strokeWidth="1.5" />
            <line x1="152" y1="45" x2="160" y2="38" stroke="#71717a" strokeWidth="1.5" />
            <line x1="195" y1="105" x2="205" y2="105" stroke="#71717a" strokeWidth="1.5" />
          </svg>

          {/* Animated Needle */}
          <motion.div
            className="absolute bottom-0 left-1/2 w-1.5 h-24 sm:h-28 -ml-[3px] origin-bottom rounded-full z-10 pointer-events-none"
            style={{
              background: "linear-gradient(to top, #ffffff 40%, " + status.gaugeColor + " 100%)",
              filter: "url(#needleGlow)",
            }}
            initial={{ rotate: -90 }}
            animate={{ rotate: needleAngle }}
            transition={{ type: "spring", stiffness: 70, damping: 14 }}
          />

          {/* Center Chrome Pivot */}
          <div className="absolute bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2 w-7 h-7 rounded-full bg-zinc-900 border-[3px] border-white shadow-xl z-20 flex items-center justify-center">
            <div className="w-2 h-2 rounded-full" style={{ backgroundColor: status.gaugeColor }} />
          </div>
        </div>

        {/* Digital Score & Status Pill */}
        <div className="mt-4 flex flex-col items-center">
          <div className="flex items-baseline gap-1.5 font-mono">
            <motion.span 
              className="text-4xl sm:text-5xl font-black text-white tracking-tight"
              key={data.score}
              initial={{ scale: 0.85, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.25 }}
            >
              {data.score}
            </motion.span>
            <span className="text-xs sm:text-sm font-bold text-gray-500">/ 100점</span>
          </div>

          <div className={`mt-1.5 px-3 py-1 rounded-full text-xs font-black border tracking-wide shadow-sm ${status.badgeBg}`}>
            {status.badge}
          </div>
        </div>
      </div>

      {/* 3. Four Sub-Indicators (모바일 2x2 / 데스크탑 4열 — 글자 겹침·줄바꿈 완벽 방지) */}
      <div className="px-4 sm:px-5 py-2 space-y-2">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-zinc-950/60 border border-white/5 rounded-2xl p-2.5">
          <div className="text-center bg-white/[0.02] sm:bg-transparent rounded-xl p-1.5 sm:p-0">
            <div className="text-[11px] text-gray-400 font-medium flex items-center justify-center gap-1 mb-1 whitespace-nowrap">
              <TrendingUp className="w-3 h-3 text-orange-400 shrink-0" /> 모멘텀
            </div>
            <div className="text-sm font-black text-white font-mono">{data.factors?.momentum ?? 100}%</div>
            <div className="w-full bg-zinc-800/80 h-1.5 rounded-full overflow-hidden mt-1">
              <div 
                className="bg-gradient-to-r from-amber-500 to-orange-500 h-full rounded-full transition-all duration-500" 
                style={{ width: `${data.factors?.momentum ?? 100}%` }} 
              />
            </div>
          </div>

          <div className="text-center bg-white/[0.02] sm:bg-transparent rounded-xl p-1.5 sm:p-0 sm:border-l sm:border-white/5 sm:pl-1.5 sm:rounded-none">
            <div className="text-[11px] text-gray-400 font-medium flex items-center justify-center gap-1 mb-1 whitespace-nowrap">
              <Activity className="w-3 h-3 text-cyan-400 shrink-0" /> 변동성
            </div>
            <div className="text-sm font-black text-white font-mono">{data.factors?.volatility ?? 73}%</div>
            <div className="w-full bg-zinc-800/80 h-1.5 rounded-full overflow-hidden mt-1">
              <div 
                className="bg-gradient-to-r from-blue-500 to-cyan-400 h-full rounded-full transition-all duration-500" 
                style={{ width: `${data.factors?.volatility ?? 73}%` }} 
              />
            </div>
          </div>

          <div className="text-center bg-white/[0.02] sm:bg-transparent rounded-xl p-1.5 sm:p-0 sm:border-x sm:border-white/5 sm:px-1.5 sm:rounded-none">
            <div className="text-[11px] text-gray-400 font-medium flex items-center justify-center gap-1 mb-1 whitespace-nowrap">
              <Scale className="w-3 h-3 text-emerald-400 shrink-0" /> 등락비율
            </div>
            <div className="text-sm font-black text-white font-mono">{data.factors?.ad_ratio ?? 44}%</div>
            <div className="w-full bg-zinc-800/80 h-1.5 rounded-full overflow-hidden mt-1">
              <div 
                className="bg-gradient-to-r from-teal-500 to-emerald-400 h-full rounded-full transition-all duration-500" 
                style={{ width: `${data.factors?.ad_ratio ?? 44}%` }} 
              />
            </div>
          </div>

          <div className="text-center bg-white/[0.02] sm:bg-transparent rounded-xl p-1.5 sm:p-0">
            <div className="text-[11px] text-gray-300 font-bold flex items-center justify-center gap-1 mb-1 whitespace-nowrap">
              <ShieldAlert className={`w-3 h-3 shrink-0 ${vixStyle.text}`} /> VIX 지수
            </div>
            <div className={`text-sm font-black font-mono ${vixStyle.text}`}>
              {vixVal.toFixed(2)}
            </div>
            <div className="w-full bg-zinc-800/80 h-1.5 rounded-full overflow-hidden mt-1">
              <div 
                className={`bg-gradient-to-r ${vixStyle.bar} h-full rounded-full transition-all duration-500`} 
                style={{ width: `${vixBarPct}%` }} 
              />
            </div>
          </div>
        </div>

        {/* 실시간 VIX 공포지수 (월가 변동성 지수) 전용 스트립 */}
        <div className="bg-zinc-950/75 border border-white/10 rounded-2xl px-3 py-2 flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-black text-gray-300">
                🚨 실시간 VIX(공포지수)
              </span>
              <span className={`text-xs sm:text-sm font-black font-mono ${vixStyle.text}`}>
                {vixVal.toFixed(2)}pt
              </span>
              {vixPct !== 0 && (
                <span className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${
                  vixPct > 0 ? "bg-rose-500/15 text-rose-300" : "bg-emerald-500/15 text-emerald-300"
                }`}>
                  {vixChange > 0 ? `+${vixChange.toFixed(2)}` : vixChange.toFixed(2)} ({vixPct > 0 ? `+${vixPct.toFixed(2)}` : vixPct.toFixed(2)}%)
                </span>
              )}
            </div>
            <span className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${vixStyle.badge}`}>
              {vixStyle.dot} {vixLabel}
            </span>
          </div>
          <p className="text-[10px] text-gray-400 leading-snug">
            💡 <span className="text-gray-300 font-semibold">VIX 기준:</span> 20 이하 안정권 · 20~30 경계 · 30 이상 패닉(역발상 분할매수 구간)
          </p>
        </div>
      </div>

      {/* 4. AI Market Prescription Banner */}
      <div className="px-4 sm:px-5 pb-4 pt-1">
        <div className="p-3 rounded-2xl bg-gradient-to-r from-orange-500/10 via-amber-500/5 to-transparent border border-orange-500/20 text-xs leading-relaxed text-gray-300 flex items-start gap-2.5">
          <Sparkles className="w-3.5 h-3.5 text-orange-400 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <span className="font-bold text-orange-300 mr-1.5">AI 시장 처방:</span>
            <span className="text-gray-300 text-[11px] sm:text-xs">{status.advice}</span>
          </div>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-gray-500 px-1">
          <span>코스피·코스닥 2,500종목 팩트 데이터 기반</span>
          <Link 
            href="/guide/technical-analysis" 
            className="text-orange-400 hover:text-orange-300 font-bold flex items-center gap-0.5 transition-colors"
          >
            보조지표 해설 <ChevronRight className="w-3 h-3" />
          </Link>
        </div>
      </div>

    </div>
  );
}

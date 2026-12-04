"use client";

import { useCallback, useEffect, useState } from "react";
import Header from "@/components/Header";
import {
    Megaphone,
    Copy,
    Loader2,
    FileText,
    MessageCircle,
    Video,
    CheckCircle2,
    Sparkles,
    Instagram,
    AlertTriangle,
    Download,
    ExternalLink,
    RefreshCw,
    Image as ImageIcon,
    Tag,
    ShieldCheck,
    Calculator,
    TrendingUp,
    Search,
    PenTool,
} from "lucide-react";
import { API_BASE_URL } from "@/lib/config";
import { useAuth } from "@/context/AuthContext";
import { useRouter } from "next/navigation";

interface NaverSection {
    heading: string;
    paragraphs: string[];
    highlight_box?: string;
}

interface NaverSummaryTable {
    title?: string;
    headers: string[];
    rows: string[][];
}

interface NaverMetric {
    label: string;
    value: string;
    tone?: "positive" | "negative" | "neutral" | string;
}

interface NaverBlogPost {
    title: string;
    subtitle?: string;
    intro: string;
    sections: NaverSection[];
    summary_table?: NaverSummaryTable | null;
    cta?: {
        badge?: string;
        heading?: string;
        description?: string;
        target_url?: string;
        button_label?: string;
    };
    hashtags: string[];
    thumbnail_card?: {
        badge?: string;
        main_title?: string;
        sub_title?: string;
        date_str?: string;
        metrics?: NaverMetric[];
    };
    summary_card?: {
        badge?: string;
        title?: string;
        bullets?: string[];
        footer_note?: string;
    };
    disclaimer?: string;
}

interface DailyPreset {
    id: string;
    mode: "market" | "stock" | "calculator" | "custom";
    badge: string;
    title: string;
    desc: string;
    topic: string;
    stock_query: string;
    calc_type: "averaging" | "dividend" | "us_tax";
}

function escapeHtml(s: string): string {
    return String(s || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

function wrapCanvasText(
    ctx: CanvasRenderingContext2D,
    text: string,
    maxWidth: number,
    maxLines: number
): string[] {
    const clean = String(text || "").replace(/\s+/g, " ").trim();
    if (!clean) return [];
    const lines: string[] = [];
    let current = "";

    for (const ch of clean) {
        const test = current + ch;
        if (ctx.measureText(test).width > maxWidth && current.length > 0) {
            lines.push(current.trim());
            current = ch;
            if (lines.length >= maxLines) break;
        } else {
            current = test;
        }
    }
    if (current.trim() && lines.length < maxLines) {
        lines.push(current.trim());
    } else if (lines.length === maxLines && current.trim()) {
        const last = lines[maxLines - 1];
        if (!last.endsWith("…")) {
            lines[maxLines - 1] = last.slice(0, Math.max(1, last.length - 1)) + "…";
        }
    }
    return lines;
}

function drawRoundedRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
}

/**
 * 1200x1200 정사각 네이버 블로그 대표 썸네일 PNG 자동 생성 (0원 · 브라우저 Canvas)
 */
function renderThumbnailCardDataUrl(
    post: NaverBlogPost,
    mode: string
): string {
    const canvas = document.createElement("canvas");
    const W = 1200;
    const H = 1200;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) return "";

    const fontStack = "'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Sans KR', sans-serif";

    // 배경 그라데이션 (모드별 프리미엄 금융 톤)
    const grad = ctx.createLinearGradient(0, 0, W, H);
    if (mode === "calculator") {
        grad.addColorStop(0, "#051923");
        grad.addColorStop(0.55, "#0b2e3c");
        grad.addColorStop(1, "#042f2e");
    } else if (mode === "stock") {
        grad.addColorStop(0, "#0b1120");
        grad.addColorStop(0.55, "#172554");
        grad.addColorStop(1, "#0f172a");
    } else {
        grad.addColorStop(0, "#07131f");
        grad.addColorStop(0.55, "#0f2744");
        grad.addColorStop(1, "#062c2b");
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // 은은한 장식 글로우 & 격자선
    const glow1 = ctx.createRadialGradient(1020, 180, 40, 1020, 180, 460);
    glow1.addColorStop(0, "rgba(16, 185, 129, 0.28)");
    glow1.addColorStop(1, "rgba(16, 185, 129, 0)");
    ctx.fillStyle = glow1;
    ctx.fillRect(0, 0, W, H);

    const glow2 = ctx.createRadialGradient(160, 1040, 30, 160, 1040, 420);
    glow2.addColorStop(0, "rgba(56, 189, 248, 0.22)");
    glow2.addColorStop(1, "rgba(56, 189, 248, 0)");
    ctx.fillStyle = glow2;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = "rgba(255,255,255,0.04)";
    ctx.lineWidth = 1;
    for (let x = 80; x < W; x += 120) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
    }
    for (let y = 80; y < H; y += 120) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
    }

    // 바깥 테두리 프레임
    drawRoundedRect(ctx, 48, 48, W - 96, H - 96, 36);
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.lineWidth = 2;
    ctx.stroke();

    const thumb = post.thumbnail_card || {};
    const badgeText = thumb.badge || "오늘의 핵심 주식 노트";
    const dateText = thumb.date_str || "";

    // 상단 배지
    ctx.font = `800 30px ${fontStack}`;
    const badgeW = Math.min(540, ctx.measureText(badgeText).width + 64);
    drawRoundedRect(ctx, 104, 110, badgeW, 64, 32);
    ctx.fillStyle = "rgba(16, 185, 129, 0.22)";
    ctx.fill();
    ctx.strokeStyle = "rgba(52, 211, 153, 0.65)";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "#6ee7b7";
    ctx.textBaseline = "middle";
    ctx.fillText(badgeText, 136, 143);

    // 우상단 날짜
    if (dateText) {
        ctx.font = `700 26px ${fontStack}`;
        ctx.fillStyle = "rgba(226, 232, 240, 0.78)";
        const dw = ctx.measureText(dateText).width;
        ctx.fillText(dateText, W - 104 - dw, 143);
    }

    // 메인 타이틀
    const mainTitle = thumb.main_title || post.title;
    ctx.font = `900 76px ${fontStack}`;
    const titleLines = wrapCanvasText(ctx, mainTitle, W - 208, 3);
    ctx.fillStyle = "#ffffff";
    ctx.textBaseline = "top";
    let curY = 250;
    titleLines.forEach((line) => {
        ctx.fillText(line, 104, curY);
        curY += 102;
    });

    // 포인트 라인
    drawRoundedRect(ctx, 104, curY + 18, 130, 8, 4);
    ctx.fillStyle = "#34d399";
    ctx.fill();

    // 부제
    const subTitle = thumb.sub_title || post.subtitle || "";
    if (subTitle) {
        ctx.font = `600 36px ${fontStack}`;
        const subLines = wrapCanvasText(ctx, subTitle, W - 208, 2);
        ctx.fillStyle = "#cbd5e1";
        let sy = curY + 56;
        subLines.forEach((line) => {
            ctx.fillText(line, 104, sy);
            sy += 52;
        });
    }

    // 하단 3개 핵심 지표 박스
    const metrics = (thumb.metrics || []).slice(0, 3);
    if (metrics.length > 0) {
        const boxGap = 24;
        const totalW = W - 208;
        const boxW = (totalW - boxGap * (metrics.length - 1)) / metrics.length;
        const boxY = 785;
        const boxH = 215;

        metrics.forEach((m, idx) => {
            const bx = 104 + idx * (boxW + boxGap);
            drawRoundedRect(ctx, bx, boxY, boxW, boxH, 24);
            ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
            ctx.fill();
            ctx.strokeStyle =
                m.tone === "positive"
                    ? "rgba(52, 211, 153, 0.5)"
                    : m.tone === "negative"
                    ? "rgba(251, 113, 133, 0.5)"
                    : "rgba(148, 163, 184, 0.35)";
            ctx.lineWidth = 2;
            ctx.stroke();

            ctx.font = `700 25px ${fontStack}`;
            ctx.fillStyle = "#94a3b8";
            ctx.textBaseline = "top";
            const labelLines = wrapCanvasText(ctx, m.label, boxW - 44, 1);
            ctx.fillText(labelLines[0] || "", bx + 24, boxY + 34);

            ctx.font = `900 36px ${fontStack}`;
            ctx.fillStyle =
                m.tone === "positive"
                    ? "#6ee7b7"
                    : m.tone === "negative"
                    ? "#fda4af"
                    : "#f8fafc";
            const valLines = wrapCanvasText(ctx, m.value, boxW - 44, 2);
            let vy = boxY + 94;
            valLines.forEach((vl) => {
                ctx.fillText(vl, bx + 24, vy);
                vy += 46;
            });
        });
    }

    // 최하단 브랜드 워터마크 바
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(104, 1058);
    ctx.lineTo(W - 104, 1058);
    ctx.stroke();

    ctx.font = `800 28px ${fontStack}`;
    ctx.fillStyle = "#e2e8f0";
    ctx.textBaseline = "middle";
    ctx.fillText("스마트 투자 비서 · AI 주식 데이터 리포트", 104, 1104);

    ctx.font = `700 26px ${fontStack}`;
    ctx.fillStyle = "#34d399";
    const domain = "stock-trend-program.co.kr";
    const domW = ctx.measureText(domain).width;
    ctx.fillText(domain, W - 104 - domW, 1104);

    return canvas.toDataURL("image/png");
}

/**
 * 1200x900 본문 삽입용 핵심 요약 카드 PNG 자동 생성 (밝은 화이트 에디토리얼 톤 — 네이버 블로그 본문 가독성 최적화)
 */
function renderSummaryCardDataUrl(post: NaverBlogPost): string {
    const canvas = document.createElement("canvas");
    const W = 1200;
    const H = 900;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) return "";

    const fontStack = "'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Sans KR', sans-serif";

    // 깔끔한 화이트/슬레이트 배경
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(0, 0, W, H);

    // 카드 본체
    drawRoundedRect(ctx, 44, 44, W - 88, H - 88, 32);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 2;
    ctx.stroke();

    // 상단 에메랄드 강조 바
    const barGrad = ctx.createLinearGradient(44, 44, W - 44, 44);
    barGrad.addColorStop(0, "#059669");
    barGrad.addColorStop(1, "#0284c7");
    ctx.fillStyle = barGrad;
    drawRoundedRect(ctx, 44, 44, W - 88, 22, 16);
    ctx.fill();

    const sc = post.summary_card || {};
    const badgeText = sc.badge || "오늘의 핵심 3줄 요약";

    // 배지
    ctx.font = `800 26px ${fontStack}`;
    const bw = Math.min(460, ctx.measureText(badgeText).width + 52);
    drawRoundedRect(ctx, 96, 102, bw, 52, 26);
    ctx.fillStyle = "#ecfdf5";
    ctx.fill();
    ctx.strokeStyle = "#6ee7b7";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#047857";
    ctx.textBaseline = "middle";
    ctx.fillText(badgeText, 122, 129);

    // 카드 제목
    ctx.font = `900 44px ${fontStack}`;
    ctx.fillStyle = "#0f172a";
    ctx.textBaseline = "top";
    const titleLines = wrapCanvasText(ctx, sc.title || post.title, W - 192, 2);
    let cy = 180;
    titleLines.forEach((l) => {
        ctx.fillText(l, 96, cy);
        cy += 58;
    });

    // 3줄 핵심 요약 카드 박스
    const bullets = (sc.bullets && sc.bullets.length > 0
        ? sc.bullets
        : post.sections.map((s) => s.highlight_box || s.heading)
    ).slice(0, 3);

    let by = Math.max(310, cy + 20);
    bullets.forEach((bullet, idx) => {
        const rowH = 132;
        drawRoundedRect(ctx, 96, by, W - 192, rowH, 20);
        ctx.fillStyle = idx === 0 ? "#f0fdf4" : idx === 1 ? "#f0f9ff" : "#faf5ff";
        ctx.fill();
        ctx.strokeStyle = idx === 0 ? "#a7f3d0" : idx === 1 ? "#bae6fd" : "#e9d5ff";
        ctx.lineWidth = 2;
        ctx.stroke();

        // 번호 원
        ctx.beginPath();
        ctx.arc(154, by + rowH / 2, 30, 0, Math.PI * 2);
        ctx.fillStyle = idx === 0 ? "#059669" : idx === 1 ? "#0284c7" : "#7c3aed";
        ctx.fill();

        ctx.font = `900 26px ${fontStack}`;
        ctx.fillStyle = "#ffffff";
        ctx.textBaseline = "middle";
        const numStr = `0${idx + 1}`;
        const nw = ctx.measureText(numStr).width;
        ctx.fillText(numStr, 154 - nw / 2, by + rowH / 2 + 1);

        // 본문 텍스트
        ctx.font = `700 31px ${fontStack}`;
        ctx.fillStyle = "#1e293b";
        ctx.textBaseline = "top";
        const bLines = wrapCanvasText(ctx, bullet, W - 340, 2);
        const startTextY = bLines.length === 1 ? by + 48 : by + 26;
        bLines.forEach((bl, bi) => {
            ctx.fillText(bl, 208, startTextY + bi * 42);
        });

        by += rowH + 22;
    });

    // 하단 워터마크
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(96, H - 122);
    ctx.lineTo(W - 96, H - 122);
    ctx.stroke();

    ctx.font = `700 24px ${fontStack}`;
    ctx.fillStyle = "#475569";
    ctx.textBaseline = "middle";
    ctx.fillText(
        sc.footer_note || "무료 주식 계산기 · 실시간 수급/공시 데이터 — stock-trend-program.co.kr",
        96,
        H - 86
    );

    return canvas.toDataURL("image/png");
}

/**
 * 네이버 스마트에디터 ONE에 Ctrl+V 했을 때 서식(소제목·표·강조박스·줄바꿈)이 깔끔하게 유지되는 HTML 생성
 */
function buildNaverSmartEditorHtml(post: NaverBlogPost): string {
    const parts: string[] = [];

    if (post.subtitle) {
        parts.push(
            `<p style="font-size:17px;font-weight:700;color:#047857;margin:0 0 14px 0;line-height:1.7;">${escapeHtml(post.subtitle)}</p>`
        );
    }

    if (post.intro) {
        parts.push(
            `<p style="font-size:15px;color:#1f2937;margin:0 0 22px 0;line-height:1.85;">${escapeHtml(post.intro).replace(/\n/g, "<br/>")}</p>`
        );
    }

    // 핵심 비교/데이터 표
    if (post.summary_table && post.summary_table.headers?.length > 0 && post.summary_table.rows?.length > 0) {
        const ths = post.summary_table.headers
            .map(
                (h) =>
                    `<th style="border:1px solid #cbd5e1;background-color:#ecfdf5;color:#065f46;font-weight:700;padding:10px 12px;text-align:center;font-size:14px;">${escapeHtml(h)}</th>`
            )
            .join("");
        const trs = post.summary_table.rows
            .map(
                (row) =>
                    `<tr>${row
                        .map(
                            (cell, ci) =>
                                `<td style="border:1px solid #cbd5e1;padding:9px 12px;font-size:14px;color:#1e293b;${
                                    ci === 0 ? "font-weight:700;background-color:#f8fafc;" : ""
                                }">${escapeHtml(cell)}</td>`
                        )
                        .join("")}</tr>`
            )
            .join("");
        parts.push(
            `<div style="margin:22px 0;">` +
                (post.summary_table.title
                    ? `<p style="font-size:15px;font-weight:700;color:#0f172a;margin:0 0 8px 0;">📊 ${escapeHtml(post.summary_table.title)}</p>`
                    : "") +
                `<table style="width:100%;border-collapse:collapse;margin-bottom:14px;"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>` +
                `</div>`
        );
    }

    // 본문 섹션들
    (post.sections || []).forEach((sec) => {
        parts.push(
            `<h3 style="font-size:18px;font-weight:800;color:#0f172a;border-left:4px solid #059669;padding-left:12px;margin:28px 0 12px 0;line-height:1.5;">${escapeHtml(sec.heading)}</h3>`
        );
        (sec.paragraphs || []).forEach((p) => {
            parts.push(
                `<p style="font-size:15px;color:#1f2937;margin:0 0 13px 0;line-height:1.85;">${escapeHtml(p).replace(/\n/g, "<br/>")}</p>`
            );
        });
        if (sec.highlight_box) {
            parts.push(
                `<blockquote style="margin:14px 0 20px 0;padding:13px 16px;background-color:#f0fdf4;border-left:4px solid #10b981;color:#065f46;font-size:14.5px;font-weight:700;line-height:1.7;">💡 ${escapeHtml(sec.highlight_box)}</blockquote>`
            );
        }
    });

    // 글 하단 단 1곳 깔끔한 사이트 유입 CTA (네이버 저품질 방지: 외부 링크 1개만!)
    if (post.cta) {
        const url = post.cta.target_url || "https://stock-trend-program.co.kr";
        parts.push(
            `<div style="margin:28px 0 18px 0;padding:18px;background-color:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;">` +
                `<p style="font-size:15px;font-weight:800;color:#0f172a;margin:0 0 6px 0;">📌 ${escapeHtml(post.cta.heading || "직접 무료로 계산·조회해 보기")}</p>` +
                (post.cta.description
                    ? `<p style="font-size:14px;color:#334155;margin:0 0 10px 0;line-height:1.7;">${escapeHtml(post.cta.description)}</p>`
                    : "") +
                `<p style="font-size:14.5px;font-weight:700;margin:0;">👉 <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" style="color:#059669;text-decoration:underline;">${escapeHtml(post.cta.button_label || url)} (${escapeHtml(url)})</a></p>` +
                `</div>`
        );
    }

    // 법적 안전 면책 문구
    if (post.disclaimer) {
        parts.push(
            `<p style="font-size:12.5px;color:#64748b;margin:18px 0 0 0;line-height:1.6;">${escapeHtml(post.disclaimer)}</p>`
        );
    }

    return `<div style="font-family:'Pretendard','Apple SD Gothic Neo','Malgun Gothic',sans-serif;max-width:720px;">${parts.join("\n")}</div>`;
}

function buildNaverPlainText(post: NaverBlogPost): string {
    const lines: string[] = [];
    if (post.subtitle) lines.push(post.subtitle, "");
    if (post.intro) lines.push(post.intro, "");

    if (post.summary_table && post.summary_table.rows?.length > 0) {
        if (post.summary_table.title) lines.push(`📊 ${post.summary_table.title}`);
        lines.push(post.summary_table.headers.join(" | "));
        post.summary_table.rows.forEach((r) => lines.push(r.join(" | ")));
        lines.push("");
    }

    (post.sections || []).forEach((sec) => {
        lines.push(`■ ${sec.heading}`);
        (sec.paragraphs || []).forEach((p) => lines.push(p));
        if (sec.highlight_box) lines.push(`💡 핵심 포인트: ${sec.highlight_box}`);
        lines.push("");
    });

    if (post.cta) {
        lines.push(`📌 ${post.cta.heading || "무료 도구 안내"}`);
        if (post.cta.description) lines.push(post.cta.description);
        lines.push(`👉 ${post.cta.button_label || "바로가기"}: ${post.cta.target_url || "https://stock-trend-program.co.kr"}`);
        lines.push("");
    }

    if (post.disclaimer) lines.push(post.disclaimer);
    return lines.join("\n");
}

export default function MarketingAdminPage() {
    const { user: currentUser, isLoading: authLoading } = useAuth();
    const router = useRouter();

    const [activeStudioTab, setActiveStudioTab] = useState<"naver" | "sns">("naver");

    // ── 탭 1: 네이버 블로그 30초 발행 스튜디오 상태 ──
    const [presetsLoading, setPresetsLoading] = useState(false);
    const [marketSnap, setMarketSnap] = useState<any>(null);
    const [dailyPresets, setDailyPresets] = useState<DailyPreset[]>([]);

    const [naverMode, setNaverMode] = useState<"market" | "stock" | "calculator" | "custom">("market");
    const [naverTopic, setNaverTopic] = useState("");
    const [naverStockQuery, setNaverStockQuery] = useState("");
    const [naverCalcType, setNaverCalcType] = useState<"averaging" | "dividend" | "us_tax">("us_tax");
    const [naverTone, setNaverTone] = useState<"friendly" | "professional" | "story">("friendly");

    const [naverLoading, setNaverLoading] = useState(false);
    const [naverResult, setNaverResult] = useState<{
        post: NaverBlogPost;
        data_sources: string[];
        generated_at: string;
        mode: string;
    } | null>(null);
    const [thumbImgUrl, setThumbImgUrl] = useState<string>("");
    const [summaryImgUrl, setSummaryImgUrl] = useState<string>("");
    const [doneSteps, setDoneSteps] = useState<Record<string, boolean>>({});
    const [toastMsg, setToastMsg] = useState<string>("");

    // ── 탭 2: 기존 SNS 멀티채널 홍보 봇 상태 ──
    const [keyword, setKeyword] = useState("");
    const [tone, setTone] = useState("aggressive");
    const [loading, setLoading] = useState(false);
    const [result, setResult] = useState<any>(null);
    const [copied, setCopied] = useState<string | null>(null);

    // [Security] Strict administrator check
    useEffect(() => {
        if (!authLoading) {
            if (!currentUser) {
                router.push("/");
            } else {
                const email = currentUser.email?.toLowerCase();
                if (email !== "rnfjr@gmail.com" && email !== "rnfjrlakdmf@gmail.com") {
                    alert("🛑 접근 권한이 없습니다. 관리자 전용 마케팅 도구입니다.");
                    router.push("/");
                }
            }
        }
    }, [currentUser, authLoading, router]);

    const showToast = (msg: string) => {
        setToastMsg(msg);
        setTimeout(() => setToastMsg(""), 3200);
    };

    const loadDailyPresets = useCallback(async (force = false) => {
        setPresetsLoading(true);
        try {
            const res = await fetch(
                `${API_BASE_URL}/api/marketing/naver-daily-presets${force ? "?force=true" : ""}`,
                { cache: "no-store" }
            );
            if (res.ok) {
                const json = await res.json();
                if (json?.status === "success") {
                    setMarketSnap(json.market_snapshot || null);
                    setDailyPresets(json.presets || []);
                }
            }
        } catch (e) {
            console.error("Failed to fetch daily presets:", e);
        } finally {
            setPresetsLoading(false);
        }
    }, []);

    useEffect(() => {
        if (!authLoading && currentUser) {
            loadDailyPresets(false);
        }
    }, [authLoading, currentUser, loadDailyPresets]);

    const handleGenerateNaverBlog = async (override?: {
        mode?: "market" | "stock" | "calculator" | "custom";
        topic?: string;
        stock_query?: string;
        calc_type?: "averaging" | "dividend" | "us_tax";
    }) => {
        const useMode = override?.mode ?? naverMode;
        const useTopic = override?.topic ?? naverTopic;
        const useStock = override?.stock_query ?? naverStockQuery;
        const useCalc = override?.calc_type ?? naverCalcType;

        if (useMode === "stock" && !useStock.trim() && !useTopic.trim()) {
            alert("분석할 종목명 또는 종목코드를 입력해 주세요! (예: 삼성전자, 자이에스앤디, NVDA)");
            return;
        }
        if (useMode === "custom" && !useTopic.trim()) {
            alert("작성할 블로그 주제를 입력해 주세요!");
            return;
        }

        setNaverLoading(true);
        setNaverResult(null);
        setThumbImgUrl("");
        setSummaryImgUrl("");
        setDoneSteps({});

        try {
            const res = await fetch(`${API_BASE_URL}/api/marketing/naver-blog`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    mode: useMode,
                    topic: useTopic,
                    stock_query: useStock,
                    calc_type: useCalc,
                    tone: naverTone,
                }),
            });
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data?.detail || "네이버 블로그 원고 생성 오류");
            }
            setNaverResult({
                post: data.post,
                data_sources: data.data_sources || [],
                generated_at: data.generated_at || "",
                mode: data.mode || useMode,
            });
            // 브라우저 Canvas로 0.1초 만에 고화질 PNG 2장 즉시 생성
            const tUrl = renderThumbnailCardDataUrl(data.post, data.mode || useMode);
            const sUrl = renderSummaryCardDataUrl(data.post);
            setThumbImgUrl(tUrl);
            setSummaryImgUrl(sUrl);
            showToast("✅ 네이버 블로그 원고 + 카드 이미지 2장 준비 완료!");
        } catch (e: any) {
            alert(`원고 생성 중 오류가 발생했습니다: ${e?.message || e}`);
        } finally {
            setNaverLoading(false);
        }
    };

    const handleClickPreset = (preset: DailyPreset) => {
        setNaverMode(preset.mode);
        setNaverTopic(preset.topic);
        setNaverStockQuery(preset.stock_query);
        setNaverCalcType(preset.calc_type);
        handleGenerateNaverBlog({
            mode: preset.mode,
            topic: preset.topic,
            stock_query: preset.stock_query,
            calc_type: preset.calc_type,
        });
    };

    const downloadDataUrl = (dataUrl: string, filename: string, stepKey: string) => {
        if (!dataUrl) return;
        const a = document.createElement("a");
        a.href = dataUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setDoneSteps((prev) => ({ ...prev, [stepKey]: true }));
        showToast(`📥 ${filename} 저장 완료! 네이버 블로그에 드래그해서 넣으세요.`);
    };

    const copyNaverTitle = async () => {
        if (!naverResult?.post?.title) return;
        await navigator.clipboard.writeText(naverResult.post.title);
        setDoneSteps((prev) => ({ ...prev, title: true }));
        showToast("📋 제목 복사 완료! 네이버 제목 칸에 Ctrl+V 하세요.");
    };

    const copyNaverRichBody = async () => {
        if (!naverResult?.post) return;
        const htmlStr = buildNaverSmartEditorHtml(naverResult.post);
        const plainStr = buildNaverPlainText(naverResult.post);
        try {
            if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
                const item = new ClipboardItem({
                    "text/html": new Blob([htmlStr], { type: "text/html" }),
                    "text/plain": new Blob([plainStr], { type: "text/plain" }),
                });
                await navigator.clipboard.write([item]);
            } else {
                await navigator.clipboard.writeText(plainStr);
            }
            setDoneSteps((prev) => ({ ...prev, body: true }));
            showToast("📋 서식 포함 본문 복사 완료! 네이버 스마트에디터에 Ctrl+V 하세요.");
        } catch {
            await navigator.clipboard.writeText(plainStr);
            setDoneSteps((prev) => ({ ...prev, body: true }));
            showToast("📋 본문 복사 완료! 네이버 본문 칸에 Ctrl+V 하세요.");
        }
    };

    const copyNaverPlainBody = async () => {
        if (!naverResult?.post) return;
        await navigator.clipboard.writeText(buildNaverPlainText(naverResult.post));
        setDoneSteps((prev) => ({ ...prev, body: true }));
        showToast("📄 순수 텍스트 본문 복사 완료!");
    };

    const copyNaverTags = async () => {
        if (!naverResult?.post?.hashtags?.length) return;
        const tagLine = naverResult.post.hashtags.map((t) => `#${t.replace(/^#+/, "")}`).join(" ");
        await navigator.clipboard.writeText(tagLine);
        setDoneSteps((prev) => ({ ...prev, tags: true }));
        showToast("🏷️ 해시태그 10개 복사 완료! 네이버 발행 창 태그 칸에 붙여넣으세요.");
    };

    // ── 탭 2 기존 핸들러 ──
    const handleGenerate = async () => {
        if (!keyword.trim()) {
            alert("키워드 또는 주제를 입력해주세요.");
            return;
        }
        setLoading(true);
        setResult(null);
        try {
            const res = await fetch(`${API_BASE_URL}/api/marketing/generate`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ keyword, tone }),
            });
            if (!res.ok) throw new Error("API 오류 발생");
            const data = await res.json();
            setResult(data);
        } catch (e) {
            alert("마케팅 문구 생성에 실패했습니다. 잠시 후 다시 시도해주세요.");
            console.error(e);
        } finally {
            setLoading(false);
        }
    };

    const handleAutoKeyword = async () => {
        setKeyword("🔥 오늘 실시간 트렌드 분석 중...");
        try {
            const res = await fetch(`${API_BASE_URL}/api/marketing/auto-keyword`);
            if (res.ok) {
                const data = await res.json();
                setKeyword(data.keyword);
            } else {
                setKeyword("오늘 코스피·코스닥 핵심 주도주 및 수급 정리");
            }
        } catch {
            setKeyword("오늘 증시 핵심 테마 및 무료 주식 계산기 활용법");
        }
    };

    const handleCopy = (text: string, id: string) => {
        navigator.clipboard.writeText(text);
        setCopied(id);
        setTimeout(() => setCopied(null), 2000);
    };

    const completedCount = ["thumb", "summary", "title", "body", "tags"].filter((k) => doneSteps[k]).length;
    const todaySlug = new Date().toISOString().slice(0, 10).replace(/-/g, "");

    if (authLoading) return <div className="min-h-screen bg-[#070b14]" />;

    return (
        <div className="min-h-screen bg-[#070b14] text-white pb-24">
            <Header
                title="네이버 블로그 30초 발행 스튜디오 (관리자)"
                subtitle="실제 오늘 시세·수급·DART 공시·계산기 데이터로 네이버 SEO 원고와 고화질 카드 이미지 2장을 즉시 생성합니다."
            />

            {toastMsg && (
                <div className="fixed bottom-6 right-6 z-50 bg-emerald-600 text-white px-5 py-3 rounded-2xl shadow-2xl border border-emerald-300/40 font-bold text-sm flex items-center gap-2 animate-in fade-in slide-in-from-bottom-4">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{toastMsg}</span>
                </div>
            )}

            <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
                {/* 상단 스튜디오 모드 탭 */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="inline-flex bg-slate-900/90 border border-white/10 rounded-2xl p-1.5 gap-1">
                        <button
                            type="button"
                            onClick={() => setActiveStudioTab("naver")}
                            className={`px-4 py-2 rounded-xl text-sm font-black transition-all cursor-pointer flex items-center gap-2 ${
                                activeStudioTab === "naver"
                                    ? "bg-emerald-500 text-slate-950 shadow-lg"
                                    : "text-zinc-300 hover:text-white hover:bg-white/5"
                            }`}
                        >
                            <span>🟢</span>
                            <span>네이버 블로그 30초 발행 스튜디오</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveStudioTab("sns")}
                            className={`px-4 py-2 rounded-xl text-sm font-black transition-all cursor-pointer flex items-center gap-2 ${
                                activeStudioTab === "sns"
                                    ? "bg-indigo-500 text-white shadow-lg"
                                    : "text-zinc-300 hover:text-white hover:bg-white/5"
                            }`}
                        >
                            <Megaphone className="w-4 h-4" />
                            <span>SNS 멀티채널 (스레드·쇼츠·커뮤니티)</span>
                        </button>
                    </div>

                    <a
                        href="https://blog.naver.com/GoBlogWrite.naver"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-400/40 text-emerald-200 font-black text-xs sm:text-sm transition-colors"
                    >
                        <span>✍️ 네이버 블로그 글쓰기 바로 열기</span>
                        <ExternalLink className="w-4 h-4" />
                    </a>
                </div>

                {/* ================================================================= */}
                {/* 탭 1: 네이버 블로그 30초 발행 스튜디오 */}
                {/* ================================================================= */}
                {activeStudioTab === "naver" && (
                    <div className="space-y-6">
                        {/* 1) 오늘의 실시간 시장 스냅샷 + 원클릭 추천 원고 3종 */}
                        <div className="bg-gradient-to-br from-slate-900/95 via-[#0d1829] to-slate-900/95 border border-emerald-500/30 rounded-3xl p-5 sm:p-6 space-y-4 shadow-xl">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2 flex-wrap">
                                    <span className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-xs font-black">
                                        📅 오늘의 자동 추천 원고 3선
                                    </span>
                                    {marketSnap && (
                                        <span className="text-xs text-zinc-300 font-bold">
                                            코스피{" "}
                                            <span className={marketSnap.kospi?.ratio >= 0 ? "text-emerald-300" : "text-rose-300"}>
                                                {marketSnap.kospi?.price} ({marketSnap.kospi?.ratio_str})
                                            </span>{" "}
                                            · 코스닥{" "}
                                            <span className={marketSnap.kosdaq?.ratio >= 0 ? "text-emerald-300" : "text-rose-300"}>
                                                {marketSnap.kosdaq?.price} ({marketSnap.kosdaq?.ratio_str})
                                            </span>{" "}
                                            <span className="text-zinc-500">({marketSnap.fetched_at})</span>
                                        </span>
                                    )}
                                </div>
                                <button
                                    type="button"
                                    onClick={() => loadDailyPresets(true)}
                                    disabled={presetsLoading}
                                    className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-zinc-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                                >
                                    <RefreshCw className={`w-3.5 h-3.5 ${presetsLoading ? "animate-spin" : ""}`} />
                                    <span>오늘 시장 새로고침</span>
                                </button>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                {dailyPresets.length > 0 ? (
                                    dailyPresets.map((p) => (
                                        <button
                                            key={p.id}
                                            type="button"
                                            onClick={() => handleClickPreset(p)}
                                            disabled={naverLoading}
                                            className="text-left bg-black/45 hover:bg-emerald-950/35 border border-white/10 hover:border-emerald-400/50 rounded-2xl p-4 space-y-2 transition-all cursor-pointer group disabled:opacity-50"
                                        >
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="text-[11px] font-black text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded-md">
                                                    {p.badge}
                                                </span>
                                                <span className="text-[11px] font-black text-cyan-300 group-hover:translate-x-0.5 transition-transform">
                                                    클릭 즉시 생성 →
                                                </span>
                                            </div>
                                            <div className="text-sm font-black text-white leading-snug break-keep">
                                                {p.title}
                                            </div>
                                            <p className="text-[11.5px] text-zinc-400 leading-relaxed break-keep">
                                                {p.desc}
                                            </p>
                                        </button>
                                    ))
                                ) : (
                                    <div className="col-span-3 py-6 text-center text-xs text-zinc-400">
                                        {presetsLoading ? "오늘의 실시간 증시 데이터로 추천 주제를 불러오는 중..." : "아래에서 원하는 모드를 직접 선택해 생성할 수 있습니다."}
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* 2) 직접 주제/종목/계산기 선택 생성 바 */}
                        <div className="bg-slate-900/80 border border-white/10 rounded-3xl p-5 sm:p-6 space-y-4">
                            <div className="flex flex-wrap items-center gap-2">
                                {[
                                    { id: "market", label: "📈 오늘 증시 시황", icon: TrendingUp },
                                    { id: "stock", label: "🔍 개별 종목 팩트체크 (수급·뉴스·DART)", icon: Search },
                                    { id: "calculator", label: "🧮 검색 효자 계산기·절세 가이드", icon: Calculator },
                                    { id: "custom", label: "✍️ 자유 주제 직접 입력", icon: PenTool },
                                ].map((m) => (
                                    <button
                                        key={m.id}
                                        type="button"
                                        onClick={() => setNaverMode(m.id as any)}
                                        className={`px-3.5 py-2 rounded-xl text-xs font-black border transition-all cursor-pointer ${
                                            naverMode === m.id
                                                ? "bg-emerald-500/20 border-emerald-400 text-emerald-200"
                                                : "bg-black/40 border-white/10 text-zinc-400 hover:text-white"
                                        }`}
                                    >
                                        {m.label}
                                    </button>
                                ))}
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                                {naverMode === "stock" && (
                                    <div className="md:col-span-4 space-y-1.5">
                                        <label className="text-xs font-bold text-zinc-400">종목명 또는 코드 (실시간 수급·DART 자동 조회)</label>
                                        <input
                                            type="text"
                                            value={naverStockQuery}
                                            onChange={(e) => setNaverStockQuery(e.target.value)}
                                            placeholder="예: 삼성전자, 자이에스앤디, 010140, NVDA"
                                            className="w-full bg-black border border-white/20 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-emerald-400"
                                        />
                                    </div>
                                )}

                                {naverMode === "calculator" && (
                                    <div className="md:col-span-4 space-y-1.5">
                                        <label className="text-xs font-bold text-zinc-400">계산기 주제 (100% 정확 수치 자동 시뮬레이션)</label>
                                        <select
                                            value={naverCalcType}
                                            onChange={(e) => setNaverCalcType(e.target.value as any)}
                                            className="w-full bg-black border border-white/20 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-emerald-400"
                                        >
                                            <option value="us_tax">🔥 미국주식 양도소득세 (250만 공제·연말 손익통산)</option>
                                            <option value="averaging">🧮 주식 물타기 평단가 &amp; 본전 탈출 시뮬레이션</option>
                                            <option value="dividend">💰 1억 원 월배당 실수령액 (일반계좌 vs ISA)</option>
                                        </select>
                                    </div>
                                )}

                                <div className={`${naverMode === "stock" || naverMode === "calculator" ? "md:col-span-4" : "md:col-span-8"} space-y-1.5`}>
                                    <label className="text-xs font-bold text-zinc-400">
                                        세부 주제 / 추가 키워드 {naverMode !== "custom" ? "(비워두면 자동 최적화)" : "(필수)"}
                                    </label>
                                    <input
                                        type="text"
                                        value={naverTopic}
                                        onChange={(e) => setNaverTopic(e.target.value)}
                                        placeholder={
                                            naverMode === "market"
                                                ? "비워두면 오늘 코스피·코스닥·주도주로 자동 작성"
                                                : naverMode === "stock"
                                                ? "예: 최근 수급 변화와 공시 핵심 체크"
                                                : naverMode === "calculator"
                                                ? "비워두면 네이버 검색 최적화 제목으로 자동 작성"
                                                : "예: 초보자가 꼭 알아야 할 PER·PBR 쉽게 보는 법"
                                        }
                                        className="w-full bg-black border border-white/20 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-emerald-400"
                                    />
                                </div>

                                <div className="md:col-span-2 space-y-1.5">
                                    <label className="text-xs font-bold text-zinc-400">블로그 말투</label>
                                    <select
                                        value={naverTone}
                                        onChange={(e) => setNaverTone(e.target.value as any)}
                                        className="w-full bg-black border border-white/20 rounded-xl px-3 py-3 text-sm text-white focus:outline-none focus:border-emerald-400"
                                    >
                                        <option value="friendly">😊 친절한 이웃형 (추천)</option>
                                        <option value="professional">💼 담백한 리서치형</option>
                                        <option value="story">💬 공감 스토리형</option>
                                    </select>
                                </div>

                                <div className="md:col-span-2 flex items-end">
                                    <button
                                        type="button"
                                        onClick={() => handleGenerateNaverBlog()}
                                        disabled={naverLoading}
                                        className="w-full bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:opacity-50 text-slate-950 font-black py-3 px-4 rounded-xl text-sm flex items-center justify-center gap-2 cursor-pointer shadow-lg transition-all"
                                    >
                                        {naverLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                                        <span>원고+이미지 생성</span>
                                    </button>
                                </div>
                            </div>
                        </div>

                        {/* 로딩 표시 */}
                        {naverLoading && (
                            <div className="bg-slate-900/70 border border-emerald-500/30 rounded-3xl py-16 flex flex-col items-center justify-center gap-4">
                                <Loader2 className="w-10 h-10 text-emerald-400 animate-spin" />
                                <div className="text-center space-y-1">
                                    <p className="text-base font-black text-white">실제 데이터 조회 + 네이버 SEO 원고 &amp; 카드 이미지 2장 생성 중...</p>
                                    <p className="text-xs text-zinc-400">리딩 금지어 차단 · 외부 링크 1곳 원칙 · 표/서식 HTML을 자동 조립하고 있습니다.</p>
                                </div>
                            </div>
                        )}

                        {/* 3) 생성 결과: 30초 컷 5단계 원클릭 툴바 + 실시간 미리보기 + 카드 이미지 2장 */}
                        {naverResult && (
                            <div className="space-y-5 animate-in fade-in slide-in-from-bottom-4 duration-500">
                                {/* 30초 발행 원클릭 체크리스트 바 */}
                                <div className="sticky top-3 z-30 bg-slate-950/95 backdrop-blur-xl border-2 border-emerald-500/50 rounded-2xl p-4 shadow-2xl space-y-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <span className="px-2.5 py-1 rounded-lg bg-emerald-500 text-slate-950 text-xs font-black">
                                                ⏱️ 30초 발행 순서 ({completedCount}/5 완료)
                                            </span>
                                            <span className="text-xs text-emerald-200 font-bold">
                                                1→5번 버튼을 순서대로 눌러 네이버 블로그에 붙여넣고 발행만 누르세요!
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-2 text-[11px] text-zinc-400 flex-wrap">
                                            <span className="inline-flex items-center gap-1 text-emerald-300 font-bold">
                                                <ShieldCheck className="w-3.5 h-3.5" />
                                                외부링크 1개 준수 · 저품질 안전
                                            </span>
                                            {naverResult.data_sources.length > 0 && (
                                                <span>· 반영 데이터: {naverResult.data_sources.join(", ")}</span>
                                            )}
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                                        <button
                                            type="button"
                                            onClick={() => downloadDataUrl(thumbImgUrl, `naver_thumb_${todaySlug}.png`, "thumb")}
                                            className={`px-3 py-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 border cursor-pointer transition-all ${
                                                doneSteps.thumb
                                                    ? "bg-emerald-500/25 border-emerald-400 text-emerald-200"
                                                    : "bg-white/5 hover:bg-white/15 border-white/15 text-white"
                                            }`}
                                        >
                                            <Download className="w-3.5 h-3.5" />
                                            <span>{doneSteps.thumb ? "✅ 1. 썸네일 완료" : "1. 썸네일 저장"}</span>
                                        </button>

                                        <button
                                            type="button"
                                            onClick={() => downloadDataUrl(summaryImgUrl, `naver_summary_${todaySlug}.png`, "summary")}
                                            className={`px-3 py-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 border cursor-pointer transition-all ${
                                                doneSteps.summary
                                                    ? "bg-emerald-500/25 border-emerald-400 text-emerald-200"
                                                    : "bg-white/5 hover:bg-white/15 border-white/15 text-white"
                                            }`}
                                        >
                                            <ImageIcon className="w-3.5 h-3.5" />
                                            <span>{doneSteps.summary ? "✅ 2. 요약카드 완료" : "2. 요약카드 저장"}</span>
                                        </button>

                                        <button
                                            type="button"
                                            onClick={copyNaverTitle}
                                            className={`px-3 py-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 border cursor-pointer transition-all ${
                                                doneSteps.title
                                                    ? "bg-emerald-500/25 border-emerald-400 text-emerald-200"
                                                    : "bg-white/5 hover:bg-white/15 border-white/15 text-white"
                                            }`}
                                        >
                                            <Copy className="w-3.5 h-3.5" />
                                            <span>{doneSteps.title ? "✅ 3. 제목 복사됨" : "3. 제목 복사"}</span>
                                        </button>

                                        <button
                                            type="button"
                                            onClick={copyNaverRichBody}
                                            className={`px-3 py-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 border cursor-pointer transition-all ${
                                                doneSteps.body
                                                    ? "bg-emerald-500/25 border-emerald-400 text-emerald-200"
                                                    : "bg-emerald-500 hover:bg-emerald-400 border-emerald-300 text-slate-950"
                                            }`}
                                        >
                                            <FileText className="w-3.5 h-3.5" />
                                            <span>{doneSteps.body ? "✅ 4. 본문 복사됨" : "4. 본문(서식) 복사"}</span>
                                        </button>

                                        <button
                                            type="button"
                                            onClick={copyNaverTags}
                                            className={`px-3 py-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 border cursor-pointer transition-all ${
                                                doneSteps.tags
                                                    ? "bg-emerald-500/25 border-emerald-400 text-emerald-200"
                                                    : "bg-white/5 hover:bg-white/15 border-white/15 text-white"
                                            }`}
                                        >
                                            <Tag className="w-3.5 h-3.5" />
                                            <span>{doneSteps.tags ? "✅ 5. 태그 복사됨" : "5. 태그 10개 복사"}</span>
                                        </button>

                                        <a
                                            href="https://blog.naver.com/GoBlogWrite.naver"
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="px-3 py-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-200 transition-all"
                                        >
                                            <span>네이버 글쓰기</span>
                                            <ExternalLink className="w-3.5 h-3.5" />
                                        </a>
                                    </div>
                                </div>

                                {/* 좌측: 네이버 블로그 본문 미리보기 / 우측: 카드 이미지 2장 미리보기 */}
                                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                                    {/* 좌측 7칸: 네이버 블로그 실제 스타일 미리보기 */}
                                    <div className="lg:col-span-7 bg-white text-slate-900 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-5">
                                        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-200">
                                            <span className="px-2.5 py-1 rounded-md bg-emerald-100 text-emerald-800 text-xs font-black">
                                                네이버 스마트에디터 미리보기
                                            </span>
                                            <button
                                                type="button"
                                                onClick={copyNaverPlainBody}
                                                className="text-xs font-bold text-slate-500 hover:text-slate-900 underline cursor-pointer"
                                            >
                                                서식 없이 순수 텍스트만 복사
                                            </button>
                                        </div>

                                        <h1 className="text-xl sm:text-2xl font-black text-slate-950 leading-snug break-keep">
                                            {naverResult.post.title}
                                        </h1>

                                        {naverResult.post.subtitle && (
                                            <p className="text-sm sm:text-base font-bold text-emerald-700 leading-relaxed break-keep">
                                                {naverResult.post.subtitle}
                                            </p>
                                        )}

                                        <p className="text-sm sm:text-[15px] text-slate-700 leading-8 whitespace-pre-line break-keep">
                                            {naverResult.post.intro}
                                        </p>

                                        {/* 검증된 데이터 비교표 */}
                                        {naverResult.post.summary_table && naverResult.post.summary_table.rows?.length > 0 && (
                                            <div className="space-y-2 py-2">
                                                {naverResult.post.summary_table.title && (
                                                    <div className="text-sm font-black text-slate-900">
                                                        📊 {naverResult.post.summary_table.title}
                                                    </div>
                                                )}
                                                <div className="overflow-x-auto rounded-xl border border-slate-200">
                                                    <table className="w-full text-xs sm:text-sm border-collapse">
                                                        <thead>
                                                            <tr className="bg-emerald-50 text-emerald-900">
                                                                {naverResult.post.summary_table.headers.map((h, i) => (
                                                                    <th key={i} className="border border-slate-200 px-3 py-2.5 font-extrabold text-center">
                                                                        {h}
                                                                    </th>
                                                                ))}
                                                            </tr>
                                                        </thead>
                                                        <tbody>
                                                            {naverResult.post.summary_table.rows.map((row, ri) => (
                                                                <tr key={ri} className="hover:bg-slate-50">
                                                                    {row.map((cell, ci) => (
                                                                        <td
                                                                            key={ci}
                                                                            className={`border border-slate-200 px-3 py-2 text-slate-800 ${
                                                                                ci === 0 ? "font-bold bg-slate-50/70" : ""
                                                                            }`}
                                                                        >
                                                                            {cell}
                                                                        </td>
                                                                    ))}
                                                                </tr>
                                                            ))}
                                                        </tbody>
                                                    </table>
                                                </div>
                                            </div>
                                        )}

                                        {/* 본문 섹션 */}
                                        <div className="space-y-6">
                                            {naverResult.post.sections.map((sec, idx) => (
                                                <div key={idx} className="space-y-3">
                                                    <h2 className="text-base sm:text-lg font-black text-slate-950 border-l-4 border-emerald-600 pl-3 leading-snug">
                                                        {sec.heading}
                                                    </h2>
                                                    {sec.paragraphs.map((p, pi) => (
                                                        <p key={pi} className="text-sm sm:text-[15px] text-slate-700 leading-8 break-keep">
                                                            {p}
                                                        </p>
                                                    ))}
                                                    {sec.highlight_box && (
                                                        <blockquote className="bg-emerald-50 border-l-4 border-emerald-500 px-4 py-3 rounded-r-xl text-sm font-bold text-emerald-900 leading-relaxed break-keep">
                                                            💡 {sec.highlight_box}
                                                        </blockquote>
                                                    )}
                                                </div>
                                            ))}
                                        </div>

                                        {/* 본 사이트 유입 다리 CTA (단 1곳) */}
                                        {naverResult.post.cta && (
                                            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-2">
                                                <div className="text-sm font-black text-slate-900">
                                                    📌 {naverResult.post.cta.heading || "무료 도구 안내"}
                                                </div>
                                                {naverResult.post.cta.description && (
                                                    <p className="text-xs sm:text-sm text-slate-600 leading-relaxed break-keep">
                                                        {naverResult.post.cta.description}
                                                    </p>
                                                )}
                                                <div className="text-sm font-black text-emerald-700 underline break-all">
                                                    👉 {naverResult.post.cta.button_label} ({naverResult.post.cta.target_url})
                                                </div>
                                            </div>
                                        )}

                                        {/* 해시태그 미리보기 */}
                                        <div className="pt-3 border-t border-slate-200 space-y-2">
                                            <div className="text-xs font-black text-slate-500">🏷️ 네이버 블로그 검색 추천 태그 (10개)</div>
                                            <div className="flex flex-wrap gap-1.5">
                                                {naverResult.post.hashtags.map((tag, ti) => (
                                                    <span
                                                        key={ti}
                                                        className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-bold"
                                                    >
                                                        #{tag}
                                                    </span>
                                                ))}
                                            </div>
                                        </div>

                                        {/* 법적 면책 문구 */}
                                        {naverResult.post.disclaimer && (
                                            <p className="text-xs text-slate-400 leading-relaxed pt-2 border-t border-slate-100">
                                                {naverResult.post.disclaimer}
                                            </p>
                                        )}
                                    </div>

                                    {/* 우측 5칸: 자동 생성된 고화질 PNG 카드 이미지 2장 */}
                                    <div className="lg:col-span-5 space-y-5">
                                        <div className="bg-slate-900/90 border border-white/10 rounded-3xl p-5 space-y-3">
                                            <div className="flex items-center justify-between gap-2">
                                                <div>
                                                    <div className="text-xs font-black text-emerald-300">이미지 1 · 대표 썸네일 (1200×1200)</div>
                                                    <p className="text-[11px] text-zinc-400">네이버 검색 피드에 가장 예쁘게 뜨는 정사각 비율</p>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => downloadDataUrl(thumbImgUrl, `naver_thumb_${todaySlug}.png`, "thumb")}
                                                    className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center gap-1 cursor-pointer shrink-0"
                                                >
                                                    <Download className="w-3.5 h-3.5" />
                                                    <span>PNG 저장</span>
                                                </button>
                                            </div>
                                            {thumbImgUrl && (
                                                <img
                                                    src={thumbImgUrl}
                                                    alt="네이버 블로그 썸네일 미리보기"
                                                    className="w-full rounded-2xl border border-white/10 shadow-xl"
                                                />
                                            )}
                                        </div>

                                        <div className="bg-slate-900/90 border border-white/10 rounded-3xl p-5 space-y-3">
                                            <div className="flex items-center justify-between gap-2">
                                                <div>
                                                    <div className="text-xs font-black text-sky-300">이미지 2 · 본문 핵심 3줄 요약 카드 (1200×900)</div>
                                                    <p className="text-[11px] text-zinc-400">본문 중간에 넣으면 체류시간과 저장률이 올라갑니다</p>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => downloadDataUrl(summaryImgUrl, `naver_summary_${todaySlug}.png`, "summary")}
                                                    className="px-3 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-xs flex items-center gap-1 cursor-pointer shrink-0"
                                                >
                                                    <Download className="w-3.5 h-3.5" />
                                                    <span>PNG 저장</span>
                                                </button>
                                            </div>
                                            {summaryImgUrl && (
                                                <img
                                                    src={summaryImgUrl}
                                                    alt="네이버 블로그 요약 카드 미리보기"
                                                    className="w-full rounded-2xl border border-white/10 shadow-xl"
                                                />
                                            )}
                                        </div>

                                        <div className="bg-amber-500/10 border border-amber-400/30 rounded-2xl p-4 space-y-1.5 text-xs">
                                            <div className="font-black text-amber-300 flex items-center gap-1.5">
                                                <AlertTriangle className="w-4 h-4 shrink-0" />
                                                <span>네이버 상위노출 3초 팁</span>
                                            </div>
                                            <ul className="text-amber-100/85 space-y-1 list-disc pl-4 leading-relaxed">
                                                <li>썸네일 이미지를 <strong>맨 위 대표사진</strong>으로, 요약 카드를 본문 중간에 넣으세요.</li>
                                                <li>대표님 한 줄 소감(1~2문장)만 덧붙이면 네이버가 100% 직접 작성 글로 우대합니다!</li>
                                                <li>외부 사이트 링크는 <strong>맨 아래 1곳만</strong> 유지하는 것이 저품질 예방에 가장 좋습니다.</li>
                                            </ul>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {/* ================================================================= */}
                {/* 탭 2: 기존 SNS 멀티채널 홍보 봇 (스레드 · 쇼츠 · 커뮤니티) */}
                {/* ================================================================= */}
                {activeStudioTab === "sns" && (
                    <div className="space-y-6">
                        <div className="bg-white/5 border border-white/10 rounded-3xl p-6 sm:p-8 backdrop-blur-xl">
                            <div className="flex flex-col md:flex-row gap-5">
                                <div className="flex-1 space-y-2">
                                    <div className="flex items-center justify-between">
                                        <label className="text-gray-400 font-bold text-sm">홍보 키워드 또는 주제</label>
                                        <button
                                            type="button"
                                            onClick={handleAutoKeyword}
                                            className="flex items-center gap-1 text-xs font-bold text-indigo-300 bg-indigo-500/15 hover:bg-indigo-500/25 px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
                                        >
                                            <Sparkles className="w-3 h-3" />
                                            오늘 실시간 키워드 자동 추천
                                        </button>
                                    </div>
                                    <input
                                        type="text"
                                        value={keyword}
                                        onChange={(e) => setKeyword(e.target.value)}
                                        placeholder="예: 연말 미국주식 양도세 계산법, 삼성전자 수급 변화"
                                        className="w-full bg-black border border-white/20 rounded-xl px-4 py-3 focus:outline-none focus:border-blue-500 transition-colors"
                                    />
                                </div>
                                <div className="w-full md:w-48 space-y-2">
                                    <label className="text-gray-400 font-bold text-sm">문구 분위기</label>
                                    <select
                                        value={tone}
                                        onChange={(e) => setTone(e.target.value)}
                                        className="w-full bg-black border border-white/20 rounded-xl px-4 py-3 focus:outline-none focus:border-blue-500 text-white cursor-pointer"
                                    >
                                        <option value="aggressive">🔥 호기심 자극형</option>
                                        <option value="professional">💼 전문가/논리적</option>
                                        <option value="emotional">🥺 감성/공감형</option>
                                    </select>
                                </div>
                                <div className="flex items-end">
                                    <button
                                        type="button"
                                        onClick={handleGenerate}
                                        disabled={loading}
                                        className="w-full md:w-auto bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 disabled:opacity-50 text-white font-black px-8 py-3 rounded-xl flex items-center justify-center gap-2 transition-all shadow-lg cursor-pointer"
                                    >
                                        {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Megaphone className="w-5 h-5" />}
                                        생성하기
                                    </button>
                                </div>
                            </div>
                        </div>

                        {loading && (
                            <div className="py-16 flex flex-col items-center justify-center space-y-4">
                                <Loader2 className="w-10 h-10 text-blue-400 animate-spin" />
                                <p className="text-gray-400 font-bold">스레드 · 쇼츠 · 커뮤니티 원고를 동시에 생성하는 중입니다...</p>
                            </div>
                        )}

                        {result && (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
                                {result.instagram && (
                                    <div className="bg-[#0d1424] border border-white/10 rounded-2xl p-5 flex flex-col hover:border-pink-500/50 transition-colors">
                                        <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-3">
                                            <div className="flex items-center gap-2">
                                                <div className="p-2 bg-pink-500/10 rounded-lg"><Instagram className="w-4 h-4 text-pink-400" /></div>
                                                <h3 className="font-bold text-white text-sm">스레드 / 인스타</h3>
                                            </div>
                                            <button type="button" onClick={() => handleCopy(`${result.instagram.title}\n\n${result.instagram.content}`, "instagram")} className="text-gray-400 hover:text-white cursor-pointer">
                                                {copied === "instagram" ? <CheckCircle2 className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4" />}
                                            </button>
                                        </div>
                                        <div className="flex-1 space-y-3 overflow-y-auto max-h-[420px] pr-1">
                                            <div className="font-bold text-pink-400 text-sm">{result.instagram.title}</div>
                                            <div className="text-gray-300 text-xs whitespace-pre-wrap leading-relaxed">{result.instagram.content}</div>
                                        </div>
                                    </div>
                                )}

                                {result.shorts && (
                                    <div className="bg-[#0d1424] border border-white/10 rounded-2xl p-5 flex flex-col hover:border-purple-500/50 transition-colors">
                                        <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-3">
                                            <div className="flex items-center gap-2">
                                                <div className="p-2 bg-purple-500/10 rounded-lg"><Video className="w-4 h-4 text-purple-400" /></div>
                                                <h3 className="font-bold text-white text-sm">유튜브 쇼츠 / 릴스</h3>
                                            </div>
                                            <button type="button" onClick={() => handleCopy(`${result.shorts.title}\n\n${result.shorts.script}`, "shorts")} className="text-gray-400 hover:text-white cursor-pointer">
                                                {copied === "shorts" ? <CheckCircle2 className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4" />}
                                            </button>
                                        </div>
                                        <div className="flex-1 space-y-3 overflow-y-auto max-h-[420px] pr-1">
                                            <div className="font-bold text-purple-400 text-sm">{result.shorts.title}</div>
                                            <div className="text-gray-300 text-xs whitespace-pre-wrap leading-relaxed">{result.shorts.script}</div>
                                        </div>
                                    </div>
                                )}

                                {result.community && (
                                    <div className="bg-[#0d1424] border border-white/10 rounded-2xl p-5 flex flex-col hover:border-blue-500/50 transition-colors">
                                        <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-3">
                                            <div className="flex items-center gap-2">
                                                <div className="p-2 bg-blue-500/10 rounded-lg"><MessageCircle className="w-4 h-4 text-blue-400" /></div>
                                                <h3 className="font-bold text-white text-sm">커뮤니티 공유용</h3>
                                            </div>
                                            <button type="button" onClick={() => handleCopy(`${result.community.title}\n\n${result.community.content}`, "community")} className="text-gray-400 hover:text-white cursor-pointer">
                                                {copied === "community" ? <CheckCircle2 className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4" />}
                                            </button>
                                        </div>
                                        <div className="flex-1 space-y-3 overflow-y-auto max-h-[420px] pr-1">
                                            <div className="font-bold text-blue-400 text-sm">{result.community.title}</div>
                                            <div className="text-gray-300 text-xs whitespace-pre-wrap leading-relaxed">{result.community.content}</div>
                                        </div>
                                    </div>
                                )}

                                {result.blog && (
                                    <div className="bg-[#0d1424] border border-white/10 rounded-2xl p-5 flex flex-col hover:border-green-500/50 transition-colors">
                                        <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-3">
                                            <div className="flex items-center gap-2">
                                                <div className="p-2 bg-green-500/10 rounded-lg"><FileText className="w-4 h-4 text-green-400" /></div>
                                                <h3 className="font-bold text-white text-sm">블로그 요약형</h3>
                                            </div>
                                            <button type="button" onClick={() => handleCopy(`${result.blog.title}\n\n${result.blog.content}`, "blog")} className="text-gray-400 hover:text-white cursor-pointer">
                                                {copied === "blog" ? <CheckCircle2 className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4" />}
                                            </button>
                                        </div>
                                        <div className="flex-1 space-y-3 overflow-y-auto max-h-[420px] pr-1">
                                            <div className="font-bold text-green-400 text-sm">{result.blog.title}</div>
                                            <div className="text-gray-300 text-xs whitespace-pre-wrap leading-relaxed">{result.blog.content}</div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}

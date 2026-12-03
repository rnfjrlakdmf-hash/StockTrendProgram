import { Metadata } from "next";
import { TrendingUp, Globe, Sparkles, BarChart2, ShieldCheck } from "lucide-react";
import KakaoRevenueAd from "@/components/KakaoRevenueAd";
import BlogListClient, { BlogPost } from "./BlogListClient";

export const metadata: Metadata = {
    title: "전문가 마켓 리서치 칼럼 · 국내·미국 증시 마감 시황 분석 | 스마트 투자 비서",
    description: "한국거래소(KRX) 코스피·코스닥과 뉴욕 나스닥·S&P500 마감 시황, 거시경제 지표 및 주요 산업별 실적·수급 데이터를 객관적으로 정리하는 무료 금융 리서치 칼럼입니다.",
    keywords: [
        "증시 시황",
        "국내 증시 마감",
        "미국 증시 마감",
        "코스피 시황",
        "코스닥 시황",
        "나스닥 시황",
        "S&P500 마감",
        "삼성전자 주가",
        "SK하이닉스 주가",
        "주식 시황 리포트",
        "Market View",
        "StockTrend"
    ],
    alternates: {
        canonical: '/blog',
    },
    openGraph: {
        title: "전문가 마켓 리서치 칼럼 · 국내·미국 증시 시황 분석",
        description: "국내·미국 증시 마감 시황과 거시경제·산업별 수급 데이터를 객관적으로 해설하는 금융 리서치 칼럼입니다.",
        url: 'https://stock-trend-program.co.kr/blog',
        siteName: '스마트 투자비서 StockTrend',
        locale: 'ko_KR',
        type: 'website',
        images: [
            {
                url: 'https://stock-trend-program.co.kr/api/og?title=오늘의+국내·미국+증시+마감+시황+리포트&subtitle=코스피+·+나스닥+·+반도체+핵심브리핑&tag=MarketView',
                width: 1200,
                height: 630,
                alt: '전문가 마켓 리서치 칼럼',
            }
        ]
    },
    twitter: {
        card: "summary_large_image",
        title: "전문가 마켓 리서치 칼럼 · 국내·미국 증시 시황 분석",
        description: "국내·미국 증시 마감 시황과 거시경제·산업별 핵심 데이터를 정리한 금융 리서치 칼럼",
        images: ['https://stock-trend-program.co.kr/api/og?title=오늘의+국내·미국+증시+마감+시황+리포트&subtitle=코스피+·+나스닥+·+반도체+핵심브리핑&tag=MarketView']
    }
};

import { STATIC_POSTS } from "@/lib/staticBlogPosts";
import { API_BASE_URL } from "@/lib/config";

export const revalidate = 60; // 60초마다 ISR (캐시 갱신)

async function getBlogPosts(page: number, limitPerPage: number) {
    // 1. 고품질 정적 블로그 25편을 기본 데이터셋으로 장착 (구글 애드센스 심사 통과 핵심 보증)
    const baseStaticPosts: BlogPost[] = STATIC_POSTS.slice(0, 13).map((p) => ({
        id: p.id,
        title: p.title,
        content: p.content,
        createdAt: new Date(p.createdAt),
        tags: p.tags || [],
        slug: p.slug || p.id,
        viewCount: p.viewCount || 1000,
    }));

    try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 4000);
        const baseUrl = API_BASE_URL || (typeof window === 'undefined' ? "http://127.0.0.1:8000" : "");
        const apiUrl = `${baseUrl}/api/blog/posts?page=${page}&limit=${limitPerPage}`;
        const res = await fetch(apiUrl, { next: { revalidate: 60 }, signal: controller.signal });
        clearTimeout(timeoutId);

        let dynamicPosts: BlogPost[] = [];

        if (res.ok) {
            const data = await res.json();
            if (data.status === "ok" && Array.isArray(data.posts)) {
                dynamicPosts = data.posts
                    .filter((p: any) => {
                        const slugStr = String(p.slug || p.id || "");
                        const contentStr = String(p.content || "");
                        if (slugStr.includes("daily-research") || slugStr.includes("mass-") || slugStr.includes("seo-")) {
                            return false;
                        }
                        // API 목록 응답에서는 content가 미리보기 요약이므로 최소 30자 이상이면 유효 포스트로 채택
                        return contentStr.length >= 30;
                    })
                    .map((p: any) => ({
                        id: p.id,
                        title: p.title,
                        content: p.content,
                        createdAt: p.createdAt ? new Date(p.createdAt) : new Date(),
                        tags: p.tags || [],
                        slug: p.slug || p.id,
                        viewCount: p.viewCount || 0,
                    }));
            }
        }

        // 정성 오리지널 심층 칼럼 13편을 최상단에 고정 노출하고, 일간 시황 브리핑은 그 아래에 배치 (에디토리얼 품질 중심)
        const postMap = new Map<string, BlogPost>();
        const seenTitleKeys = new Set<string>();
        baseStaticPosts.forEach(p => {
            const tk = String(p.title || "").replace(/\s+/g, "").slice(0, 22);
            if (tk) seenTitleKeys.add(tk);
            postMap.set(p.slug, p);
        });
        dynamicPosts.forEach(p => {
            const tk = String(p.title || "").replace(/\s+/g, "").slice(0, 22);
            if (tk && seenTitleKeys.has(tk)) return;
            if (tk) seenTitleKeys.add(tk);
            if (!postMap.has(p.slug)) {
                postMap.set(p.slug, p);
            }
        });

        const staticSlugSet = new Set(baseStaticPosts.map(p => p.slug));
        const mergedPosts = Array.from(postMap.values()).sort((a, b) => {
            const aStatic = staticSlugSet.has(a.slug) ? 1 : 0;
            const bStatic = staticSlugSet.has(b.slug) ? 1 : 0;
            if (aStatic !== bStatic) return bStatic - aStatic;
            return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        });

        const totalPages = Math.max(1, Math.ceil(mergedPosts.length / limitPerPage));
        const startIndex = (page - 1) * limitPerPage;
        const pagedPosts = mergedPosts.slice(startIndex, startIndex + limitPerPage);

        return { posts: pagedPosts.length ? pagedPosts : mergedPosts.slice(0, limitPerPage), totalPages };
    } catch (error) {
        console.warn("블로그 동적 API 로딩 타임아웃, 정적 데이터 100% 안전 서빙:", error);
        const totalPages = Math.max(1, Math.ceil(baseStaticPosts.length / limitPerPage));
        const startIndex = (page - 1) * limitPerPage;
        return { 
            posts: baseStaticPosts.slice(startIndex, startIndex + limitPerPage), 
            totalPages 
        };
    }
}

type Props = { searchParams: Promise<{ [key: string]: string | string[] | undefined }> };

export default async function BlogListPage(props: Props) {
    const searchParams = await props.searchParams;
    const page = parseInt((searchParams.page as string) || "1", 10);
    // 한 번에 풍부하게 가져와서 즉시 검색 및 필터링 가능하도록 설정 (최대 60개)
    const limitPerPage = 60;
    
    const { posts, totalPages } = await getBlogPosts(page, limitPerPage);

    // 구글 검색엔진 최적화를 위한 JSON-LD 구조화 데이터
    const jsonLd = {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        "name": "오늘의 국내·미국 증시 마감 시황 요약 리포트",
        "description": "코스피, 코스닥, 나스닥, S&P500 마감 시황과 핵심 주도 섹터 브리핑",
        "url": "https://stock-trend-program.co.kr/blog",
        "publisher": {
            "@type": "Organization",
            "name": "StockTrend",
            "url": "https://stock-trend-program.co.kr",
            "logo": "https://stock-trend-program.co.kr/favicon.ico"
        },
        "mainEntity": {
            "@type": "ItemList",
            "itemListElement": posts.slice(0, 10).map((post, idx) => ({
                "@type": "ListItem",
                "position": idx + 1,
                "url": `https://stock-trend-program.co.kr/blog/${post.slug}`,
                "name": post.title
            }))
        }
    };

    return (
        <div className="min-h-screen pt-20 pb-20 px-4 md:px-8 max-w-6xl mx-auto animate-in fade-in duration-500 text-white">
            {/* JSON-LD Google SEO Schema */}
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
            />

            {/* 상단 띠배너 광고 */}
            <div className="flex justify-center -mt-2 mb-6">
                <KakaoRevenueAd type="banner" />
            </div>

            {/* Hero Header Section */}
            <div className="text-center mb-12 relative">
                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-blue-500/10 blur-[120px] rounded-full pointer-events-none -z-10" />
                
                <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-blue-500/10 border border-blue-500/30 text-blue-400 text-xs md:text-sm font-black mb-4 shadow-sm">
                    <Globe className="w-4 h-4 text-blue-400" />
                    <span>글로벌 증시 브리핑 · 매일 실시간 갱신</span>
                </div>

                <h1 className="text-3xl md:text-5xl font-black tracking-tight mb-4 flex items-center justify-center gap-3 flex-wrap">
                    <span className="bg-clip-text text-transparent bg-gradient-to-r from-blue-400 via-sky-300 to-indigo-400 drop-shadow-md">
                        전문가 마켓 리서치 칼럼
                    </span>
                </h1>

                <p className="text-gray-300 text-sm md:text-base max-w-2xl mx-auto font-medium leading-relaxed break-keep">
                    국내·미국 증시 마감 데이터와 <span className="text-blue-400 font-bold">거시경제·산업별 수급 흐름을 객관적으로 해설</span>하는 금융 리서치 아카이브입니다.
                </p>

                {/* 3대 핵심 특징 뱃지 */}
                <div className="flex flex-wrap items-center justify-center gap-2 md:gap-4 mt-6 text-xs md:text-sm text-gray-400 font-semibold">
                    <span className="px-3 py-1 bg-white/5 rounded-full border border-white/10 flex items-center gap-1.5">
                        <TrendingUp className="w-3.5 h-3.5 text-blue-400" /> 코스피 · 코스닥 마감 시황
                    </span>
                    <span className="px-3 py-1 bg-white/5 rounded-full border border-white/10 flex items-center gap-1.5">
                        <BarChart2 className="w-3.5 h-3.5 text-indigo-400" /> 뉴욕 나스닥 · S&P500 분석
                    </span>
                    <span className="px-3 py-1 bg-white/5 rounded-full border border-white/10 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-yellow-400" /> 반도체 & 주도섹터 심층 요약
                    </span>
                </div>
            </div>

            {/* Interactive Client Component (실시간 검색, 카테고리 필터, 2열 카드 그리드, 내부 추천 링크) */}
            <BlogListClient initialPosts={posts} totalPages={totalPages} currentPage={page} />

            {/* 하단 통합 배너 광고 */}
            <div className="w-full flex justify-center mt-14 mb-8">
                <KakaoRevenueAd type="bottom" />
            </div>
        </div>
    );
}

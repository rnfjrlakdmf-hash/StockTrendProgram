import { MetadataRoute } from 'next';
import { STATIC_POSTS } from '@/lib/staticBlogPosts';
import { FALLBACK_ECONOMICS_POSTS } from '@/lib/economicsFallback';
import { API_BASE_URL } from '@/lib/config';

export const revalidate = 3600; // 1시간마다 ISR 재생성 및 CDN 캐싱

// 핵심 최정예 산업 밸류체인 8선 (사이트맵 과밀 완화 및 고품질 페이지 집중 색인)
const CORE_THEME_SLUGS = [
    'semiconductor', 'ai', 'secondary-battery', 'nuclear',
    'defense', 'bio', 'shipbuilding', 'low-pbr'
];

// 핵심 최정예 금융 필수 가이드 12선 (홈페이지·칼럼과 직접 연결되는 대표 정성 문서 집중)
const CORE_GUIDE_SLUGS = [
    "per", "pbr", "roe", "eps", "rsi", "macd",
    "bollinger-band", "moving-average", "dividend-yield", "dart", "fomc", "etf"
];

async function fetchJsonSafe(url: string): Promise<any | null> {
    try {
        const controller = new AbortController();
        const tid = setTimeout(() => controller.abort(), 4000);
        const res = await fetch(url, { next: { revalidate: 3600 }, signal: controller.signal });
        clearTimeout(tid);
        if (!res.ok) return null;
        return await res.json();
    } catch {
        return null;
    }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const baseUrl = 'https://stock-trend-program.co.kr';
    const apiBase = API_BASE_URL || 'http://127.0.0.1:8000';
    const now = new Date();

    // 1. 핵심 에디토리얼·금융 아카데미·신뢰성 정책 페이지 (100% SSR 고품질 콘텐츠)
    const routes: MetadataRoute.Sitemap = [
        { url: `${baseUrl}`, lastModified: now, changeFrequency: 'daily', priority: 1.0 },
        { url: `${baseUrl}/economics`, lastModified: now, changeFrequency: 'daily', priority: 0.95 },
        { url: `${baseUrl}/blog`, lastModified: now, changeFrequency: 'daily', priority: 0.95 },
        { url: `${baseUrl}/theory`, lastModified: now, changeFrequency: 'daily', priority: 0.95 },
        { url: `${baseUrl}/guide`, lastModified: now, changeFrequency: 'weekly', priority: 0.95 },
        { url: `${baseUrl}/calculator`, lastModified: now, changeFrequency: 'weekly', priority: 0.85 },
        { url: `${baseUrl}/about`, lastModified: now, changeFrequency: 'monthly', priority: 0.85 },
        { url: `${baseUrl}/contact`, lastModified: now, changeFrequency: 'monthly', priority: 0.8 },
        { url: `${baseUrl}/privacy-policy`, lastModified: now, changeFrequency: 'yearly', priority: 0.7 },
        { url: `${baseUrl}/terms`, lastModified: now, changeFrequency: 'yearly', priority: 0.7 },
        { url: `${baseUrl}/disclaimer`, lastModified: now, changeFrequency: 'yearly', priority: 0.7 },
    ];

    // 2. 핵심 12대 주식 투자 필수 금융 가이드 (최정예 대표 가이드 집중 색인)
    CORE_GUIDE_SLUGS.forEach((slug) => {
        routes.push({
            url: `${baseUrl}/guide/${slug}`,
            lastModified: now,
            changeFrequency: 'monthly',
            priority: 0.88,
        });
    });

    // 3. 핵심 8대 산업·섹터 밸류체인 리서치 페이지
    CORE_THEME_SLUGS.forEach((slug) => {
        routes.push({
            url: `${baseUrl}/theme/${slug}`,
            lastModified: now,
            changeFrequency: 'weekly',
            priority: 0.88,
        });
    });

    // 4. 정성 오리지널 심층 칼럼 및 아카데미 분할 등록 (/blog: 0~12, /theory: 13~끝 — 중복 0%)
    const blogStaticPosts = STATIC_POSTS.slice(0, 13);
    const theoryStaticPosts = STATIC_POSTS.slice(13);

    blogStaticPosts.forEach((post) => {
        routes.push({
            url: `${baseUrl}/blog/${encodeURIComponent(post.slug)}`,
            lastModified: new Date(post.createdAt),
            changeFrequency: 'monthly',
            priority: 0.92,
        });
    });

    theoryStaticPosts.forEach((post) => {
        routes.push({
            url: `${baseUrl}/theory/${encodeURIComponent(post.slug)}`,
            lastModified: new Date(post.createdAt),
            changeFrequency: 'monthly',
            priority: 0.9,
        });
    });

    // 5. 매일 1일 1경제학 공부방 (편당 5,000자+ 최고 퀄리티 오리지널 에디토리얼 전편 포함)
    // ※ 자동 생성 일간 시황(kor-market-view / us-market-view) 및 반복 이론 글은 구글 저가치 콘텐츠 오인 방지를 위해 사이트맵 제외
    const econData = await fetchJsonSafe(`${apiBase}/api/economics/posts?page=1&limit=100`);

    const econList = (econData?.status === 'ok' && Array.isArray(econData.posts) && econData.posts.length > 0)
        ? econData.posts
        : FALLBACK_ECONOMICS_POSTS;
    econList.forEach((p: any) => {
        const slug = String(p.slug || p.id || '').trim();
        if (!slug) return;
        routes.push({
            url: `${baseUrl}/economics/${encodeURIComponent(slug)}`,
            lastModified: p.createdAt ? new Date(p.createdAt) : now,
            changeFrequency: 'monthly',
            priority: 0.94,
        });
    });

    // 최종 URL 중복 제거
    const seenUrls = new Set<string>();
    return routes.filter((r) => {
        if (seenUrls.has(r.url)) return false;
        seenUrls.add(r.url);
        return true;
    });
}

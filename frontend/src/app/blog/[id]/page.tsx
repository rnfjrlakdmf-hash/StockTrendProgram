import Link from "next/link";
import { notFound } from "next/navigation";
import { Clock, ArrowLeft, UserCheck, Eye } from "lucide-react";
import { Metadata } from "next";
import SocialShareButtons from "@/components/SocialShareButtons";
import BlogViewTracker from "@/components/BlogViewTracker";
import PushSubscribeButton from "@/components/PushSubscribeButton";
import ArticleNextReadFooter from "@/components/ArticleNextReadFooter";
import BlogLiveIntelligencePanel from "@/components/BlogLiveIntelligencePanel";
import { STATIC_POSTS } from "@/lib/staticBlogPosts";
import { API_BASE_URL } from "@/lib/config";

export const revalidate = 60; // 60초마다 갱신 (ISR)

const BLOG_STATIC_POOL = STATIC_POSTS.slice(0, 13);

export async function generateStaticParams() {
    return BLOG_STATIC_POOL.map(post => ({
        id: post.slug
    }));
}

async function getBlogPost(slug: string) {
    try {
        const decodedSlug = decodeURIComponent(slug);

        // 1. 블로그 전용 정적 포스트에서 먼저 검색 (/theory와 중복 방지)
        const staticPost = BLOG_STATIC_POOL.find(p => p.slug === decodedSlug || p.id === decodedSlug);
        if (staticPost) {
            return {
                ...staticPost,
                createdAt: staticPost.createdAt ? new Date(staticPost.createdAt) : new Date()
            };
        }

        // 2. 백엔드 API를 통해 동적 블로그 포스트 상세 데이터를 가져옴
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 4000);
        const baseUrl = API_BASE_URL || (typeof window === 'undefined' ? "http://127.0.0.1:8000" : "");
        const apiUrl = `${baseUrl}/api/blog/posts/${encodeURIComponent(decodedSlug)}`;
        const res = await fetch(apiUrl, {
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) StockTrendSSR/1.0' },
            next: { revalidate: 60 },
            signal: controller.signal
        });
        clearTimeout(timeoutId);

        if (!res.ok) {
            return null;
        }

        const data = await res.json();

        if (data.status === "ok" && data.post) {
            const post = data.post;
            post.createdAt = post.createdAt ? new Date(post.createdAt) : new Date();
            return post;
        }

        return null;
    } catch {
        return null;
    }
}

// 동적 메타데이터 생성 (SEO 핵심)
function isAutoMarketViewSlug(slug: string): boolean {
    const low = decodeURIComponent(slug || '').toLowerCase();
    return (
        low.includes('kor-market-view') ||
        low.includes('us-market-view') ||
        low.includes('weekly-summary') ||
        low.includes('daily-research') ||
        low.includes('mass-') ||
        low.includes('seo-') ||
        /^\d{8}-\d{6}-/.test(low)
    );
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
    const resolvedParams = await params;
    const post = await getBlogPost(resolvedParams.id);
    if (!post) {
        return {
            title: '리포트를 찾을 수 없습니다 | 스마트 투자 비서',
            robots: { index: false, follow: false },
        };
    }

    const isAutoBrief = isAutoMarketViewSlug(resolvedParams.id);

    return {
        title: `${post.title} | 오늘의 마켓 리포트 - StockTrend`,
        description: (post?.content || '').replace(/<[^>]*>?/gm, '').substring(0, 150) + "...",
        robots: isAutoBrief ? { index: false, follow: true } : { index: true, follow: true },
        alternates: {
            canonical: `/blog/${resolvedParams.id}`,
        },
        openGraph: {
            title: post.title,
            description: (post?.content || '').replace(/<[^>]*>?/gm, '').substring(0, 150) + "...",
            type: "article",
            publishedTime: post.createdAt.toISOString(),
            authors: [post.author || "StockTrend 수석 애널리스트팀"],
            images: [
                {
                    url: `https://stock-trend-program.co.kr/api/og?title=${encodeURIComponent(post.title)}&subtitle=${encodeURIComponent('매일 아침·저녁 배달되는 국내·미국 증시 시황 리포트')}&tag=${encodeURIComponent('마켓뷰')}`,
                    width: 1200,
                    height: 630,
                    alt: post.title,
                }
            ]
        },
        twitter: {
            card: "summary_large_image",
            title: post.title,
            description: (post?.content || '').replace(/<[^>]*>?/gm, '').substring(0, 150) + "...",
            images: [`https://stock-trend-program.co.kr/api/og?title=${encodeURIComponent(post.title)}&subtitle=${encodeURIComponent('매일 아침·저녁 배달되는 국내·미국 증시 시황 리포트')}&tag=${encodeURIComponent('마켓뷰')}`]
        }
    };
}

export default async function BlogPostPage({ params }: { params: Promise<{ id: string }> }) {
    const resolvedParams = await params;
    const post = await getBlogPost(resolvedParams.id);
    if (!post) {
        notFound();
    }

    const displayAuthor = (!post.author || post.author === '관리자' || post.author === 'admin') 
        ? "StockTrend 수석 금융 애널리스트팀 (윤희원 대표)" 
        : post.author;

    const jsonLd = {
        "@context": "https://schema.org",
        "@type": "BlogPosting",
        "headline": post.title,
        "description": (post?.content || '').replace(/<[^>]*>?/gm, '').substring(0, 150),
        "datePublished": post.createdAt.toISOString(),
        "dateModified": post.createdAt.toISOString(),
        "author": {
            "@type": "Person",
            "name": displayAuthor
        },
        "publisher": {
            "@type": "Organization",
            "name": "스마트 투자비서 StockTrend",
            "logo": {
                "@type": "ImageObject",
                "url": "https://stock-trend-program.co.kr/favicon.ico"
            }
        },
        "image": `https://stock-trend-program.co.kr/api/og?title=${encodeURIComponent(post.title)}&subtitle=${encodeURIComponent('매일 아침·저녁 배달되는 국내·미국 증시 시황 리포트')}&tag=${encodeURIComponent('마켓뷰')}`
    };

    return (
        <article className="min-h-screen pt-24 pb-20 px-4 md:px-8 max-w-4xl mx-auto animate-in fade-in duration-500">
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
            />
            <BlogViewTracker id={post.slug} />
            {/* Header / Back */}
            <div className="mb-8 flex justify-between items-center">
                <Link 
                    href="/blog" 
                    className="inline-flex items-center gap-2 text-gray-400 hover:text-white bg-white/5 hover:bg-white/10 px-4 py-2 rounded-xl transition-colors font-medium text-sm border border-white/10"
                >
                    <ArrowLeft className="w-4 h-4" />
                    시황 목록으로 돌아가기
                </Link>
                
                <SocialShareButtons 
                    title={post.title}
                    description={(post?.content || '').replace(/<[^>]*>?/gm, '').substring(0, 100) + "..."}
                    url={`https://stock-trend-program.co.kr/blog/${post.slug}`}
                    imageUrl={`https://stock-trend-program.co.kr/api/og?title=${encodeURIComponent(post.title)}&subtitle=${encodeURIComponent('매일 아침·저녁 배달되는 국내·미국 증시 시황 리포트')}&tag=${encodeURIComponent('마켓뷰')}`}
                />
            </div>

            {/* Title Section */}
            <header className="mb-12 border-b border-white/10 pb-8">
                <div className="flex flex-wrap gap-2 mb-6">
                    {post.tags?.map((tag: string, idx: number) => (
                        <span key={idx} className="text-xs md:text-sm font-bold text-blue-400 bg-blue-500/10 px-3 py-1.5 rounded-lg border border-blue-500/20">
                            #{tag}
                        </span>
                    ))}
                </div>
                
                <h1 className="text-3xl md:text-5xl font-black text-white leading-tight mb-6">
                    {post.title}
                </h1>
                
                <div className="flex items-center gap-6 text-sm text-gray-400 font-medium">
                    <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white">
                            <UserCheck className="w-4 h-4" />
                        </div>
                        <span className="text-gray-300 font-bold">{displayAuthor}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <Clock className="w-4 h-4" />
                        <time dateTime={post.createdAt.toISOString()}>
                            {new Date(post.createdAt).toLocaleDateString('ko-KR', {
                                year: 'numeric',
                                month: 'long',
                                day: 'numeric',
                                weekday: 'long',
                                timeZone: 'Asia/Seoul'
                            })}
                        </time>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <Eye className="w-4 h-4" />
                        <span>{post.viewCount || 128} 읽음</span>
                    </div>
                </div>
            </header>

            {/* ⚡ 실시간 글로벌 시장 체온계 + 3초 핵심 요약 + 칼럼 연관 종목 실시간 시세 */}
            <BlogLiveIntelligencePanel
                slug={post.slug}
                title={post.title}
                tags={post.tags || []}
                section="top"
            />

            {/* Content Section (HTML Rendered) */}
            <div 
                className="blog-content leading-loose"
                dangerouslySetInnerHTML={{ 
                    __html: (post?.content || '')
                        .replace(/href="\/market-report"/g, 'href="/guide"')
                        .replace(/href="\/market"/g, 'href="/guide"')
                        .replace(/href="\/discovery[^"]*"/g, 'href="/guide"')
                        .replace(/<a href="[^"]*">오늘의 시장 분석 리포트 더 보기<\/a>/g, '<a href="/guide">46대 주식 투자 필수 용어 백과사전 더 보기</a>') 
                        + '<br/><br/><p style="color: #6b7280; font-size: 0.875rem; border-top: 1px solid rgba(255,255,255,0.1); padding-top: 1rem;">본 포스팅은 <strong>스마트 투자비서</strong>가 제공하는 금융 교육 및 시황 분석 리포트입니다. 모든 투자의 최종 판단과 책임은 투자자 본인에게 있습니다.</p>'
                }}
            />

            {/* 🔥 지금 이 시각 실시간 급등 테마 TOP 5 + 초보자 3초 용어풀이 + 실전 체크리스트 */}
            <BlogLiveIntelligencePanel
                slug={post.slug}
                title={post.title}
                tags={post.tags || []}
                section="bottom"
            />
            
            {/* 함께 읽으면 좋은 추천 금융 리포트 (SEO & 애드센스 내부 링크 강화) */}
            <div className="mt-16 pt-10 border-t border-white/10">
                <div className="flex items-center justify-between gap-3 mb-6">
                    <h3 className="text-xl md:text-2xl font-black text-white flex items-center gap-2.5">
                        <span className="text-blue-400">📚</span> 함께 읽으면 좋은 추천 투자 칼럼
                    </h3>
                    <Link href="/blog" className="text-xs sm:text-sm font-bold text-blue-400 hover:text-blue-300">
                        전체 칼럼 보기 →
                    </Link>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-10">
                    {BLOG_STATIC_POOL.filter(p => p.slug !== post.slug).slice(0, 4).map((rel, rIdx) => (
                        <Link 
                            key={rIdx} 
                            href={`/blog/${rel.slug}`}
                            className="p-5 rounded-2xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/10 hover:border-blue-500/30 transition-all flex flex-col justify-between group"
                        >
                            <div>
                                <div className="flex flex-wrap gap-1.5 mb-2.5">
                                    {rel.tags.slice(0, 2).map((t, tIdx) => (
                                        <span key={tIdx} className="text-[11px] font-bold text-blue-400 bg-blue-500/10 px-2 py-0.5 rounded-md">
                                            #{t}
                                        </span>
                                    ))}
                                </div>
                                <h4 className="text-sm sm:text-base font-bold text-white group-hover:text-blue-300 transition-colors line-clamp-2 mb-2">
                                    {rel.title}
                                </h4>
                            </div>
                            <span className="text-xs text-gray-500 font-medium">
                                {rel.author} · 읽기
                            </span>
                        </Link>
                    ))}
                </div>

                <ArticleNextReadFooter currentCategory="blog" currentSlug={post.slug} />
            </div>

            {/* 푸시 알림 구독 버튼 (본문 끝난 후) */}
            <div className="mb-8">
                <PushSubscribeButton />
            </div>
            
            {/* Global Styles specific to Blog Content */}
            <style dangerouslySetInnerHTML={{
                __html: `
                .blog-content {
                    font-size: 1.125rem;
                    color: #d1d5db;
                }
                .blog-content h2 {
                    font-size: 2rem;
                    font-weight: 900;
                    color: white;
                    margin-top: 2.5rem;
                    margin-bottom: 1.5rem;
                    border-bottom: 1px solid rgba(255,255,255,0.1);
                    padding-bottom: 0.5rem;
                }
                .blog-content h3 {
                    font-size: 1.5rem;
                    font-weight: 800;
                    margin-top: 2rem;
                    margin-bottom: 1rem;
                    color: #93c5fd;
                }
                .blog-content p {
                    margin-bottom: 1.25rem;
                    line-height: 1.85;
                    word-break: keep-all;
                }
                .blog-content strong {
                    color: #f8fafc;
                    font-weight: 800;
                }
                .blog-content ul, .blog-content ol {
                    padding-left: 1.25rem;
                    margin-bottom: 1.5rem;
                }
                .blog-content ul {
                    list-style-type: disc;
                }
                .blog-content ol {
                    list-style-type: decimal;
                }
                .blog-content li {
                    margin-bottom: 0.75rem;
                    line-height: 1.75;
                    word-break: keep-all;
                }
                .blog-content blockquote {
                    margin: 1.75rem 0;
                    padding: 1.15rem 1.35rem;
                    border-left: 4px solid #3b82f6;
                    background: linear-gradient(135deg, rgba(30, 58, 138, 0.28), rgba(15, 23, 42, 0.75));
                    border-radius: 0 1rem 1rem 0;
                    color: #e2e8f0;
                    font-size: 1rem;
                    line-height: 1.75;
                }
                .blog-content table {
                    width: 100%;
                    border-collapse: collapse;
                    margin: 1.75rem 0;
                    font-size: 0.94rem;
                    background: rgba(255, 255, 255, 0.025);
                    border: 1px solid rgba(255, 255, 255, 0.12);
                    border-radius: 1rem;
                    overflow: hidden;
                    display: block;
                    overflow-x: auto;
                }
                .blog-content thead {
                    background: rgba(59, 130, 246, 0.14);
                }
                .blog-content th {
                    padding: 0.85rem 1rem;
                    text-align: left;
                    font-weight: 800;
                    color: #93c5fd;
                    border-bottom: 1px solid rgba(255, 255, 255, 0.14);
                    white-space: nowrap;
                }
                .blog-content td {
                    padding: 0.85rem 1rem;
                    color: #e5e7eb;
                    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
                    line-height: 1.6;
                    min-width: 120px;
                }
                .blog-content tbody tr:last-child td {
                    border-bottom: none;
                }
                .blog-content a {
                    color: #60a5fa;
                    text-decoration: underline;
                    text-underline-offset: 4px;
                }
                `
            }} />
        </article>
    );
}

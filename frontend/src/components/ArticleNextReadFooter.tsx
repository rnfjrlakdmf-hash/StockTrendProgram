import Link from 'next/link';
import { Calculator, GraduationCap, Newspaper, BookOpen, ChevronRight } from 'lucide-react';
import { STATIC_POSTS } from '@/lib/staticBlogPosts';
import { FALLBACK_ECONOMICS_POSTS } from '@/lib/economicsFallback';

interface ArticleNextReadFooterProps {
    currentCategory: 'blog' | 'economics' | 'theory' | 'theme' | 'guide';
    currentSlug?: string;
}

export default function ArticleNextReadFooter({
    currentCategory,
    currentSlug = '',
}: ArticleNextReadFooterProps) {
    const blogPool = STATIC_POSTS.slice(0, 13).filter((p) => p.slug !== currentSlug);
    const theoryPool = STATIC_POSTS.slice(13).filter((p) => p.slug !== currentSlug);
    const econPool = FALLBACK_ECONOMICS_POSTS.filter((p) => p.slug !== currentSlug);

    // 현재 슬러그 해시 기반으로 매 페이지마다 다른 조합의 교차 추천 3선 생성 (내부 링크 순환 극대화)
    const hash = Array.from(currentSlug || currentCategory).reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    const pick = <T,>(arr: T[], offset = 0): T | null =>
        arr.length > 0 ? arr[(hash + offset) % arr.length] : null;

    const econPick = pick(econPool, 0);
    const blogPick = pick(blogPool, 1);
    const theoryPick = pick(theoryPool, 2);

    const crossLinks: {
        href: string;
        badge: string;
        badgeCls: string;
        title: string;
        desc: string;
    }[] = [];

    if (econPick && currentCategory !== 'economics') {
        crossLinks.push({
            href: `/economics/${encodeURIComponent(econPick.slug)}`,
            badge: '🎓 매일 1일 1경제학',
            badgeCls: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
            title: econPick.title,
            desc: econPick.oneLineDef || econPick.summary || '일상 비유로 5분 만에 끝내는 핵심 경제학 원리 강의',
        });
    }
    if (blogPick && currentCategory !== 'blog') {
        crossLinks.push({
            href: `/blog/${encodeURIComponent(blogPick.slug)}`,
            badge: '📰 심층 금융 칼럼',
            badgeCls: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
            title: blogPick.title,
            desc: blogPick.content.replace(/<[^>]*>?/gm, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) + '…',
        });
    }
    if (theoryPick && currentCategory !== 'theory') {
        crossLinks.push({
            href: `/theory/${encodeURIComponent(theoryPick.slug)}`,
            badge: '📘 차트·재무 아카데미',
            badgeCls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
            title: theoryPick.title,
            desc: theoryPick.content.replace(/<[^>]*>?/gm, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) + '…',
        });
    }

    // 항상 3칸을 꽉 채우기 위해 부족하면 다른 인기 오리지널 칼럼 보강
    if (crossLinks.length < 3) {
        const extraEcon = pick(econPool, 3);
        const extraBlog = pick(blogPool, 4);
        const extraTheory = pick(theoryPool, 5);
        const extras = [
            extraEcon && {
                href: `/economics/${encodeURIComponent(extraEcon.slug)}`,
                badge: '🎓 매일 1일 1경제학',
                badgeCls: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
                title: extraEcon.title,
                desc: extraEcon.oneLineDef || '쉬운 비유로 배우는 핵심 경제학 원리',
            },
            extraBlog && {
                href: `/blog/${encodeURIComponent(extraBlog.slug)}`,
                badge: '📰 심층 금융 칼럼',
                badgeCls: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
                title: extraBlog.title,
                desc: extraBlog.content.replace(/<[^>]*>?/gm, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) + '…',
            },
            extraTheory && {
                href: `/theory/${encodeURIComponent(extraTheory.slug)}`,
                badge: '📘 차트·재무 아카데미',
                badgeCls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
                title: extraTheory.title,
                desc: extraTheory.content.replace(/<[^>]*>?/gm, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) + '…',
            },
        ].filter(Boolean) as typeof crossLinks;

        for (const ex of extras) {
            if (crossLinks.length >= 3) break;
            if (!crossLinks.some((c) => c.href === ex.href)) {
                crossLinks.push(ex);
            }
        }
    }

    return (
        <section
            aria-label="이어서 읽기 추천 및 무료 금융 계산기"
            className="mt-12 pt-8 border-t border-white/10 space-y-6"
        >
            {/* 1. 교차 카테고리 이어서 읽기 3선 */}
            <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
                        <GraduationCap className="w-5 h-5 text-amber-400" />
                        <span>이어서 읽으면 투자 안목이 넓어지는 추천 리서치 3선</span>
                    </h3>
                    <Link
                        href="/economics"
                        className="text-xs font-bold text-amber-300 hover:text-amber-200 inline-flex items-center gap-0.5"
                    >
                        <span>1일 1경제학 전체 보기</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                    </Link>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                    {crossLinks.slice(0, 3).map((item) => (
                        <Link
                            key={item.href}
                            href={item.href}
                            className="rounded-2xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/10 hover:border-white/25 p-4 transition-all flex flex-col justify-between gap-2.5 group"
                        >
                            <div className="space-y-2">
                                <span className={`inline-block px-2 py-0.5 rounded-md border text-[10.5px] font-black ${item.badgeCls}`}>
                                    {item.badge}
                                </span>
                                <h4 className="text-sm font-black text-white group-hover:text-cyan-200 transition-colors line-clamp-2 leading-snug break-keep">
                                    {item.title}
                                </h4>
                                <p className="text-xs text-gray-400 line-clamp-2 leading-relaxed break-keep">
                                    {item.desc}
                                </p>
                            </div>
                            <span className="text-[11px] font-bold text-cyan-300 inline-flex items-center gap-0.5">
                                <span>자세히 읽기</span>
                                <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                            </span>
                        </Link>
                    ))}
                </div>
            </div>

            {/* 2. 무료 금융 계산기 & 백과사전 빠른 이동 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <Link
                    href="/calculator"
                    className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-emerald-950/35 via-zinc-900/70 to-transparent border border-emerald-500/30 hover:border-emerald-400/60 transition-all flex items-center justify-between gap-3 group"
                >
                    <div className="space-y-1">
                        <div className="inline-flex items-center gap-1.5 text-xs font-black text-emerald-300">
                            <Calculator className="w-4 h-4" />
                            <span>무료 금융 계산기 바로가기</span>
                        </div>
                        <div className="text-sm font-black text-white group-hover:text-emerald-200">
                            물타기 평단가 · 배당금(세후) · 복리 계산기
                        </div>
                        <p className="text-xs text-gray-400 break-keep">
                            방금 공부한 개념을 내 보유 수량·배당수익률에 바로 대입해 시뮬레이션해 보세요.
                        </p>
                    </div>
                    <ChevronRight className="w-5 h-5 text-emerald-400 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                </Link>

                <Link
                    href="/guide"
                    className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-purple-950/35 via-zinc-900/70 to-transparent border border-purple-500/30 hover:border-purple-400/60 transition-all flex items-center justify-between gap-3 group"
                >
                    <div className="space-y-1">
                        <div className="inline-flex items-center gap-1.5 text-xs font-black text-purple-300">
                            <BookOpen className="w-4 h-4" />
                            <span>주식 투자 백과사전 (46선)</span>
                        </div>
                        <div className="text-sm font-black text-white group-hover:text-purple-200">
                            PER · PBR · ROE · DART 전자공시 · FOMC 핵심 정리
                        </div>
                        <p className="text-xs text-gray-400 break-keep">
                            어려운 재무 지표와 거시경제 용어를 초보자도 이해하기 쉽게 정리한 무료 사전입니다.
                        </p>
                    </div>
                    <ChevronRight className="w-5 h-5 text-purple-400 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                </Link>
            </div>

            <div className="flex items-center justify-center gap-3 text-[11px] text-gray-500 pt-1">
                <Link href="/blog" className="hover:text-gray-300 inline-flex items-center gap-1">
                    <Newspaper className="w-3.5 h-3.5" /> 심층 칼럼
                </Link>
                <span>·</span>
                <Link href="/economics" className="hover:text-gray-300">1일 1경제학</Link>
                <span>·</span>
                <Link href="/theory" className="hover:text-gray-300">차트 아카데미</Link>
                <span>·</span>
                <Link href="/about" className="hover:text-gray-300">운영·편집 원칙</Link>
            </div>
        </section>
    );
}

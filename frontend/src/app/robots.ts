import { MetadataRoute } from 'next';

// 모든 크롤러 공통 차단: 로그인·관리자·개인화·리다이렉트·API·위젯 경로
const COMMON_DISALLOW = [
    '/admin/',
    '/ceo-office',
    '/private/',
    '/api/',
    '/login',
    '/auth/',
    '/watchlist',
    '/portfolio',
    '/alerts',
    '/settings',
    '/news-redirect',
    '/disclosure/redirect',
    '/widget/',
    '/_community/',
];

// 애드센스 심사 봇(AdsBot/Mediapartners) 추가 차단:
// 콘텐츠 기사 페이지(/, /economics, /blog, /theory, /guide, /theme/*, /calculator, /about)만 심사하도록
// 실시간 인터랙티브 도구 및 로그인 잠금 경로를 명확히 분리합니다.
const ADSBOT_DISALLOW = [
    ...COMMON_DISALLOW,
    '/discovery',
    '/signals',
    '/pattern',
    '/analysis',
    '/supply-chain',
    '/etf',
    '/emerging',
    '/research',
    '/premium',
    '/ranking',
    '/stock/',
    '/weekend-report',
    '/weekend-whale',
];

export default function robots(): MetadataRoute.Robots {
    const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://stock-trend-program.co.kr';
    return {
        rules: [
            {
                userAgent: '*',
                allow: '/',
                disallow: COMMON_DISALLOW,
            },
            {
                userAgent: ['Mediapartners-Google', 'AdsBot-Google', 'AdsBot-Google-Mobile'],
                allow: '/',
                disallow: ADSBOT_DISALLOW,
            },
            {
                userAgent: ['Googlebot', 'Yeti', 'Bingbot'],
                allow: '/',
                disallow: COMMON_DISALLOW,
            },
        ],
        sitemap: `${baseUrl}/sitemap.xml`,
        host: baseUrl,
    };
}

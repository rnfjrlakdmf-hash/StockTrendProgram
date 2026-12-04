import "./globals.css";
import { Analytics } from '@vercel/analytics/react';
import type { Metadata } from "next";
import { headers } from "next/headers";
import Sidebar from "@/components/Sidebar";
import GlobalProgressWatcher from "@/components/GlobalProgressWatcher";
import GlobalSidecarBanner from "@/components/GlobalSidecarBanner";
import Script from "next/script";
import { AuthProvider } from "@/context/AuthContext";
import FCMWrapper from "@/components/FCMWrapper";
import AnalyticsTracker from "@/components/AnalyticsTracker";
import KakaoScript from "@/components/KakaoScript";
import CookieConsent from "@/components/CookieConsent";
import BottomTabBar from "@/components/BottomTabBar";
import FloatingQuickMenu from "@/components/FloatingQuickMenu";
import { Toaster } from "sonner";
import type { Viewport } from 'next';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  title: "스마트 투자 비서 | 금융 리서치 · 기업 재무 분석 · 주식 투자 아카데미",
  description: "한국거래소(KRX), 금융감독원 DART, 미국 SEC 공시 데이터를 기반으로 한 심층 금융 리서치 칼럼, 46대 필수 주식 용어 백과사전, 기업 재무 분석 리포트를 무료로 제공합니다.",
  keywords: ["스마트 투자 비서", "금융 리서치", "주식 투자 아카데미", "기업 재무제표 분석", "DART 전자공시 분석", "거시경제 시황 리포트", "주식 용어 백과사전", "밸류에이션 분석", "ETF 투자 가이드"],
  metadataBase: new URL('https://stock-trend-program.co.kr'),
  verification: {
    google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION,
    other: {
      'naver-site-verification': ['d1a5029178414151d0fd99a83053ce16'],
      'google-adsense-account': ['ca-pub-9471404163603833'],
    },
  },
  openGraph: {
    title: "스마트 투자 비서 - 금융 리서치 & 주식 투자 아카데미",
    description: "거시경제 시황 칼럼, 기업 재무제표·밸류에이션 분석, 46대 필수 금융 지식 백과사전을 무료로 제공하는 금융 교육·리서치 플랫폼입니다.",
    url: 'https://stock-trend-program.co.kr',
    siteName: '스마트 투자 비서 (StockTrend Research)',
    images: [
      {
        url: 'https://stock-trend-program.co.kr/api/og?title=%EC%8A%A4%EB%A7%88%ED%8A%B8%20%ED%88%AC%EC%9E%90%20%EB%B9%84%EC%84%9C&subtitle=%EA%B8%88%EC%9C%B5%20%EB%A6%AC%EC%84%9C%EC%B9%98%20%C2%B7%20%EC%9E%AC%EB%AC%B4%20%EB%B6%84%EC%84%9D%20%C2%B7%20%ED%88%AC%EC%9E%90%20%EC%95%84%EC%B9%B4%EB%8D%B0%EB%AF%B8&theme=%EC%8A%A4%ED%86%A1%20%ED%8A%B8%EB%A0%8C%EB%93%9C',
        width: 1200,
        height: 630,
        alt: '스마트 투자 비서 금융 리서치 플랫폼',
      },
    ],
    locale: 'ko_KR',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: "스마트 투자 비서 - 금융 리서치 & 주식 투자 아카데미",
    description: "거시경제 시황 칼럼, 기업 재무제표·밸류에이션 분석, 46대 필수 금융 지식 백과사전을 무료로 제공하는 금융 교육·리서치 플랫폼입니다.",
    images: ['https://stock-trend-program.co.kr/api/og?title=%EC%8A%A4%EB%A7%88%ED%8A%B8%20%ED%88%AC%EC%9E%90%20%EB%B9%84%EC%84%9C&subtitle=%EA%B8%88%EC%9C%B5%20%EB%A6%AC%EC%84%9C%EC%B9%98%20%C2%B7%20%EC%9E%AC%EB%AC%B4%20%EB%B6%84%EC%84%9D%20%C2%B7%20%ED%88%AC%EC%9E%90%20%EC%95%84%EC%B9%B4%EB%8D%B0%EB%AF%B8&theme=%EC%8A%A4%ED%86%A1%20%ED%8A%B8%EB%A0%8C%EB%93%9C'],
    creator: '@StockTrendAI',
  },
  icons: {
    icon: '/icon.png',
    apple: '/icon.png',
  },
  manifest: "/manifest.json",
};

// Google AdSense 정책 준수: 충분한 게시자 오리지널 콘텐츠가 존재하는 에디토리얼 경로에만
// adsbygoogle.js 스크립트를 로드합니다. (로그인·관리자·자동생성 시황·빈 관심종목·리다이렉트·도구 화면 노출 원천 차단)
function isAdSenseEligiblePath(pathname: string): boolean {
  const cleanPath = (pathname || "/").split("?")[0].replace(/\/+$/, "") || "/";
  const low = cleanPath.toLowerCase();
  // 일간 자동생성 AI 시황 및 자동생성 이론 슬러그에서는 애드센스 심사 스크립트 제외
  if (low.startsWith("/blog/")) {
    const slug = low.slice("/blog/".length);
    if (
      slug.includes("kor-market-view") ||
      slug.includes("us-market-view") ||
      slug.includes("weekly-summary") ||
      slug.includes("daily-research") ||
      slug.includes("mass-") ||
      slug.includes("seo-") ||
      /^\d{8}-\d{6}-/.test(slug)
    ) {
      return false;
    }
  }
  if (low.startsWith("/theory/")) {
    const slug = low.slice("/theory/".length);
    if (/^theory-\d{8}/.test(slug) || slug.includes("mass-") || slug.includes("seo-")) {
      return false;
    }
  }
  if (cleanPath === "/") return true;
  if (
    cleanPath === "/economics" ||
    cleanPath.startsWith("/economics/") ||
    cleanPath === "/blog" ||
    cleanPath.startsWith("/blog/") ||
    cleanPath === "/theory" ||
    cleanPath.startsWith("/theory/") ||
    cleanPath === "/guide" ||
    cleanPath.startsWith("/guide/") ||
    cleanPath.startsWith("/theme/") ||
    cleanPath === "/calculator" ||
    cleanPath === "/about"
  ) {
    return true;
  }
  return false;
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const reqHeaders = await headers();
  const currentPath = reqHeaders.get("x-pathname") || "/";
  const allowAdSenseScript = isAdSenseEligiblePath(currentPath);

  return (
    <html lang="ko" suppressHydrationWarning>
      <head>
        {/* Google AdSense 공식 표준 스크립트 (오리지널 에디토리얼 콘텐츠 페이지에만 로드) */}
        {allowAdSenseScript && (
          <script
            async
            src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-9471404163603833"
            crossOrigin="anonymous"
          ></script>
        )}
        {/* iOS PWA 필수 메타태그 */}
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="StockTrend" />
        <link rel="apple-touch-icon" href="/icon.png" />
        <link rel="apple-touch-startup-image" href="/icon.png" />
        
        {/* 프리텐다드 폰트 */}
        <link rel="stylesheet" as="style" crossOrigin="anonymous" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable.min.css" />
      </head>
      <body className="antialiased bg-dark-900 text-white selection:bg-primary-500/30" suppressHydrationWarning>
        <KakaoScript />
        
        {/* Microsoft Clarity */}
        <Script id="clarity-script" strategy="afterInteractive">
          {`
            (function(c,l,a,r,i,t,y){
                c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
                t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
                y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
            })(window, document, "clarity", "script", "xjjng5pl71");
          `}
        </Script>

        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@graph": [
                {
                  "@type": "WebSite",
                  "@id": "https://stock-trend-program.co.kr/#website",
                  "url": "https://stock-trend-program.co.kr",
                  "name": "스마트 투자 비서",
                  "alternateName": ["StockTrend", "스톡트렌드", "스마트 투자 비서 리서치"],
                  "description": "국내외 기업 재무제표 분석, 거시경제 시황 칼럼, DART 전자공시 해설 및 46대 주식 투자 백과사전",
                  "inLanguage": "ko-KR",
                  "potentialAction": {
                    "@type": "SearchAction",
                    "target": "https://stock-trend-program.co.kr/guide?q={search_term_string}",
                    "query-input": "required name=search_term_string"
                  }
                },
                {
                  "@type": "Organization",
                  "@id": "https://stock-trend-program.co.kr/#organization",
                  "name": "스마트 투자 비서",
                  "url": "https://stock-trend-program.co.kr",
                  "logo": "https://stock-trend-program.co.kr/icon.png",
                  "founder": {
                    "@type": "Person",
                    "name": "윤희원"
                  },
                  "contactPoint": {
                    "@type": "ContactPoint",
                    "email": "rnfjrlakdmf@gmail.com",
                    "contactType": "customer service"
                  }
                }
              ]
            })
          }}
        />
        <script dangerouslySetInnerHTML={{ __html: `try { localStorage.removeItem('isPro'); localStorage.removeItem('proExpiry'); } catch(e) {}` }} />
        <AuthProvider>
          <Toaster theme="dark" position="bottom-right" richColors />
          <AnalyticsTracker />
          <div className="flex min-h-screen w-full max-w-full overflow-x-hidden">
            <Sidebar />
            <main className="flex-1 min-w-0 w-full max-w-full relative overflow-x-hidden pb-16 md:pb-0 bg-dark-900 text-foreground">
              <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] rounded-full bg-primary-900/20 blur-[120px] pointer-events-none -z-10 mix-blend-screen" />
              <div className="absolute bottom-[-10%] right-[-5%] w-[50%] h-[50%] rounded-full bg-indigo-900/10 blur-[120px] pointer-events-none -z-10 mix-blend-screen" />

              <GlobalSidecarBanner />
              {children}

              {/* Site Footer - AdSense 및 YMYL 정책 준수 푸터 */}
              <footer className="border-t border-white/10 mt-12 sm:mt-16 bg-black/80 px-4 sm:px-6 pt-8 sm:pt-12 pb-24 md:pb-12 text-center relative z-10">
                <div className="max-w-4xl mx-auto">
                  <div className="bg-gray-900/60 border border-white/10 rounded-2xl p-6 mb-8 text-left text-xs md:text-sm text-gray-400 leading-relaxed shadow-lg">
                    <strong className="text-gray-200 flex items-center gap-2 mb-2 font-bold">
                      <span className="text-amber-400">⚠️</span> 금융 면책 조항 및 투자 유의사항 (Disclaimer)
                    </strong>
                    본 웹사이트(&quot;스마트 투자 비서&quot;)에서 제공하는 모든 금융 교육 칼럼, 재무제표 분석, 시황 브리핑 및 통계 데이터는 독자의 금융 이해도를 높이기 위한 <strong>교육 및 학술적 참고 자료</strong>입니다. 
                    본 서비스는 금융투자업상 투자자문이나 유사투자자문이 아니며, 어떠한 경우에도 특정 유가증권의 매수·매도를 권유하지 않습니다. 
                    모든 투자의 최종 의사결정과 그에 따른 책임은 투자자 본인에게 있습니다.
                  </div>
                  
                  <div className="flex justify-center gap-4 text-xs md:text-sm text-gray-400 flex-wrap mb-4 font-medium">
                    <a href="/about" className="hover:text-white transition-colors">서비스 소개</a>
                    <span className="text-gray-700">|</span>
                    <a href="/economics" className="hover:text-white transition-colors font-bold text-amber-400">1일 1경제학</a>
                    <span className="text-gray-700">|</span>
                    <a href="/guide" className="hover:text-white transition-colors font-bold text-blue-400">주식 투자 백과사전</a>
                    <span className="text-gray-700">|</span>
                    <a href="/blog" className="hover:text-white transition-colors">마켓 리서치 칼럼</a>
                    <span className="text-gray-700">|</span>
                    <a href="/theory" className="hover:text-white transition-colors">차트·재무 아카데미</a>
                    <span className="text-gray-700">|</span>
                    <a href="/contact" className="hover:text-white transition-colors">문의하기</a>
                    <span className="text-gray-700">|</span>
                    <a href="/privacy-policy" className="hover:text-white transition-colors">개인정보처리방침</a>
                    <span className="text-gray-700">|</span>
                    <a href="/terms" className="hover:text-white transition-colors">이용약관</a>
                    <span className="text-gray-700">|</span>
                    <a href="/disclaimer" className="hover:text-white transition-colors">면책조항</a>
                  </div>

                  <div className="text-[11px] text-gray-500 space-y-1 mb-2">
                    <p>서비스명: 스마트 투자 비서 (StockTrend) | 발행 및 편집 책임: 윤희원 | 문의: rnfjrlakdmf<span>&#64;</span>gmail.com</p>
                    <p>데이터 출처: 한국거래소(KRX), 금융감독원 DART 전자공시시스템, 미국 증권거래위원회(SEC EDGAR)</p>
                  </div>
                  <p className="text-gray-600 text-xs mt-3">© 2026 StockTrend Research Team. All rights reserved.</p>
                </div>
              </footer>

              <GlobalProgressWatcher />
            </main>

            <FCMWrapper />
            <BottomTabBar />
            <FloatingQuickMenu />
            <CookieConsent />
          </div>
        </AuthProvider>
        <Analytics />
      </body>
    </html>
  );
}

"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

interface AdBannerProps {
    adClient?: string;
    adSlot: string;
    adFormat?: "auto" | "fluid" | "rectangle";
    fullWidthResponsive?: boolean;
}

function isAllowedAdPath(pathname: string | null): boolean {
    const p = (pathname || "/").split("?")[0].replace(/\/+$/, "") || "/";
    if (p === "/") return true;
    return (
        p === "/economics" || p.startsWith("/economics/") ||
        p === "/blog" || p.startsWith("/blog/") ||
        p === "/theory" || p.startsWith("/theory/") ||
        p === "/guide" || p.startsWith("/guide/") ||
        p.startsWith("/theme/") ||
        p === "/calculator" ||
        p === "/about"
    );
}

/**
 * [v1.1.0] Policy-Guarded Google AdSense Banner Component
 * 로그인·리다이렉트·도구 화면에서는 자동으로 렌더링을 차단합니다.
 */
export default function AdBanner({ 
    adClient = "ca-pub-9471404163603833", 
    adSlot, 
    adFormat = "auto", 
    fullWidthResponsive = true 
}: AdBannerProps) {
    const pathname = usePathname();
    const allowed = isAllowedAdPath(pathname);

    useEffect(() => {
        if (!allowed) return;
        try {
            const uninitialized = document.querySelectorAll('.adsbygoogle:not([data-adsbygoogle-status])');
            if (uninitialized.length > 0) {
                // @ts-ignore
                (window.adsbygoogle = window.adsbygoogle || []).push({});
            }
        } catch (err) {
            console.warn("AdSense push warning (safe fallback):", err);
        }
    }, [adSlot, allowed]);

    if (!allowed) return null;

    return (
        <div className="w-full my-6 overflow-hidden rounded-xl bg-white/5 border border-white/10 p-2 text-center">
            <p className="text-[9px] text-gray-500 font-bold uppercase tracking-widest mb-2">Sponsorship</p>
            <ins
                className="adsbygoogle"
                style={{ display: "block" }}
                data-ad-client={adClient}
                data-ad-slot={adSlot}
                data-ad-format={adFormat}
                data-full-width-responsive={fullWidthResponsive.toString()}
            ></ins>
        </div>
    );
}

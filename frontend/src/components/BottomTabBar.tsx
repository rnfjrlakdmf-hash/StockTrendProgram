"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Search, Star, Menu, Users, BookOpen, Flame } from "lucide-react";
import { useAuth } from "@/context/AuthContext";

const ADMIN_EMAILS = ['rnfjr@gmail.com', 'rnfjrlakdmf@gmail.com'];

export default function BottomTabBar() {
    const pathname = usePathname();
    const { user } = useAuth();
    const isAdmin = user && ADMIN_EMAILS.includes(user.email?.toLowerCase() ?? '');
    
    const tabs = [
        { name: "홈", href: "/", icon: LayoutDashboard },
        { name: "가이드", href: "/guide", icon: BookOpen },
        { name: "차트", href: "/theory", icon: Flame },
        { name: "계산기", href: "/calculator", icon: Search },
    ];

    const openSidebar = () => {
        window.dispatchEvent(new Event('open-mobile-sidebar'));
    };

    return (
        <div className="md:hidden fixed bottom-0 left-0 w-full z-[990] bg-black/85 backdrop-blur-xl border-t border-white/10 pb-safe shadow-[0_-10px_40px_rgba(0,0,0,0.5)]">
            <div className="flex items-center justify-around px-1 py-1">
                {tabs.map((tab) => {
                    const isActive = pathname === tab.href;
                    return (
                        <Link 
                            key={tab.name}
                            href={tab.href}
                            className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1.5 px-0.5 rounded-xl transition-all ${isActive ? 'text-blue-400' : 'text-gray-500 hover:text-gray-300'}`}
                        >
                            <tab.icon className={`h-4 w-4 sm:h-5 sm:w-5 mb-0.5 ${isActive ? 'scale-110 drop-shadow-[0_0_8px_rgba(59,130,246,0.5)] text-blue-400' : ''} transition-transform shrink-0`} />
                            <span className="text-[10px] font-bold whitespace-nowrap leading-none">{tab.name}</span>
                        </Link>
                    )
                })}
                {isAdmin && (
                    <Link 
                        href="/admin"
                        className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1.5 px-0.5 rounded-xl transition-all ${pathname === '/admin' ? 'text-fuchsia-400' : 'text-gray-500 hover:text-gray-300'}`}
                    >
                        <Users className={`h-4 w-4 sm:h-5 sm:w-5 mb-0.5 ${pathname === '/admin' ? 'scale-110 drop-shadow-[0_0_8px_rgba(217,70,239,0.5)] text-fuchsia-400' : ''} transition-transform shrink-0`} />
                        <span className="text-[10px] font-bold whitespace-nowrap leading-none">관리자</span>
                    </Link>
                )}
                <button 
                    onClick={openSidebar}
                    className="flex-1 min-w-0 flex flex-col items-center justify-center py-1.5 px-0.5 rounded-xl text-gray-500 hover:text-gray-300 transition-all"
                >
                    <Menu className="h-4 w-4 sm:h-5 sm:w-5 mb-0.5 shrink-0" />
                    <span className="text-[10px] font-bold whitespace-nowrap leading-none">메뉴</span>
                </button>
            </div>
        </div>
    );
}

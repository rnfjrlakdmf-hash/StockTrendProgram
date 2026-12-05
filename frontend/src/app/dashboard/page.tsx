import { redirect } from 'next/navigation';

/**
 * 구버전 알림·북마크('/dashboard') 유입 시 404 오류 없이
 * 실시간 마켓 시그널 페이지로 안전하게 리다이렉트합니다.
 */
export default function LegacyDashboardRedirectPage() {
    redirect('/signals');
}

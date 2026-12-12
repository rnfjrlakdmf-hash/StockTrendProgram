"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
    AlertTriangle,
    BookOpen,
    CheckCircle2,
    Compass,
    GraduationCap,
    HelpCircle,
    Sparkles,
    XCircle,
    ArrowRight,
} from "lucide-react";

type ChartVisualKind =
    | "rsi"
    | "bollinger"
    | "moving_average"
    | "candle"
    | "volume"
    | "risk_value";

interface StudyPack {
    kind: ChartVisualKind;
    badge: string;
    level: string;
    readTime: string;
    visualTitle: string;
    visualCaption: string;
    summary: string[];
    checklist: string[];
    trapWarning: string;
    quiz: {
        question: string;
        options: string[];
        answerIdx: number;
        explanation: string;
    };
}

function resolveStudyPack(title: string, tags: string[] = []): StudyPack {
    const text = `${title} ${tags.join(" ")}`.toLowerCase();

    if (text.includes("rsi") || text.includes("스토캐스틱") || text.includes("이격도") || text.includes("윌리엄스") || text.includes("cci")) {
        return {
            kind: "rsi",
            badge: "핵심 보조지표 · 과매수/과매도",
            level: "초급 (입문자 추천)",
            readTime: "약 4분 완성",
            visualTitle: "RSI 30 이하(과매도) · 70 이상(과매수) 한눈에 보기",
            visualCaption: "RSI가 30 아래로 내려왔다가 다시 30을 위로 뚫고 올라설 때 단기 반등 확률이 높아집니다.",
            summary: [
                "RSI는 최근 14일간 상승 힘과 하락 힘의 비율을 0~100 점수로 보여줍니다.",
                "70 이상은 '단기 과열(추격 주의)', 30 이하는 '과매도(바닥 반등 관찰)' 구간으로 해석합니다.",
                "RSI 30 아래에 닿자마자 사기보다, 30선을 다시 위로 돌파할 때 거래량을 함께 확인하는 것이 안전합니다.",
            ],
            checklist: [
                "RSI가 30 이하 과매도 구간에서 고개를 들고 30선을 상향 돌파했는지 확인하세요.",
                "주가는 신저가인데 RSI 저점은 높아지는 '상승 다이버전스'가 나오면 신뢰도가 크게 올라갑니다.",
                "강한 하락 추세에서는 RSI 30 아래에 오래 머물 수 있으니 반드시 20일선·거래량과 함께 보세요.",
            ],
            trapWarning: "급락하는 악재 종목은 RSI가 20 이하로 떨어져도 계속 하락할 수 있습니다. 지표 하나만 믿고 몰빵하지 말고 분할로 접근하세요!",
            quiz: {
                question: "Q. RSI 지표가 30 이하로 내려왔을 때, 가장 안전한 바닥 확인 신호는 무엇일까요?",
                options: [
                    "RSI가 30에 닿자마자 전액 즉시 매수한다",
                    "RSI가 30 아래에서 고개를 들어 30선을 위로 재돌파하고 거래량이 붙을 때 확인한다",
                ],
                answerIdx: 1,
                explanation: "정확해요! 떨어지는 칼날을 바로 잡기보다, RSI가 30선을 다시 위로 뚫으며 반등 힘이 확인될 때 대응하는 것이 훨씬 안전합니다.",
            },
        };
    }

    if (text.includes("볼린저") || text.includes("bollinger")) {
        return {
            kind: "bollinger",
            badge: "변동성 지표 · 볼린저 밴드",
            level: "초급~중급",
            readTime: "약 4분 완성",
            visualTitle: "볼린저 밴드 수축(스퀴즈) ➔ 상단 돌파 흐름",
            visualCaption: "밴드 폭이 좁아지며 에너지를 모은 뒤, 거래량과 함께 상단을 뚫을 때 강한 추세가 시작되는 경우가 많습니다.",
            summary: [
                "볼린저 밴드는 20일 이동평균선(중심선)을 기준으로 주가의 정상 변동 범위를 상단·하단 선으로 그립니다.",
                "주가 움직임의 약 95%는 밴드 안에서 움직이며, 밴드 폭이 좁아지면(스퀴즈) 곧 큰 방향성 변동이 임박했다는 신호입니다.",
                "하단선 이탈 후 중심선(20일선) 회복 여부, 또는 수축 후 거래량을 동반한 상단 돌파를 핵심 타점으로 봅니다.",
            ],
            checklist: [
                "밴드 폭이 평소보다 눈에 띄게 좁아진 '스퀴즈(응축)' 구간인지 먼저 확인하세요.",
                "하단선에 닿았다고 무조건 반등하지 않으므로, 양봉 전환과 거래량 증가를 함께 체크하세요.",
                "상단선을 타고 오르는 강한 추세장에서는 중심선(20일선) 이탈 전까지 추세를 지켜보는 전략이 유효합니다.",
            ],
            trapWarning: "밴드 하단을 뚫고 계속 미끄러지는 '밴드 워크(하락 추세)'에서는 단순 하단 터치 매수가 큰 손실로 이어질 수 있습니다.",
            quiz: {
                question: "Q. 볼린저 밴드의 상단선과 하단선 사이 폭이 매우 좁아졌을 때(스퀴즈) 의미하는 것은?",
                options: [
                    "에너지가 응축되어 조만간 위나 아래로 큰 주가 변동이 나올 가능성이 높다",
                    "앞으로 몇 달간 주가가 절대 움직이지 않는다는 뜻이다",
                ],
                answerIdx: 0,
                explanation: "정답입니다! 변동성이 극도로 줄어든 스퀴즈 구간 이후에는 강한 추세 분출이 자주 나타나므로 돌파 방향과 거래량을 주시해야 합니다.",
            },
        };
    }

    if (
        text.includes("이동평균") ||
        text.includes("이평선") ||
        text.includes("골든") ||
        text.includes("정배열") ||
        text.includes("눌림목") ||
        text.includes("20일선") ||
        text.includes("macd") ||
        text.includes("타점") ||
        text.includes("반등")
    ) {
        return {
            kind: "moving_average",
            badge: "추세 & 실전 매매 타점",
            level: "입문 필수",
            readTime: "약 5분 완성",
            visualTitle: "정배열 골든크로스 & 20일선 건강한 눌림목 자리",
            visualCaption: "단기선(20일)이 중기선(60일)을 뚫고 올라선 뒤, 20일선 부근에서 지지를 확인하는 자리가 대표적인 눌림목 구간입니다.",
            summary: [
                "이동평균선은 5일(단기)·20일(세력·심리선)·60일(수급선)·120일(경기선) 동안 투자자들의 평균 매수가를 선으로 보여줍니다.",
                "단기선이 장기선 위에 놓인 '정배열'은 상승 추세, 반대로 아래에 깔린 '역배열'은 매물대가 많은 하락 추세입니다.",
                "급등주를 꼭대기에서 쫓기보다, 정배열 상승 중 20일선 부근까지 거래량이 줄며 쉬어가는 '눌림목'이 손익비가 좋습니다.",
            ],
            checklist: [
                "현재 주가가 20일선·60일선 위에 있는 정배열(상승 추세) 종목인지 먼저 확인하세요.",
                "눌림목 조정 구간에서는 거래량이 줄어들고, 반등 양봉이 나올 때 거래량이 늘어나는지 보세요.",
                "진입 전 '20일선(또는 직전 저점) 이탈 시 대응 기준'을 미리 정해두어야 흔들리지 않습니다.",
            ],
            trapWarning: "역배열 하락 추세에서 잠깐 나오는 반등에 속아 진입하면, 위에 쌓인 본전 매물대에 막혀 다시 밀리는 경우가 많습니다.",
            quiz: {
                question: "Q. 상승 추세에서 건강한 '눌림목' 구간일 때 일반적으로 나타나는 거래량 특징은?",
                options: [
                    "주가가 잠시 쉬어갈 때 거래량이 확 줄어들고, 다시 오를 때 거래량이 늘어난다",
                    "주가가 빠질 때 역대급 대량 거래량이 쏟아져 나온다",
                ],
                answerIdx: 0,
                explanation: "완벽해요! 주가가 조정받을 때 거래량이 줄어든다는 것은 큰손들이 팔지 않고 숨만 고른다는 뜻이며, 반등 시 거래량이 붙으면 좋은 신호입니다.",
            },
        };
    }

    if (
        text.includes("캔들") ||
        text.includes("패턴") ||
        text.includes("하이킨") ||
        text.includes("망치") ||
        text.includes("유성") ||
        text.includes("흑운") ||
        text.includes("갭") ||
        text.includes("헤드앤숄더")
    ) {
        return {
            kind: "candle",
            badge: "캔들 심리 & 차트 패턴",
            level: "입문 필수",
            readTime: "약 4분 완성",
            visualTitle: "초보자가 꼭 외워야 할 실전 핵심 캔들 3종",
            visualCaption: "캔들의 꼬리 길이는 장중 매수세와 매도세가 치열하게 싸운 흔적을 그대로 보여줍니다.",
            summary: [
                "빨간 양봉은 시가보다 종가가 높게 끝난 '매수세 승리', 파란 음봉은 '매도세 승리'를 뜻합니다.",
                "바닥권에서 아래꼬리가 긴 '망치형'은 저가 매수세 유입 신호, 고점권에서 윗꼬리가 긴 '유성형'은 차익 매물 경계 신호입니다.",
                "같은 캔들 모양이라도 '바닥에서 나왔는지, 급등 꼭대기에서 나왔는지' 위치에 따라 해석이 완전히 달라집니다.",
            ],
            checklist: [
                "캔들 모양만 따로 보지 말고, 직전 추세(바닥권 vs 고점권)에서의 위치를 먼저 확인하세요.",
                "긴 아래꼬리나 장대양봉에 평소 1.5~2배 이상 거래량이 실렸는지 교차 검증하세요.",
                "하루 캔들 하나로 단정 짓지 말고, 다음 날 시가·종가가 흐름을 이어가는지 확인하세요.",
            ],
            trapWarning: "거래량이 거의 없는 상태에서 만들어진 망치형이나 장대양봉은 신뢰도가 낮아 가짜 신호(속임수)일 가능성이 큽니다.",
            quiz: {
                question: "Q. 주가가 한동안 크게 오른 고점 부근에서 '윗꼬리가 매우 긴 캔들(유성형)'과 대량 거래량이 나왔다면?",
                options: [
                    "고점에서 차익 실현 매물이 많이 쏟아졌으므로 단기 과열·조정을 경계해야 한다",
                    "무조건 다음 날 상한가가 보장된다는 신호다",
                ],
                answerIdx: 0,
                explanation: "정답입니다! 고점에서 긴 윗꼬리와 대량 거래량이 동반되면 매수세가 밀리고 차익 매물이 쏟아졌다는 대표적인 경계 신호입니다.",
            },
        };
    }

    if (text.includes("거래량") || text.includes("수급") || text.includes("세력") || text.includes("msci") || text.includes("패시브")) {
        return {
            kind: "volume",
            badge: "거래량 & 스마트머니 수급",
            level: "초급 (실전 핵심)",
            readTime: "약 4분 완성",
            visualTitle: "거래량 폭발 돌파 vs 거래량 없는 속임수 반등",
            visualCaption: "주가는 속일 수 있어도 거래량은 속일 수 없습니다. 진짜 돌파는 반드시 거래량 증가가 동반됩니다.",
            summary: [
                "거래량은 시장 참여자들의 관심과 실제 자금(외국인·기관) 유입 규모를 보여주는 가장 정직한 지표입니다.",
                "바닥권 횡보 후 평소 2~3배 이상 거래량이 터지며 저항선을 뚫으면 추세 전환의 강력한 신호가 됩니다.",
                "주가는 오르는데 거래량이 계속 줄어든다면 상승 에너지가 약해지고 있다는 경계 신호로 봅니다.",
            ],
            checklist: [
                "저항선 돌파 시 당일 거래량이 최근 5일·20일 평균 대비 1.5배 이상 실렸는지 확인하세요.",
                "개인만 사고 외국인·기관이 대량 매도하는지, 아니면 외국인·기관 쌍끌이 수급인지 체크하세요.",
                "단기 급등 후 고점에서 역대급 거래량과 장대음봉이 나오면 세력 이탈 가능성을 점검하세요.",
            ],
            trapWarning: "시총이 너무 작거나 일평균 거래대금이 10억 원 미만인 소외주는 작은 돈으로도 차트가 왜곡될 수 있어 주의해야 합니다.",
            quiz: {
                question: "Q. 주가가 저항선을 강하게 돌파할 때 신뢰도가 가장 높은 거래량 패턴은?",
                options: [
                    "최근 평균 거래량보다 1.5~3배 이상 거래량이 크게 늘어나며 돌파한다",
                    "거래량이 평소 절반 이하로 줄어든 채 조용히 올라간다",
                ],
                answerIdx: 0,
                explanation: "정확합니다! 큰 자금이 뒷받침된 거래량 동반 돌파가 훨씬 신뢰도 높은 진짜 추세 신호입니다.",
            },
        };
    }

    return {
        kind: "risk_value",
        badge: "실전 투자 원칙 · 리스크 관리",
        level: "전 단계 필수",
        readTime: "약 5분 완성",
        visualTitle: "지지선 · 목표 구간 · 손절 기준선 실전 설계도",
        visualCaption: "진입 전에 미리 '어디서 지지를 볼지, 어디가 깨지면 비중을 줄일지' 가격 기준선을 정해두는 것이 핵심입니다.",
        summary: [
            "투자의 성패는 한 번의 대박이 아니라, 큰 손실을 막고 손익비(기대수익 vs 예상손실)가 유리한 자리를 반복하는 데 달려 있습니다.",
            "재무 건전성(실적·현금흐름)으로 종목을 고르고, 차트(지지·저항선)로 분할 진입 가격대를 잡으면 실수가 크게 줄어듭니다.",
            "진입 전 미리 손절 기준선과 분할 비중을 정해두면 시장이 흔들려도 감정에 휘둘리지 않습니다.",
        ],
        checklist: [
            "매수 버튼 누르기 전, 나의 진입 이유·목표 구간·손절 기준 3가지를 한 줄로 적어 보세요.",
            "한 종목에 한 번에 올인하지 말고 2~3회 분할로 접근해 평균 단가와 심리적 여유를 확보하세요.",
            "기업 실적(매출·영업이익)이 악화되는 종목에는 무리한 물타기를 피하세요.",
        ],
        trapWarning: "근거 없는 물타기는 손실 종목 비중만 눈덩이처럼 키워 계좌 전체를 마비시키는 가장 흔한 실수입니다.",
        quiz: {
            question: "Q. 주식 투자에서 장기적으로 계좌를 지키기 위해 매수 전 반드시 정해두어야 할 것은?",
            options: [
                "진입 근거와 함께 내 예상이 틀렸을 때 대응할 손절·비중 축소 기준선",
                "주가가 떨어지면 무조건 원금 올인 물타기할 계획",
            ],
            answerIdx: 0,
            explanation: "정답입니다! 진입 전에 미리 리스크 한계선을 정해두어야 뇌동매매와 치명적 손실을 막을 수 있습니다.",
        },
    };
}

function ChartConceptSvg({ kind }: { kind: ChartVisualKind }) {
    if (kind === "rsi") {
        return (
            <svg viewBox="0 0 420 135" className="w-full h-auto rounded-2xl bg-[#070b14] border border-white/10">
                {/* 70 과매수 / 30 과매도 가이드선 */}
                <rect x="36" y="18" width="364" height="24" fill="rgba(244,63,94,0.12)" />
                <rect x="36" y="88" width="364" height="28" fill="rgba(16,185,129,0.12)" />
                <line x1="36" y1="42" x2="400" y2="42" stroke="#f43f5e" strokeDasharray="4 4" strokeWidth="1.2" />
                <line x1="36" y1="88" x2="400" y2="88" stroke="#10b981" strokeDasharray="4 4" strokeWidth="1.2" />
                <text x="8" y="45" fill="#fda4af" fontSize="10" fontWeight="700">70</text>
                <text x="8" y="92" fill="#6ee7b7" fontSize="10" fontWeight="700">30</text>
                <text x="325" y="34" fill="#fda4af" fontSize="10" fontWeight="800">과매수(과열 주의)</text>
                <text x="320" y="106" fill="#6ee7b7" fontSize="10" fontWeight="800">과매도(반등 관찰)</text>
                {/* RSI 곡선 */}
                <path
                    d="M 42 62 C 80 48, 105 24, 138 30 C 168 35, 195 104, 232 104 C 258 104, 276 80, 315 56 C 345 38, 372 48, 392 40"
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth="2.6"
                />
                {/* 과열 포인트 */}
                <circle cx="135" cy="30" r="4.5" fill="#f43f5e" stroke="#fff" strokeWidth="1.5" />
                <text x="108" y="16" fill="#fda4af" fontSize="9.5" fontWeight="800">단기 과열</text>
                {/* 재돌파 반등 포인트 */}
                <circle cx="268" cy="88" r="5" fill="#10b981" stroke="#fff" strokeWidth="1.5" />
                <text x="200" y="78" fill="#34d399" fontSize="10" fontWeight="800">★ 30선 재돌파 반등</text>
            </svg>
        );
    }

    if (kind === "bollinger") {
        return (
            <svg viewBox="0 0 420 135" className="w-full h-auto rounded-2xl bg-[#070b14] border border-white/10">
                {/* 밴드 영역 */}
                <path
                    d="M 25 32 Q 110 42, 185 58 Q 240 60, 290 22 L 395 16 L 395 96 Q 290 92, 240 82 Q 185 80, 110 100 L 25 108 Z"
                    fill="rgba(56,189,248,0.10)"
                />
                <path d="M 25 32 Q 110 42, 185 58 Q 240 60, 290 22 L 395 16" fill="none" stroke="#38bdf8" strokeWidth="1.5" />
                <path d="M 25 70 Q 110 71, 185 69 Q 240 71, 290 57 L 395 54" fill="none" stroke="#f59e0b" strokeDasharray="4 3" strokeWidth="1.4" />
                <path d="M 25 108 Q 110 100, 185 80 Q 240 82, 290 92 L 395 96" fill="none" stroke="#38bdf8" strokeWidth="1.5" />
                {/* 주가 선 */}
                <path
                    d="M 30 74 L 70 84 L 110 64 L 155 72 L 195 66 L 235 68 L 272 42 L 312 26 L 355 24 L 390 18"
                    fill="none"
                    stroke="#f8fafc"
                    strokeWidth="2.4"
                />
                {/* 스퀴즈 구간 표시 */}
                <rect x="165" y="50" width="75" height="38" rx="8" fill="none" stroke="#fbbf24" strokeDasharray="3 3" strokeWidth="1.4" />
                <text x="166" y="44" fill="#fde68a" fontSize="9.5" fontWeight="800">에너지 응축(스퀴즈)</text>
                <circle cx="282" cy="36" r="5" fill="#10b981" stroke="#fff" strokeWidth="1.5" />
                <text x="292" y="42" fill="#6ee7b7" fontSize="10" fontWeight="800">상단 확장 돌파!</text>
                <text x="320" y="68" fill="#fbbf24" fontSize="9.5" fontWeight="700">20일 중심선</text>
            </svg>
        );
    }

    if (kind === "moving_average") {
        return (
            <svg viewBox="0 0 420 135" className="w-full h-auto rounded-2xl bg-[#070b14] border border-white/10">
                {/* 60일선 */}
                <path d="M 25 104 Q 140 96, 250 78 T 395 54" fill="none" stroke="#a78bfa" strokeWidth="2" />
                {/* 20일선 */}
                <path d="M 25 114 Q 115 98, 170 82 T 300 56 T 395 28" fill="none" stroke="#fbbf24" strokeWidth="2.2" />
                {/* 주가 흐름 */}
                <path
                    d="M 30 112 L 85 96 L 138 78 L 195 52 L 240 66 L 272 60 L 325 32 L 390 18"
                    fill="none"
                    stroke="#34d399"
                    strokeWidth="2.4"
                />
                {/* 골든크로스 */}
                <circle cx="144" cy="91" r="5" fill="#fbbf24" stroke="#fff" strokeWidth="1.5" />
                <text x="72" y="124" fill="#fde68a" fontSize="9.5" fontWeight="800">★ 골든크로스 (정배열 전환)</text>
                {/* 20일선 눌림목 */}
                <circle cx="242" cy="66" r="5.5" fill="#10b981" stroke="#fff" strokeWidth="1.5" />
                <text x="235" y="88" fill="#6ee7b7" fontSize="10" fontWeight="800">🎯 20일선 눌림목 지지</text>
                <text x="330" y="47" fill="#fbbf24" fontSize="9.5" fontWeight="700">20일선</text>
                <text x="330" y="70" fill="#c4b5fd" fontSize="9.5" fontWeight="700">60일선</text>
            </svg>
        );
    }

    if (kind === "candle") {
        return (
            <svg viewBox="0 0 420 135" className="w-full h-auto rounded-2xl bg-[#070b14] border border-white/10">
                {/* 1. 장대양봉 */}
                <line x1="75" y1="22" x2="75" y2="104" stroke="#f43f5e" strokeWidth="2" />
                <rect x="63" y="34" width="24" height="58" rx="3" fill="#f43f5e" />
                <text x="75" y="122" textAnchor="middle" fill="#fda4af" fontSize="10" fontWeight="800">장대양봉 (강한 매수)</text>
                {/* 2. 망치형 */}
                <line x1="210" y1="30" x2="210" y2="104" stroke="#10b981" strokeWidth="2.2" />
                <rect x="198" y="34" width="24" height="22" rx="3" fill="#10b981" />
                <text x="210" y="122" textAnchor="middle" fill="#6ee7b7" fontSize="10" fontWeight="800">망치형 (바닥 반전)</text>
                {/* 3. 유성형 */}
                <line x1="345" y1="22" x2="345" y2="98" stroke="#38bdf8" strokeWidth="2.2" />
                <rect x="333" y="74" width="24" height="20" rx="3" fill="#38bdf8" />
                <text x="345" y="122" textAnchor="middle" fill="#7dd3fc" fontSize="10" fontWeight="800">유성형 (고점 경계)</text>
            </svg>
        );
    }

    if (kind === "volume") {
        return (
            <svg viewBox="0 0 420 135" className="w-full h-auto rounded-2xl bg-[#070b14] border border-white/10">
                {/* 저항선 */}
                <line x1="25" y1="54" x2="395" y2="54" stroke="#f59e0b" strokeDasharray="4 4" strokeWidth="1.3" />
                <text x="30" y="47" fill="#fde68a" fontSize="9.5" fontWeight="800">직전 저항선</text>
                {/* 주가 */}
                <path d="M 30 74 L 90 68 L 150 72 L 210 64 L 250 40 L 315 24 L 385 18" fill="none" stroke="#f8fafc" strokeWidth="2.4" />
                {/* 거래량 막대 */}
                {[12, 10, 14, 11, 13, 12, 46, 36, 28, 32].map((h, i) => (
                    <rect
                        key={i}
                        x={32 + i * 36}
                        y={124 - h}
                        width="18"
                        height={h}
                        rx="2"
                        fill={i >= 6 ? "#f43f5e" : "#475569"}
                    />
                ))}
                <circle cx="250" cy="40" r="5" fill="#10b981" stroke="#fff" strokeWidth="1.5" />
                <text x="260" y="42" fill="#6ee7b7" fontSize="10" fontWeight="800">거래량 3배↑ 진짜 돌파!</text>
            </svg>
        );
    }

    return (
        <svg viewBox="0 0 420 135" className="w-full h-auto rounded-2xl bg-[#070b14] border border-white/10">
            <line x1="25" y1="28" x2="395" y2="28" stroke="#10b981" strokeDasharray="4 4" strokeWidth="1.3" />
            <line x1="25" y1="74" x2="395" y2="74" stroke="#38bdf8" strokeDasharray="4 4" strokeWidth="1.3" />
            <line x1="25" y1="108" x2="395" y2="108" stroke="#f43f5e" strokeDasharray="4 4" strokeWidth="1.3" />
            <text x="315" y="23" fill="#6ee7b7" fontSize="9.5" fontWeight="800">목표 익절 구간 (+15~20%)</text>
            <text x="315" y="69" fill="#7dd3fc" fontSize="9.5" fontWeight="800">분할 진입·지지선</text>
            <text x="315" y="103" fill="#fda4af" fontSize="9.5" fontWeight="800">손절 방어선 (-4~5%)</text>
            <path d="M 30 92 L 95 84 L 155 74 L 210 76 L 275 46 L 340 28" fill="none" stroke="#f8fafc" strokeWidth="2.4" />
            <circle cx="155" cy="74" r="5" fill="#38bdf8" stroke="#fff" strokeWidth="1.5" />
            <text x="112" y="64" fill="#bae6fd" fontSize="9.5" fontWeight="800">손익비 1:3+ 유리한 자리</text>
        </svg>
    );
}

interface Props {
    title: string;
    tags?: string[];
    section: "top" | "bottom";
}

export default function TheoryStudyCompanion({ title, tags = [], section }: Props) {
    const pack = resolveStudyPack(title, tags);
    const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

    if (section === "top") {
        return (
            <section className="mb-10 space-y-5">
                <div className="rounded-3xl bg-gradient-to-br from-emerald-950/40 via-zinc-900/95 to-slate-950 border border-emerald-500/30 p-5 sm:p-6 shadow-xl space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-500/20 border border-emerald-400/30 text-emerald-200 text-xs font-black">
                                <GraduationCap className="w-3.5 h-3.5" />
                                1타 강사 5분 핵심 요약
                            </span>
                            <span className="px-2.5 py-1 rounded-xl bg-white/5 border border-white/10 text-[11px] font-bold text-zinc-300">
                                {pack.badge}
                            </span>
                        </div>
                        <div className="flex items-center gap-2 text-[11px] font-bold">
                            <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                난이도: {pack.level}
                            </span>
                            <span className="px-2 py-0.5 rounded-lg bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                                ⏱️ {pack.readTime}
                            </span>
                        </div>
                    </div>

                    {/* 눈으로 3초 이해하는 SVG 차트 도해 */}
                    <div className="space-y-2">
                        <div className="flex items-center gap-1.5 text-xs sm:text-sm font-black text-white">
                            <Sparkles className="w-4 h-4 text-emerald-400" />
                            <span>{pack.visualTitle}</span>
                        </div>
                        <ChartConceptSvg kind={pack.kind} />
                        <p className="text-xs text-emerald-200/90 font-semibold leading-relaxed break-keep">
                            💡 {pack.visualCaption}
                        </p>
                    </div>

                    {/* 핵심 3줄 요약 */}
                    <div className="pt-2 border-t border-white/10 space-y-2">
                        <div className="text-xs font-black text-zinc-300">📌 본문 읽기 전 꼭 기억할 3가지</div>
                        <ul className="space-y-2">
                            {pack.summary.map((line, i) => (
                                <li key={i} className="flex items-start gap-2.5 text-xs sm:text-sm text-zinc-100 leading-relaxed font-medium break-keep">
                                    <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-300 text-[11px] font-black flex items-center justify-center shrink-0 mt-0.5">
                                        {i + 1}
                                    </span>
                                    <span>{line}</span>
                                </li>
                            ))}
                        </ul>
                    </div>
                </div>
            </section>
        );
    }

    // section === "bottom"
    const isAnswered = selectedIdx !== null;
    const isCorrect = selectedIdx === pack.quiz.answerIdx;

    return (
        <section className="mt-12 space-y-5">
            {/* 1. 실전 차트 3대 체크리스트 + 가짜 신호 함정 주의 */}
            <div className="rounded-3xl bg-zinc-950/90 border border-white/10 p-5 sm:p-6 shadow-xl space-y-4">
                <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <h3 className="text-base sm:text-lg font-black text-white">
                        실전 차트 켤 때 꼭 확인할 3대 체크리스트
                    </h3>
                </div>

                <ul className="space-y-2.5">
                    {pack.checklist.map((item, i) => (
                        <li
                            key={i}
                            className="rounded-2xl bg-emerald-500/[0.06] border border-emerald-500/20 px-3.5 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-zinc-100 leading-relaxed font-medium break-keep"
                        >
                            <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-300 text-[11px] font-black flex items-center justify-center shrink-0 mt-0.5">
                                {i + 1}
                            </span>
                            <span>{item}</span>
                        </li>
                    ))}
                </ul>

                <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 px-4 py-3 flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <div className="text-xs sm:text-[13px] text-rose-100 leading-relaxed break-keep">
                        <strong className="text-rose-300">⚠️ 초보자가 가장 많이 속는 함정: </strong>
                        {pack.trapWarning}
                    </div>
                </div>
            </div>

            {/* 2. 30초 복습 미니 퀴즈 */}
            <div className="rounded-3xl bg-gradient-to-br from-indigo-950/35 via-zinc-950 to-zinc-950 border border-indigo-500/30 p-5 sm:p-6 shadow-xl space-y-4">
                <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <HelpCircle className="w-4 h-4 text-indigo-400" />
                        <h3 className="text-base sm:text-lg font-black text-white">
                            30초 복습 미니 퀴즈 (눌러서 정답 확인!)
                        </h3>
                    </div>
                    <span className="text-[11px] font-bold text-indigo-300 bg-indigo-500/15 border border-indigo-400/30 px-2.5 py-0.5 rounded-full">
                        실전 복습
                    </span>
                </div>

                <p className="text-sm sm:text-[15px] font-bold text-white leading-relaxed break-keep">
                    {pack.quiz.question}
                </p>

                <div className="space-y-2.5">
                    {pack.quiz.options.map((opt, idx) => {
                        const picked = selectedIdx === idx;
                        const rightOption = idx === pack.quiz.answerIdx;
                        let btnCls =
                            "bg-white/[0.04] hover:bg-white/[0.08] border-white/10 text-zinc-200";
                        if (isAnswered) {
                            if (rightOption) {
                                btnCls = "bg-emerald-500/20 border-emerald-400/60 text-emerald-100";
                            } else if (picked && !rightOption) {
                                btnCls = "bg-rose-500/20 border-rose-400/60 text-rose-100";
                            } else {
                                btnCls = "bg-white/[0.02] border-white/5 text-zinc-500";
                            }
                        }

                        return (
                            <button
                                key={idx}
                                type="button"
                                onClick={() => setSelectedIdx(idx)}
                                className={`w-full text-left px-4 py-3 rounded-2xl border text-xs sm:text-sm font-bold transition-all flex items-center justify-between gap-3 cursor-pointer ${btnCls}`}
                            >
                                <span className="break-keep leading-snug">
                                    {idx + 1}. {opt}
                                </span>
                                {isAnswered && rightOption && (
                                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                                )}
                                {isAnswered && picked && !rightOption && (
                                    <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                                )}
                            </button>
                        );
                    })}
                </div>

                {isAnswered && (
                    <div
                        className={`rounded-2xl px-4 py-3 border text-xs sm:text-sm font-semibold leading-relaxed break-keep ${
                            isCorrect
                                ? "bg-emerald-500/15 border-emerald-400/40 text-emerald-100"
                                : "bg-amber-500/15 border-amber-400/40 text-amber-100"
                        }`}
                    >
                        <strong>{isCorrect ? "⭕ 정답입니다! " : "💡 아쉽지만 다시 체크! "}</strong>
                        {pack.quiz.explanation}
                    </div>
                )}

                {/* 실제 종목 차트 적용 CTA */}
                <div className="pt-2 flex flex-col sm:flex-row gap-2.5">
                    <Link
                        href="/discovery"
                        className="flex-1 py-3 px-4 rounded-2xl bg-gradient-to-r from-emerald-500/20 to-cyan-500/20 hover:from-emerald-500/30 hover:to-cyan-500/30 border border-emerald-400/40 text-emerald-200 text-xs sm:text-sm font-black flex items-center justify-between transition-all"
                    >
                        <span className="flex items-center gap-2">
                            <Compass className="w-4 h-4 text-emerald-400" />
                            방금 배운 기법, 실제 종목 차트에서 바로 확인하기
                        </span>
                        <ArrowRight className="w-4 h-4 shrink-0" />
                    </Link>
                    <Link
                        href="/guide"
                        className="py-3 px-4 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-200 text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all"
                    >
                        <BookOpen className="w-4 h-4 text-zinc-400" />
                        <span>용어 백과사전</span>
                    </Link>
                </div>
            </div>
        </section>
    );
}

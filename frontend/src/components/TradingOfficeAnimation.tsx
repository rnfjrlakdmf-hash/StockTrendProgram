'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause, Terminal } from 'lucide-react';

export interface OfficeAgentSummary {
    id: string;
    name: string;
    role: string;
    icon: string;
    stage: 1 | 2 | 3 | 4;
    badge?: string;
    speech?: string;
    tone?: 'bull' | 'bear' | 'neutral';
}

export interface OfficeConsoleLog {
    category: 'all' | 'debate' | 'risk';
    title: string;
    body: string;
    tone?: 'bull' | 'bear' | 'neutral' | 'gold';
}

interface TradingOfficeAnimationProps {
    isAnalyzing: boolean;
    activeStage: number; // 0(대기), 1(애널리스트), 2(토론), 3(트레이더/리스크), 4(PM결재/집행)
    stockLabel?: string;
    priceLabel?: string;
    pmDecision?: 'BUY' | 'HOLD' | 'SELL' | null;
    pmConfidence?: number;
    entryLabel?: string;
    targetLabel?: string;
    stopLabel?: string;
    rrRatio?: number;
    agentSummaries?: OfficeAgentSummary[];
    consoleLogs?: OfficeConsoleLog[];
    onSelectAgent?: (agentId: string, stage: 1 | 2 | 3 | 4) => void;
}

interface CharacterDef {
    id: string;
    name: string;
    shortRole: string;
    stage: 1 | 2 | 3 | 4;
    shirt: string;
    hair: string;
    pants: string;
    glasses?: boolean;
    homeX: number;
    homeY: number;
    room: 'analysts' | 'debate' | 'risk' | 'pm' | 'trading';
    idleSpeech: string[];
}

// 760 x 470 우드 마루 픽셀 오피스 좌표계 (사진 속 5개 방 구성 재현!)
// [좌상단] 애널리스트 팀 (4인) | [중앙상단] 리서치 토론 회의실 (3인) | [우측] 트레이딩 본부 & 집행 (2인)
// [좌하단] PM 최종 결재실 (1인) | [중앙하단] 리스크 위원회 (3인)      | (우측 전체 높이에 트레이딩 본부)
const W = 760;
const H = 470;

// 방별 문(Doorway) 좌표 — 캐릭터가 벽을 뚫지 않고 문을 통과해 걸어감!
const DOORS = {
    analystsToDebate: { x: 256, y: 142 },
    analystsToPm: { x: 132, y: 312 },
    debateToRisk: { x: 392, y: 274 },
    debateToTrading: { x: 528, y: 142 },
    riskToPm: { x: 256, y: 392 },
    riskToTrading: { x: 528, y: 372 },
};

const CHARACTERS: CharacterDef[] = [
    // [방 1 · 좌상단] 애널리스트 팀 (4인)
    { id: 'chart_analyst', name: '민재현', shortRole: '차트', stage: 1, shirt: '#3b82f6', hair: '#27272a', pants: '#1e293b', glasses: true, homeX: 84, homeY: 112, room: 'analysts', idleSpeech: ['20일선 체크!', '캔들 지지 확인'] },
    { id: 'sentiment_analyst', name: '이수진', shortRole: '수급', stage: 1, shirt: '#06b6d4', hair: '#713f12', pants: '#1e293b', homeX: 186, homeY: 112, room: 'analysts', idleSpeech: ['외국인 매수 감시', '거래량 체크 중'] },
    { id: 'news_analyst', name: '박준영', shortRole: '뉴스', stage: 1, shirt: '#6366f1', hair: '#18181b', pants: '#1f2937', homeX: 84, homeY: 224, room: 'analysts', idleSpeech: ['공시 이상 무!', '뉴스 속보 체크'] },
    { id: 'fundamental_analyst', name: '한소연', shortRole: '재무', stage: 1, shirt: '#8b5cf6', hair: '#4a044e', pants: '#1f2937', glasses: true, homeX: 186, homeY: 224, room: 'analysts', idleSpeech: ['목표가 여유 OK', '실적 턴어라운드!'] },

    // [방 2 · 중앙상단] 리서치 토론 회의실 (3인: 매수파 vs 매도파 + 팀장)
    { id: 'bull_researcher', name: '강태훈', shortRole: '매수파', stage: 2, shirt: '#10b981', hair: '#1e293b', pants: '#14532d', homeX: 318, homeY: 162, room: 'debate', idleSpeech: ['지금이 매수 기회!', '상승 근거 탄탄'] },
    { id: 'bear_researcher', name: '윤지민', shortRole: '매도파', stage: 2, shirt: '#f43f5e', hair: '#4c0519', pants: '#3f1d2e', homeX: 466, homeY: 162, room: 'debate', idleSpeech: ['함정부터 찾자!', '고점 조심해야 함'] },
    { id: 'research_manager', name: '오승우', shortRole: '팀장', stage: 2, shirt: '#a855f7', hair: '#1e1b4b', pants: '#1e1b4b', glasses: true, homeX: 392, homeY: 96, room: 'debate', idleSpeech: ['양측 의견 정리!', '공정하게 판정'] },

    // [방 3 · 중앙하단] 리스크 위원회 (3인: 공격·중립·보수)
    { id: 'risk_aggressive', name: '정민수', shortRole: '공격파', stage: 3, shirt: '#f97316', hair: '#431407', pants: '#292524', homeX: 306, homeY: 382, room: 'risk', idleSpeech: ['손익비 좋으면 고!', '기회 놓치지 말자'] },
    { id: 'risk_neutral', name: '김하늘', shortRole: '중립파', stage: 3, shirt: '#eab308', hair: '#27272a', pants: '#1f2937', homeX: 392, homeY: 382, room: 'risk', idleSpeech: ['나눠 사기가 정답', '균형 맞추는 중'] },
    { id: 'risk_conservative', name: '서유진', shortRole: '보수파', stage: 3, shirt: '#ef4444', hair: '#18181b', pants: '#1e293b', glasses: true, homeX: 478, homeY: 382, room: 'risk', idleSpeech: ['원금 보호 1순위!', '손절선 꼭 지켜요'] },

    // [방 4 · 좌하단] PM 대표실 (최종 결재)
    { id: 'portfolio_manager', name: '권혁진', shortRole: 'PM실장', stage: 4, shirt: '#f59e0b', hair: '#0f172a', pants: '#1e293b', glasses: true, homeX: 132, homeY: 392, room: 'pm', idleSpeech: ['최종 결재 대기', '대표님 수익 최우선'] },

    // [방 5 · 우측] 트레이딩 본부 & 자동매매 집행 (2인)
    { id: 'trader', name: '최도윤', shortRole: '트레이더', stage: 3, shirt: '#0ea5e9', hair: '#1c1917', pants: '#0f172a', homeX: 604, homeY: 162, room: 'trading', idleSpeech: ['진입·손절 계산!', '호가창 집중 감시'] },
    { id: 'execution_engine', name: '집행봇', shortRole: '자동매매', stage: 4, shirt: '#10b981', hair: '#064e3b', pants: '#022c22', homeX: 650, homeY: 386, room: 'trading', idleSpeech: ['45초 감시 정상!', '주문 서버 대기중'] },
];

interface RuntimeChar {
    def: CharacterDef;
    x: number;
    y: number;
    waypoints: { x: number; y: number }[];
    carryingDoc: boolean;
    docColor: string;
    speech: string;
    speechTone: 'normal' | 'bull' | 'bear' | 'gold';
    speechReveal: number; // 0..1 타이핑 애니메이션 진행도
    walkPhase: number;
    facing: number;
    idleTimer: number;
    blinkPhase: number;
}

interface Particle {
    x: number;
    y: number;
    vx: number;
    vy: number;
    color: string;
    size: number;
    life: number;
    maxLife: number;
}

interface FloatingEmoji {
    x: number;
    y: number;
    emoji: string;
    life: number;
    maxLife: number;
}

interface FlyDoc {
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    progress: number;
    color: string;
    label: string;
}

function drawPixelRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string, stroke?: string, lw = 1) {
    ctx.fillStyle = fill;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lw;
        ctx.strokeRect(Math.round(x) + 0.5, Math.round(y) + 0.5, Math.round(w) - 1, Math.round(h) - 1);
    }
}

export default function TradingOfficeAnimation({
    isAnalyzing,
    activeStage,
    stockLabel = '',
    priceLabel = '',
    pmDecision = null,
    pmConfidence = 0,
    entryLabel = '',
    targetLabel = '',
    stopLabel = '',
    rrRatio = 0,
    agentSummaries = [],
    consoleLogs = [],
    onSelectAgent,
}: TradingOfficeAnimationProps) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const [replayStage, setReplayStage] = useState<number>(0);
    const [isPaused, setIsPaused] = useState<boolean>(false);
    const [hoveredAgent, setHoveredAgent] = useState<string | null>(null);
    const [consoleTab, setConsoleTab] = useState<'all' | 'debate' | 'risk'>('all');
    const [clockStr, setClockStr] = useState<string>('');
    const [liveSubtitle, setLiveSubtitle] = useState<{
        speaker: string;
        role: string;
        text: string;
        tone: 'normal' | 'bull' | 'bear' | 'gold';
    }>({
        speaker: '권혁진',
        role: 'PM실장',
        text: '13인 헤지펀드 관제실 라이브 가동 중 · 종목을 선택하시면 실시간 끝장토론이 시작됩니다.',
        tone: 'gold',
    });

    const effectiveStage = isAnalyzing ? Math.max(1, activeStage) : replayStage;

    // 실시간 시계 (KST)
    useEffect(() => {
        const tick = () => {
            const now = new Date();
            const kst = new Date(now.getTime() + (now.getTimezoneOffset() + 540) * 60000);
            const hh = String(kst.getHours()).padStart(2, '0');
            const mm = String(kst.getMinutes()).padStart(2, '0');
            const ss = String(kst.getSeconds()).padStart(2, '0');
            setClockStr(`KST ${hh}:${mm}:${ss}`);
        };
        tick();
        const id = setInterval(tick, 1000);
        return () => clearInterval(id);
    }, []);

    const stateRef = useRef({
        effectiveStage: 0,
        isAnalyzing: false,
        isPaused: false,
        pmDecision: null as 'BUY' | 'HOLD' | 'SELL' | null,
        pmConfidence: 0,
        stockLabel: '',
        entryLabel: '',
        targetLabel: '',
        stopLabel: '',
        rrRatio: 0,
        summariesMap: {} as Record<string, OfficeAgentSummary>,
        hoveredId: null as string | null,
    });

    useEffect(() => {
        const map: Record<string, OfficeAgentSummary> = {};
        agentSummaries.forEach((s) => {
            map[s.id] = s;
        });
        stateRef.current = {
            effectiveStage,
            isAnalyzing,
            isPaused,
            pmDecision,
            pmConfidence,
            stockLabel,
            entryLabel,
            targetLabel,
            stopLabel,
            rrRatio,
            summariesMap: map,
            hoveredId: hoveredAgent,
        };
    }, [effectiveStage, isAnalyzing, isPaused, pmDecision, pmConfidence, stockLabel, entryLabel, targetLabel, stopLabel, rrRatio, agentSummaries, hoveredAgent]);

    const startReplay = () => {
        setIsPaused(false);
        setReplayStage(1);
    };

    useEffect(() => {
        if (replayStage === 0) return;
        const durations: Record<number, number> = { 1: 2800, 2: 2800, 3: 2800, 4: 3600 };
        const timer = setTimeout(() => {
            if (replayStage < 4) setReplayStage((s) => s + 1);
            else setReplayStage(0);
        }, durations[replayStage] || 2600);
        return () => clearTimeout(timer);
    }, [replayStage]);

    const charsRef = useRef<RuntimeChar[]>(
        CHARACTERS.map((def, idx) => ({
            def,
            x: def.homeX,
            y: def.homeY,
            waypoints: [],
            carryingDoc: false,
            docColor: '#38bdf8',
            speech: '',
            speechTone: 'normal',
            speechReveal: 1,
            walkPhase: idx * 0.7,
            facing: 1,
            idleTimer: 1.4 + (idx % 5) * 1.1,
            blinkPhase: idx * 1.9,
        }))
    );

    const docsRef = useRef<FlyDoc[]>([]);
    const particlesRef = useRef<Particle[]>([]);
    const emojisRef = useRef<FloatingEmoji[]>([]);
    const prevStageRef = useRef<number>(0);
    const stampPopRef = useRef<number>(0);
    const clashTimerRef = useRef<number>(0);
    const relayTimerRef = useRef<number>(0.8);
    const relayStepRef = useRef<number>(0);
    const lastSubTextRef = useRef<string>('');

    // 60fps 픽셀 트레이딩 오피스 렌더 루프
    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        let rafId = 0;
        let lastTime = performance.now();

        const setStagePaths = (stage: number, prevStage: number) => {
            const sMap = stateRef.current.summariesMap;
            const pmDec = stateRef.current.pmDecision;

            if (stage !== prevStage && stage > 0) {
                if (stage === 2) {
                    docsRef.current.push({ fromX: 215, fromY: 142, toX: 392, toY: 152, progress: 0, color: '#38bdf8', label: '4인 분석서' });
                } else if (stage === 3) {
                    docsRef.current.push({ fromX: 460, fromY: 155, toX: 595, toY: 162, progress: 0, color: '#a855f7', label: '토론 판결서' });
                } else if (stage === 4) {
                    docsRef.current.push({ fromX: 392, fromY: 382, toX: 132, toY: 392, progress: 0, color: '#f59e0b', label: '최종 보고서' });
                    stampPopRef.current = 1.0;
                    // 🎆 PM 결재 도장 쾅! 황금/에메랄드 컨페티 폭발
                    const confColors = pmDec === 'BUY' ? ['#10b981', '#34d399', '#fbbf24', '#fef08a'] : ['#f59e0b', '#fbbf24', '#38bdf8', '#f43f5e'];
                    for (let k = 0; k < 28; k++) {
                        const ang = (Math.PI * 2 * k) / 28 + Math.random() * 0.25;
                        const spd = 45 + Math.random() * 85;
                        particlesRef.current.push({
                            x: 132,
                            y: 416,
                            vx: Math.cos(ang) * spd,
                            vy: Math.sin(ang) * spd - 35,
                            color: confColors[k % confColors.length],
                            size: 3 + Math.floor(Math.random() * 3),
                            life: 1.1 + Math.random() * 0.5,
                            maxLife: 1.6,
                        });
                    }
                    emojisRef.current.push({
                        x: 132,
                        y: 356,
                        emoji: pmDec === 'BUY' ? '🎉' : pmDec === 'SELL' ? '🛑' : '🤔',
                        life: 1.6,
                        maxLife: 1.6,
                    });
                    if (pmDec === 'BUY') {
                        setTimeout(() => {
                            docsRef.current.push({ fromX: 160, fromY: 392, toX: 650, toY: 386, progress: 0, color: '#10b981', label: '⚡ 매수 승인!' });
                        }, 650);
                    }
                }
            }

            charsRef.current.forEach((c) => {
                const sum = sMap[c.def.id];
                c.carryingDoc = false;
                c.speechTone = 'normal';
                c.speechReveal = 0;

                if (stage === 1) {
                    // 1단계: 애널리스트 4명 중 차트·수급 담당이 문을 통해 중앙 회의실로 서류 배달, 뉴스·재무는 자리에서 보고서 완성!
                    if (c.def.id === 'chart_analyst') {
                        c.waypoints = [DOORS.analystsToDebate, { x: 296, y: 126 }];
                        c.carryingDoc = true;
                        c.docColor = '#38bdf8';
                        c.speech = sum?.badge || '차트 분석 완료!';
                        c.speechTone = 'bull';
                    } else if (c.def.id === 'sentiment_analyst') {
                        c.waypoints = [DOORS.analystsToDebate, { x: 296, y: 174 }];
                        c.carryingDoc = true;
                        c.docColor = '#06b6d4';
                        c.speech = sum?.badge || '수급 보고서 전달!';
                    } else if (c.def.stage === 1) {
                        c.waypoints = [{ x: c.def.homeX, y: c.def.homeY }];
                        c.carryingDoc = true;
                        c.speech = sum?.badge || `${c.def.shortRole} 조사 완료!`;
                    } else {
                        c.waypoints = [{ x: c.def.homeX, y: c.def.homeY }];
                        c.speech = c.def.id === 'research_manager' ? '애널리스트 보고 접수!' : '';
                    }
                } else if (stage === 2) {
                    // 2단계: 애널리스트 복귀, 매수파 vs 매도파 회의 탁자 양옆으로 다가와 격론!
                    if (c.def.id === 'chart_analyst' || c.def.id === 'sentiment_analyst') {
                        c.waypoints = [DOORS.analystsToDebate, { x: c.def.homeX, y: c.def.homeY }];
                        c.speech = '';
                    } else if (c.def.id === 'bull_researcher') {
                        c.waypoints = [{ x: 344, y: 162 }];
                        c.speech = '손익비 유리! 매수 찬성!';
                        c.speechTone = 'bull';
                    } else if (c.def.id === 'bear_researcher') {
                        c.waypoints = [{ x: 440, y: 162 }];
                        c.speech = '잠깐! 하락 위험 확인!';
                        c.speechTone = 'bear';
                    } else if (c.def.id === 'research_manager') {
                        c.waypoints = [{ x: 392, y: 106 }];
                        c.carryingDoc = true;
                        c.docColor = '#a855f7';
                        c.speech = sum?.badge || '양쪽 의견 판정 중!';
                        c.speechTone = 'gold';
                    } else {
                        c.waypoints = [{ x: c.def.homeX, y: c.def.homeY }];
                        c.speech = '';
                    }
                } else if (stage === 3) {
                    // 3단계: 트레이더가 문(riskToTrading)을 지나 리스크 위원회실로 걸어와 진입·손절안 보고, 리스크 3인 투표!
                    if (c.def.id === 'trader') {
                        c.waypoints = [{ x: 562, y: 372 }, DOORS.riskToTrading, { x: 432, y: 332 }];
                        c.carryingDoc = true;
                        c.docColor = '#fbbf24';
                        c.speech = stateRef.current.entryLabel ? `진입 ${stateRef.current.entryLabel} 제안!` : '진입·손절안 보고!';
                        c.speechTone = 'gold';
                    } else if (c.def.room === 'risk') {
                        c.waypoints = [{ x: c.def.homeX, y: c.def.homeY - 8 }];
                        c.speech = sum?.badge ? `${c.def.shortRole}: ${sum.badge}` : '위험 심사 중!';
                        c.speechTone = sum?.badge?.includes('승인') ? 'bull' : sum?.badge?.includes('반대') ? 'bear' : 'gold';
                    } else {
                        c.waypoints = [{ x: c.def.homeX, y: c.def.homeY }];
                        c.speech = '';
                    }
                } else if (stage === 4) {
                    // 4단계: 트레이더 & 보수파가 문(riskToPm)을 통과해 좌하단 PM 대표실로 걸어와 최종 결재 보고!
                    if (c.def.id === 'trader') {
                        c.waypoints = [DOORS.riskToPm, { x: 186, y: 368 }];
                        c.carryingDoc = true;
                        c.docColor = '#fbbf24';
                        c.speech = 'PM님 최종 결재 올립니다!';
                        c.speechTone = 'gold';
                    } else if (c.def.id === 'risk_conservative') {
                        c.waypoints = [DOORS.riskToPm, { x: 196, y: 416 }];
                        c.speech = '손절 방어선 확인 완료!';
                        c.speechTone = 'bear';
                    } else if (c.def.id === 'portfolio_manager') {
                        c.waypoints = [{ x: 112, y: 392 }];
                        c.carryingDoc = true;
                        c.docColor = pmDec === 'BUY' ? '#10b981' : pmDec === 'SELL' ? '#f43f5e' : '#f59e0b';
                        c.speech =
                            pmDec === 'BUY'
                                ? `🟢 매수 승인! (${stateRef.current.pmConfidence}점)`
                                : pmDec === 'SELL'
                                ? `🔴 매수 거절! (${stateRef.current.pmConfidence}점)`
                                : pmDec === 'HOLD'
                                ? `🟡 관망 보류! (${stateRef.current.pmConfidence}점)`
                                : '최종 결재 검토 중!';
                        c.speechTone = pmDec === 'BUY' ? 'bull' : pmDec === 'SELL' ? 'bear' : 'gold';
                    } else if (c.def.id === 'execution_engine') {
                        c.waypoints = [{ x: 644, y: 386 }];
                        c.speech = pmDec === 'BUY' ? '⚡ 자동매매 등록 준비 완료!' : '🛡️ 안전 대기 유지';
                        c.speechTone = pmDec === 'BUY' ? 'bull' : 'normal';
                    } else {
                        c.waypoints = [{ x: c.def.homeX, y: c.def.homeY }];
                        c.speech = '';
                    }
                }
            });
        };

        const render = (now: number) => {
            const dt = Math.min(0.05, (now - lastTime) / 1000);
            lastTime = now;
            const st = stateRef.current;

            if (!st.isPaused) {
                if (st.effectiveStage !== prevStageRef.current) {
                    setStagePaths(st.effectiveStage, prevStageRef.current);
                    prevStageRef.current = st.effectiveStage;
                } else if (st.effectiveStage === 0 && prevStageRef.current !== 0) {
                    prevStageRef.current = 0;
                }

                // 캐릭터 길찾기 이동 & 대기 시 순서대로 진행되는 진짜 회사 회의 대화 릴레이!
                if (st.effectiveStage === 0) {
                    relayTimerRef.current -= dt;
                    if (relayTimerRef.current <= 0) {
                        relayTimerRef.current = 4.2;
                        // 13인 회의 순서: 애널리스트 4인 -> 매수파 -> 매도파 -> 팀장 -> 트레이더 -> 리스크 3인 -> PM -> 집행봇
                        const speakerOrder = [
                            'chart_analyst',
                            'sentiment_analyst',
                            'news_analyst',
                            'fundamental_analyst',
                            'bull_researcher',
                            'bear_researcher',
                            'research_manager',
                            'trader',
                            'risk_aggressive',
                            'risk_neutral',
                            'risk_conservative',
                            'portfolio_manager',
                            'execution_engine',
                        ];
                        const targetId = speakerOrder[relayStepRef.current % speakerOrder.length];
                        relayStepRef.current += 1;
                        const spChar = charsRef.current.find((x) => x.def.id === targetId) || charsRef.current[0];
                        const sum = st.summariesMap[spChar.def.id];
                        const fullDialog =
                            sum?.speech ||
                            sum?.badge ||
                            spChar.def.idleSpeech[Math.floor(Math.random() * spChar.def.idleSpeech.length)];
                        const shortBubble =
                            sum?.badge ||
                            (fullDialog.length > 18 ? `${fullDialog.slice(0, 17)}…` : fullDialog);

                        // 이전 발언자 말풍선은 자연스럽게 정리하고 현재 발언자 강조
                        charsRef.current.forEach((other) => {
                            if (other.def.id !== spChar.def.id && Math.random() < 0.6) {
                                other.speech = '';
                            }
                        });

                        spChar.speech = shortBubble;
                        spChar.speechTone =
                            sum?.tone === 'bull'
                                ? 'bull'
                                : sum?.tone === 'bear'
                                ? 'bear'
                                : spChar.def.id === 'portfolio_manager'
                                ? 'gold'
                                : 'normal';
                        spChar.speechReveal = 0;

                        // 동료 반응 이모지 팝업!
                        const reactionPool =
                            spChar.speechTone === 'bull'
                                ? ['🔥', '👍', '📈']
                                : spChar.speechTone === 'bear'
                                ? ['⚠️', '🤔', '🛡️']
                                : ['💡', '📊', '✅'];
                        emojisRef.current.push({
                            x: spChar.x + (Math.random() - 0.5) * 16,
                            y: spChar.y - 34,
                            emoji: reactionPool[Math.floor(Math.random() * reactionPool.length)],
                            life: 1.4,
                            maxLife: 1.4,
                        });

                        // 가끔 서류 들고 옆 방에 보고하러 걸어가는 생생한 연출!
                        if (Math.random() < 0.35 && spChar.waypoints.length === 0) {
                            if (spChar.def.room === 'analysts') {
                                spChar.waypoints = [DOORS.analystsToDebate, { x: 310, y: 145 }, DOORS.analystsToDebate, { x: spChar.def.homeX, y: spChar.def.homeY }];
                                spChar.carryingDoc = true;
                                spChar.docColor = '#38bdf8';
                            } else if (spChar.def.id === 'trader') {
                                spChar.waypoints = [{ x: 562, y: 372 }, DOORS.riskToTrading, { x: 440, y: 345 }, DOORS.riskToTrading, { x: spChar.def.homeX, y: spChar.def.homeY }];
                                spChar.carryingDoc = true;
                                spChar.docColor = '#fbbf24';
                            }
                        }

                        if (fullDialog !== lastSubTextRef.current) {
                            lastSubTextRef.current = fullDialog;
                            setLiveSubtitle({
                                speaker: spChar.def.name,
                                role: spChar.def.shortRole,
                                text: fullDialog,
                                tone: spChar.speechTone,
                            });
                        }
                    }
                } else {
                    // 회의 진행 중일 때 단계별 대표 발언자 자막 동기화
                    const stageRepId =
                        st.effectiveStage === 1
                            ? 'chart_analyst'
                            : st.effectiveStage === 2
                            ? 'bull_researcher'
                            : st.effectiveStage === 3
                            ? 'trader'
                            : 'portfolio_manager';
                    const repChar = charsRef.current.find((x) => x.def.id === stageRepId);
                    if (repChar && repChar.speech && repChar.speech !== lastSubTextRef.current) {
                        lastSubTextRef.current = repChar.speech;
                        setLiveSubtitle({
                            speaker: repChar.def.name,
                            role: repChar.def.shortRole,
                            text: repChar.speech,
                            tone: repChar.speechTone,
                        });
                    }
                }

                // ⚔️ 2단계 매수파 vs 매도파 끝장토론 에너지 불꽃 스파크 생성!
                if (st.effectiveStage === 2) {
                    clashTimerRef.current -= dt;
                    if (clashTimerRef.current <= 0) {
                        clashTimerRef.current = 0.14;
                        for (let k = 0; k < 4; k++) {
                            const isBullSpark = k % 2 === 0;
                            particlesRef.current.push({
                                x: 392 + (Math.random() - 0.5) * 14,
                                y: 158 + (Math.random() - 0.5) * 10,
                                vx: (Math.random() - 0.5) * 90,
                                vy: -25 - Math.random() * 55,
                                color: isBullSpark ? '#10b981' : '#f43f5e',
                                size: 2.5 + Math.random() * 2,
                                life: 0.45 + Math.random() * 0.25,
                                maxLife: 0.7,
                            });
                        }
                    }
                }

                charsRef.current.forEach((c, idx) => {
                    // 말풍선 타자기 진행
                    if (c.speech && c.speechReveal < 1) {
                        c.speechReveal = Math.min(1, c.speechReveal + dt * 2.4);
                    }
                    c.blinkPhase += dt;

                    if (st.effectiveStage === 0 && c.waypoints.length === 0) {
                        c.idleTimer -= dt;
                        if (c.idleTimer <= 0) {
                            c.idleTimer = 3.2 + ((idx * 1.3 + now * 0.001) % 3.5);
                            if (Math.random() < 0.45) {
                                c.waypoints = [
                                    {
                                        x: c.def.homeX + (Math.random() - 0.5) * 26,
                                        y: c.def.homeY + (Math.random() - 0.5) * 16,
                                    },
                                ];
                            } else {
                                c.waypoints = [{ x: c.def.homeX, y: c.def.homeY }];
                            }
                            if (Math.random() < 0.35) {
                                c.speech = '';
                            }
                            c.carryingDoc = false;
                        }
                    }

                    if (c.waypoints.length > 0) {
                        const target = c.waypoints[0];
                        const dx = target.x - c.x;
                        const dy = target.y - c.y;
                        const dist = Math.hypot(dx, dy);
                        const speed = st.effectiveStage > 0 ? 155 : 58;
                        if (dist > 2) {
                            const step = Math.min(dist, speed * dt);
                            c.x += (dx / dist) * step;
                            c.y += (dy / dist) * step;
                            c.walkPhase += dt * (st.effectiveStage > 0 ? 14 : 8.5);
                            if (Math.abs(dx) > 0.5) c.facing = dx >= 0 ? 1 : -1;
                        } else {
                            c.x = target.x;
                            c.y = target.y;
                            c.waypoints.shift();
                        }
                    }
                });

                docsRef.current = docsRef.current
                    .map((d) => ({ ...d, progress: d.progress + dt * 0.95 }))
                    .filter((d) => d.progress <= 1.0);

                // 파티클 물리 업데이트
                particlesRef.current = particlesRef.current
                    .map((p) => ({
                        ...p,
                        x: p.x + p.vx * dt,
                        y: p.y + p.vy * dt,
                        vy: p.vy + 140 * dt,
                        life: p.life - dt,
                    }))
                    .filter((p) => p.life > 0);

                // 떠다니는 리액션 이모지 업데이트
                emojisRef.current = emojisRef.current
                    .map((em) => ({
                        ...em,
                        y: em.y - 22 * dt,
                        life: em.life - dt,
                    }))
                    .filter((em) => em.life > 0);

                if (stampPopRef.current > 0) {
                    stampPopRef.current = Math.max(0, stampPopRef.current - dt * 1.4);
                }
            }

            // ── HiDPI 픽셀 아트 렌더링 시작 ──
            const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
            if (canvas.width !== W * dpr || canvas.height !== H * dpr) {
                canvas.width = W * dpr;
                canvas.height = H * dpr;
            }
            ctx.save();
            ctx.scale(dpr, dpr);
            ctx.imageSmoothingEnabled = false;

            // 1. 따뜻한 오크 우드 마루(나무 판자 바닥!) 그리기 (사진 속 픽셀 오피스 감성!)
            ctx.fillStyle = '#9c8056';
            ctx.fillRect(0, 0, W, H);
            for (let py = 0; py < H; py += 16) {
                ctx.fillStyle = (py / 16) % 2 === 0 ? '#a3875c' : '#967a50';
                ctx.fillRect(0, py, W, 16);
                ctx.fillStyle = 'rgba(62, 43, 22, 0.18)';
                ctx.fillRect(0, py + 15, W, 1);
                const offset = ((py / 16) % 2) * 32;
                for (let px = offset; px < W; px += 64) {
                    ctx.fillRect(px, py, 1, 16);
                }
            }

            // 2. 방별 구역 카펫/강조 바닥 + 원목 벽 파티션
            const rooms = [
                { x: 10, y: 10, w: 244, h: 294, label: '📊 애널리스트 팀 (4인)', active: st.effectiveStage === 1, accent: '#38bdf8' },
                { x: 258, y: 10, w: 268, h: 262, label: '✦ STOCKTREND CAPITAL · 토론실', active: st.effectiveStage === 2, accent: '#a855f7' },
                { x: 10, y: 308, w: 244, h: 152, label: '👔 PM 최종 결재실 (VIP)', active: st.effectiveStage === 4, accent: '#fbbf24' },
                { x: 258, y: 276, w: 268, h: 184, label: '🛡️ 리스크 위원회 (3인)', active: st.effectiveStage === 3, accent: '#f97316' },
                { x: 530, y: 10, w: 220, h: 450, label: '💼 트레이딩 본부 · 자동매매', active: st.effectiveStage === 3 || (st.effectiveStage === 4 && st.pmDecision === 'BUY'), accent: '#10b981' },
            ];

            // PM실 VIP 붉은/갈색 카펫 & 토론실 러그
            drawPixelRect(ctx, 26, 344, 212, 102, 'rgba(120, 53, 15, 0.32)', 'rgba(251, 191, 36, 0.35)', 1.5);
            drawPixelRect(ctx, 294, 114, 196, 108, 'rgba(88, 28, 135, 0.14)', 'rgba(168, 85, 247, 0.25)', 1);

            // 원목 벽 테두리 & 방 간판
            rooms.forEach((rm) => {
                ctx.lineWidth = rm.active ? 3 : 2;
                ctx.strokeStyle = rm.active ? rm.accent : '#3e2d1b';
                ctx.strokeRect(rm.x, rm.y, rm.w, rm.h);

                if (rm.active) {
                    ctx.fillStyle = `${rm.accent}18`;
                    ctx.fillRect(rm.x + 2, rm.y + 2, rm.w - 4, rm.h - 4);
                }

                // 상단 다크 픽셀 방 간판 (사진 속 검은 띠 간판!)
                drawPixelRect(ctx, rm.x + 6, rm.y + 6, rm.w - 12, 20, '#181410', rm.active ? rm.accent : '#5c462e', 1.2);
                ctx.fillStyle = rm.active ? '#fef08a' : '#e7dcc8';
                ctx.font = 'bold 10.5px monospace, sans-serif';
                ctx.fillText(rm.label, rm.x + 12, rm.y + 20);
            });

            // 방 사이 열린 문(Doorway) 바닥 강조 (벽 뚫기 없이 여기로 드나듦!)
            [
                { x: 251, y: 124, w: 10, h: 36 },
                { x: 114, y: 301, w: 36, h: 10 },
                { x: 374, y: 269, w: 36, h: 10 },
                { x: 523, y: 124, w: 10, h: 36 },
                { x: 251, y: 374, w: 10, h: 36 },
                { x: 523, y: 354, w: 10, h: 36 },
            ].forEach((dr) => {
                drawPixelRect(ctx, dr.x, dr.y, dr.w, dr.h, '#b4986d');
            });

            const blink = Math.floor(now / 450) % 2 === 0;

            // 3. 사무실 픽셀 가구 (원목 책상, 모니터, 화분, 회의 탁자, PM 화이트보드, 트레이딩 결재판)
            // 화분 그리기 헬퍼
            const drawPlant = (px: number, py: number) => {
                drawPixelRect(ctx, px, py + 8, 12, 10, '#9a3412', '#431407');
                drawPixelRect(ctx, px - 2, py, 16, 9, '#15803d', '#052e16');
                drawPixelRect(ctx, px + 2, py - 4, 8, 6, '#22c55e');
            };
            drawPlant(22, 42);
            drawPlant(226, 42);
            drawPlant(226, 430);
            drawPlant(544, 42);
            drawPlant(720, 42);

            // [방 1] 애널리스트 책상 4개 + 픽셀 모니터
            [
                [54, 124],
                [156, 124],
                [54, 236],
                [156, 236],
            ].forEach(([dx, dy], i) => {
                drawPixelRect(ctx, dx, dy, 62, 22, '#6b4c2e', '#3b2816', 1.5);
                drawPixelRect(ctx, dx + 14, dy + 3, 34, 13, '#0f172a', '#475569');
                ctx.strokeStyle = (i + (blink ? 1 : 0)) % 2 === 0 ? '#34d399' : '#f43f5e';
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                ctx.moveTo(dx + 17, dy + 12);
                ctx.lineTo(dx + 24, dy + 8);
                ctx.lineTo(dx + 32, dy + 11);
                ctx.lineTo(dx + 44, dy + 6);
                ctx.stroke();
            });

            // [방 2] 중앙 토론 회의실 큰 원목 탁자
            drawPixelRect(ctx, 356, 136, 72, 54, '#6b4c2e', '#3b2816', 2);
            drawPixelRect(ctx, 364, 144, 56, 38, '#7c5a37');
            ctx.fillStyle = '#fef3c7';
            ctx.font = 'bold 9.5px monospace';
            ctx.textAlign = 'center';
            ctx.fillText('BULL vs BEAR', 392, 166);
            ctx.textAlign = 'left';

            // [방 3] 리스크 위원회 책상 3개
            [
                [278, 396],
                [364, 396],
                [450, 396],
            ].forEach(([dx, dy]) => {
                drawPixelRect(ctx, dx, dy, 56, 20, '#6b4c2e', '#3b2816', 1.5);
                drawPixelRect(ctx, dx + 14, dy + 3, 28, 11, '#0f172a', '#475569');
                ctx.fillStyle = blink ? '#fb923c' : '#fbbf24';
                ctx.fillRect(dx + 18, dy + 7, 12, 3);
            });

            // [방 4] PM 대표실 대형 임원 책상 + 벽면 차트보드
            drawPixelRect(ctx, 22, 340, 48, 32, '#f8fafc', '#475569', 1.5);
            ctx.fillStyle = '#2563eb';
            ctx.fillRect(28, 354, 7, 12);
            ctx.fillStyle = '#10b981';
            ctx.fillRect(38, 348, 7, 18);
            ctx.fillStyle = '#f43f5e';
            ctx.fillRect(48, 358, 7, 8);
            drawPixelRect(ctx, 74, 404, 108, 26, '#573619', '#2b1808', 2);
            drawPixelRect(ctx, 114, 408, 28, 12, '#fef3c7', '#92400e');

            // [방 5 · 우측] 트레이딩 본부: 사진 속 반투명 다크 실시간 결재 전광판(BUY / R:R / 진입·목표·손절)!
            drawPixelRect(ctx, 544, 182, 192, 152, 'rgba(10, 15, 28, 0.90)', st.pmDecision === 'BUY' ? '#10b981' : st.pmDecision === 'SELL' ? '#f43f5e' : '#f59e0b', 1.5);
            const decTxt = st.pmDecision === 'BUY' ? 'BUY' : st.pmDecision === 'SELL' ? 'SELL' : st.pmDecision === 'HOLD' ? 'HOLD' : 'WAIT';
            const decCol = st.pmDecision === 'BUY' ? '#34d399' : st.pmDecision === 'SELL' ? '#fb7185' : '#fbbf24';
            ctx.fillStyle = decCol;
            ctx.font = 'bold 20px monospace';
            ctx.fillText(decTxt, 556, 208);
            if (st.pmConfidence > 0) {
                ctx.fillStyle = '#e2e8f0';
                ctx.font = 'bold 11px monospace';
                ctx.fillText(`${st.pmConfidence}%`, 690, 206);
            }
            // R:R 손익비 바
            drawPixelRect(ctx, 556, 218, 168, 20, 'rgba(16, 185, 129, 0.22)', '#10b981', 1);
            ctx.fillStyle = '#6ee7b7';
            ctx.font = 'bold 10.5px monospace';
            ctx.fillText(st.rrRatio > 0 ? `손익비 R:R 1 : ${st.rrRatio}` : '13인 헤지펀드 대기 중', 564, 232);

            ctx.font = 'bold 10px monospace';
            ctx.fillStyle = '#94a3b8';
            ctx.fillText('종목', 556, 256);
            ctx.fillStyle = '#ffffff';
            ctx.fillText((st.stockLabel || '-').slice(0, 14), 602, 256);

            ctx.fillStyle = '#38bdf8';
            ctx.fillText('진입가', 556, 274);
            ctx.fillStyle = '#e0f2fe';
            ctx.fillText(st.entryLabel || '-', 602, 274);

            ctx.fillStyle = '#fbbf24';
            ctx.fillText('목표가', 556, 292);
            ctx.fillStyle = '#fef3c7';
            ctx.fillText(st.targetLabel || '-', 602, 292);

            ctx.fillStyle = '#fb7185';
            ctx.fillText('손절선', 556, 310);
            ctx.fillStyle = '#ffe4e6';
            ctx.fillText(st.stopLabel || '-', 602, 310);

            // 트레이딩 본부 하단 집행 책상
            drawPixelRect(ctx, 616, 400, 68, 22, '#573619', '#2b1808', 1.5);
            drawPixelRect(ctx, 632, 403, 36, 13, '#052e16', '#10b981');
            ctx.fillStyle = blink ? '#34d399' : '#10b981';
            ctx.fillRect(637, 407, 26, 4);

            // 4. AI 직원 13명 픽셀 캐릭터 (Y좌표 정렬)
            // 3.5 ✨ 활성 회의실 스포트라이트 & 맥동 조명 (지금 회의 중인 방 강조!)
            if (st.effectiveStage > 0) {
                const pulse = 0.12 + Math.sin(now * 0.006) * 0.06;
                const spotMap: Record<number, { x: number; y: number; w: number; h: number; col: string }> = {
                    1: { x: 12, y: 12, w: 238, h: 294, col: `rgba(56, 189, 248, ${pulse})` },
                    2: { x: 262, y: 12, w: 260, h: 256, col: `rgba(168, 85, 247, ${pulse})` },
                    3: { x: 262, y: 280, w: 260, h: 178, col: `rgba(245, 158, 11, ${pulse})` },
                    4: { x: 12, y: 318, w: 238, h: 140, col: `rgba(16, 185, 129, ${pulse + 0.04})` },
                };
                const sp = spotMap[st.effectiveStage];
                if (sp) {
                    ctx.fillStyle = sp.col;
                    ctx.fillRect(sp.x, sp.y, sp.w, sp.h);
                    ctx.strokeStyle = sp.col.replace(/[\d.]+\)$/, '0.75)');
                    ctx.lineWidth = 2.5;
                    ctx.strokeRect(sp.x + 1, sp.y + 1, sp.w - 2, sp.h - 2);
                }
            }

            // ⚔️ 2단계 토론실 중앙 매수파 vs 매도파 배틀 마크
            if (st.effectiveStage === 2) {
                const vsScale = 1 + Math.sin(now * 0.012) * 0.14;
                ctx.save();
                ctx.translate(392, 160);
                ctx.scale(vsScale, vsScale);
                drawPixelRect(ctx, -20, -11, 40, 22, '#0f172a', '#f59e0b', 1.8);
                ctx.fillStyle = '#fef08a';
                ctx.font = 'bold 11px sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText('⚔️ VS', 0, 4);
                ctx.restore();
            }

            const sorted = [...charsRef.current].sort((a, b) => a.y - b.y);
            sorted.forEach((c) => {
                const isMoving = c.waypoints.length > 0;
                const isSpeaking = Boolean(c.speech);
                const bob = isMoving
                    ? Math.abs(Math.sin(c.walkPhase)) * 3.5
                    : isSpeaking
                    ? Math.abs(Math.sin(now * 0.01)) * 2.2
                    : Math.sin(now * 0.004 + c.def.homeX) * 0.7;
                const legSwing = isMoving ? Math.sin(c.walkPhase) * 3 : 0;
                const cx = Math.round(c.x);
                const cy = Math.round(c.y - bob);
                const isHover = st.hoveredId === c.def.id;

                // 🎙️ 발언자 발밑 맥동 음파 링
                if (isSpeaking) {
                    const ringPhase = (now * 0.0022 + c.def.homeX * 0.01) % 1;
                    ctx.beginPath();
                    ctx.ellipse(c.x, c.y + 12, 11 + ringPhase * 12, 4.5 + ringPhase * 5, 0, 0, Math.PI * 2);
                    ctx.strokeStyle =
                        c.speechTone === 'bull'
                            ? `rgba(16, 185, 129, ${0.75 * (1 - ringPhase)})`
                            : c.speechTone === 'bear'
                            ? `rgba(244, 63, 94, ${0.75 * (1 - ringPhase)})`
                            : `rgba(251, 191, 36, ${0.75 * (1 - ringPhase)})`;
                    ctx.lineWidth = 1.8;
                    ctx.stroke();
                }

                // 바닥 그림자
                ctx.beginPath();
                ctx.ellipse(c.x, c.y + 13, 10, 4, 0, 0, Math.PI * 2);
                ctx.fillStyle = 'rgba(20, 14, 8, 0.42)';
                ctx.fill();

                if (isHover) {
                    ctx.beginPath();
                    ctx.ellipse(c.x, c.y + 13, 15, 6, 0, 0, Math.PI * 2);
                    ctx.strokeStyle = '#fef08a';
                    ctx.lineWidth = 2;
                    ctx.stroke();
                }

                // 픽셀 바지/다리
                drawPixelRect(ctx, cx - 5, cy + 5 + legSwing * 0.35, 4, 8, c.def.pants);
                drawPixelRect(ctx, cx + 1, cy + 5 - legSwing * 0.35, 4, 8, c.def.pants);

                // 픽셀 셔츠/정장
                drawPixelRect(ctx, cx - 8, cy - 6, 16, 13, c.def.shirt, '#1e1b18');
                // 넥타이
                drawPixelRect(ctx, cx - 1, cy - 4, 2, 7, '#f8fafc');
                // 양팔 (발언 중일 때 한쪽 팔을 번쩍 들어 제스처!)
                const gestureLift = isSpeaking ? Math.sin(now * 0.014) * 2.5 : 0;
                drawPixelRect(ctx, cx - 11, cy - 4, 3, 9, c.def.shirt, '#1e1b18');
                if (isSpeaking && !c.carryingDoc) {
                    drawPixelRect(ctx, cx + 8, cy - 11 + gestureLift, 3, 10, c.def.shirt, '#1e1b18');
                } else {
                    drawPixelRect(ctx, cx + 8, cy - 4, 3, 9, c.def.shirt, '#1e1b18');
                }

                // 들고 이동하는 결재 서류!
                if (c.carryingDoc) {
                    drawPixelRect(ctx, cx + 8, cy - 8, 10, 12, '#ffffff', '#1e293b');
                    ctx.fillStyle = c.docColor;
                    ctx.fillRect(cx + 10, cy - 5, 6, 2);
                    ctx.fillRect(cx + 10, cy - 1, 6, 2);
                }

                // 픽셀 머리
                drawPixelRect(ctx, cx - 8, cy - 21, 16, 15, '#fde2c4', '#2e2014');
                // 머리카락
                drawPixelRect(ctx, cx - 9, cy - 23, 18, 7, c.def.hair);
                // 눈 깜빡임(blink) & 안경
                const es = c.facing;
                const isBlinking = (c.blinkPhase % 4.2) > 4.08;
                ctx.fillStyle = '#0f172a';
                if (isBlinking) {
                    ctx.fillRect(cx - 4 + es, cy - 13, 3, 1);
                    ctx.fillRect(cx + 2 + es, cy - 13, 3, 1);
                } else {
                    ctx.fillRect(cx - 4 + es, cy - 14, 2, 3);
                    ctx.fillRect(cx + 2 + es, cy - 14, 2, 3);
                }
                if (c.def.glasses) {
                    ctx.strokeStyle = '#334155';
                    ctx.lineWidth = 1;
                    ctx.strokeRect(cx - 6 + es, cy - 15.5, 5, 5);
                    ctx.strokeRect(cx + 1 + es, cy - 15.5, 5, 5);
                }

                // 이름표 (발 아래 픽셀 네임택)
                ctx.font = 'bold 9.5px sans-serif';
                const label = `${c.def.name}(${c.def.shortRole})`;
                const tw = ctx.measureText(label).width + 8;
                drawPixelRect(ctx, cx - tw / 2, c.y + 15, tw, 13, isHover ? '#fef08a' : 'rgba(20, 16, 12, 0.88)', '#5c462e');
                ctx.fillStyle = isHover ? '#0f172a' : '#f5ebd6';
                ctx.textAlign = 'center';
                ctx.fillText(label, cx, c.y + 24.5);
                ctx.textAlign = 'left';

                // 사진 속 감성 그대로! 타이핑 애니메이션 말풍선
                if (c.speech) {
                    ctx.font = 'bold 10px sans-serif';
                    const fullSp = c.speech.length > 18 ? `${c.speech.slice(0, 17)}…` : c.speech;
                    const visCount = Math.max(2, Math.ceil(fullSp.length * c.speechReveal));
                    const sp = fullSp.slice(0, visCount);
                    const bw = ctx.measureText(fullSp).width + 14;
                    const bx = Math.max(8, Math.min(W - bw - 8, cx - bw / 2));
                    const by = cy - 46;
                    const borderCol =
                        c.speechTone === 'bull' ? '#059669' : c.speechTone === 'bear' ? '#e11d48' : c.speechTone === 'gold' ? '#d97706' : '#18181b';
                    drawPixelRect(ctx, bx, by, bw, 20, '#ffffff', borderCol, 1.8);
                    // 말풍선 꼬리
                    ctx.fillStyle = '#ffffff';
                    ctx.fillRect(cx - 3, by + 19, 6, 4);
                    ctx.fillStyle = borderCol;
                    ctx.fillRect(cx - 3, by + 23, 6, 1.5);
                    ctx.fillStyle = c.speechTone === 'bull' ? '#065f46' : c.speechTone === 'bear' ? '#9f1239' : '#18181b';
                    ctx.textAlign = 'center';
                    ctx.fillText(sp, bx + bw / 2, by + 13.5);
                    ctx.textAlign = 'left';
                }
            });

            // 5. 날아가는 서류 패킷
            docsRef.current.forEach((d) => {
                const px = d.fromX + (d.toX - d.fromX) * d.progress;
                const py = d.fromY + (d.toY - d.fromY) * d.progress - Math.sin(d.progress * Math.PI) * 26;
                drawPixelRect(ctx, px - 30, py - 10, 60, 20, d.color, '#0f172a', 1.5);
                ctx.fillStyle = '#020617';
                ctx.font = 'bold 9.5px sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(d.label, px, py + 3.5);
                ctx.textAlign = 'left';
            });

            // 5.5 ✨ 불꽃·컨페티 파티클 & 떠다니는 리액션 이모지 렌더링
            particlesRef.current.forEach((p) => {
                ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
                ctx.fillStyle = p.color;
                ctx.fillRect(Math.round(p.x), Math.round(p.y), Math.round(p.size), Math.round(p.size));
            });
            ctx.globalAlpha = 1;

            emojisRef.current.forEach((em) => {
                ctx.globalAlpha = Math.max(0, Math.min(1, (em.life / em.maxLife) * 1.4));
                ctx.font = '14px sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(em.emoji, Math.round(em.x), Math.round(em.y));
            });
            ctx.globalAlpha = 1;
            ctx.textAlign = 'left';

            // 6. PM 최종 결재 도장 '쾅!' 충격파 + 스탬프 이펙트
            if ((st.effectiveStage === 4 || stampPopRef.current > 0) && st.pmDecision) {
                if (stampPopRef.current > 0.05) {
                    const waveR = (1 - stampPopRef.current) * 65 + 16;
                    ctx.beginPath();
                    ctx.arc(132, 424, waveR, 0, Math.PI * 2);
                    ctx.strokeStyle =
                        st.pmDecision === 'BUY'
                            ? `rgba(16, 185, 129, ${stampPopRef.current * 0.85})`
                            : `rgba(245, 158, 11, ${stampPopRef.current * 0.85})`;
                    ctx.lineWidth = 3;
                    ctx.stroke();
                }
                const scale = 1 + stampPopRef.current * 0.5;
                ctx.save();
                ctx.translate(132, 444);
                ctx.scale(scale, scale);
                ctx.rotate(-0.05);
                const sTxt =
                    st.pmDecision === 'BUY'
                        ? `🟢 매수 승인 (${st.pmConfidence}점)`
                        : st.pmDecision === 'SELL'
                        ? `🔴 매수 거절 (${st.pmConfidence}점)`
                        : `🟡 관망 보류 (${st.pmConfidence}점)`;
                const sCol = st.pmDecision === 'BUY' ? '#10b981' : st.pmDecision === 'SELL' ? '#f43f5e' : '#f59e0b';
                drawPixelRect(ctx, -70, -13, 140, 26, '#0f172a', sCol, 2.2);
                ctx.fillStyle = sCol;
                ctx.font = 'bold 11.5px sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(sTxt, 0, 4);
                ctx.restore();
            }

            ctx.restore();
            rafId = requestAnimationFrame(render);
        };

        rafId = requestAnimationFrame(render);
        return () => cancelAnimationFrame(rafId);
    }, []);

    const getHitAgent = (e: React.MouseEvent<HTMLCanvasElement>) => {
        const canvas = canvasRef.current;
        if (!canvas) return null;
        const rect = canvas.getBoundingClientRect();
        const mx = ((e.clientX - rect.left) / rect.width) * W;
        const my = ((e.clientY - rect.top) / rect.height) * H;
        for (let i = charsRef.current.length - 1; i >= 0; i--) {
            const c = charsRef.current[i];
            if (Math.hypot(mx - c.x, my - (c.y - 4)) <= 22) return c.def;
        }
        return null;
    };

    const filteredLogs = consoleLogs.filter((l) => consoleTab === 'all' || l.category === consoleTab);

    return (
        <div className="rounded-2xl bg-[#0b0e14] border-2 border-amber-500/35 overflow-hidden shadow-2xl">
            {/* 상단 PIXEL TRADING FLOOR 레트로 바 */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 bg-[#11151f] border-b border-amber-500/25">
                <div className="flex items-center gap-2.5 flex-wrap">
                    <span className="font-mono font-black text-xs text-amber-300 tracking-wider flex items-center gap-1.5">
                        <span>✦ PIXEL TRADING FLOOR</span>
                        <span className="text-zinc-500">|</span>
                        <span className="text-emerald-300">{stockLabel || '실시간 대기 중'}</span>
                        {priceLabel && <span className="text-white">{priceLabel}</span>}
                    </span>
                </div>

                <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] font-bold text-emerald-400 bg-black/50 px-2 py-0.5 rounded border border-emerald-500/30 hidden sm:inline">
                        {clockStr || 'KST LIVE'}
                    </span>
                    <button
                        type="button"
                        onClick={startReplay}
                        disabled={isAnalyzing}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/35 border border-amber-400/50 text-amber-200 text-[11px] font-black cursor-pointer disabled:opacity-50"
                    >
                        <Play className="w-3 h-3" />
                        <span>{replayStage > 0 ? `재생 중 (${replayStage}/4)` : '회의 장면 다시 재생'}</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => setIsPaused((p) => !p)}
                        className="p-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-zinc-300 cursor-pointer"
                        title={isPaused ? '재개' : '일시정지'}
                    >
                        {isPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                    </button>
                </div>
            </div>

            {/* 메인 2분할: [좌] 우드 마루 픽셀 오피스 캔버스  |  [우] AGENT CONSOLE 실시간 터미널 */}
            <div className="grid grid-cols-1 lg:grid-cols-12">
                <div className="lg:col-span-8 p-2 bg-[#16120c] overflow-x-auto">
                    <canvas
                        ref={canvasRef}
                        onMouseMove={(e) => {
                            const hit = getHitAgent(e);
                            setHoveredAgent(hit ? hit.id : null);
                        }}
                        onMouseLeave={() => setHoveredAgent(null)}
                        onClick={(e) => {
                            const hit = getHitAgent(e);
                            if (hit && onSelectAgent) onSelectAgent(hit.id, hit.stage);
                        }}
                        className={`w-full h-auto min-w-[540px] block rounded-lg border border-amber-900/60 ${
                            hoveredAgent ? 'cursor-pointer' : 'cursor-default'
                        }`}
                    />
                    {/* 🎙️ 실시간 라이브 회의 중계 자막 바 (전체 대화 문장 깔끔하게 표시) */}
                    <div className="mt-2 px-3 py-2 rounded-lg bg-[#0d121b] border border-amber-500/30 flex items-start sm:items-center gap-2 text-xs min-h-[40px]">
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-400/40 text-rose-300 text-[10px] font-black shrink-0 mt-0.5 sm:mt-0">
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-ping" />
                            LIVE 회의
                        </span>
                        <span className="font-black text-amber-300 shrink-0 mt-0.5 sm:mt-0">
                            {liveSubtitle.speaker}({liveSubtitle.role}):
                        </span>
                        <span
                            className={`font-bold leading-relaxed break-keep whitespace-normal ${
                                liveSubtitle.tone === 'bull'
                                    ? 'text-emerald-300'
                                    : liveSubtitle.tone === 'bear'
                                    ? 'text-rose-300'
                                    : 'text-zinc-100'
                            }`}
                        >
                            &ldquo;{liveSubtitle.text}&rdquo;
                        </span>
                    </div>
                </div>

                {/* 우측 AGENT CONSOLE (사진 속 우측 터미널 패널 그대로 구현!) */}
                <div className="lg:col-span-4 bg-[#090d14] border-t lg:border-t-0 lg:border-l border-white/10 flex flex-col justify-between">
                    <div className="p-3 space-y-2.5 flex-1 flex flex-col min-h-[260px] max-h-[460px]">
                        <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
                            <span className="font-mono text-xs font-black text-amber-300 inline-flex items-center gap-1.5">
                                <Terminal className="w-3.5 h-3.5" />
                                <span>AGENT CONSOLE</span>
                            </span>
                            <div className="flex items-center gap-1">
                                {[
                                    { id: 'all', label: '전체' },
                                    { id: 'debate', label: '토론' },
                                    { id: 'risk', label: '리스크' },
                                ].map((tb) => (
                                    <button
                                        key={tb.id}
                                        type="button"
                                        onClick={() => setConsoleTab(tb.id as any)}
                                        className={`px-2 py-0.5 rounded text-[10.5px] font-black cursor-pointer transition-colors ${
                                            consoleTab === tb.id
                                                ? 'bg-amber-400 text-slate-950'
                                                : 'bg-white/5 text-zinc-400 hover:text-white'
                                        }`}
                                    >
                                        {tb.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="flex-1 overflow-y-auto space-y-2 pr-1 font-mono text-[11px]">
                            {isAnalyzing && (
                                <div className="rounded-lg bg-cyan-950/40 border border-cyan-400/40 p-2 text-cyan-200 animate-pulse">
                                    ▶ [{activeStage}/4단계] AI 직원 13명이 실시간으로 이동하며 토론·심사 중입니다...
                                </div>
                            )}

                            {filteredLogs.length === 0 ? (
                                <div className="text-zinc-400 leading-relaxed py-3 font-sans text-xs">
                                    위에서 종목을 검색하거나 관심종목 칩을 눌러 <strong className="text-amber-300">[🚀 13인 헤지펀드 회의 소집]</strong>을 누르시면, 직원들이 방을 이동하며 보고한 실시간 회의 로그가 이곳에 기록됩니다!
                                </div>
                            ) : (
                                filteredLogs.map((log, i) => {
                                    const titleCol =
                                        log.tone === 'bull'
                                            ? 'text-emerald-300'
                                            : log.tone === 'bear'
                                            ? 'text-rose-300'
                                            : log.tone === 'gold'
                                            ? 'text-amber-300'
                                            : 'text-sky-300';
                                    return (
                                        <div key={i} className="rounded-lg bg-white/[0.03] border border-white/10 p-2 space-y-0.5">
                                            <div className={`font-black text-[11px] ${titleCol}`}>■ {log.title}</div>
                                            <p className="text-zinc-200 font-sans text-[11px] leading-relaxed break-keep">{log.body}</p>
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </div>

                    <div className="px-3 py-2 bg-black/50 border-t border-white/10 text-[10.5px] text-zinc-400 font-semibold flex items-center justify-between">
                        <span>👆 오피스 직원 클릭 ➔ 부서 보고서</span>
                        <span className="text-emerald-400 font-mono">● 13 AGENTS ONLINE</span>
                    </div>
                </div>
            </div>
        </div>
    );
}

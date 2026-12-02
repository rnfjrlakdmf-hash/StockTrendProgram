'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause, Volume2 } from 'lucide-react';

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

interface TradingOfficeAnimationProps {
    isAnalyzing: boolean;
    activeStage: number; // 0(대기), 1(애널리스트), 2(토론), 3(트레이더/리스크), 4(PM결재/집행)
    stockLabel?: string;
    pmDecision?: 'BUY' | 'HOLD' | 'SELL' | null;
    pmConfidence?: number;
    entryLabel?: string;
    targetLabel?: string;
    stopLabel?: string;
    agentSummaries?: OfficeAgentSummary[];
    onSelectAgent?: (agentId: string, stage: 1 | 2 | 3 | 4) => void;
}

interface CharacterDef {
    id: string;
    name: string;
    shortRole: string;
    stage: 1 | 2 | 3 | 4;
    shirt: string;
    hair: string;
    accent: string;
    homeX: number;
    homeY: number;
    idleSpeech: string[];
}

// 920 x 440 가상 좌표계 기준 13인 헤지펀드 회사 평면도 배치
const W = 920;
const H = 440;

const CHARACTERS: CharacterDef[] = [
    // [구역 1 · 좌상단] 애널리스트 4인
    { id: 'chart_analyst', name: '민재현', shortRole: '차트', stage: 1, shirt: '#38bdf8', hair: '#1e293b', accent: '#7dd3fc', homeX: 88, homeY: 112, idleSpeech: ['20일선 체크!', '캔들 패턴 분석중'] },
    { id: 'sentiment_analyst', name: '이수진', shortRole: '수급', stage: 1, shirt: '#22d3ee', hair: '#451a03', accent: '#67e8f9', homeX: 192, homeY: 112, idleSpeech: ['외국인 매수 감시', '거래량 체크 중'] },
    { id: 'news_analyst', name: '박준영', shortRole: '뉴스', stage: 1, shirt: '#60a5fa', hair: '#0f172a', accent: '#93c5fd', homeX: 88, homeY: 190, idleSpeech: ['DART 공시 확인!', '미국 뉴스 속보!'] },
    { id: 'fundamental_analyst', name: '한소연', shortRole: '재무', stage: 1, shirt: '#818cf8', hair: '#3b0764', accent: '#a5b4fc', homeX: 192, homeY: 190, idleSpeech: ['실적·목표가 점검', '영업이익 확인!'] },

    // [구역 2 · 중앙 상단] 리서치 끝장토론 3인 (매수파 vs 매도파 + 팀장)
    { id: 'bull_researcher', name: '강태훈', shortRole: '매수파', stage: 2, shirt: '#10b981', hair: '#1e293b', accent: '#6ee7b7', homeX: 392, homeY: 148, idleSpeech: ['기회 놓치면 손해!', '상승 근거 찾는 중'] },
    { id: 'bear_researcher', name: '윤지민', shortRole: '매도파', stage: 2, shirt: '#f43f5e', hair: '#4c0519', accent: '#fda4af', homeX: 528, homeY: 148, idleSpeech: ['함정부터 찾자!', '고점 위험 체크'] },
    { id: 'research_manager', name: '오승우', shortRole: '팀장', stage: 2, shirt: '#a855f7', hair: '#1e1b4b', accent: '#d8b4fe', homeX: 460, homeY: 96, idleSpeech: ['양쪽 의견 정리중', '공정하게 판정!'] },

    // [구역 3 · 우상단] 트레이더 + 리스크 위원회 3인
    { id: 'trader', name: '최도윤', shortRole: '트레이더', stage: 3, shirt: '#f59e0b', hair: '#1c1917', accent: '#fcd34d', homeX: 694, homeY: 112, idleSpeech: ['진입·손절 계산!', '호가창 집중!'] },
    { id: 'risk_aggressive', name: '정민수', shortRole: '공격파', stage: 3, shirt: '#fb923c', hair: '#431407', accent: '#fdba74', homeX: 816, homeY: 108, idleSpeech: ['손익비 좋으면 고!', '과감하게 검토'] },
    { id: 'risk_neutral', name: '김하늘', shortRole: '중립파', stage: 3, shirt: '#eab308', hair: '#3f3f46', accent: '#fde047', homeX: 694, homeY: 192, idleSpeech: ['분할 매수가 안전', '균형 맞추는 중'] },
    { id: 'risk_conservative', name: '서유진', shortRole: '보수파', stage: 3, shirt: '#ef4444', hair: '#1e293b', accent: '#fca5a5', homeX: 816, homeY: 192, idleSpeech: ['원금 보호 1순위!', '손절선 꼭 체크'] },

    // [구역 4 · 하단 VIP 룸] PM 최종 결재자 + 자동매매 집행 엔진
    { id: 'portfolio_manager', name: '권혁진', shortRole: 'PM실장', stage: 4, shirt: '#fbbf24', hair: '#0f172a', accent: '#fef08a', homeX: 425, homeY: 344, idleSpeech: ['최종 결재 대기', '대표님 수익 최우선'] },
    { id: 'execution_engine', name: '집행봇', shortRole: '자동매매', stage: 4, shirt: '#34d399', hair: '#064e3b', accent: '#6ee7b7', homeX: 742, homeY: 344, idleSpeech: ['45초 감시 정상', '주문 서버 대기중'] },
];

interface RuntimeChar {
    def: CharacterDef;
    x: number;
    y: number;
    targetX: number;
    targetY: number;
    carryingDoc: boolean;
    docColor: string;
    speech: string;
    speechColor: string;
    voteBadge: string;
    walkPhase: number;
    facing: number; // 1 right, -1 left
    idleTimer: number;
}

interface PacketAnim {
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    progress: number;
    color: string;
    label: string;
}

function drawRoundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
}

export default function TradingOfficeAnimation({
    isAnalyzing,
    activeStage,
    stockLabel = '',
    pmDecision = null,
    pmConfidence = 0,
    entryLabel = '',
    targetLabel = '',
    stopLabel = '',
    agentSummaries = [],
    onSelectAgent,
}: TradingOfficeAnimationProps) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const [replayStage, setReplayStage] = useState<number>(0); // 0이면 리플레이 아님, 1~4 리플레이 중
    const [isPaused, setIsPaused] = useState<boolean>(false);
    const [hoveredAgent, setHoveredAgent] = useState<string | null>(null);
    const [liveCaption, setLiveCaption] = useState<string>('🏢 AI 직원 13명이 각 부서에서 실시간 시장을 감시 중입니다. 종목을 맡기면 회의실로 모여 토론하고 결재합니다!');

    const effectiveStage = isAnalyzing ? Math.max(1, activeStage) : replayStage;

    // 외부 props를 ref로 동기화 (60fps 애니메이션 루프 재시작 없이 즉시 반영)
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
            summariesMap: map,
            hoveredId: hoveredAgent,
        };
    }, [effectiveStage, isAnalyzing, isPaused, pmDecision, pmConfidence, stockLabel, entryLabel, targetLabel, stopLabel, agentSummaries, hoveredAgent]);

    // 단계 변경 시 라이브 중계 자막 업데이트
    useEffect(() => {
        const st = stockLabel || '대상 종목';
        if (effectiveStage === 1) {
            setLiveCaption(`📊 [1단계] 애널리스트 4인이 [${st}] 차트·수급·뉴스·재무 보고서를 작성해 중앙 회의실로 걸어가는 중!`);
        } else if (effectiveStage === 2) {
            setLiveCaption(`⚔️ [2단계] 중앙 회의실 집합! 매수파 강태훈 vs 매도파 윤지민이 정면 반박 토론을 벌이고 오승우 팀장이 심판 중!`);
        } else if (effectiveStage === 3) {
            setLiveCaption(`🛡️ [3단계] 최도윤 트레이더가 진입·목표·손절 가격표를 들고 리스크 위원회 3인(공격·중립·보수)의 투표를 받는 중!`);
        } else if (effectiveStage === 4) {
            const decTxt =
                pmDecision === 'BUY'
                    ? `🟢 PM 권혁진 실장 최종 매수 승인 (${pmConfidence}점)! 자동매매 집행 서버로 결재 서류 전송 완료!`
                    : pmDecision === 'SELL'
                    ? `🔴 PM 권혁진 실장 매수 거절 (${pmConfidence}점)! 위험 경보 발령 · 자동매수 차단!`
                    : pmDecision === 'HOLD'
                    ? `🟡 PM 권혁진 실장 관망 보류 (${pmConfidence}점)! 바닥 확인 전까지 현금 보호 대기!`
                    : `👔 [4단계] PM 권혁진 실장이 모든 보고서를 최종 검토하고 결재 도장을 찍는 중!`;
            setLiveCaption(decTxt);
        } else if (pmDecision && stockLabel) {
            setLiveCaption(
                `✅ [${st}] 13인 헤지펀드 회의 완료 (${pmDecision === 'BUY' ? '🟢 매수 승인' : pmDecision === 'SELL' ? '🔴 매수 거절' : '🟡 관망 보류'} · ${pmConfidence}점) — 직원 클릭 시 발언 보기 · [▶️ 리플레이]로 이동 장면 다시 감상!`
            );
        } else {
            setLiveCaption('🏢 AI 직원 13명이 각 부서에서 실시간 시장을 감시 중입니다. 종목을 맡기면 회의실로 모여 토론하고 결재합니다!');
        }
    }, [effectiveStage, stockLabel, pmDecision, pmConfidence]);

    // 리플레이 버튼 핸들러 (1단계 -> 2단계 -> 3단계 -> 4단계 10초 영화처럼 재생!)
    const startReplay = () => {
        setIsPaused(false);
        setReplayStage(1);
    };

    useEffect(() => {
        if (replayStage === 0) return;
        const durations: Record<number, number> = { 1: 2600, 2: 2800, 3: 2600, 4: 3400 };
        const timer = setTimeout(() => {
            if (replayStage < 4) {
                setReplayStage((s) => s + 1);
            } else {
                setReplayStage(0);
            }
        }, durations[replayStage] || 2500);
        return () => clearTimeout(timer);
    }, [replayStage]);

    // 13인 캐릭터 런타임 상태 ref
    const charsRef = useRef<RuntimeChar[]>(
        CHARACTERS.map((def, idx) => ({
            def,
            x: def.homeX,
            y: def.homeY,
            targetX: def.homeX,
            targetY: def.homeY,
            carryingDoc: false,
            docColor: '#38bdf8',
            speech: '',
            speechColor: '#ffffff',
            voteBadge: '',
            walkPhase: idx * 0.7,
            facing: 1,
            idleTimer: 1.5 + (idx % 5) * 1.2,
        }))
    );

    const packetsRef = useRef<PacketAnim[]>([]);
    const prevStageRef = useRef<number>(0);
    const stampAnimRef = useRef<number>(0);

    // 60fps 메인 Canvas 렌더 루프
    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        let rafId = 0;
        let lastTime = performance.now();

        const updateTargetsForStage = (stage: number, prevStage: number) => {
            const chars = charsRef.current;
            const sMap = stateRef.current.summariesMap;
            const pmDec = stateRef.current.pmDecision;

            // 단계 전환 시 날아가는 결재 패킷 생성
            if (stage !== prevStage && stage > 0) {
                if (stage === 2) {
                    packetsRef.current.push({ fromX: 220, fromY: 150, toX: 460, toY: 150, progress: 0, color: '#38bdf8', label: '4인 분석서' });
                } else if (stage === 3) {
                    packetsRef.current.push({ fromX: 520, fromY: 150, toX: 700, toY: 145, progress: 0, color: '#a855f7', label: '토론 판결서' });
                } else if (stage === 4) {
                    packetsRef.current.push({ fromX: 740, fromY: 200, toX: 430, toY: 335, progress: 0, color: '#f59e0b', label: '리스크 심사서' });
                    stampAnimRef.current = 1.0;
                    if (pmDec === 'BUY') {
                        setTimeout(() => {
                            packetsRef.current.push({ fromX: 465, fromY: 344, toX: 735, toY: 344, progress: 0, color: '#10b981', label: '⚡ 매수 승인!' });
                        }, 650);
                    }
                }
            }

            chars.forEach((c) => {
                const sum = sMap[c.def.id];
                c.carryingDoc = false;
                c.voteBadge = '';

                if (stage === 1) {
                    // 1단계: 애널리스트 4명이 중앙 회의실 입구로 서류 들고 이동!
                    if (c.def.stage === 1) {
                        const offsets: Record<string, [number, number]> = {
                            chart_analyst: [320, 118],
                            sentiment_analyst: [320, 152],
                            news_analyst: [320, 186],
                            fundamental_analyst: [358, 206],
                        };
                        const [tx, ty] = offsets[c.def.id] || [c.def.homeX, c.def.homeY];
                        c.targetX = tx;
                        c.targetY = ty;
                        c.carryingDoc = true;
                        c.docColor = '#38bdf8';
                        c.speech = sum?.badge || `${c.def.shortRole} 보고서 전달!`;
                        c.speechColor = '#7dd3fc';
                    } else {
                        c.targetX = c.def.homeX;
                        c.targetY = c.def.homeY;
                        c.speech = c.def.id === 'research_manager' ? '애널리스트 보고 접수!' : '';
                    }
                } else if (stage === 2) {
                    // 2단계: 애널리스트는 자리 복귀, 매수파 vs 매도파 원탁 중앙으로 다가와 격론!
                    if (c.def.id === 'bull_researcher') {
                        c.targetX = 420;
                        c.targetY = 152;
                        c.speech = '지금이 매수 찬스!';
                        c.speechColor = '#6ee7b7';
                        c.voteBadge = '🐂 매수!';
                    } else if (c.def.id === 'bear_researcher') {
                        c.targetX = 500;
                        c.targetY = 152;
                        c.speech = '잠깐! 하락 위험 체크!';
                        c.speechColor = '#fda4af';
                        c.voteBadge = '🐻 주의!';
                    } else if (c.def.id === 'research_manager') {
                        c.targetX = 460;
                        c.targetY = 104;
                        c.carryingDoc = true;
                        c.docColor = '#a855f7';
                        c.speech = sum?.badge || '양측 근거 판정 중!';
                        c.speechColor = '#d8b4fe';
                    } else {
                        c.targetX = c.def.homeX;
                        c.targetY = c.def.homeY;
                        c.speech = '';
                    }
                } else if (stage === 3) {
                    // 3단계: 리서치 팀장이 트레이더에게 서류 전달, 트레이더가 리스크 위원회 중앙으로 이동 + 3인 투표!
                    if (c.def.id === 'trader') {
                        c.targetX = 752;
                        c.targetY = 148;
                        c.carryingDoc = true;
                        c.docColor = '#fbbf24';
                        c.speech = stateRef.current.entryLabel ? `진입 ${stateRef.current.entryLabel} 제안!` : '진입·손절가 제안!';
                        c.speechColor = '#fde68a';
                    } else if (c.def.stage === 3) {
                        const rPos: Record<string, [number, number]> = {
                            risk_aggressive: [805, 118],
                            risk_neutral: [710, 188],
                            risk_conservative: [805, 188],
                        };
                        const [tx, ty] = rPos[c.def.id] || [c.def.homeX, c.def.homeY];
                        c.targetX = tx;
                        c.targetY = ty;
                        c.voteBadge = sum?.badge || (c.def.id === 'risk_aggressive' ? '✅ 찬성' : c.def.id === 'risk_neutral' ? '⚖️ 분할' : '🛡️ 방어');
                        c.speech = sum?.badge ? `${c.def.shortRole}: ${sum.badge}` : '위험 심사 중!';
                        c.speechColor = '#fcd34d';
                    } else {
                        c.targetX = c.def.homeX;
                        c.targetY = c.def.homeY;
                        c.speech = '';
                    }
                } else if (stage === 4) {
                    // 4단계: 트레이더 & 보수파 리스크 팀원이 하단 VIP PM실로 결재 서류 들고 걸어옴!
                    if (c.def.id === 'trader') {
                        c.targetX = 348;
                        c.targetY = 342;
                        c.carryingDoc = true;
                        c.docColor = '#fbbf24';
                        c.speech = 'PM님 최종 결재 올립니다!';
                        c.speechColor = '#fde68a';
                    } else if (c.def.id === 'risk_conservative') {
                        c.targetX = 505;
                        c.targetY = 342;
                        c.speech = '손절선 확인 완료!';
                        c.speechColor = '#fca5a5';
                    } else if (c.def.id === 'portfolio_manager') {
                        c.targetX = 425;
                        c.targetY = 338;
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
                        c.speechColor = pmDec === 'BUY' ? '#6ee7b7' : pmDec === 'SELL' ? '#fda4af' : '#fde68a';
                    } else if (c.def.id === 'execution_engine') {
                        c.targetX = 742;
                        c.targetY = 344;
                        c.speech = pmDec === 'BUY' ? '⚡ 자동매매 감시 대기 완료!' : '🛡️ 매수 보류 · 안전 대기';
                        c.speechColor = pmDec === 'BUY' ? '#6ee7b7' : '#cbd5e1';
                    } else {
                        c.targetX = c.def.homeX;
                        c.targetY = c.def.homeY;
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
                    updateTargetsForStage(st.effectiveStage, prevStageRef.current);
                    prevStageRef.current = st.effectiveStage;
                } else if (st.effectiveStage > 0) {
                    // 분석 중 최신 summary 반영
                    updateTargetsForStage(st.effectiveStage, st.effectiveStage);
                }

                // 캐릭터 이동 & Idle(살아 숨 쉬는 회사) 모션 업데이트
                charsRef.current.forEach((c, idx) => {
                    if (st.effectiveStage === 0) {
                        c.idleTimer -= dt;
                        if (c.idleTimer <= 0) {
                            c.idleTimer = 3.2 + ((idx * 1.37 + now * 0.001) % 3.8);
                            // 자기 구역 안에서 살짝 걸어 다니거나 커피머신/화이트보드 근처 산책!
                            const roll = Math.random();
                            if (roll < 0.35 && c.def.stage <= 3) {
                                c.targetX = c.def.homeX + (Math.random() - 0.5) * 34;
                                c.targetY = c.def.homeY + (Math.random() - 0.5) * 20;
                            } else if (roll < 0.48 && c.def.stage === 1) {
                                // 휴게 라운지 커피머신 앞 산책
                                c.targetX = 128 + (Math.random() - 0.5) * 28;
                                c.targetY = 344 + (Math.random() - 0.5) * 18;
                            } else {
                                c.targetX = c.def.homeX;
                                c.targetY = c.def.homeY;
                            }
                            if (Math.random() < 0.45) {
                                const sum = st.summariesMap[c.def.id];
                                c.speech = sum?.badge || c.def.idleSpeech[Math.floor(Math.random() * c.def.idleSpeech.length)];
                                c.speechColor = '#e2e8f0';
                            } else {
                                c.speech = '';
                            }
                            c.carryingDoc = false;
                            c.voteBadge = '';
                        }
                    }

                    const dx = c.targetX - c.x;
                    const dy = c.targetY - c.y;
                    const dist = Math.hypot(dx, dy);
                    const speed = st.effectiveStage > 0 ? 155 : 42;
                    if (dist > 1.5) {
                        const step = Math.min(dist, speed * dt);
                        c.x += (dx / dist) * step;
                        c.y += (dy / dist) * step;
                        c.walkPhase += dt * (st.effectiveStage > 0 ? 14 : 7);
                        if (Math.abs(dx) > 0.5) c.facing = dx >= 0 ? 1 : -1;
                    } else {
                        c.x = c.targetX;
                        c.y = c.targetY;
                    }
                });

                // 날아가는 결재 패킷 업데이트
                packetsRef.current = packetsRef.current
                    .map((p) => ({ ...p, progress: p.progress + dt * 0.95 }))
                    .filter((p) => p.progress <= 1.0);

                if (stampAnimRef.current > 0) {
                    stampAnimRef.current = Math.max(0, stampAnimRef.current - dt * 1.4);
                }
            }

            // ── 그리기 시작 (HiDPI) ──
            const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
            if (canvas.width !== W * dpr || canvas.height !== H * dpr) {
                canvas.width = W * dpr;
                canvas.height = H * dpr;
            }
            ctx.save();
            ctx.scale(dpr, dpr);

            // 1. 배경 오피스 타일 바닥
            ctx.fillStyle = '#070c1a';
            ctx.fillRect(0, 0, W, H);
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.05)';
            ctx.lineWidth = 1;
            for (let gx = 0; gx <= W; gx += 24) {
                ctx.beginPath();
                ctx.moveTo(gx, 0);
                ctx.lineTo(gx, H);
                ctx.stroke();
            }
            for (let gy = 0; gy <= H; gy += 24) {
                ctx.beginPath();
                ctx.moveTo(0, gy);
                ctx.lineTo(W, gy);
                ctx.stroke();
            }

            // 중앙 복도(직원 이동 동선 바닥 러너)
            ctx.fillStyle = 'rgba(56, 189, 248, 0.06)';
            ctx.fillRect(20, 240, W - 40, 34);
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
            ctx.setLineDash([6, 6]);
            ctx.beginPath();
            ctx.moveTo(40, 257);
            ctx.lineTo(W - 40, 257);
            ctx.stroke();
            ctx.setLineDash([]);

            // 2. 5개 사무실 구역 그리기
            const rooms = [
                { x: 18, y: 18, w: 256, h: 214, title: '📊 1. 애널리스트 리서치팀 (4인)', border: '#38bdf8', active: st.effectiveStage === 1 },
                { x: 294, y: 18, w: 332, h: 214, title: '⚔️ 2. 매수파 vs 매도파 끝장토론 회의실 (3인)', border: '#a855f7', active: st.effectiveStage === 2 },
                { x: 646, y: 18, w: 256, h: 214, title: '🛡️ 3. 트레이더 · 리스크 위원회 (4인)', border: '#f59e0b', active: st.effectiveStage === 3 },
                { x: 18, y: 284, w: 218, h: 138, title: '☕ 라운지 · 실시간 시황판', border: '#64748b', active: false },
                { x: 256, y: 284, w: 344, h: 138, title: '👔 4. PM 최종 결재실 (VIP)', border: '#fbbf24', active: st.effectiveStage === 4 },
                { x: 620, y: 284, w: 282, h: 138, title: '⚡ 5. 자동매매 집행 서버 (가상·실전)', border: '#10b981', active: st.effectiveStage === 4 && st.pmDecision === 'BUY' },
            ];

            rooms.forEach((rm) => {
                drawRoundedRect(ctx, rm.x, rm.y, rm.w, rm.h, 14);
                ctx.fillStyle = rm.active ? 'rgba(30, 41, 59, 0.88)' : 'rgba(15, 23, 42, 0.72)';
                ctx.fill();
                ctx.lineWidth = rm.active ? 2.5 : 1.2;
                ctx.strokeStyle = rm.active ? rm.border : 'rgba(148, 163, 184, 0.22)';
                ctx.stroke();

                // 방 타이틀 바
                drawRoundedRect(ctx, rm.x + 8, rm.y + 7, rm.w - 16, 22, 6);
                ctx.fillStyle = rm.active ? `${rm.border}33` : 'rgba(255,255,255,0.04)';
                ctx.fill();
                ctx.fillStyle = rm.active ? '#ffffff' : '#cbd5e1';
                ctx.font = 'bold 11px sans-serif';
                ctx.fillText(rm.title, rm.x + 16, rm.y + 22);
            });

            // 3. 사무실 가구(책상, 반짝이는 모니터, 회의 원탁, 커피머신, 서버랙) 그리기
            const blink = Math.floor(now / 450) % 2 === 0;

            // 애널리스트 책상 4개 + 듀얼 모니터
            [
                [56, 86],
                [160, 86],
                [56, 164],
                [160, 164],
            ].forEach(([dx, dy], i) => {
                drawRoundedRect(ctx, dx, dy, 66, 22, 4);
                ctx.fillStyle = '#334155';
                ctx.fill();
                // 미니 모니터 2대
                ctx.fillStyle = '#0f172a';
                ctx.fillRect(dx + 8, dy + 3, 22, 13);
                ctx.fillRect(dx + 35, dy + 3, 22, 13);
                // 모니터 안 미니 차트선
                ctx.strokeStyle = (i + (blink ? 1 : 0)) % 2 === 0 ? '#34d399' : '#f43f5e';
                ctx.lineWidth = 1.4;
                ctx.beginPath();
                ctx.moveTo(dx + 10, dy + 12);
                ctx.lineTo(dx + 16, dy + 7);
                ctx.lineTo(dx + 22, dy + 10);
                ctx.lineTo(dx + 28, dy + 5);
                ctx.stroke();
            });

            // 중앙 회의실 대형 원탁
            ctx.beginPath();
            ctx.ellipse(460, 152, 64, 34, 0, 0, Math.PI * 2);
            ctx.fillStyle = '#1e293b';
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = st.effectiveStage === 2 ? '#a855f7' : '#475569';
            ctx.stroke();
            ctx.fillStyle = '#94a3b8';
            ctx.font = 'bold 10px monospace';
            ctx.textAlign = 'center';
            ctx.fillText(st.stockLabel ? st.stockLabel.slice(0, 12) : 'BULL vs BEAR', 460, 156);
            ctx.textAlign = 'left';

            // 리스크실 책상 4개
            [
                [662, 86],
                [784, 86],
                [662, 166],
                [784, 166],
            ].forEach(([dx, dy]) => {
                drawRoundedRect(ctx, dx, dy, 66, 20, 4);
                ctx.fillStyle = '#3f2e21';
                ctx.fill();
                ctx.fillStyle = '#0f172a';
                ctx.fillRect(dx + 18, dy + 3, 30, 12);
                ctx.fillStyle = blink ? '#fbbf24' : '#f59e0b';
                ctx.fillRect(dx + 21, dy + 7, 10, 4);
            });

            // 좌하단 라운지 커피머신 + 화분 + 시황 전광판
            drawRoundedRect(ctx, 34, 326, 46, 36, 6);
            ctx.fillStyle = '#1e293b';
            ctx.fill();
            ctx.fillStyle = '#f59e0b';
            ctx.fillRect(42, 334, 14, 18);
            ctx.fillStyle = '#cbd5e1';
            ctx.font = 'bold 10px sans-serif';
            ctx.fillText('☕ 커피', 36, 378);

            drawRoundedRect(ctx, 96, 322, 126, 74, 8);
            ctx.fillStyle = '#020617';
            ctx.fill();
            ctx.strokeStyle = 'rgba(56,189,248,0.35)';
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.fillStyle = '#38bdf8';
            ctx.font = 'bold 10px monospace';
            ctx.fillText('LIVE BOARD', 106, 338);
            ctx.fillStyle = '#e2e8f0';
            ctx.font = '10px monospace';
            ctx.fillText(st.stockLabel ? `종목: ${st.stockLabel.slice(0, 10)}` : '종목: 대기 중', 106, 355);
            ctx.fillStyle = '#34d399';
            ctx.fillText(st.entryLabel ? `진입: ${st.entryLabel}` : '진입: -', 106, 371);
            ctx.fillStyle = '#fb7185';
            ctx.fillText(st.stopLabel ? `손절: ${st.stopLabel}` : '손절: -', 106, 386);

            // 하단 VIP PM실 카펫 & 결재 책상
            drawRoundedRect(ctx, 286, 316, 284, 92, 10);
            ctx.fillStyle = 'rgba(180, 83, 9, 0.14)';
            ctx.fill();
            drawRoundedRect(ctx, 376, 352, 98, 28, 6);
            ctx.fillStyle = '#451a03';
            ctx.fill();
            ctx.strokeStyle = '#fbbf24';
            ctx.lineWidth = 1.4;
            ctx.stroke();
            ctx.fillStyle = '#fde68a';
            ctx.font = 'bold 10px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('PM 최종 결재 데스크', 425, 370);
            ctx.textAlign = 'left';

            // 우하단 자동매매 집행 서버랙 3대
            for (let s = 0; s < 3; s++) {
                const sx = 640 + s * 34;
                const sy = 324;
                drawRoundedRect(ctx, sx, sy, 26, 76, 4);
                ctx.fillStyle = '#0f172a';
                ctx.fill();
                ctx.strokeStyle = '#334155';
                ctx.lineWidth = 1;
                ctx.stroke();
                for (let led = 0; led < 5; led++) {
                    const isOn = (led + s + (blink ? 1 : 0)) % 2 === 0;
                    ctx.fillStyle = st.pmDecision === 'BUY' ? (isOn ? '#10b981' : '#34d399') : isOn ? '#38bdf8' : '#1e293b';
                    ctx.fillRect(sx + 5, sy + 10 + led * 12, 16, 4);
                }
            }

            // 4. AI 직원 13명 픽셀 캐릭터 그리기 (Y좌표 정렬로 자연스러운 겹침)
            const sortedChars = [...charsRef.current].sort((a, b) => a.y - b.y);
            sortedChars.forEach((c) => {
                const isMoving = Math.hypot(c.targetX - c.x, c.targetY - c.y) > 2;
                const bob = isMoving ? Math.abs(Math.sin(c.walkPhase)) * 3.5 : Math.sin(now * 0.004 + c.def.homeX) * 0.8;
                const legSwing = isMoving ? Math.sin(c.walkPhase) * 3.5 : 0;
                const cx = c.x;
                const cy = c.y - bob;
                const isHover = st.hoveredId === c.def.id;

                // 바닥 그림자
                ctx.beginPath();
                ctx.ellipse(c.x, c.y + 15, 11, 4, 0, 0, Math.PI * 2);
                ctx.fillStyle = 'rgba(0,0,0,0.45)';
                ctx.fill();

                // 호버링 하이라이트 링
                if (isHover) {
                    ctx.beginPath();
                    ctx.ellipse(c.x, c.y + 15, 15, 6, 0, 0, Math.PI * 2);
                    ctx.strokeStyle = '#38bdf8';
                    ctx.lineWidth = 2;
                    ctx.stroke();
                }

                // 다리 (걷기 애니메이션)
                ctx.fillStyle = '#1e293b';
                ctx.fillRect(cx - 5, cy + 7 + legSwing * 0.4, 4, 8);
                ctx.fillRect(cx + 1, cy + 7 - legSwing * 0.4, 4, 8);

                // 몸통 (유니폼 셔츠)
                drawRoundedRect(ctx, cx - 8, cy - 5, 16, 14, 4);
                ctx.fillStyle = c.def.shirt;
                ctx.fill();
                // 넥타이/깃 포인트
                ctx.fillStyle = c.def.accent;
                ctx.fillRect(cx - 1.5, cy - 3, 3, 7);

                // 팔 + 서류 봉투 들기!
                ctx.fillStyle = c.def.shirt;
                ctx.fillRect(cx - 11, cy - 3, 3.5, 9);
                ctx.fillRect(cx + 7.5, cy - 3, 3.5, 9);
                if (c.carryingDoc) {
                    ctx.fillStyle = '#ffffff';
                    ctx.fillRect(cx + 8, cy - 6, 9, 11);
                    ctx.fillStyle = c.docColor;
                    ctx.fillRect(cx + 9.5, cy - 3.5, 6, 2);
                    ctx.fillRect(cx + 9.5, cy, 6, 2);
                }

                // 머리 (귀여운 2D 픽셀 얼굴)
                drawRoundedRect(ctx, cx - 8, cy - 20, 16, 15, 5);
                ctx.fillStyle = '#fde6d2';
                ctx.fill();
                // 머리카락
                drawRoundedRect(ctx, cx - 8.5, cy - 22, 17, 7, 4);
                ctx.fillStyle = c.def.hair;
                ctx.fill();
                // 눈
                ctx.fillStyle = '#0f172a';
                const eyeShift = c.facing * 1.2;
                ctx.fillRect(cx - 4 + eyeShift, cy - 13, 2, 2.5);
                ctx.fillRect(cx + 2 + eyeShift, cy - 13, 2, 2.5);

                // 이름표 (발 아래)
                ctx.font = 'bold 9.5px sans-serif';
                const tagText = `${c.def.name}·${c.def.shortRole}`;
                const tw = ctx.measureText(tagText).width + 8;
                drawRoundedRect(ctx, cx - tw / 2, c.y + 18, tw, 14, 4);
                ctx.fillStyle = isHover ? 'rgba(56, 189, 248, 0.9)' : 'rgba(2, 6, 23, 0.85)';
                ctx.fill();
                ctx.fillStyle = isHover ? '#020617' : '#e2e8f0';
                ctx.textAlign = 'center';
                ctx.fillText(tagText, cx, c.y + 28.5);
                ctx.textAlign = 'left';

                // 머리 위 말풍선!
                if (c.speech) {
                    ctx.font = 'bold 10px sans-serif';
                    const spTxt = c.speech.length > 18 ? `${c.speech.slice(0, 17)}…` : c.speech;
                    const bw = ctx.measureText(spTxt).width + 14;
                    const bx = Math.max(8, Math.min(W - bw - 8, cx - bw / 2));
                    const by = cy - 44;
                    drawRoundedRect(ctx, bx, by, bw, 20, 7);
                    ctx.fillStyle = 'rgba(15, 23, 42, 0.95)';
                    ctx.fill();
                    ctx.lineWidth = 1.2;
                    ctx.strokeStyle = c.speechColor || '#38bdf8';
                    ctx.stroke();
                    ctx.fillStyle = c.speechColor || '#ffffff';
                    ctx.textAlign = 'center';
                    ctx.fillText(spTxt, bx + bw / 2, by + 13.5);
                    ctx.textAlign = 'left';
                }
            });

            // 5. 날아가는 서류 패킷 애니메이션
            packetsRef.current.forEach((p) => {
                const px = p.fromX + (p.toX - p.fromX) * p.progress;
                const py = p.fromY + (p.toY - p.fromY) * p.progress - Math.sin(p.progress * Math.PI) * 28;
                drawRoundedRect(ctx, px - 28, py - 11, 56, 22, 8);
                ctx.fillStyle = p.color;
                ctx.fill();
                ctx.fillStyle = '#020617';
                ctx.font = 'bold 9.5px sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(p.label, px, py + 3.5);
                ctx.textAlign = 'left';
            });

            // 6. PM 최종 결재 도장 '쾅!' 스탬프 이펙트 (4단계 또는 완료 직후)
            if ((st.effectiveStage === 4 || stampAnimRef.current > 0) && st.pmDecision) {
                const scale = 1 + stampAnimRef.current * 0.55;
                ctx.save();
                ctx.translate(425, 392);
                ctx.scale(scale, scale);
                ctx.rotate(-0.06);
                const stampTxt =
                    st.pmDecision === 'BUY'
                        ? `🟢 매수 승인 (${st.pmConfidence}점)`
                        : st.pmDecision === 'SELL'
                        ? `🔴 매수 거절 (${st.pmConfidence}점)`
                        : `🟡 관망 보류 (${st.pmConfidence}점)`;
                const stampCol = st.pmDecision === 'BUY' ? '#10b981' : st.pmDecision === 'SELL' ? '#f43f5e' : '#f59e0b';
                drawRoundedRect(ctx, -74, -14, 148, 28, 7);
                ctx.fillStyle = 'rgba(2, 6, 23, 0.92)';
                ctx.fill();
                ctx.lineWidth = 2.4;
                ctx.strokeStyle = stampCol;
                ctx.stroke();
                ctx.fillStyle = stampCol;
                ctx.font = 'bold 12px sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(stampTxt, 0, 4.5);
                ctx.restore();
            }

            ctx.restore();
            rafId = requestAnimationFrame(render);
        };

        rafId = requestAnimationFrame(render);
        return () => cancelAnimationFrame(rafId);
    }, []);

    // 마우스 좌표 -> 가상 좌표 변환 & 직원 클릭/호버 감지
    const getHitAgent = (e: React.MouseEvent<HTMLCanvasElement>) => {
        const canvas = canvasRef.current;
        if (!canvas) return null;
        const rect = canvas.getBoundingClientRect();
        const mx = ((e.clientX - rect.left) / rect.width) * W;
        const my = ((e.clientY - rect.top) / rect.height) * H;
        for (let i = charsRef.current.length - 1; i >= 0; i--) {
            const c = charsRef.current[i];
            if (Math.hypot(mx - c.x, my - (c.y - 4)) <= 22) {
                return c.def;
            }
        }
        return null;
    };

    return (
        <div className="rounded-2xl bg-[#050914] border border-cyan-400/35 p-2.5 sm:p-3 space-y-2 shadow-inner">
            {/* 상단 오피스 컨트롤 바 */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-[11px] font-black">
                        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                        <span>🏢 LIVE 트레이딩 오피스 (직원 13명 실시간 이동)</span>
                    </span>
                    <span className="text-[10.5px] text-zinc-400 font-semibold hidden sm:inline">
                        직원 캐릭터를 클릭하면 해당 부서 회의록으로 이동합니다
                    </span>
                </div>

                <div className="flex items-center gap-1.5">
                    <button
                        type="button"
                        onClick={startReplay}
                        disabled={isAnalyzing}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-500/25 hover:bg-indigo-500/40 border border-indigo-400/45 text-indigo-200 text-[11px] font-black cursor-pointer disabled:opacity-50 transition-colors"
                    >
                        <Play className="w-3 h-3" />
                        <span>{replayStage > 0 ? `재생 중 (${replayStage}/4단계)` : '회의 장면 다시 재생'}</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => setIsPaused((p) => !p)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-zinc-300 text-[11px] font-bold cursor-pointer"
                        title={isPaused ? '애니메이션 재개' : '일시정지'}
                    >
                        {isPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                    </button>
                </div>
            </div>

            {/* 60fps 2D 픽셀 회사 오피스 캔버스 */}
            <div className="w-full overflow-x-auto rounded-xl border border-white/10 bg-[#070c1a]">
                <canvas
                    ref={canvasRef}
                    onMouseMove={(e) => {
                        const hit = getHitAgent(e);
                        setHoveredAgent(hit ? hit.id : null);
                    }}
                    onMouseLeave={() => setHoveredAgent(null)}
                    onClick={(e) => {
                        const hit = getHitAgent(e);
                        if (hit && onSelectAgent) {
                            onSelectAgent(hit.id, hit.stage);
                        }
                    }}
                    className={`w-full h-auto min-w-[640px] block ${hoveredAgent ? 'cursor-pointer' : 'cursor-default'}`}
                />
            </div>

            {/* 하단 실시간 중계 자막 바 */}
            <div className="flex items-center gap-2 bg-gradient-to-r from-indigo-950/60 via-slate-900/90 to-cyan-950/50 border border-indigo-400/30 rounded-xl px-3 py-1.5 text-xs">
                <Volume2 className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                <span className="font-bold text-zinc-100 break-keep">{liveCaption}</span>
            </div>
        </div>
    );
}

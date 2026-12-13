import React, { useState } from 'react';
import {
  Clock,
  Calendar,
  Copy,
  Check,
  ArrowRight,
  TrendingUp,
} from 'lucide-react';
import { PlatformId, PlatformStrategy } from '../types';
import { PlatformIcon } from './PlatformIcon';

interface TimingStrategyStageProps {
  strategies: PlatformStrategy[];
  onUpdateStrategyCopy: (
    platformId: PlatformId,
    updates: Partial<
      Pick<
        PlatformStrategy,
        'optimizedTitle' | 'optimizedCaption' | 'hashtags'
      >
    >
  ) => void;
  onNextStage: () => void;
}

export function TimingStrategyStage({
  strategies,
  onUpdateStrategyCopy,
  onNextStage,
}: TimingStrategyStageProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [hoveredHourIndex, setHoveredHourIndex] = useState<number | null>(null);

  const activeStrategy = strategies[activeIndex] ?? strategies[0];
  if (!activeStrategy) return null;

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(key);
      setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Clipboard blocked fallback
    }
  };

  const curve = activeStrategy.hourlyEngagementCurve;
  const maxVal = Math.max(100, ...curve.map((p) => p.engagementIndex));
  const peakPoint = curve.reduce(
    (best, curr) =>
      curr.engagementIndex > best.engagementIndex ? curr : best,
    curve[0] ?? { hourLabel: '19h', engagementIndex: 90 }
  );

  const chartWidth = 640;
  const chartHeight = 190;
  const padX = 28;
  const padTop = 20;
  const padBottom = 30;
  const usableW = chartWidth - padX * 2;
  const usableH = chartHeight - padTop - padBottom;

  const points = curve.map((item, idx) => {
    const x =
      padX +
      (curve.length > 1 ? (idx / (curve.length - 1)) * usableW : usableW / 2);
    const y = padTop + usableH - (item.engagementIndex / maxVal) * usableH;
    return { ...item, x, y, idx };
  });

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(
          padTop + usableH
        ).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padTop + usableH).toFixed(
          1
        )} Z`
      : '';

  const formattedHashtags = activeStrategy.hashtags
    .map((t) => (t.startsWith('#') ? t : `#${t}`))
    .join(' ');

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/[0.08] pb-6">
        <div className="space-y-1.5 max-w-2xl">
          <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-slate-50">
            Melhores Horários e Conteúdo por Plataforma
          </h1>
          <p className="text-sm text-slate-400">
            Janelas de publicação calculadas para o nicho do seu vídeo em cada rede escolhida, visando alcance máximo na primeira hora.
          </p>
        </div>

        <button
          type="button"
          onClick={onNextStage}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span>Ir para Publicação e Agendamento</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {/* Platform Tabs (up to 3) */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#121722] border border-white/[0.08]">
          {strategies.map((strat, index) => {
            const isActive = index === activeIndex;
            return (
              <button
                key={strat.platformId}
                type="button"
                onClick={() => {
                  setActiveIndex(index);
                  setHoveredHourIndex(null);
                }}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                <PlatformIcon
                  platformId={strat.platformId as PlatformId}
                  className="w-4 h-4"
                />
                <span>{strat.platformName}</span>
              </button>
            );
          })}
        </div>

        <div className="text-xs text-slate-400 tabular-nums">
          Adequação ao formato:{' '}
          <span
            className={`font-semibold ${
              activeStrategy.fitRating === 'Excelente'
                ? 'text-emerald-400'
                : activeStrategy.fitRating === 'Bom'
                ? 'text-blue-400'
                : 'text-amber-400'
            }`}
          >
            {activeStrategy.fitRating}
          </span>
        </div>
      </div>

      {/* Main Strategy Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Best Posting Time & Engagement Curve */}
        <div className="lg:col-span-7 space-y-6">
          <div className="rounded-xl bg-[#121722] border border-white/[0.08] p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-white/[0.08]">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <Calendar className="w-3.5 h-3.5 text-blue-400" />
                  <span>Melhor Janela para Máximo Alcance</span>
                </div>
                <div className="text-2xl font-semibold text-slate-50 tabular-nums">
                  {activeStrategy.bestPostingWindow.dayOfWeek} ·{' '}
                  {activeStrategy.bestPostingWindow.timeRange}
                </div>
                <div className="text-xs text-slate-400">
                  Fuso: {activeStrategy.bestPostingWindow.timezone}
                </div>
              </div>

              <div className="sm:text-right space-y-1 shrink-0">
                <div className="flex sm:justify-end items-center gap-1.5 text-xs text-slate-400">
                  <Clock className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Horário de Pico Exato</span>
                </div>
                <div className="text-2xl font-mono font-semibold text-emerald-400 tabular-nums">
                  {activeStrategy.bestPostingWindow.exactPeakTime}
                </div>
                <div className="text-xs text-slate-400">
                  Janela alternativa: {activeStrategy.secondaryWindow}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-200">
                Por que este horário funciona para o seu conteúdo
              </div>
              <p className="text-sm text-slate-300 leading-relaxed">
                {activeStrategy.bestPostingWindow.reason}
              </p>
              <p className="text-xs text-slate-400 leading-relaxed pt-1">
                {activeStrategy.whyItWorks}
              </p>
            </div>

            {/* Hourly Engagement Curve SVG */}
            <div className="pt-4 border-t border-white/[0.08] space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5 text-blue-400" />
                  Curva de Potencial de Engajamento por Hora
                </span>
                <span className="font-mono tabular-nums text-slate-400">
                  {hoveredHourIndex !== null && points[hoveredHourIndex]
                    ? `${points[hoveredHourIndex].hourLabel}: índice ${points[hoveredHourIndex].engagementIndex}`
                    : `Pico às ${peakPoint.hourLabel} (índice ${peakPoint.engagementIndex})`}
                </span>
              </div>

              <div className="w-full overflow-x-auto">
                <svg
                  viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                  className="w-full h-auto min-w-[460px]"
                  role="img"
                  aria-label="Gráfico de engajamento por horário"
                >
                  <defs>
                    <linearGradient id="curveFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.32" />
                      <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.02" />
                    </linearGradient>
                  </defs>

                  {/* Horizontal reference grid */}
                  {[25, 50, 75, 100].map((tick) => {
                    const y = padTop + usableH - (tick / maxVal) * usableH;
                    return (
                      <line
                        key={tick}
                        x1={padX}
                        y1={y}
                        x2={chartWidth - padX}
                        y2={y}
                        stroke="rgba(255,255,255,0.06)"
                        strokeDasharray="3 3"
                      />
                    );
                  })}

                  {areaPath && <path d={areaPath} fill="url(#curveFill)" />}
                  {linePath && (
                    <path
                      d={linePath}
                      fill="none"
                      stroke="#3b82f6"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}

                  {points.map((pt) => {
                    const isPeak = pt.hourLabel === peakPoint.hourLabel;
                    const isHovered = hoveredHourIndex === pt.idx;
                    return (
                      <g
                        key={pt.hourLabel}
                        onMouseEnter={() => setHoveredHourIndex(pt.idx)}
                        onMouseLeave={() => setHoveredHourIndex(null)}
                        className="cursor-pointer"
                      >
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={isPeak || isHovered ? 5.5 : 3.5}
                          fill={isPeak ? '#10b981' : '#60a5fa'}
                          stroke="#0b0f17"
                          strokeWidth="2"
                        />
                        <text
                          x={pt.x}
                          y={chartHeight - 8}
                          textAnchor="middle"
                          fill={isPeak ? '#34d399' : '#94a3b8'}
                          fontSize="11"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {pt.hourLabel}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              <div className="text-xs text-slate-400">
                Impacto esperado: {activeStrategy.expectedBoostNote}
              </div>
            </div>
          </div>
        </div>

        {/* Right: Platform-Optimized Copy & Hashtags */}
        <div className="lg:col-span-5 rounded-xl bg-[#121722] border border-white/[0.08] p-6 space-y-5">
          <h2 className="text-sm font-semibold text-slate-100">
            Kit de Publicação para {activeStrategy.platformName}
          </h2>

          {/* Title */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-slate-300">
                Título Otimizado
              </label>
              <button
                type="button"
                onClick={() =>
                  handleCopy(
                    `title-${activeStrategy.platformId}`,
                    activeStrategy.optimizedTitle
                  )
                }
                className="inline-flex items-center gap-1 text-xs text-blue-400 hover:text-blue-300 cursor-pointer"
              >
                {copiedField === `title-${activeStrategy.platformId}` ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-400">Copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copiar</span>
                  </>
                )}
              </button>
            </div>
            <input
              type="text"
              value={activeStrategy.optimizedTitle}
              onChange={(e) =>
                onUpdateStrategyCopy(
                  activeStrategy.platformId as PlatformId,
                  { optimizedTitle: e.target.value }
                )
              }
              className="w-full h-10 px-3 rounded-lg bg-slate-900 border border-white/10 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
            />
          </div>

          {/* Caption */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-slate-300">
                Legenda / Descrição para Retenção e Comentários
              </label>
              <button
                type="button"
                onClick={() =>
                  handleCopy(
                    `caption-${activeStrategy.platformId}`,
                    activeStrategy.optimizedCaption
                  )
                }
                className="inline-flex items-center gap-1 text-xs text-blue-400 hover:text-blue-300 cursor-pointer"
              >
                {copiedField === `caption-${activeStrategy.platformId}` ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-400">Copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copiar</span>
                  </>
                )}
              </button>
            </div>
            <textarea
              rows={5}
              value={activeStrategy.optimizedCaption}
              onChange={(e) =>
                onUpdateStrategyCopy(
                  activeStrategy.platformId as PlatformId,
                  { optimizedCaption: e.target.value }
                )
              }
              className="w-full p-3 rounded-lg bg-slate-900 border border-white/10 text-sm text-slate-100 leading-relaxed focus:outline-none focus:border-blue-500 resize-y"
            />
          </div>

          {/* Hashtags */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-slate-300">
                Hashtags Estratégicas
              </label>
              <button
                type="button"
                onClick={() =>
                  handleCopy(
                    `tags-${activeStrategy.platformId}`,
                    formattedHashtags
                  )
                }
                className="inline-flex items-center gap-1 text-xs text-blue-400 hover:text-blue-300 cursor-pointer"
              >
                {copiedField === `tags-${activeStrategy.platformId}` ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-400">Copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copiar</span>
                  </>
                )}
              </button>
            </div>
            <input
              type="text"
              value={formattedHashtags}
              onChange={(e) =>
                onUpdateStrategyCopy(
                  activeStrategy.platformId as PlatformId,
                  {
                    hashtags: e.target.value
                      .split(/\s+/)
                      .map((s) => s.replace(/^#/, '').trim())
                      .filter(Boolean),
                  }
                )
              }
              className="w-full h-10 px-3 rounded-lg bg-slate-900 border border-white/10 text-xs font-mono text-blue-300 focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

import React, { useRef, useState } from 'react';
import { Upload, Film, Check, AlertCircle, Loader2, ArrowRight, PlaySquare } from 'lucide-react';
import { PlatformId, VideoMetadata } from '../types';
import { PLATFORM_OPTIONS, formatBytes, formatDuration } from '../data/platforms';
import { PlatformIcon } from './PlatformIcon';
import { generateSampleCreatorVideo } from '../utils/sampleVideoGenerator';

interface UploadStageProps {
  videoFile: File | null;
  videoUrl: string | null;
  videoMeta: VideoMetadata | null;
  selectedPlatforms: PlatformId[];
  timezone: string;
  creatorGoal: string;
  isAnalyzing: boolean;
  analysisStageLabel: string;
  errorMessage: string | null;
  onSelectVideo: (file: File) => void;
  onTogglePlatform: (id: PlatformId) => void;
  onChangeTimezone: (tz: string) => void;
  onChangeCreatorGoal: (goal: string) => void;
  onStartAnalysis: () => void;
}

const TIMEZONES = [
  { value: 'America/Sao_Paulo', label: 'Brasília (BRT / UTC-3)' },
  { value: 'America/Manaus', label: 'Manaus (AMT / UTC-4)' },
  { value: 'America/Fortaleza', label: 'Fortaleza (BRT / UTC-3)' },
  { value: 'Europe/Lisbon', label: 'Lisboa (WET / UTC+0)' },
  { value: 'America/New_York', label: 'Nova York (EST / UTC-5)' },
];

export function UploadStage({
  videoFile,
  videoUrl,
  videoMeta,
  selectedPlatforms,
  timezone,
  creatorGoal,
  isAnalyzing,
  analysisStageLabel,
  errorMessage,
  onSelectVideo,
  onTogglePlatform,
  onChangeTimezone,
  onChangeCreatorGoal,
  onStartAnalysis,
}: UploadStageProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isGeneratingSample, setIsGeneratingSample] = useState(false);
  const [limitNotice, setLimitNotice] = useState(false);

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    if (!file.type.startsWith('video/')) {
      return;
    }
    onSelectVideo(file);
  };

  const handlePlatformClick = (id: PlatformId) => {
    const isSelected = selectedPlatforms.includes(id);
    if (!isSelected && selectedPlatforms.length >= 3) {
      setLimitNotice(true);
      setTimeout(() => setLimitNotice(false), 3000);
      return;
    }
    setLimitNotice(false);
    onTogglePlatform(id);
  };

  const handleGenerateSample = async () => {
    setIsGeneratingSample(true);
    try {
      const sampleFile = await generateSampleCreatorVideo();
      onSelectVideo(sampleFile);
    } finally {
      setIsGeneratingSample(false);
    }
  };

  const canAnalyze = Boolean(videoFile) && selectedPlatforms.length > 0 && !isAnalyzing;

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/[0.08] pb-6">
        <div className="space-y-1.5 max-w-2xl">
          <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-slate-50">
            Envie seu vídeo e escolha até 3 plataformas
          </h1>
          <p className="text-sm md:text-base text-slate-400">
            O estúdio analisa imagem, áudio, ritmo e conteúdo para aplicar melhorias necessárias e calcular o horário exato de pico para cada rede.
          </p>
        </div>
        <div className="text-xs text-slate-400 tabular-nums shrink-0">
          Limite: máximo 3 destinos por envio
        </div>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-3 p-4 rounded-lg bg-red-950/40 border border-red-500/30 text-sm text-red-200"
        >
          <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          <div>{errorMessage}</div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left Column: Video Dropzone & Preview */}
        <div className="lg:col-span-6 flex flex-col gap-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-200">
              1. Arquivo de Vídeo
            </h2>
            <button
              type="button"
              onClick={handleGenerateSample}
              disabled={isGeneratingSample || isAnalyzing}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-400 hover:text-blue-300 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isGeneratingSample ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <PlaySquare className="w-3.5 h-3.5" />
              )}
              Gerar vídeo de teste (4,5s)
            </button>
          </div>

          {!videoUrl ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                handleFiles(e.dataTransfer.files);
              }}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={`flex-1 min-h-[300px] flex flex-col items-center justify-center p-8 rounded-xl border border-dashed transition-colors cursor-pointer text-center ${
                isDragging
                  ? 'border-blue-400 bg-blue-500/10'
                  : 'border-white/15 bg-[#121722] hover:border-white/30 hover:bg-[#151c29]'
              }`}
            >
              <div className="w-12 h-12 rounded-lg bg-slate-800/80 border border-white/10 flex items-center justify-center mb-4">
                <Upload className="w-5 h-5 text-slate-200" />
              </div>
              <p className="text-base font-medium text-slate-100 mb-1">
                Arraste seu vídeo aqui ou clique para selecionar
              </p>
              <p className="text-xs text-slate-400 max-w-sm">
                Suporta MP4, WebM e MOV até 120 MB. A análise lê frames, áudio e gancho inicial.
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-white/[0.08] bg-[#121722] overflow-hidden flex flex-col">
              <div className="relative bg-black flex items-center justify-center max-h-[320px]">
                <video
                  src={videoUrl}
                  controls
                  playsInline
                  className="max-h-[320px] w-full object-contain"
                />
              </div>
              <div className="p-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08]">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-sm font-medium text-slate-100 truncate">
                    <Film className="w-4 h-4 text-slate-400 shrink-0" />
                    <span className="truncate">{videoMeta?.name}</span>
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-xs text-slate-400 tabular-nums">
                    <span>{formatBytes(videoMeta?.sizeBytes ?? 0)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDuration(videoMeta?.durationSec ?? 0)}</span>
                    {videoMeta && videoMeta.width > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          {videoMeta.width}x{videoMeta.height}
                        </span>
                      </>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isAnalyzing}
                  className="px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 border border-white/10 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  Trocar Vídeo
                </button>
              </div>
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="video/*"
            onChange={(e) => handleFiles(e.target.files)}
            className="hidden"
          />

          {/* Context Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div>
              <label htmlFor="timezone-select" className="block text-xs font-medium text-slate-300 mb-1.5">
                Fuso horário do público
              </label>
              <select
                id="timezone-select"
                value={timezone}
                onChange={(e) => onChangeTimezone(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#121722] border border-white/10 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
              >
                {!TIMEZONES.some((t) => t.value === timezone) && (
                  <option value={timezone}>{timezone}</option>
                )}
                {TIMEZONES.map((tz) => (
                  <option key={tz.value} value={tz.value}>
                    {tz.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="creator-goal" className="block text-xs font-medium text-slate-300 mb-1.5">
                Objetivo do canal (pré-definido)
              </label>
              <input
                id="creator-goal"
                type="text"
                value={creatorGoal}
                onChange={(e) => onChangeCreatorGoal(e.target.value)}
                placeholder="Atrair pessoas, converter inscritos e gerar comentários"
                className="w-full h-10 px-3 rounded-lg bg-[#121722] border border-white/10 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>
        </div>

        {/* Right Column: Up to 3 Platforms Selector */}
        <div className="lg:col-span-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-200">
                2. Plataformas de Publicação
              </h2>
              <span className="text-xs font-mono tabular-nums text-slate-300">
                {selectedPlatforms.length} / 3 selecionadas
              </span>
            </div>

            {limitNotice && (
              <div className="text-xs text-amber-300 bg-amber-950/40 border border-amber-500/30 rounded-md px-3 py-2">
                Você já escolheu 3 plataformas. Desmarque uma opção para selecionar outra.
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {PLATFORM_OPTIONS.map((platform) => {
                const isSelected = selectedPlatforms.includes(platform.id);
                const isDisabled = !isSelected && selectedPlatforms.length >= 3;

                return (
                  <button
                    key={platform.id}
                    type="button"
                    onClick={() => handlePlatformClick(platform.id)}
                    aria-pressed={isSelected}
                    className={`text-left p-3.5 rounded-lg border transition-colors flex flex-col gap-2 cursor-pointer ${
                      isSelected
                        ? 'bg-blue-600/15 border-blue-500 text-slate-50'
                        : isDisabled
                        ? 'bg-[#121722]/50 border-white/[0.05] text-slate-500 opacity-60 hover:opacity-80'
                        : 'bg-[#121722] border-white/[0.08] text-slate-200 hover:border-white/25 hover:bg-[#161d2b]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 ${
                            isSelected
                              ? 'bg-blue-500 text-white'
                              : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          <PlatformIcon platformId={platform.id} className="w-4 h-4" />
                        </span>
                        <span className="text-sm font-semibold truncate">
                          {platform.name}
                        </span>
                      </div>
                      <span
                        className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 ${
                          isSelected
                            ? 'bg-blue-500 border-blue-400 text-white'
                            : 'border-white/20 bg-transparent'
                        }`}
                      >
                        {isSelected && <Check className="w-3.5 h-3.5" />}
                      </span>
                    </div>

                    <div className="text-xs text-slate-400 leading-relaxed">
                      {platform.audienceFocus}
                    </div>

                    <div className="flex items-center gap-2 text-[11px] text-slate-400 font-mono tabular-nums pt-0.5">
                      <span>Formato {platform.idealRatio}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{platform.maxDurationLabel}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-4 border-t border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="text-xs text-slate-400">
              {selectedPlatforms.length === 0
                ? 'Selecione pelo menos 1 plataforma para continuar.'
                : `Pronto para analisar para ${selectedPlatforms.length} ${
                    selectedPlatforms.length === 1 ? 'plataforma' : 'plataformas'
                  }.`}
            </div>

            <button
              type="button"
              disabled={!canAnalyze}
              onClick={onStartAnalysis}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-500 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{analysisStageLabel || 'Analisando vídeo...'}</span>
                </>
              ) : (
                <>
                  <span>Analisar Vídeo e Gerar Estratégia</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

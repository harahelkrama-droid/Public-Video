import React, { useEffect, useState } from 'react';
import {
  EnhancementSettings,
  PlatformId,
  PlatformStrategy,
  ScheduledPostItem,
  VideoAnalysisResult,
  VideoMetadata,
} from './types';
import { PLATFORM_MAP, formatDuration } from './data/platforms';
import { UploadStage } from './components/UploadStage';
import { AnalysisEnhanceStage } from './components/AnalysisEnhanceStage';
import { TimingStrategyStage } from './components/TimingStrategyStage';
import { PublishStage } from './components/PublishStage';
import { CommentBotStage } from './components/CommentBotStage';
import { analyzeVideoLocallyInBrowser } from './utils/localVideoAnalyzer';

type StudioStage = 'upload' | 'analyze' | 'timing' | 'publish' | 'bot';

const QUEUE_STORAGE_KEY = 'pulso_studio_queue_v1';

function readVideoMetadata(file: File, url: string): Promise<VideoMetadata> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.src = url;

    const finish = (durationSec: number, width: number, height: number) => {
      resolve({
        name: file.name,
        sizeBytes: file.size,
        mimeType: file.type || 'video/mp4',
        durationSec,
        width,
        height,
      });
    };

    video.onloadedmetadata = () => {
      finish(
        Number.isFinite(video.duration) ? video.duration : 0,
        video.videoWidth || 0,
        video.videoHeight || 0
      );
    };
    video.onerror = () => {
      finish(0, 0, 0);
    };
  });
}

function createInitialEnhancementSettings(
  analysis: VideoAnalysisResult
): EnhancementSettings {
  const rec = analysis.qualityAudit.recommendedEnhancements;
  const dialogueRepairs = (analysis.dialogueAudit?.issues || []).map((issue) => ({
    id: issue.id || `issue_${Math.random().toString(36).slice(2, 7)}`,
    enabled: true,
    startSec: issue.startSec,
    endSec: issue.endSec,
    spokenText: issue.spokenText,
    correctedText: issue.correctedText,
    reason: issue.reason,
    voice: 'Kore' as const,
  }));

  return {
    ...rec,
    enableHookOverlay: Boolean(
      analysis.qualityAudit.enhancementNeeded && rec.recommendedHookOverlay
    ),
    enableSubtitles: Boolean(
      analysis.qualityAudit.enhancementNeeded &&
        rec.subtitleCues &&
        rec.subtitleCues.length > 0
    ),
    dialogueRepairs,
  };
}

export default function App() {
  const [stage, setStage] = useState<StudioStage>('upload');

  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoMeta, setVideoMeta] = useState<VideoMetadata | null>(null);

  const [selectedPlatforms, setSelectedPlatforms] = useState<PlatformId[]>([
    'tiktok',
    'instagram_reels',
    'youtube_shorts',
  ]);
  const [timezone, setTimezone] = useState<string>(() => {
    try {
      return (
        Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo'
      );
    } catch {
      return 'America/Sao_Paulo';
    }
  });
  const [creatorGoal, setCreatorGoal] = useState<string>(
    'Atrair novas pessoas, converter inscritos, manter o público ativo e gerar comentários engajados'
  );

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisStageLabel, setAnalysisStageLabel] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [analysis, setAnalysis] = useState<VideoAnalysisResult | null>(null);
  const [analysisMode, setAnalysisMode] = useState<
    'server-gemini' | 'browser-vision'
  >('server-gemini');
  const [enhancementSettings, setEnhancementSettings] =
    useState<EnhancementSettings | null>(null);
  const [enhancedVideoUrl, setEnhancedVideoUrl] = useState<string | null>(null);
  const [enhancedVideoBlob, setEnhancedVideoBlob] = useState<Blob | null>(null);
  const [enhancedFileName, setEnhancedFileName] = useState<string | null>(null);

  const [queue, setQueue] = useState<ScheduledPostItem[]>(() => {
    try {
      const raw = localStorage.getItem(QUEUE_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as ScheduledPostItem[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(queue));
    } catch {
      // Storage quota ignored
    }
  }, [queue]);

  // Revoke object URLs on unmount/replacement
  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  useEffect(() => {
    return () => {
      if (enhancedVideoUrl) URL.revokeObjectURL(enhancedVideoUrl);
    };
  }, [enhancedVideoUrl]);

  const handleSelectVideo = async (file: File) => {
    const nextUrl = URL.createObjectURL(file);
    setVideoFile(file);
    setVideoUrl(nextUrl);
    setErrorMessage(null);
    setAnalysis(null);
    setEnhancementSettings(null);
    setEnhancedVideoUrl(null);
    setEnhancedVideoBlob(null);
    setEnhancedFileName(null);

    const meta = await readVideoMetadata(file, nextUrl);
    setVideoMeta(meta);
  };

  const handleTogglePlatform = (id: PlatformId) => {
    setSelectedPlatforms((prev) => {
      if (prev.includes(id)) {
        return prev.filter((item) => item !== id);
      }
      if (prev.length >= 3) {
        return prev;
      }
      return [...prev, id];
    });
  };

  const handleStartAnalysis = async () => {
    if (!videoFile || !videoUrl || selectedPlatforms.length === 0) return;

    setIsAnalyzing(true);
    setErrorMessage(null);
    setAnalysisStageLabel('Analisando vídeo...');

    const stageTimer1 = setTimeout(() => {
      setAnalysisStageLabel('Analisando imagem, áudio e ritmo...');
    }, 1800);
    const stageTimer2 = setTimeout(() => {
      setAnalysisStageLabel('Calculando horários de pico...');
    }, 4500);

    try {
      const isKnownStaticHost =
        typeof window !== 'undefined' &&
        window.location.hostname.endsWith('.github.io');

      let result: VideoAnalysisResult | null = null;
      let usedMode: 'server-gemini' | 'browser-vision' = 'server-gemini';

      if (!isKnownStaticHost) {
        setAnalysisStageLabel('Enviando vídeo...');
        const formData = new FormData();
        formData.append('video', videoFile);
        formData.append('platforms', JSON.stringify(selectedPlatforms));
        formData.append('timezone', timezone);
        formData.append('creatorGoal', creatorGoal);
        if (videoMeta) {
          formData.append('durationSec', String(videoMeta.durationSec));
          formData.append('width', String(videoMeta.width));
          formData.append('height', String(videoMeta.height));
        }

        const response = await fetch('/api/analyze-video', {
          method: 'POST',
          body: formData,
        });

        if (response.status === 404 || response.status === 405) {
          usedMode = 'browser-vision';
        } else {
          const data = await response.json().catch(() => ({}));
          if (!response.ok) {
            throw new Error(
              data.error || 'Falha ao analisar o vídeo. Tente novamente.'
            );
          }
          result = data as VideoAnalysisResult;
        }
      } else {
        usedMode = 'browser-vision';
      }

      if (!result) {
        setAnalysisStageLabel('Medindo frames e enquadramento...');
        const meta: VideoMetadata = videoMeta ?? {
          name: videoFile.name,
          sizeBytes: videoFile.size,
          mimeType: videoFile.type || 'video/mp4',
          durationSec: 15,
          width: 0,
          height: 0,
        };
        result = await analyzeVideoLocallyInBrowser({
          videoUrl,
          videoMeta: meta,
          selectedPlatforms,
          timezone,
          creatorGoal,
        });
      }

      setAnalysisMode(usedMode);
      setAnalysis(result);
      setEnhancementSettings(createInitialEnhancementSettings(result));
      setEnhancedVideoUrl(null);
      setEnhancedVideoBlob(null);
      setEnhancedFileName(null);
      setStage('analyze');
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Erro inesperado ao processar o vídeo.';
      setErrorMessage(msg);
    } finally {
      clearTimeout(stageTimer1);
      clearTimeout(stageTimer2);
      setIsAnalyzing(false);
      setAnalysisStageLabel('');
    }
  };

  const handleResetToRecommended = () => {
    if (!analysis) return;
    setEnhancementSettings(createInitialEnhancementSettings(analysis));
  };

  const handleEnhancedRendered = (
    url: string,
    blob: Blob,
    fileName: string
  ) => {
    setEnhancedVideoUrl(url);
    setEnhancedVideoBlob(blob);
    setEnhancedFileName(fileName);
  };

  const handleUpdateStrategyCopy = (
    platformId: PlatformId,
    updates: Partial<
      Pick<
        PlatformStrategy,
        'optimizedTitle' | 'optimizedCaption' | 'hashtags'
      >
    >
  ) => {
    setAnalysis((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        platformStrategies: prev.platformStrategies.map((s) =>
          s.platformId === platformId ? { ...s, ...updates } : s
        ),
      };
    });
  };

  const handleStartNewVideo = () => {
    setVideoFile(null);
    setVideoUrl(null);
    setVideoMeta(null);
    setAnalysis(null);
    setEnhancementSettings(null);
    setEnhancedVideoUrl(null);
    setEnhancedVideoBlob(null);
    setEnhancedFileName(null);
    setErrorMessage(null);
    setStage('upload');
  };

  const navItems: Array<{
    id: StudioStage;
    label: string;
    enabled: boolean;
  }> = [
    { id: 'upload', label: '1. Envio', enabled: true },
    { id: 'analyze', label: '2. Análise', enabled: Boolean(analysis) },
    { id: 'timing', label: '3. Horários', enabled: Boolean(analysis) },
    { id: 'publish', label: '4. Publicar', enabled: true },
    { id: 'bot', label: '5. Bot 24h', enabled: true },
  ];

  const activePublishUrl = enhancedVideoUrl || videoUrl;
  const activePublishName = enhancedFileName || videoMeta?.name || null;

  return (
    <div className="min-h-screen flex flex-col bg-[#0B0F17] text-slate-100">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="h-14 border-b border-white/[0.08] bg-[#0B0F17]/95 backdrop-blur-sm sticky top-0 z-30 px-4 lg:px-8 flex items-center justify-between gap-8">
        <button
          type="button"
          onClick={() => setStage('upload')}
          className="font-display text-lg font-bold tracking-tight text-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Pulso Studio
        </button>

        <nav
          aria-label="Etapas do estúdio"
          className="hidden md:flex items-center gap-6 text-sm font-medium"
        >
          {navItems.map((item) => {
            const isActive = stage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                disabled={!item.enabled}
                onClick={() => item.enabled && setStage(item.id)}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'border-blue-500 text-slate-50'
                    : item.enabled
                    ? 'border-transparent text-slate-400 hover:text-slate-100 cursor-pointer'
                    : 'border-transparent text-slate-600 cursor-not-allowed'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={handleStartNewVideo}
            className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Novo Vídeo
          </button>
        </div>
      </header>

      {/* Mobile Stage Navigation */}
      <div className="md:hidden border-b border-white/[0.08] px-4 py-2 flex items-center gap-2 overflow-x-auto">
        {navItems.map((item) => {
          const isActive = stage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              disabled={!item.enabled}
              onClick={() => item.enabled && setStage(item.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-blue-600 text-white'
                  : item.enabled
                  ? 'text-slate-300 bg-slate-900'
                  : 'text-slate-600'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Main Workspace with Left Sidebar */}
      <div className="flex-1 flex">
        <aside className="hidden lg:flex w-64 shrink-0 border-r border-white/[0.08] bg-[#0D121C] p-6 flex-col justify-between gap-8">
          <div className="space-y-6">
            <div className="space-y-1">
              <div className="text-xs font-semibold text-slate-400">
                Resumo do Projeto
              </div>
              <div className="text-sm font-medium text-slate-100 truncate">
                {videoMeta ? videoMeta.name : 'Nenhum vídeo carregado'}
              </div>
              {videoMeta && (
                <div className="text-xs font-mono tabular-nums text-slate-400">
                  {formatDuration(videoMeta.durationSec)}
                  {videoMeta.width > 0
                    ? ` · ${videoMeta.width}x${videoMeta.height}`
                    : ''}
                </div>
              )}
            </div>

            <div className="pt-5 border-t border-white/[0.06] space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-400">
                  Plataformas Alvo
                </span>
                <span className="font-mono tabular-nums text-slate-300">
                  {selectedPlatforms.length}/3
                </span>
              </div>
              {selectedPlatforms.length === 0 ? (
                <div className="text-xs text-slate-500">Nenhuma selecionada</div>
              ) : (
                <ul className="space-y-1.5 text-xs text-slate-200">
                  {selectedPlatforms.map((id) => (
                    <li key={id} className="flex items-center justify-between">
                      <span>{PLATFORM_MAP[id]?.name ?? id}</span>
                      <span className="font-mono text-[11px] text-slate-500">
                        {PLATFORM_MAP[id]?.idealRatio}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="pt-5 border-t border-white/[0.06] space-y-2">
              <div className="text-xs font-semibold text-slate-400">
                Estado da Pós-Produção
              </div>
              <div className="text-xs text-slate-300">
                {!analysis
                  ? 'Aguardando envio para diagnóstico'
                  : enhancedVideoUrl
                  ? 'Vídeo melhorado renderizado'
                  : analysis.qualityAudit.enhancementNeeded
                  ? 'Melhorias recomendadas disponíveis'
                  : 'Vídeo aprovado sem ajustes críticos'}
              </div>
            </div>

            <div className="pt-5 border-t border-white/[0.06] space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-400">
                  Fila de Publicação
                </span>
                <span className="font-mono tabular-nums text-slate-300">
                  {queue.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setStage('publish')}
                className="text-xs font-medium text-blue-400 hover:text-blue-300 transition-colors cursor-pointer"
              >
                Ver agendamentos salvos
              </button>
            </div>

            <div className="pt-5 border-t border-white/[0.06] space-y-1.5">
              <div className="text-xs font-semibold text-slate-400">
                Objetivo Padrão
              </div>
              <div className="text-xs text-slate-300 leading-relaxed">
                Atrair público, converter inscritos, reter audiência e gerar comentários.
              </div>
              <button
                type="button"
                onClick={() => setStage('bot')}
                className="text-xs font-medium text-blue-400 hover:text-blue-300 transition-colors cursor-pointer"
              >
                Configurar Bot 24h
              </button>
            </div>
          </div>

          <div className="text-[11px] text-slate-500 leading-relaxed">
            Análise multimodal de vídeo e cálculo de janela de engajamento em tempo real.
          </div>
        </aside>

        <main className="flex-1 min-w-0 px-4 sm:px-8 py-8 max-w-[1200px] mx-auto w-full">
          {stage === 'upload' && (
            <UploadStage
              videoFile={videoFile}
              videoUrl={videoUrl}
              videoMeta={videoMeta}
              selectedPlatforms={selectedPlatforms}
              timezone={timezone}
              creatorGoal={creatorGoal}
              isAnalyzing={isAnalyzing}
              analysisStageLabel={analysisStageLabel}
              errorMessage={errorMessage}
              onSelectVideo={handleSelectVideo}
              onTogglePlatform={handleTogglePlatform}
              onChangeTimezone={setTimezone}
              onChangeCreatorGoal={setCreatorGoal}
              onStartAnalysis={handleStartAnalysis}
            />
          )}

          {stage === 'analyze' &&
            analysis &&
            videoUrl &&
            videoMeta &&
            enhancementSettings && (
              <AnalysisEnhanceStage
                analysis={analysis}
                analysisMode={analysisMode}
                videoUrl={videoUrl}
                videoMeta={videoMeta}
                settings={enhancementSettings}
                enhancedVideoUrl={enhancedVideoUrl}
                enhancedFileName={enhancedFileName}
                onUpdateSettings={setEnhancementSettings}
                onResetToRecommended={handleResetToRecommended}
                onEnhancedRendered={handleEnhancedRendered}
                onNextStage={() => setStage('timing')}
              />
            )}

          {stage === 'timing' && analysis && (
            <TimingStrategyStage
              strategies={analysis.platformStrategies}
              onUpdateStrategyCopy={handleUpdateStrategyCopy}
              onNextStage={() => setStage('publish')}
            />
          )}

          {stage === 'publish' && (
            <PublishStage
              analysis={analysis}
              videoMeta={videoMeta}
              activeVideoUrl={activePublishUrl}
              activeVideoBlob={enhancedVideoBlob || videoFile}
              activeFileName={activePublishName}
              isEnhancedVersion={Boolean(enhancedVideoUrl)}
              queue={queue}
              onAddQueueItems={(items) =>
                setQueue((prev) => [...items, ...prev])
              }
              onUpdateQueueStatus={(id, status) =>
                setQueue((prev) =>
                  prev.map((item) =>
                    item.id === id ? { ...item, status } : item
                  )
                )
              }
              onRemoveQueueItem={(id) =>
                setQueue((prev) => prev.filter((item) => item.id !== id))
              }
              onStartNewVideo={handleStartNewVideo}
            />
          )}

          {stage === 'bot' && <CommentBotStage />}
        </main>
      </div>
    </div>
  );
}

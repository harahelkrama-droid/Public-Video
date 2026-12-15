import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Play,
  Pause,
  RotateCcw,
  Sliders,
  Download,
  ArrowRight,
  Loader2,
  Wand2,
  Mic,
  Volume2,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  DialogueRepairPatch,
  EnhancementSettings,
  TtsVoiceName,
  VideoAnalysisResult,
  VideoMetadata,
} from '../types';
import {
  drawEnhancedFrame,
  getOutputDimensions,
  renderEnhancedVideo,
} from '../utils/videoEnhancer';
import { formatDuration } from '../data/platforms';

interface AnalysisEnhanceStageProps {
  analysis: VideoAnalysisResult;
  analysisMode?: 'server-gemini' | 'browser-vision';
  videoUrl: string;
  videoMeta: VideoMetadata;
  settings: EnhancementSettings;
  enhancedVideoUrl: string | null;
  enhancedFileName: string | null;
  onUpdateSettings: (next: EnhancementSettings) => void;
  onResetToRecommended: () => void;
  onEnhancedRendered: (url: string, blob: Blob, fileName: string) => void;
  onNextStage: () => void;
}

type PreviewMode = 'enhanced' | 'original' | 'split';

export function AnalysisEnhanceStage({
  analysis,
  analysisMode = 'server-gemini',
  videoUrl,
  videoMeta,
  settings,
  enhancedVideoUrl,
  enhancedFileName,
  onUpdateSettings,
  onResetToRecommended,
  onEnhancedRendered,
  onNextStage,
}: AnalysisEnhanceStageProps) {
  const hiddenVideoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [previewMode, setPreviewMode] = useState<PreviewMode>('enhanced');
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [isRendering, setIsRendering] = useState(false);
  const [renderProgress, setRenderProgress] = useState(0);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [showSliders, setShowSliders] = useState(
    analysis.qualityAudit.enhancementNeeded
  );

  const { contentSummary, qualityAudit } = analysis;

  const outputDims = getOutputDimensions(
    videoMeta.width,
    videoMeta.height,
    settings.targetAspectRatio
  );

  // Keep canvas preview synced with video playback and slider changes
  useEffect(() => {
    const video = hiddenVideoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;

    const renderFrame = () => {
      const t = video.currentTime;
      setCurrentTime(t);

      if (previewMode === 'original') {
        drawEnhancedFrame(
          ctx,
          video,
          canvas.width,
          canvas.height,
          settings,
          t,
          false
        );
      } else if (previewMode === 'enhanced') {
        drawEnhancedFrame(
          ctx,
          video,
          canvas.width,
          canvas.height,
          settings,
          t,
          true
        );
      } else {
        // Split Before | After
        const halfW = Math.floor(canvas.width / 2);

        // Left half: Original
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, halfW, canvas.height);
        ctx.clip();
        drawEnhancedFrame(
          ctx,
          video,
          canvas.width,
          canvas.height,
          settings,
          t,
          false
        );
        ctx.restore();

        // Right half: Enhanced
        ctx.save();
        ctx.beginPath();
        ctx.rect(halfW, 0, canvas.width - halfW, canvas.height);
        ctx.clip();
        drawEnhancedFrame(
          ctx,
          video,
          canvas.width,
          canvas.height,
          settings,
          t,
          true
        );
        ctx.restore();

        // Center divider line & labels
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.75)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(halfW, 0);
        ctx.lineTo(halfW, canvas.height);
        ctx.stroke();

        ctx.font = '600 12px "DM Sans", sans-serif';
        ctx.fillStyle = 'rgba(11,15,23,0.8)';
        ctx.fillRect(12, 12, 68, 24);
        ctx.fillRect(halfW + 12, 12, 76, 24);
        ctx.fillStyle = '#E2E8F0';
        ctx.fillText('Original', 22, 28);
        ctx.fillStyle = '#60A5FA';
        ctx.fillText('Melhorado', halfW + 20, 28);
        ctx.restore();
      }

      if (!video.paused && !video.ended) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    renderFrame();

    const onPlay = () => {
      setIsPlaying(true);
      rafId = requestAnimationFrame(renderFrame);
    };
    const onPause = () => {
      setIsPlaying(false);
      cancelAnimationFrame(rafId);
      renderFrame();
    };
    const onSeeked = () => renderFrame();
    const onLoadedData = () => renderFrame();

    video.addEventListener('play', onPlay);
    video.addEventListener('pause', onPause);
    video.addEventListener('seeked', onSeeked);
    video.addEventListener('loadeddata', onLoadedData);

    return () => {
      cancelAnimationFrame(rafId);
      video.removeEventListener('play', onPlay);
      video.removeEventListener('pause', onPause);
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('loadeddata', onLoadedData);
    };
  }, [previewMode, settings, outputDims.width, outputDims.height]);

  const togglePlayback = () => {
    const video = hiddenVideoRef.current;
    if (!video) return;
    if (video.paused || video.ended) {
      if (video.ended) {
        video.currentTime = settings.trimStartSec;
      }
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const video = hiddenVideoRef.current;
    if (!video) return;
    const val = Number(e.target.value);
    video.currentTime = val;
    setCurrentTime(val);
  };

  const synthesizeRepairAudio = async (
    patch: DialogueRepairPatch
  ): Promise<string> => {
    const resp = await fetch('/api/repair-dialogue', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        correctedText: patch.correctedText,
        voice: patch.voice,
        language: 'pt-BR',
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data.audioBase64Wav) {
      throw new Error(
        data.error ||
          'Não foi possível gerar a voz corrigida para este trecho.'
      );
    }
    return data.audioBase64Wav as string;
  };

  const handleGenerateRepairPatch = async (patchId: string) => {
    const target = settings.dialogueRepairs.find((p) => p.id === patchId);
    if (!target || !target.correctedText.trim()) return;

    onUpdateSettings({
      ...settings,
      dialogueRepairs: settings.dialogueRepairs.map((p) =>
        p.id === patchId ? { ...p, isGenerating: true, error: undefined } : p
      ),
    });

    try {
      const audioBase64Wav = await synthesizeRepairAudio(target);
      onUpdateSettings({
        ...settings,
        dialogueRepairs: settings.dialogueRepairs.map((p) =>
          p.id === patchId
            ? { ...p, isGenerating: false, audioBase64Wav, error: undefined }
            : p
        ),
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Falha ao sintetizar voz.';
      onUpdateSettings({
        ...settings,
        dialogueRepairs: settings.dialogueRepairs.map((p) =>
          p.id === patchId ? { ...p, isGenerating: false, error: msg } : p
        ),
      });
    }
  };

  const handlePlayRepairPreview = (audioBase64Wav: string) => {
    const audio = new Audio(`data:audio/wav;base64,${audioBase64Wav}`);
    audio.play().catch(() => {});
  };

  const handleAddDialogueRepair = () => {
    const start = Math.max(0, Math.round(currentTime * 10) / 10);
    const end = Math.min(
      Math.max(start + 1.5, videoMeta.durationSec),
      Math.round((start + 2.5) * 10) / 10
    );
    const newPatch: DialogueRepairPatch = {
      id: `manual_${Date.now()}`,
      enabled: true,
      startSec: start,
      endSec: end,
      spokenText: '',
      correctedText: '',
      reason: 'Correção manual de nome ou pronúncia',
      voice: 'Kore',
    };
    onUpdateSettings({
      ...settings,
      dialogueRepairs: [...settings.dialogueRepairs, newPatch],
    });
  };

  const handleUpdateRepairPatch = (
    patchId: string,
    patch: Partial<DialogueRepairPatch>
  ) => {
    onUpdateSettings({
      ...settings,
      dialogueRepairs: settings.dialogueRepairs.map((p) =>
        p.id === patchId
          ? {
              ...p,
              ...patch,
              // Clear stale audio if text or voice changed
              audioBase64Wav:
                patch.correctedText !== undefined || patch.voice !== undefined
                  ? undefined
                  : p.audioBase64Wav,
            }
          : p
      ),
    });
  };

  const handleRemoveRepairPatch = (patchId: string) => {
    onUpdateSettings({
      ...settings,
      dialogueRepairs: settings.dialogueRepairs.filter((p) => p.id !== patchId),
    });
  };

  const handleRenderVideo = async () => {
    setIsRendering(true);
    setRenderProgress(0);
    setRenderError(null);
    try {
      // Synthesize any enabled dialogue repair patches that do not have audio yet
      let activeSettings = settings;
      const pendingPatches = settings.dialogueRepairs.filter(
        (p) => p.enabled && p.correctedText.trim() && !p.audioBase64Wav
      );

      if (pendingPatches.length > 0 && analysisMode === 'server-gemini') {
        const updatedRepairs = [...settings.dialogueRepairs];
        for (let i = 0; i < updatedRepairs.length; i += 1) {
          const item = updatedRepairs[i];
          if (item.enabled && item.correctedText.trim() && !item.audioBase64Wav) {
            const wav = await synthesizeRepairAudio(item);
            updatedRepairs[i] = { ...item, audioBase64Wav: wav };
          }
        }
        activeSettings = { ...settings, dialogueRepairs: updatedRepairs };
        onUpdateSettings(activeSettings);
      }

      const result = await renderEnhancedVideo({
        sourceUrl: videoUrl,
        sourceWidth: videoMeta.width,
        sourceHeight: videoMeta.height,
        durationSec: videoMeta.durationSec,
        settings: activeSettings,
        onProgress: setRenderProgress,
      });
      const baseName = videoMeta.name.replace(/\.[^.]+$/, '');
      onEnhancedRendered(
        result.url,
        result.blob,
        `${baseName}_${result.fileNameSuffix}`
      );
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : 'Não foi possível renderizar o vídeo aprimorado.';
      setRenderError(message);
    } finally {
      setIsRendering(false);
    }
  };

  const updateField = <K extends keyof EnhancementSettings>(
    key: K,
    value: EnhancementSettings[K]
  ) => {
    onUpdateSettings({ ...settings, [key]: value });
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/[0.08] pb-6">
        <div className="space-y-1.5 max-w-2xl">
          <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-slate-50">
            Diagnóstico e Aprimoramento do Vídeo
          </h1>
          <p className="text-sm text-slate-400">
            {qualityAudit.overallVerdict}
          </p>
          {analysisMode === 'browser-vision' && (
            <p className="text-xs text-blue-300/90">
              Modo estático ativo (GitHub Pages): luminância, contraste, cor, proporção e ritmo foram medidos diretamente nos frames do vídeo no seu navegador.
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={onNextStage}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span>Avançar para Melhores Horários</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {/* Content Intelligence Summary Strip (Unboxed Typography) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 p-5 rounded-xl bg-[#121722] border border-white/[0.08]">
        <div className="space-y-1">
          <div className="text-xs text-slate-400">Tema e Nicho Detectado</div>
          <div className="text-sm font-semibold text-slate-100">
            {contentSummary.niche}
          </div>
          <div className="text-xs text-slate-400 truncate">
            {contentSummary.titleDetected}
          </div>
        </div>
        <div className="space-y-1">
          <div className="text-xs text-slate-400">Público-Alvo</div>
          <div className="text-sm font-medium text-slate-100">
            {contentSummary.targetAudience}
          </div>
          <div className="text-xs text-slate-400">
            Idioma: {contentSummary.language}
          </div>
        </div>
        <div className="space-y-1">
          <div className="text-xs text-slate-400">Gancho Inicial (0–3s)</div>
          <div className="text-sm text-slate-200 line-clamp-2">
            “{contentSummary.hookTranscription}”
          </div>
        </div>
        <div className="space-y-1">
          <div className="text-xs text-slate-400">Tópicos-Chave</div>
          <div className="text-xs text-slate-300 leading-relaxed">
            {contentSummary.keyTopics.join(' · ')}
          </div>
        </div>
      </section>

      {/* Quality Audit & Video Studio Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Live Before/After Preview Canvas */}
        <div className="lg:col-span-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-slate-200">
              Pré-visualização do Estúdio
            </h2>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#121722] border border-white/[0.08]">
              {(
                [
                  { id: 'enhanced', label: 'Melhorado' },
                  { id: 'split', label: 'Dividido' },
                  { id: 'original', label: 'Original' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPreviewMode(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    previewMode === tab.id
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#070a10] overflow-hidden">
            <div className="relative flex items-center justify-center p-4 min-h-[380px] max-h-[480px]">
              <video
                ref={hiddenVideoRef}
                src={videoUrl}
                playsInline
                preload="auto"
                className="hidden"
              />
              <canvas
                ref={canvasRef}
                width={outputDims.width}
                height={outputDims.height}
                className="max-h-[440px] max-w-full w-auto h-auto rounded-md border border-white/10 bg-black"
              />
            </div>

            {/* Playback Controls */}
            <div className="px-4 py-3 bg-[#121722] border-t border-white/[0.08] flex items-center gap-3">
              <button
                type="button"
                onClick={togglePlayback}
                aria-label={isPlaying ? 'Pausar vídeo' : 'Reproduzir vídeo'}
                className="w-9 h-9 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-100 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
              >
                {isPlaying ? (
                  <Pause className="w-4 h-4" />
                ) : (
                  <Play className="w-4 h-4" />
                )}
              </button>

              <input
                type="range"
                min={0}
                max={Math.max(1, videoMeta.durationSec)}
                step={0.05}
                value={currentTime}
                onChange={handleSeek}
                aria-label="Linha do tempo do vídeo"
                className="flex-1 h-1.5 cursor-pointer"
              />

              <span className="text-xs font-mono tabular-nums text-slate-300 shrink-0">
                {formatDuration(currentTime)} / {formatDuration(videoMeta.durationSec)}
              </span>
            </div>
          </div>

          {/* Render Action Bar */}
          <div className="p-4 rounded-xl bg-[#121722] border border-white/[0.08] space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-sm font-semibold text-slate-100">
                  {qualityAudit.enhancementNeeded
                    ? 'Melhoria recomendada pela análise'
                    : 'Vídeo já em boa qualidade técnica'}
                </div>
                <div className="text-xs text-slate-400">
                  {settings.enhancementReason}
                </div>
              </div>

              <button
                type="button"
                onClick={handleRenderVideo}
                disabled={isRendering}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-400 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isRendering ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span className="tabular-nums">
                      Renderizando {renderProgress}%
                    </span>
                  </>
                ) : (
                  <>
                    <Wand2 className="w-4 h-4" />
                    <span>Aplicar Melhorias e Renderizar</span>
                  </>
                )}
              </button>
            </div>

            {renderError && (
              <div className="text-xs text-red-300 bg-red-950/40 border border-red-500/30 rounded-md px-3 py-2">
                {renderError}
              </div>
            )}

            {enhancedVideoUrl && enhancedFileName && (
              <div className="pt-3 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-emerald-400 font-medium">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    Versão melhorada pronta ({outputDims.width}x{outputDims.height})
                  </span>
                </div>
                <a
                  href={enhancedVideoUrl}
                  download={enhancedFileName}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-white/10 text-xs font-medium text-slate-100 transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  Baixar Vídeo Melhorado
                </a>
              </div>
            )}
          </div>
        </div>

        {/* Right: Quality Checks + Post-Production Controls */}
        <div className="lg:col-span-6 space-y-6">
          {/* Technical Audit Table */}
          <div className="rounded-xl bg-[#121722] border border-white/[0.08] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-100">
                Auditoria Técnica do Conteúdo
              </h2>
              <button
                type="button"
                onClick={() => setShowSliders((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-400 hover:text-blue-300 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Sliders className="w-3.5 h-3.5" />
                {showSliders ? 'Ocultar Ajustes' : 'Personalizar Ajustes'}
              </button>
            </div>

            <div className="divide-y divide-white/[0.06]">
              {qualityAudit.checks.map((check) => (
                <div key={check.id} className="px-5 py-3.5 space-y-1">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm font-medium text-slate-100">
                      {check.label}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 text-xs font-medium shrink-0 ${
                        check.status === 'otimo'
                          ? 'text-emerald-400'
                          : check.status === 'ajuste'
                          ? 'text-amber-400'
                          : 'text-red-400'
                      }`}
                    >
                      {check.status === 'otimo' && (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Ótimo
                        </>
                      )}
                      {check.status === 'ajuste' && (
                        <>
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Ajuste Recomendado
                        </>
                      )}
                      {check.status === 'critico' && (
                        <>
                          <XCircle className="w-3.5 h-3.5" />
                          Crítico
                        </>
                      )}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    {check.observation}
                  </p>
                  {check.status !== 'otimo' && (
                    <p className="text-xs text-slate-300">
                      Correção: {check.action}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Dialogue & Pronunciation Repair Studio */}
          <div className="rounded-xl bg-[#121722] border border-white/[0.08] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Mic className="w-4 h-4 text-blue-400" />
                <h2 className="text-sm font-semibold text-slate-100">
                  Correção de Diálogo e Pronúncia
                </h2>
              </div>
              <button
                type="button"
                onClick={handleAddDialogueRepair}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-400 hover:text-blue-300 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Adicionar Correção de Fala
              </button>
            </div>

            <div className="p-5 space-y-4">
              {analysis.dialogueAudit?.transcriptSummary && (
                <p className="text-xs text-slate-400 leading-relaxed">
                  {analysis.dialogueAudit.transcriptSummary}
                </p>
              )}

              {settings.dialogueRepairs.length === 0 ? (
                <div className="text-xs text-slate-400 py-2">
                  Nenhum erro de pronúncia ou nome incorreto foi listado ainda. Se algum nome ou termo ficou errado no vídeo, clique em <strong className="text-slate-200">Adicionar Correção de Fala</strong> no segundo exato para substituir o áudio pela pronúncia correta.
                </div>
              ) : (
                <div className="space-y-3">
                  {settings.dialogueRepairs.map((patch) => (
                    <div
                      key={patch.id}
                      className={`p-4 rounded-lg border space-y-3 ${
                        patch.enabled
                          ? 'bg-slate-900/70 border-white/10'
                          : 'bg-slate-900/30 border-white/[0.05] opacity-60'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={patch.enabled}
                            onChange={(e) =>
                              handleUpdateRepairPatch(patch.id, {
                                enabled: e.target.checked,
                              })
                            }
                            className="w-4 h-4 accent-blue-500"
                          />
                          <span>Substituir trecho na dublagem</span>
                        </label>

                        <div className="flex items-center gap-2">
                          <span className="text-[11px] text-slate-400">
                            {patch.reason}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveRepairPatch(patch.id)}
                            aria-label="Remover correção"
                            className="text-slate-500 hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">
                            Início (s)
                          </label>
                          <input
                            type="number"
                            min={0}
                            step={0.1}
                            value={patch.startSec}
                            onChange={(e) =>
                              handleUpdateRepairPatch(patch.id, {
                                startSec: Math.max(0, Number(e.target.value)),
                              })
                            }
                            className="w-full h-8 px-2.5 rounded bg-slate-950 border border-white/10 text-xs font-mono tabular-nums text-slate-100"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">
                            Fim (s)
                          </label>
                          <input
                            type="number"
                            min={0.2}
                            step={0.1}
                            value={patch.endSec}
                            onChange={(e) =>
                              handleUpdateRepairPatch(patch.id, {
                                endSec: Math.max(
                                  patch.startSec + 0.3,
                                  Number(e.target.value)
                                ),
                              })
                            }
                            className="w-full h-8 px-2.5 rounded bg-slate-950 border border-white/10 text-xs font-mono tabular-nums text-slate-100"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">
                            Voz da dublagem
                          </label>
                          <select
                            value={patch.voice}
                            onChange={(e) =>
                              handleUpdateRepairPatch(patch.id, {
                                voice: e.target.value as TtsVoiceName,
                              })
                            }
                            className="w-full h-8 px-2 rounded bg-slate-950 border border-white/10 text-xs text-slate-100"
                          >
                            <option value="Kore">Kore (Feminina)</option>
                            <option value="Zephyr">Zephyr (Suave)</option>
                            <option value="Puck">Puck (Masculina)</option>
                            <option value="Charon">Charon (Grave)</option>
                            <option value="Fenrir">Fenrir (Firme)</option>
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">
                            Como saiu no vídeo (incorreto)
                          </label>
                          <input
                            type="text"
                            value={patch.spokenText}
                            onChange={(e) =>
                              handleUpdateRepairPatch(patch.id, {
                                spokenText: e.target.value,
                              })
                            }
                            placeholder="Ex: fulano falou 'Gugle'"
                            className="w-full h-8 px-2.5 rounded bg-slate-950 border border-white/10 text-xs text-slate-300"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">
                            Texto e pronúncia corretos
                          </label>
                          <input
                            type="text"
                            value={patch.correctedText}
                            onChange={(e) =>
                              handleUpdateRepairPatch(patch.id, {
                                correctedText: e.target.value,
                              })
                            }
                            placeholder="Ex: Google"
                            className="w-full h-8 px-2.5 rounded bg-slate-950 border border-blue-500/40 text-xs text-slate-100"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={
                              patch.isGenerating ||
                              !patch.correctedText.trim() ||
                              analysisMode === 'browser-vision'
                            }
                            onClick={() => handleGenerateRepairPatch(patch.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-500 text-xs font-medium text-white transition-colors cursor-pointer"
                          >
                            {patch.isGenerating ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                <span>Gerando voz...</span>
                              </>
                            ) : (
                              <>
                                <Mic className="w-3.5 h-3.5" />
                                <span>
                                  {patch.audioBase64Wav
                                    ? 'Regerar Voz'
                                    : 'Gerar Voz Corrigida'}
                                </span>
                              </>
                            )}
                          </button>

                          {patch.audioBase64Wav && (
                            <button
                              type="button"
                              onClick={() =>
                                handlePlayRepairPreview(patch.audioBase64Wav!)
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs font-medium text-emerald-300 transition-colors cursor-pointer"
                            >
                              <Volume2 className="w-3.5 h-3.5" />
                              <span>Ouvir Prévia</span>
                            </button>
                          )}
                        </div>

                        {patch.audioBase64Wav && (
                          <span className="text-[11px] text-emerald-400">
                            Áudio pronto para mixagem
                          </span>
                        )}
                      </div>

                      {patch.error && (
                        <div className="text-xs text-red-300">
                          {patch.error}
                        </div>
                      )}
                      {analysisMode === 'browser-vision' && (
                        <div className="text-[11px] text-amber-300/90">
                          Síntese de voz requer o servidor full-stack ativo; no modo estático, a correção atualizará a legenda na tela.
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Sliders & Enhancement Controls */}
          {showSliders && (
            <div className="rounded-xl bg-[#121722] border border-white/[0.08] p-5 space-y-5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-100">
                  Parâmetros de Pós-Produção
                </h3>
                <button
                  type="button"
                  onClick={onResetToRecommended}
                  className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-100 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Restaurar Sugestão da IA
                </button>
              </div>

              {/* Aspect Ratio Selector */}
              <div className="space-y-2">
                <span className="block text-xs font-medium text-slate-300">
                  Proporção de Enquadramento
                </span>
                <div className="grid grid-cols-4 gap-2">
                  {(
                    [
                      { value: '9:16', label: '9:16 Vertical' },
                      { value: '16:9', label: '16:9 Horizontal' },
                      { value: '1:1', label: '1:1 Quadrado' },
                      { value: 'original', label: 'Original' },
                    ] as const
                  ).map((ratio) => (
                    <button
                      key={ratio.value}
                      type="button"
                      onClick={() =>
                        updateField('targetAspectRatio', ratio.value)
                      }
                      className={`py-2 px-2 rounded-md border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        settings.targetAspectRatio === ratio.value
                          ? 'bg-blue-600/20 border-blue-500 text-blue-200'
                          : 'bg-slate-900/60 border-white/10 text-slate-400 hover:text-slate-100'
                      }`}
                    >
                      {ratio.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Color & Audio Sliders */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
                {(
                  [
                    {
                      key: 'brightness',
                      label: 'Brilho / Exposição',
                      min: -30,
                      max: 30,
                      unit: '%',
                    },
                    {
                      key: 'contrast',
                      label: 'Contraste',
                      min: -20,
                      max: 40,
                      unit: '%',
                    },
                    {
                      key: 'saturation',
                      label: 'Saturação de Cor',
                      min: -20,
                      max: 40,
                      unit: '%',
                    },
                    {
                      key: 'sharpness',
                      label: 'Nitidez / Clareza',
                      min: 0,
                      max: 100,
                      unit: '',
                    },
                    {
                      key: 'warmth',
                      label: 'Temperatura de Cor',
                      min: -20,
                      max: 20,
                      unit: '',
                    },
                    {
                      key: 'audioGainDb',
                      label: 'Normalização de Áudio',
                      min: -6,
                      max: 12,
                      unit: ' dB',
                    },
                  ] as const
                ).map((slider) => {
                  const val = settings[slider.key];
                  return (
                    <div key={slider.key} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-300">{slider.label}</span>
                        <span className="font-mono tabular-nums text-slate-200">
                          {val > 0 ? `+${val}` : val}
                          {slider.unit}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={slider.min}
                        max={slider.max}
                        step={1}
                        value={val}
                        onChange={(e) =>
                          updateField(slider.key, Number(e.target.value))
                        }
                        className="w-full h-1.5 cursor-pointer"
                      />
                    </div>
                  );
                })}
              </div>

              {/* Trim Controls */}
              <div className="grid grid-cols-2 gap-4 pt-1">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">
                    Cortar início (segundos)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={Math.max(0, Math.floor(videoMeta.durationSec - 1))}
                    step={0.2}
                    value={settings.trimStartSec}
                    onChange={(e) =>
                      updateField('trimStartSec', Math.max(0, Number(e.target.value)))
                    }
                    className="w-full h-9 px-3 rounded-md bg-slate-900 border border-white/10 text-xs font-mono tabular-nums text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">
                    Cortar fim (segundos)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={Math.max(0, Math.floor(videoMeta.durationSec - 1))}
                    step={0.2}
                    value={settings.trimEndSec}
                    onChange={(e) =>
                      updateField('trimEndSec', Math.max(0, Number(e.target.value)))
                    }
                    className="w-full h-9 px-3 rounded-md bg-slate-900 border border-white/10 text-xs font-mono tabular-nums text-slate-100"
                  />
                </div>
              </div>

              {/* Hook Overlay & Subtitles */}
              <div className="space-y-3 pt-2 border-t border-white/[0.08]">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-xs font-medium text-slate-200">
                    Inserir Gancho Visual no topo (0–3s)
                  </span>
                  <input
                    type="checkbox"
                    checked={settings.enableHookOverlay}
                    onChange={(e) =>
                      updateField('enableHookOverlay', e.target.checked)
                    }
                    className="w-4 h-4 accent-blue-500"
                  />
                </label>

                {settings.enableHookOverlay && (
                  <input
                    type="text"
                    value={settings.recommendedHookOverlay}
                    onChange={(e) =>
                      updateField('recommendedHookOverlay', e.target.value)
                    }
                    placeholder="Texto do gancho inicial"
                    className="w-full h-9 px-3 rounded-md bg-slate-900 border border-white/10 text-xs text-slate-100"
                  />
                )}

                <label className="flex items-center justify-between gap-3 cursor-pointer pt-1">
                  <span className="text-xs font-medium text-slate-200">
                    Queimar legendas sincronizadas ({settings.subtitleCues.length}{' '}
                    trechos)
                  </span>
                  <input
                    type="checkbox"
                    checked={settings.enableSubtitles}
                    onChange={(e) =>
                      updateField('enableSubtitles', e.target.checked)
                    }
                    className="w-4 h-4 accent-blue-500"
                  />
                </label>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

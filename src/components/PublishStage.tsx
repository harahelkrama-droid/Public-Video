import React, { useEffect, useState } from 'react';
import {
  Download,
  ExternalLink,
  CheckCircle2,
  Copy,
  Check,
  Send,
  Trash2,
  CalendarClock,
  Loader2,
  LogOut,
  AlertCircle,
  Youtube,
} from 'lucide-react';
import {
  PlatformId,
  PlatformStrategy,
  ScheduledPostItem,
  VideoAnalysisResult,
  VideoMetadata,
  YouTubeChannelInfo,
} from '../types';
import { PLATFORM_MAP, suggestDateForDayOfWeek } from '../data/platforms';
import { PlatformIcon } from './PlatformIcon';
import {
  fetchConnectedYouTubeChannel,
  getCachedYouTubeToken,
  initYouTubeAuth,
  signInWithYouTube,
  signOutYouTube,
  uploadVideoToYouTubeScheduled,
} from '../utils/youtubeAuth';

interface PublishStageProps {
  analysis: VideoAnalysisResult | null;
  videoMeta: VideoMetadata | null;
  activeVideoUrl: string | null;
  activeVideoBlob: Blob | null;
  activeFileName: string | null;
  isEnhancedVersion: boolean;
  queue: ScheduledPostItem[];
  onAddQueueItems: (items: ScheduledPostItem[]) => void;
  onUpdateQueueStatus: (
    id: string,
    status: ScheduledPostItem['status']
  ) => void;
  onRemoveQueueItem: (id: string) => void;
  onStartNewVideo: () => void;
}

interface PlatformScheduleDraft {
  date: string;
  time: string;
  publishMode: 'scheduled' | 'now';
  webhookUrl: string;
  enabled: boolean;
}

interface PendingYouTubeConfirm {
  strategies: PlatformStrategy[];
  draftsSnapshot: Record<string, PlatformScheduleDraft>;
}

export function PublishStage({
  analysis,
  videoMeta,
  activeVideoUrl,
  activeVideoBlob,
  activeFileName,
  isEnhancedVersion,
  queue,
  onAddQueueItems,
  onUpdateQueueStatus,
  onRemoveQueueItem,
  onStartNewVideo,
}: PublishStageProps) {
  const strategies = analysis?.platformStrategies ?? [];

  const [drafts, setDrafts] = useState<Record<string, PlatformScheduleDraft>>(
    () => {
      const initial: Record<string, PlatformScheduleDraft> = {};
      for (const strat of strategies) {
        initial[strat.platformId] = {
          date: suggestDateForDayOfWeek(strat.bestPostingWindow.dayOfWeek),
          time: strat.bestPostingWindow.exactPeakTime || '19:00',
          publishMode: 'scheduled',
          webhookUrl: '',
          enabled: true,
        };
      }
      return initial;
    }
  );

  // YouTube OAuth state
  const [ytToken, setYtToken] = useState<string | null>(() =>
    getCachedYouTubeToken()
  );
  const [ytChannel, setYtChannel] = useState<YouTubeChannelInfo | null>(null);
  const [isConnectingYt, setIsConnectingYt] = useState(false);
  const [ytAuthError, setYtAuthError] = useState<string | null>(null);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isPublishing, setIsPublishing] = useState(false);
  const [uploadProgressPct, setUploadProgressPct] = useState<number | null>(null);
  const [pendingConfirm, setPendingConfirm] =
    useState<PendingYouTubeConfirm | null>(null);
  const [publishFeedback, setPublishFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [queueFilter, setQueueFilter] = useState<
    'todos' | 'agendados' | 'publicados'
  >('todos');

  useEffect(() => {
    const unsubscribe = initYouTubeAuth(
      async (_user, token) => {
        setYtToken(token);
        try {
          const ch = await fetchConnectedYouTubeChannel(token);
          setYtChannel(ch);
        } catch {
          // Wait for explicit retry if token expired
        }
      },
      () => {
        setYtToken(null);
        setYtChannel(null);
      }
    );
    return unsubscribe;
  }, []);

  const handleConnectYouTube = async () => {
    setIsConnectingYt(true);
    setYtAuthError(null);
    try {
      const { accessToken } = await signInWithYouTube();
      setYtToken(accessToken);
      const channel = await fetchConnectedYouTubeChannel(accessToken);
      setYtChannel(channel);
      if (!channel) {
        setYtAuthError(
          'Conta Google conectada, mas nenhum canal do YouTube foi encontrado nela.'
        );
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Login cancelado ou bloqueado. Permita pop-ups e tente novamente.';
      setYtAuthError(msg);
    } finally {
      setIsConnectingYt(false);
    }
  };

  const handleDisconnectYouTube = async () => {
    await signOutYouTube();
    setYtToken(null);
    setYtChannel(null);
  };

  const updateDraft = (
    platformId: string,
    patch: Partial<PlatformScheduleDraft>
  ) => {
    setDrafts((prev) => ({
      ...prev,
      [platformId]: {
        ...(prev[platformId] ?? {
          date: new Date().toISOString().slice(0, 10),
          time: '19:00',
          publishMode: 'scheduled',
          webhookUrl: '',
          enabled: true,
        }),
        ...patch,
      },
    }));
  };

  const handleCopyFullKit = async (strat: PlatformStrategy) => {
    const hashtags = strat.hashtags
      .map((t) => (t.startsWith('#') ? t : `#${t}`))
      .join(' ');
    const fullText = `${strat.optimizedTitle}\n\n${strat.optimizedCaption}\n\n${hashtags}`;
    try {
      await navigator.clipboard.writeText(fullText);
      setCopiedId(strat.platformId);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard ignored
    }
  };

  const hasYouTubeTarget = strategies.some(
    (s) =>
      (s.platformId === 'youtube' || s.platformId === 'youtube_shorts') &&
      drafts[s.platformId]?.enabled !== false
  );

  const handleInitiatePublish = () => {
    if (!analysis || !videoMeta) return;
    const enabledStrategies = strategies.filter(
      (s) => drafts[s.platformId]?.enabled !== false
    );
    if (enabledStrategies.length === 0) {
      setPublishFeedback({
        type: 'error',
        message: 'Ative pelo menos uma plataforma para agendar ou publicar.',
      });
      return;
    }

    const ytEnabled = enabledStrategies.some(
      (s) => s.platformId === 'youtube' || s.platformId === 'youtube_shorts'
    );

    if (ytEnabled && ytToken && ytChannel && activeVideoBlob) {
      setPendingConfirm({
        strategies: enabledStrategies,
        draftsSnapshot: { ...drafts },
      });
    } else {
      executePublishPlan(enabledStrategies, drafts, false);
    }
  };

  const executePublishPlan = async (
    enabledStrategies: PlatformStrategy[],
    draftsSnapshot: Record<string, PlatformScheduleDraft>,
    uploadToYouTube: boolean
  ) => {
    if (!analysis || !videoMeta) return;
    setPendingConfirm(null);
    setIsPublishing(true);
    setPublishFeedback(null);
    setUploadProgressPct(null);

    try {
      const createdItems: ScheduledPostItem[] = [];
      let ytUploadedCount = 0;
      let serverScheduledCount = 0;

      for (const strat of enabledStrategies) {
        const draft = draftsSnapshot[strat.platformId];
        const scheduledDate =
          draft?.date ||
          suggestDateForDayOfWeek(strat.bestPostingWindow.dayOfWeek);
        const scheduledTime =
          draft?.time || strat.bestPostingWindow.exactPeakTime;
        const webhookUrl = draft?.webhookUrl?.trim() || '';
        const isYouTube =
          strat.platformId === 'youtube' ||
          strat.platformId === 'youtube_shorts';

        const localScheduledDateObj = new Date(
          `${scheduledDate}T${scheduledTime}:00`
        );
        const scheduledAtIso = Number.isFinite(localScheduledDateObj.getTime())
          ? localScheduledDateObj.toISOString()
          : new Date(Date.now() + 3600_000).toISOString();

        if (isYouTube && uploadToYouTube && ytToken && activeVideoBlob) {
          setUploadProgressPct(0);
          const hashtagsText = strat.hashtags
            .map((t) => (t.startsWith('#') ? t : `#${t}`))
            .join(' ');
          const shortTag =
            strat.platformId === 'youtube_shorts' &&
            !hashtagsText.toLowerCase().includes('#shorts')
              ? ' #Shorts'
              : '';
          const fullDescription = `${strat.optimizedCaption}\n\n${hashtagsText}${shortTag}`;

          const uploadRes = await uploadVideoToYouTubeScheduled({
            accessToken: ytToken,
            videoBlob: activeVideoBlob,
            title: strat.optimizedTitle,
            description: fullDescription,
            tags: strat.hashtags,
            publishAtIso:
              draft?.publishMode === 'now' ? null : scheduledAtIso,
            onProgress: setUploadProgressPct,
          });
          ytUploadedCount += 1;

          createdItems.push({
            id: `${Date.now()}-${strat.platformId}-${Math.random()
              .toString(36)
              .slice(2, 6)}`,
            createdAt: new Date().toISOString(),
            videoFileName: activeFileName || videoMeta.name,
            enhancedApplied: isEnhancedVersion,
            niche: analysis.contentSummary.niche,
            platformId: strat.platformId as PlatformId,
            platformName: strat.platformName,
            scheduledDateLabel: scheduledDate,
            scheduledTime,
            timezone: strat.bestPostingWindow.timezone,
            title: strat.optimizedTitle,
            caption: strat.optimizedCaption,
            hashtags: strat.hashtags,
            status: uploadRes.scheduledAt
              ? 'agendado_youtube'
              : 'publicado_youtube',
            youtubeVideoId: uploadRes.videoId,
            youtubeUrl: uploadRes.videoUrl,
          });
        } else if (webhookUrl) {
          // Schedule on server to automatically fire at the exact peak time
          const isFuture =
            draft?.publishMode !== 'now' &&
            new Date(scheduledAtIso).getTime() > Date.now() + 30_000;

          if (isFuture) {
            const resp = await fetch('/api/schedule-job', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                platformId: strat.platformId,
                platformName: strat.platformName,
                scheduledAtIso,
                webhookUrl,
                payload: {
                  platformId: strat.platformId,
                  platformName: strat.platformName,
                  scheduledDate,
                  scheduledTime,
                  timezone: strat.bestPostingWindow.timezone,
                  videoFileName: activeFileName || videoMeta.name,
                  enhancedApplied: isEnhancedVersion,
                  title: strat.optimizedTitle,
                  caption: strat.optimizedCaption,
                  hashtags: strat.hashtags,
                },
              }),
            });
            if (!resp.ok) {
              const errJson = await resp.json().catch(() => ({}));
              throw new Error(
                errJson.error ||
                  `Erro ao agendar automação de ${strat.platformName}`
              );
            }
            serverScheduledCount += 1;
            createdItems.push({
              id: `${Date.now()}-${strat.platformId}-${Math.random()
                .toString(36)
                .slice(2, 6)}`,
              createdAt: new Date().toISOString(),
              videoFileName: activeFileName || videoMeta.name,
              enhancedApplied: isEnhancedVersion,
              niche: analysis.contentSummary.niche,
              platformId: strat.platformId as PlatformId,
              platformName: strat.platformName,
              scheduledDateLabel: scheduledDate,
              scheduledTime,
              timezone: strat.bestPostingWindow.timezone,
              title: strat.optimizedTitle,
              caption: strat.optimizedCaption,
              hashtags: strat.hashtags,
              status: 'agendado_servidor',
              webhookDispatched: false,
            });
          } else {
            const resp = await fetch('/api/dispatch-webhook', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                webhookUrl,
                payload: {
                  platformId: strat.platformId,
                  platformName: strat.platformName,
                  scheduledDate,
                  scheduledTime,
                  timezone: strat.bestPostingWindow.timezone,
                  videoFileName: activeFileName || videoMeta.name,
                  enhancedApplied: isEnhancedVersion,
                  title: strat.optimizedTitle,
                  caption: strat.optimizedCaption,
                  hashtags: strat.hashtags,
                },
              }),
            });
            if (!resp.ok) {
              const errJson = await resp.json().catch(() => ({}));
              throw new Error(
                errJson.error || `Erro no webhook de ${strat.platformName}`
              );
            }
            createdItems.push({
              id: `${Date.now()}-${strat.platformId}-${Math.random()
                .toString(36)
                .slice(2, 6)}`,
              createdAt: new Date().toISOString(),
              videoFileName: activeFileName || videoMeta.name,
              enhancedApplied: isEnhancedVersion,
              niche: analysis.contentSummary.niche,
              platformId: strat.platformId as PlatformId,
              platformName: strat.platformName,
              scheduledDateLabel: scheduledDate,
              scheduledTime,
              timezone: strat.bestPostingWindow.timezone,
              title: strat.optimizedTitle,
              caption: strat.optimizedCaption,
              hashtags: strat.hashtags,
              status: 'enviado_webhook',
              webhookDispatched: true,
            });
          }
        } else {
          createdItems.push({
            id: `${Date.now()}-${strat.platformId}-${Math.random()
              .toString(36)
              .slice(2, 6)}`,
            createdAt: new Date().toISOString(),
            videoFileName: activeFileName || videoMeta.name,
            enhancedApplied: isEnhancedVersion,
            niche: analysis.contentSummary.niche,
            platformId: strat.platformId as PlatformId,
            platformName: strat.platformName,
            scheduledDateLabel: scheduledDate,
            scheduledTime,
            timezone: strat.bestPostingWindow.timezone,
            title: strat.optimizedTitle,
            caption: strat.optimizedCaption,
            hashtags: strat.hashtags,
            status: 'agendado',
          });
        }
      }

      onAddQueueItems(createdItems);
      setPublishFeedback({
        type: 'success',
        message:
          ytUploadedCount > 0
            ? `Vídeo enviado diretamente para o seu canal do YouTube! Ele ficará programado na plataforma para publicar no horário exato escolhido.`
            : serverScheduledCount > 0
            ? `${serverScheduledCount} agendamento(s) programado(s) no servidor para disparar no horário exato.`
            : `${createdItems.length} publicação(ões) salva(s) na sua fila.`,
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Falha ao confirmar publicação.';
      setPublishFeedback({ type: 'error', message: msg });
    } finally {
      setIsPublishing(false);
      setUploadProgressPct(null);
    }
  };

  const filteredQueue = queue.filter((item) => {
    if (queueFilter === 'agendados') {
      return (
        item.status === 'agendado' ||
        item.status === 'agendado_youtube' ||
        item.status === 'agendado_servidor'
      );
    }
    if (queueFilter === 'publicados') {
      return (
        item.status === 'publicado_youtube' ||
        item.status === 'publicado_manual' ||
        item.status === 'enviado_webhook'
      );
    }
    return true;
  });

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/[0.08] pb-6">
        <div className="space-y-1.5 max-w-2xl">
          <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-slate-50">
            Publicar e Agendar no Canal
          </h1>
          <p className="text-sm text-slate-400">
            Conecte seu canal do YouTube para enviar o vídeo diretamente e deixá-lo programado na plataforma para publicar automaticamente no horário de pico.
          </p>
        </div>

        <button
          type="button"
          onClick={onStartNewVideo}
          className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 text-xs font-semibold text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Enviar Outro Vídeo
        </button>
      </div>

      {/* Real YouTube Channel Connection Panel */}
      <section className="rounded-xl bg-[#121722] border border-white/[0.08] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <Youtube className="w-4 h-4 text-red-500" />
              <span>Conexão Direta com Canal do YouTube</span>
            </div>
            <p className="text-xs text-slate-400">
              {ytChannel
                ? 'Canal conectado! O vídeo será enviado para o YouTube com agendamento nativo (publishAt) para sair no horário certo.'
                : 'Entre com a sua conta Google para enviar o vídeo direto para o seu canal e deixá-lo agendado para o horário ideal.'}
            </p>
          </div>

          {!ytToken || !ytChannel ? (
            <button
              type="button"
              onClick={handleConnectYouTube}
              disabled={isConnectingYt}
              className="inline-flex items-center justify-center gap-3 px-4 py-2.5 rounded-lg bg-white hover:bg-slate-100 text-slate-900 text-xs font-semibold border border-slate-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              {isConnectingYt ? (
                <Loader2 className="w-4 h-4 animate-spin text-slate-700" />
              ) : (
                <svg
                  className="w-4 h-4 shrink-0"
                  viewBox="0 0 48 48"
                  aria-hidden="true"
                >
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
              )}
              <span>Entrar com o Google</span>
            </button>
          ) : (
            <div className="flex items-center gap-3 bg-slate-900/80 border border-white/10 rounded-lg px-3.5 py-2">
              {ytChannel.thumbnailUrl && (
                <img
                  src={ytChannel.thumbnailUrl}
                  alt={ytChannel.title}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full object-cover shrink-0"
                />
              )}
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-100 truncate">
                  {ytChannel.title}
                </div>
                <div className="text-[11px] text-emerald-400 tabular-nums">
                  Conectado
                  {ytChannel.subscriberCount
                    ? ` · ${Number(ytChannel.subscriberCount).toLocaleString(
                        'pt-BR'
                      )} inscritos`
                    : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={handleDisconnectYouTube}
                title="Desconectar canal"
                className="p-1.5 text-slate-400 hover:text-slate-100 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        {ytAuthError && (
          <div className="flex items-start gap-2 text-xs text-red-300 bg-red-950/40 border border-red-500/30 rounded-md px-3 py-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
            <span>{ytAuthError}</span>
          </div>
        )}
      </section>

      {/* Current Session Publish Composer */}
      {analysis && videoMeta && activeVideoUrl ? (
        <div className="space-y-6">
          {/* Ready File Bar */}
          <div className="p-5 rounded-xl bg-[#121722] border border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs text-slate-400">
                Arquivo pronto para envio
              </div>
              <div className="text-sm font-semibold text-slate-100">
                {activeFileName || videoMeta.name}
              </div>
              <div className="text-xs text-slate-400">
                {isEnhancedVersion
                  ? 'Versão melhorada (vídeo + diálogo corrigido renderizados)'
                  : 'Arquivo original (sem renderização de filtros/áudio)'}
              </div>
            </div>

            <a
              href={activeVideoUrl}
              download={activeFileName || videoMeta.name}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 text-xs font-semibold text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" />
              Baixar Vídeo Final
            </a>
          </div>

          {publishFeedback && (
            <div
              role="status"
              className={`p-4 rounded-lg border text-sm ${
                publishFeedback.type === 'success'
                  ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-200'
                  : 'bg-red-950/40 border-red-500/30 text-red-200'
              }`}
            >
              {publishFeedback.message}
            </div>
          )}

          {/* Platform Cards (1 to 3) */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {strategies.map((strat) => {
              const pInfo = PLATFORM_MAP[strat.platformId as PlatformId];
              const isYouTube =
                strat.platformId === 'youtube' ||
                strat.platformId === 'youtube_shorts';
              const draft = drafts[strat.platformId] ?? {
                date: suggestDateForDayOfWeek(
                  strat.bestPostingWindow.dayOfWeek
                ),
                time: strat.bestPostingWindow.exactPeakTime,
                publishMode: 'scheduled',
                webhookUrl: '',
                enabled: true,
              };

              return (
                <div
                  key={strat.platformId}
                  className={`rounded-xl border p-5 flex flex-col justify-between gap-5 transition-colors ${
                    draft.enabled
                      ? 'bg-[#121722] border-white/[0.12]'
                      : 'bg-[#121722]/40 border-white/[0.05] opacity-60'
                  }`}
                >
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <span className="w-8 h-8 rounded-md bg-slate-800 text-slate-100 flex items-center justify-center">
                          <PlatformIcon
                            platformId={strat.platformId as PlatformId}
                            className="w-4 h-4"
                          />
                        </span>
                        <div>
                          <div className="text-sm font-semibold text-slate-100">
                            {strat.platformName}
                          </div>
                          <div className="text-[11px] text-emerald-400 font-mono tabular-nums">
                            Pico: {strat.bestPostingWindow.dayOfWeek}{' '}
                            {strat.bestPostingWindow.exactPeakTime}
                          </div>
                        </div>
                      </div>

                      <input
                        type="checkbox"
                        checked={draft.enabled}
                        onChange={(e) =>
                          updateDraft(strat.platformId, {
                            enabled: e.target.checked,
                          })
                        }
                        aria-label={`Incluir ${strat.platformName}`}
                        className="w-4 h-4 accent-blue-500 cursor-pointer"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          updateDraft(strat.platformId, {
                            publishMode: 'scheduled',
                          })
                        }
                        className={`py-1.5 px-2 rounded text-xs font-medium border cursor-pointer ${
                          draft.publishMode === 'scheduled'
                            ? 'bg-blue-600/20 border-blue-500 text-blue-200'
                            : 'bg-slate-900 border-white/10 text-slate-400'
                        }`}
                      >
                        Agendar no horário
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateDraft(strat.platformId, {
                            publishMode: 'now',
                          })
                        }
                        className={`py-1.5 px-2 rounded text-xs font-medium border cursor-pointer ${
                          draft.publishMode === 'now'
                            ? 'bg-blue-600/20 border-blue-500 text-blue-200'
                            : 'bg-slate-900 border-white/10 text-slate-400'
                        }`}
                      >
                        Publicar agora
                      </button>
                    </div>

                    {draft.publishMode === 'scheduled' && (
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">
                            Data ideal
                          </label>
                          <input
                            type="date"
                            value={draft.date}
                            onChange={(e) =>
                              updateDraft(strat.platformId, {
                                date: e.target.value,
                              })
                            }
                            className="w-full h-9 px-2.5 rounded-md bg-slate-900 border border-white/10 text-xs font-mono tabular-nums text-slate-100"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">
                            Horário de pico
                          </label>
                          <input
                            type="time"
                            value={draft.time}
                            onChange={(e) =>
                              updateDraft(strat.platformId, {
                                time: e.target.value,
                              })
                            }
                            className="w-full h-9 px-2.5 rounded-md bg-slate-900 border border-white/10 text-xs font-mono tabular-nums text-slate-100"
                          />
                        </div>
                      </div>
                    )}

                    <div className="space-y-1">
                      <div className="text-xs font-medium text-slate-200 line-clamp-1">
                        {strat.optimizedTitle}
                      </div>
                      <p className="text-xs text-slate-400 line-clamp-2">
                        {strat.optimizedCaption}
                      </p>
                    </div>

                    {isYouTube ? (
                      <div className="text-[11px] rounded-md px-3 py-2 bg-slate-900/80 border border-white/[0.06] text-slate-300">
                        {ytToken && ytChannel
                          ? `Envio direto ativado para o canal "${ytChannel.title}".`
                          : 'Conecte sua conta Google acima para enviar direto para o seu canal.'}
                      </div>
                    ) : (
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          Webhook de automação (Make / n8n / Zapier)
                        </label>
                        <input
                          type="url"
                          value={draft.webhookUrl}
                          onChange={(e) =>
                            updateDraft(strat.platformId, {
                              webhookUrl: e.target.value,
                            })
                          }
                          placeholder="https://hook.us1.make.com/..."
                          className="w-full h-9 px-2.5 rounded-md bg-slate-900 border border-white/10 text-xs text-slate-100 placeholder:text-slate-600"
                        />
                      </div>
                    )}
                  </div>

                  <div className="pt-3 border-t border-white/[0.08] flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopyFullKit(strat)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-400 hover:text-blue-300 cursor-pointer"
                    >
                      {copiedId === strat.platformId ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span className="text-emerald-400">Kit copiado</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copiar legenda + tags</span>
                        </>
                      )}
                    </button>

                    {pInfo && (
                      <a
                        href={pInfo.uploadUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-300 hover:text-white"
                      >
                        <span>Abrir estúdio</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-end gap-4">
            {uploadProgressPct !== null && (
              <div className="text-xs font-mono tabular-nums text-blue-300">
                Enviando vídeo para o YouTube: {uploadProgressPct}%
              </div>
            )}

            <button
              type="button"
              disabled={isPublishing}
              onClick={handleInitiatePublish}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isPublishing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>
                    {uploadProgressPct !== null
                      ? `Enviando (${uploadProgressPct}%)...`
                      : 'Processando envio...'}
                  </span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>
                    {hasYouTubeTarget && ytToken && ytChannel
                      ? 'Enviar para o Canal e Agendar no Horário'
                      : 'Confirmar Agendamento nas Plataformas'}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      ) : (
        <div className="p-8 rounded-xl bg-[#121722] border border-white/[0.08] text-center space-y-3">
          <CalendarClock className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="text-sm font-medium text-slate-200">
            Nenhum vídeo ativo na sessão atual
          </div>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Envie e analise um novo vídeo para configurar novos envios ou gerencie abaixo sua fila já agendada.
          </p>
        </div>
      )}

      {/* Confirmation Dialog before uploading/publishing to YouTube channel */}
      {pendingConfirm && ytChannel && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-xl bg-[#121722] border border-white/15 p-6 space-y-5">
            <div className="space-y-1.5">
              <h3 className="text-base font-semibold text-slate-50">
                Confirmar envio para o canal {ytChannel.title}?
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                O arquivo <strong className="text-slate-200">{activeFileName || videoMeta?.name}</strong> será enviado para o seu canal do YouTube com as configurações abaixo:
              </p>
            </div>

            <div className="space-y-2.5 text-xs bg-slate-900/80 border border-white/10 rounded-lg p-3.5">
              {pendingConfirm.strategies
                .filter(
                  (s) =>
                    s.platformId === 'youtube' ||
                    s.platformId === 'youtube_shorts'
                )
                .map((s) => {
                  const d = pendingConfirm.draftsSnapshot[s.platformId];
                  return (
                    <div key={s.platformId} className="space-y-1">
                      <div className="font-semibold text-slate-100">
                        {s.platformName} · {s.optimizedTitle}
                      </div>
                      <div className="text-emerald-400 font-mono tabular-nums">
                        {d?.publishMode === 'now'
                          ? 'Publicação imediata (Público)'
                          : `Agendado na plataforma para ${d?.date} às ${d?.time}`}
                      </div>
                    </div>
                  );
                })}
            </div>

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() =>
                  executePublishPlan(
                    pendingConfirm.strategies,
                    pendingConfirm.draftsSnapshot,
                    true
                  )
                }
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white cursor-pointer"
              >
                Confirmar Envio para o Canal
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Persistent Publishing Queue */}
      <section className="rounded-xl bg-[#121722] border border-white/[0.08] overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Fila de Publicação Salva
            </h2>
            <p className="text-xs text-slate-400">
              Vídeos enviados ao canal ou agendados para publicação no horário de pico.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-900 border border-white/[0.08]">
            {(
              [
                { id: 'todos', label: 'Todos' },
                { id: 'agendados', label: 'Agendados' },
                { id: 'publicados', label: 'Publicados' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setQueueFilter(f.id)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  queueFilter === f.id
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {filteredQueue.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            Nenhuma publicação encontrada nesta visualização.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.06] text-[11px] text-slate-400 font-medium">
                  <th className="py-3 px-5">Plataforma</th>
                  <th className="py-3 px-4">Vídeo e Título</th>
                  <th className="py-3 px-4">Horário Alvo</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-xs">
                {filteredQueue.map((item) => {
                  const isDone =
                    item.status === 'publicado_youtube' ||
                    item.status === 'publicado_manual' ||
                    item.status === 'enviado_webhook';

                  const statusLabel =
                    item.status === 'agendado_youtube'
                      ? 'Programado no YouTube'
                      : item.status === 'publicado_youtube'
                      ? 'Publicado no YouTube'
                      : item.status === 'agendado_servidor'
                      ? 'Programado no Servidor'
                      : item.status === 'enviado_webhook'
                      ? 'Enviado via Webhook'
                      : item.status === 'publicado_manual'
                      ? 'Publicado'
                      : 'Agendado';

                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-white/[0.02] transition-colors"
                    >
                      <td className="py-3.5 px-5 whitespace-nowrap">
                        <div className="flex items-center gap-2 font-medium text-slate-200">
                          <PlatformIcon
                            platformId={item.platformId}
                            className="w-4 h-4 text-slate-300"
                          />
                          <span>{item.platformName}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 max-w-xs">
                        <div className="font-medium text-slate-100 truncate">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {item.videoFileName}
                          {item.enhancedApplied ? ' · Melhorado' : ''}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap font-mono tabular-nums text-slate-300">
                        {item.scheduledDateLabel} · {item.scheduledTime}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 font-medium ${
                            isDone
                              ? 'text-emerald-400'
                              : item.status === 'agendado_youtube' ||
                                item.status === 'agendado_servidor'
                              ? 'text-blue-400'
                              : 'text-amber-400'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {statusLabel}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-3">
                          {item.youtubeUrl && (
                            <a
                              href={item.youtubeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-blue-400 hover:text-blue-300"
                            >
                              <span>Ver no YouTube</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                          {!isDone && !item.youtubeVideoId && (
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateQueueStatus(item.id, 'publicado_manual')
                              }
                              className="text-xs font-medium text-blue-400 hover:text-blue-300 cursor-pointer"
                            >
                              Marcar publicado
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onRemoveQueueItem(item.id)}
                            aria-label="Remover item da fila"
                            className="text-slate-500 hover:text-red-400 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

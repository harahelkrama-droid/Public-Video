import React, { useState } from 'react';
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
} from 'lucide-react';
import {
  PlatformId,
  PlatformStrategy,
  ScheduledPostItem,
  VideoAnalysisResult,
  VideoMetadata,
} from '../types';
import { PLATFORM_MAP, suggestDateForDayOfWeek } from '../data/platforms';
import { PlatformIcon } from './PlatformIcon';

interface PublishStageProps {
  analysis: VideoAnalysisResult | null;
  videoMeta: VideoMetadata | null;
  activeVideoUrl: string | null;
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
  webhookUrl: string;
  enabled: boolean;
}

export function PublishStage({
  analysis,
  videoMeta,
  activeVideoUrl,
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
          webhookUrl: '',
          enabled: true,
        };
      }
      return initial;
    }
  );

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isPublishing, setIsPublishing] = useState(false);
  const [publishFeedback, setPublishFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [queueFilter, setQueueFilter] = useState<'todos' | 'agendados' | 'publicados'>('todos');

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

  const handleConfirmPublishPlan = async () => {
    if (!analysis || !videoMeta) return;

    const enabledStrategies = strategies.filter(
      (s) => drafts[s.platformId]?.enabled !== false
    );
    if (enabledStrategies.length === 0) {
      setPublishFeedback({
        type: 'error',
        message: 'Ative pelo menos uma plataforma para agendar ou enviar.',
      });
      return;
    }

    setIsPublishing(true);
    setPublishFeedback(null);

    try {
      const createdItems: ScheduledPostItem[] = [];
      let webhookSentCount = 0;

      for (const strat of enabledStrategies) {
        const draft = drafts[strat.platformId];
        const scheduledDate =
          draft?.date ||
          suggestDateForDayOfWeek(strat.bestPostingWindow.dayOfWeek);
        const scheduledTime =
          draft?.time || strat.bestPostingWindow.exactPeakTime;
        const webhookUrl = draft?.webhookUrl?.trim() || '';

        let dispatched = false;
        if (webhookUrl) {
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
              errJson.error ||
                `Erro no webhook de ${strat.platformName}`
            );
          }
          dispatched = true;
          webhookSentCount += 1;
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
          status: dispatched ? 'enviado_webhook' : 'agendado',
          webhookDispatched: dispatched,
        });
      }

      onAddQueueItems(createdItems);
      setPublishFeedback({
        type: 'success',
        message:
          webhookSentCount > 0
            ? `${createdItems.length} publicações registradas e ${webhookSentCount} enviada(s) via webhook.`
            : `${createdItems.length} publicações agendadas na sua fila com os horários recomendados.`,
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Falha ao confirmar publicação.';
      setPublishFeedback({ type: 'error', message: msg });
    } finally {
      setIsPublishing(false);
    }
  };

  const filteredQueue = queue.filter((item) => {
    if (queueFilter === 'agendados') {
      return item.status === 'agendado' || item.status === 'pronto_para_envio';
    }
    if (queueFilter === 'publicados') {
      return (
        item.status === 'publicado_manual' || item.status === 'enviado_webhook'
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
            Central de Publicação e Fila
          </h1>
          <p className="text-sm text-slate-400">
            Baixe seu vídeo finalizado, copie título e legenda otimizados ou dispare para seu fluxo de automação no horário ideal.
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

      {/* Current Session Publish Composer */}
      {analysis && videoMeta && activeVideoUrl ? (
        <div className="space-y-6">
          {/* Ready File Bar */}
          <div className="p-5 rounded-xl bg-[#121722] border border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs text-slate-400">
                Arquivo selecionado para distribuição
              </div>
              <div className="text-sm font-semibold text-slate-100">
                {activeFileName || videoMeta.name}
              </div>
              <div className="text-xs text-slate-400">
                {isEnhancedVersion
                  ? 'Versão melhorada e renderizada no estúdio'
                  : 'Arquivo original (sem renderização de filtros)'}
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
              const draft = drafts[strat.platformId] ?? {
                date: suggestDateForDayOfWeek(
                  strat.bestPostingWindow.dayOfWeek
                ),
                time: strat.bestPostingWindow.exactPeakTime,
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

                    <div className="space-y-1">
                      <div className="text-xs font-medium text-slate-200 line-clamp-1">
                        {strat.optimizedTitle}
                      </div>
                      <p className="text-xs text-slate-400 line-clamp-2">
                        {strat.optimizedCaption}
                      </p>
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Webhook de automação (opcional — Make / n8n / Zapier)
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

          <div className="flex justify-end">
            <button
              type="button"
              disabled={isPublishing}
              onClick={handleConfirmPublishPlan}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isPublishing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Processando...</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>Confirmar Agendamento nas Plataformas Selecionadas</span>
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

      {/* Persistent Publishing Queue */}
      <section className="rounded-xl bg-[#121722] border border-white/[0.08] overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Fila de Publicação Salva
            </h2>
            <p className="text-xs text-slate-400">
              Histórico de vídeos agendados e enviados nos horários de pico.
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
                    item.status === 'publicado_manual' ||
                    item.status === 'enviado_webhook';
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
                            isDone ? 'text-emerald-400' : 'text-amber-400'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {item.status === 'enviado_webhook'
                            ? 'Enviado via Webhook'
                            : item.status === 'publicado_manual'
                            ? 'Publicado'
                            : 'Agendado'}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-3">
                          {!isDone && (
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

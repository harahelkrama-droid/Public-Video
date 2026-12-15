import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  LogOut,
  MessageSquare,
  Play,
  RefreshCw,
  Save,
  Send,
  ShieldAlert,
  Square,
  Webhook,
  Youtube,
} from 'lucide-react';
import {
  BotTone,
  CommentBotConfig,
  CommentBotLogEntry,
  YouTubeChannelInfo,
  YouTubeCommentThreadItem,
} from '../types';
import {
  fetchChannelCommentThreads,
  fetchConnectedYouTubeChannel,
  getCachedYouTubeToken,
  initYouTubeAuth,
  postYouTubeCommentReply,
  signInWithYouTube,
  signOutYouTube,
} from '../utils/youtubeAuth';

const DEFAULT_CONFIG: CommentBotConfig = {
  enabled: false,
  channelId: '',
  channelTitle: '',
  tone: 'provocativo_engajamento',
  includeSubscribeCta: true,
  askFollowUpQuestion: true,
  customInstructions:
    'Responder sempre em Português natural, agradecer quem comentou, puxar assunto relacionado ao vídeo e incentivar a pessoa a acompanhar os próximos conteúdos do canal.',
  blockedKeywords: ['spam', 'divulgação', 'compre seguidores'],
  checkIntervalSec: 60,
};

const TONE_OPTIONS: Array<{ value: BotTone; label: string; hint: string }> = [
  {
    value: 'provocativo_engajamento',
    label: 'Engajador com pergunta',
    hint: 'Valida o comentário e faz uma pergunta curta para gerar réplicas.',
  },
  {
    value: 'amigavel',
    label: 'Amigável e próximo',
    hint: 'Tom caloroso de comunidade para transformar visitantes em inscritos.',
  },
  {
    value: 'educativo',
    label: 'Educativo e especialista',
    hint: 'Entrega valor técnico e aprofunda a dúvida do espectador.',
  },
  {
    value: 'direto',
    label: 'Direto e ágil',
    hint: 'Respostas curtas (até 2 frases) para alto volume de comentários.',
  },
];

export function CommentBotStage() {
  const [config, setConfig] = useState<CommentBotConfig>(DEFAULT_CONFIG);
  const [blockedInput, setBlockedInput] = useState<string>(
    DEFAULT_CONFIG.blockedKeywords.join(', ')
  );
  const [logs, setLogs] = useState<CommentBotLogEntry[]>([]);
  const [serverSessionActive, setServerSessionActive] = useState(false);
  const [serverUnavailable, setServerUnavailable] = useState(false);

  const [ytToken, setYtToken] = useState<string | null>(() =>
    getCachedYouTubeToken()
  );
  const [ytChannel, setYtChannel] = useState<YouTubeChannelInfo | null>(null);
  const [isConnectingYt, setIsConnectingYt] = useState(false);
  const [ytAuthError, setYtAuthError] = useState<string | null>(null);

  const [threads, setThreads] = useState<YouTubeCommentThreadItem[]>([]);
  const [isLoadingThreads, setIsLoadingThreads] = useState(false);

  const [isLoadingState, setIsLoadingState] = useState(true);
  const [isSavingConfig, setIsSavingConfig] = useState(false);
  const [isTogglingBot, setIsTogglingBot] = useState(false);
  const [isRunningNow, setIsRunningNow] = useState(false);

  // Live preview tester
  const [testAuthor, setTestAuthor] = useState('Marcos Silva');
  const [testComment, setTestComment] = useState(
    'Muito bom esse vídeo! Como faço para aplicar isso ainda hoje?'
  );
  const [testVideoTitle, setTestVideoTitle] = useState(
    'Guia prático para crescer no canal'
  );
  const [testReplyPreview, setTestReplyPreview] = useState<string | null>(null);
  const [isTestingReply, setIsTestingReply] = useState(false);

  // Confirmation modal states (Workspace safety rule)
  const [showActivateModal, setShowActivateModal] = useState(false);
  const [pendingManualReply, setPendingManualReply] = useState<{
    thread: YouTubeCommentThreadItem;
    replyText: string;
  } | null>(null);
  const [isPostingManualReply, setIsPostingManualReply] = useState(false);

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  const loadBotState = useCallback(async () => {
    const isKnownStatic =
      typeof window !== 'undefined' &&
      window.location.hostname.endsWith('.github.io');

    if (isKnownStatic) {
      setServerUnavailable(true);
      setIsLoadingState(false);
      return;
    }

    try {
      const res = await fetch('/api/comment-bot/state');
      if (res.status === 404 || res.status === 405) {
        setServerUnavailable(true);
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Falha ao carregar estado do robô.');
      }
      setServerUnavailable(false);
      if (data.config) {
        setConfig(data.config as CommentBotConfig);
        setBlockedInput(
          Array.isArray(data.config.blockedKeywords)
            ? data.config.blockedKeywords.join(', ')
            : ''
        );
      }
      if (Array.isArray(data.logs)) {
        setLogs(data.logs as CommentBotLogEntry[]);
      }
      setServerSessionActive(Boolean(data.serverSessionActive));
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Erro ao carregar configurações do robô.',
      });
    } finally {
      setIsLoadingState(false);
    }
  }, []);

  useEffect(() => {
    loadBotState();
  }, [loadBotState]);

  // Poll bot logs periodically while user watches the tab
  useEffect(() => {
    if (serverUnavailable) return;
    const timer = setInterval(() => {
      loadBotState();
    }, 15_000);
    return () => clearInterval(timer);
  }, [loadBotState, serverUnavailable]);

  const loadChannelComments = useCallback(
    async (token: string, channelId: string) => {
      setIsLoadingThreads(true);
      try {
        const list = await fetchChannelCommentThreads(token, channelId);
        setThreads(list);
      } catch (err: unknown) {
        setYtAuthError(
          err instanceof Error
            ? err.message
            : 'Não foi possível carregar os comentários recentes.'
        );
      } finally {
        setIsLoadingThreads(false);
      }
    },
    []
  );

  useEffect(() => {
    const unsubscribe = initYouTubeAuth(
      async (_user, token) => {
        setYtToken(token);
        try {
          const ch = await fetchConnectedYouTubeChannel(token);
          setYtChannel(ch);
          if (ch) {
            loadChannelComments(token, ch.id);
          }
        } catch {
          // Wait for explicit reconnect
        }
      },
      () => {
        setYtToken(null);
        setYtChannel(null);
        setThreads([]);
      }
    );
    return unsubscribe;
  }, [loadChannelComments]);

  const handleConnectYouTube = async () => {
    setIsConnectingYt(true);
    setYtAuthError(null);
    try {
      const { accessToken } = await signInWithYouTube();
      setYtToken(accessToken);
      const ch = await fetchConnectedYouTubeChannel(accessToken);
      setYtChannel(ch);
      if (!ch) {
        setYtAuthError(
          'Conta Google conectada, mas nenhum canal do YouTube foi encontrado.'
        );
      } else {
        setConfig((prev) => ({
          ...prev,
          channelId: ch.id,
          channelTitle: ch.title,
        }));
        await loadChannelComments(accessToken, ch.id);
      }
    } catch (err: unknown) {
      setYtAuthError(
        err instanceof Error
          ? err.message
          : 'Login cancelado ou bloqueado. Permita pop-ups e tente novamente.'
      );
    } finally {
      setIsConnectingYt(false);
    }
  };

  const handleDisconnectYouTube = async () => {
    await signOutYouTube();
    setYtToken(null);
    setYtChannel(null);
    setThreads([]);
  };

  const persistConfig = async (override?: Partial<CommentBotConfig>) => {
    if (serverUnavailable) return false;
    setIsSavingConfig(true);
    setFeedback(null);

    const parsedKeywords = blockedInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const payload: Partial<CommentBotConfig> = {
      ...config,
      ...override,
      blockedKeywords: parsedKeywords,
      channelId: ytChannel?.id || config.channelId,
      channelTitle: ytChannel?.title || config.channelTitle,
    };

    try {
      const res = await fetch('/api/comment-bot/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Falha ao salvar configuração.');
      }
      if (data.config) {
        setConfig(data.config as CommentBotConfig);
      }
      setServerSessionActive(Boolean(data.serverSessionActive));
      setFeedback({
        type: 'success',
        message: 'Regras de resposta automática salvas no servidor.',
      });
      return true;
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Erro ao salvar regras do robô.',
      });
      return false;
    } finally {
      setIsSavingConfig(false);
    }
  };

  const handleConfirmActivateBot = async () => {
    if (!ytToken || !ytChannel) return;
    setShowActivateModal(false);
    setIsTogglingBot(true);
    setFeedback(null);

    try {
      await persistConfig();
      const res = await fetch('/api/comment-bot/activate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ytToken}`,
        },
        body: JSON.stringify({
          channelId: ytChannel.id,
          channelTitle: ytChannel.title,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao ativar o robô.');
      }
      if (data.config) setConfig(data.config as CommentBotConfig);
      if (Array.isArray(data.logs)) setLogs(data.logs as CommentBotLogEntry[]);
      setServerSessionActive(Boolean(data.serverSessionActive));

      const cycle = data.cycleResult as
        | { checkedCount?: number; repliedCount?: number; errorMessage?: string }
        | undefined;

      setFeedback({
        type: 'success',
        message: cycle?.errorMessage
          ? `Robô ativado. Aviso do primeiro ciclo: ${cycle.errorMessage}`
          : `Robô 24h ativo! Verificados ${cycle?.checkedCount ?? 0} comentários e enviadas ${cycle?.repliedCount ?? 0} respostas agora.`,
      });

      await loadChannelComments(ytToken, ytChannel.id);
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Falha ao ativar o robô.',
      });
    } finally {
      setIsTogglingBot(false);
    }
  };

  const handleDeactivateBot = async () => {
    setIsTogglingBot(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/comment-bot/deactivate', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao desativar o robô.');
      }
      if (data.config) setConfig(data.config as CommentBotConfig);
      setServerSessionActive(false);
      setFeedback({
        type: 'success',
        message: 'Robô automático pausado no servidor.',
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Erro ao pausar o robô.',
      });
    } finally {
      setIsTogglingBot(false);
    }
  };

  const handleRunBotNow = async () => {
    if (!ytToken || !ytChannel) return;
    setIsRunningNow(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/comment-bot/run-now', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ytToken}`,
        },
        body: JSON.stringify({
          channelId: ytChannel.id,
          channelTitle: ytChannel.title,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao executar verificação manual.');
      }
      if (Array.isArray(data.logs)) setLogs(data.logs as CommentBotLogEntry[]);
      setServerSessionActive(Boolean(data.serverSessionActive));

      const cycle = data.cycleResult as
        | { checkedCount?: number; repliedCount?: number; skippedCount?: number; errorMessage?: string }
        | undefined;
      if (cycle?.errorMessage) {
        throw new Error(cycle.errorMessage);
      }
      setFeedback({
        type: 'success',
        message: `Varredura concluída: ${cycle?.checkedCount ?? 0} tópicos lidos, ${cycle?.repliedCount ?? 0} respondidos, ${cycle?.skippedCount ?? 0} ignorados.`,
      });
      await loadChannelComments(ytToken, ytChannel.id);
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Falha na varredura manual.',
      });
    } finally {
      setIsRunningNow(false);
    }
  };

  const handleTestPreview = async () => {
    if (!testComment.trim()) return;
    setIsTestingReply(true);
    setTestReplyPreview(null);
    setFeedback(null);
    try {
      // Save latest settings before generating preview
      await persistConfig();
      const res = await fetch('/api/comment-bot/generate-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          commentText: testComment,
          authorName: testAuthor,
          videoContext: testVideoTitle,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Falha ao simular resposta.');
      }
      if (!data.shouldReply) {
        setTestReplyPreview(
          `[Ignorado pelas palavras bloqueadas: ${data.skipReason || 'filtro'}]`
        );
      } else {
        setTestReplyPreview(String(data.replyText || ''));
      }
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Erro ao simular resposta.',
      });
    } finally {
      setIsTestingReply(false);
    }
  };

  const handlePrepareManualReply = async (thread: YouTubeCommentThreadItem) => {
    setFeedback(null);
    try {
      const res = await fetch('/api/comment-bot/generate-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          commentText: thread.textDisplay,
          authorName: thread.authorName,
          videoContext: `Vídeo ID ${thread.videoId}`,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao gerar sugestão de resposta.');
      }
      if (!data.shouldReply || !data.replyText) {
        setFeedback({
          type: 'error',
          message: `Comentário ignorado pelos filtros: ${data.skipReason || 'palavra bloqueada'}`,
        });
        return;
      }
      setPendingManualReply({
        thread,
        replyText: String(data.replyText),
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Erro ao preparar resposta.',
      });
    }
  };

  const handleConfirmManualReply = async () => {
    if (!pendingManualReply || !ytToken || !ytChannel) return;
    setIsPostingManualReply(true);
    try {
      await postYouTubeCommentReply(
        ytToken,
        pendingManualReply.thread.topLevelCommentId,
        pendingManualReply.replyText
      );
      setFeedback({
        type: 'success',
        message: `Resposta publicada no comentário de ${pendingManualReply.thread.authorName}.`,
      });
      setPendingManualReply(null);
      await loadChannelComments(ytToken, ytChannel.id);
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Erro ao publicar resposta.',
      });
    } finally {
      setIsPostingManualReply(false);
    }
  };

  const webhookEndpoint =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/comment-bot/webhook-reply`
      : '/api/comment-bot/webhook-reply';

  const handleCopyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(webhookEndpoint);
      setCopiedWebhook(true);
      setTimeout(() => setCopiedWebhook(false), 1800);
    } catch {
      // Clipboard ignored
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-white/[0.08] pb-6">
        <div className="space-y-1.5 max-w-3xl">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-50">
            Bot 24h de Comentários e Engajamento
          </h1>
          <p className="text-sm text-slate-400">
            Responde automaticamente os comentários do seu canal para atrair novas pessoas, converter inscritos, manter o público ativo e puxar réplicas mesmo com o celular desligado.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="px-3 py-1.5 rounded-md border border-white/10 bg-[#121722] text-xs font-mono tabular-nums flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-xs ${
                config.enabled && serverSessionActive
                  ? 'bg-emerald-400'
                  : 'bg-slate-500'
              }`}
            />
            <span className="text-slate-200">
              {config.enabled && serverSessionActive
                ? 'Robô Ativo no Servidor (60s)'
                : 'Robô em Espera'}
            </span>
          </div>
        </div>
      </div>

      {serverUnavailable && (
        <div
          role="alert"
          className="p-4 rounded-lg bg-amber-950/40 border border-amber-500/30 text-sm text-amber-200 flex items-start gap-3"
        >
          <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div>
            Você está visualizando a versão estática (GitHub Pages). O motor de respostas em segundo plano e os webhooks 24h exigem o servidor Node.js completo (Cloud Run /{' '}
            <code className="font-mono text-xs">npm run dev</code>).
          </div>
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className={`p-4 rounded-lg border text-sm flex items-start gap-3 ${
            feedback.type === 'success'
              ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-200'
              : 'bg-red-950/40 border-red-500/30 text-red-200'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          )}
          <div>{feedback.message}</div>
        </div>
      )}

      {/* YouTube Connection + Server Activation Panel */}
      <section className="p-5 rounded-xl bg-[#121722] border border-white/[0.08] space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <Youtube className="w-4 h-4 text-red-500" />
              <span>Canal Conectado ao Robô</span>
            </div>
            <p className="text-xs text-slate-400">
              {ytChannel
                ? 'Quando ativado, o servidor consulta os novos comentários do seu canal a cada 60 segundos e responde com base no seu objetivo.'
                : 'Conecte sua conta Google para ler comentários do canal e ativar as respostas automáticas no servidor.'}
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
                  className="w-8 h-8 rounded-md object-cover shrink-0"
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

        {/* Action Bar */}
        <div className="pt-4 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-400 max-w-xl">
            <strong className="text-slate-200">Como funciona com o celular desligado:</strong>{' '}
            ao ativar abaixo, o servidor assume os ciclos de resposta em memória enquanto a sessão Google estiver válida (~1h). Para operação ininterrupta por semanas, conecte o Webhook 24h ao lado.
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {ytToken && ytChannel && !serverUnavailable && (
              <>
                <button
                  type="button"
                  onClick={handleRunBotNow}
                  disabled={isRunningNow || isTogglingBot}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 text-xs font-semibold text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {isRunningNow ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  Verificar e Responder Agora
                </button>

                {config.enabled && serverSessionActive ? (
                  <button
                    type="button"
                    onClick={handleDeactivateBot}
                    disabled={isTogglingBot}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600/20 hover:bg-red-600/30 border border-red-500/40 text-xs font-semibold text-red-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    {isTogglingBot ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Square className="w-3.5 h-3.5" />
                    )}
                    Desativar Robô
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowActivateModal(true)}
                    disabled={isTogglingBot}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    {isTogglingBot ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Play className="w-3.5 h-3.5" />
                    )}
                    Ativar Robô 24h no Servidor
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </section>

      {/* Main 2-Column Grid: Rules + Simulator / Webhook */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Persona & Strategy Rules */}
        <section className="lg:col-span-7 p-5 rounded-xl bg-[#121722] border border-white/[0.08] space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <Bot className="w-4 h-4 text-blue-400" />
              <span>Regras de Engajamento e Conversão de Inscritos</span>
            </div>
            {isLoadingState && (
              <Loader2 className="w-4 h-4 animate-spin text-slate-400" />
            )}
          </div>

          <div className="space-y-3">
            <div className="text-xs font-medium text-slate-300">
              Estilo de resposta do canal
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {TONE_OPTIONS.map((opt) => {
                const selected = config.tone === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() =>
                      setConfig((prev) => ({ ...prev, tone: opt.value }))
                    }
                    className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-blue-600/15 border-blue-500 text-slate-50'
                        : 'bg-slate-900/70 border-white/[0.08] text-slate-300 hover:border-white/20'
                    }`}
                  >
                    <div className="text-xs font-semibold">{opt.label}</div>
                    <div className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                      {opt.hint}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <label className="flex items-start gap-3 p-3 rounded-lg bg-slate-900/60 border border-white/[0.08] cursor-pointer">
              <input
                type="checkbox"
                checked={config.askFollowUpQuestion}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    askFollowUpQuestion: e.target.checked,
                  }))
                }
                className="w-4 h-4 mt-0.5 accent-blue-500 cursor-pointer"
              />
              <div>
                <div className="text-xs font-semibold text-slate-100">
                  Puxar assunto com pergunta
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Incentiva o espectador a responder de volta e multiplica os comentários do vídeo.
                </div>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3 rounded-lg bg-slate-900/60 border border-white/[0.08] cursor-pointer">
              <input
                type="checkbox"
                checked={config.includeSubscribeCta}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    includeSubscribeCta: e.target.checked,
                  }))
                }
                className="w-4 h-4 mt-0.5 accent-blue-500 cursor-pointer"
              />
              <div>
                <div className="text-xs font-semibold text-slate-100">
                  Convite sutil de inscrição
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Convida novos visitantes para acompanhar os próximos vídeos sem parecer robótico.
                </div>
              </div>
            </label>
          </div>

          <div>
            <label
              htmlFor="bot-instructions"
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              Instruções personalizadas da sua voz e nicho
            </label>
            <textarea
              id="bot-instructions"
              rows={3}
              value={config.customInstructions}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  customInstructions: e.target.value,
                }))
              }
              placeholder="Ex: Chamar inscritos pelo primeiro nome, evitar gírias exageradas e reforçar nossa série toda terça-feira..."
              className="w-full p-3 rounded-lg bg-slate-900 border border-white/10 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div>
            <label
              htmlFor="bot-blocked"
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              Palavras bloqueadas (o robô ignora automaticamente, separadas por vírgula)
            </label>
            <input
              id="bot-blocked"
              type="text"
              value={blockedInput}
              onChange={(e) => setBlockedInput(e.target.value)}
              placeholder="spam, divulgação, compre seguidores"
              className="w-full h-10 px-3 rounded-lg bg-slate-900 border border-white/10 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="flex justify-end pt-2 border-t border-white/[0.06]">
            <button
              type="button"
              onClick={() => persistConfig()}
              disabled={isSavingConfig || serverUnavailable}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-500 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isSavingConfig ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              Salvar Regras do Bot
            </button>
          </div>
        </section>

        {/* Right: Live Simulator + Permanent 24/7 Webhook */}
        <div className="lg:col-span-5 space-y-6">
          {/* Live Reply Simulator */}
          <section className="p-5 rounded-xl bg-[#121722] border border-white/[0.08] space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <MessageSquare className="w-4 h-4 text-emerald-400" />
              <span>Simular Resposta Antes de Ativar</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Nome de quem comentou
                </label>
                <input
                  type="text"
                  value={testAuthor}
                  onChange={(e) => setTestAuthor(e.target.value)}
                  className="w-full h-9 px-3 rounded-md bg-slate-900 border border-white/10 text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Título do vídeo
                </label>
                <input
                  type="text"
                  value={testVideoTitle}
                  onChange={(e) => setTestVideoTitle(e.target.value)}
                  className="w-full h-9 px-3 rounded-md bg-slate-900 border border-white/10 text-xs text-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Comentário simulado
              </label>
              <input
                type="text"
                value={testComment}
                onChange={(e) => setTestComment(e.target.value)}
                className="w-full h-9 px-3 rounded-md bg-slate-900 border border-white/10 text-xs text-slate-100"
              />
            </div>

            <button
              type="button"
              onClick={handleTestPreview}
              disabled={isTestingReply || serverUnavailable}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 text-xs font-semibold text-slate-100 transition-colors cursor-pointer disabled:opacity-50"
            >
              {isTestingReply ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              Testar Resposta da IA
            </button>

            {testReplyPreview && (
              <div className="p-3.5 rounded-lg bg-slate-900/90 border border-emerald-500/30 text-xs text-slate-100 leading-relaxed">
                <div className="text-[11px] font-semibold text-emerald-400 mb-1">
                  Resposta gerada:
                </div>
                {testReplyPreview}
              </div>
            )}
          </section>

          {/* Permanent 24/7 Webhook Card */}
          <section className="p-5 rounded-xl bg-[#121722] border border-white/[0.08] space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <Webhook className="w-4 h-4 text-blue-400" />
              <span>Webhook Permanente 24h (Make / n8n / Zapier)</span>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Para responder comentários por semanas com o celular desligado e sem depender de login no navegador, aponte seu fluxo do Make, n8n ou Zapier para este endpoint usando as regras salvas acima:
            </p>

            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={webhookEndpoint}
                className="flex-1 h-9 px-3 rounded-md bg-slate-900 border border-white/10 text-[11px] font-mono text-slate-200"
              />
              <button
                type="button"
                onClick={handleCopyWebhook}
                className="inline-flex items-center gap-1.5 px-3 h-9 rounded-md bg-slate-800 hover:bg-slate-700 border border-white/10 text-xs font-medium text-slate-200 cursor-pointer shrink-0"
              >
                {copiedWebhook ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedWebhook ? 'Copiado' : 'Copiar'}
              </button>
            </div>

            <pre className="p-3 rounded-md bg-slate-950/90 border border-white/[0.06] text-[11px] font-mono text-slate-300 overflow-x-auto leading-relaxed">
{`POST ${webhookEndpoint}
{
  "authorName": "{{authorName}}",
  "commentText": "{{commentText}}",
  "videoTitle": "{{videoTitle}}"
}`}
            </pre>
          </section>
        </div>
      </div>

      {/* Live Channel Comments Feed */}
      <section className="p-5 rounded-xl bg-[#121722] border border-white/[0.08] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Comentários Recentes do Canal ({threads.length})
            </h2>
            <p className="text-xs text-slate-400">
              Comentários puxados diretamente da API do YouTube para acompanhar quem está interagindo.
            </p>
          </div>
          {ytToken && ytChannel && (
            <button
              type="button"
              onClick={() => loadChannelComments(ytToken, ytChannel.id)}
              disabled={isLoadingThreads}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-white/10 text-xs font-medium text-slate-200 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {isLoadingThreads ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              Atualizar Comentários
            </button>
          )}
        </div>

        {!ytToken || !ytChannel ? (
          <div className="p-6 rounded-lg border border-dashed border-white/10 text-center text-xs text-slate-400">
            Conecte sua conta Google acima para visualizar e responder comentários reais do seu canal.
          </div>
        ) : threads.length === 0 ? (
          <div className="p-6 rounded-lg border border-dashed border-white/10 text-center text-xs text-slate-400">
            {isLoadingThreads
              ? 'Carregando comentários do canal...'
              : 'Nenhum comentário recente encontrado neste canal.'}
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06] border border-white/[0.06] rounded-lg overflow-hidden">
            {threads.slice(0, 12).map((th) => (
              <div
                key={th.threadId}
                className="p-4 bg-slate-950/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-slate-100">
                      {th.authorName}
                    </span>
                    <span className="text-slate-500 font-mono text-[11px] tabular-nums">
                      {new Date(th.publishedAt).toLocaleString('pt-BR', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-medium border ${
                        th.hasChannelOwnerReply
                          ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-300'
                          : 'bg-slate-900 border-white/10 text-slate-400'
                      }`}
                    >
                      {th.hasChannelOwnerReply
                        ? 'Já respondido pelo canal'
                        : 'Aguardando resposta'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-200 leading-relaxed break-words">
                    {th.textDisplay}
                  </p>
                </div>

                {!th.hasChannelOwnerReply && !serverUnavailable && (
                  <button
                    type="button"
                    onClick={() => handlePrepareManualReply(th)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/30 text-xs font-medium text-blue-200 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Responder com IA
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Bot Activity History Table */}
      <section className="p-5 rounded-xl bg-[#121722] border border-white/[0.08] space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-100">
            Histórico de Respostas do Robô ({logs.length})
          </h2>
        </div>

        {logs.length === 0 ? (
          <div className="p-6 rounded-lg border border-dashed border-white/10 text-center text-xs text-slate-400">
            Nenhuma resposta registrada ainda. Teste na simulação ou ative o robô acima.
          </div>
        ) : (
          <div className="overflow-x-auto border border-white/[0.06] rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] bg-slate-950/60 text-slate-400">
                  <th className="py-2.5 px-3 font-medium">Horário</th>
                  <th className="py-2.5 px-3 font-medium">Autor</th>
                  <th className="py-2.5 px-3 font-medium">Comentário</th>
                  <th className="py-2.5 px-3 font-medium">Resposta Enviada</th>
                  <th className="py-2.5 px-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {logs.slice(0, 25).map((entry) => (
                  <tr key={entry.id} className="bg-slate-950/20">
                    <td className="py-2.5 px-3 font-mono tabular-nums text-[11px] text-slate-400 whitespace-nowrap">
                      {new Date(entry.timestamp).toLocaleString('pt-BR', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-200 whitespace-nowrap">
                      {entry.authorName}
                    </td>
                    <td className="py-2.5 px-3 text-slate-300 max-w-[240px] truncate">
                      {entry.commentText}
                    </td>
                    <td className="py-2.5 px-3 text-slate-200 max-w-[300px]">
                      {entry.replyText || entry.error || '-'}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-medium border ${
                          entry.status === 'respondido'
                            ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-300'
                            : entry.status === 'ignorado'
                            ? 'bg-amber-950/40 border-amber-500/30 text-amber-300'
                            : 'bg-red-950/40 border-red-500/30 text-red-300'
                        }`}
                      >
                        {entry.status === 'respondido'
                          ? 'Respondido'
                          : entry.status === 'ignorado'
                          ? 'Ignorado'
                          : 'Erro'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Confirmation Modal for Activating Auto-Reply Bot */}
      {showActivateModal && ytChannel && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="max-w-md w-full rounded-xl bg-[#121722] border border-white/15 p-6 space-y-5 shadow-2xl">
            <div className="space-y-1.5">
              <h3 className="text-base font-semibold text-slate-50">
                Confirmar ativação do Robô no YouTube
              </h3>
              <p className="text-xs text-slate-400">
                O servidor passará a responder automaticamente novos comentários no canal{' '}
                <strong className="text-slate-100">{ytChannel.title}</strong> a cada 60 segundos usando suas regras salvas.
              </p>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-900/90 border border-white/10 text-xs text-slate-300 space-y-1.5">
              <div>
                • Tom selecionado:{' '}
                <span className="text-slate-100 font-medium">
                  {TONE_OPTIONS.find((t) => t.value === config.tone)?.label}
                </span>
              </div>
              <div>
                • Pergunta para gerar réplicas:{' '}
                <span className="text-slate-100 font-medium">
                  {config.askFollowUpQuestion ? 'Ativada' : 'Desativada'}
                </span>
              </div>
              <div>
                • Convite sutil para inscritos:{' '}
                <span className="text-slate-100 font-medium">
                  {config.includeSubscribeCta ? 'Ativado' : 'Desativado'}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowActivateModal(false)}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmActivateBot}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white cursor-pointer"
              >
                Confirmar e Ativar Robô
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal for Single Manual Reply */}
      {pendingManualReply && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="max-w-lg w-full rounded-xl bg-[#121722] border border-white/15 p-6 space-y-4 shadow-2xl">
            <div className="space-y-1">
              <h3 className="text-base font-semibold text-slate-50">
                Confirmar publicação da resposta no YouTube
              </h3>
              <p className="text-xs text-slate-400">
                Comentário de{' '}
                <strong className="text-slate-200">
                  {pendingManualReply.thread.authorName}
                </strong>
                : &ldquo;{pendingManualReply.thread.textDisplay}&rdquo;
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Texto que será publicado (edite se quiser)
              </label>
              <textarea
                rows={3}
                value={pendingManualReply.replyText}
                onChange={(e) =>
                  setPendingManualReply((prev) =>
                    prev ? { ...prev, replyText: e.target.value } : null
                  )
                }
                className="w-full p-3 rounded-lg bg-slate-900 border border-white/10 text-xs text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setPendingManualReply(null)}
                disabled={isPostingManualReply}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmManualReply}
                disabled={
                  isPostingManualReply || !pendingManualReply.replyText.trim()
                }
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
              >
                {isPostingManualReply && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                Publicar Resposta
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

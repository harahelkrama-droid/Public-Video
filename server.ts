import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import multer from 'multer';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Audio TTS requires v1beta
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const upload = multer({
  dest: path.join(os.tmpdir(), 'pulso-uploads'),
  limits: {
    fileSize: 120 * 1024 * 1024, // 120 MB
  },
});

const ALLOWED_PLATFORMS: Record<string, string> = {
  tiktok: 'TikTok',
  instagram_reels: 'Instagram Reels',
  youtube_shorts: 'YouTube Shorts',
  youtube: 'YouTube',
  linkedin: 'LinkedIn',
  x_twitter: 'X (Twitter)',
  kwai: 'Kwai',
  facebook_reels: 'Facebook Reels',
};

const analysisSchema = {
  type: Type.OBJECT,
  properties: {
    contentSummary: {
      type: Type.OBJECT,
      properties: {
        titleDetected: { type: Type.STRING },
        niche: { type: Type.STRING },
        targetAudience: { type: Type.STRING },
        language: { type: Type.STRING },
        hookTranscription: { type: Type.STRING },
        keyTopics: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
        visualMood: { type: Type.STRING },
        durationEstimateSec: { type: Type.NUMBER },
      },
      required: [
        'titleDetected',
        'niche',
        'targetAudience',
        'language',
        'hookTranscription',
        'keyTopics',
        'visualMood',
        'durationEstimateSec',
      ],
    },
    dialogueAudit: {
      type: Type.OBJECT,
      properties: {
        transcriptSummary: { type: Type.STRING },
        pronunciationIssuesFound: { type: Type.BOOLEAN },
        issues: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              startSec: { type: Type.NUMBER },
              endSec: { type: Type.NUMBER },
              spokenText: { type: Type.STRING },
              correctedText: { type: Type.STRING },
              reason: { type: Type.STRING },
              severity: {
                type: Type.STRING,
                enum: ['ajuste', 'critico'],
              },
            },
            required: [
              'id',
              'startSec',
              'endSec',
              'spokenText',
              'correctedText',
              'reason',
              'severity',
            ],
          },
        },
      },
      required: ['transcriptSummary', 'pronunciationIssuesFound', 'issues'],
    },
    qualityAudit: {
      type: Type.OBJECT,
      properties: {
        enhancementNeeded: { type: Type.BOOLEAN },
        overallVerdict: { type: Type.STRING },
        checks: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              label: { type: Type.STRING },
              status: {
                type: Type.STRING,
                enum: ['otimo', 'ajuste', 'critico'],
              },
              observation: { type: Type.STRING },
              action: { type: Type.STRING },
            },
            required: ['id', 'label', 'status', 'observation', 'action'],
          },
        },
        recommendedEnhancements: {
          type: Type.OBJECT,
          properties: {
            brightness: { type: Type.NUMBER },
            contrast: { type: Type.NUMBER },
            saturation: { type: Type.NUMBER },
            sharpness: { type: Type.NUMBER },
            warmth: { type: Type.NUMBER },
            audioGainDb: { type: Type.NUMBER },
            trimStartSec: { type: Type.NUMBER },
            trimEndSec: { type: Type.NUMBER },
            targetAspectRatio: {
              type: Type.STRING,
              enum: ['9:16', '16:9', '1:1', 'original'],
            },
            recommendedHookOverlay: { type: Type.STRING },
            subtitleCues: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  startSec: { type: Type.NUMBER },
                  endSec: { type: Type.NUMBER },
                  text: { type: Type.STRING },
                },
                required: ['startSec', 'endSec', 'text'],
              },
            },
            enhancementReason: { type: Type.STRING },
          },
          required: [
            'brightness',
            'contrast',
            'saturation',
            'sharpness',
            'warmth',
            'audioGainDb',
            'trimStartSec',
            'trimEndSec',
            'targetAspectRatio',
            'recommendedHookOverlay',
            'subtitleCues',
            'enhancementReason',
          ],
        },
      },
      required: ['enhancementNeeded', 'overallVerdict', 'checks', 'recommendedEnhancements'],
    },
    platformStrategies: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          platformId: { type: Type.STRING },
          platformName: { type: Type.STRING },
          fitRating: {
            type: Type.STRING,
            enum: ['Excelente', 'Bom', 'Requer Adaptação'],
          },
          whyItWorks: { type: Type.STRING },
          bestPostingWindow: {
            type: Type.OBJECT,
            properties: {
              dayOfWeek: { type: Type.STRING },
              timeRange: { type: Type.STRING },
              exactPeakTime: { type: Type.STRING },
              timezone: { type: Type.STRING },
              reason: { type: Type.STRING },
            },
            required: ['dayOfWeek', 'timeRange', 'exactPeakTime', 'timezone', 'reason'],
          },
          secondaryWindow: { type: Type.STRING },
          hourlyEngagementCurve: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                hourLabel: { type: Type.STRING },
                engagementIndex: { type: Type.NUMBER },
              },
              required: ['hourLabel', 'engagementIndex'],
            },
          },
          optimizedTitle: { type: Type.STRING },
          optimizedCaption: { type: Type.STRING },
          hashtags: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          expectedBoostNote: { type: Type.STRING },
        },
        required: [
          'platformId',
          'platformName',
          'fitRating',
          'whyItWorks',
          'bestPostingWindow',
          'secondaryWindow',
          'hourlyEngagementCurve',
          'optimizedTitle',
          'optimizedCaption',
          'hashtags',
          'expectedBoostNote',
        ],
      },
    },
  },
  required: ['contentSummary', 'dialogueAudit', 'qualityAudit', 'platformStrategies'],
};

function isPrivateHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.|169\.254\.)/.test(lower)) {
    return true;
  }
  return false;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/analyze-video', upload.single('video'), async (req, res) => {
    const uploadedTempPath = req.file?.path;
    let remoteFileName: string | undefined;

    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error:
            'Chave da API Gemini não configurada no servidor. Verifique as configurações em Settings > Secrets.',
        });
        return;
      }

      if (!req.file) {
        res.status(400).json({ error: 'Nenhum arquivo de vídeo foi enviado.' });
        return;
      }

      let rawPlatforms: string[] = [];
      try {
        rawPlatforms = JSON.parse(String(req.body.platforms || '[]'));
      } catch {
        rawPlatforms = [];
      }

      const selectedPlatforms = rawPlatforms
        .filter((id) => typeof id === 'string' && Boolean(ALLOWED_PLATFORMS[id]))
        .slice(0, 3);

      if (selectedPlatforms.length === 0) {
        res.status(400).json({
          error: 'Selecione entre 1 e 3 plataformas válidas para a análise.',
        });
        return;
      }

      const timezone =
        typeof req.body.timezone === 'string' && req.body.timezone.trim()
          ? req.body.timezone.trim().slice(0, 64)
          : 'America/Sao_Paulo';

      const creatorGoal =
        typeof req.body.creatorGoal === 'string' && req.body.creatorGoal.trim()
          ? req.body.creatorGoal.trim().slice(0, 240)
          : 'Atrair novas pessoas, converter inscritos, manter o público ativo e gerar comentários engajados';

      const durationSec = Number(req.body.durationSec) || 0;
      const width = Number(req.body.width) || 0;
      const height = Number(req.body.height) || 0;
      const mimeType = req.file.mimetype?.startsWith('video/')
        ? req.file.mimetype
        : 'video/mp4';

      const platformListText = selectedPlatforms
        .map((id) => `- ${id} (${ALLOWED_PLATFORMS[id]})`)
        .join('\n');

      const prompt = `Você é um diretor de pós-produção de vídeo, estrategista de retenção e especialista em algoritmos de redes sociais.
Analise cuidadosamente este vídeo real enviado pelo usuário (áudio, fala, ritmo visual, iluminação, enquadramento, primeiros 3 segundos e tema) e retorne um diagnóstico completo em Português (pt-BR).

Contexto do envio:
- Resolução original: ${width > 0 && height > 0 ? `${width}x${height}` : 'Detectar pelo vídeo'}
- Duração aproximada: ${durationSec > 0 ? `${durationSec.toFixed(1)}s` : 'Detectar pelo vídeo'}
- Fuso horário do criador: ${timezone}
- Objetivo principal do criador (PRIORIDADE MÁXIMA): ${creatorGoal}
- Diretriz obrigatória: Toda sugestão de gancho, legenda, horário de pico e CTA deve focar em atrair novos espectadores, converter inscritos no canal, manter a audiência engajada até o final e estimular comentários reais (inclua perguntas abertas nas legendas otimizadas para gerar conversa nos comentários).
- Plataformas escolhidas (retorne exatamente 1 estratégia para cada, mantendo o platformId exato):
${platformListText}

Regras obrigatórias de análise:
1. Análise de Diálogo e Pronúncia (dialogueAudit):
   - Ouça com máxima atenção toda a fala do vídeo e faça o resumo transcrito em transcriptSummary.
   - Identifique TODOS os trechos em que nomes próprios, marcas, termos estrangeiros, números ou palavras tenham sido pronunciados incorretamente, engasgados, trocados ou com dicção confusa.
   - Se encontrar problemas de fala/pronúncia, marque pronunciationIssuesFound = true e liste cada trecho em issues com startSec e endSec exatos, spokenText (como foi dito ou soou), correctedText (como deve ser falado corretamente em Português natural), reason (motivo da correção) e severity ("ajuste" ou "critico").
   - Se o vídeo não tiver fala ou a pronúncia estiver 100% correta, marque pronunciationIssuesFound = false e retorne issues = [].
2. Qualidade e Melhoria (qualityAudit):
   - Avalie tecnicamente iluminação/exposição, contraste, nitidez, enquadramento/proporção para as plataformas escolhidas, clareza de áudio e diálogo/pronúncia, gancho nos 3 segundos iniciais e ritmo.
   - Defina enhancementNeeded = true se houver qualquer ganho real possível em cor, luz, volume de áudio, correção de pronúncia/diálogo, corte de silêncio inicial/final, re-enquadramento (ex: 9:16 para vídeos verticais/curtos) ou inserção de gancho visual/legendas.
   - Em recommendedEnhancements:
     * brightness: entre -30 e 30 (0 = sem alteração)
     * contrast: entre -20 e 40 (0 = sem alteração)
     * saturation: entre -20 e 40 (0 = sem alteração)
     * sharpness: entre 0 e 100
     * warmth: entre -20 e 20
     * audioGainDb: entre -6 e 12
     * trimStartSec e trimEndSec: segundos para cortar se houver silêncio ou hesitação no início/fim (0 se não precisar)
     * targetAspectRatio: escolha "9:16", "16:9", "1:1" ou "original" considerando as plataformas selecionadas
     * recommendedHookOverlay: texto curto e magnético (máx 7 palavras) para exibir nos 3 primeiros segundos
     * subtitleCues: até 8 trechos de legenda sincronizados com startSec e endSec baseados no diálogo corrigido do vídeo
3. Estratégia e Melhor Horário por Plataforma (platformStrategies):
   - Retorne EXATAMENTE ${selectedPlatforms.length} objetos, um para cada platformId selecionado, na mesma ordem.
   - Analise o nicho e conteúdo específico do vídeo para determinar o MELHOR dia da semana e janela exata de horário no fuso ${timezone} para atingir o máximo de visualizações e engajamento.
   - Em hourlyEngagementCurve, forneça exatamente 12 pontos cobrindo os horários: ["06h", "08h", "10h", "12h", "14h", "16h", "18h", "19h", "20h", "21h", "22h", "23h"] com valores inteiros de engagementIndex (10 a 100) refletindo o pico de audiência deste nicho na plataforma específica.
   - Crie optimizedTitle, optimizedCaption (nativa para o algoritmo da plataforma) e 5 a 7 hashtags relevantes (sem # repetido).`;

      let videoPart:
        | { inlineData: { mimeType: string; data: string } }
        | { fileData: { fileUri: string; mimeType: string } };

      const INLINE_LIMIT_BYTES = 14 * 1024 * 1024;
      if (req.file.size <= INLINE_LIMIT_BYTES) {
        const fileBuffer = await fs.promises.readFile(req.file.path);
        videoPart = {
          inlineData: {
            mimeType,
            data: fileBuffer.toString('base64'),
          },
        };
      } else {
        const uploaded = await ai.files.upload({
          file: req.file.path,
          config: { mimeType },
        });
        remoteFileName = uploaded.name;

        let fileState = await ai.files.get({ name: uploaded.name! });
        let attempts = 0;
        while (fileState.state === 'PROCESSING' && attempts < 45) {
          await new Promise((resolve) => setTimeout(resolve, 2000));
          fileState = await ai.files.get({ name: uploaded.name! });
          attempts += 1;
        }
        if (fileState.state !== 'ACTIVE' || !fileState.uri) {
          throw new Error('O processamento do arquivo de vídeo excedeu o tempo esperado.');
        }

        videoPart = {
          fileData: {
            fileUri: fileState.uri,
            mimeType: fileState.mimeType || mimeType,
          },
        };
      }

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [videoPart, { text: prompt }],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: analysisSchema,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        },
      });

      const rawJson = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawJson);

      res.json(parsed);
    } catch (error: unknown) {
      const err = error as { status?: number; message?: string };
      console.error('Erro na análise de vídeo:', err);
      const status = typeof err?.status === 'number' ? err.status : 500;
      let userMessage =
        err?.message || 'Falha ao analisar o vídeo com a IA. Tente novamente.';

      if (status === 403 || status === 400) {
        userMessage =
          'Não foi possível autenticar a chamada de análise. Verifique a chave de API configurada em Settings > Secrets.';
      } else if (status === 429) {
        userMessage =
          'Limite de requisições atingido temporariamente. Aguarde alguns instantes e tente novamente.';
      }

      res.status(status >= 400 && status < 600 ? status : 500).json({
        error: userMessage,
      });
    } finally {
      if (uploadedTempPath && fs.existsSync(uploadedTempPath)) {
        fs.promises.unlink(uploadedTempPath).catch(() => {});
      }
      if (remoteFileName) {
        ai.files.delete({ name: remoteFileName }).catch(() => {});
      }
    }
  });

  app.post('/api/dispatch-webhook', async (req, res) => {
    try {
      const { webhookUrl, payload } = req.body as {
        webhookUrl?: string;
        payload?: Record<string, unknown>;
      };

      if (!webhookUrl || typeof webhookUrl !== 'string') {
        res.status(400).json({ error: 'URL de webhook inválida.' });
        return;
      }

      let parsedUrl: URL;
      try {
        parsedUrl = new URL(webhookUrl);
      } catch {
        res.status(400).json({ error: 'Formato de URL inválido.' });
        return;
      }

      if (parsedUrl.protocol !== 'https:' || isPrivateHost(parsedUrl.hostname)) {
        res.status(400).json({
          error: 'Apenas URLs HTTPS públicas são permitidas para webhooks de publicação.',
        });
        return;
      }

      const response = await fetch(parsedUrl.toString(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload ?? {}),
        signal: AbortSignal.timeout(10000),
      });

      if (!response.ok) {
        res.status(502).json({
          error: `O endpoint de publicação respondeu com status ${response.status}.`,
        });
        return;
      }

      res.json({ ok: true, status: response.status });
    } catch (error: unknown) {
      const err = error as { message?: string };
      res.status(500).json({
        error: err?.message || 'Erro ao enviar payload para o webhook de publicação.',
      });
    }
  });

  app.post('/api/repair-dialogue', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error: 'Chave da API Gemini não configurada no servidor.',
        });
        return;
      }

      const { correctedText, voice, style, language } = req.body as {
        correctedText?: string;
        voice?: string;
        style?: string;
        language?: string;
      };

      const cleanText = typeof correctedText === 'string' ? correctedText.trim() : '';
      if (!cleanText || cleanText.length > 500) {
        res.status(400).json({
          error: 'Informe um texto corrigido válido (até 500 caracteres).',
        });
        return;
      }

      const allowedVoices = ['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr'];
      const chosenVoice = allowedVoices.includes(voice || '') ? voice! : 'Kore';

      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text: cleanText,
            annotations: [
              {
                type: 'speech_metadata',
                style:
                  style ||
                  'Natural, clear, articulate Brazilian Portuguese creator voice with crisp name pronunciation',
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: language || 'pt-BR',
              voice: chosenVoice,
            },
          ],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        throw new Error('O modelo de voz não retornou áudio.');
      }

      res.json({
        audioBase64Wav: audio.data,
        mimeType: 'audio/wav',
      });
    } catch (error: unknown) {
      const err = error as { status?: number; message?: string };
      console.error('Erro na geração de correção de diálogo:', err);
      const status = typeof err?.status === 'number' ? err.status : 500;
      res.status(status >= 400 && status < 600 ? status : 500).json({
        error:
          err?.message ||
          'Falha ao gerar áudio com pronúncia corrigida.',
      });
    }
  });

  // Persistent Server-Side Scheduled Webhook Runner
  const SCHEDULE_FILE = path.join(os.tmpdir(), 'pulso-scheduled-jobs.json');

  interface ServerScheduledJob {
    id: string;
    platformId: string;
    platformName: string;
    scheduledAtIso: string;
    webhookUrl: string;
    payload: Record<string, unknown>;
    status: 'agendado_servidor' | 'enviado_no_horario' | 'falha_envio';
    errorMessage?: string;
    createdAt: string;
  }

  const readScheduledJobs = async (): Promise<ServerScheduledJob[]> => {
    try {
      const raw = await fs.promises.readFile(SCHEDULE_FILE, 'utf8');
      return JSON.parse(raw) as ServerScheduledJob[];
    } catch {
      return [];
    }
  };

  const writeScheduledJobs = async (jobs: ServerScheduledJob[]) => {
    await fs.promises.writeFile(SCHEDULE_FILE, JSON.stringify(jobs, null, 2), 'utf8');
  };

  const processDueScheduledJobs = async () => {
    const jobs = await readScheduledJobs();
    const now = Date.now();
    let changed = false;

    for (const job of jobs) {
      if (job.status !== 'agendado_servidor') continue;
      const targetTime = new Date(job.scheduledAtIso).getTime();
      if (!Number.isFinite(targetTime) || targetTime > now) continue;

      changed = true;
      try {
        const parsed = new URL(job.webhookUrl);
        if (parsed.protocol !== 'https:' || isPrivateHost(parsed.hostname)) {
          throw new Error('URL de webhook inválida ou privada.');
        }
        const resp = await fetch(parsed.toString(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(job.payload),
          signal: AbortSignal.timeout(10000),
        });
        if (!resp.ok) {
          throw new Error(`HTTP ${resp.status}`);
        }
        job.status = 'enviado_no_horario';
      } catch (err: unknown) {
        job.status = 'falha_envio';
        job.errorMessage = err instanceof Error ? err.message : 'Erro no envio agendado';
      }
    }

    if (changed) {
      await writeScheduledJobs(jobs);
    }
  };

  setInterval(() => {
    processDueScheduledJobs().catch(() => {});
  }, 15_000);

  app.get('/api/schedule-jobs', async (_req, res) => {
    const jobs = await readScheduledJobs();
    res.json({ jobs });
  });

  app.post('/api/schedule-job', async (req, res) => {
    try {
      const { platformId, platformName, scheduledAtIso, webhookUrl, payload } =
        req.body as Partial<ServerScheduledJob>;

      if (!platformId || !platformName || !scheduledAtIso || !webhookUrl) {
        res.status(400).json({ error: 'Dados obrigatórios de agendamento ausentes.' });
        return;
      }

      let parsedUrl: URL;
      try {
        parsedUrl = new URL(webhookUrl);
      } catch {
        res.status(400).json({ error: 'Formato de URL de webhook inválido.' });
        return;
      }
      if (parsedUrl.protocol !== 'https:' || isPrivateHost(parsedUrl.hostname)) {
        res.status(400).json({
          error: 'Apenas URLs HTTPS públicas são permitidas para automação.',
        });
        return;
      }

      const jobs = await readScheduledJobs();
      const job: ServerScheduledJob = {
        id: `job_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        platformId,
        platformName,
        scheduledAtIso,
        webhookUrl,
        payload: payload ?? {},
        status: 'agendado_servidor',
        createdAt: new Date().toISOString(),
      };
      jobs.unshift(job);
      await writeScheduledJobs(jobs.slice(0, 100));
      res.json({ ok: true, job });
    } catch (error: unknown) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'Erro ao salvar agendamento no servidor.',
      });
    }
  });

  // ============================================================================
  // 24/7 Comment Engagement Bot Engine (Server-side background runner + Webhook)
  // ============================================================================
  const BOT_STATE_FILE = path.join(os.tmpdir(), 'pulso-comment-bot.json');

  interface BotConfigState {
    enabled: boolean;
    channelId: string;
    channelTitle: string;
    tone: 'amigavel' | 'educativo' | 'provocativo_engajamento' | 'direto';
    includeSubscribeCta: boolean;
    askFollowUpQuestion: boolean;
    customInstructions: string;
    blockedKeywords: string[];
    checkIntervalSec: number;
  }

  interface BotLogState {
    id: string;
    timestamp: string;
    commentId: string;
    authorName: string;
    commentText: string;
    replyText: string;
    videoId: string;
    status: 'respondido' | 'ignorado' | 'erro';
    source: 'youtube_bot' | 'webhook_bot';
    error?: string;
  }

  interface BotPersistedData {
    config: BotConfigState;
    repliedCommentIds: string[];
    logs: BotLogState[];
  }

  const DEFAULT_BOT_DATA: BotPersistedData = {
    config: {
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
    },
    repliedCommentIds: [],
    logs: [],
  };

  // Stored strictly in memory on the server (never persisted to disk)
  let activeYouTubeBotSession: {
    accessToken: string;
    channelId: string;
    channelTitle: string;
  } | null = null;

  const readBotData = async (): Promise<BotPersistedData> => {
    try {
      const raw = await fs.promises.readFile(BOT_STATE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<BotPersistedData>;
      return {
        config: { ...DEFAULT_BOT_DATA.config, ...(parsed.config || {}) },
        repliedCommentIds: Array.isArray(parsed.repliedCommentIds)
          ? parsed.repliedCommentIds
          : [],
        logs: Array.isArray(parsed.logs) ? parsed.logs : [],
      };
    } catch {
      return {
        config: { ...DEFAULT_BOT_DATA.config },
        repliedCommentIds: [],
        logs: [],
      };
    }
  };

  const writeBotData = async (data: BotPersistedData) => {
    const trimmed: BotPersistedData = {
      config: data.config,
      repliedCommentIds: data.repliedCommentIds.slice(-500),
      logs: data.logs.slice(0, 80),
    };
    await fs.promises.writeFile(
      BOT_STATE_FILE,
      JSON.stringify(trimmed, null, 2),
      'utf8'
    );
  };

  const generateBotReplyText = async (params: {
    commentText: string;
    authorName: string;
    videoContext?: string;
    config: BotConfigState;
  }): Promise<{ shouldReply: boolean; replyText: string; skipReason?: string }> => {
    const { commentText, authorName, videoContext, config } = params;
    const lowerText = commentText.toLowerCase();

    const matchedBlock = config.blockedKeywords.find(
      (kw) => kw.trim() && lowerText.includes(kw.trim().toLowerCase())
    );
    if (matchedBlock) {
      return {
        shouldReply: false,
        replyText: '',
        skipReason: `Contém termo bloqueado (${matchedBlock})`,
      };
    }

    if (!process.env.GEMINI_API_KEY) {
      throw new Error('Chave da API Gemini não configurada no servidor.');
    }

    const toneInstructions: Record<BotConfigState['tone'], string> = {
      amigavel: 'Tom caloroso, acolhedor, próximo e humano, como um criador conversando com um seguidor querido.',
      educativo: 'Tom didático, atencioso e especialista, agregando valor prático na resposta.',
      provocativo_engajamento: 'Tom animado e curioso que valida o comentário e faz uma pergunta envolvente para gerar réplicas.',
      direto: 'Tom objetivo, simpático e ágil (máximo 2 frases curtas).',
    };

    const prompt = `Você é o assistente oficial de comunidade do canal "${config.channelTitle || 'do criador'}".
Objetivo principal do canal: atrair novas pessoas, converter inscritos, manter o público fiel e manter a aba de comentários viva e engajada.

Escreva UMA resposta curta e natural em Português (pt-BR) para este comentário:
- Autor do comentário: ${authorName}
- Comentário: "${commentText}"
- Contexto do vídeo: ${videoContext || 'Vídeo publicado no canal'}

Regras obrigatórias:
- ${toneInstructions[config.tone]}
- ${
      config.askFollowUpQuestion
        ? 'Inclua uma pergunta curta e natural no final para incentivar o espectador a responder de volta (aumentando o engajamento nos comentários).'
        : 'Não precisa fazer pergunta de volta.'
    }
- ${
      config.includeSubscribeCta
        ? 'Quando soar natural (especialmente se for alguém novo ou elogiando), convide sutilmente para se inscrever / acompanhar os próximos vídeos, sem parecer robótico.'
        : 'Não force pedido de inscrição.'
    }
- Instruções adicionais do criador: ${config.customInstructions || 'Seja autêntico.'}
- NUNCA mencione que você é um bot ou IA.
- Máximo de 280 caracteres. Retorne APENAS o texto final da resposta, sem aspas.`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    const replyText = (response.text ?? '').trim().replace(/^["']|["']$/g, '');
    if (!replyText) {
      throw new Error('Modelo não retornou texto de resposta.');
    }
    return { shouldReply: true, replyText };
  };

  let isBotCycleRunning = false;

  const executeYouTubeBotCycle = async (
    accessToken: string,
    channelId: string
  ): Promise<{
    checkedCount: number;
    repliedCount: number;
    skippedCount: number;
    tokenExpired: boolean;
    errorMessage?: string;
  }> => {
    if (isBotCycleRunning) {
      return {
        checkedCount: 0,
        repliedCount: 0,
        skippedCount: 0,
        tokenExpired: false,
      };
    }

    isBotCycleRunning = true;
    try {
      const botData = await readBotData();
      const url = new URL(
        'https://www.googleapis.com/youtube/v3/commentThreads'
      );
      url.searchParams.set('part', 'snippet,replies');
      url.searchParams.set('allThreadsRelatedToChannelId', channelId);
      url.searchParams.set('maxResults', '15');
      url.searchParams.set('order', 'time');

      const threadsResp = await fetch(url.toString(), {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(12000),
      });

      if (threadsResp.status === 401) {
        activeYouTubeBotSession = null;
        botData.config.enabled = false;
        botData.logs.unshift({
          id: `log_${Date.now()}`,
          timestamp: new Date().toISOString(),
          commentId: '-',
          authorName: 'Sistema',
          commentText: 'Verificação periódica do canal',
          replyText: '',
          videoId: '-',
          status: 'erro',
          source: 'youtube_bot',
          error:
            'Sessão Google expirada (~1h). Reconecte na aba Bot 24h ou conecte o Webhook 24h ao Make/n8n.',
        });
        await writeBotData(botData);
        return {
          checkedCount: 0,
          repliedCount: 0,
          skippedCount: 0,
          tokenExpired: true,
          errorMessage: 'Sessão Google expirada. Reconecte sua conta.',
        };
      }

      const threadsJson = await threadsResp.json().catch(() => ({}));
      if (!threadsResp.ok) {
        throw new Error(
          threadsJson?.error?.message ||
            `Erro ao ler comentários (HTTP ${threadsResp.status}).`
        );
      }

      const items = Array.isArray(threadsJson?.items) ? threadsJson.items : [];
      let repliedCount = 0;
      let skippedCount = 0;

      for (const thread of items) {
        const snippet = (thread.snippet as Record<string, unknown>) || {};
        const topComment =
          (snippet.topLevelComment as Record<string, unknown>) || {};
        const topId = String(topComment.id || '');
        const topSnippet =
          (topComment.snippet as Record<string, unknown>) || {};
        const authorChannel =
          (topSnippet.authorChannelId as Record<string, unknown>) || {};
        const authorChannelId = authorChannel.value
          ? String(authorChannel.value)
          : '';
        const authorName = String(
          topSnippet.authorDisplayName || 'Espectador'
        );
        const commentText = String(
          topSnippet.textOriginal || topSnippet.textDisplay || ''
        ).trim();
        const videoId = String(snippet.videoId || '');

        if (!topId || !commentText) continue;

        // Skip comments authored by the channel owner themselves
        if (authorChannelId && authorChannelId === channelId) {
          continue;
        }

        // Skip already replied in bot memory OR if owner already replied on YouTube
        if (botData.repliedCommentIds.includes(topId)) {
          continue;
        }
        const repliesObj = (thread.replies as Record<string, unknown>) || {};
        const existingReplies = Array.isArray(repliesObj.comments)
          ? repliesObj.comments
          : [];
        const ownerAlreadyReplied = existingReplies.some(
          (r: Record<string, unknown>) => {
            const rs = (r.snippet as Record<string, unknown>) || {};
            const ra = (rs.authorChannelId as Record<string, unknown>) || {};
            return ra.value === channelId;
          }
        );
        if (ownerAlreadyReplied) {
          botData.repliedCommentIds.push(topId);
          continue;
        }

        try {
          const generated = await generateBotReplyText({
            commentText,
            authorName,
            videoContext: `Vídeo ID ${videoId}`,
            config: botData.config,
          });

          if (!generated.shouldReply) {
            skippedCount += 1;
            botData.repliedCommentIds.push(topId);
            botData.logs.unshift({
              id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
              timestamp: new Date().toISOString(),
              commentId: topId,
              authorName,
              commentText,
              replyText: '',
              videoId,
              status: 'ignorado',
              source: 'youtube_bot',
              error: generated.skipReason,
            });
            continue;
          }

          const postResp = await fetch(
            'https://www.googleapis.com/youtube/v3/comments?part=snippet',
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${accessToken}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                snippet: {
                  parentId: topId,
                  textOriginal: generated.replyText,
                },
              }),
              signal: AbortSignal.timeout(12000),
            }
          );

          const postJson = await postResp.json().catch(() => ({}));
          if (!postResp.ok) {
            throw new Error(
              postJson?.error?.message || `HTTP ${postResp.status}`
            );
          }

          repliedCount += 1;
          botData.repliedCommentIds.push(topId);
          botData.logs.unshift({
            id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            timestamp: new Date().toISOString(),
            commentId: topId,
            authorName,
            commentText,
            replyText: generated.replyText,
            videoId,
            status: 'respondido',
            source: 'youtube_bot',
          });

          // Cap at 5 replies per cycle to stay courteous and avoid rate spikes
          if (repliedCount >= 5) break;
        } catch (err: unknown) {
          botData.logs.unshift({
            id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            timestamp: new Date().toISOString(),
            commentId: topId,
            authorName,
            commentText,
            replyText: '',
            videoId,
            status: 'erro',
            source: 'youtube_bot',
            error:
              err instanceof Error
                ? err.message
                : 'Erro ao responder comentário',
          });
        }
      }

      await writeBotData(botData);
      return {
        checkedCount: items.length,
        repliedCount,
        skippedCount,
        tokenExpired: false,
      };
    } catch (err: unknown) {
      return {
        checkedCount: 0,
        repliedCount: 0,
        skippedCount: 0,
        tokenExpired: false,
        errorMessage:
          err instanceof Error ? err.message : 'Erro no ciclo do bot.',
      };
    } finally {
      isBotCycleRunning = false;
    }
  };

  // Background 24/7 loop while server is alive and session is active
  setInterval(() => {
    if (!activeYouTubeBotSession) return;
    readBotData()
      .then((data) => {
        if (data.config.enabled && activeYouTubeBotSession) {
          return executeYouTubeBotCycle(
            activeYouTubeBotSession.accessToken,
            activeYouTubeBotSession.channelId
          );
        }
      })
      .catch(() => {});
  }, 60_000);

  app.get('/api/comment-bot/state', async (_req, res) => {
    const data = await readBotData();
    res.json({
      config: data.config,
      logs: data.logs,
      serverSessionActive: Boolean(activeYouTubeBotSession),
    });
  });

  app.post('/api/comment-bot/config', async (req, res) => {
    try {
      const data = await readBotData();
      const body = req.body as Partial<BotConfigState>;
      data.config = {
        ...data.config,
        tone: body.tone ?? data.config.tone,
        includeSubscribeCta:
          typeof body.includeSubscribeCta === 'boolean'
            ? body.includeSubscribeCta
            : data.config.includeSubscribeCta,
        askFollowUpQuestion:
          typeof body.askFollowUpQuestion === 'boolean'
            ? body.askFollowUpQuestion
            : data.config.askFollowUpQuestion,
        customInstructions:
          typeof body.customInstructions === 'string'
            ? body.customInstructions.slice(0, 600)
            : data.config.customInstructions,
        blockedKeywords: Array.isArray(body.blockedKeywords)
          ? body.blockedKeywords
              .map((k) => String(k).trim())
              .filter(Boolean)
              .slice(0, 30)
          : data.config.blockedKeywords,
        channelId:
          typeof body.channelId === 'string'
            ? body.channelId
            : data.config.channelId,
        channelTitle:
          typeof body.channelTitle === 'string'
            ? body.channelTitle
            : data.config.channelTitle,
      };
      await writeBotData(data);
      res.json({
        ok: true,
        config: data.config,
        serverSessionActive: Boolean(activeYouTubeBotSession),
      });
    } catch (error: unknown) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'Erro ao salvar configuração do robô.',
      });
    }
  });

  app.post('/api/comment-bot/activate', async (req, res) => {
    try {
      const authHeader = req.headers.authorization || '';
      const token = authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : '';
      const { channelId, channelTitle } = req.body as {
        channelId?: string;
        channelTitle?: string;
      };

      if (!token || !channelId) {
        res.status(400).json({
          error:
            'Conecte seu canal do YouTube antes de ativar o robô automático.',
        });
        return;
      }

      activeYouTubeBotSession = {
        accessToken: token,
        channelId,
        channelTitle: channelTitle || 'Canal Conectado',
      };

      const data = await readBotData();
      data.config.enabled = true;
      data.config.channelId = channelId;
      data.config.channelTitle = channelTitle || data.config.channelTitle;
      await writeBotData(data);

      const cycleResult = await executeYouTubeBotCycle(token, channelId);
      const updated = await readBotData();

      res.json({
        ok: true,
        config: updated.config,
        logs: updated.logs,
        serverSessionActive: Boolean(activeYouTubeBotSession),
        cycleResult,
      });
    } catch (error: unknown) {
      res.status(500).json({
        error:
          error instanceof Error ? error.message : 'Erro ao ativar o robô.',
      });
    }
  });

  app.post('/api/comment-bot/deactivate', async (_req, res) => {
    activeYouTubeBotSession = null;
    const data = await readBotData();
    data.config.enabled = false;
    await writeBotData(data);
    res.json({
      ok: true,
      config: data.config,
      serverSessionActive: false,
    });
  });

  app.post('/api/comment-bot/run-now', async (req, res) => {
    try {
      const authHeader = req.headers.authorization || '';
      const headerToken = authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : '';
      const { channelId, channelTitle } = req.body as {
        channelId?: string;
        channelTitle?: string;
      };

      const token = headerToken || activeYouTubeBotSession?.accessToken || '';
      const targetChannelId =
        channelId || activeYouTubeBotSession?.channelId || '';

      if (!token || !targetChannelId) {
        res.status(401).json({
          error: 'Conecte sua conta Google / YouTube para verificar comentários.',
        });
        return;
      }

      if (headerToken && channelId) {
        activeYouTubeBotSession = {
          accessToken: headerToken,
          channelId,
          channelTitle: channelTitle || 'Canal Conectado',
        };
      }

      const cycleResult = await executeYouTubeBotCycle(token, targetChannelId);
      const updated = await readBotData();

      res.json({
        ok: true,
        config: updated.config,
        logs: updated.logs,
        serverSessionActive: Boolean(activeYouTubeBotSession),
        cycleResult,
      });
    } catch (error: unknown) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'Erro ao executar ciclo de respostas.',
      });
    }
  });

  app.post('/api/comment-bot/generate-preview', async (req, res) => {
    try {
      const { commentText, authorName, videoContext } = req.body as {
        commentText?: string;
        authorName?: string;
        videoContext?: string;
      };
      if (!commentText || !commentText.trim()) {
        res.status(400).json({ error: 'Digite um comentário de teste.' });
        return;
      }
      const data = await readBotData();
      const result = await generateBotReplyText({
        commentText: commentText.trim(),
        authorName: authorName?.trim() || 'Visitante',
        videoContext: videoContext?.trim(),
        config: data.config,
      });
      res.json(result);
    } catch (error: unknown) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'Erro ao gerar resposta de teste.',
      });
    }
  });

  // Permanent 24/7 external webhook endpoint for Make / n8n / Zapier automation
  app.post('/api/comment-bot/webhook-reply', async (req, res) => {
    try {
      const { commentText, authorName, videoTitle, videoId, commentId } =
        req.body as {
          commentText?: string;
          authorName?: string;
          videoTitle?: string;
          videoId?: string;
          commentId?: string;
        };

      if (!commentText || typeof commentText !== 'string') {
        res.status(400).json({ error: 'Campo commentText é obrigatório.' });
        return;
      }

      const data = await readBotData();
      const generated = await generateBotReplyText({
        commentText: commentText.trim(),
        authorName: authorName?.trim() || 'Inscrito',
        videoContext: videoTitle?.trim() || 'Vídeo do canal',
        config: data.config,
      });

      data.logs.unshift({
        id: `wh_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        timestamp: new Date().toISOString(),
        commentId: commentId || `wh_${Date.now()}`,
        authorName: authorName?.trim() || 'Inscrito',
        commentText: commentText.trim(),
        replyText: generated.replyText,
        videoId: videoId || '-',
        status: generated.shouldReply ? 'respondido' : 'ignorado',
        source: 'webhook_bot',
        error: generated.skipReason,
      });
      await writeBotData(data);

      res.json(generated);
    } catch (error: unknown) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'Erro ao gerar resposta via webhook.',
      });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Pulso Studio server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();

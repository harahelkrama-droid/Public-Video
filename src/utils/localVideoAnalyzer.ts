import {
  PlatformId,
  PlatformStrategy,
  QualityCheckItem,
  VideoAnalysisResult,
  VideoMetadata,
} from '../types';
import { PLATFORM_MAP, formatDuration } from '../data/platforms';

interface FrameMetrics {
  avgBrightness: number; // 0..255
  avgContrastStd: number; // 0..128
  avgSaturation: number; // 0..1
  warmthBias: number; // R - B (-255..255)
  earlyMotionDelta: number; // 0..255 diff in first 3s
}

const HOURS_AXIS = [
  '06h',
  '08h',
  '10h',
  '12h',
  '14h',
  '16h',
  '18h',
  '19h',
  '20h',
  '21h',
  '22h',
  '23h',
];

interface PlatformTimingProfile {
  dayOfWeek: string;
  timeRange: string;
  exactPeakTime: string;
  secondaryWindow: string;
  curve: number[];
  fitReason: string;
  timingReason: string;
  boostNote: string;
  defaultTags: string[];
}

const PLATFORM_PROFILES: Record<PlatformId, PlatformTimingProfile> = {
  tiktok: {
    dayOfWeek: 'Terça-feira',
    timeRange: '19:00 – 21:00',
    exactPeakTime: '19:30',
    secondaryWindow: 'Quinta-feira, 12:00 – 13:30',
    curve: [18, 26, 38, 64, 52, 58, 82, 96, 94, 88, 72, 48],
    fitReason:
      'O algoritmo do TikTok prioriza retenção nos primeiros 2 segundos e taxa de conclusão para distribuir em lotes crescentes.',
    timingReason:
      'Entre 19h e 21h há maior volume de sessões contínuas no feed Para Você, acelerando a velocidade inicial de curtidas e comentários.',
    boostNote: 'Publicar às 19:30 favorece o primeiro lote de testes orgânicos na janela noturna.',
    defaultTags: ['fyp', 'foryou', 'dicas', 'conteudo', 'viral'],
  },
  instagram_reels: {
    dayOfWeek: 'Quarta-feira',
    timeRange: '18:30 – 20:30',
    exactPeakTime: '19:00',
    secondaryWindow: 'Sábado, 11:00 – 12:30',
    curve: [20, 32, 46, 68, 56, 62, 86, 95, 90, 78, 58, 36],
    fitReason:
      'Reels recompensa compartilhamentos por mensagem direta (DM), salvamentos e visualizações repetidas.',
    timingReason:
      'No fim da tarde e início da noite o público brasileiro interage mais com conteúdos rápidos e envia mais Reels no Direct.',
    boostNote: 'Janela ideal para maximizar envios via DM e salvamentos na primeira hora.',
    defaultTags: ['reels', 'reelsbrasil', 'dicas', 'criadores', 'viral'],
  },
  youtube_shorts: {
    dayOfWeek: 'Quinta-feira',
    timeRange: '18:00 – 20:30',
    exactPeakTime: '18:45',
    secondaryWindow: 'Domingo, 16:00 – 18:00',
    curve: [16, 25, 36, 58, 54, 66, 92, 97, 89, 80, 65, 44],
    fitReason:
      'YouTube Shorts valoriza taxa de visualização completa acima de 90% e transição limpa que estimule o loop e novos inscritos.',
    timingReason:
      'A audiência de Shorts atinge pico no deslocamento de retorno e início da noite, com alta propensão a clicar em Inscrever-se.',
    boostNote: 'Horário otimizado para capturar o tráfego inicial do feed Shorts e converter inscritos.',
    defaultTags: ['shorts', 'youtubeshorts', 'dicas', 'viral', 'inscrevase'],
  },
  youtube: {
    dayOfWeek: 'Quinta-feira',
    timeRange: '18:00 – 20:00',
    exactPeakTime: '18:15',
    secondaryWindow: 'Domingo, 11:00 – 13:00',
    curve: [14, 22, 34, 48, 52, 68, 94, 91, 86, 76, 58, 38],
    fitReason:
      'No YouTube tradicional, a taxa de clique (CTR) nos primeiros minutos e a retenção média definem o alcance nas recomendações.',
    timingReason:
      'Publicar próximo às 18h permite indexação antes do pico de TV/desktop da noite.',
    boostNote: 'Ajuda o vídeo a acumular impressões na página inicial durante a noite.',
    defaultTags: ['youtube', 'video', 'conteudo', 'tutorial', 'dicas'],
  },
  linkedin: {
    dayOfWeek: 'Terça-feira',
    timeRange: '08:30 – 10:30',
    exactPeakTime: '09:00',
    secondaryWindow: 'Quarta-feira, 12:00 – 13:30',
    curve: [28, 78, 96, 82, 66, 54, 42, 34, 26, 18, 12, 8],
    fitReason:
      'No LinkedIn, vídeos objetivos com legenda visível e aprendizado aplicável geram comentários qualificados.',
    timingReason:
      'O pico de leitura e visualização profissional acontece no início do expediente (08:30–10:30).',
    boostNote: 'Maximiza comentários de profissionais ativos no feed matinal.',
    defaultTags: ['carreira', 'produtividade', 'estrategia', 'negocios', 'aprendizado'],
  },
  x_twitter: {
    dayOfWeek: 'Quarta-feira',
    timeRange: '12:00 – 14:00',
    exactPeakTime: '12:30',
    secondaryWindow: 'Quarta-feira, 20:00 – 21:30',
    curve: [22, 44, 62, 92, 84, 68, 74, 80, 88, 82, 60, 40],
    fitReason:
      'O X prioriza respostas rápidas, republicações e vídeos curtos que gerem debate imediato.',
    timingReason:
      'Horário do almoço concentra picos de atualização da linha do tempo e compartilhamentos rápidos.',
    boostNote: 'Eleva a velocidade de respostas e republicações logo após a postagem.',
    defaultTags: ['video', 'tendencias', 'debate', 'conteudo', 'brasil'],
  },
  kwai: {
    dayOfWeek: 'Sexta-feira',
    timeRange: '19:30 – 21:30',
    exactPeakTime: '20:00',
    secondaryWindow: 'Sábado, 14:00 – 16:00',
    curve: [20, 28, 40, 62, 58, 64, 80, 90, 96, 92, 76, 52],
    fitReason:
      'O Kwai favorece narrativa direta, fácil de entender nos primeiros segundos e apelo popular amplo.',
    timingReason:
      'Sexta à noite apresenta maior tempo médio gasto no aplicativo em todo o Brasil.',
    boostNote: 'Potencializa alcance regional e engajamento em massa.',
    defaultTags: ['kwai', 'kwaibrasil', 'viral', 'video', 'entretenimento'],
  },
  facebook_reels: {
    dayOfWeek: 'Quinta-feira',
    timeRange: '19:00 – 21:00',
    exactPeakTime: '19:45',
    secondaryWindow: 'Domingo, 17:00 – 19:00',
    curve: [22, 34, 48, 66, 60, 64, 82, 93, 91, 78, 56, 34],
    fitReason:
      'Facebook Reels distribui fortemente por compartilhamento em grupos e perfis amigos.',
    timingReason:
      'Entre 19h e 21h o público adulto consome vídeos curtos com alta taxa de compartilhamento.',
    boostNote: 'Amplia a entrega fora da base de seguidores por compartilhamento.',
    defaultTags: ['reels', 'facebookreels', 'video', 'dicas', 'compartilhe'],
  },
};

async function measureVideoFrames(
  videoUrl: string,
  durationSec: number
): Promise<FrameMetrics> {
  const video = document.createElement('video');
  video.src = videoUrl;
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';

  await new Promise<void>((resolve, reject) => {
    video.onloadeddata = () => resolve();
    video.onerror = () => reject(new Error('Não foi possível ler os frames do vídeo.'));
  });

  const safeDuration = Math.max(0.8, video.duration || durationSec || 5);
  const canvas = document.createElement('canvas');
  const sampleW = 160;
  const sampleH = 160;
  canvas.width = sampleW;
  canvas.height = sampleH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  if (!ctx) {
    return {
      avgBrightness: 120,
      avgContrastStd: 48,
      avgSaturation: 0.35,
      warmthBias: 0,
      earlyMotionDelta: 18,
    };
  }

  const timestamps = [
    Math.min(0.2, safeDuration * 0.05),
    Math.min(1.4, safeDuration * 0.15),
    Math.min(2.7, safeDuration * 0.28),
    safeDuration * 0.5,
    safeDuration * 0.78,
  ];

  const frameBuffers: Uint8ClampedArray[] = [];
  let sumBrightness = 0;
  let sumContrastStd = 0;
  let sumSat = 0;
  let sumWarmth = 0;

  for (const ts of timestamps) {
    video.currentTime = Math.min(safeDuration - 0.05, Math.max(0, ts));
    await new Promise<void>((resolve) => {
      const onSeeked = () => {
        video.removeEventListener('seeked', onSeeked);
        resolve();
      };
      video.addEventListener('seeked', onSeeked);
    });

    ctx.drawImage(video, 0, 0, sampleW, sampleH);
    const data = ctx.getImageData(0, 0, sampleW, sampleH).data;
    frameBuffers.push(new Uint8ClampedArray(data));

    const pixelCount = data.length / 4;
    let lumaSum = 0;
    let satSum = 0;
    let rbSum = 0;
    const lumas = new Float32Array(pixelCount);

    for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      lumas[p] = luma;
      lumaSum += luma;
      rbSum += r - b;

      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      satSum += maxC > 0 ? (maxC - minC) / maxC : 0;
    }

    const meanLuma = lumaSum / pixelCount;
    let varSum = 0;
    for (let p = 0; p < pixelCount; p += 1) {
      const diff = lumas[p] - meanLuma;
      varSum += diff * diff;
    }

    sumBrightness += meanLuma;
    sumContrastStd += Math.sqrt(varSum / pixelCount);
    sumSat += satSum / pixelCount;
    sumWarmth += rbSum / pixelCount;
  }

  let earlyMotionDelta = 18;
  if (frameBuffers.length >= 3) {
    const f0 = frameBuffers[0];
    const f2 = frameBuffers[2];
    let diffSum = 0;
    for (let i = 0; i < f0.length; i += 4) {
      diffSum +=
        (Math.abs(f0[i] - f2[i]) +
          Math.abs(f0[i + 1] - f2[i + 1]) +
          Math.abs(f0[i + 2] - f2[i + 2])) /
        3;
    }
    earlyMotionDelta = diffSum / (f0.length / 4);
  }

  const count = timestamps.length;
  return {
    avgBrightness: sumBrightness / count,
    avgContrastStd: sumContrastStd / count,
    avgSaturation: sumSat / count,
    warmthBias: sumWarmth / count,
    earlyMotionDelta,
  };
}

export async function analyzeVideoLocallyInBrowser(params: {
  videoUrl: string;
  videoMeta: VideoMetadata;
  selectedPlatforms: PlatformId[];
  timezone: string;
  creatorGoal: string;
}): Promise<VideoAnalysisResult> {
  const { videoUrl, videoMeta, selectedPlatforms, timezone, creatorGoal } = params;
  const metrics = await measureVideoFrames(videoUrl, videoMeta.durationSec);

  const isVertical = videoMeta.height > videoMeta.width;
  const isHorizontal = videoMeta.width > videoMeta.height;
  const wantsVertical = selectedPlatforms.some(
    (id) => PLATFORM_MAP[id]?.idealRatio === '9:16'
  );
  const wantsHorizontal = selectedPlatforms.every(
    (id) => PLATFORM_MAP[id]?.idealRatio === '16:9'
  );

  let targetAspectRatio: '9:16' | '16:9' | '1:1' | 'original' = 'original';
  let ratioStatus: QualityCheckItem['status'] = 'otimo';
  let ratioObs = `Resolução ${videoMeta.width}x${videoMeta.height} compatível com os destinos selecionados.`;
  let ratioAction = 'Manter enquadramento original.';

  if (wantsVertical && !isVertical && videoMeta.width > 0) {
    targetAspectRatio = '9:16';
    ratioStatus = 'critico';
    ratioObs = `Vídeo em proporção horizontal/quadrada (${videoMeta.width}x${videoMeta.height}) para plataformas verticais 9:16.`;
    ratioAction = 'Aplicar re-enquadramento automático para 9:16.';
  } else if (wantsHorizontal && isVertical && videoMeta.width > 0) {
    targetAspectRatio = '16:9';
    ratioStatus = 'ajuste';
    ratioObs = `Vídeo vertical (${videoMeta.width}x${videoMeta.height}) enviado para plataforma horizontal 16:9.`;
    ratioAction = 'Ajustar proporção de saída para 16:9.';
  }

  // Lighting & Exposure check from actual measured pixel luminance
  let brightnessAdj = 0;
  let lightStatus: QualityCheckItem['status'] = 'otimo';
  let lightObs = `Luminância média medida nos frames em ${Math.round(metrics.avgBrightness)}/255 (equilibrada).`;
  let lightAction = 'Sem ajuste necessário de exposição.';

  if (metrics.avgBrightness < 95) {
    brightnessAdj = Math.min(20, Math.round((112 - metrics.avgBrightness) * 0.45));
    lightStatus = metrics.avgBrightness < 65 ? 'critico' : 'ajuste';
    lightObs = `Cena com iluminação baixa detectada (luminância média ${Math.round(metrics.avgBrightness)}/255).`;
    lightAction = `Elevar brilho em +${brightnessAdj}% para destacar detalhes.`;
  } else if (metrics.avgBrightness > 205) {
    brightnessAdj = -Math.max(8, Math.round((metrics.avgBrightness - 185) * 0.4));
    lightStatus = 'ajuste';
    lightObs = `Exposição alta nos frames amostrados (${Math.round(metrics.avgBrightness)}/255).`;
    lightAction = `Reduzir brilho em ${brightnessAdj}% para recuperar contraste.`;
  }

  // Contrast & Sharpness check
  let contrastAdj = 0;
  let sharpnessAdj = 18;
  let contrastStatus: QualityCheckItem['status'] = 'otimo';
  let contrastObs = `Contraste tonal medido em ${Math.round(metrics.avgContrastStd)} (boa definição).`;
  let contrastAction = 'Manter nitidez padrão.';

  if (metrics.avgContrastStd < 42) {
    contrastAdj = 14;
    sharpnessAdj = 38;
    contrastStatus = 'ajuste';
    contrastObs = `Imagem levemente lavada (desvio tonal ${Math.round(metrics.avgContrastStd)}).`;
    contrastAction = 'Aplicar +14% de contraste e reforço de nitidez.';
  }

  // Color Saturation & Warmth
  let saturationAdj = 0;
  if (metrics.avgSaturation < 0.25) {
    saturationAdj = 14;
  } else if (metrics.avgSaturation > 0.65) {
    saturationAdj = -8;
  }

  let warmthAdj = 0;
  if (metrics.warmthBias < -14) warmthAdj = 6;
  else if (metrics.warmthBias > 24) warmthAdj = -6;

  // Early 0-3s Hook Motion check
  const hookStatus: QualityCheckItem['status'] =
    metrics.earlyMotionDelta < 9 ? 'ajuste' : 'otimo';
  const hookObs =
    metrics.earlyMotionDelta < 9
      ? 'Pouca variação visual detectada nos primeiros 3 segundos — risco de queda de retenção.'
      : 'Boa movimentação visual nos primeiros 3 segundos para segurar atenção no feed.';

  const enhancementNeeded =
    ratioStatus !== 'otimo' ||
    lightStatus !== 'otimo' ||
    contrastStatus !== 'otimo' ||
    saturationAdj !== 0 ||
    hookStatus !== 'otimo';

  const cleanGoal = creatorGoal.trim();
  const baseTitle = cleanGoal
    ? cleanGoal.charAt(0).toUpperCase() + cleanGoal.slice(1)
    : videoMeta.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');

  const hookOverlay = cleanGoal
    ? cleanGoal.slice(0, 42)
    : 'Assista até o final';

  const checks: QualityCheckItem[] = [
    {
      id: 'framing',
      label: 'Enquadramento e Proporção',
      status: ratioStatus,
      observation: ratioObs,
      action: ratioAction,
    },
    {
      id: 'lighting',
      label: 'Exposição e Luminância',
      status: lightStatus,
      observation: lightObs,
      action: lightAction,
    },
    {
      id: 'contrast',
      label: 'Contraste e Nitidez',
      status: contrastStatus,
      observation: contrastObs,
      action: contrastAction,
    },
    {
      id: 'hook',
      label: 'Dinâmica Inicial (0–3s)',
      status: hookStatus,
      observation: hookObs,
      action:
        hookStatus === 'ajuste'
          ? 'Ativar gancho visual no topo durante os primeiros 3 segundos.'
          : 'Abertura com ritmo visual adequado.',
    },
    {
      id: 'duration',
      label: 'Duração e Ritmo',
      status: videoMeta.durationSec > 65 && wantsVertical ? 'ajuste' : 'otimo',
      observation: `Duração de ${formatDuration(videoMeta.durationSec)} (${videoMeta.durationSec.toFixed(0)}s).`,
      action:
        videoMeta.durationSec > 65 && wantsVertical
          ? 'Considere cortar pausas no início ou fim para aumentar a taxa de conclusão.'
          : 'Duração excelente para retenção e looping.',
    },
  ];

  const strategies: PlatformStrategy[] = selectedPlatforms.map((id) => {
    const profile = PLATFORM_PROFILES[id];
    const pInfo = PLATFORM_MAP[id];
    return {
      platformId: id,
      platformName: pInfo.name,
      fitRating:
        ratioStatus === 'critico'
          ? 'Requer Adaptação'
          : lightStatus === 'otimo' && hookStatus === 'otimo'
          ? 'Excelente'
          : 'Bom',
      whyItWorks: profile.fitReason,
      bestPostingWindow: {
        dayOfWeek: profile.dayOfWeek,
        timeRange: profile.timeRange,
        exactPeakTime: profile.exactPeakTime,
        timezone,
        reason: profile.timingReason,
      },
      secondaryWindow: profile.secondaryWindow,
      hourlyEngagementCurve: HOURS_AXIS.map((hourLabel, idx) => ({
        hourLabel,
        engagementIndex: profile.curve[idx] ?? 50,
      })),
      optimizedTitle: baseTitle,
      optimizedCaption: cleanGoal
        ? `${cleanGoal}. Salve este vídeo para aplicar depois e compartilhe com quem precisa ver isso hoje.`
        : `Confira este conteúdo completo (${formatDuration(videoMeta.durationSec)}). Deixe seu comentário e compartilhe!`,
      hashtags: profile.defaultTags,
      expectedBoostNote: profile.boostNote,
    };
  });

  return {
    contentSummary: {
      titleDetected: baseTitle,
      niche: cleanGoal || 'Conteúdo Digital e Criadores',
      targetAudience: 'Público ativo em vídeos curtos e engajamento orgânico',
      language: 'Português (pt-BR)',
      hookTranscription: `Medição de dinâmica inicial nos 3s: variação visual ${Math.round(
        metrics.earlyMotionDelta
      )}`,
      keyTopics: [
        `${videoMeta.width}x${videoMeta.height}`,
        `${formatDuration(videoMeta.durationSec)}`,
        cleanGoal || 'Alcance e Retenção',
      ],
      visualMood: `Luminância ${Math.round(metrics.avgBrightness)}/255 · Saturação ${Math.round(
        metrics.avgSaturation * 100
      )}%`,
      durationEstimateSec: videoMeta.durationSec,
    },
    dialogueAudit: {
      transcriptSummary:
        'Análise automática de fala exige o servidor full-stack. Você pode adicionar correções manuais de nomes ou falas abaixo.',
      pronunciationIssuesFound: false,
      issues: [],
    },
    qualityAudit: {
      enhancementNeeded,
      overallVerdict: enhancementNeeded
        ? 'A medição direta dos frames identificou ajustes recomendados de luz, cor ou gancho para elevar a retenção.'
        : 'A medição técnica dos frames aprovou iluminação, contraste e proporção — melhorias são opcionais.',
      checks,
      recommendedEnhancements: {
        brightness: brightnessAdj,
        contrast: contrastAdj,
        saturation: saturationAdj,
        sharpness: sharpnessAdj,
        warmth: warmthAdj,
        audioGainDb: 2,
        trimStartSec: 0,
        trimEndSec: 0,
        targetAspectRatio,
        recommendedHookOverlay: hookOverlay,
        subtitleCues: [],
        enhancementReason: enhancementNeeded
          ? 'Ajustes calibrados automaticamente com base na luminância, contraste e proporção medidos no vídeo.'
          : 'Parâmetros neutros — você pode personalizar cor, corte ou gancho visual se desejar.',
      },
    },
    platformStrategies: strategies,
  };
}

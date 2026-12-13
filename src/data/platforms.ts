import { PlatformId, PlatformOption } from '../types';

export const PLATFORM_OPTIONS: PlatformOption[] = [
  {
    id: 'tiktok',
    name: 'TikTok',
    shortName: 'TikTok',
    idealRatio: '9:16',
    maxDurationLabel: 'Até 10 min (ideal 15–60s)',
    uploadUrl: 'https://www.tiktok.com/tiktokstudio/upload',
    audienceFocus: 'Descoberta viral rápida, retenção nos primeiros 2s e ritmo dinâmico.',
  },
  {
    id: 'instagram_reels',
    name: 'Instagram Reels',
    shortName: 'Reels',
    idealRatio: '9:16',
    maxDurationLabel: 'Até 90s (ideal 15–45s)',
    uploadUrl: 'https://www.instagram.com/',
    audienceFocus: 'Compartilhamentos via DM, salvamentos e estética visual limpa.',
  },
  {
    id: 'youtube_shorts',
    name: 'YouTube Shorts',
    shortName: 'Shorts',
    idealRatio: '9:16',
    maxDurationLabel: 'Até 3 min (ideal 25–55s)',
    uploadUrl: 'https://studio.youtube.com/',
    audienceFocus: 'Taxa de visualização completa (looping) e clareza na fala.',
  },
  {
    id: 'youtube',
    name: 'YouTube (Longo)',
    shortName: 'YouTube',
    idealRatio: '16:9',
    maxDurationLabel: 'Sem limite prático',
    uploadUrl: 'https://studio.youtube.com/',
    audienceFocus: 'CTR de título/capa, retenção média e profundidade de conteúdo.',
  },
  {
    id: 'linkedin',
    name: 'LinkedIn',
    shortName: 'LinkedIn',
    idealRatio: '1:1',
    maxDurationLabel: 'Até 10 min (ideal 30–90s)',
    uploadUrl: 'https://www.linkedin.com/feed/',
    audienceFocus: 'Autoridade profissional, legendas obrigatórias e insight prático.',
  },
  {
    id: 'x_twitter',
    name: 'X (Twitter)',
    shortName: 'X',
    idealRatio: '16:9',
    maxDurationLabel: 'Até 2m20s',
    uploadUrl: 'https://x.com/compose/post',
    audienceFocus: 'Opinião direta, cortes rápidos e alta taxa de republicação.',
  },
  {
    id: 'kwai',
    name: 'Kwai',
    shortName: 'Kwai',
    idealRatio: '9:16',
    maxDurationLabel: 'Até 5 min (ideal 15–45s)',
    uploadUrl: 'https://www.kwai.com/',
    audienceFocus: 'Narrativa popular direta, alto volume e engajamento regional.',
  },
  {
    id: 'facebook_reels',
    name: 'Facebook Reels',
    shortName: 'Facebook',
    idealRatio: '9:16',
    maxDurationLabel: 'Até 90s',
    uploadUrl: 'https://business.facebook.com/',
    audienceFocus: 'Alcance amplo por compartilhamento e consumo com som/legenda.',
  },
];

export const PLATFORM_MAP: Record<PlatformId, PlatformOption> = PLATFORM_OPTIONS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<PlatformId, PlatformOption>
);

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function suggestDateForDayOfWeek(dayLabel: string): string {
  const normalized = dayLabel
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const dayMap: Array<[string, number]> = [
    ['domingo', 0],
    ['segunda', 1],
    ['terca', 2],
    ['quarta', 3],
    ['quinta', 4],
    ['sexta', 5],
    ['sabado', 6],
  ];

  const now = new Date();
  if (normalized.includes('hoje')) {
    return now.toISOString().slice(0, 10);
  }

  const matched = dayMap.find(([key]) => normalized.includes(key));
  if (!matched) {
    const tomorrow = new Date(now);
    tomorrow.setDate(now.getDate() + 1);
    return tomorrow.toISOString().slice(0, 10);
  }

  const targetDay = matched[1];
  const currentDay = now.getDay();
  let diff = (targetDay - currentDay + 7) % 7;
  if (diff === 0) diff = 7;
  const targetDate = new Date(now);
  targetDate.setDate(now.getDate() + diff);
  return targetDate.toISOString().slice(0, 10);
}

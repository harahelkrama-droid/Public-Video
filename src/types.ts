export type PlatformId =
  | 'tiktok'
  | 'instagram_reels'
  | 'youtube_shorts'
  | 'youtube'
  | 'linkedin'
  | 'x_twitter'
  | 'kwai'
  | 'facebook_reels';

export type TtsVoiceName = 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';

export interface PlatformOption {
  id: PlatformId;
  name: string;
  shortName: string;
  idealRatio: '9:16' | '16:9' | '1:1';
  maxDurationLabel: string;
  uploadUrl: string;
  audienceFocus: string;
}

export interface QualityCheckItem {
  id: string;
  label: string;
  status: 'otimo' | 'ajuste' | 'critico';
  observation: string;
  action: string;
}

export interface SubtitleCue {
  startSec: number;
  endSec: number;
  text: string;
}

export interface DialogueIssue {
  id: string;
  startSec: number;
  endSec: number;
  spokenText: string;
  correctedText: string;
  reason: string;
  severity: 'ajuste' | 'critico';
}

export interface DialogueRepairPatch {
  id: string;
  enabled: boolean;
  startSec: number;
  endSec: number;
  spokenText: string;
  correctedText: string;
  reason: string;
  voice: TtsVoiceName;
  audioBase64Wav?: string;
  isGenerating?: boolean;
  error?: string;
}

export interface EnhancementSettings {
  brightness: number; // -30 to +30
  contrast: number; // -20 to +40
  saturation: number; // -20 to +40
  sharpness: number; // 0 to 100
  warmth: number; // -20 to +20
  audioGainDb: number; // -6 to +12
  trimStartSec: number;
  trimEndSec: number;
  targetAspectRatio: '9:16' | '16:9' | '1:1' | 'original';
  recommendedHookOverlay: string;
  enableHookOverlay: boolean;
  enableSubtitles: boolean;
  subtitleCues: SubtitleCue[];
  dialogueRepairs: DialogueRepairPatch[];
  enhancementReason: string;
}

export interface HourlyEngagementPoint {
  hourLabel: string;
  engagementIndex: number;
}

export interface PlatformStrategy {
  platformId: PlatformId;
  platformName: string;
  fitRating: 'Excelente' | 'Bom' | 'Requer Adaptação';
  whyItWorks: string;
  bestPostingWindow: {
    dayOfWeek: string;
    timeRange: string;
    exactPeakTime: string;
    timezone: string;
    reason: string;
  };
  secondaryWindow: string;
  hourlyEngagementCurve: HourlyEngagementPoint[];
  optimizedTitle: string;
  optimizedCaption: string;
  hashtags: string[];
  expectedBoostNote: string;
}

export interface VideoAnalysisResult {
  contentSummary: {
    titleDetected: string;
    niche: string;
    targetAudience: string;
    language: string;
    hookTranscription: string;
    keyTopics: string[];
    visualMood: string;
    durationEstimateSec: number;
  };
  dialogueAudit?: {
    transcriptSummary: string;
    pronunciationIssuesFound: boolean;
    issues: DialogueIssue[];
  };
  qualityAudit: {
    enhancementNeeded: boolean;
    overallVerdict: string;
    checks: QualityCheckItem[];
    recommendedEnhancements: Omit<
      EnhancementSettings,
      'enableHookOverlay' | 'enableSubtitles' | 'dialogueRepairs'
    >;
  };
  platformStrategies: PlatformStrategy[];
}

export interface YouTubeChannelInfo {
  id: string;
  title: string;
  thumbnailUrl?: string;
  subscriberCount?: string;
}

export interface ScheduledPostItem {
  id: string;
  createdAt: string;
  videoFileName: string;
  enhancedApplied: boolean;
  niche: string;
  platformId: PlatformId;
  platformName: string;
  scheduledDateLabel: string;
  scheduledTime: string;
  timezone: string;
  title: string;
  caption: string;
  hashtags: string[];
  status:
    | 'agendado'
    | 'agendado_youtube'
    | 'publicado_youtube'
    | 'agendado_servidor'
    | 'enviado_webhook'
    | 'publicado_manual';
  youtubeVideoId?: string;
  youtubeUrl?: string;
  webhookDispatched?: boolean;
}

export interface VideoMetadata {
  name: string;
  sizeBytes: number;
  mimeType: string;
  durationSec: number;
  width: number;
  height: number;
}

export type BotTone =
  | 'amigavel'
  | 'educativo'
  | 'provocativo_engajamento'
  | 'direto';

export interface CommentBotConfig {
  enabled: boolean;
  channelId: string;
  channelTitle: string;
  tone: BotTone;
  includeSubscribeCta: boolean;
  askFollowUpQuestion: boolean;
  customInstructions: string;
  blockedKeywords: string[];
  checkIntervalSec: number;
}

export interface CommentBotLogEntry {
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

export interface YouTubeCommentThreadItem {
  threadId: string;
  topLevelCommentId: string;
  videoId: string;
  authorName: string;
  authorChannelId?: string;
  textDisplay: string;
  publishedAt: string;
  likeCount: number;
  totalReplyCount: number;
  hasChannelOwnerReply: boolean;
}


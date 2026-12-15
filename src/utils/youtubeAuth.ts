import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { YouTubeChannelInfo, YouTubeCommentThreadItem } from '../types';

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

const YOUTUBE_SCOPES = [
  'https://www.googleapis.com/auth/youtube.upload',
  'https://www.googleapis.com/auth/youtube.readonly',
  'https://www.googleapis.com/auth/youtube.force-ssl',
];

const provider = new GoogleAuthProvider();
for (const scope of YOUTUBE_SCOPES) {
  provider.addScope(scope);
}

// In-memory cache only (never localStorage/sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;

export function initYouTubeAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onSignedOut?: () => void
) {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user && cachedAccessToken) {
      onAuthSuccess?.(user, cachedAccessToken);
    } else if (!isSigningIn) {
      if (!user) cachedAccessToken = null;
      onSignedOut?.();
    }
  });
}

export async function signInWithYouTube(): Promise<{
  user: User;
  accessToken: string;
}> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error(
        'Não foi possível obter a permissão de acesso ao YouTube. Tente novamente.'
      );
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === 'auth/unauthorized-domain') {
      const host =
        typeof window !== 'undefined' ? window.location.hostname : 'este domínio';
      throw new Error(
        `O domínio "${host}" não está autorizado no Firebase Auth. Adicione "${host}" em Firebase Console > Authentication > Settings > Authorized domains (projeto ${firebaseConfig.projectId}) ou acesse pelo link publicado do servidor.`
      );
    }
    if (code === 'auth/popup-blocked') {
      throw new Error(
        'O navegador bloqueou a janela de login do Google. Libere os pop-ups para este site e tente novamente.'
      );
    }
    throw err;
  } finally {
    isSigningIn = false;
  }
}

export function getCachedYouTubeToken(): string | null {
  return cachedAccessToken;
}

export async function signOutYouTube(): Promise<void> {
  cachedAccessToken = null;
  await auth.signOut();
}

export async function fetchConnectedYouTubeChannel(
  accessToken: string
): Promise<YouTubeChannelInfo | null> {
  const res = await fetch(
    'https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true',
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (res.status === 401) {
    cachedAccessToken = null;
    throw new Error('Sessão expirada. Conecte sua conta novamente.');
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      data?.error?.message || 'Não foi possível consultar o canal do YouTube.'
    );
  }

  const channel = data?.items?.[0];
  if (!channel) return null;

  return {
    id: channel.id,
    title: channel.snippet?.title || 'Canal do YouTube',
    thumbnailUrl: channel.snippet?.thumbnails?.default?.url,
    subscriberCount: channel.statistics?.subscriberCount,
  };
}

export async function uploadVideoToYouTubeScheduled(params: {
  accessToken: string;
  videoBlob: Blob;
  title: string;
  description: string;
  tags: string[];
  publishAtIso: string | null; // null = publish immediately as public
  onProgress: (percent: number) => void;
}): Promise<{ videoId: string; videoUrl: string; scheduledAt: string | null }> {
  const {
    accessToken,
    videoBlob,
    title,
    description,
    tags,
    publishAtIso,
    onProgress,
  } = params;

  const cleanTitle = title.trim().slice(0, 100) || 'Novo vídeo';
  const cleanTags = tags
    .map((t) => t.replace(/^#/, '').trim())
    .filter(Boolean)
    .slice(0, 15);

  const isFutureSchedule =
    Boolean(publishAtIso) && new Date(publishAtIso!).getTime() > Date.now() + 60_000;

  const metadata = {
    snippet: {
      title: cleanTitle,
      description: description.trim().slice(0, 4900),
      tags: cleanTags,
      categoryId: '22',
    },
    status: isFutureSchedule
      ? {
          privacyStatus: 'private',
          publishAt: publishAtIso,
          selfDeclaredMadeForKids: false,
        }
      : {
          privacyStatus: 'public',
          selfDeclaredMadeForKids: false,
        },
  };

  // Step 1: Initiate YouTube Resumable Upload session
  const initResp = await fetch(
    'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Length': String(videoBlob.size),
        'X-Upload-Content-Type': videoBlob.type || 'video/mp4',
      },
      body: JSON.stringify(metadata),
    }
  );

  if (initResp.status === 401) {
    cachedAccessToken = null;
    throw new Error('Sessão do YouTube expirada. Reconecte sua conta Google.');
  }

  if (!initResp.ok) {
    const errBody = await initResp.json().catch(() => ({}));
    throw new Error(
      errBody?.error?.message ||
        `Falha ao iniciar envio para o YouTube (HTTP ${initResp.status}).`
    );
  }

  const uploadLocation = initResp.headers.get('Location');
  if (!uploadLocation) {
    throw new Error('O YouTube não retornou a URL de envio resumable.');
  }

  // Step 2: Upload video bytes with progress reporting via XMLHttpRequest
  const uploaded = await new Promise<{ id: string }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadLocation, true);
    xhr.setRequestHeader('Content-Type', videoBlob.type || 'video/mp4');

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && evt.total > 0) {
        onProgress(Math.min(99, Math.round((evt.loaded / evt.total) * 100)));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const json = JSON.parse(xhr.responseText);
          onProgress(100);
          resolve({ id: json.id });
        } catch {
          reject(new Error('Resposta inesperada após upload no YouTube.'));
        }
      } else {
        let errMessage = `Erro no upload do vídeo (HTTP ${xhr.status}).`;
        try {
          const parsed = JSON.parse(xhr.responseText);
          if (parsed?.error?.message) errMessage = parsed.error.message;
        } catch {
          // ignore
        }
        reject(new Error(errMessage));
      }
    };

    xhr.onerror = () => {
      reject(new Error('Erro de rede ao enviar o vídeo para o YouTube.'));
    };

    xhr.send(videoBlob);
  });

  return {
    videoId: uploaded.id,
    videoUrl: `https://www.youtube.com/watch?v=${uploaded.id}`,
    scheduledAt: isFutureSchedule ? publishAtIso : null,
  };
}

export async function fetchChannelCommentThreads(
  accessToken: string,
  channelId: string
): Promise<YouTubeCommentThreadItem[]> {
  const url = new URL('https://www.googleapis.com/youtube/v3/commentThreads');
  url.searchParams.set('part', 'snippet,replies');
  url.searchParams.set('allThreadsRelatedToChannelId', channelId);
  url.searchParams.set('maxResults', '20');
  url.searchParams.set('order', 'time');

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (res.status === 401) {
    cachedAccessToken = null;
    throw new Error('Sessão expirada. Conecte sua conta Google novamente.');
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      data?.error?.message || 'Não foi possível carregar os comentários do canal.'
    );
  }

  const items = Array.isArray(data?.items) ? data.items : [];
  return items.map((thread: Record<string, unknown>) => {
    const snippet = (thread.snippet as Record<string, unknown>) || {};
    const topComment = (snippet.topLevelComment as Record<string, unknown>) || {};
    const topSnippet = (topComment.snippet as Record<string, unknown>) || {};
    const authorChannel =
      (topSnippet.authorChannelId as Record<string, unknown>) || {};
    const repliesObj = (thread.replies as Record<string, unknown>) || {};
    const replies = Array.isArray(repliesObj.comments)
      ? repliesObj.comments
      : [];

    const hasOwnerReply = replies.some((r: Record<string, unknown>) => {
      const rSnip = (r.snippet as Record<string, unknown>) || {};
      const rAuth = (rSnip.authorChannelId as Record<string, unknown>) || {};
      return rAuth.value === channelId;
    });

    return {
      threadId: String(thread.id || ''),
      topLevelCommentId: String(topComment.id || ''),
      videoId: String(snippet.videoId || ''),
      authorName: String(topSnippet.authorDisplayName || 'Inscrito'),
      authorChannelId: authorChannel.value
        ? String(authorChannel.value)
        : undefined,
      textDisplay: String(topSnippet.textOriginal || topSnippet.textDisplay || ''),
      publishedAt: String(topSnippet.publishedAt || ''),
      likeCount: Number(topSnippet.likeCount) || 0,
      totalReplyCount: Number(snippet.totalReplyCount) || 0,
      hasChannelOwnerReply: hasOwnerReply,
    };
  });
}

export async function postYouTubeCommentReply(
  accessToken: string,
  parentId: string,
  replyText: string
): Promise<{ id: string }> {
  const res = await fetch(
    'https://www.googleapis.com/youtube/v3/comments?part=snippet',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        snippet: {
          parentId,
          textOriginal: replyText.trim(),
        },
      }),
    }
  );

  if (res.status === 401) {
    cachedAccessToken = null;
    throw new Error('Sessão expirada. Reconecte sua conta Google.');
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      data?.error?.message || 'Não foi possível enviar a resposta ao comentário.'
    );
  }
  return { id: String(data.id || '') };
}

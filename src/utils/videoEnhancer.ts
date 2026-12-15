import { EnhancementSettings } from '../types';

export function getOutputDimensions(
  sourceWidth: number,
  sourceHeight: number,
  targetAspectRatio: EnhancementSettings['targetAspectRatio']
): { width: number; height: number } {
  const safeW = sourceWidth > 0 ? sourceWidth : 720;
  const safeH = sourceHeight > 0 ? sourceHeight : 1280;

  if (targetAspectRatio === '9:16') {
    return { width: 720, height: 1280 };
  }
  if (targetAspectRatio === '16:9') {
    return { width: 1280, height: 720 };
  }
  if (targetAspectRatio === '1:1') {
    return { width: 1080, height: 1080 };
  }

  // Keep original aspect ratio capped at 1280px max dimension for smooth real-time encoding
  const scale = Math.min(1, 1280 / Math.max(safeW, safeH));
  const w = Math.max(2, Math.round((safeW * scale) / 2) * 2);
  const h = Math.max(2, Math.round((safeH * scale) / 2) * 2);
  return { width: w, height: h };
}

export function drawEnhancedFrame(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  canvasWidth: number,
  canvasHeight: number,
  settings: EnhancementSettings,
  currentTimeSec: number,
  applyEnhancements: boolean
): void {
  const vw = video.videoWidth || canvasWidth;
  const vh = video.videoHeight || canvasHeight;

  ctx.save();
  ctx.fillStyle = '#090d14';
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  if (applyEnhancements) {
    const brightnessPct = 100 + settings.brightness;
    const contrastPct = 100 + settings.contrast + settings.sharpness * 0.12;
    const saturatePct = 100 + settings.saturation;
    const sepiaPct = settings.warmth > 0 ? settings.warmth * 0.9 : 0;
    const hueRotateDeg = settings.warmth < 0 ? settings.warmth * 0.6 : 0;
    ctx.filter = `brightness(${brightnessPct}%) contrast(${contrastPct}%) saturate(${saturatePct}%) sepia(${sepiaPct}%) hue-rotate(${hueRotateDeg}deg)`;
  } else {
    ctx.filter = 'none';
  }

  // Cover-crop cleanly into output frame
  const sourceRatio = vw / vh;
  const targetRatio = canvasWidth / canvasHeight;

  let sx = 0;
  let sy = 0;
  let sw = vw;
  let sh = vh;

  if (sourceRatio > targetRatio) {
    sw = vh * targetRatio;
    sx = (vw - sw) / 2;
  } else if (sourceRatio < targetRatio) {
    sh = vw / targetRatio;
    sy = (vh - sh) / 2;
  }

  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, canvasWidth, canvasHeight);
  ctx.filter = 'none';

  // Subtle edge contrast vignette when sharpness/enhancement is applied
  if (applyEnhancements && settings.sharpness > 20) {
    const grad = ctx.createRadialGradient(
      canvasWidth / 2,
      canvasHeight / 2,
      Math.min(canvasWidth, canvasHeight) * 0.35,
      canvasWidth / 2,
      canvasHeight / 2,
      Math.max(canvasWidth, canvasHeight) * 0.72
    );
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.22)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
  }

  // Hook overlay during the critical 0-3s window
  if (
    applyEnhancements &&
    settings.enableHookOverlay &&
    settings.recommendedHookOverlay.trim() &&
    currentTimeSec <= settings.trimStartSec + 3.2
  ) {
    const text = settings.recommendedHookOverlay.trim();
    const fontSize = Math.max(18, Math.round(canvasWidth * 0.042));
    ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const maxTextWidth = canvasWidth * 0.82;
    const words = text.split(' ');
    const lines: string[] = [];
    let currentLine = '';

    for (const word of words) {
      const testLine = currentLine ? `${currentLine} ${word}` : word;
      if (ctx.measureText(testLine).width > maxTextWidth && currentLine) {
        lines.push(currentLine);
        currentLine = word;
      } else {
        currentLine = testLine;
      }
    }
    if (currentLine) lines.push(currentLine);

    const lineHeight = fontSize * 1.28;
    const boxHeight = lines.length * lineHeight + 26;
    const boxWidth = Math.min(
      canvasWidth * 0.88,
      Math.max(...lines.map((l) => ctx.measureText(l).width)) + 44
    );
    const boxX = (canvasWidth - boxWidth) / 2;
    const boxY = Math.round(canvasHeight * 0.12);

    ctx.fillStyle = 'rgba(11, 15, 23, 0.84)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxWidth, boxHeight, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    lines.forEach((line, idx) => {
      const y = boxY + 13 + lineHeight * (idx + 0.5);
      ctx.fillText(line, canvasWidth / 2, y);
    });
  }

  // Burned-in synchronized subtitles (prioritizes repaired dialogue text if active)
  if (applyEnhancements) {
    const activeRepair = settings.dialogueRepairs?.find(
      (r) =>
        r.enabled &&
        r.correctedText.trim() &&
        currentTimeSec >= r.startSec &&
        currentTimeSec <= r.endSec
    );
    const activeCue = settings.enableSubtitles
      ? settings.subtitleCues.find(
          (c) => currentTimeSec >= c.startSec && currentTimeSec <= c.endSec
        )
      : undefined;

    const subText = activeRepair?.correctedText.trim() || activeCue?.text.trim() || '';
    if (subText) {
      const fontSize = Math.max(16, Math.round(canvasWidth * 0.036));
      ctx.font = `700 ${fontSize}px "DM Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const maxSubWidth = canvasWidth * 0.84;
      const words = subText.split(' ');
      const lines: string[] = [];
      let line = '';
      for (const word of words) {
        const test = line ? `${line} ${word}` : word;
        if (ctx.measureText(test).width > maxSubWidth && line) {
          lines.push(line);
          line = word;
        } else {
          line = test;
        }
      }
      if (line) lines.push(line);

      const lineHeight = fontSize * 1.3;
      const boxHeight = lines.length * lineHeight + 20;
      const boxWidth = Math.min(
        canvasWidth * 0.9,
        Math.max(...lines.map((l) => ctx.measureText(l).width)) + 36
      );
      const boxX = (canvasWidth - boxWidth) / 2;
      const boxY = canvasHeight - boxHeight - Math.round(canvasHeight * 0.11);

      ctx.fillStyle = 'rgba(0, 0, 0, 0.78)';
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxWidth, boxHeight, 8);
      ctx.fill();

      ctx.fillStyle = '#F8FAFC';
      lines.forEach((l, idx) => {
        ctx.fillText(l, canvasWidth / 2, boxY + 10 + lineHeight * (idx + 0.5));
      });
    }
  }

  ctx.restore();
}

export async function renderEnhancedVideo(params: {
  sourceUrl: string;
  sourceWidth: number;
  sourceHeight: number;
  durationSec: number;
  settings: EnhancementSettings;
  onProgress: (percent: number) => void;
}): Promise<{ blob: Blob; url: string; mimeType: string; fileNameSuffix: string }> {
  const { sourceUrl, sourceWidth, sourceHeight, durationSec, settings, onProgress } = params;

  const { width, height } = getOutputDimensions(
    sourceWidth,
    sourceHeight,
    settings.targetAspectRatio
  );

  const video = document.createElement('video');
  video.src = sourceUrl;
  video.crossOrigin = 'anonymous';
  video.playsInline = true;
  video.preload = 'auto';

  await new Promise<void>((resolve, reject) => {
    video.onloadedmetadata = () => resolve();
    video.onerror = () => reject(new Error('Erro ao carregar vídeo para renderização.'));
  });

  const effectiveDuration = Math.max(0.5, video.duration || durationSec);
  const startTime = Math.min(Math.max(0, settings.trimStartSec), Math.max(0, effectiveDuration - 0.5));
  const endTime = Math.max(
    startTime + 0.5,
    effectiveDuration - Math.max(0, settings.trimEndSec)
  );
  const renderLength = endTime - startTime;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Falha ao inicializar canvas de renderização.');

  // Route audio through Web Audio API GainNode for loudness normalization & dialogue ducking
  const audioCtx = new AudioContext();
  const sourceNode = audioCtx.createMediaElementSource(video);
  const gainNode = audioCtx.createGain();
  const linearGain = Math.min(4, Math.max(0.25, Math.pow(10, settings.audioGainDb / 20)));
  gainNode.gain.value = linearGain;
  const dest = audioCtx.createMediaStreamDestination();
  sourceNode.connect(gainNode);
  gainNode.connect(dest);

  // Decode any enabled dialogue pronunciation repair WAV clips
  interface DecodedRepair {
    id: string;
    startSec: number;
    endSec: number;
    buffer: AudioBuffer;
    playbackRate: number;
  }
  const decodedRepairs: DecodedRepair[] = [];
  for (const patch of settings.dialogueRepairs || []) {
    if (!patch.enabled || !patch.audioBase64Wav) continue;
    try {
      const binary = atob(patch.audioBase64Wav);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      const buffer = await audioCtx.decodeAudioData(bytes.buffer.slice(0));
      const slotLen = Math.max(0.4, patch.endSec - patch.startSec);
      const rate =
        buffer.duration > slotLen
          ? Math.min(1.25, buffer.duration / slotLen)
          : 1.0;
      const effectiveEnd = Math.max(patch.endSec, patch.startSec + buffer.duration / rate);
      decodedRepairs.push({
        id: patch.id,
        startSec: patch.startSec,
        endSec: effectiveEnd,
        buffer,
        playbackRate: rate,
      });
    } catch {
      // Skip malformed WAV
    }
  }
  const triggeredRepairIds = new Set<string>();

  const canvasStream = canvas.captureStream(30);
  const combinedStream = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...dest.stream.getAudioTracks(),
  ]);

  const preferredTypes = [
    'video/mp4;codecs=avc1,mp4a',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  const selectedMime =
    preferredTypes.find((type) => MediaRecorder.isTypeSupported(type)) || 'video/webm';

  const recorder = new MediaRecorder(combinedStream, {
    mimeType: selectedMime,
    videoBitsPerSecond: 3_500_000,
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  video.currentTime = startTime;
  await new Promise<void>((resolve) => {
    video.onseeked = () => resolve();
  });

  return new Promise((resolve, reject) => {
    let rafId = 0;
    let stopped = false;

    const cleanup = () => {
      if (rafId) cancelAnimationFrame(rafId);
      video.pause();
      audioCtx.close().catch(() => {});
    };

    recorder.onerror = () => {
      if (stopped) return;
      stopped = true;
      cleanup();
      reject(new Error('Falha durante a exportação do vídeo aprimorado.'));
    };

    recorder.onstop = () => {
      cleanup();
      const outputMime = selectedMime.includes('mp4') ? 'video/mp4' : 'video/webm';
      const ext = outputMime === 'video/mp4' ? 'mp4' : 'webm';
      const blob = new Blob(chunks, { type: outputMime });
      const url = URL.createObjectURL(blob);
      onProgress(100);
      resolve({
        blob,
        url,
        mimeType: outputMime,
        fileNameSuffix: `melhorado.${ext}`,
      });
    };

    recorder.start(120);
    video.play().catch((err) => {
      stopped = true;
      cleanup();
      reject(err);
    });

    const tick = () => {
      if (stopped) return;
      const t = video.currentTime;
      drawEnhancedFrame(ctx, video, width, height, settings, t, true);

      // Duck original audio & play corrected TTS dialogue during repaired segments
      let isDucking = false;
      for (const rep of decodedRepairs) {
        if (t >= rep.startSec && t <= rep.endSec) {
          isDucking = true;
          if (!triggeredRepairIds.has(rep.id)) {
            triggeredRepairIds.add(rep.id);
            const bufSrc = audioCtx.createBufferSource();
            bufSrc.buffer = rep.buffer;
            bufSrc.playbackRate.value = rep.playbackRate;
            const repGain = audioCtx.createGain();
            repGain.gain.value = Math.max(1.0, linearGain);
            bufSrc.connect(repGain);
            repGain.connect(dest);
            bufSrc.start();
          }
        }
      }
      gainNode.gain.setTargetAtTime(
        isDucking ? 0.03 : linearGain,
        audioCtx.currentTime,
        0.02
      );

      const pct = Math.min(99, Math.max(0, Math.round(((t - startTime) / renderLength) * 100)));
      onProgress(pct);

      if (t >= endTime || video.ended) {
        stopped = true;
        recorder.stop();
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
  });
}

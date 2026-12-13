export async function generateSampleCreatorVideo(): Promise<File> {
  const width = 720;
  const height = 1280;
  const durationMs = 4500;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Contexto 2D indisponível para gerar vídeo de teste.');
  }

  const audioCtx = new AudioContext();
  const dest = audioCtx.createMediaStreamDestination();
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(220, audioCtx.currentTime);
  osc.frequency.exponentialRampToValueAtTime(330, audioCtx.currentTime + 1.5);
  osc.frequency.exponentialRampToValueAtTime(261.63, audioCtx.currentTime + 3.0);
  gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 4.3);
  osc.connect(gain);
  gain.connect(dest);
  osc.start();

  const canvasStream = canvas.captureStream(30);
  const combinedStream = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...dest.stream.getAudioTracks(),
  ]);

  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
    ? 'video/webm;codecs=vp8,opus'
    : 'video/webm';

  const recorder = new MediaRecorder(combinedStream, {
    mimeType,
    videoBitsPerSecond: 1_800_000,
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  return new Promise((resolve, reject) => {
    recorder.onerror = () => {
      audioCtx.close().catch(() => {});
      reject(new Error('Falha ao gravar vídeo de demonstração.'));
    };

    recorder.onstop = () => {
      osc.stop();
      audioCtx.close().catch(() => {});
      const blob = new Blob(chunks, { type: 'video/webm' });
      const file = new File([blob], 'exemplo_dica_produtividade.webm', {
        type: 'video/webm',
      });
      resolve(file);
    };

    recorder.start(100);
    const startTime = performance.now();

    const drawFrame = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);

      // Slightly underexposed warm studio scene so AI analysis detects real improvement opportunities
      const grad = ctx.createLinearGradient(0, 0, width, height);
      grad.addColorStop(0, '#141923');
      grad.addColorStop(1, '#1e2430');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // Animated motion card
      const cardY = 360 + Math.sin(progress * Math.PI * 2) * 14;
      ctx.fillStyle = '#242c3b';
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(72, cardY, width - 144, 500, 20);
      ctx.fill();
      ctx.stroke();

      // Desk / workspace illustration inside frame
      ctx.fillStyle = '#3b82f6';
      ctx.fillRect(120, cardY + 70, (width - 240) * progress, 10);

      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 42px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('3 hábitos para dobrar', width / 2, cardY + 170);
      ctx.fillText('seu foco no trabalho', width / 2, cardY + 225);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '28px sans-serif';
      if (progress < 0.35) {
        ctx.fillText('1. Bloqueie 90 min sem notificações', width / 2, cardY + 320);
      } else if (progress < 0.7) {
        ctx.fillText('2. Liste 3 prioridades antes das 9h', width / 2, cardY + 320);
      } else {
        ctx.fillText('3. Revise sua energia no fim do dia', width / 2, cardY + 320);
      }

      ctx.fillStyle = '#64748b';
      ctx.font = '22px monospace';
      ctx.fillText(`${(elapsed / 1000).toFixed(1)}s / 4.5s`, width / 2, height - 120);

      if (elapsed < durationMs) {
        requestAnimationFrame(drawFrame);
      } else {
        recorder.stop();
      }
    };

    requestAnimationFrame(drawFrame);
  });
}

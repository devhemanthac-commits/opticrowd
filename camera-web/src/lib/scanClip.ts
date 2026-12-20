import { ArucoDetector4x4_50 } from '../../../Core/src/spatial/arucoDetector.ts';
import { OpticalStabilizer } from '../../../Core/src/spatial/optical.ts';
import type { ArUcoDetection } from '../../../Core/src/contracts/types.ts';

// On a private HTTP network the browser may only offer the system camera
// through a file input. Process real, distinct video frames entirely on-device.
export async function scanClip(file: File) {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  function until(event: 'loadedmetadata' | 'seeked') {
    return new Promise<void>((ok, fail) => {
      const cleanup = () => {
        clearTimeout(timeout);
        video.removeEventListener(event, done);
        video.removeEventListener('error', error);
      };
      const done = () => { cleanup(); ok(); };
      const error = () => { cleanup(); fail(new Error('Cannot read this clip. Record a short MP4 with the rear camera.')); };
      const timeout = setTimeout(error, 8000);
      video.addEventListener(event, done);
      video.addEventListener('error', error);
    });
  }
  const url = URL.createObjectURL(file);
  try {
    const metadata = until('loadedmetadata');
    video.src = url;
    await metadata;
    if (!Number.isFinite(video.duration) || video.duration < 0.6 || video.duration > 30) {
      throw new Error('Record a steady 2-3 second clip of all the markers.');
    }
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
    const w = canvas.width = Math.round(video.videoWidth * scale);
    const h = canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Camera image processing unavailable.');
    const detector = new ArucoDetector4x4_50();
    const stabilizer = new OpticalStabilizer();
    let best: readonly ArUcoDetection[] = [];
    for (let n = 1; n <= 7; n++) {
      const seeked = until('seeked');
      video.currentTime = video.duration * n / 8;
      await seeked;
      ctx.drawImage(video, 0, 0, w, h);
      const { detections } = detector.detectRGBA(ctx.getImageData(0, 0, w, h).data, w, h,
        { minAreaRatio: 0.0005, maxHammingDistance: 1 });
      const result = stabilizer.ingestFrame(detections.filter(d => d.markerId >= 4), true);
      if (result.duplicateMarkerIds.length) throw new Error('Two screens show the same marker. Rejoin and retry.');
      if (result.stabilized.length >= best.length) best = result.stabilized;
    }
    if (!best.length) throw new Error('No stable markers. Fill the frame with the marker screens and hold still.');
    return { detections: best, w, h };
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

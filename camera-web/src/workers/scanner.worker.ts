// Dedicated Web Worker running genuine DICT_4X4_50 ArUco detection + temporal stabilization.
// Processes one frame at a time; main thread drops stale frames while busy.

import { ArucoDetector4x4_50 } from '../../../Core/src/spatial/arucoDetector.ts';
import { OpticalStabilizer } from '../../../Core/src/spatial/optical.ts';
import type { ArUcoDetection } from '../../../Core/src/contracts/types.ts';

export interface WorkerScanRequest {
  readonly type: 'scan';
  readonly buffer: ArrayBuffer;
  readonly width: number;
  readonly height: number;
  readonly minFrames: number;
  readonly forceSnapshot: boolean;
}

export interface WorkerResetRequest {
  readonly type: 'reset';
}

export type WorkerRequest = WorkerScanRequest | WorkerResetRequest;

export interface WorkerScanResponse {
  readonly type: 'result';
  readonly raw: readonly ArUcoDetection[];
  readonly stabilized: readonly ArUcoDetection[];
  readonly duplicateMarkerIds: readonly number[];
  readonly candidateQuadCount: number;
  readonly rejectedCount: number;
  readonly processingMs: number;
}

const detector = new ArucoDetector4x4_50();
let stabilizer = new OpticalStabilizer({
  minFrames: 3,
  windowSize: 5,
  deadbandNorm: 0.015,
});
let currentMinFrames = 3;

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const msg = e.data;
  if (msg.type === 'reset') {
    stabilizer.reset();
    return;
  }

  if (msg.minFrames !== currentMinFrames) {
    currentMinFrames = msg.minFrames;
    stabilizer = new OpticalStabilizer({
      minFrames: currentMinFrames,
      windowSize: 5,
      deadbandNorm: 0.015,
    });
  }

  const rgba = new Uint8ClampedArray(msg.buffer);
  const res = detector.detectRGBA(rgba, msg.width, msg.height, {
    minAreaRatio: 0.0005,
    maxHammingDistance: 1,
  });

  // Separate fixed reference anchors (0..3) from attendee markers (4..49) for stabilization
  const attendeeRaw = res.detections.filter((d) => d.markerId >= 4);
  const stab = stabilizer.ingestFrame(attendeeRaw, msg.forceSnapshot);

  const response: WorkerScanResponse = {
    type: 'result',
    raw: res.detections,
    stabilized: stab.stabilized,
    duplicateMarkerIds: stab.duplicateMarkerIds,
    candidateQuadCount: res.candidateQuadCount,
    rejectedCount: res.rejectedCount,
    processingMs: res.processingMs,
  };
  self.postMessage(response);
};

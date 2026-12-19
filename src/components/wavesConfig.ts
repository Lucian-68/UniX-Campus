export const wavesPalette = [
  [0.102, 0.078, 0.137],
  [0.718, 0.365, 0.412],
  [0.918, 0.804, 0.761],
  [1, 0.961, 0.922],
] as const;

export function capDevicePixelRatio(devicePixelRatio: number, coarsePointer = false): number {
  return Math.min(devicePixelRatio || 1, coarsePointer ? 1.25 : 2);
}

export function shouldAnimateWaves(reducedMotion: boolean): boolean {
  return !reducedMotion;
}

export function wavesFrameInterval(coarsePointer: boolean): number {
  return coarsePointer ? 1000 / 30 : 0;
}

export function packWavesUniforms(
  width: number,
  height: number,
  seconds: number,
  pointerX = 0,
  pointerY = 0,
) {
  return {
    scene: [width, height, seconds * -0.67, 4],
    shape: [1.32, 0.49, 0.84, 0.01],
    surface: [1.73, 1.08, 0.07, 2],
    finish: [2.27, 0, 0.04, 0.35],
    transform: [4984, 3.37, 0.4, 1],
    space: [-0.13, 0.05, pointerX, pointerY],
    cursor: [0, 3, 0.54, 0.56],
  };
}

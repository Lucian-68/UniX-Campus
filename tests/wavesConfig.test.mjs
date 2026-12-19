import assert from "node:assert/strict";
import test from "node:test";
import {
  capDevicePixelRatio,
  packWavesUniforms,
  shouldAnimateWaves,
  wavesFrameInterval,
  wavesPalette,
} from "../src/components/wavesConfig.ts";

test("Waves uniforms preserve the supplied rose and cream palette", () => {
  assert.deepEqual(wavesPalette, [
    [0.102, 0.078, 0.137],
    [0.718, 0.365, 0.412],
    [0.918, 0.804, 0.761],
    [1, 0.961, 0.922],
  ]);
});

test("Waves packs the selected movement settings and keeps the cursor off", () => {
  const uniforms = packWavesUniforms(1080, 2340, 3);
  assert.deepEqual(uniforms.scene.slice(0, 2), [1080, 2340]);
  assert.ok(Math.abs(uniforms.scene[2] + 2.01) < 1e-9);
  assert.deepEqual(uniforms.scene.slice(3), [4]);
  assert.deepEqual(uniforms.shape, [1.32, 0.49, 0.84, 0.01]);
  assert.deepEqual(uniforms.surface, [1.73, 1.08, 0.07, 2]);
  assert.deepEqual(uniforms.finish, [2.27, 0, 0.04, 0.35]);
  assert.deepEqual(uniforms.transform, [4984, 3.37, 0.4, 1]);
  assert.deepEqual(uniforms.space, [-0.13, 0.05, 0, 0]);
  assert.deepEqual(uniforms.cursor, [0, 3, 0.54, 0.56]);
});

test("Waves limits high density canvas rendering to DPR 2", () => {
  assert.equal(capDevicePixelRatio(3.5), 2);
  assert.equal(capDevicePixelRatio(1.5), 1.5);
  assert.equal(capDevicePixelRatio(3.5, true), 1.25);
});

test("Waves keeps reduced-cost motion on coarse pointer devices", () => {
  assert.equal(shouldAnimateWaves(false), true);
  assert.equal(shouldAnimateWaves(true), false);
  assert.equal(wavesFrameInterval(true), 1000 / 30);
});

import assert from "node:assert/strict";
import test from "node:test";
import { createScrollPauseController, createVisibilityAwareLoop } from "../src/components/wavesAnimationLoop.ts";

function createEnvironment() {
  const listeners = new Map();
  const pending = new Map();
  let nextId = 1;
  const document = {
    hidden: false,
    addEventListener: (name, callback) => listeners.set(name, callback),
    removeEventListener: (name) => listeners.delete(name),
    changeVisibility(hidden) {
      this.hidden = hidden;
      listeners.get("visibilitychange")?.();
    },
  };
  const requestFrame = (callback) => {
    const id = nextId++;
    pending.set(id, callback);
    return id;
  };
  const cancelFrame = (id) => pending.delete(id);
  const flushFrame = (timestamp) => {
    const [id, callback] = pending.entries().next().value ?? [];
    if (!callback) return false;
    pending.delete(id);
    callback(timestamp);
    return true;
  };
  return { document, pending, listeners, requestFrame, cancelFrame, flushFrame };
}

test("Waves pauses while hidden and resumes a single frame when visible", () => {
  const env = createEnvironment();
  const draws = [];
  const loop = createVisibilityAwareLoop({
    document: env.document,
    requestFrame: env.requestFrame,
    cancelFrame: env.cancelFrame,
    draw: (time) => draws.push(time),
  });

  loop.start();
  assert.equal(env.pending.size, 1);
  env.document.changeVisibility(true);
  assert.equal(env.pending.size, 0);
  assert.equal(env.flushFrame(16), false);

  env.document.changeVisibility(false);
  assert.equal(env.pending.size, 1);
  assert.equal(env.flushFrame(32), true);
  assert.deepEqual(draws, [32]);
  assert.equal(env.pending.size, 1);

  loop.dispose();
  assert.equal(env.pending.size, 0);
  assert.equal(env.listeners.size, 0);
});

test("Waves limits coarse-pointer shader draws to the configured frame interval", () => {
  const env = createEnvironment();
  const draws = [];
  const loop = createVisibilityAwareLoop({
    document: env.document,
    requestFrame: env.requestFrame,
    cancelFrame: env.cancelFrame,
    draw: (time) => draws.push(time),
    frameInterval: 1000 / 30,
  });

  loop.start();
  env.flushFrame(0);
  env.flushFrame(16);
  env.flushFrame(34);
  env.flushFrame(50);
  env.flushFrame(68);

  assert.deepEqual(draws, [0, 34, 68]);
  loop.dispose();
});

test("Waves pauses during scrolling and resumes after scrolling settles", () => {
  let timerCallback = null;
  let stopped = 0;
  let started = 0;
  const controller = createScrollPauseController({
    stop: () => { stopped += 1; },
    start: () => { started += 1; },
    setTimeout: (callback) => { timerCallback = callback; return 1; },
    clearTimeout: () => { timerCallback = null; },
    delay: 160,
  });

  controller.onScroll();
  controller.onScroll();
  assert.equal(stopped, 2);
  assert.equal(started, 0);
  const resume = timerCallback;
  timerCallback = null;
  resume?.();
  assert.equal(started, 1);

  controller.dispose();
  assert.equal(timerCallback, null);
});


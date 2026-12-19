import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import {
  coursesFromJson,
  coursesFromPastedText,
  parsePeriodRange,
} from "../src/services/courseImport.ts";

const readSrc = (rel) => readFile(new URL(`../${rel}`, import.meta.url), "utf8");

test("parsePeriodRange maps Chinese university period numbers to standard clocks", () => {
  assert.deepEqual(parsePeriodRange("1-2节"), { start: "08:00", end: "09:40" });
  assert.deepEqual(parsePeriodRange("第3至4节"), { start: "10:00", end: "11:40" });
  assert.deepEqual(parsePeriodRange("5,6节"), { start: "14:00", end: "15:40" });
  assert.deepEqual(parsePeriodRange("7-8"), { start: "16:00", end: "17:40" });
  assert.deepEqual(parsePeriodRange("第9-10节"), { start: "19:00", end: "20:40" });
  assert.equal(parsePeriodRange("上午"), null);
  assert.equal(parsePeriodRange("15-16节"), null);
});

test("coursesFromJson supports period-based entries without explicit clocks", () => {
  const result = coursesFromJson([
    { title: "线性代数", weekday: "周二", periods: "3-4节", room: "教二 201", weeks: "1-16周" },
  ]);
  assert.equal(result.courses.length, 1);
  assert.deepEqual(result.courses[0], {
    title: "线性代数",
    teacher: "",
    room: "教二 201",
    weekday: 2,
    start: "10:00",
    end: "11:40",
    weeks: "1-16 周",
  });
});

test("coursesFromPastedText parses pasted Chinese university timetable lines offline", () => {
  const raw = [
    "高等数学 周一 1-2节 教一101 1-16周",
    "大学英语 周三 14:00-15:40 外文楼201 1-14周",
    "这是一行无效的备注信息",
    "数据结构 星期五 第7-8节 实验楼B302",
  ].join("\n");

  const result = coursesFromPastedText(raw);
  assert.equal(result.courses.length, 3);
  assert.equal(result.warnings.length, 1);

  assert.equal(result.courses[0].title, "高等数学");
  assert.equal(result.courses[0].weekday, 1);
  assert.equal(result.courses[0].start, "08:00");
  assert.equal(result.courses[0].end, "09:40");
  assert.equal(result.courses[0].weeks, "1-16 周");

  assert.equal(result.courses[1].title, "大学英语");
  assert.equal(result.courses[1].weekday, 3);
  assert.equal(result.courses[1].start, "14:00");
  assert.equal(result.courses[1].end, "15:40");

  assert.equal(result.courses[2].title, "数据结构");
  assert.equal(result.courses[2].weekday, 5);
  assert.equal(result.courses[2].start, "16:00");
  assert.equal(result.courses[2].end, "17:40");
});

test("V2.7 hybrid AI router, uniform-width BottomDock, and QuickAiDrawer contracts hold", async () => {
  const [aiProvider, unixApi, bottomDock, quickDrawer, aiModal] = await Promise.all([
    readSrc("src/services/aiProvider.ts"),
    readSrc("src/services/unixApi.ts"),
    readSrc("src/components/BottomDock.tsx"),
    readSrc("src/components/QuickAiDrawer.tsx"),
    readSrc("src/components/AiEngineModal.tsx"),
  ]);

  // Multi-provider presets & native CapacitorHttp bypass for Android WebView CORS
  assert.match(aiProvider, /CapacitorHttp\.request/);
  assert.match(aiProvider, /id:\s*"gemini"/);
  assert.match(aiProvider, /id:\s*"deepseek"/);
  assert.match(aiProvider, /id:\s*"qwen"/);
  assert.match(aiProvider, /id:\s*"glm"/);
  assert.match(aiProvider, /id:\s*"local"/);
  assert.match(aiProvider, /localParseMaterial/);
  assert.match(aiProvider, /localAskChat/);

  // Explicit HTTP errors (UnixApiError) from mock/cloud must not be silently swallowed
  assert.match(unixApi, /if\s*\(error instanceof UnixApiError\)\s*throw error/);

  // Uniform-width dock: <nav> is always w-full and floating AI orb is positioned outside <nav>
  assert.match(bottomDock, /liquid-dock-shell relative flex w-full items-center/);
  assert.match(bottomDock, /absolute -top-\[54px\] right-4/);
  assert.match(bottomDock, /onOpenAiDrawer/);

  // In-page drawer and AI config modal testids & motion/react usage
  assert.match(quickDrawer, /data-testid="quick-ai-drawer"/);
  assert.match(quickDrawer, /from 'motion\/react'/);
  assert.doesNotMatch(quickDrawer, /from 'framer-motion'/);
  assert.match(aiModal, /data-testid="ai-engine-modal"/);
});

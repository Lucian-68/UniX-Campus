import { Capacitor, CapacitorHttp } from "@capacitor/core";
import { parseClock, parsePeriodRange, parseWeekday, parseWeeks } from "./courseImport";
import type { ChatReply, ParseField, ParseResult, PlanNode, PlanPreview, PlannerDocument, TimetableCourse, TimetableResult } from "./unixApi";

export type AiPresetId =
  | "proxy"
  | "gemini"
  | "deepseek"
  | "qwen"
  | "glm"
  | "siliconflow"
  | "custom"
  | "local";

export type AiProtocol = "proxy" | "gemini" | "openai" | "local";

export interface AiEngineConfig {
  preset: AiPresetId;
  protocol: AiProtocol;
  baseUrl: string;
  apiKey: string;
  textModel: string;
  visionModel: string;
  /** Optional dedicated vision endpoint (e.g. DeepSeek text + Gemini/Qwen/GLM vision). */
  visionBaseUrl: string;
  visionApiKey: string;
  visionProtocol: "same" | "gemini" | "openai";
  offlineFallback: boolean;
}

export interface AiPresetMeta {
  readonly id: AiPresetId;
  readonly label: string;
  readonly shortLabel: string;
  readonly protocol: AiProtocol;
  readonly baseUrl: string;
  readonly textModel: string;
  readonly visionModel: string;
  readonly supportsVision: boolean;
  readonly note: string;
}

export const AI_PRESETS: readonly AiPresetMeta[] = [
  {
    id: "gemini",
    label: "Google Gemini（推荐·全能视觉）",
    shortLabel: "Gemini 2.5 Flash",
    protocol: "gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    textModel: "gemini-2.5-flash",
    visionModel: "gemini-2.5-flash",
    supportsVision: true,
    note: "单模型直出对话、大纲解析与高精二维课表截图识别（AI Studio 免费/Pro 赠金可用）",
  },
  {
    id: "qwen",
    label: "通义千问 / 阿里云百炼",
    shortLabel: "Qwen + Qwen-VL",
    protocol: "openai",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    textModel: "qwen-plus",
    visionModel: "qwen-vl-max",
    supportsVision: true,
    note: "国内直连极稳，Qwen-VL 对中文教务课表网格识别准确度极高",
  },
  {
    id: "glm",
    label: "智谱 BigModel（GLM）",
    shortLabel: "GLM-4 + 4V Flash",
    protocol: "openai",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    textModel: "glm-4-flash",
    visionModel: "glm-4v-flash",
    supportsVision: true,
    note: "国内直连、免费/低价友好，Flash 双模型兼顾文本与截图",
  },
  {
    id: "deepseek",
    label: "DeepSeek（支持 v4.1flash 视觉）",
    shortLabel: "DeepSeek",
    protocol: "openai",
    baseUrl: "https://api.deepseek.com/v1",
    textModel: "deepseek-chat",
    visionModel: "deepseekv4.1flash",
    supportsVision: true,
    note: "支持 DeepSeek 文本推理与 deepseekv4.1flash 等视觉模型直连识图；如需分流也可在下方配置独立视觉接口",
  },
  {
    id: "siliconflow",
    label: "硅基流动 SiliconFlow",
    shortLabel: "SiliconFlow",
    protocol: "openai",
    baseUrl: "https://api.siliconflow.cn/v1",
    textModel: "deepseek-ai/DeepSeek-V3",
    visionModel: "Qwen/Qwen2.5-VL-72B-Instruct",
    supportsVision: true,
    note: "同一个 Key 同时调用 DeepSeek 文本 + Qwen2.5-VL 课表视觉识别",
  },
  {
    id: "custom",
    label: "自定义 OpenAI 兼容 API",
    shortLabel: "自定义 API",
    protocol: "openai",
    baseUrl: "https://api.openai.com/v1",
    textModel: "gpt-4o-mini",
    visionModel: "gpt-4o-mini",
    supportsVision: true,
    note: "兼容任意 OneAPI / NewAPI / OpenRouter / 自建中转站",
  },
  {
    id: "local",
    label: "纯本地离线规则引擎",
    shortLabel: "本地离线引擎",
    protocol: "local",
    baseUrl: "",
    textModel: "local-rules-v1",
    visionModel: "",
    supportsVision: false,
    note: "零网络零费用，支持通知文本提取、卷宗检索问答、待办规划与文本/表格课表导入",
  },
  {
    id: "proxy",
    label: "UniX 默认云函数代理",
    shortLabel: "UniX 默认云端",
    protocol: "proxy",
    baseUrl: "",
    textModel: "unix-cloud",
    visionModel: "unix-cloud-vision",
    supportsVision: true,
    note: "使用项目默认云函数；当网络不可达时可自动切换本地规则兜底",
  },
];

const STORAGE_KEY = "unix_ai_engine_config_v1";

export const DEFAULT_AI_CONFIG: AiEngineConfig = {
  preset: "proxy",
  protocol: "proxy",
  baseUrl: "",
  apiKey: "",
  textModel: "unix-cloud",
  visionModel: "unix-cloud-vision",
  visionBaseUrl: "",
  visionApiKey: "",
  visionProtocol: "same",
  offlineFallback: true,
};

type ConfigListener = (config: AiEngineConfig) => void;
const listeners = new Set<ConfigListener>();
type OpenSettingsListener = () => void;
const openSettingsListeners = new Set<OpenSettingsListener>();

export function requestOpenAiSettings(): void {
  openSettingsListeners.forEach((fn) => fn());
}

export function subscribeOpenAiSettings(fn: OpenSettingsListener): () => void {
  openSettingsListeners.add(fn);
  return () => openSettingsListeners.delete(fn);
}

export function getPresetMeta(id: AiPresetId): AiPresetMeta {
  return AI_PRESETS.find((p) => p.id === id) ?? AI_PRESETS[AI_PRESETS.length - 1];
}

export function loadAiConfig(): AiEngineConfig {
  if (typeof window === "undefined") return { ...DEFAULT_AI_CONFIG };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AI_CONFIG };
    const parsed = JSON.parse(raw) as Partial<AiEngineConfig>;
    return {
      ...DEFAULT_AI_CONFIG,
      ...parsed,
    };
  } catch {
    return { ...DEFAULT_AI_CONFIG };
  }
}

export function saveAiConfig(next: AiEngineConfig): AiEngineConfig {
  const sanitized: AiEngineConfig = {
    ...DEFAULT_AI_CONFIG,
    ...next,
    baseUrl: next.baseUrl.trim().replace(/\/$/, ""),
    apiKey: next.apiKey.trim(),
    textModel: next.textModel.trim(),
    visionModel: next.visionModel.trim(),
    visionBaseUrl: next.visionBaseUrl.trim().replace(/\/$/, ""),
    visionApiKey: next.visionApiKey.trim(),
  };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitized));
    } catch {
      // Ignore storage quota errors
    }
  }
  listeners.forEach((fn) => fn(sanitized));
  return sanitized;
}

export function subscribeAiConfig(fn: ConfigListener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getActiveEngineSummary(config: AiEngineConfig): {
  label: string;
  hasVision: boolean;
  ready: boolean;
} {
  if (config.protocol === "local") {
    return { label: "本地离线引擎", hasVision: false, ready: true };
  }
  if (config.protocol === "proxy") {
    return { label: "默认云端", hasVision: true, ready: true };
  }
  const preset = getPresetMeta(config.preset);
  const ready = Boolean(config.apiKey && (config.protocol === "gemini" || config.baseUrl));
  const hasVision = Boolean(
    config.visionModel ||
      (config.protocol === "gemini" && config.textModel) ||
      (config.visionProtocol !== "same" && config.visionApiKey),
  );
  const modelTag = config.textModel || preset.shortLabel;
  return {
    label: ready ? modelTag : `${preset.shortLabel} (未填 Key)`,
    hasVision,
    ready,
  };
}

/* -------------------------------------------------------------------------- */
/* Robust JSON Extraction & Timetable Normalization (Pure / Unit-Tested)      */
/* -------------------------------------------------------------------------- */

export function extractJsonFromText(raw: string): unknown {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const tryParse = (s: string): unknown => {
    try {
      return JSON.parse(s);
    } catch {
      // Try stripping trailing commas before ] or }
      try {
        return JSON.parse(s.replace(/,\s*([}\]])/g, "$1"));
      } catch {
        return null;
      }
    }
  };

  const direct = tryParse(trimmed);
  if (direct !== null) return direct;

  // Strip ```json ... ``` fences
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  if (fence) {
    const inside = tryParse(fence[1].trim());
    if (inside !== null) return inside;
  }

  // Fallback: locate outermost {...} or [...]
  const firstObj = trimmed.indexOf("{");
  const lastObj = trimmed.lastIndexOf("}");
  if (firstObj !== -1 && lastObj > firstObj) {
    const sub = tryParse(trimmed.slice(firstObj, lastObj + 1));
    if (sub !== null) return sub;
  }
  const firstArr = trimmed.indexOf("[");
  const lastArr = trimmed.lastIndexOf("]");
  if (firstArr !== -1 && lastArr > firstArr) {
    const sub = tryParse(trimmed.slice(firstArr, lastArr + 1));
    if (sub !== null) return sub;
  }

  return null;
}

export function normalizeTimetableCourses(rawCourses: unknown): TimetableCourse[] {
  const list = Array.isArray(rawCourses)
    ? rawCourses
    : rawCourses && typeof rawCourses === "object" && Array.isArray((rawCourses as { courses?: unknown }).courses)
      ? (rawCourses as { courses: unknown[] }).courses
      : [];

  const result: TimetableCourse[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const title = String(rec.title ?? rec.name ?? rec.course ?? "").trim();
    if (!title) continue;

    const weekday = parseWeekday(rec.weekday ?? rec.day ?? rec.weekDay);
    if (!weekday || weekday < 1 || weekday > 7) continue;

    const directStart = parseClock(rec.start ?? rec.startTime ?? rec.start_time);
    const directEnd = parseClock(rec.end ?? rec.endTime ?? rec.end_time);
    const periodFallback =
      parsePeriodRange(rec.periods ?? rec.period ?? rec.section ?? rec.time) ?? null;

    const start = directStart ?? periodFallback?.start ?? null;
    const end = directEnd ?? periodFallback?.end ?? null;
    if (!start || !end) continue;

    const startM = Number(start.slice(0, 2)) * 60 + Number(start.slice(3));
    const endM = Number(end.slice(0, 2)) * 60 + Number(end.slice(3));
    if (endM <= startM) continue;

    result.push({
      title,
      weekday,
      start,
      end,
      room: String(rec.room ?? rec.location ?? rec.classroom ?? "").trim(),
      teacher: String(rec.teacher ?? rec.instructor ?? "").trim(),
      weeks: parseWeeks(rec.weeks ?? rec.weekRange ?? "1-16 周"),
    });
  }
  return result;
}

/* -------------------------------------------------------------------------- */
/* Native-Safe HTTP & Image Compression Helpers                               */
/* -------------------------------------------------------------------------- */

async function postJson(
  url: string,
  headers: Record<string, string>,
  body: Record<string, unknown>,
  signal?: AbortSignal,
  timeoutMs = 75_000,
): Promise<{ status: number; data: unknown }> {
  if (Capacitor.isNativePlatform()) {
    const res = await CapacitorHttp.request({
      url,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...headers,
      },
      data: body,
      connectTimeout: 20_000,
      readTimeout: timeoutMs,
      responseType: "json",
    });
    return { status: res.status, data: res.data };
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort, { once: true });
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...headers,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      data = await res.text().catch(() => "");
    }
    return { status: res.status, data };
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

export async function fileToBase64Image(file: File, maxDimension = 1600): Promise<{ mimeType: string; base64: string }> {
  if (typeof document === "undefined" || !file.type.startsWith("image/")) {
    const buf = await file.arrayBuffer();
    let binary = "";
    const bytes = new Uint8Array(buf);
    for (let i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    return {
      mimeType: file.type || "application/octet-stream",
      base64: btoa(binary),
    };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("图片读取失败，请更换截图重试"));
      image.src = objectUrl;
    });

    const scale = Math.min(1, maxDimension / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("当前环境不支持图片预处理");
    }
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.88);
    const commaIdx = dataUrl.indexOf(",");
    return {
      mimeType: "image/jpeg",
      base64: commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/* -------------------------------------------------------------------------- */
/* Low-level Gemini & OpenAI-Compatible Callers                               */
/* -------------------------------------------------------------------------- */

async function callGemini(params: {
  baseUrl: string;
  apiKey: string;
  model: string;
  systemPrompt: string;
  userText: string;
  image?: { mimeType: string; base64: string };
  jsonMode?: boolean;
  maxOutputTokens?: number;
  signal?: AbortSignal;
}): Promise<string> {
  if (!params.apiKey) {
    throw new Error("请先在个人设置 → AI 引擎配置中填写 Gemini API Key");
  }
  const base = (params.baseUrl || "https://generativelanguage.googleapis.com/v1beta").replace(/\/$/, "");
  const modelName = (params.model || "gemini-2.5-flash").replace(/^models\//, "");
  const url = `${base}/models/${encodeURIComponent(modelName)}:generateContent`;

  const parts: Array<Record<string, unknown>> = [];
  if (params.image) {
    parts.push({
      inlineData: {
        mimeType: params.image.mimeType,
        data: params.image.base64,
      },
    });
  }
  parts.push({ text: params.userText });

  const generationConfig: Record<string, unknown> = {
    temperature: params.jsonMode ? 0.1 : 0.4,
    maxOutputTokens: params.maxOutputTokens ?? 2048,
  };
  if (params.jsonMode) {
    generationConfig.responseMimeType = "application/json";
  }

  const { status, data } = await postJson(
    url,
    { "x-goog-api-key": params.apiKey },
    {
      systemInstruction: { parts: [{ text: params.systemPrompt }] },
      contents: [{ role: "user", parts }],
      generationConfig,
    },
    params.signal,
  );

  if (status < 200 || status >= 300) {
    const errMsg =
      (data as { error?: { message?: string } })?.error?.message ||
      `Gemini API 请求失败（HTTP ${status}）`;
    throw new Error(errMsg);
  }

  const candidates = (data as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> })?.candidates;
  const text = candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("")?.trim() || "";
  if (!text) {
    throw new Error("Gemini 未返回有效内容，请检查模型名称或稍后重试");
  }
  return text;
}

async function callOpenAiCompat(params: {
  baseUrl: string;
  apiKey: string;
  model: string;
  systemPrompt: string;
  userText: string;
  image?: { mimeType: string; base64: string };
  jsonMode?: boolean;
  maxTokens?: number;
  signal?: AbortSignal;
}): Promise<string> {
  if (!params.apiKey) {
    throw new Error("请先在个人设置 → AI 引擎配置中填写 API Key");
  }
  if (!params.baseUrl) {
    throw new Error("请先填写 OpenAI 兼容接口的 Base URL");
  }
  const cleanBase = params.baseUrl.replace(/\/$/, "");
  const url = cleanBase.endsWith("/chat/completions")
    ? cleanBase
    : `${cleanBase}/chat/completions`;

  const userContent: unknown = params.image
    ? [
        { type: "text", text: params.userText },
        {
          type: "image_url",
          image_url: {
            url: `data:${params.image.mimeType};base64,${params.image.base64}`,
          },
        },
      ]
    : params.userText;

  const payload: Record<string, unknown> = {
    model: params.model,
    temperature: params.jsonMode ? 0.1 : 0.4,
    max_tokens: params.maxTokens ?? 2048,
    messages: [
      { role: "system", content: params.systemPrompt },
      { role: "user", content: userContent },
    ],
  };
  if (params.jsonMode && !params.image) {
    payload.response_format = { type: "json_object" };
  }

  const { status, data } = await postJson(
    url,
    { Authorization: `Bearer ${params.apiKey}` },
    payload,
    params.signal,
  );

  if (status < 200 || status >= 300) {
    const errMsg =
      (data as { error?: { message?: string }; message?: string })?.error?.message ||
      (data as { message?: string })?.message ||
      `模型接口请求失败（HTTP ${status}）`;
    throw new Error(errMsg);
  }

  const content = (data as { choices?: Array<{ message?: { content?: string | Array<{ text?: string }> } }> })
    ?.choices?.[0]?.message?.content;
  const text = Array.isArray(content)
    ? content.map((c) => c.text || "").join("").trim()
    : String(content || "").trim();
  if (!text) {
    throw new Error("模型未返回有效文本，请检查模型名称与接口配置");
  }
  return text;
}

async function runTextModel(
  config: AiEngineConfig,
  systemPrompt: string,
  userText: string,
  options: { jsonMode?: boolean; maxTokens?: number; signal?: AbortSignal } = {},
): Promise<string> {
  if (config.protocol === "gemini") {
    return callGemini({
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
      model: config.textModel || "gemini-2.5-flash",
      systemPrompt,
      userText,
      jsonMode: options.jsonMode,
      maxOutputTokens: options.maxTokens,
      signal: options.signal,
    });
  }
  return callOpenAiCompat({
    baseUrl: config.baseUrl,
    apiKey: config.apiKey,
    model: config.textModel,
    systemPrompt,
    userText,
    jsonMode: options.jsonMode,
    maxTokens: options.maxTokens,
    signal: options.signal,
  });
}

async function runVisionModel(
  config: AiEngineConfig,
  systemPrompt: string,
  userText: string,
  image: { mimeType: string; base64: string },
  options: { jsonMode?: boolean; signal?: AbortSignal } = {},
): Promise<string> {
  const effectiveProtocol =
    config.visionProtocol === "same" ? config.protocol : config.visionProtocol;
  const effectiveBaseUrl =
    config.visionProtocol === "same" ? config.baseUrl : config.visionBaseUrl;
  const effectiveApiKey =
    config.visionProtocol === "same"
      ? config.apiKey
      : config.visionApiKey || config.apiKey;
  const effectiveModel =
    config.visionModel ||
    (effectiveProtocol === "gemini" ? "gemini-2.5-flash" : config.textModel);

  if (effectiveProtocol === "gemini") {
    return callGemini({
      baseUrl: effectiveBaseUrl || "https://generativelanguage.googleapis.com/v1beta",
      apiKey: effectiveApiKey,
      model: effectiveModel || "gemini-2.5-flash",
      systemPrompt,
      userText,
      image,
      jsonMode: options.jsonMode,
      maxOutputTokens: 4096,
      signal: options.signal,
    });
  }

  return callOpenAiCompat({
    baseUrl: effectiveBaseUrl,
    apiKey: effectiveApiKey,
    model: effectiveModel,
    systemPrompt,
    userText,
    image,
    jsonMode: options.jsonMode,
    maxTokens: 4096,
    signal: options.signal,
  });
}

/* -------------------------------------------------------------------------- */
/* High-Level Direct AI Operations                                            */
/* -------------------------------------------------------------------------- */

const TIMETABLE_VISION_SYSTEM = [
  "你是中国高校教务课表二维网格精准解析专家。",
  "仔细查看图片中的每一列（周一=1 至 周日=7）和每一行（节次或具体时钟），提取所有课程。",
  "如果图里只标了节次（如第1-2节、3-4节）没有写具体时间，请同时填写 periods（例如 \"1-2节\"）并按常见高校作息推算 start/end（1-2节=08:00-09:40，3-4节=10:00-11:40，5-6节=14:00-15:40，7-8节=16:00-17:40，9-10节=19:00-20:40）。",
  "严格仅输出 JSON，格式如下：",
  '{"courses":[{"title":"课程名","weekday":1,"start":"08:00","end":"09:40","periods":"1-2节","room":"教室","teacher":"教师","weeks":"1-16 周"}],"warnings":[]}',
].join("\n");

export async function directParseTimetable(
  config: AiEngineConfig,
  file: File,
  signal?: AbortSignal,
): Promise<TimetableResult> {
  const image = await fileToBase64Image(file, 1600);
  const raw = await runVisionModel(
    config,
    TIMETABLE_VISION_SYSTEM,
    "请识别这张教务课表截图里的全部课程，严格按 JSON 返回，不要遗漏合并单元格或周次信息。",
    image,
    { jsonMode: true, signal },
  );
  const parsed = extractJsonFromText(raw) as { courses?: unknown; warnings?: unknown } | null;
  const courses = normalizeTimetableCourses(parsed);
  const warnings = Array.isArray(parsed?.warnings)
    ? parsed.warnings.map(String)
    : [];
  if (courses.length === 0) {
    warnings.push("视觉模型未提取到有效课程，请尝试裁剪掉无关边缘或提高截图清晰度");
  }
  return {
    document_id: `schedule-${Date.now()}`,
    status: courses.length > 0 ? "成功" : "失败",
    courses,
    warnings,
    errors: [],
  };
}

const PARSE_MATERIAL_SYSTEM = [
  "你是高校教务通知与课程大纲信息提取助手。提取关键日程、截止日期、地点、课程代码和摘要。",
  "严格仅输出 JSON：",
  '{"title":"简短主题","summary":"一句话摘要","course_code":"课程代码如ECON 302或空","deadline":"YYYY-MM-DD或空","time":"HH:MM或HH:MM-HH:MM或空","location":"地点或空","fields":[{"field_name":"字段名","value":"字段值","confidence":0.95,"source_quote":"原文摘录"}]}',
].join("\n");

export async function directParseMaterial(
  config: AiEngineConfig,
  file: File | null,
  text: string,
  documentId: string,
  signal?: AbortSignal,
): Promise<ParseResult> {
  let raw = "";
  if (file && file.type.startsWith("image/")) {
    const image = await fileToBase64Image(file, 1500);
    raw = await runVisionModel(
      config,
      PARSE_MATERIAL_SYSTEM,
      text.trim()
        ? `请识别图片中的教务通知/讲义内容，并结合补充说明提取关键日程与字段：\n${text.trim()}`
        : "请识别图片中的教务通知、考场安排或讲义要点，提取全部时间、地点和截止事项，严格输出 JSON。",
      image,
      { jsonMode: true, signal },
    );
  } else {
    let sourceText = text.trim();
    if (!sourceText && file) {
      sourceText = await file.text().catch(() => `附件文件：${file.name}`);
    }
    raw = await runTextModel(
      config,
      PARSE_MATERIAL_SYSTEM,
      `文件名：${file?.name || "文本速记"}\n内容：\n${sourceText.slice(0, 6000)}`,
      { jsonMode: true, signal },
    );
  }

  const parsed = (extractJsonFromText(raw) || {}) as Record<string, unknown>;
  const rawFields = Array.isArray(parsed.fields) ? parsed.fields : [];
  const fields: ParseField[] = rawFields
    .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === "object"))
    .map((f, idx) => ({
      field_id: `f-${idx + 1}`,
      field_name: String(f.field_name ?? `字段${idx + 1}`),
      value: (f.value as ParseField["value"]) ?? null,
      value_type: "string",
      confidence: typeof f.confidence === "number" ? f.confidence : 0.94,
      source_quote: f.source_quote ? String(f.source_quote) : null,
      location: parsed.location ? String(parsed.location) : null,
      page: 1,
      needs_confirmation: false,
      conflict: null,
      evidence_kind: "ai_direct",
    }));

  if (fields.length === 0) {
    if (parsed.title) {
      fields.push({
        field_id: "f-title",
        field_name: "通知主题",
        value: String(parsed.title),
        value_type: "string",
        confidence: 0.94,
        source_quote: String(parsed.summary || parsed.title),
        location: parsed.location ? String(parsed.location) : null,
        page: 1,
        needs_confirmation: false,
        conflict: null,
        evidence_kind: "ai_direct",
      });
    }
    if (parsed.deadline) {
      fields.push({
        field_id: "f-ddl",
        field_name: "截止日期",
        value: String(parsed.deadline),
        value_type: "date",
        confidence: 0.92,
        source_quote: String(parsed.deadline),
        location: null,
        page: 1,
        needs_confirmation: false,
        conflict: null,
        evidence_kind: "ai_direct",
      });
    }
  }

  return {
    parse_result_id: `direct-${Date.now()}`,
    document_id: documentId,
    status: fields.length > 0 ? "成功" : "需人工确认",
    fields,
    course_assessment: null,
    notice: {
      summary: String(parsed.summary || parsed.title || ""),
      deadline: parsed.deadline ? String(parsed.deadline) : undefined,
      location: parsed.location ? String(parsed.location) : undefined,
      time: parsed.time ? String(parsed.time) : undefined,
    },
    warnings: [],
    errors: [],
  };
}

export async function directAskPlanner(
  config: AiEngineConfig,
  question: string,
  documents: PlannerDocument[],
  signal?: AbortSignal,
): Promise<PlanPreview> {
  const contextText = documents
    .slice(0, 6)
    .map((d, i) => `[卷宗${i + 1}] ${d.title}\n${d.text.slice(0, 1200)}`)
    .join("\n\n");

  const systemPrompt = [
    "你是 UniX 学业规划助手。根据提供的课程资料与用户目标，拆解 2–5 个可执行节点。",
    "严格仅输出 JSON：",
    '{"title":"计划标题","warnings":[],"nodes":[{"name":"任务步骤","due":"YYYY-MM-DD或具体时间","conflict":null}]}',
  ].join("\n");

  const raw = await runTextModel(
    config,
    systemPrompt,
    `用户目标：${question}\n\n参考卷宗：\n${contextText || "（未指定具体卷宗，请给出通用学习拆解）"}`,
    { jsonMode: true, signal },
  );

  const parsed = (extractJsonFromText(raw) || {}) as {
    title?: unknown;
    warnings?: unknown;
    nodes?: unknown[];
  };
  const nodes: PlanNode[] = (Array.isArray(parsed.nodes) ? parsed.nodes : [])
    .filter((n): n is Record<string, unknown> => Boolean(n && typeof n === "object"))
    .slice(0, 8)
    .map((n, idx) => ({
      node_id: `plan-node-${idx + 1}`,
      name: String(n.name ?? `任务 ${idx + 1}`),
      due: String(n.due ?? "待确认"),
      needs_confirmation: true,
      completed: false,
      conflict: n.conflict ? String(n.conflict) : null,
      source_refs: documents[0] ? [{ document_id: documents[0].document_id }] : [],
    }));

  return {
    schema_version: "plan_preview.v1",
    preview_id: `direct-plan-${Date.now()}`,
    status: "draft",
    title: String(parsed.title || "AI 学业执行计划草稿"),
    source_refs: documents.map((d) => ({ document_id: d.document_id })),
    nodes:
      nodes.length > 0
        ? nodes
        : [
            {
              node_id: "plan-node-1",
              name: "核对资料关键截止时间与考场安排",
              due: "本周内",
              needs_confirmation: true,
              completed: false,
              conflict: null,
              source_refs: [],
            },
          ],
    warnings: Array.isArray(parsed.warnings) ? parsed.warnings.map(String) : [],
  };
}

export async function directAskChat(
  config: AiEngineConfig,
  question: string,
  documents: PlannerDocument[],
  signal?: AbortSignal,
): Promise<ChatReply> {
  const contextText = documents
    .slice(0, 6)
    .map((d, i) => `【${i + 1}. ${d.title}】\n${d.text.slice(0, 1400)}`)
    .join("\n\n");

  const systemPrompt =
    "你是 UniX 智能校园助手。优先基于提供的课程表与卷宗资料准确、简洁作答（中文），如引用原文请说明出处；若资料未提及则如实告知。";
  const answer = await runTextModel(
    config,
    systemPrompt,
    contextText ? `参考资料：\n${contextText}\n\n问题：${question}` : question,
    { jsonMode: false, maxTokens: 1200, signal },
  );

  return {
    request_id: `direct-chat-${Date.now()}`,
    answer,
  };
}

export async function testAiConnection(
  config: AiEngineConfig,
): Promise<{ ok: boolean; latencyMs: number; message: string }> {
  const t0 = Date.now();
  if (config.protocol === "local") {
    return { ok: true, latencyMs: 1, message: "本地离线规则引擎已就绪（零网络消耗）" };
  }
  if (config.protocol === "proxy") {
    return { ok: true, latencyMs: 1, message: "已选择默认云函数模式（如不可达将启用离线兜底）" };
  }
  try {
    const reply = await runTextModel(
      config,
      "Reply with OK only.",
      "ping",
      { jsonMode: false, maxTokens: 16 },
    );
    return {
      ok: true,
      latencyMs: Date.now() - t0,
      message: `连接成功（${Date.now() - t0}ms）· 响应：${reply.slice(0, 32)}`,
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - t0,
      message: err instanceof Error ? err.message : "连接测试失败，请检查 Base URL、Key 与模型名",
    };
  }
}

/* -------------------------------------------------------------------------- */
/* Deterministic Local Offline Engine (Zero Network, Zero Dependencies)       */
/* -------------------------------------------------------------------------- */

export function localParseMaterial(
  text: string,
  fileName: string,
  documentId: string,
): ParseResult {
  const clean = text.trim();
  const nowYear = new Date().getFullYear();

  const isoDate = /(\d{4})[-./年](\d{1,2})[-./月](\d{1,2})日?/.exec(clean);
  const mdDate = /(\d{1,2})月(\d{1,2})日/.exec(clean);
  const deadline = isoDate
    ? `${isoDate[1]}-${isoDate[2].padStart(2, "0")}-${isoDate[3].padStart(2, "0")}`
    : mdDate
      ? `${nowYear}-${mdDate[1].padStart(2, "0")}-${mdDate[2].padStart(2, "0")}`
      : "";

  const timeMatch = /(\d{1,2}[:：]\d{2}(?:\s*[-–~～至到]\s*\d{1,2}[:：]\d{2})?)/.exec(clean);
  const roomMatch = /((?:主楼|教[一二三四五六七八九十\d]+|一教|二教|三教|阶梯|实验[楼中心室]*|计中|线上|Canvas|学堂在线)[^\s，。；,]{0,10})/.exec(clean);
  const codeMatch = /\b([A-Z]{2,5}\s?\d{3})\b/.exec(clean);

  const summary = (clean.split(/\r?\n/)[0] || fileName || "本地速记").slice(0, 68);
  const fields: ParseField[] = [
    {
      field_id: "local-f1",
      field_name: "通知主题",
      value: summary,
      value_type: "string",
      confidence: 0.88,
      source_quote: summary,
      location: roomMatch?.[1] || null,
      page: 1,
      needs_confirmation: true,
      conflict: null,
      evidence_kind: "local_rule",
    },
  ];

  if (deadline) {
    fields.push({
      field_id: "local-f2",
      field_name: "截止日期",
      value: deadline,
      value_type: "date",
      confidence: 0.9,
      source_quote: isoDate?.[0] || mdDate?.[0] || deadline,
      location: null,
      page: 1,
      needs_confirmation: false,
      conflict: null,
      evidence_kind: "local_rule",
    });
  }
  if (timeMatch) {
    fields.push({
      field_id: "local-f3",
      field_name: "时间",
      value: timeMatch[1].replace("：", ":"),
      value_type: "string",
      confidence: 0.86,
      source_quote: timeMatch[1],
      location: null,
      page: 1,
      needs_confirmation: true,
      conflict: null,
      evidence_kind: "local_rule",
    });
  }
  if (roomMatch) {
    fields.push({
      field_id: "local-f4",
      field_name: "地点",
      value: roomMatch[1],
      value_type: "string",
      confidence: 0.85,
      source_quote: roomMatch[1],
      location: roomMatch[1],
      page: 1,
      needs_confirmation: true,
      conflict: null,
      evidence_kind: "local_rule",
    });
  }
  if (codeMatch) {
    fields.push({
      field_id: "local-f5",
      field_name: "课程代码",
      value: codeMatch[1],
      value_type: "string",
      confidence: 0.92,
      source_quote: codeMatch[1],
      location: null,
      page: 1,
      needs_confirmation: false,
      conflict: null,
      evidence_kind: "local_rule",
    });
  }

  return {
    parse_result_id: `local-parse-${Date.now()}`,
    document_id: documentId,
    status: "部分成功",
    fields,
    course_assessment: null,
    notice: {
      summary,
      deadline: deadline || undefined,
      location: roomMatch?.[1] || undefined,
      time: timeMatch?.[1]?.replace("：", ":") || undefined,
    },
    warnings: ["当前由本地离线规则引擎解析（可在「个人设置 → AI 引擎」绑定你的 API 获得深度语义与识图能力）"],
    errors: [],
  };
}

export function localAskPlanner(question: string, documents: PlannerDocument[]): PlanPreview {
  const nodes: PlanNode[] = [];
  documents.slice(0, 4).forEach((doc, idx) => {
    const parsed = localParseMaterial(doc.text, doc.title, doc.document_id);
    const dueField = parsed.fields.find((f) => f.field_name === "截止日期");
    const timeField = parsed.fields.find((f) => f.field_name === "时间");
    const dueLabel = [dueField?.value, timeField?.value].filter(Boolean).join(" ") || "本周内确认";
    nodes.push({
      node_id: `local-plan-${idx + 1}`,
      name: `跟进「${doc.title.replace(/\.[^.]+$/, "")}」：${String(parsed.notice?.summary || "核对关键事项").slice(0, 32)}`,
      due: dueLabel,
      needs_confirmation: true,
      completed: false,
      conflict: null,
      source_refs: [{ document_id: doc.document_id }],
    });
  });

  if (nodes.length === 0) {
    nodes.push({
      node_id: "local-plan-1",
      name: `梳理目标：${question.slice(0, 28)}`,
      due: "今日 21:00",
      needs_confirmation: true,
      completed: false,
      conflict: null,
      source_refs: [],
    });
  }

  return {
    schema_version: "plan_preview.v1",
    preview_id: `local-plan-${Date.now()}`,
    status: "draft",
    title: "本地规则拆解计划草稿",
    source_refs: documents.map((d) => ({ document_id: d.document_id })),
    nodes,
    warnings: ["离线本地规则生成；配置 Gemini / DeepSeek API Key 可获得智能重排与冲突分析"],
  };
}

export function localAskChat(question: string, documents: PlannerDocument[]): ChatReply {
  const tokens = question
    .toLowerCase()
    .replace(/[？?！!，,。.\s]+/g, " ")
    .split(" ")
    .filter((t) => t.length >= 1);

  // Extract 2-char Chinese bigrams for better CJK matching without segmentation lib
  const cjk = question.replace(/[^\u4e00-\u9fa5]/g, "");
  for (let i = 0; i < cjk.length - 1; i += 1) {
    tokens.push(cjk.slice(i, i + 2));
  }
  const uniqueTokens = Array.from(new Set(tokens)).filter((t) => t.length >= 2);

  const scored: Array<{ docTitle: string; line: string; score: number }> = [];
  for (const doc of documents) {
    const lines = doc.text
      .split(/\r?\n|(?<=[。！？])/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 4);
    for (const line of lines) {
      const lower = line.toLowerCase();
      let score = 0;
      for (const tk of uniqueTokens) {
        if (lower.includes(tk)) score += tk.length;
      }
      if (score > 0) {
        scored.push({ docTitle: doc.title, line, score });
      }
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, 3);

  const answer =
    top.length > 0
      ? [
          "【本地离线检索结果】根据你当前挂载的资料，最相关原文如下：",
          ...top.map((item, idx) => `${idx + 1}. 《${item.docTitle}》：${item.line}`),
          "\n（如需深度总结与推理，请在右上角个人设置 → AI 引擎中配置你的 API Key）",
        ].join("\n")
      : `【本地离线检索】当前已挂载 ${documents.length} 份资料，暂未直接命中「${question.slice(0, 20)}」相关字句。建议在右上角个人设置 → AI 引擎中配置 Gemini / DeepSeek / 通义千问 API Key 以开启完整语义问答。`;

  return {
    request_id: `local-chat-${Date.now()}`,
    answer,
  };
}

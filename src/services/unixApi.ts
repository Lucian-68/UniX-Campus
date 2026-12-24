import { Capacitor, CapacitorHttp } from "@capacitor/core";
import type { RemoteSchoolRegistryPayload } from "../config/schoolRegistry";
import {
  directAskChat,
  directAskPlanner,
  directParseMaterial,
  directParseTimetable,
  loadAiConfig,
  localAskChat,
  localAskPlanner,
  localParseMaterial,
} from "./aiProvider";

export type PlannerSourceRef = {
  document_id: string;
  field_id?: string;
  source_quote?: string;
  page?: number;
};

export type PlannerDocument = {
  document_id: string;
  title: string;
  text: string;
  source_refs?: PlannerSourceRef[];
};

export type PlanNode = {
  node_id: string;
  name: string;
  due: string;
  needs_confirmation: boolean;
  completed: boolean;
  conflict: string | null;
  source_refs: PlannerSourceRef[];
  reminder_times?: string[];
};

export type PlanPreview = {
  schema_version: "plan_preview.v1";
  preview_id: string;
  status: "draft";
  title: string;
  source_refs: PlannerSourceRef[];
  nodes: PlanNode[];
  warnings: string[];
};

export type ChatReply = { request_id: string; answer: string };

export type ParseField = {
  field_id: string;
  field_name: string;
  value: string | number | boolean | string[] | null;
  value_type: string;
  confidence: number | null;
  source_quote: string | null;
  location: string | null;
  page: number | null;
  needs_confirmation: boolean;
  conflict: string | null;
  evidence_kind: string;
};

export type ParseResult = {
  parse_result_id: string;
  document_id: string;
  status: "成功" | "部分成功" | "需人工确认" | "失败";
  fields: ParseField[];
  course_assessment: Record<string, unknown> | null;
  notice: Record<string, unknown> | null;
  warnings: string[];
  errors: string[];
};

type ApiErrorBody = { code?: string; message?: string; retryable?: boolean };

const API_BASE = (import.meta.env.VITE_UNIX_API_BASE || "/zhixiaoyuan-ai").replace(/\/$/, "");
const AUTH_BASE = (import.meta.env.VITE_UNIX_AUTH_BASE || "/unix-auth").replace(/\/$/, "");
const DEFAULT_TIMEOUT_MS = 90_000;
const NATIVE_AUTH = Capacitor.isNativePlatform();

function friendlyAuthMessage(message: string | undefined, status: number) {
  const value = message?.trim();
  if (!value || /NullPointerException|Internal Server Error|服务器内部错误/i.test(value)) {
    return status >= 500
      ? "认证服务暂时不可用，请稍后重试；如果验证码已过期，请重新发送。"
      : "认证请求失败，请检查验证码和输入内容后重试。";
  }
  return value;
}

function nativeAuthError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error || "");
  if (/NullPointerException|undefined|null pointer|native promise/i.test(message)) {
    return new UnixApiError("认证服务请求异常，请重试；如果问题持续，请检查网络连接。", {
      code: "NATIVE_HTTP_ERROR",
      retryable: true,
    });
  }
  return error;
}

function nativeErrorBody(value: unknown): ApiErrorBody {
  if (value && typeof value === "object") return value as ApiErrorBody;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      if (parsed && typeof parsed === "object") return parsed as ApiErrorBody;
    } catch {
      // Keep the generic status-based message below for non-JSON responses.
    }
  }
  return {};
}

function absoluteAuthUrl(path: string) {
  return `${AUTH_BASE}${path}`;
}

export type AuthUser = {
  id: number;
  email: string;
  displayName: string;
  school: string;
  schoolId?: string;
  major: string;
  /** Optional because the isolated auth service currently persists core profile fields only. */
  avatarDataUrl?: string;
  signature?: string;
};

export type CloudWorkspacePayload = {
  courses: unknown[];
  materials: unknown[];
  folders: unknown[];
  tasks: unknown[];
  semesterStart: string;
  notificationOn: boolean;
  schoolId?: string;
};

export type CloudWorkspaceSnapshot = {
  revision: number;
  checksum: string;
  updatedAt: number;
  workspace: CloudWorkspacePayload | null;
};

export type CloudWorkspacePutResult =
  | { status: "ok"; snapshot: CloudWorkspaceSnapshot; etag?: string }
  | { status: "conflict"; serverSnapshot: CloudWorkspaceSnapshot };

export class UnixApiError extends Error {
  code: string;
  retryable: boolean;
  status: number;

  constructor(message: string, options: { code?: string; retryable?: boolean; status?: number } = {}) {
    super(message);
    this.name = "UnixApiError";
    this.code = options.code || "REQUEST_FAILED";
    this.retryable = options.retryable ?? false;
    this.status = options.status ?? 0;
  }
}

function withTimeout(signal?: AbortSignal, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  return {
    signal: controller.signal,
    cleanup: () => {
      window.clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
    },
  };
}

async function readJson<T>(response: Response): Promise<T> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new UnixApiError("云函数返回了无法读取的响应", { status: response.status, retryable: true });
  }
  if (!response.ok) {
    const error = (body || {}) as ApiErrorBody;
    throw new UnixApiError(error.message || `云函数请求失败（${response.status}）`, {
      code: error.code,
      retryable: error.retryable,
      status: response.status,
    });
  }
  return body as T;
}

async function authRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const timeout = withTimeout(init.signal ?? undefined, 20_000);
  const { signal: _signal, ...requestInit } = init;
  try {
    if (NATIVE_AUTH) {
      const method = (requestInit.method || "GET").toUpperCase();
      const body = typeof requestInit.body === "string"
        ? JSON.parse(requestInit.body)
        : undefined;
      const nativeResponse = await CapacitorHttp.request({
        url: absoluteAuthUrl(path),
        method,
        headers: {
          Accept: "application/json",
          ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        },
        data: body,
        connectTimeout: 20_000,
        readTimeout: 20_000,
        responseType: "json",
      });
      if (nativeResponse.status < 200 || nativeResponse.status >= 300) {
        const error = nativeErrorBody(nativeResponse.data);
        throw new UnixApiError(friendlyAuthMessage(error.message, nativeResponse.status), {
          code: error.code,
          retryable: nativeResponse.status >= 500,
          status: nativeResponse.status,
        });
      }
      return nativeResponse.data as T;
    }
    const response = await fetch(`${AUTH_BASE}${path}`, {
      ...requestInit,
      credentials: "include",
      headers: {
        Accept: "application/json",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...(init.headers || {}),
      },
      signal: timeout.signal,
    });
    try {
      return await readJson<T>(response);
    } catch (error) {
      if (error instanceof UnixApiError) {
        throw new UnixApiError(friendlyAuthMessage(error.message, error.status), {
          code: error.code,
          retryable: error.retryable,
          status: error.status,
        });
      }
      throw error;
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new UnixApiError("认证服务请求超时，请稍后重试", { code: "ABORTED", retryable: true });
    }
    throw nativeAuthError(error);
  } finally {
    timeout.cleanup();
  }
}

export async function getAuthUser(): Promise<AuthUser | null> {
  const timeout = withTimeout(undefined, 8_000);
  try {
    if (NATIVE_AUTH) {
      const response = await CapacitorHttp.request({
        url: absoluteAuthUrl("/api/v1/auth/me"),
        method: "GET",
        headers: { Accept: "application/json" },
        connectTimeout: 8_000,
        readTimeout: 8_000,
        responseType: "json",
      });
      if (response.status === 401) return null;
      if (response.status < 200 || response.status >= 300) {
        const error = nativeErrorBody(response.data);
        throw new UnixApiError(error.message || `认证服务请求失败（${response.status}）`, {
          code: error.code,
          retryable: response.status >= 500,
          status: response.status,
        });
      }
      return (response.data as { user: AuthUser }).user;
    }
    const response = await fetch(`${AUTH_BASE}/api/v1/auth/me`, {
      credentials: "include",
      headers: { Accept: "application/json" },
      signal: timeout.signal,
    });
    if (response.status === 401) return null;
    const result = await readJson<{ user: AuthUser }>(response);
    return result.user;
  } finally {
    timeout.cleanup();
  }
}

export async function sendAuthCode(email: string): Promise<{ expiresIn: number }> {
  return authRequest<{ expiresIn: number }>("/api/v1/auth/send-code", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export async function registerAuth(input: {
  email: string;
  password: string;
  code: string;
  displayName: string;
  schoolId?: string;
}): Promise<AuthUser> {
  const result = await authRequest<{ user: AuthUser }>("/api/v1/auth/register", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return result.user;
}

export async function loginAuth(email: string, password: string): Promise<AuthUser> {
  const result = await authRequest<{ user: AuthUser }>("/api/v1/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  return result.user;
}

export async function logoutAuth(): Promise<void> {
  await authRequest<{ ok: boolean }>("/api/v1/auth/logout", { method: "POST" });
}

export async function updateAuthProfile(input: {
  displayName: string;
  school: string;
  schoolId?: string;
  major: string;
  avatarDataUrl: string;
  signature: string;
}): Promise<AuthUser> {
  const result = await authRequest<{ user: AuthUser }>("/api/v1/auth/me", {
    method: "PATCH",
    body: JSON.stringify(input),
  });
  return result.user;
}

export async function getCloudWorkspace(
  etag?: string,
): Promise<{ notModified: boolean; etag?: string; snapshot: CloudWorkspaceSnapshot | null }> {
  const timeout = withTimeout(undefined, 12_000);
  try {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (etag) headers["If-None-Match"] = etag;
    if (NATIVE_AUTH) {
      const res = await CapacitorHttp.request({
        url: absoluteAuthUrl("/api/v1/workspace"),
        method: "GET",
        headers,
        connectTimeout: 12_000,
        readTimeout: 12_000,
        responseType: "json",
      });
      if (res.status === 304) return { notModified: true, etag, snapshot: null };
      if (res.status === 401 || res.status === 404) return { notModified: false, snapshot: null };
      if (res.status < 200 || res.status >= 300) {
        const err = nativeErrorBody(res.data);
        throw new UnixApiError(err.message || `工作区同步拉取失败（${res.status}）`, {
          code: err.code,
          status: res.status,
          retryable: res.status >= 500,
        });
      }
      const nextEtag = res.headers?.etag || res.headers?.ETag;
      return { notModified: false, etag: nextEtag, snapshot: res.data as CloudWorkspaceSnapshot };
    }
    const response = await fetch(`${AUTH_BASE}/api/v1/workspace`, {
      credentials: "include",
      headers,
      signal: timeout.signal,
    });
    if (response.status === 304) return { notModified: true, etag, snapshot: null };
    if (response.status === 401 || response.status === 404) return { notModified: false, snapshot: null };
    const snapshot = await readJson<CloudWorkspaceSnapshot>(response);
    return {
      notModified: false,
      etag: response.headers.get("etag") ?? undefined,
      snapshot,
    };
  } finally {
    timeout.cleanup();
  }
}

export async function putCloudWorkspace(
  baseRevision: number,
  workspace: CloudWorkspacePayload,
): Promise<CloudWorkspacePutResult> {
  const timeout = withTimeout(undefined, 15_000);
  const payload = { baseRevision, workspace };
  try {
    if (NATIVE_AUTH) {
      const res = await CapacitorHttp.request({
        url: absoluteAuthUrl("/api/v1/workspace"),
        method: "PUT",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        data: payload,
        connectTimeout: 15_000,
        readTimeout: 15_000,
        responseType: "json",
      });
      if (res.status === 409) {
        const data = (res.data || {}) as { serverSnapshot?: CloudWorkspaceSnapshot };
        if (data.serverSnapshot) {
          return { status: "conflict", serverSnapshot: data.serverSnapshot };
        }
      }
      if (res.status < 200 || res.status >= 300) {
        const err = nativeErrorBody(res.data);
        throw new UnixApiError(err.message || `工作区上传失败（${res.status}）`, {
          code: err.code,
          status: res.status,
          retryable: res.status >= 500,
        });
      }
      return {
        status: "ok",
        snapshot: res.data as CloudWorkspaceSnapshot,
        etag: res.headers?.etag || res.headers?.ETag,
      };
    }
    const response = await fetch(`${AUTH_BASE}/api/v1/workspace`, {
      method: "PUT",
      credentials: "include",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: timeout.signal,
    });
    if (response.status === 409) {
      const body = (await response.json().catch(() => ({}))) as {
        serverSnapshot?: CloudWorkspaceSnapshot;
      };
      if (body.serverSnapshot) {
        return { status: "conflict", serverSnapshot: body.serverSnapshot };
      }
    }
    const snapshot = await readJson<CloudWorkspaceSnapshot>(response);
    return {
      status: "ok",
      snapshot,
      etag: response.headers.get("etag") ?? undefined,
    };
  } finally {
    timeout.cleanup();
  }
}

export async function fetchRemoteSchoolRegistry(
  etag?: string,
): Promise<{ notModified: boolean; etag?: string; payload: RemoteSchoolRegistryPayload | null }> {
  const timeout = withTimeout(undefined, 8_000);
  const headers: Record<string, string> = { Accept: "application/json" };
  if (etag) headers["If-None-Match"] = etag;
  try {
    if (NATIVE_AUTH) {
      const res = await CapacitorHttp.request({
        url: absoluteAuthUrl("/api/v1/schools/registry"),
        method: "GET",
        headers,
        connectTimeout: 8_000,
        readTimeout: 8_000,
        responseType: "json",
      });
      if (res.status === 304) return { notModified: true, etag, payload: null };
      if (res.status < 200 || res.status >= 300) return { notModified: false, payload: null };
      return {
        notModified: false,
        etag: res.headers?.etag || res.headers?.ETag,
        payload: res.data as RemoteSchoolRegistryPayload,
      };
    }
    const response = await fetch(`${AUTH_BASE}/api/v1/schools/registry`, {
      headers,
      signal: timeout.signal,
    });
    if (response.status === 304) return { notModified: true, etag, payload: null };
    if (!response.ok) return { notModified: false, payload: null };
    const payload = (await response.json()) as RemoteSchoolRegistryPayload;
    return {
      notModified: false,
      etag: response.headers.get("etag") ?? undefined,
      payload,
    };
  } catch {
    return { notModified: false, payload: null };
  } finally {
    timeout.cleanup();
  }
}

function requestId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function askPlanner(
  question: string,
  documents: PlannerDocument[],
  signal?: AbortSignal,
): Promise<PlanPreview> {
  const aiConfig = loadAiConfig();
  if (aiConfig.protocol === "local") {
    return localAskPlanner(question, documents);
  }
  if (aiConfig.protocol === "gemini" || aiConfig.protocol === "openai") {
    try {
      return await directAskPlanner(aiConfig, question, documents, signal);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        throw new UnixApiError("请求已取消或等待超时", { code: "ABORTED", retryable: true });
      }
      if (aiConfig.offlineFallback) {
        return localAskPlanner(question, documents);
      }
      throw new UnixApiError(
        err instanceof Error ? err.message : "自定义 API 规划请求失败",
        { retryable: true },
      );
    }
  }

  const timeout = withTimeout(signal);
  try {
    const response = await fetch(`${API_BASE}/api/v1/plan`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        request_type: "plan",
        request_id: requestId("plan"),
        question: question.trim(),
        documents,
      }),
      signal: timeout.signal,
    });
    return await readJson<PlanPreview>(response);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new UnixApiError("请求已取消或等待超时", { code: "ABORTED", retryable: true });
    }
    if (error instanceof UnixApiError) throw error;
    if (aiConfig.offlineFallback) {
      return localAskPlanner(question, documents);
    }
    throw new UnixApiError("无法连接 UniX 云函数，请在个人设置配置你的 API Key", { retryable: true });
  } finally {
    timeout.cleanup();
  }
}

export async function askChat(
  question: string,
  documents: PlannerDocument[] = [],
  signal?: AbortSignal,
): Promise<ChatReply> {
  const aiConfig = loadAiConfig();
  if (aiConfig.protocol === "local") {
    return localAskChat(question, documents);
  }
  if (aiConfig.protocol === "gemini" || aiConfig.protocol === "openai") {
    try {
      return await directAskChat(aiConfig, question, documents, signal);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        throw new UnixApiError("回答请求已取消或等待超时", { code: "ABORTED", retryable: true });
      }
      if (aiConfig.offlineFallback) {
        return localAskChat(question, documents);
      }
      throw new UnixApiError(
        err instanceof Error ? err.message : "自定义 API 对话请求失败",
        { retryable: true },
      );
    }
  }

  const timeout = withTimeout(signal);
  try {
    const response = await fetch(`${API_BASE}/api/v1/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        request_type: "chat",
        request_id: requestId("chat"),
        question: question.trim(),
        documents,
      }),
      signal: timeout.signal,
    });
    return await readJson<ChatReply>(response);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new UnixApiError("回答请求已取消或等待超时", { code: "ABORTED", retryable: true });
    }
    if (error instanceof UnixApiError) throw error;
    if (aiConfig.offlineFallback) {
      return localAskChat(question, documents);
    }
    throw new UnixApiError("无法连接 UniX 云函数，请在个人设置配置你的 API Key", { retryable: true });
  } finally {
    timeout.cleanup();
  }
}

function inputTypeForFile(file: File): "image" | "pdf" | "document" | "text" {
  const extension = file.name.split(".").pop()?.toLowerCase() || "";
  if (["png", "jpg", "jpeg", "webp", "gif"].includes(extension) || file.type.startsWith("image/")) return "image";
  if (extension === "pdf" || file.type === "application/pdf") return "pdf";
  if (extension === "docx" || file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") return "document";
  if (["txt", "md", "markdown", "json"].includes(extension) || file.type.startsWith("text/")) return "text";
  throw new UnixApiError("暂不支持该文件类型，请选择 DOCX、PDF、图片或文本文件", { code: "UNSUPPORTED_FILE" });
}

export async function parseMaterial(
  file: File | null,
  text: string,
  documentId: string,
  signal?: AbortSignal,
): Promise<ParseResult> {
  if (!file && !text.trim()) throw new UnixApiError("请先选择文件或输入文字", { code: "INVALID_REQUEST" });
  const inputType = file ? inputTypeForFile(file) : "text";
  const aiConfig = loadAiConfig();

  if (aiConfig.protocol === "local") {
    const localText = text.trim() || (file && inputType === "text" ? await file.text().catch(() => "") : file?.name || "");
    return localParseMaterial(localText, file?.name || "文本速记", documentId);
  }
  if (aiConfig.protocol === "gemini" || aiConfig.protocol === "openai") {
    try {
      return await directParseMaterial(aiConfig, file, text, documentId, signal);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        throw new UnixApiError("解析请求已取消或等待超时", { code: "ABORTED", retryable: true });
      }
      if (aiConfig.offlineFallback) {
        const localText = text.trim() || (file && inputType === "text" ? await file.text().catch(() => "") : file?.name || "");
        return localParseMaterial(localText, file?.name || "文本速记", documentId);
      }
      throw new UnixApiError(
        err instanceof Error ? err.message : "自定义 API 解析失败",
        { retryable: true },
      );
    }
  }

  const form = new FormData();
  form.append("input_type", inputType);
  form.append("document_id", documentId);
  form.append("request_id", requestId("parse"));
  if (text.trim() && !file) form.append("text", text.trim());
  if (file) form.append("file", file, file.name);
  const timeout = withTimeout(signal);
  try {
    const response = await fetch(`${API_BASE}/api/v1/parse`, {
      method: "POST",
      headers: { Accept: "application/json" },
      body: form,
      signal: timeout.signal,
    });
    return await readJson<ParseResult>(response);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new UnixApiError("解析请求已取消或等待超时", { code: "ABORTED", retryable: true });
    }
    if (error instanceof UnixApiError) throw error;
    if (aiConfig.offlineFallback) {
      const localText = text.trim() || (file && inputType === "text" ? await file.text().catch(() => "") : file?.name || "");
      return localParseMaterial(localText, file?.name || "文本速记", documentId);
    }
    throw new UnixApiError("无法连接 UniX 云函数，请在个人设置配置你的 API Key", { retryable: true });
  } finally {
    timeout.cleanup();
  }
}

export function materialTextFromParse(result: ParseResult) {
  const values = result.fields
    .filter((field) => field.value !== null && field.value !== "")
    .map((field) => `${field.field_name}: ${Array.isArray(field.value) ? field.value.join("、") : String(field.value)}`);
  return values.join("\n") || result.warnings.join("\n") || "云函数已返回解析结果，请人工确认字段。";
}

export type TimetableCourse = {
  title: string;
  weekday: number;
  start: string;
  end: string;
  room: string;
  teacher: string;
  weeks: string;
};

export type TimetableResult = {
  document_id: string;
  status: "成功" | "部分成功" | "失败";
  courses: TimetableCourse[];
  warnings: string[];
  errors: string[];
};

/**
 * Send a timetable screenshot to the dedicated proxy route.
 *
 * The shared /parse route validates a notice/course-assessment schema and
 * rejects timetable output, so the proxy exposes /parse-timetable for this.
 */
export async function parseScheduleScreenshot(
  file: File,
  signal?: AbortSignal,
): Promise<TimetableResult> {
  const aiConfig = loadAiConfig();
  if (aiConfig.protocol === "local") {
    throw new UnixApiError(
      "纯本地模式无法直接识别图片截图；请切换到「粘贴课表文本」或在「AI 引擎配置」中配置 Gemini / Qwen-VL / GLM-4V 视觉模型。",
      { code: "VISION_REQUIRED" },
    );
  }
  if (aiConfig.protocol === "gemini" || aiConfig.protocol === "openai") {
    try {
      return await directParseTimetable(aiConfig, file, signal);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        throw new UnixApiError("课表识别已取消或等待超时", { code: "ABORTED", retryable: true });
      }
      throw new UnixApiError(
        err instanceof Error ? err.message : "视觉模型课表识别失败，请检查模型配置或换一张清晰截图",
        { retryable: true },
      );
    }
  }

  const form = new FormData();
  form.append("input_type", "image");
  form.append("document_id", `schedule-${Date.now()}`);
  form.append("request_id", requestId("schedule"));
  form.append("file", file, file.name);
  const timeout = withTimeout(signal);
  try {
    const response = await fetch(`${API_BASE}/api/v1/parse-timetable`, {
      method: "POST",
      headers: { Accept: "application/json" },
      body: form,
      signal: timeout.signal,
    });
    return await readJson<TimetableResult>(response);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new UnixApiError("课表识别已取消或等待超时", { code: "ABORTED", retryable: true });
    }
    if (error instanceof UnixApiError) throw error;
    throw new UnixApiError(
      "默认云端暂不可用，请点击右上角「配置 AI 引擎」填写你的 Gemini / Qwen-VL / GLM-4V API Key，或使用「粘贴课表文本」离线导入",
      { retryable: true },
    );
  } finally {
    timeout.cleanup();
  }
}


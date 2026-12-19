import {
  Check,
  ChevronDown,
  ChevronUp,
  Cpu,
  Eye,
  EyeOff,
  Loader2,
  ShieldCheck,
  Sparkles,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  AI_PRESETS,
  getActiveEngineSummary,
  getPresetMeta,
  loadAiConfig,
  saveAiConfig,
  testAiConnection,
  type AiEngineConfig,
  type AiPresetId,
} from '../services/aiProvider';
import { useAuraStore } from '../state/useAuraStore';
import { triggerSensory } from '../utils/sensory';

export interface AiEngineModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

export function AiEngineModal({ open, onClose }: Readonly<AiEngineModalProps>) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { actions } = useAuraStore();

  const [draft, setDraft] = useState<AiEngineConfig>(() => loadAiConfig());
  const [showKey, setShowKey] = useState(false);
  const [showVisionKey, setShowVisionKey] = useState(false);
  const [visionAdvancedOpen, setVisionAdvancedOpen] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };
    const handleCancel = (event: Event) => {
      event.preventDefault();
      onClose();
    };
    dialog.addEventListener('close', handleClose);
    dialog.addEventListener('cancel', handleCancel);

    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const rect = dialog.getBoundingClientRect();
      return (
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      );
    };
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        onClose();
      }
      pressedOutside = false;
    };

    if (!('closedBy' in HTMLDialogElement.prototype)) {
      dialog.addEventListener('pointerdown', onPointerDown);
      dialog.addEventListener('pointerup', onPointerUp);
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, [onClose]);

  useEffect(() => {
    if (open) {
      const current = loadAiConfig();
      setDraft(current);
      setShowKey(false);
      setShowVisionKey(false);
      setVisionAdvancedOpen(
        current.preset === 'deepseek' || current.visionProtocol !== 'same',
      );
      setTesting(false);
      setTestResult(null);
    }
  }, [open]);

  const presetMeta = getPresetMeta(draft.preset);
  const summary = getActiveEngineSummary(draft);
  const isDirectApi = draft.protocol === 'gemini' || draft.protocol === 'openai';

  const handleSelectPreset = (id: AiPresetId) => {
    const meta = getPresetMeta(id);
    setTestResult(null);
    setDraft((prev) => ({
      ...prev,
      preset: meta.id,
      protocol: meta.protocol,
      baseUrl: meta.baseUrl,
      textModel: meta.textModel,
      visionModel: meta.visionModel,
      apiKey: meta.protocol === 'local' || meta.protocol === 'proxy' ? prev.apiKey : prev.apiKey,
    }));
    if (id === 'deepseek' && !draft.visionModel && !meta.visionModel) {
      setVisionAdvancedOpen(true);
    } else if (meta.supportsVision && draft.visionProtocol === 'same') {
      setVisionAdvancedOpen(false);
    }
    triggerSensory('tick');
  };

  const applyVisionPartner = (partner: 'gemini' | 'qwen' | 'glm') => {
    setTestResult(null);
    if (partner === 'gemini') {
      setDraft((prev) => ({
        ...prev,
        visionProtocol: 'gemini',
        visionBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
        visionModel: 'gemini-2.5-flash',
      }));
    } else if (partner === 'qwen') {
      setDraft((prev) => ({
        ...prev,
        visionProtocol: 'openai',
        visionBaseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
        visionModel: 'qwen-vl-max',
      }));
    } else {
      setDraft((prev) => ({
        ...prev,
        visionProtocol: 'openai',
        visionBaseUrl: 'https://open.bigmodel.cn/api/paas/v4',
        visionModel: 'glm-4v-flash',
      }));
    }
    triggerSensory('tick');
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await testAiConnection(draft);
      setTestResult({ ok: res.ok, message: res.message });
      triggerSensory(res.ok ? 'confirm' : 'dismiss');
    } finally {
      setTesting(false);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const saved = saveAiConfig(draft);
    const savedSummary = getActiveEngineSummary(saved);
    triggerSensory('confirm');
    actions.triggerToast(`AI 引擎已切换至：${savedSummary.label}`, 'emerald');
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      data-testid="ai-engine-modal"
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby="ai-engine-modal-title"
      className="liquid-glass-strong m-auto max-h-[88dvh] w-[calc(100%-1.5rem)] max-w-[366px] overflow-y-auto overflow-x-hidden overscroll-contain rounded-monolith border border-specular-border-hot p-4 text-on-surface shadow-monolith backdrop:overflow-hidden backdrop:overscroll-contain backdrop:bg-surface/80 backdrop:backdrop-blur-sm"
    >
      {open && (
        <form onSubmit={handleSave} className="space-y-3" noValidate>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <span className="font-mono text-[10px] tracking-[0.18em] text-cyan-aurora uppercase">
                UNIX / HYBRID AI ROUTER
              </span>
              <h1
                id="ai-engine-modal-title"
                className="text-base font-bold text-on-surface"
              >
                AI 模型与课表视觉引擎
              </h1>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭 AI 引擎配置"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/5 text-on-surface-variant hover:text-on-surface"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Active Engine Telemetry Summary */}
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-white/15 bg-surface/70 px-3 py-2">
            <div className="flex min-w-0 items-center gap-2">
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border ${
                  summary.ready
                    ? 'border-emerald-aurora/45 bg-emerald-aurora/15 text-emerald-aurora'
                    : 'border-secondary/45 bg-secondary/15 text-amber-gold'
                }`}
              >
                <Cpu className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0">
                <strong className="block truncate text-xs text-on-surface">
                  {summary.label}
                </strong>
                <span className="block truncate font-mono text-[10px] text-on-surface-variant">
                  {summary.hasVision ? '支持课表截图视觉识别 + 语义规划' : '文本解析与检索（课表可粘贴/配视觉模型）'}
                </span>
              </div>
            </div>
            <span
              className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[9.5px] ${
                summary.hasVision
                  ? 'border border-cyan-aurora/40 bg-cyan-aurora/15 text-cyan-aurora'
                  : 'border border-white/15 bg-white/5 text-on-surface-variant'
              }`}
            >
              {summary.hasVision ? '视觉就绪' : '纯文本'}
            </span>
          </div>

          {/* Preset Selector Grid */}
          <div>
            <span className="mb-1.5 block text-[11px] font-medium text-on-surface-variant">
              选择模型通道（直连你的 API 或本地离线）
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {AI_PRESETS.map((preset) => {
                const selected = draft.preset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`ai-preset-${preset.id}`}
                    onClick={() => handleSelectPreset(preset.id)}
                    className={`flex flex-col items-start rounded-xl border px-2.5 py-2 text-left transition-colors ${
                      selected
                        ? 'border-cyan-aurora/60 bg-cyan-aurora/15 text-on-surface shadow-glow-cyan'
                        : 'border-white/10 bg-surface/65 text-on-surface-variant hover:border-white/25 hover:text-on-surface'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      <strong className="truncate text-[11.5px] font-semibold">
                        {preset.shortLabel}
                      </strong>
                      {preset.supportsVision && (
                        <span className="shrink-0 rounded bg-emerald-aurora/15 px-1 py-0.5 font-mono text-[8.5px] text-emerald-aurora">
                          VL
                        </span>
                      )}
                    </div>
                    <span className="mt-0.5 truncate w-full text-[9.5px] opacity-80">
                      {preset.id === 'gemini'
                        ? '推荐 · 免费/Pro赠金'
                        : preset.id === 'qwen'
                          ? '阿里云百炼 · 高精课表'
                          : preset.id === 'glm'
                            ? '智谱 · Flash 双模型'
                            : preset.id === 'deepseek'
                              ? '推理强 · 支持v4.1flash识图'
                              : preset.id === 'siliconflow'
                                ? '单 Key 双模型'
                                : preset.id === 'custom'
                                  ? 'OneAPI / 中转站'
                                  : preset.id === 'local'
                                    ? '零网络 · 规则提取'
                                    : '项目原云函数'}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 rounded-xl border border-white/10 bg-surface/50 px-2.5 py-1.5 text-[10.5px] leading-relaxed text-on-surface-variant">
              {presetMeta.note}
            </p>
          </div>

          {/* Direct API Fields */}
          {isDirectApi && (
            <div className="space-y-2.5 rounded-2xl border border-white/15 bg-surface/60 p-3">
              <label className="block">
                <span className="mb-1 flex items-center justify-between text-[11px] text-on-surface-variant">
                  <span>API Key</span>
                  <span className="font-mono text-[9.5px] text-emerald-aurora">
                    {draft.protocol === 'gemini' ? 'Gemini Native' : 'OpenAI 兼容'}
                  </span>
                </span>
                <div className="relative flex items-center">
                  <input
                    type={showKey ? 'text' : 'password'}
                    name="aiApiKey"
                    data-testid="ai-api-key-input"
                    autoComplete="off"
                    value={draft.apiKey}
                    onChange={(e) => {
                      setDraft((prev) => ({ ...prev, apiKey: e.target.value }));
                      setTestResult(null);
                    }}
                    placeholder={
                      draft.protocol === 'gemini'
                        ? '粘贴 AIza... (Google AI Studio Key)'
                        : '粘贴 sk-... API Key'
                    }
                    className="w-full min-w-0 rounded-xl border border-white/15 bg-surface/85 py-2 pl-3 pr-9 font-mono text-xs text-on-surface placeholder:text-on-surface-muted outline-none focus:border-cyan-aurora/60"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((v) => !v)}
                    aria-label={showKey ? '隐藏 API Key' : '显示 API Key'}
                    className="absolute right-2 flex h-6 w-6 items-center justify-center rounded-lg text-on-surface-muted hover:text-on-surface"
                  >
                    {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </label>

              <label className="block">
                <span className="mb-1 block text-[11px] text-on-surface-variant">
                  接口 Base URL
                </span>
                <input
                  type="url"
                  name="aiBaseUrl"
                  value={draft.baseUrl}
                  onChange={(e) => {
                    setDraft((prev) => ({ ...prev, baseUrl: e.target.value }));
                    setTestResult(null);
                  }}
                  placeholder="https://..."
                  className="w-full min-w-0 rounded-xl border border-white/15 bg-surface/85 px-3 py-1.5 font-mono text-[11px] text-on-surface placeholder:text-on-surface-muted outline-none focus:border-cyan-aurora/60"
                />
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="mb-1 block text-[10.5px] text-on-surface-variant">
                    文本 / 规划模型
                  </span>
                  <input
                    name="aiTextModel"
                    value={draft.textModel}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, textModel: e.target.value }))
                    }
                    placeholder="gemini-2.5-flash"
                    className="w-full min-w-0 rounded-xl border border-white/15 bg-surface/85 px-2.5 py-1.5 font-mono text-[11px] text-on-surface outline-none focus:border-cyan-aurora/60"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10.5px] text-on-surface-variant">
                    课表截图视觉模型
                  </span>
                  <input
                    name="aiVisionModel"
                    value={draft.visionModel}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, visionModel: e.target.value }))
                    }
                    placeholder="如 qwen-vl-max"
                    className="w-full min-w-0 rounded-xl border border-white/15 bg-surface/85 px-2.5 py-1.5 font-mono text-[11px] text-on-surface outline-none focus:border-cyan-aurora/60"
                  />
                </label>
              </div>

              {/* Optional dedicated Vision endpoint (ideal for DeepSeek text + Gemini/Qwen-VL/GLM-4V vision) */}
              <div className="border-t border-white/10 pt-2">
                <button
                  type="button"
                  onClick={() => setVisionAdvancedOpen((v) => !v)}
                  className="flex w-full items-center justify-between text-[11px] font-medium text-cyan-aurora"
                >
                  <span className="flex items-center gap-1">
                    <Sparkles className="h-3 w-3" />
                    独立课表视觉接口（可选·如 DeepSeek 搭档识图）
                  </span>
                  {visionAdvancedOpen ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>

                {visionAdvancedOpen && (
                  <div className="mt-2 space-y-2 rounded-xl border border-white/10 bg-surface/70 p-2.5">
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({ ...prev, visionProtocol: 'same' }))
                        }
                        className={`rounded-full border px-2 py-0.5 text-[10px] ${
                          draft.visionProtocol === 'same'
                            ? 'border-cyan-aurora/60 bg-cyan-aurora/15 text-cyan-aurora'
                            : 'border-white/10 bg-white/5 text-on-surface-variant'
                        }`}
                      >
                        跟随主接口
                      </button>
                      <button
                        type="button"
                        onClick={() => applyVisionPartner('gemini')}
                        className="rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] text-on-surface hover:border-cyan-aurora/45"
                      >
                        配 Gemini 视觉
                      </button>
                      <button
                        type="button"
                        onClick={() => applyVisionPartner('qwen')}
                        className="rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] text-on-surface hover:border-cyan-aurora/45"
                      >
                        配通义 Qwen-VL
                      </button>
                      <button
                        type="button"
                        onClick={() => applyVisionPartner('glm')}
                        className="rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] text-on-surface hover:border-cyan-aurora/45"
                      >
                        配智谱 GLM-4V
                      </button>
                    </div>

                    {draft.visionProtocol !== 'same' && (
                      <>
                        <input
                          type="url"
                          name="aiVisionBaseUrl"
                          value={draft.visionBaseUrl}
                          onChange={(e) =>
                            setDraft((prev) => ({ ...prev, visionBaseUrl: e.target.value }))
                          }
                          placeholder="视觉接口 Base URL"
                          className="w-full min-w-0 rounded-lg border border-white/15 bg-surface/85 px-2.5 py-1.5 font-mono text-[10.5px] text-on-surface outline-none focus:border-cyan-aurora/60"
                        />
                        <div className="relative flex items-center">
                          <input
                            type={showVisionKey ? 'text' : 'password'}
                            name="aiVisionApiKey"
                            autoComplete="off"
                            value={draft.visionApiKey}
                            onChange={(e) =>
                              setDraft((prev) => ({ ...prev, visionApiKey: e.target.value }))
                            }
                            placeholder="视觉接口专属 API Key（留空则复用主 Key）"
                            className="w-full min-w-0 rounded-lg border border-white/15 bg-surface/85 py-1.5 pl-2.5 pr-8 font-mono text-[10.5px] text-on-surface outline-none focus:border-cyan-aurora/60"
                          />
                          <button
                            type="button"
                            onClick={() => setShowVisionKey((v) => !v)}
                            aria-label={showVisionKey ? '隐藏视觉 Key' : '显示视觉 Key'}
                            className="absolute right-1.5 text-on-surface-muted hover:text-on-surface"
                          >
                            {showVisionKey ? (
                              <EyeOff className="h-3.5 w-3.5" />
                            ) : (
                              <Eye className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Offline fallback toggle (aria-pressed button) */}
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-surface/55 px-3 py-2">
            <div className="flex min-w-0 items-center gap-2">
              {draft.offlineFallback ? (
                <WifiOff className="h-4 w-4 shrink-0 text-emerald-aurora" />
              ) : (
                <Wifi className="h-4 w-4 shrink-0 text-on-surface-muted" />
              )}
              <div className="min-w-0">
                <strong className="block text-[11.5px] font-medium text-on-surface">
                  网络不可达时本地规则兜底
                </strong>
                <span className="block truncate text-[10px] text-on-surface-variant">
                  断网或云函数异常时自动启用本地解析与检索
                </span>
              </div>
            </div>
            <button
              type="button"
              aria-pressed={draft.offlineFallback}
              aria-label={
                draft.offlineFallback ? '关闭本地离线兜底' : '开启本地离线兜底'
              }
              onClick={() =>
                setDraft((prev) => ({ ...prev, offlineFallback: !prev.offlineFallback }))
              }
              className={`relative h-6 w-10 shrink-0 rounded-full border transition-colors ${
                draft.offlineFallback
                  ? 'border-emerald-aurora/60 bg-emerald-aurora/35'
                  : 'border-white/15 bg-surface-elevated'
              }`}
            >
              <span
                className={`block h-4 w-4 rounded-full bg-on-surface transition-transform ${
                  draft.offlineFallback ? 'translate-x-4' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center gap-1.5 px-1 text-[10px] text-on-surface-muted">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-aurora" />
            <span>API Key 仅保存在本机，Android 原生直连目标接口，不经第三方中转。</span>
          </div>

          {testResult && (
            <p
              role="status"
              data-testid="ai-engine-test-status"
              className={`rounded-xl border px-3 py-2 text-[11px] ${
                testResult.ok
                  ? 'border-emerald-aurora/40 bg-emerald-aurora/12 text-emerald-aurora'
                  : 'border-primary/40 bg-primary/15 text-primary'
              }`}
            >
              {testResult.message}
            </p>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              data-testid="ai-engine-test-btn"
              disabled={testing}
              onClick={() => void handleTest()}
              className="inline-flex items-center gap-1.5 rounded-full border border-cyan-aurora/40 bg-cyan-aurora/12 px-3.5 py-2 text-xs font-medium text-cyan-aurora transition-colors hover:bg-cyan-aurora/20 disabled:opacity-50"
            >
              {testing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Wifi className="h-3.5 w-3.5" />
              )}
              {testing ? '测试中...' : '测试连接'}
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-white/15 bg-surface/65 px-3.5 py-2 text-xs font-medium text-on-surface-variant"
              >
                取消
              </button>
              <button
                type="submit"
                data-testid="ai-engine-save-btn"
                className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-cyan-aurora to-emerald-aurora px-4 py-2 text-xs font-bold text-on-secondary shadow-glow-cyan"
              >
                <Check className="h-3.5 w-3.5" />
                保存配置
              </button>
            </div>
          </div>
        </form>
      )}
    </dialog>
  );
}

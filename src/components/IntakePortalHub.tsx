import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  Camera,
  CheckCircle2,
  Cpu,
  FileText,
  Loader2,
  ScanLine,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  getActiveEngineSummary,
  loadAiConfig,
  requestOpenAiSettings,
  subscribeAiConfig,
  type AiEngineConfig,
} from '../services/aiProvider';
import type { MaterialFolder, MaterialItem, ReconcileDiffNode } from '../types/aura';

export interface IntakePortalHubProps {
  readonly reconcileDiffs: ReconcileDiffNode[];
  readonly folders: MaterialFolder[];
  readonly onUploadFile: (
    file: File,
    extraText?: string,
    folderId?: string | null,
    signal?: AbortSignal,
  ) => Promise<MaterialItem>;
  readonly onParseText: (
    text: string,
    channelLabel?: string,
    folderId?: string | null,
    signal?: AbortSignal,
  ) => Promise<MaterialItem>;
}

const SPECTRUM_HEIGHTS = [42, 75, 58, 92, 65, 86, 48, 70, 96, 54, 78, 40, 88, 62, 50, 82, 44, 68];

export function IntakePortalHub({
  reconcileDiffs,
  folders,
  onUploadFile,
  onParseText,
}: Readonly<IntakePortalHubProps>) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  const [isProcessing, setIsProcessing] = useState(false);
  const [processingLabel, setProcessingLabel] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [selectedFolderId, setSelectedFolderId] = useState<string>('none');
  const [dragActive, setDragActive] = useState(false);
  const [aiConfig, setAiConfig] = useState<AiEngineConfig>(() => loadAiConfig());

  useEffect(() => subscribeAiConfig(setAiConfig), []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      const controller = abortRef.current;
      abortRef.current = null;
      controller?.abort();
    };
  }, []);

  const activeFolders = folders.filter((f) => !f.archived);

  const cancelCurrentRequest = () => {
    const controller = abortRef.current;
    abortRef.current = null;
    controller?.abort();
    setIsProcessing(false);
    setProcessingLabel('');
    setErrorMsg('已取消本次光学/云端解析请求');
  };

  const handleFilePicked = async (file: File, channelName: string) => {
    if (isProcessing || abortRef.current) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setErrorMsg('');
    setIsProcessing(true);
    setProcessingLabel(`${channelName} · ${file.name}`);

    try {
      await onUploadFile(
        file,
        '',
        selectedFolderId === 'none' ? null : selectedFolderId,
        controller.signal,
      );
    } catch (err) {
      if (!mountedRef.current || abortRef.current !== controller) return;
      if (controller.signal.aborted) {
        setErrorMsg('已取消本次解析');
      } else {
        setErrorMsg(
          err instanceof Error ? err.message : '解析连接异常，已尝试保留本地原始记录',
        );
      }
    } finally {
      if (mountedRef.current && abortRef.current === controller) {
        abortRef.current = null;
        setIsProcessing(false);
        setProcessingLabel('');
      }
    }
  };

  const handleSubmitPasteText = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = pasteText.trim();
    if (!trimmed || isProcessing || abortRef.current) return;

    const controller = new AbortController();
    abortRef.current = controller;
    setErrorMsg('');
    setIsProcessing(true);
    setProcessingLabel('文本速记 · 语义解析');

    try {
      await onParseText(
        trimmed,
        '文本速记',
        selectedFolderId === 'none' ? null : selectedFolderId,
        controller.signal,
      );
      if (mountedRef.current && abortRef.current === controller) {
        setPasteText('');
        setPasteOpen(false);
      }
    } catch (err) {
      if (!mountedRef.current || abortRef.current !== controller) return;
      if (controller.signal.aborted) {
        setErrorMsg('已取消本次解析');
      } else {
        setErrorMsg(
          err instanceof Error ? err.message : '文本解析异常，请检查内容后重试',
        );
      }
    } finally {
      if (mountedRef.current && abortRef.current === controller) {
        abortRef.current = null;
        setIsProcessing(false);
        setProcessingLabel('');
      }
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    if (isProcessing || abortRef.current) return;
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleFilePicked(file, '拖拽上传');
    }
  };

  const visibleDiffs = reconcileDiffs.slice(0, 2);

  return (
    <div className="flex flex-col gap-2.5">
      {/* Hidden File & Camera Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        className="sr-only"
        aria-label="选择文件上传"
        accept=".docx,.pdf,.jpg,.jpeg,.png,.webp,.gif,.txt,.md,.markdown"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void handleFilePicked(file, '文件导入');
        }}
      />
      <input
        ref={cameraInputRef}
        type="file"
        className="sr-only"
        aria-label="拍摄或选择图片"
        accept="image/*"
        capture="environment"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void handleFilePicked(file, '相机光学扫描');
        }}
      />

      {/* Top Status Pill — zero-blur kinetic-glass to avoid WebView blur stall on route mount */}
      <div className="kinetic-glass flex items-center justify-between gap-2 rounded-full px-3.5 py-2">
        <div className="flex items-center gap-2">
          <ScanLine className="h-4 w-4 text-cyan-aurora" />
          <span className="text-xs font-semibold text-on-surface">多模态导入台</span>
        </div>

        {isProcessing ? (
          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-aurora/45 bg-cyan-aurora/15 px-2.5 py-0.5 font-mono text-[10px] text-cyan-aurora">
              <Loader2 className="h-3 w-3 animate-spin" />
              解析中
            </span>
            <button
              type="button"
              onClick={cancelCurrentRequest}
              className="rounded-full border border-primary/40 bg-primary/15 px-2 py-0.5 text-[10px] font-medium text-primary"
            >
              取消
            </button>
          </div>
        ) : (
          <button
            type="button"
            data-testid="portal-ai-engine-btn"
            onClick={() => requestOpenAiSettings()}
            className="inline-flex max-w-[185px] items-center gap-1.5 rounded-full border border-emerald-aurora/35 bg-emerald-aurora/12 px-2.5 py-0.5 font-mono text-[10px] text-emerald-aurora transition-colors hover:border-cyan-aurora/55 hover:text-cyan-aurora"
          >
            <Cpu className="h-3 w-3 shrink-0" />
            <span className="truncate">
              {aiConfig.protocol === 'proxy'
                ? 'AI 引擎设置'
                : getActiveEngineSummary(aiConfig).label}
            </span>
          </button>
        )}
      </div>

      {/* Compass-Reticle Concentric Luminous AI Intake Portal (isolated paint containment + zero backdrop-blur over rotating SVG) */}
      <div
        data-testid="portal-compass-hub"
        onDragOver={(e) => {
          e.preventDefault();
          if (isProcessing || abortRef.current) {
            setDragActive(false);
            return;
          }
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
        className="relative flex flex-col items-center py-0.5 [contain:layout_style_paint]"
      >
        <div className="relative flex h-44 w-44 items-center justify-center">
          <svg
            aria-hidden="true"
            className="radar-spin pointer-events-none absolute inset-0 h-full w-full will-change-transform"
            viewBox="0 0 192 192"
          >
            <circle
              cx="96"
              cy="96"
              r="88"
              fill="none"
              stroke={dragActive ? 'rgba(6,182,212,0.7)' : 'rgba(6,182,212,0.3)'}
              strokeWidth="1.2"
              strokeDasharray="3 7"
            />
            <circle
              cx="96"
              cy="96"
              r="72"
              fill="none"
              stroke="rgba(16,185,129,0.28)"
              strokeWidth="1"
              strokeDasharray="10 6"
            />
          </svg>

          <div
            aria-hidden="true"
            className="portal-pulse-ring pointer-events-none absolute inset-6 rounded-full border border-cyan-aurora/35"
          />

          <button
            type="button"
            disabled={isProcessing}
            onClick={() => fileInputRef.current?.click()}
            className="kinetic-glass-strong relative z-10 flex h-28 w-28 flex-col items-center justify-center rounded-full border border-cyan-aurora/45 p-2.5 text-center shadow-glow-cyan transition-transform active:scale-95 disabled:opacity-75"
          >
            <div className="mb-1 flex h-8 w-8 items-center justify-center rounded-xl border border-cyan-aurora/40 bg-cyan-aurora/15 text-cyan-aurora">
              {isProcessing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ScanLine className="h-4 w-4" />
              )}
            </div>
            <span className="text-[11px] font-medium leading-tight text-on-surface">
              {isProcessing ? '正在解析...' : '上传或拍摄通知'}
            </span>
          </button>
        </div>

        {/* 3 Curved Channel Trigger Buttons */}
        <div className="-mt-2 flex items-center justify-center gap-2">
          <button
            type="button"
            data-testid="portal-upload-file-btn"
            disabled={isProcessing}
            onClick={() => fileInputRef.current?.click()}
            className="kinetic-glass inline-flex items-center gap-1.5 rounded-full border border-white/15 px-3 py-1.5 text-xs font-medium text-on-surface transition-all hover:border-cyan-aurora/50 hover:text-cyan-aurora active:scale-95 disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5 text-cyan-aurora" />
            <span>上传文件</span>
          </button>

          <button
            type="button"
            disabled={isProcessing}
            onClick={() => cameraInputRef.current?.click()}
            className="kinetic-glass translate-y-2 inline-flex items-center gap-1.5 rounded-full border border-white/15 px-3 py-1.5 text-xs font-medium text-on-surface transition-all hover:border-emerald-aurora/50 hover:text-emerald-aurora active:scale-95 disabled:opacity-50"
          >
            <Camera className="h-3.5 w-3.5 text-emerald-aurora" />
            <span>拍照扫描</span>
          </button>

          <button
            type="button"
            data-testid="portal-paste-text-btn"
            disabled={isProcessing}
            onClick={() => {
              setErrorMsg('');
              setPasteOpen((v) => !v);
            }}
            className={`kinetic-glass inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-all active:scale-95 disabled:opacity-50 ${
              pasteOpen
                ? 'border-secondary/50 bg-secondary/15 text-amber-gold'
                : 'border-white/15 text-on-surface hover:border-secondary/50 hover:text-amber-gold'
            }`}
          >
            <FileText className="h-3.5 w-3.5 text-amber-gold" />
            <span>粘贴文本</span>
          </button>
        </div>
      </div>

      {/* Processing / Error Banner */}
      {(processingLabel || errorMsg) && (
        <div
          className={`flex items-center justify-between gap-2 rounded-2xl border px-3 py-2 text-xs ${
            errorMsg
              ? 'border-primary/35 bg-primary/10 text-primary'
              : 'border-cyan-aurora/35 bg-cyan-aurora/10 text-cyan-aurora'
          }`}
        >
          <span className="flex min-w-0 items-center gap-2 truncate">
            {errorMsg ? (
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
            )}
            <span className="truncate">{errorMsg || `正在处理：${processingLabel}`}</span>
          </span>
          {errorMsg && (
            <button
              type="button"
              aria-label="关闭提示"
              onClick={() => setErrorMsg('')}
              className="shrink-0 text-on-surface-variant hover:text-on-surface"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Text Paste Drawer */}
      <AnimatePresence>
        {pasteOpen && (
          <motion.form
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            onSubmit={handleSubmitPasteText}
            className="liquid-glass-strong overflow-hidden rounded-2xl border border-secondary/35 p-3 shadow-monolith"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10.5px] tracking-wider text-amber-gold uppercase">
                文本速记解析 · TEXT INTAKE
              </span>
              <button
                type="button"
                aria-label="收起文本输入"
                onClick={() => setPasteOpen(false)}
                className="text-on-surface-variant hover:text-on-surface"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <textarea
              autoFocus
              rows={3}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder="粘贴教务通知、课程作业要求或考试变更文本，如：12月10日 14:00 教三201 线性代数期中测验..."
              className="mt-2 w-full rounded-xl border border-white/15 bg-surface/75 p-2.5 text-xs text-on-surface placeholder:text-on-surface-muted outline-none focus:border-secondary/60"
            />
            <div className="mt-2 flex items-center justify-between gap-2">
              <select
                aria-label="选择入库文件夹"
                value={selectedFolderId}
                onChange={(e) => setSelectedFolderId(e.target.value)}
                className="max-w-[160px] rounded-full border border-white/15 bg-surface/80 px-2.5 py-1 text-[11px] text-on-surface-variant outline-none"
              >
                <option value="none">存入未归档</option>
                {activeFolders.map((fl) => (
                  <option key={fl.id} value={fl.id}>
                    {fl.name}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={!pasteText.trim() || isProcessing}
                className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-secondary to-amber-gold px-3.5 py-1.5 text-xs font-bold text-on-secondary shadow-glow-amber disabled:opacity-40"
              >
                <span>解析并入库</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {/* 18-Bar Optical Parsing Spectrum Bar */}
      <div
        data-testid="portal-spectrum-18"
        className="kinetic-glass flex items-center justify-between gap-3 rounded-2xl border border-white/12 px-3.5 py-2 [contain:layout_style_paint]"
      >
        <div className="flex h-5 items-end gap-1" aria-hidden="true">
          {SPECTRUM_HEIGHTS.map((pct, i) => (
            <span
              key={i}
              className={`eq-bar w-1 rounded-full bg-gradient-to-t ${
                isProcessing
                  ? 'from-secondary to-cyan-aurora'
                  : 'from-cyan-aurora to-emerald-aurora'
              }`}
              style={{
                height: `${pct}%`,
                animationDelay: `${(i % 6) * 0.14}s`,
                animationDuration: isProcessing ? '0.65s' : '1.4s',
              }}
            />
          ))}
        </div>
        <span className="font-mono text-[10px] tracking-wider text-cyan-aurora tabular-nums">
          {isProcessing ? '18 通道光学解析中' : '18 通道引擎就绪'}
        </span>
      </div>

      {/* Kinetic 3-Node Vertical Diff Telemetry Stream */}
      <div data-testid="portal-diff-stream" className="cv-section space-y-2">
        <div className="flex items-center justify-between px-1 text-[11px] font-medium text-on-surface-variant">
          <span>最近识别与同步记录</span>
          <span className="font-mono text-[10px] text-cyan-aurora">{reconcileDiffs.length + 1} 条动态</span>
        </div>

        <div className="relative pl-5">
          <div
            aria-hidden="true"
            className="absolute top-3 bottom-3 left-[6px] w-[2px] overflow-hidden rounded-full bg-gradient-to-b from-secondary via-emerald-aurora to-cyan-aurora/30"
          >
            <div className="photon-beam h-10 w-full rounded-full bg-gradient-to-b from-transparent via-white to-transparent" />
          </div>

          <div className="space-y-2">
            {visibleDiffs.map((diff) => {
              const isPending = diff.status === 'pending';
              return (
                <div key={diff.id} className="relative">
                  <span
                    className={`absolute -left-[19px] top-3.5 h-3 w-3 rounded-full ring-4 ring-surface ${
                      isPending
                        ? 'bg-secondary shadow-glow-amber'
                        : 'bg-emerald-aurora shadow-glow-emerald'
                    }`}
                  />
                  <div className="kinetic-glass rounded-2xl border border-white/12 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] text-cyan-aurora tabular-nums">
                        {diff.timestampLabel}
                      </span>
                      {isPending ? (
                        <Link
                          to="/"
                          className="rounded-full border border-secondary/45 bg-secondary/15 px-2.5 py-0.5 text-[10px] font-semibold text-amber-gold"
                        >
                          待审阅
                        </Link>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-aurora/40 bg-emerald-aurora/12 px-2.5 py-0.5 text-[10px] font-medium text-emerald-aurora">
                          <CheckCircle2 className="h-3 w-3" />
                          已合并至时光轨
                        </span>
                      )}
                    </div>

                    <h3 className="mt-1 text-xs font-bold text-on-surface">{diff.title}</h3>

                    <div className="mt-1.5 flex flex-wrap items-center gap-2 rounded-xl bg-surface/65 px-2.5 py-1.5 font-mono text-[11px]">
                      {diff.fromValue && (
                        <>
                          <span className="text-primary line-through">{diff.fromValue}</span>
                          <ArrowRight className="h-3 w-3 text-on-surface-variant" />
                        </>
                      )}
                      <span className="rounded-md border border-emerald-aurora/35 bg-emerald-aurora/15 px-2 py-0.5 text-emerald-aurora">
                        {diff.toValue}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}

            <div className="relative">
              <span className="absolute -left-[19px] top-3.5 h-3 w-3 rounded-full bg-cyan-aurora ring-4 ring-surface shadow-glow-cyan" />
              <div className="kinetic-glass flex items-center justify-between rounded-2xl border border-white/12 px-3 py-2.5">
                <div>
                  <h3 className="text-xs font-bold text-on-surface">资料库与时光轨联动</h3>
                  <span className="font-mono text-[10px] text-on-surface-variant">
                    支持离线保留原件与增量校准
                  </span>
                </div>
                <Link
                  to="/vault"
                  className="rounded-full border border-cyan-aurora/35 bg-cyan-aurora/12 px-2.5 py-0.5 text-[10px] font-medium text-cyan-aurora"
                >
                  查看卷宗
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

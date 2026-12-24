import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';

export interface ErrorBoundaryProps {
  readonly children: ReactNode;
  readonly scopeLabel?: string;
}

interface ErrorBoundaryState {
  readonly hasError: boolean;
  readonly message: string;
}

/**
 * Apple HIG 风格容错边界：防止单个视图或数据异常导致整个应用白屏，支持原地一键恢复。
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message = error instanceof Error ? error.message : '视图渲染遇到意外状态';
    return { hasError: true, message };
  }

  componentDidCatch(_error: unknown, _info: ErrorInfo) {
    // 静默捕获并交由恢复界面呈现，避免未捕获异常触发整页崩溃
  }

  private readonly handleReset = () => {
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        data-testid="error-boundary-fallback"
        className="mx-auto my-8 flex w-full max-w-[358px] flex-col items-center rounded-[24px] prism-surface-card p-6 text-center"
      >
        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-primary/12 text-primary">
          <AlertTriangle className="h-5 w-5" />
        </div>
        <h2 className="mt-3 font-display text-base font-semibold text-on-surface">
          {this.props.scopeLabel ? `${this.props.scopeLabel}暂时不可用` : '页面遇到一点小问题'}
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-on-surface-variant">
          {this.state.message || '本地数据已安全保留，点击下方按钮即可重新加载当前视图。'}
        </p>
        <button
          type="button"
          onClick={this.handleReset}
          className="mt-4 inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full bg-prism-accent px-5 py-2 text-xs font-semibold text-white transition-transform active:scale-95"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          重新加载视图
        </button>
      </div>
    );
  }
}

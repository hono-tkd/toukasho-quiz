import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || '予期しないエラーが発生しました',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('App ErrorBoundary caught:', error, info);
  }

  private handleReload = () => {
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  render(): ReactNode {
    if (this.state.hasError) {
      let friendly = '通信または権限エラーが発生しました。再読み込みしてもう一度お試しください。';
      try {
        const parsed = JSON.parse(this.state.message) as { error?: string };
        if (parsed.error && parsed.error.includes('Quota exceeded')) {
          friendly =
            'データベースの1日の無料利用上限に達しました。翌日のリセット後に再度ご利用ください。';
        } else if (parsed.error && parsed.error.includes('permission')) {
          friendly = 'アクセス権限の確認が必要です。再ログインするか主催者にお問い合わせください。';
        }
      } catch {
        // Non-JSON error message
      }

      return (
        <div className="min-h-dvh bg-slate-50 flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-4">
            <h1 className="text-lg font-bold text-slate-900">画面の表示に問題が発生しました</h1>
            <p className="text-sm text-slate-600 leading-relaxed">{friendly}</p>
            <button
              type="button"
              onClick={this.handleReload}
              className="w-full min-h-[48px] rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 active:scale-[0.98] transition-transform cursor-pointer"
            >
              ページを再読み込み
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

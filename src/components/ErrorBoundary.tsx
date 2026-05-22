'use client';
import React from 'react';

interface Props { children: React.ReactNode; fallback?: React.ReactNode; }
interface State { hasError: boolean; error: Error | null; }

export default class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    // Log to console for monitoring
    console.error('[ErrorBoundary] Caught:', error.message, error.stack);
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[ErrorBoundary] Component stack:', info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback;
      return (
        <div className="border border-red-800/50 bg-red-950/20 rounded-xl p-4 text-center space-y-2">
          <div className="text-red-400 text-sm font-bold font-mono">⚠️ Component Error</div>
          <div className="text-red-300/70 text-[10px] font-mono">{this.state.error?.message}</div>
          <button onClick={() => this.setState({ hasError: false, error: null })}
            className="px-3 py-1 text-[9px] font-mono bg-red-500/20 text-red-400 border border-red-500/30 rounded-lg hover:bg-red-500/30 transition-all">
            Retry
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

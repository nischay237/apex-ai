import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/Primitives';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, errorMessage: error?.message || 'Unexpected UI rendering error' };
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="rounded-[10px] border border-[var(--semantic-error-border)] bg-[var(--semantic-error-soft)] p-5 space-y-3"
        >
          <div className="flex items-center gap-2 text-[var(--semantic-error)] font-semibold text-[14px]">
            <AlertTriangle className="w-4 h-4" />
            <span>View failed to render</span>
          </div>
          <p className="text-[12px] font-mono text-[var(--text-secondary)]">{this.state.errorMessage}</p>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => this.setState({ hasError: false, errorMessage: '' })}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reload view
          </Button>
        </div>
      );
    }
    return this.props.children;
  }
}

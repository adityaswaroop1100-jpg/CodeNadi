import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || 'Unexpected rendering error' };
  }

  componentDidCatch(error: Error) {
    // Keep console clean while still surfacing diagnostics in dev tools
    console.error('CodeNadi UI ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
            background: '#040812',
            color: '#f8fbff',
          }}
        >
          <div className="card" style={{ maxWidth: 460, textAlign: 'center' }}>
            <div className="section-tag" style={{ color: 'var(--rose)' }}>
              Recovery Mode
            </div>
            <h2 style={{ margin: '8px 0 6px' }}>Something went wrong</h2>
            <p className="subtitle" style={{ marginBottom: 16 }}>
              {this.state.message}
            </p>
            <button
              type="button"
              className="btn btn-pill"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
            >
              Reload CodeNadi
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

import { Component, type ErrorInfo, type ReactNode } from 'react';

/**
 * The last line of defence against a blank app.
 *
 * Without this, one TypeError anywhere in the tree makes React unmount
 * everything, and the phone shows a black page with nothing to tap. That is
 * what happens when the UI bundled in the Android APK is older than the server
 * it talks to and reads a field that is no longer there (10-06, 12-08).
 *
 * What it does instead: logs the error WITH its stack (the Android WebView
 * forwards console output to logcat as AthenaWebConsole, and a bare message
 * there does not say which code failed), and shows a screen with a way out.
 * "Try again" remounts the app in place — most of these come from one bad
 * response, and the next fetch is often fine — and "Reload" starts over.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null; attempt: number }> {
  state = { error: null as Error | null, attempt: 0 };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    const where = (info.componentStack || '').trim().split('\n').slice(0, 8).join(' | ');
    console.error(`[crash] ${error?.message || error}\n${error?.stack || ''}\ncomponents: ${where}`);
  }

  private retry = () => this.setState((s) => ({ error: null, attempt: s.attempt + 1 }));

  render() {
    if (!this.state.error) {
      // A new key on retry so every component starts from fresh state.
      return <div key={this.state.attempt} style={{ display: 'contents' }}>{this.props.children}</div>;
    }
    return (
      <div
        role="alert"
        style={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 16,
          padding: 24,
          textAlign: 'center',
          background: '#06121c',
          color: '#e6f4f8',
          fontFamily: 'inherit',
        }}
      >
        <p style={{ fontSize: 20, margin: 0 }}>Something on this screen broke.</p>
        <p style={{ fontSize: 15, margin: 0, opacity: 0.7, maxWidth: 360 }}>
          Nothing you did. Try again, or reload the app if that doesn't clear it.
        </p>
        <div style={{ display: 'flex', gap: 12 }}>
          <button type="button" onClick={this.retry} style={buttonStyle}>Try again</button>
          <button type="button" onClick={() => window.location.reload()} style={buttonStyle}>Reload</button>
        </div>
      </div>
    );
  }
}

const buttonStyle = {
  padding: '10px 20px',
  borderRadius: 10,
  border: '1px solid #2fd3e6',
  background: 'transparent',
  color: '#2fd3e6',
  fontSize: 16,
} as const;

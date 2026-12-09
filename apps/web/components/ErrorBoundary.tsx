import { Component, type ErrorInfo, type ReactNode } from 'react';
import { getSupabaseBrowserClient } from '../lib/supabase/browser';

type Props = { children: ReactNode };
type State = { hasError: boolean };

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, _info: ErrorInfo) {
    console.error('UI дээр алдаа гарлаа:', error);
    void this.reportError(error);
  }

  private async reportError(error: Error) {
    try {
      const supabase = getSupabaseBrowserClient();
      if (!supabase) {
        return;
      }

      const { data, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) {
        console.error('Алдааны мэдэгдэл илгээхийн өмнө session шалгаж чадсангүй:', sessionError.message);
        return;
      }
      if (!data.session?.access_token) {
        return;
      }

      const response = await fetch('/api/errors', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${data.session.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: error.message,
          stack: error.stack,
          route: window.location.pathname,
        }),
      });

      if (!response.ok) {
        console.error('UI алдааг админ руу илгээж чадсангүй:', await response.text());
      }
    } catch (reportError) {
      console.error('UI алдааг админ руу илгээх үед хүсэлт өөрөө алдаа гаргалаа:', reportError);
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="fatal-error">
          <section className="login-card">
            <p className="eyebrow">Алдаа</p>
            <h1>Энэ хуудсыг нээхэд асуудал гарлаа</h1>
            <p className="login-description">
              Алдааны мэдэгдэл админд илгээхийг оролдлоо. Хуудсыг дахин ачаална уу.
            </p>
            <button className="primary-button" onClick={() => window.location.reload()}>
              Дахин ачаалах
            </button>
          </section>
        </main>
      );
    }

    return this.props.children;
  }
}

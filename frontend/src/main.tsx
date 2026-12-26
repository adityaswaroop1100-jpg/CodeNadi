import React, { Suspense, lazy } from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import './styles.css';

// Standalone intro approval harness: open the site with `?intro-preview`.
// Lazy-loaded so neither the preview nor WebGL code touches the main app bundle.
const IntroPreview = lazy(() => import('./components/intro/IntroPreview'));
const isIntroPreview =
  typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('intro-preview');

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      {isIntroPreview ? (
        <Suspense fallback={<div style={{ position: 'fixed', inset: 0, background: '#050408' }} />}>
          <IntroPreview />
        </Suspense>
      ) : (
        <App />
      )}
    </ErrorBoundary>
  </React.StrictMode>,
);

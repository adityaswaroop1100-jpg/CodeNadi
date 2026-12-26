import React, { Suspense, lazy } from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import './styles.css';

// Isolated preview harnesses (lazy-loaded so zero WebGL/Three.js enters the main bundle):
//   ?material-study -> Stage 2 Wet Obsidian 3D raymarched material study
//   ?intro-preview  -> Standalone 3.5s symbiote takeover preview
const MaterialStudy = lazy(() => import('./components/material/MaterialStudy'));
const IntroPreview = lazy(() => import('./components/intro/IntroPreview'));

const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
const isMaterialStudy = Boolean(params?.has('material-study'));
const isIntroPreview = Boolean(params?.has('intro-preview'));

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      {isMaterialStudy ? (
        <Suspense fallback={<div style={{ position: 'fixed', inset: 0, background: '#050408' }} />}>
          <MaterialStudy />
        </Suspense>
      ) : isIntroPreview ? (
        <Suspense fallback={<div style={{ position: 'fixed', inset: 0, background: '#050408' }} />}>
          <IntroPreview />
        </Suspense>
      ) : (
        <App />
      )}
    </ErrorBoundary>
  </React.StrictMode>,
);

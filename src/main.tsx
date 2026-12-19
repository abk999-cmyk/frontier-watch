import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import './styles/theme.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { prefetchTab } from './lib/data.ts';
import { getTab } from './lib/ui-state.ts';

// Kick off the landing section's code and data in parallel with React's first render.
// (ui-state has already redirected any pre-redesign hash, e.g. #benchmarks → #models.)
prefetchTab(getTab());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

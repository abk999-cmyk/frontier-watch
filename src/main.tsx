import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import './styles/theme.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { prefetchTab } from './lib/data.ts';

// Kick off the landing tab's code and data in parallel with React's first render.
prefetchTab(location.hash.replace('#', '').split('?')[0] || 'alan');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

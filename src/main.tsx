import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { LESSONS } from './lessons';
import { LIBRARY } from './library';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

// Lets the headless smoke test confirm the renderer booted with its bundled content.
(window as unknown as { __LINEGYM_READY__: unknown }).__LINEGYM_READY__ = {
  lessons: LESSONS.length,
  steps: LESSONS.reduce((n, l) => n + l.steps.length, 0),
  references: LIBRARY.length,
  photos: LIBRARY.filter((r) => r.kind === 'photo').length,
  sheets: LIBRARY.filter((r) => r.kind === 'sheet').length,
};

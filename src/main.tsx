import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { ErrorBoundary } from './app/shell';
import { initTheme } from './app/theme';
import { registerServiceWorker } from './app/update';
import './styles/index.css';

initTheme();
registerServiceWorker();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary label="Az alkalmazás nem tudott elindulni">
      <App />
    </ErrorBoundary>
  </StrictMode>,
);

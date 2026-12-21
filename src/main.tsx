import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { IS_BUCT_EDITION } from './config/schoolEdition';
import { isBuctNativeAndroid } from './services/buctPortal';
import { App } from './App';
import './index.css';

// Open the campus dashboard directly. Keep explicit deep links unchanged.
if (IS_BUCT_EDITION && isBuctNativeAndroid() && !window.location.hash) {
  window.history.replaceState(null, '', '#/campus');
}

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root container #root not found');
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

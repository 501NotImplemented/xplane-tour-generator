/**
 * Start of the UI page: take the session token, learn the user's language
 * from the server, load translations, then render.
 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Application } from '@xtour/core';
import { api, captureSessionToken } from './api-client';
import { initializeI18n } from './i18n';
import { App } from './App';
import { LengthUnitProvider } from './length-unit';
import './styles.css';

async function start(): Promise<void> {
  captureSessionToken();
  // The window title is how the tray finds this window to focus it.
  document.title = Application.displayName;
  const health = await api.health();
  await initializeI18n(health.uiLanguage);

  const container = document.getElementById('root');
  if (container === null) throw new Error('The page has no #root element.');
  createRoot(container).render(
    <StrictMode>
      <LengthUnitProvider>
        <App />
      </LengthUnitProvider>
    </StrictMode>,
  );
}

void start();

/**
 * Start of the UI page: take the session token, learn the user's language
 * from the server, load translations, then render.
 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Application, BookletPage } from '@xtour/core';
import { api, captureSessionToken } from './api-client';
import { initializeI18n } from './i18n';
import { App } from './App';
import { Booklet } from './booklet/Booklet';
import { ConfirmProvider } from './ConfirmDialog';
import { LengthUnitProvider } from './length-unit';
import '@fontsource/arsenal/400.css';
import '@fontsource/arsenal/700.css';
import '@fontsource/b612-mono/400.css';
import '@fontsource/b612-mono/700.css';
import './styles.css';

async function start(): Promise<void> {
  captureSessionToken();
  // The window title is how the tray finds this window to focus it.
  document.title = Application.displayName;
  const health = await api.health();
  // `/?booklet=<tour id>&lang=uk`: the printable booklet of one tour.
  const query = new URLSearchParams(window.location.search);
  const booklet = query.get(BookletPage.tourParameter);
  await initializeI18n(query.get(BookletPage.languageParameter) ?? health.uiLanguage);

  const container = document.getElementById('root');
  if (container === null) throw new Error('The page has no #root element.');
  createRoot(container).render(
    <StrictMode>
      <LengthUnitProvider>
        <ConfirmProvider>
          {booklet === null ? <App /> : <Booklet tourId={booklet} />}
        </ConfirmProvider>
      </LengthUnitProvider>
    </StrictMode>,
  );
}

void start();

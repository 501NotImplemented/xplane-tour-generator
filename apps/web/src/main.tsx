/**
 * Start of the UI page: take the session token, learn the user's language
 * from the server, load translations, then render.
 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Application, BookletPage } from '@xtour/core';
import { api, captureSessionToken } from './api-client';
import { handleExternalLinks } from './external-links';
import { initializeI18n } from './i18n';
import { App } from './App';
import { Booklet } from './booklet/Booklet';
import { GrandBooklet } from './booklet/GrandBooklet';
import { AwardCertificate } from './booklet/AwardCertificate';
import { ConfirmProvider } from './ConfirmDialog';
import { LengthUnitProvider } from './length-unit';
import { BadgeCertificate } from './booklet/BadgeCertificate';
import '@fontsource/b612-mono/400.css';
import '@fontsource/b612-mono/700.css';
import './styles.css';

async function start(): Promise<void> {
  captureSessionToken();
  handleExternalLinks();
  // The window title is how the tray finds this window to focus it.
  document.title = Application.displayName;
  const health = await api.health();
  // `/?booklet=<tour id>&lang=uk`: the printable booklet of one tour;
  // `/?grand-booklet=<id>`: a grand tour's.
  const query = new URLSearchParams(window.location.search);
  const booklet = query.get(BookletPage.tourParameter);
  const grandBooklet = query.get(BookletPage.grandTourParameter);
  const certificate = query.get(BookletPage.certificateParameter);
  const badgeCertificate = query.get(BookletPage.badgeCertificateParameter);
  await initializeI18n(query.get(BookletPage.languageParameter) ?? health.uiLanguage);

  const container = document.getElementById('root');
  if (container === null) throw new Error('The page has no #root element.');
  createRoot(container).render(
    <StrictMode>
      <LengthUnitProvider>
        <ConfirmProvider>
          {booklet !== null ? (
            <Booklet tourId={booklet} />
          ) : grandBooklet !== null ? (
            <GrandBooklet grandTourId={grandBooklet} />
          ) : certificate !== null ? (
            <AwardCertificate
              tourId={certificate}
              version={query.get(BookletPage.versionParameter) ?? ''}
            />
          ) : badgeCertificate !== null ? (
            <BadgeCertificate badgeId={badgeCertificate} />
          ) : (
            <App />
          )}
        </ConfirmProvider>
      </LengthUnitProvider>
    </StrictMode>,
  );
}

void start();

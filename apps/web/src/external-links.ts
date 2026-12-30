/**
 * Links to other sites open in the user's own browser.
 *
 * The app's window has a browser profile of its own, where the user is
 * signed in nowhere (IVAO, SimBrief…). So the server opens such links in the
 * default browser; if it cannot, they open in the app's window as before.
 */
import { api } from './api-client';

/** The address when it leads to another site; undefined for the app's own pages and files. */
export function externalUrl(href: string, appOrigin: string): string | undefined {
  if (!URL.canParse(href, appOrigin)) return undefined;
  const url = new URL(href, appOrigin);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return undefined;
  return url.origin === appOrigin ? undefined : url.href;
}

export async function openExternal(url: string): Promise<void> {
  try {
    await api.openLink(url);
  } catch {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

const MainButton = 0;
const MiddleButton = 1;

/** The other site a click leads to; undefined: the click is not ours to handle. */
export function clickedExternalUrl(
  event: Pick<MouseEvent, 'defaultPrevented' | 'button' | 'target'>,
  appOrigin: string,
): string | undefined {
  // A link with a handler of its own has already dealt with the click.
  if (event.defaultPrevented) return undefined;
  if (event.button !== MainButton && event.button !== MiddleButton) return undefined;
  const target = event.target as Partial<Element> | null;
  const href = target?.closest?.('a[href]')?.getAttribute('href');
  return typeof href === 'string' ? externalUrl(href, appOrigin) : undefined;
}

/** Every link of the page, those added later too. */
export function handleExternalLinks(): void {
  const onClick = (event: MouseEvent) => {
    const url = clickedExternalUrl(event, window.location.origin);
    if (url === undefined) return;
    event.preventDefault();
    void openExternal(url);
  };
  document.addEventListener('click', onClick);
  // The middle button's click.
  document.addEventListener('auxclick', onClick);
}

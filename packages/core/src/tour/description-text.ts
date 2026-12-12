/**
 * A tour's description as it is shown. Descriptions copied from a
 * download site's page (flightsim.to) can carry the page's own parts
 * after the author's text: other downloads, required and recommended
 * add-ons with "View" buttons, download and comment charts. The text is
 * cut where the first of those begins; the author's own words stay.
 */

/** Lines that start the site's own parts of a flightsim.to page. */
const SiteParts: ReadonlySet<string> = new Set([
  'Other Downloads',
  'Interaction activity',
  'RECOMMENDED',
  'REQUIRED',
  'Separate scales for downloads and comments',
]);

export function shownDescription(description: string): string {
  const lines = description.split('\n');
  const cut = lines.findIndex((line) => SiteParts.has(line.trim()));
  return cut < 0 ? description : lines.slice(0, cut).join('\n').trimEnd();
}

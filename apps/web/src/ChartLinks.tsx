/**
 * Where to look for an airport's charts (ChartFox, the country's AIP), in
 * the leg details and the booklet. Only links: whether a given airfield
 * has charts there is not known in advance.
 */
import { useTranslation } from 'react-i18next';
import { ChartAccess, chartLinks, CommonKey, type AirportSummary } from '@xtour/core';

const AccessKeys: Readonly<Partial<Record<ChartAccess, CommonKey>>> = {
  [ChartAccess.account]: CommonKey.legsChartsAccount,
  [ChartAccess.subscription]: CommonKey.legsChartsSubscription,
  [ChartAccess.registration]: CommonKey.legsChartsRegistration,
};

/** "chartfox.org/EDLB" from "https://chartfox.org/EDLB". */
const shortUrl = (url: string): string =>
  url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

export function ChartLinks({
  airport,
  print = false,
  bare = false,
}: {
  airport: Pick<AirportSummary, 'ident' | 'icaoCode' | 'isoCountry'>;
  /** On paper: the address is written out, since a link cannot be clicked. */
  print?: boolean;
  /** Only the links, one per line, for a list that names them "Charts" itself. */
  bare?: boolean;
}) {
  const { t } = useTranslation();
  const links = chartLinks(airport);
  if (links.length === 0) return null;
  if (bare) {
    return (
      <>
        {links.map((link) => {
          const access = AccessKeys[link.access];
          return (
            <div key={link.url}>
              <a href={link.url} target="_blank" rel="noreferrer">
                {link.provider}
              </a>
              {access !== undefined && <span className="muted"> ({t(access)})</span>}
            </div>
          );
        })}
      </>
    );
  }
  return (
    <p className="chart-links">
      {t(CommonKey.legsCharts)}:{' '}
      {links.map((link, index) => {
        const access = AccessKeys[link.access];
        return (
          <span key={link.url}>
            {index > 0 && ' · '}
            <a href={link.url} target="_blank" rel="noreferrer">
              {print ? `${link.provider} ${shortUrl(link.url)}` : link.provider}
            </a>
            {access !== undefined && ` (${t(access)})`}
          </span>
        );
      })}
    </p>
  );
}

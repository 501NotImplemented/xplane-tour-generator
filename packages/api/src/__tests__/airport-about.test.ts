import { describe, expect, it, vi } from 'vitest';
import { airportAboutLookup, findAirportAbout, languagesFor, shortened } from '../airport-about';

/** Wikipedia and Wikidata answers by what the URL asks. */
function fakeWikis() {
  return vi.fn(async (url: string): Promise<unknown> => {
    const asked = new URL(url);
    const p = asked.searchParams;
    if (asked.hostname === 'www.wikidata.org' && p.get('list') === 'search')
      return {
        query: {
          search: p.get('srsearch') === 'haswbstatement:P239=EPBC' ? [{ title: 'Q1' }] : [],
        },
      };
    if (asked.hostname === 'www.wikidata.org') {
      const id = p.get('ids');
      if (id === 'Q1')
        return {
          entities: {
            Q1: {
              sitelinks: {
                enwiki: { title: 'Warsaw Babice Airport' },
                plwiki: { title: 'Lotnisko Warszawa-Babice' },
              },
              claims: { P931: [{ mainsnak: { datavalue: { value: { id: 'Q270' } } } }] },
            },
          },
        };
      if (id === 'Q270')
        return {
          entities: {
            Q270: {
              sitelinks: { enwiki: { title: 'Warsaw' }, ukwiki: { title: 'Варшава' } },
              claims: {},
            },
          },
        };
    }
    if (p.get('prop') === 'pageprops')
      return { query: { pages: [{ pageprops: { wikibase_item: 'Q1' } }] } };
    if (p.get('prop') === 'extracts|info') {
      const title = p.get('titles') ?? '';
      return {
        query: {
          pages: [
            {
              title,
              extract: `${title} is described here. Second sentence.`,
              fullurl: `https://${asked.hostname}/wiki/${title}`,
            },
          ],
        },
      };
    }
    throw new Error(`unexpected ${url}`);
  });
}

describe('airport about', () => {
  it('tells in the UI language, else English', async () => {
    const fetchJson = fakeWikis();
    const about = await findAirportAbout(
      {
        ident: 'EPBC',
        icaoCode: 'EPBC',
        wikipediaLink: 'https://pl.wikipedia.org/wiki/Lotnisko_Warszawa-Babice',
      },
      'uk',
      fetchJson,
    );
    expect(about.airport).toMatchObject({ title: 'Warsaw Babice Airport', language: 'en' });
    expect(about.airport?.text).toContain('described here');
    expect(about.place).toMatchObject({ title: 'Варшава', language: 'uk' });
  });

  it('gives no text for an article only in another language', async () => {
    const about = await findAirportAbout(
      {
        ident: 'EPBC',
        icaoCode: 'EPBC',
        wikipediaLink: 'https://pl.wikipedia.org/wiki/Lotnisko_Warszawa-Babice',
      },
      'uk',
      vi.fn(async (url: string) => {
        const asked = new URL(url);
        if (asked.searchParams.get('ids') === 'Q1')
          return {
            entities: { Q1: { sitelinks: { plwiki: { title: 'Lotnisko' } }, claims: {} } },
          };
        if (asked.searchParams.get('prop') === 'pageprops')
          return { query: { pages: [{ pageprops: { wikibase_item: 'Q1' } }] } };
        throw new Error(`unexpected ${url}`);
      }),
    );
    expect(about).toEqual({ airport: null, place: null });
  });

  it('finds the item by ICAO code without a link', async () => {
    const about = await findAirportAbout(
      { ident: 'EPBC', icaoCode: null, wikipediaLink: null },
      'en',
      fakeWikis(),
    );
    expect(about.airport?.title).toBe('Warsaw Babice Airport');
    expect(about.place?.title).toBe('Warsaw');
  });

  it('has nothing for an airport Wikipedia does not know', async () => {
    const fetchJson = fakeWikis();
    expect(
      await findAirportAbout(
        { ident: '3AK5', icaoCode: null, wikipediaLink: null },
        'en',
        fetchJson,
      ),
    ).toEqual({
      airport: null,
      place: null,
    });
    expect(fetchJson).not.toHaveBeenCalled();
  });

  it('asks once per airport and language', async () => {
    const fetchJson = fakeWikis();
    const lookup = airportAboutLookup(fetchJson);
    const airport = { ident: 'EPBC', icaoCode: 'EPBC', wikipediaLink: null };
    await lookup(airport, 'en');
    const calls = fetchJson.mock.calls.length;
    await lookup(airport, 'en');
    expect(fetchJson.mock.calls.length).toBe(calls);
  });

  it('orders languages and cuts long text at a sentence', () => {
    expect(languagesFor('uk')).toEqual(['uk', 'en']);
    expect(languagesFor('en')).toEqual(['en']);
    const long = `${'Word '.repeat(150)}end. ${'More '.repeat(100)}`;
    expect(shortened(long).endsWith('end.')).toBe(true);
  });
});

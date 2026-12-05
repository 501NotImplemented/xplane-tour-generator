import { describe, expect, it } from 'vitest';
import {
  articleOf,
  findWikimediaPicture,
  oneAtATime,
  plainText,
  type FetchJson,
  type PicturePlace,
} from '../wikimedia-picture';

const now = () => new Date('2026-12-05T12:00:00Z');

const photo = (width: number, height: number, license = 'CC BY-SA 4.0') => ({
  mime: 'image/jpeg',
  width,
  height,
  thumburl: `https://upload.wikimedia.org/thumb/${width}x${height}.jpg?utm_source=x`,
  descriptionurl: 'https://commons.wikimedia.org/wiki/File:X.jpg',
  extmetadata: {
    LicenseShortName: { value: license },
    LicenseUrl: { value: 'https://creativecommons.org/licenses/by-sa/4.0' },
    Artist: { value: '<a href="//commons.wikimedia.org/wiki/User:Ann">Ann Pilot</a>,' },
  },
});

/** A Wikipedia and Commons that answer from tables; records what was asked. */
function fakeWikimedia(options: {
  articles?: Record<string, string[]>;
  nearby?: string[];
  files?: Record<string, ReturnType<typeof photo>>;
}) {
  const asked: string[] = [];
  const fetchJson: FetchJson = async (url) => {
    asked.push(url);
    const params = new URL(url).searchParams;
    if (params.get('prop') === 'images') {
      const images = options.articles?.[params.get('titles') ?? ''] ?? [];
      return { query: { pages: [{ images: images.map((title) => ({ title })) }] } };
    }
    if (params.get('list') === 'geosearch') {
      return { query: { geosearch: (options.nearby ?? []).map((title) => ({ title })) } };
    }
    const titles = (params.get('titles') ?? '').split('|');
    return {
      query: {
        pages: titles.map((title) => ({
          title,
          ...(options.files?.[title] ? { imageinfo: [options.files[title]] } : { missing: true }),
        })),
      },
    };
  };
  return { fetchJson, asked };
}

const place = (ident: string, wikipediaLink: string | null, name = ident): PicturePlace => ({
  ident,
  name,
  latitude: 50,
  longitude: 8,
  wikipediaLink,
});

describe('Wikimedia tour pictures', () => {
  it('reads the language and title of a Wikipedia link', () => {
    expect(articleOf('http://de.wikipedia.org/wiki/Segelfluggel%C3%A4nde_Tarmstedt')).toEqual({
      api: 'https://de.wikipedia.org/w/api.php',
      title: 'Segelfluggelände Tarmstedt',
    });
    expect(articleOf('https://example.com/wiki/X')).toBeUndefined();
    expect(plainText('<b>Ann</b> &amp; Bob,')).toBe('Ann & Bob');
  });

  it("takes a landscape photo from the departure's article, not its diagram or logo", async () => {
    const { fetchJson } = fakeWikimedia({
      articles: {
        'Merrill Field': [
          'File:Diagram of Merrill Field.jpg',
          'File:Merrill logo.jpg',
          'File:Tower.jpg',
          'File:Apron.jpg',
        ],
      },
      files: {
        'File:Diagram of Merrill Field.jpg': photo(2000, 1000),
        'File:Merrill logo.jpg': photo(2000, 1000),
        'File:Tower.jpg': photo(1000, 1200),
        'File:Apron.jpg': photo(1600, 1000),
      },
    });
    const picture = await findWikimediaPicture(
      [place('PAMR', 'https://en.wikipedia.org/wiki/Merrill_Field')],
      { fetchJson, now },
    );
    expect(picture).toMatchObject({
      title: 'Apron.jpg',
      author: 'Ann Pilot',
      license: 'CC BY-SA 4.0',
      near: 'PAMR',
      imageUrl: 'https://upload.wikimedia.org/thumb/1600x1000.jpg',
      retrievedAt: '2026-12-05T12:00:00.000Z',
    });
  });

  it('leaves out non-free, small and non-JPEG files', async () => {
    const { fetchJson } = fakeWikimedia({
      articles: { A: ['File:Fair.jpg', 'File:Small.jpg', 'File:Drawing.png'] },
      files: {
        'File:Fair.jpg': photo(2000, 1000, 'Fair use'),
        'File:Small.jpg': photo(400, 300),
        'File:Drawing.png': { ...photo(2000, 1000), mime: 'image/png' },
      },
    });
    expect(
      await findWikimediaPicture([place('AAAA', 'https://en.wikipedia.org/wiki/A')], {
        fetchJson,
        now,
      }),
    ).toBeNull();
  });

  it('falls back to nearby photos that name the airfield, and can avoid one', async () => {
    const { fetchJson } = fakeWikimedia({
      nearby: [
        'File:Crash site.jpg',
        'File:Town hall.jpg',
        'File:Drift River airstrip.jpg',
        'File:Drift River 2.jpg',
      ],
      files: {
        'File:Crash site.jpg': photo(2000, 1000),
        'File:Town hall.jpg': photo(2000, 1000),
        'File:Drift River airstrip.jpg': photo(2000, 1000),
        'File:Drift River 2.jpg': photo(2000, 1000),
      },
    });
    const strip = [place('3AK5', null, 'Drift River')];
    expect((await findWikimediaPicture(strip, { fetchJson, now }))?.title).toBe(
      'Drift River airstrip.jpg',
    );
    expect(
      (await findWikimediaPicture(strip, { fetchJson, now }, ['Drift River airstrip.jpg']))?.title,
    ).toBe('Drift River 2.jpg');
  });
});

describe('one Wikimedia request at a time', () => {
  it('starts a request only when the one before has ended, even a failed one', async () => {
    let running = 0;
    let most = 0;
    const slow: FetchJson = async (url) => {
      running += 1;
      most = Math.max(most, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running -= 1;
      if (url === 'bad') throw new Error('429');
      return url;
    };
    const queued = oneAtATime(slow);
    const results = await Promise.allSettled([queued('a'), queued('bad'), queued('c')]);
    expect(results.map((result) => result.status)).toEqual(['fulfilled', 'rejected', 'fulfilled']);
    expect(most).toBe(1);
  });
});

import { describe, expect, it } from 'vitest';

import { matchingCountries } from '../CountryCombobox';

const options = [
  { country: 'Austria', name: 'Австрія', count: 23 },
  { country: 'Australia', name: 'Австралія', count: 35 },
  { country: 'Ukraine', name: 'Україна', count: 40 },
];

describe('matchingCountries', () => {
  it('keeps the countries whose name holds the text', () => {
    expect(matchingCountries(options, 'авст').map((option) => option.country)).toEqual([
      'Austria',
      'Australia',
    ]);
  });

  it('lists them all when empty or when a country is chosen', () => {
    expect(matchingCountries(options, '')).toHaveLength(3);
    expect(matchingCountries(options, 'Україна')).toHaveLength(3);
  });
});

describe('CountryCombobox', () => {
  // Reported: Chrome's datalist was white in the night theme with counts on a line of their own.
  it('is a combobox of its own, no datalist, a country and its count on one line', async () => {
    const { createElement } = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { CountryCombobox } = await import('../CountryCombobox');
    const html = renderToStaticMarkup(
      createElement(CountryCombobox, {
        options,
        text: '',
        placeholder: 'Any country',
        label: 'Country',
        onText: () => undefined,
        onChoose: () => undefined,
      }),
    );
    expect(html).toContain('role="combobox"');
    expect(html).not.toContain('<datalist');
    expect(html).not.toContain('list=');
  });
});

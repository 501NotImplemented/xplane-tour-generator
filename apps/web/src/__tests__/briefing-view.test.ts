import { describe, expect, it } from 'vitest';
import {
  briefingLanguages,
  briefingTextIn,
  briefingTitles,
  inLanguage,
  languageName,
  legBriefingIn,
  titleIn,
} from '../briefing-view';

const Briefings = {
  en: { title: 'Around Frankfurt', text: '# Welcome' },
  uk: { title: 'Довкола Франкфурта', text: '   ' },
};

describe('briefing language', () => {
  it('takes the language, its base language, then English', () => {
    const texts = { en: 'English', 'pt-BR': 'Português', uk: 'Українська' };
    expect(inLanguage(texts, 'uk')).toBe('Українська');
    expect(inLanguage(texts, 'uk-UA')).toBe('Українська');
    expect(inLanguage(texts, 'pt')).toBe('Português');
    expect(inLanguage(texts, 'de')).toBe('English');
    expect(inLanguage({ uk: 'Українська' }, 'de')).toBeUndefined();
    expect(inLanguage(null, 'en')).toBeUndefined();
  });

  it('names the tour in the language when the author gave a title', () => {
    const titles = briefingTitles(Briefings);
    expect(titleIn(titles, 'Frankfurt loop', 'uk')).toBe('Довкола Франкфурта');
    expect(titleIn({ uk: ' ' }, 'Frankfurt loop', 'uk')).toBe('Frankfurt loop');
    expect(titleIn(undefined, 'Frankfurt loop', 'uk')).toBe('Frankfurt loop');
  });

  it('shows no blank briefing text', () => {
    expect(briefingTextIn(Briefings, 'uk')).toBeUndefined();
    expect(briefingTextIn(Briefings, 'de')).toBe('# Welcome');
    expect(legBriefingIn({ en: 'Fuel at EDFE.' }, 'uk')).toBe('Fuel at EDFE.');
    expect(legBriefingIn(null, 'uk')).toBeUndefined();
  });

  it('offers the UI language first, then the locales and what the tour has', () => {
    expect(briefingLanguages('uk-UA', ['en', 'uk'], ['de'])).toEqual(['uk', 'en', 'de']);
    expect(languageName('uk', 'en')).toBe('Ukrainian');
  });
});

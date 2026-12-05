import { describe, expect, it } from 'vitest';
import { PersonalFeatures, personalText, ukrainianAirfieldsText } from '../personal';

const airfield = (installed: boolean) => ({
  ident: 'XUK0001',
  name: 'Bucha',
  region: 'Kyiv region',
  pack: 'Bucha',
  installed,
});

describe('personal features', () => {
  it('are off outside the personal build', () => {
    expect(PersonalFeatures).toBe(false);
  });

  it('words the repository state in English and Ukrainian', () => {
    const source = {
      repository: 'D:/Repo',
      problem: null,
      airfields: [airfield(true), airfield(false)],
    };
    expect(ukrainianAirfieldsText(source, 'en')).toBe(
      '2 airfields in the repository, 1 installed in X-Plane.',
    );
    expect(ukrainianAirfieldsText(source, 'uk')).toBe(
      '2 аеродроми в репозиторії, встановлено в X-Plane: 1.',
    );
    expect(ukrainianAirfieldsText({ ...source, repository: null }, 'en')).toBe(
      'Choose the repository folder to use its airfields.',
    );
    expect(ukrainianAirfieldsText({ ...source, problem: 'not-found' }, 'uk')).toBe(
      'У цій теці немає пакетів аеродромів.',
    );
    expect(personalText('uaSave', 'de')).toBe('Use this folder');
  });
});

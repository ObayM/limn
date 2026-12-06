import { describe, it, expect } from 'vitest';
import { LOCALES } from '@/lib/locale';
import { DICTIONARIES } from '@/lib/i18n';
import en from '@/lib/i18n/en';

const KEYS = Object.keys(en) as (keyof typeof en)[];

describe('dictionary parity', () => {
  it('every locale defines every key', () => {
    for (const lang of LOCALES) {
      const missing = KEYS.filter((k) => DICTIONARIES[lang][k] === undefined);
      expect(missing, `${lang} is missing keys`).toEqual([]);
    }
  });

  it('no locale defines keys english does not have', () => {
    for (const lang of LOCALES) {
      const extra = Object.keys(DICTIONARIES[lang]).filter((k) => !(k in en));
      expect(extra, `${lang} has stray keys`).toEqual([]);
    }
  });

  it('a plural entry covers every category that locale actually uses', () => {
    for (const lang of LOCALES) {
      const categories = new Intl.PluralRules(lang).resolvedOptions().pluralCategories;
      for (const key of KEYS) {
        const message = DICTIONARIES[lang][key];
        if (typeof message === 'string') continue;
        const missing = categories.filter((c) => !(c in message));
        expect(missing, `${lang} "${key}" is missing plural categories`).toEqual([]);
      }
    }
  });

  it('a key is plural in every locale or none, so callers can trust it', () => {
    for (const key of KEYS) {
      const shapes = LOCALES.map((l) => typeof DICTIONARIES[l][key]);
      expect(new Set(shapes).size, `"${key}" changes shape between locales`).toBe(1);
    }
  });
});

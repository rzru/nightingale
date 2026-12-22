import { useSyncExternalStore } from 'react';

import de from './translations/de.json';
import en from './translations/en.json';
import fr from './translations/fr.json';
import zhCn from './translations/zh-cn.json';
import ru from './translations/ru.json';

const RTL_LANGUAGES = new Set<string>(['ar', 'fa', 'he', 'ur']);

export type TranslationKey = keyof typeof en;

// A plural base needs both forms: plain labels such as `menu.sidebar.stats.other`
// must not become plural keys by accident.
type PluralKeyOf<Key extends string> = Key extends `${infer Base}.other`
  ? `${Base}.one` extends TranslationKey
    ? Base
    : never
  : never;
export type PluralKey = PluralKeyOf<TranslationKey>;

const catalogs = { en, de, fr, 'zh-cn': zhCn, ru } satisfies Record<
  string,
  Record<TranslationKey, string>
>;

export type Locale = keyof typeof catalogs;
export type LanguagePreference = Locale | 'system';

const defaultLocale: Locale = 'en';

const isLocale = (value: string): value is Locale => Object.hasOwn(catalogs, value);
const locales = Object.keys(catalogs).filter(isLocale);

const languageLabels = {
  de: 'languages.german',
  en: 'languages.english',
  fr: 'languages.french',
  'zh-cn': 'languages.simplifiedChinese',
  ru: 'languages.russian',
} satisfies Record<Locale, TranslationKey>;

export const LANGUAGE_OPTIONS: { value: LanguagePreference; label: TranslationKey }[] = [
  { value: 'system', label: 'settings.language.systemDefault' },
  ...locales.map((value) => ({ value, label: languageLabels[value] })),
];

const listeners = new Set<() => void>();
const pluralRules = new Map<Locale, Intl.PluralRules>();
const numberFormats = new Map<string, Intl.NumberFormat>();
const dateFormats = new Map<string, Intl.DateTimeFormat>();
const dictionaries = new Map<Locale, ReadonlyMap<string, string>>();

const dictionary = (target: Locale): ReadonlyMap<string, string> => {
  const cached = dictionaries.get(target);
  if (cached !== undefined) {
    return cached;
  }

  const built = new Map(Object.entries(catalogs[target]));
  dictionaries.set(target, built);
  return built;
};

const lookup = (key: string): string | undefined => dictionary(locale).get(key);

const interpolate = (template: string, values: Record<string, unknown>): string =>
  template.replace(/\{\{(\w+)\}\}/g, (placeholder, name: string) =>
    Object.hasOwn(values, name) ? String(values[name]) : placeholder,
  );

const matchLocale = (requested: string): Locale | undefined => {
  const tag = requested.toLowerCase();

  return locales.find((candidate) => {
    const code = candidate.toLowerCase();
    return tag === code || tag.startsWith(`${code}-`) || code.startsWith(`${tag}-`);
  });
};

const systemLocale = (): Locale => {
  for (const language of navigator.languages) {
    const match = matchLocale(language);
    if (match !== undefined) {
      return match;
    }
  }

  return defaultLocale;
};

const isLanguagePreference = (value: string): value is LanguagePreference =>
  value === 'system' || isLocale(value);

const storedPreference = (value: unknown): LanguagePreference => {
  const saved = typeof value === 'string' ? value : null;

  return saved !== null && isLanguagePreference(saved) ? saved : 'system';
};

const readPreference = (): LanguagePreference =>
  storedPreference(window.__NIGHTINGALE_APP_CONFIG__?.language);

let preference = readPreference();
let locale: Locale = preference === 'system' ? systemLocale() : preference;

const syncDocumentLanguage = () => {
  document.documentElement.lang = locale;
  document.documentElement.dir = RTL_LANGUAGES.has(locale) ? 'rtl' : 'ltr';
};

const applyPreference = (next: LanguagePreference) => {
  preference = next;
  locale = next === 'system' ? systemLocale() : next;

  syncDocumentLanguage();
  listeners.forEach((listener) => listener());
};

export const setLanguage = (next: string) => {
  if (!isLanguagePreference(next) || next === preference) {
    return;
  }

  applyPreference(next);
};

export const syncLanguagePreference = (value: string | null | undefined) => {
  const next = storedPreference(value);
  if (next !== preference) {
    applyPreference(next);
  }
};

window.addEventListener('languagechange', () => {
  if (preference === 'system') {
    applyPreference('system');
  }
});

syncDocumentLanguage();

export const translationTemplate = (key: TranslationKey): string => catalogs[locale][key];

export const t = (key: TranslationKey, values: Record<string, unknown> = {}): string =>
  interpolate(translationTemplate(key), values);

export const translateText = (value: string, values: Record<string, unknown> = {}): string =>
  interpolate(lookup(value) ?? value, values);

const pluralRulesFor = (target: Locale): Intl.PluralRules => {
  const cached = pluralRules.get(target);
  if (cached !== undefined) {
    return cached;
  }

  const rules = new Intl.PluralRules(target);
  pluralRules.set(target, rules);
  return rules;
};

export const formatNumber = (value: number, options: Intl.NumberFormatOptions = {}): string => {
  const cacheKey = `${locale}:${JSON.stringify(options)}`;
  let formatter = numberFormats.get(cacheKey);

  if (formatter === undefined) {
    formatter = new Intl.NumberFormat(locale, options);
    numberFormats.set(cacheKey, formatter);
  }

  return formatter.format(value);
};

export const formatDate = (date: Date, options: Intl.DateTimeFormatOptions): string => {
  const cacheKey = `${locale}:${JSON.stringify(options)}`;
  let formatter = dateFormats.get(cacheKey);

  if (formatter === undefined) {
    formatter = new Intl.DateTimeFormat(locale, options);
    dateFormats.set(cacheKey, formatter);
  }

  return formatter.format(date);
};

export const tp = (key: PluralKey, count: number, values: Record<string, unknown> = {}): string => {
  const category = pluralRulesFor(locale).select(count);
  const template = lookup(`${key}.${category}`) ?? lookup(`${key}.other`) ?? key;

  return interpolate(template, { ...values, count: formatNumber(count) });
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

const snapshot = () => `${preference}:${locale}`;

const useLanguageSnapshot = () => useSyncExternalStore(subscribe, snapshot, snapshot);

export const useLocale = (): Locale => {
  useLanguageSnapshot();

  return locale;
};

export const useTranslation = () => {
  useLanguageSnapshot();

  return { locale, preference, setLanguage, t };
};

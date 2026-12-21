import { en, type MessageKey, type PluralForms, type PluralKey, type StringKey } from './en.ts';

export type { MessageKey, PluralForms, PluralKey, StringKey };
export type Params = Record<string, string | number | Date>;
export type Catalog<K extends string = MessageKey> = Partial<Record<K, string | PluralForms>>;

const formatValue = (locale: string, value: string | number | Date): string => {
  if (typeof value === 'number') return new Intl.NumberFormat(locale).format(value);
  if (value instanceof Date) return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(value);
  return value;
};

const interpolate = (locale: string, template: string, params?: Params): string =>
  params ? template.replace(/\{(\w+)\}/g, (_, k) => (Object.hasOwn(params, k) ? formatValue(locale, params[k]) : `{${k}}`)) : template;

const pickPlural = (locale: string, forms: PluralForms, count: number): string => {
  const category = new Intl.PluralRules(locale).select(count);
  return forms[category as keyof PluralForms] ?? forms.other;
};

// One framework for English-first messages, dates, numbers and plurals (E16.R4).
export function createI18n<K extends string = MessageKey>(
  initialLocale = 'en',
  catalogs: Record<string, Catalog<K>> = { en: en as Catalog<K> },
) {
  let locale = initialLocale;
  const fallback = catalogs.en ?? (en as Catalog<K>);

  const lookup = (key: K): string | PluralForms => {
    const base = locale.split('-')[0];
    const entry = catalogs[locale]?.[key] ?? catalogs[base]?.[key] ?? fallback[key];
    if (entry === undefined) throw new Error(`Missing i18n key: ${key}`);
    return entry;
  };

  return {
    get locale() { return locale; },
    setLocale(next: string) { locale = next; },
    t(key: K, params?: Params): string {
      const entry = lookup(key);
      if (typeof entry !== 'string') throw new Error(`Plural key requires plural(): ${key}`);
      return interpolate(locale, entry, params);
    },
    plural(key: K, count: number, params?: Params): string {
      const entry = lookup(key);
      const template = typeof entry === 'string' ? entry : pickPlural(locale, entry, count);
      return interpolate(locale, template, { count, ...params });
    },
    formatNumber(n: number, options?: Intl.NumberFormatOptions): string {
      return new Intl.NumberFormat(locale, options).format(n);
    },
    formatPercent(p: number): string {
      return new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 }).format(Math.min(1, Math.max(0, p)));
    },
    formatDate(date: Date | string, options: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeZone: 'UTC' }): string {
      const d = typeof date === 'string' ? new Date(date) : date;
      if (Number.isNaN(d.getTime())) throw new Error(`Invalid date: ${String(date)}`);
      return new Intl.DateTimeFormat(locale, options).format(d);
    },
    // Day index 0 = Monday .. 6 = Sunday (matches rota.ts). 2024-01-01 is a Monday.
    formatWeekday(dayIndex: number, style: 'short' | 'long' | 'narrow' = 'short'): string {
      const d = new Date(Date.UTC(2024, 0, 1 + ((dayIndex % 7) + 7) % 7));
      return new Intl.DateTimeFormat(locale, { weekday: style, timeZone: 'UTC' }).format(d);
    },
  };
}

export const i18n = createI18n();
export const t = (key: StringKey, params?: Params) => i18n.t(key, params);
export const plural = (key: PluralKey, count: number, params?: Params) => i18n.plural(key, count, params);
export const formatNumber = (n: number, options?: Intl.NumberFormatOptions) => i18n.formatNumber(n, options);
export const formatPercent = (p: number) => i18n.formatPercent(p);
export const formatDate = (date: Date | string, options?: Intl.DateTimeFormatOptions) => i18n.formatDate(date, options);
export const formatWeekday = (dayIndex: number, style?: 'short' | 'long' | 'narrow') => i18n.formatWeekday(dayIndex, style);

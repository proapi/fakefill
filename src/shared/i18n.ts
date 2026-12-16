/**
 * Interface language. The English text in the code is the key; pl.ts has the Polish one, and `t`
 * only accepts texts translated there. The manifest's own texts are in public/_locales.
 */
import { api } from './api';
import { pl } from './pl';

/** 'auto' follows the browser's language. */
export type UiLanguage = 'auto' | 'en' | 'pl';
export type Text = keyof typeof pl;

let language: 'en' | 'pl' = 'en';

export function resolveLanguage(setting: UiLanguage | undefined): 'en' | 'pl' {
  if (setting === 'en' || setting === 'pl') return setting;
  // Ask which _locales folder the browser picked, so this matches the manifest's texts.
  // (getUILanguage() said "en-PL" in WebKit on a Polish system.)
  const browser = api?.i18n?.getMessage?.('ui_language') || navigator.language || '';
  return /^pl\b/i.test(browser) ? 'pl' : 'en';
}

/** Each bundle calls this with the stored setting before showing any text. */
export function setUiLanguage(setting: UiLanguage | undefined): void {
  language = resolveLanguage(setting);
}

export const uiLanguage = (): 'en' | 'pl' => language;

/** Translates a text known only at run time (generator labels); returns it as is when unknown. */
export function tr(text: string): string {
  return language === 'pl' && Object.hasOwn(pl, text) ? pl[text as Text] : text;
}

/** The text in the interface language, with {name} placeholders filled in. */
export function t(text: Text, vars?: Record<string, string | number>): string {
  const s = tr(text);
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;
}

/** Translates the static HTML: the text of [data-t] elements and the placeholder of [data-t-placeholder]. */
export function translatePage(): void {
  document.documentElement.lang = language;
  for (const el of document.querySelectorAll<HTMLElement>('[data-t]')) {
    el.dataset.t ||= (el.textContent ?? '').trim();
    el.textContent = tr(el.dataset.t);
  }
  for (const el of document.querySelectorAll<HTMLInputElement>('[data-t-placeholder]')) {
    el.dataset.tPlaceholder ||= el.placeholder;
    el.placeholder = tr(el.dataset.tPlaceholder);
  }
}

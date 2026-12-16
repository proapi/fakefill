import { describe, expect, it } from 'vitest';
import { DEFAULT_GENERATORS, asciiSlug, fakerFor, formatDate, isoWeek } from '../../src/engine/generators';
import { FillSession } from '../../src/engine/session';

describe('generators', () => {
  it('has the 20 defaults, the card number and the 5 Polish numbers', () => {
    expect(DEFAULT_GENERATORS).toHaveLength(26);
  });

  it('every default produces a non-empty value in both locales', () => {
    for (const locale of ['en', 'pl'] as const) {
      const s = new FillSession('page', fakerFor(locale));
      for (const g of DEFAULT_GENERATORS) expect(s.value(g.id), locale + ' ' + g.id).not.toBe('');
    }
  });

  it('builds one identity per session', () => {
    for (let i = 0; i < 20; i++) {
      const s = new FillSession('form', fakerFor(i % 2 ? 'pl' : 'en'));
      const last = asciiSlug(s.value('lastName'));
      expect(s.value('fullName')).toBe(s.value('firstName') + ' ' + s.value('lastName'));
      expect(s.value('email')).toContain(last);
      expect(s.value('email')).toMatch(/^[a-z0-9._]+@example\.(com|org|net)$/);
    }
  });

  it('reuses stable values (confirm password) but not text', () => {
    const s = new FillSession('form', fakerFor('en'));
    expect(s.value('password')).toBe(s.value('password'));
    expect(s.value('email')).toBe(s.value('email'));
    const words = new Set(Array.from({ length: 5 }, () => s.value('paragraph')));
    expect(words.size).toBeGreaterThan(1);
  });

  it('makes strong passwords', () => {
    const s = new FillSession('single', fakerFor('en'));
    const p = s.value('password');
    expect(p).toHaveLength(14);
    expect(p).toMatch(/[a-z]/);
    expect(p).toMatch(/[A-Z]/);
    expect(p).toMatch(/[0-9]/);
    expect(p).toMatch(/[^A-Za-z0-9]/);
  });

  it('uses Polish formats for pl', () => {
    const s = new FillSession('single', fakerFor('pl'));
    expect(s.value('zip')).toMatch(/^\d{2}-\d{3}$/);
  });

  it('respects number options', () => {
    const s = new FillSession('single', fakerFor('en'));
    for (let i = 0; i < 50; i++) {
      const n = Number(s.value('number', { numberMin: 5, numberMax: 7 }));
      expect(n).toBeGreaterThanOrEqual(5);
      expect(n).toBeLessThanOrEqual(7);
    }
  });

  it('formats dates', () => {
    const d = new Date(2024, 0, 5, 9, 7, 3);
    expect(formatDate(d, 'yyyy-MM-dd HH:mm:ss')).toBe('2024-01-05 09:07:03');
    expect(formatDate(d, 'dd.MM.yyyy')).toBe('05.01.2024');
    expect(formatDate(d, 'MM/yy')).toBe('01/24');
    expect(isoWeek(new Date(2024, 0, 1))).toBe('2024-W01');
    expect(isoWeek(new Date(2021, 0, 3))).toBe('2020-W53');
  });

  it('slugs Polish names', () => {
    expect(asciiSlug('Łukasz Żółć')).toBe('lukaszzolc');
  });
});

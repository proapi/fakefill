import { describe, expect, it } from 'vitest';
import { classify, fallback, normalize } from '../../src/engine/heuristics';

function field(html: string): Element {
  document.body.innerHTML = html;
  return document.querySelector('input, textarea, [contenteditable]')!;
}

describe('normalize', () => {
  it('splits camelCase and strips diacritics', () => {
    expect(normalize('userName')).toBe('user name');
    expect(normalize('Miejscowość')).toBe('miejscowosc');
    expect(normalize('Imię i nazwisko')).toBe('imie i nazwisko');
    expect(normalize('E-mail')).toBe('e mail');
  });
});

describe('classify', () => {
  it.each([
    ['<input name="email">', 'email'],
    ['<input type="email" id="x">', 'email'],
    ['<input name="userName">', 'username'],
    ['<input name="company_name">', 'company'],
    ['<input name="first_name">', 'firstName'],
    ['<input placeholder="Your name">', 'fullName'],
    ['<label for="a">Imię</label><input id="a">', 'firstName'],
    ['<label>Nazwisko <input></label>', 'lastName'],
    ['<label>Kod pocztowy <input></label>', 'zip'],
    ['<label>Miejscowość <input></label>', 'city'],
    ['<label>Hasło <input></label>', 'password'],
    ['<input aria-label="Phone number">', 'phone'],
    ['<input type="tel">', 'phone'],
    ['<input autocomplete="shipping postal-code" name="x">', 'zip'],
    ['<input autocomplete="given-name" name="name">', 'firstName'],
    ['<p><span>Ulica</span> <input></p>', 'address'],
    ['<table><tr><td>Telefon</td><td><input></td></tr></table>', 'phone'],
    ['<textarea name="message"></textarea>', 'paragraph'],
    ['<input name="job_title">', 'jobTitle'],
    ['<input type="url">', 'url'],
    ['<input type="date" name="dob">', 'dateTime'],
    ['<input type="number" name="age">', 'number'],
  ])('%s -> %s', (html, expected) => {
    expect(classify(field(html))?.generator).toBe(expected);
  });

  it('does not take a label from a neighbouring field', () => {
    expect(classify(field('<p>Email <input id="a"> <input id="b"></p>'))?.generator).toBe('email');
    document.body.innerHTML = '<p>Email <input id="a"> <input id="b"></p>';
    expect(classify(document.getElementById('b')!)).toBeNull();
  });

  it('gives birth-date fields an adult date range', () => {
    const m = classify(field('<label>Date of birth <input type="date"></label>'))!;
    expect(m.options?.dateTo).toBeDefined();
    expect(new Date(m.options!.dateTo!).getFullYear()).toBeLessThanOrEqual(new Date().getFullYear() - 18);
  });

  it('returns null for unrecognisable fields', () => {
    expect(classify(field('<input name="field_7">'))).toBeNull();
  });
});

describe('fallback', () => {
  it('uses Words for inputs and Paragraph for multi-line fields', () => {
    expect(fallback(field('<input>')).generator).toBe('words');
    expect(fallback(field('<textarea></textarea>')).generator).toBe('paragraph');
    expect(fallback(field('<div contenteditable="true"></div>')).generator).toBe('paragraph');
  });
});

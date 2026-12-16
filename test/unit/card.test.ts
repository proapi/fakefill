import { describe, expect, it } from 'vitest';
import { TEST_CARDS } from '../../src/engine/card';
import { textValue } from '../../src/engine/filler';
import { fakerFor } from '../../src/engine/generators';
import { classify } from '../../src/engine/heuristics';
import { findRule } from '../../src/engine/rules';
import { FillSession } from '../../src/engine/session';
import { valid } from '../number-valid';

function field(html: string): Element {
  document.body.innerHTML = html;
  return document.querySelector('input')!;
}
const fillOne = (html: string) => {
  const el = field(html);
  return textValue(el, new FillSession('form', fakerFor('en')), findRule(el));
};
const YEAR = new Date().getFullYear();

describe('payment cards', () => {
  it('uses test numbers with a correct check digit', () => {
    for (const n of TEST_CARDS) expect(valid.card(n), n).toBe(true);
    expect(valid.card('4242424242424241')).toBe(false);
  });

  it.each([
    ['<label>Card number <input></label>', 'cardNumber'],
    ['<input name="cardNumber">', 'cardNumber'],
    ['<input type="tel" name="cc_number">', 'cardNumber'],
    ['<label>Numer karty płatniczej <input></label>', 'cardNumber'],
    ['<label>Credit card <input></label>', 'cardNumber'],
    ['<label>Name on card <input></label>', 'fullName'],
    ['<label>Cardholder name <input></label>', 'fullName'],
    ['<label>Imię i nazwisko na karcie <input></label>', 'fullName'],
    ['<input autocomplete="cc-name" name="holder">', 'fullName'],
    ['<label>CVC <input></label>', 'number'],
    ['<input type="password" name="cvv">', 'number'],
    ['<label>Expiry date <input placeholder="MM/YY"></label>', 'dateTime'],
    // Not card fields
    ['<label>ID card number <input></label>', 'idCard'],
    ['<label>Phone number <input type="tel"></label>', 'phone'],
    ['<label>Password <input type="password"></label>', 'password'],
    ['<label>Imię i nazwisko <input></label>', 'fullName'],
    ['<label>First and last name <input></label>', 'fullName'],
    ['<label>Imię <input></label>', 'firstName'],
    ['<label>Nazwisko <input></label>', 'lastName'],
  ])('%s -> %s', (html, expected) => {
    expect(classify(field(html))?.generator).toBe(expected);
  });

  it('leaves other cards alone', () => {
    for (const label of ['Loyalty card number', 'Numer karty pacjenta', 'Nr karty podarunkowej']) {
      expect(classify(field('<label>' + label + ' <input></label>'))?.generator, label).not.toBe('cardNumber');
    }
  });

  it.each([
    ['<input autocomplete="cc-number" name="number">', /^\d{16}$/],
    ['<label>Card number <input placeholder="0000 0000 0000 0000"></label>', /^\d{4}( \d{4}){3}$/],
    ['<input type="number" name="cardNumber">', /^\d{16}$/],
    ['<input type="tel" name="card_number">', /^\d{16}$/],
    ['<input autocomplete="cc-csc">', /^\d{3}$/],
    ['<input type="number" name="cvc">', /^\d{3}$/],
    ['<input autocomplete="cc-exp">', /^(0[1-9]|1[0-2])\/\d{2}$/],
    ['<input autocomplete="cc-exp" maxlength="4">', /^(0[1-9]|1[0-2])\d{2}$/],
    ['<label>Data ważności karty <input placeholder="MM/RRRR"></label>', /^(0[1-9]|1[0-2])\/20\d{2}$/],
    ['<input type="month" autocomplete="cc-exp">', /^20\d{2}-\d{2}$/],
    ['<input autocomplete="cc-exp-month">', /^(0[1-9]|1[0-2])$/],
    ['<input autocomplete="cc-exp-year" maxlength="2">', /^\d{2}$/],
  ])('%s', (html, expected) => {
    for (let i = 0; i < 20; i++) expect(fillOne(html)).toMatch(expected);
  });

  it('expiry dates are in the future; other expiry dates are left alone', () => {
    for (let i = 0; i < 50; i++) {
      const y = 2000 + Number(fillOne('<input autocomplete="cc-exp">').slice(3));
      expect(y > YEAR && y <= YEAR + 4).toBe(true);
    }
    expect(fillOne('<label>Passport expiry date <input></label>')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

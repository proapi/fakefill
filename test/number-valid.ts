/** Validators for Polish and card numbers, written separately from the generators they check. */
const sum = (v: string, weights: string) => [...weights].reduce((s, w, i) => s + Number(w) * Number(v[i]), 0);

export const valid = {
  /** Luhn */
  card: (v: string) => /^\d{16}$/.test(v) && [...v].reduce((s, d, i) => s + (i % 2 ? Number(d) : Number(d) * 2 - (Number(d) > 4 ? 9 : 0)), 0) % 10 === 0,
  pesel: (v: string) => /^\d{11}$/.test(v) && sum(v, '13791379131') % 10 === 0,
  nip: (v: string) => /^\d{10}$/.test(v) && sum(v, '657234567') % 11 === Number(v[9]),
  regon: (v: string) => /^\d{9}$/.test(v) && (sum(v, '89234567') % 11) % 10 === Number(v[8]),
  regon14: (v: string) => /^\d{14}$/.test(v) && valid.regon(v.slice(0, 9)) && (sum(v, '2485097361248') % 11) % 10 === Number(v[13]),
  iban: (v: string) => /^PL\d{26}$/.test(v) && BigInt(v.slice(4) + '2521' + v.slice(2, 4)) % 97n === 1n && sum(v.slice(4), '39713971') % 10 === 0,
  idCard: (v: string) => /^[A-Z]{3}\d{6}$/.test(v) && [...v].reduce((s, c, i) => s + Number('731973173'[i]) * parseInt(c, 36), 0) % 10 === 0,
};

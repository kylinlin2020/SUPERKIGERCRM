// Money is kept as a JS number (a database double), so every amount is
// rounded to its two decimals at the boundary where it is computed,
// converted or printed, by one rule everywhere: half away from zero on the
// decimal value, not on the binary approximation of it.

// A number shifted by a power of ten through its decimal string: 1.005 * 100
// is 100.49999999999999 in binary, while Number('1.005e2') is exactly 100.5.
// The exponent form a string may already have (1e+21) is folded into the
// shift, so a large value shifts as safely as a small one.
function shift(value: number, places: number): number {
  const [mantissa, exponent] = String(value).split('e');
  return Number(`${mantissa}e${(exponent ? Number(exponent) : 0) + places}`);
}

// An amount rounded to two decimals (its currency's cents), half away from
// zero: 1.005 is 1.01, 2.675 is 2.68, and -1.005 is -1.01. Not finite stays
// as it is, for the caller's own check to refuse.
export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return value;
  const sign = value < 0 ? -1 : 1;
  const cents = Math.round(shift(Math.abs(value), 2));
  return sign * shift(cents, -2);
}

// The sum of amounts, rounded once when it is complete: 0.1 + 0.2 is 0.3,
// not 0.30000000000000004.
export function sumMoney(values: Iterable<number>): number {
  let sum = 0;
  for (const value of values) sum += value;
  return roundMoney(sum);
}

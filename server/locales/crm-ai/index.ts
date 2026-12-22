// The words the demo dataset's helpers put in front of people, in its two
// languages: Chinese first, English second (demo-mail.ts, demo-mode.ts).
// The AI's own words, in all its languages, are in texts/ since
// 2026-12-03 (languages.ts). No imports, so the browser bundle can take it.

export type Pair = readonly [zh: string, en: string];
export type Pairs = Readonly<Record<string, Pair>>;

// The language index of a pair: 0 for Chinese, 1 for English.
export const lang = (zh: boolean): 0 | 1 => (zh ? 0 : 1);
export const pick = (pairs: Pairs, zh: boolean): Record<string, string> =>
  Object.fromEntries(
    Object.entries(pairs).map(([key, pair]) => [key, pair[lang(zh)]]),
  );

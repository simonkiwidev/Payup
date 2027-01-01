/**
 * Most receipts print a plain "$" or nothing at all, but say where they're from: a tax number,
 * an address, a phone number, a website. That tells which currency it was.
 */
const DOLLARS = ['SGD', 'NZD', 'AUD', 'USD', 'HKD', 'CAD'];

/** [what to look for, how sure it makes us]. Tax numbers are sure; a website could be the till's maker. */
const CLUES: Record<string, [RegExp, number][]> = {
  AUD: [
    [/\bA\.?B\.?N\.?\b\W{0,4}(\d\W?){11}(?!\d)/i, 3],
    [/\(0[2378]\)\s?\d{4}\s?\d{4}\b/, 2],
    [/\.(com|net|org)\.au\b/i, 1],
    [/\b(NSW|VIC|QLD|TAS|ACT)\W{1,3}\d{4}\b/, 2],
  ],
  NZD: [
    [/\bNZBN\b/i, 3],
    [/\.(co|net|org)\.nz\b/i, 1],
    [/\(0[34679]\)\s?\d{3}\s?\d{4}\b/, 2],
  ],
  SGD: [
    [/\b(singapore|s)\W{0,3}\d{6}\b/i, 2],
    [/\bUEN\b/, 3],
    [/gst\s*reg[^\d\n]{0,12}(M\w-?\d{7}-?\w|(19|20)-?\d{7}-?[A-Z])\b/i, 3],
    [/\.(com)\.sg\b|\.sg\b/i, 1],
  ],
  GBP: [[/\bvat\b[^\d\n]{0,12}GB\s?\d/i, 3], [/\.(co|org)\.uk\b/i, 1]],
  USD: [[/\b(A[KLRZ]|C[AOT]|D[CE]|FL|GA|HI|I[ADL]|K[SY]|LA|M[ADINOST]|N[CDEHJMVY]|O[HK]|PA|RI|S[CD]|T[NX]|UT|V[AT]|W[AIVY])\s\d{5}(-\d{4})?\b/, 2], [/\bsales tax\b/i, 1]],
  CAD: [[/\b[A-Z]\d[A-Z]\s?\d[A-Z]\d\b/, 2], [/\b(HST|QST)\b/, 2]],
  HKD: [[/\.com\.hk\b/i, 1]],
  THB: [[/\.(co|in)\.th\b/i, 1]],
  MYR: [[/\bSST\b/, 2], [/\bsdn\.?\s*bhd\b/i, 3], [/\.com\.my\b/i, 1]],
  IDR: [[/\bNPWP\b/, 3], [/\.co\.id\b/i, 1]],
  PHP: [[/\.com\.ph\b/i, 1]],
  INR: [[/\bGSTIN\b/i, 3]],
};

/** Places only count on a line with a number, as in an address, so "Singapore noodles" isn't one. */
const PLACES: [RegExp, string][] = [
  [/\b(australia|melbourne|sydney|brisbane|perth|adelaide|canberra|hobart)\b/i, 'AUD'],
  [/\b(new zealand|auckland|wellington|christchurch|napier|hamilton|tauranga|dunedin|queenstown)\b/i, 'NZD'],
  [/\bsingapore\b/i, 'SGD'],
  [/\bhong kong\b/i, 'HKD'],
  [/\b(thailand|bangkok|phuket|chiang mai)\b/i, 'THB'],
  [/\b(malaysia|kuala lumpur|johor|penang)\b/i, 'MYR'],
  [/\b(indonesia|jakarta|bali)\b/i, 'IDR'],
  [/\b(united kingdom|london|manchester|edinburgh)\b/i, 'GBP'],
];

/** The currency of the country a receipt is from, if the clues agree. */
export function placeCurrency(text: string, dollarSign = /\$/.test(text)): string | undefined {
  // prices and item names say nothing about the place
  const lines = text.split(/\r?\n/).filter((l) => !/\d[.,]\d{2}\s*$/.test(l));
  const rest = lines.join('\n');
  const score = new Map<string, number>();
  const add = (code: string, n: number) => {
    if (!dollarSign || DOLLARS.includes(code)) score.set(code, (score.get(code) ?? 0) + n);
  };
  for (const [code, clues] of Object.entries(CLUES)) for (const [re, n] of clues) if (re.test(rest)) add(code, n);
  for (const [re, code] of PLACES) if (lines.some((l) => /\d/.test(l) && re.test(l))) add(code, 2);
  const [first, second] = [...score].sort((a, b) => b[1] - a[1]);
  return first && first[1] > (second?.[1] ?? 0) ? first[0] : undefined;
}

const COMMON = ['SGD', 'USD', 'EUR', 'GBP', 'AUD', 'NZD', 'JPY', 'MYR', 'IDR', 'THB', 'VND', 'PHP', 'HKD', 'CNY', 'KRW', 'TWD', 'INR', 'CAD', 'CHF'];

let all: string[] | null = null;

export function allCurrencies(): string[] {
  if (all) return all;
  let list: string[] = [];
  try {
    const intl = Intl as unknown as { supportedValuesOf?: (k: string) => string[] };
    list = intl.supportedValuesOf ? intl.supportedValuesOf('currency') : [];
  } catch {
    list = [];
  }
  const set = new Set([...COMMON, ...list]);
  all = [...set];
  return all;
}

export function commonCurrencies() {
  return COMMON;
}

let names: Intl.DisplayNames | null = null;
export function currencyName(code: string): string {
  try {
    names ??= new Intl.DisplayNames(['en'], { type: 'currency' });
    return names.of(code) ?? code;
  } catch {
    return code;
  }
}

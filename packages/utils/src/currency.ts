const DEFAULT_MONEY_LOCALE = 'en-CA';
const DEFAULT_CURRENCY = 'CAD';

export type FractionDigitsOptions = {
  minimumFractionDigits?: number;
  maximumFractionDigits?: number;
};

const formatters = new Map<string, Intl.NumberFormat>();

const fractionDigitsKey = (opts?: FractionDigitsOptions): string =>
  opts
    ? `${opts.minimumFractionDigits ?? ''}:${opts.maximumFractionDigits ?? ''}`
    : 'default';

const getCachedFormatter = (
  key: string,
  create: () => Intl.NumberFormat
): Intl.NumberFormat => {
  const cached = formatters.get(key);
  if (cached) return cached;
  const formatter = create();
  formatters.set(key, formatter);
  return formatter;
};

const getCurrencyFormatter = (
  fractionDigits?: FractionDigitsOptions
): Intl.NumberFormat =>
  getCachedFormatter(
    `currency:${fractionDigitsKey(fractionDigits)}`,
    () =>
      new Intl.NumberFormat(DEFAULT_MONEY_LOCALE, {
        style: 'currency',
        currency: DEFAULT_CURRENCY,
        ...(fractionDigits?.minimumFractionDigits !== undefined
          ? { minimumFractionDigits: fractionDigits.minimumFractionDigits }
          : {}),
        ...(fractionDigits?.maximumFractionDigits !== undefined
          ? { maximumFractionDigits: fractionDigits.maximumFractionDigits }
          : {}),
      })
  );

const getDecimalFormatter = (
  fractionDigits: FractionDigitsOptions = {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }
): Intl.NumberFormat =>
  getCachedFormatter(
    `decimal:${fractionDigitsKey(fractionDigits)}`,
    () =>
      new Intl.NumberFormat(DEFAULT_MONEY_LOCALE, {
        minimumFractionDigits: fractionDigits.minimumFractionDigits ?? 2,
        maximumFractionDigits: fractionDigits.maximumFractionDigits ?? 2,
      })
  );

const getPercentFormatter = (): Intl.NumberFormat =>
  getCachedFormatter(
    'percent',
    () =>
      new Intl.NumberFormat(DEFAULT_MONEY_LOCALE, {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      })
  );

/** Rounds dollar amounts to integer cents (sign-aware). */
export const dollarsToCents = (dollars: number): number =>
  Math.sign(dollars) * Math.round(Math.abs(dollars) * 100);

export const centsToDollars = (cents: number): number => cents / 100;

/** Formats integer cents as a currency string (e.g. `$1,234.56`). */
export const formatCurrency = (
  cents: number,
  fractionDigits?: FractionDigitsOptions
): string => {
  if (!Number.isFinite(cents)) return '—';
  return getCurrencyFormatter(fractionDigits).format(centsToDollars(cents));
};

/** Formats integer cents for editable fields (no currency symbol). */
export const formatCurrencyInput = (
  cents: number,
  fractionDigits?: FractionDigitsOptions
): string => {
  if (!Number.isFinite(cents)) return '';
  return getDecimalFormatter(fractionDigits).format(centsToDollars(cents));
};

export const getCurrencySymbol = (): string => '$';

const parseDecimalString = (value: string): number | undefined => {
  const trimmed = value.trim();
  if (!trimmed) return undefined;

  const normalized = trimmed
    .split(',')
    .join('')
    .replace(/[^\d.-]/g, '');
  if (!/\d/.test(normalized)) return undefined;

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : undefined;
};

/**
 * Parses a currency string and returns **integer cents**.
 * Throws when the input is empty or not a finite number.
 */
export const parseCurrencyInputToCents = (value: string): number => {
  const dollars = parseDecimalString(value);
  if (dollars === undefined) {
    if (!value.trim()) {
      throw new Error('Currency input is empty');
    }
    throw new Error('Currency input is not a finite number');
  }
  return dollarsToCents(dollars);
};

/**
 * Decimal edit helpers for focused numeric entry fields.
 *
 * Typing uses the `en-CA` decimal separator (`.`).
 * Negatives may parse but are not intended for money-entry UIs.
 */
export const sanitizeDecimalEditString = (input: string): string => {
  let result = '';
  let hasDecimal = false;
  for (const char of input) {
    if (char >= '0' && char <= '9') {
      result += char;
    } else if (char === '.' && !hasDecimal) {
      hasDecimal = true;
      result += char;
    }
  }
  return result;
};

export const isIncompleteDecimalEdit = (sanitized: string): boolean =>
  sanitized.length === 0 || sanitized === '.';

export const sanitizeCurrencyPaste = (text: string): string =>
  sanitizeDecimalEditString(text.replace(/[\s$,]/g, ''));

export const sanitizePercentPaste = (text: string): string => {
  const cleaned = text.replace(/[\s%]/g, '');
  return sanitizeDecimalEditString(cleaned);
};

export const tryParseDollarsFromEdit = (edit: string): number | undefined => {
  const sanitized = sanitizeDecimalEditString(edit);
  if (isIncompleteDecimalEdit(sanitized) || !/\d/.test(sanitized)) {
    return undefined;
  }
  return parseDecimalString(sanitized);
};

export const roundPercentToOneDecimal = (value: number): number =>
  Math.round(value * 10) / 10;

export const tryParsePercentFromEdit = (edit: string): number | undefined => {
  const parsed = tryParseDollarsFromEdit(edit);
  return parsed === undefined ? undefined : roundPercentToOneDecimal(parsed);
};

export const formatPercentBlurDisplay = (percent: number): string =>
  getPercentFormatter().format(percent);

/** Formats a dollar amount for blurred currency inputs (no symbol). */
export const formatDollarsBlurDisplay = (
  dollars: number | undefined
): string => {
  if (dollars === undefined || !Number.isFinite(dollars)) return '';
  return formatCurrencyInput(dollarsToCents(dollars));
};

export const mergeDecimalEditPaste = (
  display: string,
  start: number,
  end: number,
  pasted: string,
  sanitizePaste: (text: string) => string
): string =>
  sanitizeDecimalEditString(
    display.slice(0, start) + sanitizePaste(pasted) + display.slice(end)
  );

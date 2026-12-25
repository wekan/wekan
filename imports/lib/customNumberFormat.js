import { fieldDecimal } from '../../models/lib/customFieldDecimal.js';

export function formatNumberValue(value) {
  return fieldDecimal(value)?.toFixed() ?? '';
}

// Let Intl place the currency, sign and grouping separators. Supply the
// fraction separately so neither a binary conversion nor the currency's
// standard number of decimal places can round the field or a list total.
export function formatCurrencyValue(value, currency, locale) {
  const decimal = fieldDecimal(value);
  if (!decimal) return value == null ? '' : String(value);
  const text = decimal.toFixed();
  try {
    const [whole, fraction = ''] = text.split('.');
    const format = new Intl.NumberFormat(locale, { style: 'currency', currency });
    const { minimumFractionDigits } = format.resolvedOptions();
    const digits = fraction.padEnd(minimumFractionDigits, '0');
    // Request a separator even for a fractional amount in a zero-digit currency.
    const parts = digits && !minimumFractionDigits
      ? new Intl.NumberFormat(locale, { style: 'currency', currency, minimumFractionDigits: 1 })
      : format;
    const numerals = new Intl.NumberFormat(locale, { useGrouping: false });
    const localized = numerals.format(0) === '0' ? digits
      : digits.replace(/\d/g, digit => numerals.format(Number(digit)));
    return parts.formatToParts(whole === '-0' ? -0 : BigInt(whole))
      .map(part => part.type === 'fraction' ? localized : part.value)
      .join('');
  } catch (error) {
    return `${currency} ${text}`;
  }
}

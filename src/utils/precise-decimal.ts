import Decimal from 'decimal.js';

/**
 * Decimal for money maths. The library default keeps 20 significant digits and rounds half-up,
 * which can turn 0.99999... into 1. This copy keeps 40 digits (so +, - and x are exact for any
 * realistic order) and truncates whatever it must cut, so a result is never rounded up.
 * It is a separate copy, so the global Decimal settings are untouched.
 */
export const PreciseDecimal = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_DOWN });

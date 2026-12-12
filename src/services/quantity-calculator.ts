import Decimal from 'decimal.js';
import { MAX_QUANTITY_DECIMAL_PLACES } from '../config';
import { PreciseDecimal } from '../utils/precise-decimal';

/** Converts a dollar amount at a share price into a number of shares. */
export interface QuantityCalculator {
  calculate(amount: Decimal, price: Decimal): Decimal;
}

/** Floors shares to a fixed number of decimals, so the cost never exceeds the amount. */
export class FlooringQuantityCalculator implements QuantityCalculator {
  constructor(private readonly decimalPlaces: number) {
    const isValid =
      Number.isInteger(decimalPlaces) && decimalPlaces >= 0 && decimalPlaces <= MAX_QUANTITY_DECIMAL_PLACES;
    if (!isValid) {
      throw new Error(`Quantity decimal places must be an integer from 0 to ${MAX_QUANTITY_DECIMAL_PLACES}`);
    }
  }

  calculate(amount: Decimal, price: Decimal): Decimal {
    if (price.lte(0)) {
      throw new Error('Price must be greater than 0');
    }
    if (amount.isNegative()) {
      throw new Error('Amount must not be negative');
    }
    // Division must not round up before the floor below, so it uses the truncating PreciseDecimal.
    return new PreciseDecimal(amount).div(price).toDecimalPlaces(this.decimalPlaces, Decimal.ROUND_DOWN);
  }
}

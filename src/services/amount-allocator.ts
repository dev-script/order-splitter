import type Decimal from 'decimal.js';
import { PreciseDecimal } from '../utils/precise-decimal';

/** Splits a total into one amount per weight. */
export interface AmountAllocator {
  allocate(total: Decimal, weights: readonly Decimal[]): Decimal[];
}

const CENTS_PER_DOLLAR = 100;

/**
 * Largest-remainder method: floor every line to whole cents, then give the cents still missing,
 * one each, to the lines with the largest remainders (earlier line wins a tie).
 * The result always adds up exactly to the total and never exceeds it.
 */
export class LargestRemainderAllocator implements AmountAllocator {
  allocate(total: Decimal, weights: readonly Decimal[]): Decimal[] {
    this.validate(total, weights);

    const totalCents = new PreciseDecimal(total).times(CENTS_PER_DOLLAR);
    const weightSum = weights.reduce((sum, weight) => sum.plus(weight), new PreciseDecimal(0));

    // Dividing by the actual weight sum (not 100) keeps the total exact when weights are within tolerance.
    const exactCents = weights.map((weight) => totalCents.times(weight).div(weightSum));
    const flooredCents = exactCents.map((cents) => cents.floor());

    const allocatedCents = flooredCents.reduce((sum, cents) => sum.plus(cents), new PreciseDecimal(0));
    const missingCents = totalCents.minus(allocatedCents).toNumber();

    const linesGettingACent = new Set(
      exactCents
        .map((cents, index) => ({ index, remainder: cents.minus(flooredCents[index]) }))
        .sort((a, b) => b.remainder.comparedTo(a.remainder) || a.index - b.index)
        .slice(0, missingCents)
        .map(({ index }) => index),
    );

    return flooredCents.map((cents, index) =>
      (linesGettingACent.has(index) ? cents.plus(1) : cents).div(CENTS_PER_DOLLAR),
    );
  }

  private validate(total: Decimal, weights: readonly Decimal[]): void {
    if (total.isNegative() || total.decimalPlaces() > 2) {
      throw new Error('Total must be a non-negative amount with at most 2 decimals');
    }
    if (weights.length === 0) {
      throw new Error('At least one weight is required');
    }
    if (weights.some((weight) => weight.lte(0))) {
      throw new Error('Weights must be greater than 0');
    }
  }
}

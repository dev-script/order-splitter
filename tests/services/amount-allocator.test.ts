import Decimal from 'decimal.js';
import { LargestRemainderAllocator } from '../../src/services/amount-allocator';

const allocator = new LargestRemainderAllocator();

const allocate = (total: string, weights: number[]): string[] =>
  allocator
    .allocate(
      new Decimal(total),
      weights.map((weight) => new Decimal(weight)),
    )
    .map((amount) => amount.toFixed(2));

const sum = (amounts: string[]): string =>
  amounts.reduce((total, amount) => total.plus(amount), new Decimal(0)).toFixed(2);

describe('LargestRemainderAllocator', () => {
  it('splits the 60/40 example', () => {
    expect(allocate('100', [60, 40])).toEqual(['60.00', '40.00']);
  });

  it('splits 33.33/33.33/33.34 of $100 exactly', () => {
    expect(allocate('100', [33.33, 33.33, 33.34])).toEqual(['33.33', '33.33', '33.34']);
  });

  it('gives the missing cent to the line with the largest remainder', () => {
    // Exact cents: 333.3, 333.3, 333.4 -> floors leave 1 cent, which goes to the 0.4 remainder.
    expect(allocate('10', [33.33, 33.33, 33.34])).toEqual(['3.33', '3.33', '3.34']);
  });

  it('breaks ties in favour of the earlier line', () => {
    expect(allocate('0.01', [50, 50])).toEqual(['0.01', '0.00']);
  });

  it('never creates money that rounding each line would (0.02 over three lines)', () => {
    // Rounding each line on its own would give 0.01 + 0.01 + 0.01 = 0.03.
    expect(allocate('0.02', [33.333, 33.333, 33.333])).toEqual(['0.01', '0.01', '0.00']);
  });

  it('still adds up to the total when weights are within tolerance of 100', () => {
    const amounts = allocate('100', [33.333, 33.333, 33.333]);

    expect(amounts).toEqual(['33.34', '33.33', '33.33']);
    expect(sum(amounts)).toBe('100.00');
  });

  it.each([
    ['1234.57', [12.5, 37.5, 50]],
    ['0.07', [10, 20, 30, 40]],
    ['999999.99', [14.29, 14.29, 14.28, 14.28, 14.29, 14.28, 14.29]],
    ['5', [99.99, 0.01]],
  ])('lines always add up exactly to the total (%s)', (total, weights) => {
    expect(sum(allocate(total, weights))).toBe(new Decimal(total).toFixed(2));
  });

  it('returns zero amounts for a zero total', () => {
    expect(allocate('0', [60, 40])).toEqual(['0.00', '0.00']);
  });

  it('rejects a total with more than 2 decimal places', () => {
    expect(() => allocate('10.005', [100])).toThrow('Total must be a non-negative amount with at most 2 decimals');
  });

  it('rejects a negative total', () => {
    expect(() => allocate('-10', [100])).toThrow('Total must be a non-negative amount with at most 2 decimals');
  });

  it('rejects an empty list of weights', () => {
    expect(() => allocate('10', [])).toThrow('At least one weight is required');
  });

  it.each([0, -5])('rejects a non-positive weight (%s)', (weight) => {
    expect(() => allocate('10', [100, weight])).toThrow('Weights must be greater than 0');
  });
});

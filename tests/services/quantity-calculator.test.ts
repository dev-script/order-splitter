import Decimal from 'decimal.js';
import { FlooringQuantityCalculator } from '../../src/services/quantity-calculator';

const shares = (decimalPlaces: number, amount: string, price: string): string =>
  new FlooringQuantityCalculator(decimalPlaces).calculate(new Decimal(amount), new Decimal(price)).toString();

describe('FlooringQuantityCalculator', () => {
  it('splits the 60/40 example at the default price', () => {
    expect(shares(3, '60', '100')).toBe('0.6');
    expect(shares(3, '40', '100')).toBe('0.4');
  });

  it('keeps the configured number of decimals: 3 vs 7', () => {
    expect(shares(3, '60', '185.5')).toBe('0.323');
    expect(shares(7, '60', '185.5')).toBe('0.3234501');
  });

  it('floors instead of rounding (2/3 = 0.666..., not 0.667)', () => {
    expect(shares(3, '2', '3')).toBe('0.666');
    expect(shares(7, '2', '3')).toBe('0.6666666');
  });

  it('handles a long repeating result (100 / 3)', () => {
    expect(shares(3, '100', '3')).toBe('33.333');
    expect(shares(7, '100', '3')).toBe('33.3333333');
  });

  it('gives exact results where JS numbers would not (0.3 / 0.1 = 3)', () => {
    expect(shares(3, '0.3', '0.1')).toBe('3');
  });

  it('returns 0 when the amount is too small to buy the smallest unit', () => {
    expect(shares(3, '0.01', '100')).toBe('0');
  });

  it('returns 0 for a zero amount', () => {
    expect(shares(3, '0', '100')).toBe('0');
  });

  it('supports whole shares only (0 decimals)', () => {
    expect(shares(0, '250', '100')).toBe('2');
  });

  it('does not round up while dividing, before the floor is applied', () => {
    // Exact quotient is 0.9999999999999999999999999...; rounding it at 20 digits would give 1.
    expect(shares(3, '1', '1.0000000000000000000000001')).toBe('0.999');
  });

  it.each([
    ['100', '3'],
    ['60', '185.5'],
    ['33.33', '7.77'],
    ['1', '1.0000000000000000000000001'],
  ])('never costs more than the amount (%s at %s)', (amount, price) => {
    const quantity = new FlooringQuantityCalculator(7).calculate(new Decimal(amount), new Decimal(price));

    expect(quantity.times(price).lte(amount)).toBe(true);
  });

  it.each([-1, 2.5, 11])('rejects %s decimal places', (decimalPlaces) => {
    expect(() => new FlooringQuantityCalculator(decimalPlaces)).toThrow(/decimal places/);
  });

  it.each(['0', '-100'])('rejects a non-positive price (%s)', (price) => {
    expect(() => shares(3, '10', price)).toThrow('Price must be greater than 0');
  });

  it('rejects a negative amount', () => {
    expect(() => shares(3, '-10', '100')).toThrow('Amount must not be negative');
  });
});

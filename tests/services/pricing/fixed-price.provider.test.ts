import Decimal from 'decimal.js';
import { FixedPriceProvider } from '../../../src/services/pricing/fixed-price.provider';
import { PriceSource } from '../../../src/types/order.types';

describe('FixedPriceProvider', () => {
  it('returns the configured price for any symbol, marked DEFAULT', async () => {
    const provider = new FixedPriceProvider(new Decimal(100));

    const aapl = await provider.getPrice({ symbol: 'AAPL' });
    const tsla = await provider.getPrice({ symbol: 'TSLA' });

    expect(aapl.price.toString()).toBe('100');
    expect(aapl.source).toBe(PriceSource.DEFAULT);
    expect(tsla.price.toString()).toBe('100');
  });

  it('ignores a partner price (overriding is not its job)', async () => {
    const provider = new FixedPriceProvider(new Decimal(100));

    const quote = await provider.getPrice({ symbol: 'AAPL', price: 185.5 });

    expect(quote.price.toString()).toBe('100');
    expect(quote.source).toBe(PriceSource.DEFAULT);
  });

  it.each([0, -1])('refuses a non-positive price (%s)', (price) => {
    expect(() => new FixedPriceProvider(new Decimal(price))).toThrow('Default price must be greater than 0');
  });
});

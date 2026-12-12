import Decimal from 'decimal.js';
import { PartnerOverridePriceProvider } from '../../../src/services/pricing/partner-override-price.provider';
import { PriceProvider, PriceQuote } from '../../../src/services/pricing/price-provider.interface';
import { PriceSource } from '../../../src/types/order.types';

/** A fake fallback, so these tests do not depend on FixedPriceProvider. */
function fakeFallback(price: string): jest.Mocked<PriceProvider> {
  const quote: PriceQuote = { price: new Decimal(price), source: PriceSource.DEFAULT };
  return { getPrice: jest.fn().mockResolvedValue(quote) };
}

describe('PartnerOverridePriceProvider', () => {
  it('uses the partner price when given, without asking the fallback', async () => {
    const fallback = fakeFallback('100');
    const provider = new PartnerOverridePriceProvider(fallback);

    const quote = await provider.getPrice({ symbol: 'AAPL', price: 185.5 });

    expect(quote.price.toString()).toBe('185.5');
    expect(quote.source).toBe(PriceSource.PARTNER);
    expect(fallback.getPrice).not.toHaveBeenCalled();
  });

  it('keeps the partner price exact (no float noise)', async () => {
    const provider = new PartnerOverridePriceProvider(fakeFallback('100'));

    const quote = await provider.getPrice({ symbol: 'AAPL', price: 0.1 });

    expect(quote.price.toString()).toBe('0.1');
  });

  it('delegates to the fallback when no partner price is given', async () => {
    const fallback = fakeFallback('42');
    const provider = new PartnerOverridePriceProvider(fallback);

    const quote = await provider.getPrice({ symbol: 'TSLA' });

    expect(quote.price.toString()).toBe('42');
    expect(quote.source).toBe(PriceSource.DEFAULT);
    expect(fallback.getPrice).toHaveBeenCalledWith({ symbol: 'TSLA' });
  });

  it('passes fallback failures through unchanged', async () => {
    const fallback: PriceProvider = {
      getPrice: jest.fn().mockRejectedValue(new Error('market data unavailable')),
    };
    const provider = new PartnerOverridePriceProvider(fallback);

    await expect(provider.getPrice({ symbol: 'TSLA' })).rejects.toThrow('market data unavailable');
  });
});

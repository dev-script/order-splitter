import { loadConfig } from '../../src/config';

describe('loadConfig', () => {
  it('uses defaults when values are missing', () => {
    const config = loadConfig({});

    expect(config.port).toBe(3000);
    expect(config.quantityDecimalPlaces).toBe(3);
    expect(config.defaultStockPrice.toString()).toBe('100');
  });

  it('reads values from the given environment', () => {
    const config = loadConfig({
      PORT: '8080',
      QUANTITY_DECIMAL_PLACES: '7',
      DEFAULT_STOCK_PRICE: '99.95',
    });

    expect(config.port).toBe(8080);
    expect(config.quantityDecimalPlaces).toBe(7);
    expect(config.defaultStockPrice.toString()).toBe('99.95');
  });

  it('treats empty values as not set, so their defaults apply', () => {
    const config = loadConfig({ PORT: '', QUANTITY_DECIMAL_PLACES: '  ', DEFAULT_STOCK_PRICE: '' });

    expect(config.port).toBe(3000);
    expect(config.quantityDecimalPlaces).toBe(3);
    expect(config.defaultStockPrice.toString()).toBe('100');
  });

  it('returns a frozen object', () => {
    expect(Object.isFrozen(loadConfig({}))).toBe(true);
  });

  it.each(['abc', '-1', '2.5', '11'])('rejects QUANTITY_DECIMAL_PLACES=%s', (value) => {
    expect(() => loadConfig({ QUANTITY_DECIMAL_PLACES: value })).toThrow(/QUANTITY_DECIMAL_PLACES/);
  });

  it.each(['0', '0.00', '-5', 'abc', '1e2'])('rejects DEFAULT_STOCK_PRICE=%s', (value) => {
    expect(() => loadConfig({ DEFAULT_STOCK_PRICE: value })).toThrow(/DEFAULT_STOCK_PRICE/);
  });

  it.each(['0', '70000', 'http'])('rejects PORT=%s', (value) => {
    expect(() => loadConfig({ PORT: value })).toThrow(/PORT/);
  });

  it('lists every invalid value in one error', () => {
    expect(() => loadConfig({ PORT: 'x', QUANTITY_DECIMAL_PLACES: 'y' })).toThrow(/PORT[\s\S]*QUANTITY_DECIMAL_PLACES/);
  });
});

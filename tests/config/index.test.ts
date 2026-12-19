import { loadConfig } from '../../src/config';

describe('loadConfig', () => {
  it('uses defaults when values are missing', () => {
    const config = loadConfig({});

    expect(config.port).toBe(3000);
    expect(config.quantityDecimalPlaces).toBe(3);
    expect(config.defaultStockPrice.toString()).toBe('100');
    expect(config.market).toEqual({
      timeZone: 'America/New_York',
      opensAt: { hour: 9, minute: 30 },
      closesAt: { hour: 16, minute: 0 },
    });
  });

  it('reads values from the given environment', () => {
    const config = loadConfig({
      PORT: '8080',
      QUANTITY_DECIMAL_PLACES: '7',
      DEFAULT_STOCK_PRICE: '99.95',
      MARKET_TIME_ZONE: 'Asia/Kolkata',
      MARKET_OPENS_AT: '09:15',
      MARKET_CLOSES_AT: '15:30',
    });

    expect(config.port).toBe(8080);
    expect(config.quantityDecimalPlaces).toBe(7);
    expect(config.defaultStockPrice.toString()).toBe('99.95');
    expect(config.market).toEqual({
      timeZone: 'Asia/Kolkata',
      opensAt: { hour: 9, minute: 15 },
      closesAt: { hour: 15, minute: 30 },
    });
  });

  it('treats empty values as not set, so their defaults apply', () => {
    const config = loadConfig({
      PORT: '',
      QUANTITY_DECIMAL_PLACES: '  ',
      DEFAULT_STOCK_PRICE: '',
      MARKET_TIME_ZONE: '',
      MARKET_OPENS_AT: ' ',
      MARKET_CLOSES_AT: '',
    });

    expect(config.port).toBe(3000);
    expect(config.quantityDecimalPlaces).toBe(3);
    expect(config.defaultStockPrice.toString()).toBe('100');
  });

  it('returns a frozen object, all the way down', () => {
    const config = loadConfig({});

    expect(Object.isFrozen(config)).toBe(true);
    expect(Object.isFrozen(config.market)).toBe(true);
    expect(Object.isFrozen(config.market.opensAt)).toBe(true);
  });

  it.each(['EST5EDT-ish', 'New York', 'Mars/Olympus'])('rejects MARKET_TIME_ZONE=%s', (value) => {
    expect(() => loadConfig({ MARKET_TIME_ZONE: value })).toThrow(/MARKET_TIME_ZONE/);
  });

  it.each(['9:30', '24:00', '09:60', '0930', 'noon'])('rejects MARKET_OPENS_AT=%s', (value) => {
    expect(() => loadConfig({ MARKET_OPENS_AT: value })).toThrow(/MARKET_OPENS_AT/);
  });

  it.each([
    ['before', '08:00'],
    ['equal to', '09:30'],
  ])('rejects a closing time %s the opening time', (_case, closesAt) => {
    expect(() => loadConfig({ MARKET_OPENS_AT: '09:30', MARKET_CLOSES_AT: closesAt })).toThrow(
      /must be later than MARKET_OPENS_AT[\s\S]*MARKET_CLOSES_AT/,
    );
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

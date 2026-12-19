import { listOrdersQuerySchema, splitOrderBodySchema } from '../../src/schemas/order.schema';

const validBody = () => ({
  orderType: 'BUY',
  amount: 100,
  portfolio: [
    { symbol: 'AAPL', weight: 60, price: 185.5 },
    { symbol: 'TSLA', weight: 40 },
  ],
});

/** The paths of every problem found, e.g. ['portfolio.0.weight']. */
function problemPaths(input: unknown): string[] {
  const result = splitOrderBodySchema.safeParse(input);
  if (result.success) {
    return [];
  }
  return result.error.issues.map((issue) => issue.path.join('.'));
}

function firstMessage(input: unknown): string {
  const result = splitOrderBodySchema.safeParse(input);
  return result.success ? '' : result.error.issues[0].message;
}

const withItems = (...portfolio: unknown[]) => ({ ...validBody(), portfolio });

describe('splitOrderBodySchema', () => {
  it('accepts a valid order', () => {
    expect(splitOrderBodySchema.parse(validBody())).toEqual(validBody());
  });

  it('accepts SELL', () => {
    expect(problemPaths({ ...validBody(), orderType: 'SELL' })).toEqual([]);
  });

  it('normalises symbols: trims and upper-cases', () => {
    const parsed = splitOrderBodySchema.parse(withItems({ symbol: ' brk.b ', weight: 100 }));

    expect(parsed.portfolio[0].symbol).toBe('BRK.B');
  });

  describe('orderType', () => {
    it.each(['HOLD', 'buy', '', 1, null, undefined])('rejects %p', (orderType) => {
      expect(problemPaths({ ...validBody(), orderType })).toEqual(['orderType']);
    });
  });

  describe('amount', () => {
    it.each([0.01, 100.1, 1_000_000_000_000])('accepts %p', (amount) => {
      expect(problemPaths({ ...validBody(), amount })).toEqual([]);
    });

    it.each([0, -5, '100', null, undefined, true, 1_000_000_000_000.01])('rejects %p', (amount) => {
      expect(problemPaths({ ...validBody(), amount })).toEqual(['amount']);
    });

    it('rejects more than 2 decimal places', () => {
      expect(problemPaths({ ...validBody(), amount: 10.005 })).toEqual(['amount']);
      expect(firstMessage({ ...validBody(), amount: 10.005 })).toBe('Amount must have at most 2 decimal places');
    });
  });

  describe('portfolio', () => {
    it('rejects an empty portfolio', () => {
      expect(problemPaths(withItems())).toEqual(['portfolio']);
      expect(firstMessage(withItems())).toBe('Portfolio must contain at least one stock');
    });

    it.each([null, 'AAPL', {}])('rejects a portfolio that is not an array (%p)', (portfolio) => {
      expect(problemPaths({ ...validBody(), portfolio })).toEqual(['portfolio']);
    });

    it('rejects more than 100 stocks', () => {
      const items = Array.from({ length: 101 }, (_, index) => ({ symbol: `S${index}`, weight: 100 / 101 }));

      expect(problemPaths(withItems(...items))).toContain('portfolio');
    });

    it.each([0, -1, 100.5, '60'])('rejects weight %p', (weight) => {
      expect(problemPaths(withItems({ symbol: 'AAPL', weight }))).toContain('portfolio.0.weight');
    });

    it('rejects weights that do not add up to 100', () => {
      const body = withItems({ symbol: 'AAPL', weight: 60 }, { symbol: 'TSLA', weight: 39 });

      expect(problemPaths(body)).toEqual(['portfolio']);
      expect(firstMessage(body)).toBe('Weights must add up to 100 (got 99)');
    });

    it.each([
      [60.0005, 40],
      [33.333, 33.333, 33.333],
    ])('accepts weights within 0.001 of 100 (%p, %p ...)', (...weights) => {
      const items = weights.map((weight, index) => ({ symbol: `S${index}`, weight }));

      expect(problemPaths(withItems(...items))).toEqual([]);
    });

    it('rejects weights more than 0.001 away from 100', () => {
      const body = withItems({ symbol: 'AAPL', weight: 60 }, { symbol: 'TSLA', weight: 39.998 });

      expect(problemPaths(body)).toEqual(['portfolio']);
    });

    it('rejects duplicate symbols, ignoring case and spaces', () => {
      const body = withItems({ symbol: 'AAPL', weight: 50 }, { symbol: ' aapl', weight: 50 });

      expect(problemPaths(body)).toEqual(['portfolio.1.symbol']);
      expect(firstMessage(body)).toBe("Duplicate symbol 'AAPL'");
    });

    it.each(['', '   ', 'AA PL', '$$$', 'ABCDEFGHIJKLM', 42])('rejects symbol %p', (symbol) => {
      expect(problemPaths(withItems({ symbol, weight: 100 }))).toContain('portfolio.0.symbol');
    });

    it.each([0, -1, '185', 1e-300, 1.0000001, 10_000_000.01])('rejects price %p', (price) => {
      expect(problemPaths(withItems({ symbol: 'AAPL', weight: 100, price }))).toEqual(['portfolio.0.price']);
    });

    it.each([0.000001, 185.123456, 10_000_000])('accepts price %p', (price) => {
      expect(problemPaths(withItems({ symbol: 'AAPL', weight: 100, price }))).toEqual([]);
    });

    it('does not crash the portfolio checks when an item is malformed', () => {
      expect(problemPaths(withItems({ weight: 100 }))).toContain('portfolio.0.symbol');
      expect(problemPaths(withItems({ symbol: 'AAPL' }))).toContain('portfolio.0.weight');
    });
  });

  describe('timeZone', () => {
    it('is optional', () => {
      expect(splitOrderBodySchema.parse(validBody())).not.toHaveProperty('timeZone');
    });

    it.each([
      ['Asia/Kolkata', 'Asia/Kolkata'],
      [' Asia/Kolkata ', 'Asia/Kolkata'],
      ['UTC', 'UTC'],
    ])('accepts %p and keeps it as %p', (input, stored) => {
      expect(splitOrderBodySchema.parse({ ...validBody(), timeZone: input }).timeZone).toBe(stored);
    });

    it.each(['', 'India', 'Mars/Olympus', 530])('rejects %p', (timeZone) => {
      expect(problemPaths({ ...validBody(), timeZone })).toEqual(['timeZone']);
    });
  });

  it('rejects unknown fields, so a typo like "prise" is not silently ignored', () => {
    expect(problemPaths(withItems({ symbol: 'AAPL', weight: 100, prise: 185.5 }))).toEqual(['portfolio.0']);
    expect(problemPaths({ ...validBody(), currency: 'EUR' })).toEqual(['']);
  });

  it('reports every problem at once', () => {
    const body = { orderType: 'HOLD', amount: -1, portfolio: [] };

    expect(problemPaths(body)).toEqual(['orderType', 'amount', 'portfolio']);
  });

  it('rejects a body that is not an object', () => {
    expect(problemPaths(undefined)).toEqual(['']);
    expect(problemPaths('order')).toEqual(['']);
  });
});

describe('listOrdersQuerySchema', () => {
  it('uses page 1 and limit 20 by default', () => {
    expect(listOrdersQuerySchema.parse({})).toEqual({ page: 1, limit: 20 });
  });

  it('converts query-string values to numbers and reads the type filter', () => {
    expect(listOrdersQuerySchema.parse({ page: '2', limit: '100', orderType: 'SELL' })).toEqual({
      page: 2,
      limit: 100,
      orderType: 'SELL',
    });
  });

  it.each([
    { page: '0' },
    { page: '1.5' },
    { page: 'abc' },
    { page: '' },
    { page: '0x2' },
    { page: '1e1' },
    { page: ' 2' },
    { page: '2.0' },
    { page: ['1', '2'] },
    { page: '9007199254740993' },
    { limit: '0' },
    { limit: '101' },
    { orderType: 'HOLD' },
  ])('rejects %p', (query) => {
    expect(listOrdersQuerySchema.safeParse(query).success).toBe(false);
  });
});

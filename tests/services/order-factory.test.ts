import Decimal from 'decimal.js';
import { OrderFactory, OrderLineDraft } from '../../src/services/order-factory';
import { OrderType, PriceSource } from '../../src/types/order.types';

function line(
  symbol: string,
  weight: number,
  price: string,
  amount: string,
  quantity: string,
  source = PriceSource.DEFAULT,
): OrderLineDraft {
  return {
    symbol,
    weight,
    quote: { price: new Decimal(price), source },
    amount: new Decimal(amount),
    quantity: new Decimal(quantity),
  };
}

function createOrder(lines: OrderLineDraft[], totalAmount = '100') {
  const factory = new OrderFactory(() => 'fixed-id');
  return factory.create({
    orderType: OrderType.BUY,
    totalAmount: new Decimal(totalAmount),
    lines,
    executesAt: new Date('2026-12-14T00:00:00.000Z'),
    createdAt: new Date('2026-12-12T10:00:00.000Z'),
    timeZone: 'Asia/Kolkata',
  });
}

describe('OrderFactory', () => {
  it('builds the order with an id, timestamps and money as strings', () => {
    const order = createOrder([
      line('AAPL', 60, '185.5', '60', '0.323', PriceSource.PARTNER),
      line('TSLA', 40, '100', '40', '0.4'),
    ]);

    expect(order).toEqual({
      id: 'fixed-id',
      orderType: 'BUY',
      totalAmount: '100.00',
      currency: 'USD',
      executesAt: '2026-12-14T00:00:00.000Z',
      createdAt: '2026-12-12T10:00:00.000Z',
      timeZone: 'Asia/Kolkata',
      lines: [
        {
          symbol: 'AAPL',
          weight: '60',
          priceUsed: '185.5',
          priceSource: 'PARTNER',
          amount: '60.00',
          quantity: '0.323',
        },
        { symbol: 'TSLA', weight: '40', priceUsed: '100', priceSource: 'DEFAULT', amount: '40.00', quantity: '0.4' },
      ],
      // AAPL: 60 - 0.323 x 185.5 = 0.0835; TSLA: 40 - 0.4 x 100 = 0.
      unallocatedAmount: '0.08',
    });
  });

  it('rounds unallocated cash down to whole cents (0.0082 -> 0.00, not 0.01)', () => {
    // 1 - 0.114 x 8.7 = 0.0082
    const order = createOrder([line('AAPL', 100, '8.7', '1', '0.114')], '1');

    expect(order.unallocatedAmount).toBe('0.00');
  });

  it('counts the whole amount of a zero-quantity line as unallocated, and keeps the line', () => {
    const order = createOrder([line('AAPL', 50, '100', '0.05', '0'), line('TSLA', 50, '100', '0.05', '0')], '0.10');

    expect(order.lines.map((l) => l.quantity)).toEqual(['0', '0']);
    expect(order.unallocatedAmount).toBe('0.10');
  });

  it('never prints numbers in exponent notation', () => {
    const order = createOrder([line('AAPL', 100, '0.0000001', '0.01', '0.0000001')], '0.01');

    expect(order.lines[0].quantity).toBe('0.0000001');
    expect(order.lines[0].priceUsed).toBe('0.0000001');
  });

  it('asks the id generator for a new id for every order', () => {
    let next = 0;
    const factory = new OrderFactory(() => `id-${++next}`);
    const draft = {
      orderType: OrderType.SELL,
      totalAmount: new Decimal(10),
      lines: [line('AAPL', 100, '100', '10', '0.1')],
      executesAt: new Date('2026-12-14T00:00:00.000Z'),
      createdAt: new Date('2026-12-14T10:00:00.000Z'),
      timeZone: 'UTC',
    };

    expect(factory.create(draft).id).toBe('id-1');
    expect(factory.create(draft).id).toBe('id-2');
  });
});

import { InMemoryOrderRepository } from '../../src/repositories/in-memory-order.repository';
import { CURRENCY, Order, OrderType, PriceSource } from '../../src/types/order.types';

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 'order-1',
    orderType: OrderType.BUY,
    totalAmount: '100.00',
    currency: CURRENCY,
    executesAt: '2026-12-14T00:00:00.000Z',
    createdAt: '2026-12-11T10:00:00.000Z',
    timeZone: 'America/New_York',
    lines: [
      {
        symbol: 'AAPL',
        weight: '100',
        priceUsed: '100',
        priceSource: PriceSource.DEFAULT,
        amount: '100.00',
        quantity: '1',
      },
    ],
    unallocatedAmount: '0.00',
    ...overrides,
  };
}

/** Saves orders created one minute apart: order-1 is the oldest. */
async function saveOrders(repository: InMemoryOrderRepository, types: OrderType[]): Promise<void> {
  for (const [index, orderType] of types.entries()) {
    const minute = String(index).padStart(2, '0');
    await repository.save(
      makeOrder({ id: `order-${index + 1}`, orderType, createdAt: `2026-12-11T10:${minute}:00.000Z` }),
    );
  }
}

const ids = (orders: readonly Order[]): string[] => orders.map((order) => order.id);

describe('InMemoryOrderRepository', () => {
  let repository: InMemoryOrderRepository;

  beforeEach(() => {
    repository = new InMemoryOrderRepository();
  });

  describe('save and findById', () => {
    it('finds a saved order by id', async () => {
      const order = makeOrder();

      await repository.save(order);

      expect(await repository.findById('order-1')).toEqual(order);
    });

    it('returns undefined for an unknown id', async () => {
      expect(await repository.findById('missing')).toBeUndefined();
    });

    it('rejects a second order with the same id', async () => {
      await repository.save(makeOrder());

      await expect(repository.save(makeOrder())).rejects.toThrow("Order 'order-1' already exists");
    });
  });

  describe('protecting stored orders', () => {
    it('is not affected by later changes to the object that was saved', async () => {
      const order = makeOrder();
      await repository.save(order);

      (order as { totalAmount: string }).totalAmount = '999.00';
      (order.lines[0] as { quantity: string }).quantity = '999';

      const stored = await repository.findById('order-1');
      expect(stored?.totalAmount).toBe('100.00');
      expect(stored?.lines[0].quantity).toBe('1');
    });

    it('returns orders that cannot be changed', async () => {
      await repository.save(makeOrder());
      const stored = (await repository.findById('order-1')) as Order;

      expect(() => {
        (stored as { totalAmount: string }).totalAmount = '999.00';
      }).toThrow(TypeError);
      expect(() => {
        (stored.lines[0] as { quantity: string }).quantity = '999';
      }).toThrow(TypeError);
      expect(() => {
        (stored.lines as Order['lines'][number][]).push(stored.lines[0]);
      }).toThrow(TypeError);
    });
  });

  describe('findAll', () => {
    it('returns an empty page when there are no orders', async () => {
      expect(await repository.findAll({ page: 1, limit: 20 })).toEqual({
        data: [],
        page: 1,
        limit: 20,
        total: 0,
      });
    });

    it('lists newest first by createdAt, whatever the save order', async () => {
      await repository.save(makeOrder({ id: 'middle', createdAt: '2026-12-11T10:01:00.000Z' }));
      await repository.save(makeOrder({ id: 'oldest', createdAt: '2026-12-11T10:00:00.000Z' }));
      await repository.save(makeOrder({ id: 'newest', createdAt: '2026-12-11T10:02:00.000Z' }));

      const result = await repository.findAll({ page: 1, limit: 20 });

      expect(ids(result.data)).toEqual(['newest', 'middle', 'oldest']);
    });

    it('lists the later-saved order first when createdAt is equal', async () => {
      await repository.save(makeOrder({ id: 'first' }));
      await repository.save(makeOrder({ id: 'second' }));

      const result = await repository.findAll({ page: 1, limit: 20 });

      expect(ids(result.data)).toEqual(['second', 'first']);
    });

    it('splits results into pages and reports the total', async () => {
      await saveOrders(repository, Array(5).fill(OrderType.BUY));

      const page1 = await repository.findAll({ page: 1, limit: 2 });
      const page3 = await repository.findAll({ page: 3, limit: 2 });

      expect(ids(page1.data)).toEqual(['order-5', 'order-4']);
      expect(page1).toMatchObject({ page: 1, limit: 2, total: 5 });
      expect(ids(page3.data)).toEqual(['order-1']);
    });

    it('returns an empty page past the end, still reporting the total', async () => {
      await saveOrders(repository, [OrderType.BUY, OrderType.BUY]);

      const result = await repository.findAll({ page: 4, limit: 2 });

      expect(result.data).toEqual([]);
      expect(result.total).toBe(2);
    });

    it('filters by orderType, and the total counts only matching orders', async () => {
      await saveOrders(repository, [OrderType.BUY, OrderType.SELL, OrderType.BUY, OrderType.SELL]);

      const sells = await repository.findAll({ page: 1, limit: 20, orderType: OrderType.SELL });

      expect(ids(sells.data)).toEqual(['order-4', 'order-2']);
      expect(sells.total).toBe(2);
    });

    it.each([
      { page: 0, limit: 20 },
      { page: 1.5, limit: 20 },
      { page: 1, limit: 0 },
    ])('rejects invalid paging %o', async (query) => {
      await expect(repository.findAll(query)).rejects.toThrow('page and limit must be positive integers');
    });
  });
});

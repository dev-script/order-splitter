import { OrderPresenter } from '../../src/presenters/order.presenter';
import { CURRENCY, type Order, OrderType } from '../../src/types/order.types';

const order: Order = {
  id: 'order-1',
  orderType: OrderType.BUY,
  totalAmount: '100.00',
  currency: CURRENCY,
  executesAt: '2026-12-21T14:30:00.000Z',
  createdAt: '2026-12-19T09:00:00.000Z',
  timeZone: 'Asia/Kolkata',
  lines: [],
  unallocatedAmount: '0.00',
};

describe('OrderPresenter', () => {
  const presenter = new OrderPresenter();

  it("adds the order's times in the user's time zone and keeps the UTC times as they are", () => {
    expect(presenter.toResponse(order)).toEqual({
      ...order,
      local: { executesAt: '2026-12-21T20:00:00.000+05:30', createdAt: '2026-12-19T14:30:00.000+05:30' },
    });
  });

  it("uses each order's own time zone", () => {
    const response = presenter.toResponse({ ...order, timeZone: 'America/New_York' });

    expect(response.local).toEqual({
      executesAt: '2026-12-21T09:30:00.000-05:00',
      createdAt: '2026-12-19T04:00:00.000-05:00',
    });
  });

  it('does not change the stored order', () => {
    const stored = Object.freeze({ ...order });

    presenter.toResponse(stored);

    expect(stored).not.toHaveProperty('local');
  });

  it('presents every order of a page and keeps the paging fields', () => {
    const page = { data: [order, { ...order, id: 'order-2', timeZone: 'UTC' }], page: 2, limit: 2, total: 5 };

    const response = presenter.toPageResponse(page);

    expect(response).toMatchObject({ page: 2, limit: 2, total: 5 });
    expect(response.data.map((o) => o.local.executesAt)).toEqual([
      '2026-12-21T20:00:00.000+05:30',
      '2026-12-21T14:30:00.000+00:00',
    ]);
  });
});

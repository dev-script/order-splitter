import type { Request, Response } from 'express';
import { OrderController, type OrderService, type OrderView } from '../../src/controllers/order.controller';
import { CURRENCY, OrderType, type Order, type OrderResponse } from '../../src/types/order.types';
import { NotFoundError } from '../../src/utils/errors';

const order: Order = {
  id: 'order-1',
  orderType: OrderType.BUY,
  totalAmount: '100.00',
  currency: CURRENCY,
  executesAt: '2026-12-14T00:00:00.000Z',
  createdAt: '2026-12-13T10:00:00.000Z',
  timeZone: 'America/New_York',
  lines: [],
  unallocatedAmount: '0.00',
};

const shown: OrderResponse = { ...order, local: { executesAt: 'local-executes', createdAt: 'local-created' } };

/** A presenter that marks what it returns, so the tests can see the controller sends the presented order. */
function fakeView(): jest.Mocked<OrderView> {
  return {
    toResponse: jest.fn((_order: Order) => shown),
    toPageResponse: jest.fn((page) => ({ ...page, data: page.data.map(() => shown) })),
  };
}

function fakeService(): jest.Mocked<OrderService> {
  return { split: jest.fn(), getById: jest.fn(), list: jest.fn() };
}

/** A response whose methods record their calls and chain like Express's do. */
function fakeResponse() {
  const res = { status: jest.fn(), location: jest.fn(), json: jest.fn() };
  res.status.mockReturnValue(res);
  res.location.mockReturnValue(res);
  res.json.mockReturnValue(res);
  return res;
}

const asResponse = (res: ReturnType<typeof fakeResponse>) => res as unknown as Response;

describe('OrderController', () => {
  it('split passes the validated body to the service and answers 201 with a Location header', async () => {
    const service = fakeService();
    service.split.mockResolvedValue(order);
    const body = { orderType: OrderType.BUY, amount: 100, portfolio: [{ symbol: 'AAPL', weight: 100 }] };
    const res = fakeResponse();

    await new OrderController(service, fakeView()).split(
      { body, baseUrl: '/api/v1/orders' } as Request,
      asResponse(res),
    );

    expect(service.split).toHaveBeenCalledWith(body);
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.location).toHaveBeenCalledWith('/api/v1/orders/order-1');
    expect(res.json).toHaveBeenCalledWith(shown);
  });

  it('list passes the validated query to the service and returns the page', async () => {
    const service = fakeService();
    const page = { data: [order], page: 2, limit: 10, total: 11 };
    service.list.mockResolvedValue(page);
    const query = { page: 2, limit: 10, orderType: OrderType.SELL };
    const res = fakeResponse();

    await new OrderController(service, fakeView()).list({ query } as unknown as Request, asResponse(res));

    expect(service.list).toHaveBeenCalledWith(query);
    expect(res.json).toHaveBeenCalledWith({ ...page, data: [shown] });
  });

  it('getById returns the order for the id in the URL', async () => {
    const service = fakeService();
    service.getById.mockResolvedValue(order);
    const res = fakeResponse();

    await new OrderController(service, fakeView()).getById(
      { params: { id: 'order-1' } } as Request<{ id: string }>,
      asResponse(res),
    );

    expect(service.getById).toHaveBeenCalledWith('order-1');
    expect(res.json).toHaveBeenCalledWith(shown);
  });

  it('lets service errors propagate so the error middleware can answer them', async () => {
    const service = fakeService();
    service.getById.mockRejectedValue(new NotFoundError('Order', 'nope'));

    const call = new OrderController(service, fakeView()).getById(
      { params: { id: 'nope' } } as Request<{ id: string }>,
      asResponse(fakeResponse()),
    );

    await expect(call).rejects.toBeInstanceOf(NotFoundError);
  });
});

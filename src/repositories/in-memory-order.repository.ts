import type { Order } from '../types/order.types';
import type { OrderQuery, OrderRepository, Page } from './order.repository';

/** Keeps orders in a Map for the life of the process. All data is lost on restart. */
export class InMemoryOrderRepository implements OrderRepository {
  private readonly orders = new Map<string, Order>();

  async save(order: Order): Promise<void> {
    if (this.orders.has(order.id)) {
      throw new Error(`Order '${order.id}' already exists`);
    }
    this.orders.set(order.id, this.frozenCopy(order));
  }

  async findById(id: string): Promise<Order | undefined> {
    return this.orders.get(id);
  }

  async findAll({ page, limit, orderType }: OrderQuery): Promise<Page<Order>> {
    if (!this.isPositiveInteger(page) || !this.isPositiveInteger(limit)) {
      throw new Error('page and limit must be positive integers');
    }

    const matching = this.newestFirst().filter((order) => !orderType || order.orderType === orderType);
    const start = (page - 1) * limit;

    return { data: matching.slice(start, start + limit), page, limit, total: matching.length };
  }

  /**
   * Sorted by createdAt, newest first. Starting from reversed insertion order and using a
   * stable sort means orders created in the same millisecond list the later-saved one first.
   */
  private newestFirst(): Order[] {
    return [...this.orders.values()].reverse().sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }

  /** Stored orders are copies, frozen so they can be handed out without being changed. */
  private frozenCopy(order: Order): Order {
    const lines = order.lines.map((line) => Object.freeze({ ...line }));
    return Object.freeze({ ...order, lines: Object.freeze(lines) });
  }

  private isPositiveInteger(value: number): boolean {
    return Number.isInteger(value) && value > 0;
  }
}

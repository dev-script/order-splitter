import type { Order, OrderType } from '../types/order.types';

export interface OrderQuery {
  /** 1-based page number. */
  readonly page: number;
  readonly limit: number;
  readonly orderType?: OrderType;
}

export interface Page<T> {
  readonly data: readonly T[];
  readonly page: number;
  readonly limit: number;
  /** Number of matching items across all pages. */
  readonly total: number;
}

/**
 * Storage for split orders. Async so a database-backed version fits the same contract.
 * Implementations must not let callers change stored orders.
 */
export interface OrderRepository {
  /** Rejects if an order with the same id already exists: history is never overwritten. */
  save(order: Order): Promise<void>;
  findById(id: string): Promise<Order | undefined>;
  /** Matching orders, newest first. */
  findAll(query: OrderQuery): Promise<Page<Order>>;
}

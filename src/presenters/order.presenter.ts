import type { Page } from '../repositories/order.repository';
import type { Order, OrderResponse } from '../types/order.types';
import { TimeZone } from '../utils/time-zone';

/**
 * Turns a stored order (UTC times only) into what the API returns: the same order, plus its times
 * in the user's own time zone. Storage never holds local times; they are worked out on the way out.
 */
export class OrderPresenter {
  /** One TimeZone per zone name. There are only a few hundred zone names, so this cannot grow without limit. */
  private readonly zones = new Map<string, TimeZone>();

  toResponse(order: Order): OrderResponse {
    const zone = this.zone(order.timeZone);
    return {
      ...order,
      local: {
        executesAt: zone.formatIso(new Date(order.executesAt)),
        createdAt: zone.formatIso(new Date(order.createdAt)),
      },
    };
  }

  toPageResponse(page: Page<Order>): Page<OrderResponse> {
    return { ...page, data: page.data.map((order) => this.toResponse(order)) };
  }

  private zone(name: string): TimeZone {
    let zone = this.zones.get(name);
    if (!zone) {
      zone = new TimeZone(name);
      this.zones.set(name, zone);
    }
    return zone;
  }
}

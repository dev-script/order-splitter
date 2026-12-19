import type { Request, Response } from 'express';
import type { OrderPresenter } from '../presenters/order.presenter';
import type { ListOrdersQuery, SplitOrderBody } from '../schemas/order.schema';
import type { OrderSplitterService } from '../services/order-splitter.service';

/** Only the service methods this controller calls, so tests can pass a simple fake. */
export type OrderService = Pick<OrderSplitterService, 'split' | 'getById' | 'list'>;
export type OrderView = Pick<OrderPresenter, 'toResponse' | 'toPageResponse'>;

/**
 * HTTP in, HTTP out: reads already-validated input, calls the service, shapes the result, picks the status code.
 * Methods are arrow functions so they keep `this` when handed to the router.
 */
export class OrderController {
  constructor(
    private readonly service: OrderService,
    private readonly view: OrderView,
  ) {}

  split = async (req: Request, res: Response): Promise<void> => {
    // Express types the body as `any`; the validate middleware has replaced it with the parsed, normalised value.
    const body = req.body as SplitOrderBody;
    const order = await this.service.split(body);
    res.status(201).location(`${req.baseUrl}/${order.id}`).json(this.view.toResponse(order));
  };

  list = async (req: Request, res: Response): Promise<void> => {
    // Express types req.query as raw strings; the validate middleware replaced it with the parsed query.
    const query = req.query as unknown as ListOrdersQuery;
    res.json(this.view.toPageResponse(await this.service.list(query)));
  };

  getById = async (req: Request<{ id: string }>, res: Response): Promise<void> => {
    res.json(this.view.toResponse(await this.service.getById(req.params.id)));
  };
}

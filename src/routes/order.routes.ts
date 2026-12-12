import { Router } from 'express';
import type { OrderController } from '../controllers/order.controller';
import { validate } from '../middleware/validate.middleware';
import { listOrdersQuerySchema, splitOrderBodySchema } from '../schemas/order.schema';

/** Routes under /api/v1/orders. Each request is validated before it reaches the controller. */
export function createOrderRouter(controller: OrderController): Router {
  const router = Router();

  router.post('/split', validate(splitOrderBodySchema, 'body'), controller.split);
  router.get('/', validate(listOrdersQuerySchema, 'query'), controller.list);
  router.get('/:id', controller.getById);

  return router;
}

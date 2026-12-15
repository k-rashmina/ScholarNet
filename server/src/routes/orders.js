import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/requireAuth.js';
import { Order } from '../models/order.js';
import { checkout, CheckoutError } from '../services/orders.js';

const input = z.strictObject({ checkoutKey: z.uuid().toLowerCase(), cartVersion: z.int().nonnegative() });

function receipt(order) {
  const { id, items, totalFeeCents, currency, orderDate, dueDate, emailStatus } = order;
  return { id, items, totalFeeCents, currency, orderDate, dueDate, emailStatus };
}

export function orderRoutes(secret, sendConfirmation) {
  const router = Router();
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  }, requireAuth(secret));

  router.post('/', async (req, res) => {
    const parsed = input.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, code: 'INVALID_CHECKOUT',
        message: 'Provide a UUID checkoutKey and a non-negative integer cartVersion.' });
    }
    try {
      const { order, created } = await checkout(req.user, parsed.data, sendConfirmation);
      res.status(created ? 201 : 200).json({ success: true, order: receipt(order) });
    } catch (error) {
      if (!(error instanceof CheckoutError)) throw error;
      res.status(error.status).json({ success: false, code: error.code, message: error.message });
    }
  });

  router.get('/:id', async (req, res) => {
    if (!/^[a-f0-9]{24}$/i.test(req.params.id)) {
      return res.status(400).json({ success: false, code: 'INVALID_ID', message: 'Invalid order ID.' });
    }
    const order = await Order.findOne({ _id: req.params.id, userId: req.user.id });
    if (!order) return res.status(404).json({ success: false, code: 'ORDER_NOT_FOUND', message: 'Order not found.' });
    res.json({ success: true, order: receipt(order) });
  });
  return router;
}

import { Router } from 'express';
import { ordersController } from '../controllers/orders.controller';
import { requireAuth } from '../../platform/middleware/requireAuth';
import { requireRole } from '../../platform/middleware/requireRole';
import { validate } from '../../platform/middleware/validate';
import { apiLimiter } from '../../platform/config/rateLimiter';
import { createOrderSchema, updateOrderSchema, acceptPriceSchema, submitDepositProofSchema } from '../../modules/orders/orders.schemas';

const router = Router();

router.get('/', apiLimiter, requireAuth, ordersController.findAll);
router.post('/', apiLimiter, requireAuth, validate(createOrderSchema), ordersController.create);
router.patch('/:id', apiLimiter, requireAuth, requireRole('admin', 'staff'), validate(updateOrderSchema), ordersController.update);
router.post('/:id/accept-price', apiLimiter, requireAuth, validate(acceptPriceSchema), ordersController.acceptPrice);
router.post('/:id/deposit-proof', apiLimiter, requireAuth, validate(submitDepositProofSchema), ordersController.submitDepositProof);
router.post('/:id/confirm-deposit', apiLimiter, requireAuth, requireRole('admin', 'staff'), ordersController.confirmDeposit);
router.post('/:id/reject-deposit', apiLimiter, requireAuth, requireRole('admin', 'staff'), ordersController.rejectDeposit);
router.delete('/:id', apiLimiter, requireAuth, ordersController.softDelete);
router.post('/:id/restore', apiLimiter, requireAuth, requireRole('admin', 'staff'), ordersController.restore);
router.get('/:id/timeline', apiLimiter, requireAuth, ordersController.timeline);

export default router;

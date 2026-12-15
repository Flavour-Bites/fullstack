import { getPrisma } from '../../../platform/config/prisma';
import { makeId } from '../../../../shared/utils/ids';
import {
  AuthorizationError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../../platform/errors/index';
import {
  notifyCustomerStatusChange,
  notifyStaffPriceConfirmed,
} from '../../../platform/integrations/telegram/telegramNotifications';
import { ordersRepository } from '../repositories/orders.repository';
import { orderStatusEventsRepository } from '../repositories/order-status-events.repository';
import type { OrderActor } from '../orders.types';

export async function confirmOrderPrice(
  orderId: string,
  userId: string,
  role: string,
  source?: OrderActor['source'],
) {
  const prisma = getPrisma();
  const actorSource = source ?? (role === 'customer' ? 'customer_api' : 'staff_api');

  const updated = await prisma.$transaction(async (tx) => {
    const order = await ordersRepository.findById(tx, orderId);
    if (!order) {
      throw new NotFoundError('Order not found.');
    }

    if (role === 'customer' && order.userId !== userId) {
      throw new AuthorizationError('You can only confirm your own cake order.');
    }

    if (order.status !== 'Priced') {
      throw new ValidationError(`Order is currently in "${order.status}" status and cannot be confirmed.`);
    }

    if (!order.price) {
      throw new ValidationError('Cake price is not ready yet.');
    }

    const finalPrice = order.finalPrice ?? order.price;
    const depositAmount = order.depositAmount ?? 0;

    if (depositAmount > finalPrice) {
      throw new ValidationError('Deposit amount cannot exceed final price.');
    }

    const result = await ordersRepository.compareAndSwapStatus(tx, {
      id: orderId,
      expectedStatus: 'Priced',
      nextStatus: 'Confirmed',
      data: {
        finalPrice,
        priceConfirmedAt: new Date(),
        depositDeadline: new Date(Date.now() + 48 * 60 * 60 * 1000),
        remainingBalance: finalPrice - depositAmount,
      },
    });

    if (result.count === 0) {
      throw new ConflictError('Order status changed. Please refresh and try again.');
    }

    await orderStatusEventsRepository.create(tx, {
      id: makeId('ose'),
      orderId,
      fromStatus: 'Priced',
      toStatus: 'Confirmed',
      changedById: userId,
      source: actorSource,
      note: 'Cake price confirmed.',
    });

    const refreshed = await ordersRepository.findById(tx, orderId);
    if (!refreshed) {
      throw new NotFoundError('Order not found.');
    }

    return refreshed;
  });

  notifyCustomerStatusChange(orderId).catch((err: Error) =>
    console.error('[Notify] Customer notice failed:', err.message),
  );
  notifyStaffPriceConfirmed(updated).catch((err: Error) =>
    console.error('[Notify] Staff price-confirmed notice failed:', err.message),
  );

  return updated;
}


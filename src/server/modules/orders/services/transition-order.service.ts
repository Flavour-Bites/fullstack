import type { OrderStatus } from '@prisma/client';
import { getPrisma } from '../../../platform/config/prisma';
import { makeId } from '../../../../shared/utils/ids';
import { ConflictError, NotFoundError } from '../../../platform/errors/index';
import { notifyCustomerStatusChange } from '../../../platform/integrations/telegram/telegramNotifications';
import { assertValidTransition } from '../policies/order-status.policy';
import { ordersRepository } from '../repositories/orders.repository';
import { orderStatusEventsRepository } from '../repositories/order-status-events.repository';
import type { OrderActor } from '../orders.types';

export async function transitionOrder(
  orderId: string,
  toStatus: OrderStatus,
  actor: OrderActor,
) {
  const prisma = getPrisma();
  const { updated, changed } = await prisma.$transaction(async (tx) => {
    const current = await ordersRepository.findById(tx, orderId);
    if (!current) {
      throw new NotFoundError('Order not found.');
    }

    if (current.status === toStatus) {
      return { updated: current, changed: false };
    }

    assertValidTransition(current.status, toStatus);

    const result = await ordersRepository.compareAndSwapStatus(tx, {
      id: orderId,
      expectedStatus: current.status,
      nextStatus: toStatus,
    });

    if (result.count === 0) {
      throw new ConflictError('Order status changed. Please refresh and try again.');
    }

    await orderStatusEventsRepository.create(tx, {
      id: makeId('ose'),
      orderId,
      fromStatus: current.status,
      toStatus,
      changedById: actor.userId ?? null,
      source: actor.source,
      note: actor.note ?? null,
    });

    const refreshed = await ordersRepository.findById(tx, orderId);
    if (!refreshed) {
      throw new NotFoundError('Order not found.');
    }

    return { updated: refreshed, changed: true };
  });

  if (changed) {
    notifyCustomerStatusChange(orderId).catch((err: Error) =>
      console.error('[Notify] Customer notice failed:', err.message),
    );
  }

  return updated;
}


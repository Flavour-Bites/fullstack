import { getPrisma } from '../../../platform/config/prisma';
import { makeId } from '../../../../shared/utils/ids';
import { calculateDeposit } from '../../../../shared/constants/payment';
import {
  AuthorizationError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../../platform/errors/index';
import {
  notifyCustomerDepositConfirmed,
  notifyStaffDepositSubmitted,
} from '../../../platform/integrations/telegram/telegramNotifications';
import { ordersRepository } from '../repositories/orders.repository';
import { orderStatusEventsRepository } from '../repositories/order-status-events.repository';
import type { OrderActor } from '../orders.types';

export interface SubmitDepositProofInput {
  paymentMethod: 'telebirr' | 'cbe';
  reference: string;
}

export async function submitDepositProof(
  orderId: string,
  userId: string,
  role: string,
  input: SubmitDepositProofInput,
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
      throw new AuthorizationError('You can only submit payment proof for your own cake order.');
    }

    if (order.status === 'Cancelled' || order.status === 'Completed') {
      throw new ValidationError(`Cannot submit payment proof for a ${order.status.toLowerCase()} order.`);
    }

    if (order.paymentStatus !== 'unpaid') {
      throw new ValidationError('Deposit has already been verified for this order.');
    }

    const methodLabel = input.paymentMethod.toUpperCase();
    const cleanRef = input.reference.trim();

    const saved = await ordersRepository.update(tx, orderId, {
      depositPaymentMethod: input.paymentMethod,
      depositReference: cleanRef,
    });

    await orderStatusEventsRepository.create(tx, {
      id: makeId('ose'),
      orderId,
      fromStatus: order.status,
      toStatus: order.status,
      changedById: userId,
      source: actorSource,
      note: `Submitted ${methodLabel} deposit reference: ${cleanRef}`,
    });

    return saved;
  });

  notifyStaffDepositSubmitted(updated).catch((err: Error) =>
    console.error('[Notify] Staff deposit proof notice failed:', err.message),
  );

  return updated;
}

export async function confirmDeposit(
  orderId: string,
  actor: OrderActor,
) {
  const prisma = getPrisma();

  const updated = await prisma.$transaction(async (tx) => {
    const order = await ordersRepository.findById(tx, orderId);
    if (!order) {
      throw new NotFoundError('Order not found.');
    }

    if (order.status === 'Cancelled' || order.status === 'Completed') {
      throw new ValidationError(`Cannot confirm deposit for a ${order.status.toLowerCase()} order.`);
    }

    if (order.paymentStatus !== 'unpaid') {
      throw new ConflictError('Deposit has already been confirmed for this order.');
    }

    const totalPrice = order.finalPrice ?? order.price ?? 0;
    if (totalPrice <= 0) {
      throw new ValidationError('Order price must be set before confirming a deposit.');
    }

    const depositAmount = calculateDeposit(totalPrice);
    const remainingBalance = totalPrice - depositAmount;

    const saved = await ordersRepository.update(tx, orderId, {
      depositAmount,
      depositPaidAt: new Date(),
      remainingBalance,
      paymentStatus: 'partial',
    });

    await orderStatusEventsRepository.create(tx, {
      id: makeId('ose'),
      orderId,
      fromStatus: order.status,
      toStatus: order.status,
      changedById: actor.userId ?? null,
      source: actor.source,
      note: `40% deposit (${depositAmount.toLocaleString()} ETB) verified and confirmed.`,
    });

    return saved;
  });

  notifyCustomerDepositConfirmed(updated).catch((err: Error) =>
    console.error('[Notify] Customer deposit confirmation failed:', err.message),
  );

  return updated;
}


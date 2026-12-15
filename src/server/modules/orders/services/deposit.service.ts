import { Prisma } from '@prisma/client';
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
import { depositRepository } from '../repositories/deposit.repository';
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

    if (order.paymentStatus !== 'unpaid' || order.depositStatus === 'CONFIRMED') {
      throw new ValidationError('Deposit has already been verified for this order.');
    }

    if (order.depositStatus === 'EXPIRED') {
      throw new ValidationError('The deposit deadline for this order has expired.');
    }

    if (order.depositDeadline && order.depositDeadline.getTime() < Date.now() && order.depositStatus === 'PENDING') {
      throw new ValidationError('The 48-hour deposit deadline for this order has expired.');
    }

    const totalPrice = order.finalPrice ?? order.price ?? 0;
    const requiredDeposit = totalPrice > 0 ? calculateDeposit(totalPrice) : 0;
    const methodLabel = input.paymentMethod.toUpperCase();
    const cleanRef = input.reference.trim();

    try {
      await depositRepository.createPayment(tx, {
        id: makeId('dep'),
        orderId,
        method: input.paymentMethod,
        transactionReference: cleanRef,
        amount: requiredDeposit,
        status: 'PROOF_SUBMITTED',
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictError('This transaction reference has already been submitted.');
      }
      throw err;
    }

    const saved = await ordersRepository.update(tx, orderId, {
      depositPaymentMethod: input.paymentMethod,
      depositReference: cleanRef,
      depositStatus: 'PROOF_SUBMITTED',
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
  let alreadyConfirmed = false;

  const updated = await prisma.$transaction(async (tx) => {
    const order = await ordersRepository.findById(tx, orderId);
    if (!order) {
      throw new NotFoundError('Order not found.');
    }

    if (order.status === 'Cancelled' || order.status === 'Completed') {
      throw new ValidationError(`Cannot confirm deposit for a ${order.status.toLowerCase()} order.`);
    }

    // Idempotent confirmation: return existing order if already confirmed
    if (order.depositStatus === 'CONFIRMED' || order.paymentStatus !== 'unpaid') {
      alreadyConfirmed = true;
      return order;
    }

    const totalPrice = order.finalPrice ?? order.price ?? 0;
    if (totalPrice <= 0) {
      throw new ValidationError('Order price must be set before confirming a deposit.');
    }

    const depositAmount = calculateDeposit(totalPrice);
    const remainingBalance = Math.max(0, totalPrice - depositAmount);
    const now = new Date();

    const latestPayment = await depositRepository.findLatestByOrderId(tx, orderId);
    if (latestPayment && latestPayment.status !== 'CONFIRMED') {
      await depositRepository.updatePayment(tx, latestPayment.id, {
        status: 'CONFIRMED',
        verifiedById: actor.userId ?? null,
        verifiedAt: now,
      });
    }

    const saved = await ordersRepository.update(tx, orderId, {
      depositAmount,
      depositPaidAt: now,
      remainingBalance,
      paymentStatus: 'partial',
      depositStatus: 'CONFIRMED',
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

  if (!alreadyConfirmed) {
    notifyCustomerDepositConfirmed(updated).catch((err: Error) =>
      console.error('[Notify] Customer deposit confirmation failed:', err.message),
    );
  }

  return updated;
}

export async function rejectDeposit(
  orderId: string,
  actor: OrderActor,
  reason: string,
) {
  const prisma = getPrisma();
  const cleanReason = reason.trim() || 'Transaction reference could not be verified.';

  return prisma.$transaction(async (tx) => {
    const order = await ordersRepository.findById(tx, orderId);
    if (!order) {
      throw new NotFoundError('Order not found.');
    }

    if (order.depositStatus === 'CONFIRMED' || order.paymentStatus !== 'unpaid') {
      throw new ConflictError('Cannot reject a deposit that has already been confirmed.');
    }

    const latestPayment = await depositRepository.findLatestByOrderId(tx, orderId);
    if (latestPayment) {
      await depositRepository.updatePayment(tx, latestPayment.id, {
        status: 'REJECTED',
        verifiedById: actor.userId ?? null,
        verifiedAt: new Date(),
        rejectionReason: cleanReason,
      });
    }

    const saved = await ordersRepository.update(tx, orderId, {
      depositStatus: 'REJECTED',
    });

    await orderStatusEventsRepository.create(tx, {
      id: makeId('ose'),
      orderId,
      fromStatus: order.status,
      toStatus: order.status,
      changedById: actor.userId ?? null,
      source: actor.source,
      note: `Deposit proof rejected: ${cleanReason}`,
    });

    return saved;
  });
}

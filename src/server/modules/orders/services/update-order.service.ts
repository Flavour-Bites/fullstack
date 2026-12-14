import type { OrderStatus, Prisma } from '@prisma/client';
import { getPrisma } from '../../../platform/config/prisma';
import { makeId } from '../../../../shared/utils/ids';
import { ConflictError, NotFoundError, ValidationError } from '../../../platform/errors/index';
import { notifyCustomerStatusChange } from '../../../platform/integrations/telegram/telegramNotifications';
import { assertValidTransition, normalizeMoney } from '../policies/order-status.policy';
import { ordersRepository } from '../repositories/orders.repository';
import { orderStatusEventsRepository } from '../repositories/order-status-events.repository';
import type { OrderActor, OrderUpdateInput } from '../orders.types';

function parseMoneyField(value: unknown): number | null {
  if (value === undefined) return null;
  const normalized = normalizeMoney(value);
  if (normalized === null) {
    throw new ValidationError('Please enter a valid amount.');
  }
  return normalized;
}

function parseDateField(value: string | null | undefined, fieldName: string): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new ValidationError(`Invalid date provided for ${fieldName}.`);
  }
  return parsed;
}

export async function updateOrder(
  orderId: string,
  input: OrderUpdateInput,
  actor: OrderActor,
) {
  const prisma = getPrisma();

  const { updated, statusChanged } = await prisma.$transaction(async (tx) => {
    const current = await ordersRepository.findById(tx, orderId);
    if (!current) {
      throw new NotFoundError('Order not found.');
    }

    let targetStatus: OrderStatus | undefined = input.status;
    if (
      targetStatus === undefined &&
      input.price !== undefined &&
      (current.status === 'Received' || current.status === 'Designing')
    ) {
      targetStatus = 'Priced';
    }

    if (targetStatus !== undefined) {
      assertValidTransition(current.status, targetStatus);
    }

    const updateData: Prisma.CustomCakeRequestUpdateInput = {};

    const nextPrice = input.price !== undefined ? parseMoneyField(input.price) : undefined;
    const nextFinalPriceInput = input.finalPrice !== undefined ? parseMoneyField(input.finalPrice) : undefined;
    const nextDepositInput = input.depositAmount !== undefined ? parseMoneyField(input.depositAmount) : undefined;
    const depositPaidAt = parseDateField(input.depositPaidAt, 'depositPaidAt');
    const priceConfirmedAt = parseDateField(input.priceConfirmedAt, 'priceConfirmedAt');

    const hasCommercialUpdate =
      nextPrice !== undefined ||
      nextFinalPriceInput !== undefined ||
      nextDepositInput !== undefined ||
      depositPaidAt !== undefined ||
      priceConfirmedAt !== undefined;

    if (hasCommercialUpdate) {
      const effectiveFinalPrice =
        nextFinalPriceInput !== undefined ? nextFinalPriceInput : current.finalPrice;
      const effectiveDeposit =
        nextDepositInput !== undefined ? nextDepositInput : current.depositAmount;

      if (
        effectiveDeposit !== null &&
        effectiveDeposit !== undefined &&
        effectiveDeposit > 0 &&
        (effectiveFinalPrice === null || effectiveFinalPrice === undefined)
      ) {
        throw new ValidationError('Please set the final price before recording a deposit.');
      }

      if (
        effectiveFinalPrice !== null &&
        effectiveFinalPrice !== undefined &&
        effectiveDeposit !== null &&
        effectiveDeposit !== undefined &&
        effectiveDeposit > effectiveFinalPrice
      ) {
        throw new ValidationError('Deposit amount cannot exceed final price.');
      }

      if (nextPrice !== undefined) updateData.price = nextPrice;
      if (nextFinalPriceInput !== undefined) updateData.finalPrice = nextFinalPriceInput;
      if (nextDepositInput !== undefined) updateData.depositAmount = nextDepositInput;
      if (depositPaidAt !== undefined) updateData.depositPaidAt = depositPaidAt;
      if (priceConfirmedAt !== undefined) updateData.priceConfirmedAt = priceConfirmedAt;

      if (effectiveFinalPrice !== null && effectiveFinalPrice !== undefined) {
        updateData.remainingBalance = effectiveFinalPrice - (effectiveDeposit ?? 0);
      } else if (effectiveDeposit !== null && effectiveDeposit !== undefined) {
        updateData.remainingBalance = 0;
      }
    }

    if (input.designStyle !== undefined) updateData.designStyle = input.designStyle;
    if (input.specialInstructions !== undefined) {
      updateData.specialInstructions = input.specialInstructions ?? '';
    }
    if (input.bakerNote !== undefined) updateData.bakerNote = input.bakerNote;

    let latest = current;

    if (Object.keys(updateData).length > 0) {
      latest = await ordersRepository.update(tx, orderId, updateData);
    }

    let didChangeStatus = false;
    if (targetStatus !== undefined && targetStatus !== current.status) {
      const result = await ordersRepository.compareAndSwapStatus(tx, {
        id: orderId,
        expectedStatus: current.status,
        nextStatus: targetStatus,
      });

      if (result.count === 0) {
        throw new ConflictError('Order status changed. Please refresh and try again.');
      }

      const note = input.status !== undefined ? (input.note ?? null) : 'Cake price was set.';
      await orderStatusEventsRepository.create(tx, {
        id: makeId('ose'),
        orderId,
        fromStatus: current.status,
        toStatus: targetStatus,
        changedById: actor.userId ?? null,
        source: actor.source,
        note,
      });

      const refreshed = await ordersRepository.findById(tx, orderId);
      if (!refreshed) {
        throw new NotFoundError('Order not found.');
      }
      latest = refreshed;
      didChangeStatus = true;
    }

    return { updated: latest, statusChanged: didChangeStatus };
  });

  if (statusChanged) {
    notifyCustomerStatusChange(orderId).catch((err: Error) =>
      console.error('[Notify] Customer notice failed:', err.message),
    );
  }

  return updated;
}


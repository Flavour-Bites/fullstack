import { getPrisma } from '../../../platform/config/prisma';
import { makeId, makeOrderId } from '../../../../shared/utils/ids';
import { formatRequestDate } from '../../../../shared/utils/dateFormat';
import { businessAvailabilityService } from '../../business/businessAvailability.service';
import { notifyStaffNewOrder } from '../../../platform/integrations/telegram/telegramNotifications';
import { ValidationError } from '../../../platform/errors/index';
import { ordersRepository } from '../repositories/orders.repository';
import { orderStatusEventsRepository } from '../repositories/order-status-events.repository';
import type { OrderActor } from '../orders.types';

export interface CreateOrderInput {
  contactName: string;
  contactPhone: string;
  eventType: string;
  guestCount: number;
  eventDate: string;
  designStyle?: string | null;
  flavor: string;
  tierCount: number;
  specialInstructions?: string | null;
  referenceImage?: string | null;
  referenceImagePublicId?: string | null;
  referenceImageFormat?: string | null;
  referenceImageBytes?: number | null;
  requestDate?: string;
}

export async function createOrder(
  data: CreateOrderInput,
  userId: string,
  source: OrderActor['source'] = 'customer_api',
) {
  const validation = await businessAvailabilityService.validateOrderDate(data.eventDate);
  if (!validation.valid) {
    throw new ValidationError(validation.error || 'The selected date is not available.');
  }

  const prisma = getPrisma();
  const order = await prisma.$transaction(async (tx) => {
    const created = await ordersRepository.create(tx, {
      id: makeOrderId(),
      userId,
      contactName: data.contactName,
      contactPhone: data.contactPhone,
      eventType: data.eventType,
      guestCount: data.guestCount,
      eventDate: validation.normalizedDate ?? data.eventDate,
      designStyle: data.designStyle ?? '',
      flavor: data.flavor,
      tierCount: data.tierCount,
      specialInstructions: data.specialInstructions ?? '',
      referenceImage: data.referenceImage ?? null,
      referenceImagePublicId: data.referenceImagePublicId ?? null,
      referenceImageFormat: data.referenceImageFormat ?? null,
      referenceImageBytes: data.referenceImageBytes ?? null,
      requestDate: data.requestDate || formatRequestDate(),
      status: 'Received',
    });

    await orderStatusEventsRepository.create(tx, {
      id: makeId('ose'),
      orderId: created.id,
      fromStatus: null,
      toStatus: 'Received',
      changedById: userId,
      source,
      note: null,
    });

    return created;
  });

  notifyStaffNewOrder(order).catch((err: Error) =>
    console.error('[Notify] Staff order notice failed:', err.message),
  );

  return order;
}


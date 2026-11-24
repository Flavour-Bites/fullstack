import type { Prisma } from '@prisma/client';
import type { DbClient } from './orders.repository';
import { ORDER_STATUS_EVENT_INCLUDE } from '../queries/order.queries';

export const orderStatusEventsRepository = {
  create(db: DbClient, data: Prisma.OrderStatusEventUncheckedCreateInput) {
    return db.orderStatusEvent.create({
      data,
    });
  },

  findByOrderId(db: DbClient, orderId: string) {
    return db.orderStatusEvent.findMany({
      where: { orderId },
      include: ORDER_STATUS_EVENT_INCLUDE,
      orderBy: { createdAt: 'asc' },
    });
  },
};


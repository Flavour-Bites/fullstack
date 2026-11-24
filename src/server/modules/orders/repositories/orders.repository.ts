import type { OrderStatus, Prisma, PrismaClient } from '@prisma/client';
import { ORDER_SAFE_INCLUDE } from '../queries/order.queries';

export type DbClient = PrismaClient | Prisma.TransactionClient;

export const DEFAULT_ORDERS_LIMIT = 100;
export const MAX_ORDERS_LIMIT = 200;

export const ordersRepository = {
  findById(
    db: DbClient,
    id: string,
    options?: { includeDeleted?: boolean },
  ) {
    return db.customCakeRequest.findFirst({
      where: {
        id,
        ...(options?.includeDeleted ? {} : { deletedAt: null }),
      },
      include: ORDER_SAFE_INCLUDE,
    });
  },

  findActiveByUserId(db: DbClient, userId: string, limit = 5) {
    const safeLimit = Math.min(Math.max(1, limit), MAX_ORDERS_LIMIT);
    return db.customCakeRequest.findMany({
      where: {
        userId,
        deletedAt: null,
        status: { notIn: ['Completed', 'Cancelled'] },
      },
      orderBy: { createdAt: 'desc' },
      take: safeLimit,
    });
  },

  search(db: DbClient, query: string, limit = 30) {
    const safeLimit = Math.min(Math.max(1, limit), MAX_ORDERS_LIMIT);
    return db.customCakeRequest.findMany({
      where: {
        deletedAt: null,
        OR: [
          { id: { contains: query, mode: 'insensitive' } },
          { contactName: { contains: query, mode: 'insensitive' } },
          { flavor: { contains: query, mode: 'insensitive' } },
          { eventType: { contains: query, mode: 'insensitive' } },
          { contactPhone: { contains: query, mode: 'insensitive' } },
        ],
      },
      orderBy: { createdAt: 'desc' },
      take: safeLimit,
    });
  },

  findMany(
    db: DbClient,
    params: {
      includeDeleted?: boolean;
      userId?: string;
      limit?: number;
      offset?: number;
    } = {},
  ) {
    const take = Math.min(Math.max(1, params.limit ?? DEFAULT_ORDERS_LIMIT), MAX_ORDERS_LIMIT);
    const skip = Math.max(0, params.offset ?? 0);

    return db.customCakeRequest.findMany({
      where: {
        ...(params.includeDeleted ? {} : { deletedAt: null }),
        ...(params.userId !== undefined ? { userId: params.userId } : {}),
      },
      include: ORDER_SAFE_INCLUDE,
      orderBy: { createdAt: 'desc' },
      take,
      skip,
    });
  },

  create(db: DbClient, data: Prisma.CustomCakeRequestUncheckedCreateInput) {
    return db.customCakeRequest.create({
      data,
      include: ORDER_SAFE_INCLUDE,
    });
  },

  update(
    db: DbClient,
    id: string,
    data: Prisma.CustomCakeRequestUpdateInput,
  ) {
    return db.customCakeRequest.update({
      where: { id },
      data,
      include: ORDER_SAFE_INCLUDE,
    });
  },

  compareAndSwapStatus(
    db: DbClient,
    params: {
      id: string;
      expectedStatus: OrderStatus;
      nextStatus: OrderStatus;
      data?: Omit<Prisma.CustomCakeRequestUpdateManyMutationInput, 'status'>;
    },
  ) {
    return db.customCakeRequest.updateMany({
      where: {
        id: params.id,
        status: params.expectedStatus,
        deletedAt: null,
      },
      data: {
        ...params.data,
        status: params.nextStatus,
      },
    });
  },

  softDelete(db: DbClient, id: string) {
    return db.customCakeRequest.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
  },

  restore(db: DbClient, id: string) {
    return db.customCakeRequest.update({
      where: { id },
      data: { deletedAt: null },
      include: ORDER_SAFE_INCLUDE,
    });
  },
};


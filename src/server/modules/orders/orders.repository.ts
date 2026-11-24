import { getPrisma } from '../../platform/config/prisma';
import { makeId } from '../../../shared/utils/ids';
import type { OrderStatus } from '@prisma/client';
import type { OrderActor } from './orders.types';
import { ConflictError, NotFoundError } from '../../platform/errors/index';

export const SAFE_ORDER_USER_SELECT = {
  id: true,
  name: true,
  role: true,
  telegramId: true,
  telegramUsername: true,
  telegramPhone: true,
  telegramPhoto: true,
  notifyViaTelegram: true,
  dietaryPreferences: true,
  language: true,
  createdAt: true,
} as const;

export const ORDER_SAFE_INCLUDE = {
  user: {
    select: SAFE_ORDER_USER_SELECT,
  },
} as const;

export const ordersRepository = {
  async create(data: {
    id: string;
    userId: string;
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
    requestDate: string;
  }, actor: OrderActor) {
    const prisma = getPrisma();
    return prisma.$transaction(async (tx) => {
      const order = await tx.customCakeRequest.create({
        data: {
          id: data.id,
          userId: data.userId,
          contactName: data.contactName,
          contactPhone: data.contactPhone,
          eventType: data.eventType,
          guestCount: data.guestCount,
          eventDate: data.eventDate,
          designStyle: data.designStyle ?? '',
          flavor: data.flavor,
          tierCount: data.tierCount,
          specialInstructions: data.specialInstructions ?? '',
          referenceImage: data.referenceImage ?? null,
          referenceImagePublicId: data.referenceImagePublicId ?? null,
          referenceImageFormat: data.referenceImageFormat ?? null,
          referenceImageBytes: data.referenceImageBytes ?? null,
          requestDate: data.requestDate,
          status: 'Received',
        },
        include: ORDER_SAFE_INCLUDE,
      });

      await tx.orderStatusEvent.create({
        data: {
          id: makeId('ose'),
          orderId: order.id,
          fromStatus: null,
          toStatus: 'Received',
          changedById: actor.userId ?? null,
          source: actor.source,
          note: actor.note ?? null,
        },
      });

      return order;
    });
  },

  async findById(id: string) {
    const prisma = getPrisma();
    return prisma.customCakeRequest.findUnique({
      where: { id },
      include: ORDER_SAFE_INCLUDE,
    });
  },

  async findActiveByUserId(userId: string, limit = 5) {
    const prisma = getPrisma();
    return prisma.customCakeRequest.findMany({
      where: {
        userId,
        deletedAt: null,
        status: { notIn: ['Completed', 'Cancelled'] },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  },

  async search(query: string, limit = 30) {
    const prisma = getPrisma();
    return prisma.customCakeRequest.findMany({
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
      take: limit,
    });
  },

  async findMany(
    includeDeleted = false,
    userId?: string,
    role?: 'customer' | 'staff' | 'admin',
  ) {
    const prisma = getPrisma();
    const baseWhere = {
      ...(includeDeleted ? {} : { deletedAt: null }),
      ...(role === 'customer' ? { userId } : {}),
    };

    return prisma.customCakeRequest.findMany({
      where: baseWhere,
      include: ORDER_SAFE_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
  },

  async updateStatus(
    orderId: string,
    toStatus: OrderStatus,
    actor: OrderActor,
  ) {
    const prisma = getPrisma();
    return prisma.$transaction(async (tx) => {
      const current = await tx.customCakeRequest.findUnique({
        where: { id: orderId },
        select: { id: true, status: true, deletedAt: true },
      });

      if (!current || current.deletedAt) {
        throw new NotFoundError('Order not found.');
      }

      if (current.status === toStatus) {
        const unchanged = await tx.customCakeRequest.findUnique({
          where: { id: orderId },
          include: ORDER_SAFE_INCLUDE,
        });

        if (!unchanged) {
          throw new NotFoundError('Order not found.');
        }

        return unchanged;
      }

      const result = await tx.customCakeRequest.updateMany({
        where: {
          id: orderId,
          status: current.status,
          deletedAt: null,
        },
        data: { status: toStatus },
      });

      if (result.count === 0) {
        throw new ConflictError('Order status changed. Please refresh and try again.');
      }

      await tx.orderStatusEvent.create({
        data: {
          id: makeId('ose'),
          orderId,
          fromStatus: current.status,
          toStatus,
          changedById: actor.userId ?? null,
          source: actor.source,
          note: actor.note ?? null,
        },
      });

      const updated = await tx.customCakeRequest.findUnique({
        where: { id: orderId },
        include: ORDER_SAFE_INCLUDE,
      });

      if (!updated) {
        throw new NotFoundError('Order not found.');
      }

      return updated;
    });
  },

  async acceptPrice(
    orderId: string,
    commercials: { finalPrice: number; priceConfirmedAt: Date },
    actor: OrderActor,
  ) {
    const prisma = getPrisma();
    return prisma.$transaction(async (tx) => {
      const current = await tx.customCakeRequest.findUnique({
        where: { id: orderId },
        select: { id: true, status: true, deletedAt: true },
      });

      if (!current || current.deletedAt) {
        throw new NotFoundError('Order not found.');
      }

      if (current.status !== 'Priced') {
        throw new ConflictError(`Order is currently in "${current.status}" status and cannot be confirmed.`);
      }

      const result = await tx.customCakeRequest.updateMany({
        where: {
          id: orderId,
          status: 'Priced',
          deletedAt: null,
        },
        data: {
          finalPrice: commercials.finalPrice,
          priceConfirmedAt: commercials.priceConfirmedAt,
          status: 'Confirmed',
        },
      });

      if (result.count === 0) {
        throw new ConflictError('Order status changed. Please refresh and try again.');
      }

      await tx.orderStatusEvent.create({
        data: {
          id: makeId('ose'),
          orderId,
          fromStatus: current.status,
          toStatus: 'Confirmed',
          changedById: actor.userId ?? null,
          source: actor.source,
          note: actor.note ?? 'Cake price confirmed.',
        },
      });

      return tx.customCakeRequest.findUnique({
        where: { id: orderId },
        include: ORDER_SAFE_INCLUDE,
      });
    });
  },

  async updateCommercials(
    orderId: string,
    input: {
      price?: number | null;
      finalPrice?: number | null;
      depositAmount?: number | null;
      depositPaidAt?: Date | null;
      priceConfirmedAt?: Date | null;
    },
  ) {
    const prisma = getPrisma();
    return prisma.$transaction(async (tx) => {
      const current = await tx.customCakeRequest.findUnique({
        where: { id: orderId },
        select: { finalPrice: true, depositAmount: true, deletedAt: true },
      });
      if (!current || current.deletedAt) throw new NotFoundError('Order not found.');

      const nextFinalPrice =
        input.finalPrice !== undefined
          ? input.finalPrice
          : current.finalPrice;
      const nextDeposit =
        input.depositAmount !== undefined
          ? input.depositAmount
          : current.depositAmount;

      return tx.customCakeRequest.update({
        where: { id: orderId },
        data: {
          ...(input.price !== undefined ? { price: input.price } : {}),
          ...(input.finalPrice !== undefined ? { finalPrice: input.finalPrice } : {}),
          ...(input.priceConfirmedAt !== undefined ? { priceConfirmedAt: input.priceConfirmedAt } : {}),
          ...(input.depositPaidAt !== undefined ? { depositPaidAt: input.depositPaidAt } : {}),
          depositAmount: nextDeposit,
          remainingBalance: Math.max((nextFinalPrice ?? 0) - (nextDeposit ?? 0), 0),
        },
      });
    });
  },

  async updateDesignAndNotes(
    orderId: string,
    data: { designStyle?: string; specialInstructions?: string; bakerNote?: string },
  ) {
    const prisma = getPrisma();
    return prisma.customCakeRequest.update({
      where: { id: orderId },
      data: {
        ...(data.designStyle !== undefined ? { designStyle: String(data.designStyle) } : {}),
        ...(data.specialInstructions !== undefined ? { specialInstructions: String(data.specialInstructions) } : {}),
        ...(data.bakerNote !== undefined ? { bakerNote: String(data.bakerNote) } : {}),
      },
    });
  },

  async softDelete(orderId: string) {
    const prisma = getPrisma();
    return prisma.customCakeRequest.update({
      where: { id: orderId },
      data: { deletedAt: new Date() },
    });
  },

  async restore(orderId: string) {
    const prisma = getPrisma();
    return prisma.customCakeRequest.update({
      where: { id: orderId },
      data: { deletedAt: null },
    });
  },

  async findStatusEvents(orderId: string) {
    const prisma = getPrisma();
    return prisma.orderStatusEvent.findMany({
      where: { orderId },
      include: {
        changedBy: { select: { id: true, name: true, role: true, telegramUsername: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
  },
};

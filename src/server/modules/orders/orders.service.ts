import type { OrderStatus } from '@prisma/client';
import { getPrisma } from '../../platform/config/prisma';
import { AuthorizationError } from '../../platform/errors/index';
import { ordersRepository } from './repositories/orders.repository';
import { orderStatusEventsRepository } from './repositories/order-status-events.repository';
import { createOrder, type CreateOrderInput } from './services/create-order.service';
import { updateOrder } from './services/update-order.service';
import { transitionOrder } from './services/transition-order.service';
import { confirmOrderPrice } from './services/confirm-order-price.service';
import {
  submitDepositProof,
  confirmDeposit,
  rejectDeposit,
  type SubmitDepositProofInput,
} from './services/deposit.service';
import type { OrderActor, OrderUpdateInput } from './orders.types';

export const ordersService = {
  create(
    data: CreateOrderInput,
    userId: string,
    source: OrderActor['source'] = 'customer_api',
  ) {
    return createOrder(data, userId, source);
  },

  async findAll(params: {
    includeDeleted?: boolean;
    userId?: string;
    role?: 'customer' | 'staff' | 'admin';
    limit?: number;
    offset?: number;
  }) {
    if (params.role === 'customer' && !params.userId) {
      throw new AuthorizationError('Customer order lookup requires a user.');
    }

    const prisma = getPrisma();
    return ordersRepository.findMany(prisma, {
      includeDeleted: params.includeDeleted ?? false,
      userId: params.role === 'customer' ? params.userId : undefined,
      limit: params.limit,
      offset: params.offset,
    });
  },

  findById(id: string, options?: { includeDeleted?: boolean }) {
    const prisma = getPrisma();
    return ordersRepository.findById(prisma, id, options);
  },

  update(orderId: string, input: OrderUpdateInput, actor: OrderActor) {
    return updateOrder(orderId, input, actor);
  },

  changeStatus(orderId: string, status: OrderStatus, actor: OrderActor) {
    return transitionOrder(orderId, status, actor);
  },

  acceptPrice(
    orderId: string,
    userId: string,
    role: string,
    source?: OrderActor['source'],
  ) {
    return confirmOrderPrice(orderId, userId, role, source);
  },

  submitDepositProof(
    orderId: string,
    userId: string,
    role: string,
    input: SubmitDepositProofInput,
    source?: OrderActor['source'],
  ) {
    return submitDepositProof(orderId, userId, role, input, source);
  },

  confirmDeposit(orderId: string, actor: OrderActor) {
    return confirmDeposit(orderId, actor);
  },

  rejectDeposit(orderId: string, actor: OrderActor, reason: string) {
    return rejectDeposit(orderId, actor, reason);
  },

  findActiveByUserId(userId: string, limit = 5) {
    const prisma = getPrisma();
    return ordersRepository.findActiveByUserId(prisma, userId, limit);
  },

  search(query: string, limit = 30) {
    const prisma = getPrisma();
    return ordersRepository.search(prisma, query, limit);
  },

  searchForStaff(query: string, actor: { id: string; role: string }, limit = 30) {
    if (actor.role !== 'staff' && actor.role !== 'admin') {
      return Promise.resolve([]);
    }
    const prisma = getPrisma();
    return ordersRepository.search(prisma, query, limit);
  },

  async findByIdForUser(orderId: string, actor: { id: string; role: string }) {
    const prisma = getPrisma();
    const order = await ordersRepository.findById(prisma, orderId);
    if (!order) return null;
    if (actor.role === 'staff' || actor.role === 'admin') {
      return order;
    }
    if (order.userId === actor.id) {
      return order;
    }
    return null;
  },

  softDelete(orderId: string) {
    const prisma = getPrisma();
    return ordersRepository.softDelete(prisma, orderId);
  },

  restore(orderId: string) {
    const prisma = getPrisma();
    return ordersRepository.restore(prisma, orderId);
  },

  getTimeline(orderId: string) {
    const prisma = getPrisma();
    return orderStatusEventsRepository.findByOrderId(prisma, orderId);
  },
};

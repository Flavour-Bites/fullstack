import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ORDER_SAFE_INCLUDE,
  SAFE_ORDER_USER_SELECT,
} from '@server/modules/orders/queries/order.queries.js';
import {
  DEFAULT_ORDERS_LIMIT,
  MAX_ORDERS_LIMIT,
  ordersRepository,
} from '@server/modules/orders/repositories/orders.repository.js';
import { orderStatusEventsRepository } from '@server/modules/orders/repositories/order-status-events.repository.js';

function createMockDb() {
  return {
    customCakeRequest: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    orderStatusEvent: {
      create: vi.fn(),
      findMany: vi.fn(),
    },
  };
}

describe('order queries selection', () => {
  it('never selects passwordHash for order users', () => {
    expect(SAFE_ORDER_USER_SELECT).not.toHaveProperty('passwordHash');
    expect(JSON.stringify(ORDER_SAFE_INCLUDE)).not.toContain('passwordHash');
  });

  it('uses the safe user select for the order user relation', () => {
    expect(ORDER_SAFE_INCLUDE.user.select).toBe(SAFE_ORDER_USER_SELECT);
  });
});

describe('ordersRepository', () => {
  let db: ReturnType<typeof createMockDb>;

  beforeEach(() => {
    db = createMockDb();
  });

  it('findById filters out soft-deleted orders by default', async () => {
    db.customCakeRequest.findFirst.mockResolvedValue(null);

    await ordersRepository.findById(db as any, 'FB-1');

    expect(db.customCakeRequest.findFirst).toHaveBeenCalledWith({
      where: { id: 'FB-1', deletedAt: null },
      include: ORDER_SAFE_INCLUDE,
    });
  });

  it('findById includes soft-deleted orders when includeDeleted is true', async () => {
    db.customCakeRequest.findFirst.mockResolvedValue({ id: 'FB-1', deletedAt: new Date() });

    await ordersRepository.findById(db as any, 'FB-1', { includeDeleted: true });

    expect(db.customCakeRequest.findFirst).toHaveBeenCalledWith({
      where: { id: 'FB-1' },
      include: ORDER_SAFE_INCLUDE,
    });
  });

  it('findMany enforces bounded pagination and soft-delete filter by default', async () => {
    db.customCakeRequest.findMany.mockResolvedValue([]);

    await ordersRepository.findMany(db as any, { limit: 999, offset: 20 });

    expect(db.customCakeRequest.findMany).toHaveBeenCalledWith({
      where: { deletedAt: null },
      include: ORDER_SAFE_INCLUDE,
      orderBy: { createdAt: 'desc' },
      take: MAX_ORDERS_LIMIT,
      skip: 20,
    });
  });

  it('findMany uses default limit when none provided', async () => {
    db.customCakeRequest.findMany.mockResolvedValue([]);

    await ordersRepository.findMany(db as any, { userId: 'usr_1' });

    expect(db.customCakeRequest.findMany).toHaveBeenCalledWith({
      where: { deletedAt: null, userId: 'usr_1' },
      include: ORDER_SAFE_INCLUDE,
      orderBy: { createdAt: 'desc' },
      take: DEFAULT_ORDERS_LIMIT,
      skip: 0,
    });
  });

  it('compareAndSwapStatus applies conditional expectedStatus and deletedAt: null', async () => {
    db.customCakeRequest.updateMany.mockResolvedValue({ count: 1 });

    const result = await ordersRepository.compareAndSwapStatus(db as any, {
      id: 'FB-1',
      expectedStatus: 'Priced',
      nextStatus: 'Confirmed',
      data: { finalPrice: 5000 },
    });

    expect(db.customCakeRequest.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'FB-1',
        status: 'Priced',
        deletedAt: null,
      },
      data: {
        finalPrice: 5000,
        status: 'Confirmed',
      },
    });
    expect(result).toEqual({ count: 1 });
  });
});

describe('orderStatusEventsRepository', () => {
  it('creates an order status event', async () => {
    const db = createMockDb();
    db.orderStatusEvent.create.mockResolvedValue({ id: 'ose_1' });

    await orderStatusEventsRepository.create(db as any, {
      id: 'ose_1',
      orderId: 'FB-1',
      fromStatus: 'Received',
      toStatus: 'Designing',
      changedById: 'usr_admin',
      source: 'admin_api',
      note: null,
    });

    expect(db.orderStatusEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        id: 'ose_1',
        orderId: 'FB-1',
        fromStatus: 'Received',
        toStatus: 'Designing',
      }),
    });
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockTx, mockPrisma } = vi.hoisted(() => {
  const mockTx = {
    customCakeRequest: {
      findUnique: vi.fn(),
      updateMany: vi.fn(),
    },
    orderStatusEvent: {
      create: vi.fn(),
    },
  };

  return {
    mockTx,
    mockPrisma: {
      $transaction: vi.fn((callback: (tx: typeof mockTx) => unknown) => callback(mockTx)),
    },
  };
});

vi.mock('@server/platform/config/prisma.js', () => ({
  getPrisma: () => mockPrisma,
}));

import {
  ORDER_SAFE_INCLUDE,
  SAFE_ORDER_USER_SELECT,
  ordersRepository,
} from '@server/modules/orders/orders.repository.js';

describe('order repository user selection', () => {
  it('never selects passwordHash for order users', () => {
    expect(SAFE_ORDER_USER_SELECT).not.toHaveProperty('passwordHash');
    expect(JSON.stringify(ORDER_SAFE_INCLUDE)).not.toContain('passwordHash');
  });

  it('uses the safe user select for the order user relation', () => {
    expect(ORDER_SAFE_INCLUDE.user.select).toBe(SAFE_ORDER_USER_SELECT);
  });
});


describe('ordersRepository status transitions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockTx.orderStatusEvent.create.mockResolvedValue({});
  });

  it('rejects a status transition when the order changed concurrently', async () => {
    mockTx.customCakeRequest.findUnique.mockResolvedValue({
      id: 'FB-1',
      status: 'Received',
      deletedAt: null,
    });
    mockTx.customCakeRequest.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      ordersRepository.updateStatus('FB-1', 'Designing', {
        userId: 'usr_admin',
        source: 'admin_api',
      }),
    ).rejects.toThrow('Order status changed. Please refresh and try again.');

    expect(mockTx.orderStatusEvent.create).not.toHaveBeenCalled();
  });

  it('updates the status only when the expected status still matches', async () => {
    const updatedOrder = {
      id: 'FB-1',
      status: 'Designing',
      deletedAt: null,
      user: { id: 'usr_1', name: 'Customer', role: 'customer' },
    };

    mockTx.customCakeRequest.findUnique
      .mockResolvedValueOnce({ id: 'FB-1', status: 'Received', deletedAt: null })
      .mockResolvedValueOnce(updatedOrder);
    mockTx.customCakeRequest.updateMany.mockResolvedValue({ count: 1 });

    const result = await ordersRepository.updateStatus('FB-1', 'Designing', {
      userId: 'usr_admin',
      source: 'admin_api',
      note: 'Moving to design',
    });

    expect(mockTx.customCakeRequest.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'FB-1',
        status: 'Received',
        deletedAt: null,
      },
      data: { status: 'Designing' },
    });
    expect(mockTx.orderStatusEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        orderId: 'FB-1',
        fromStatus: 'Received',
        toStatus: 'Designing',
        changedById: 'usr_admin',
        source: 'admin_api',
        note: 'Moving to design',
      }),
    });
    expect(result).toBe(updatedOrder);
  });

  it('rejects accepting a price when the order is no longer Priced', async () => {
    mockTx.customCakeRequest.findUnique.mockResolvedValue({
      id: 'FB-1',
      status: 'Priced',
      deletedAt: null,
    });
    mockTx.customCakeRequest.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      ordersRepository.acceptPrice(
        'FB-1',
        { finalPrice: 5000, priceConfirmedAt: new Date() },
        { userId: 'usr_1', source: 'customer_api' },
      ),
    ).rejects.toThrow('Order status changed. Please refresh and try again.');

    expect(mockTx.orderStatusEvent.create).not.toHaveBeenCalled();
  });

  it('rejects accepting a price when current status is not Priced', async () => {
    mockTx.customCakeRequest.findUnique.mockResolvedValue({
      id: 'FB-1',
      status: 'Confirmed',
      deletedAt: null,
    });

    await expect(
      ordersRepository.acceptPrice(
        'FB-1',
        { finalPrice: 5000, priceConfirmedAt: new Date() },
        { userId: 'usr_1', source: 'customer_api' },
      ),
    ).rejects.toThrow('Order is currently in "Confirmed" status and cannot be confirmed.');

    expect(mockTx.customCakeRequest.updateMany).not.toHaveBeenCalled();
    expect(mockTx.orderStatusEvent.create).not.toHaveBeenCalled();
  });
});

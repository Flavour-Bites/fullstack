import { beforeEach, describe, it, expect, vi } from 'vitest';
import { ordersService } from '@server/modules/orders/orders.service.js';
import { ordersRepository } from '@server/modules/orders/repositories/orders.repository.js';
import { orderStatusEventsRepository } from '@server/modules/orders/repositories/order-status-events.repository.js';

const mockOrder = {
  id: 'FB-ABC123',
  userId: 'usr_123',
  contactName: 'Test User',
  contactPhone: '+251911111111',
  eventType: 'Birthday',
  guestCount: 30,
  eventDate: '2026-07-15',
  designStyle: 'Simple',
  flavor: 'Vanilla',
  tierCount: 2,
  specialInstructions: '',
  referenceImage: null,
  referenceImagePublicId: null,
  referenceImageFormat: null,
  referenceImageBytes: null,
  requestDate: 'June 23, 2026',
  status: 'Received' as const,
  price: null as number | null,
  finalPrice: null as number | null,
  depositAmount: null as number | null,
  remainingBalance: 0,
  paymentStatus: 'unpaid',
  deletedAt: null as Date | null,
  createdAt: new Date(),
  bakerNote: null,
  depositPaidAt: null,
  priceConfirmedAt: null,
  user: { id: 'usr_123', name: 'Test User', role: 'customer' },
};

const mockPricedOrder = {
  ...mockOrder,
  id: 'FB-PRICED',
  status: 'Priced' as const,
  price: 5000,
};

const mockPricedNoPriceOrder = {
  ...mockOrder,
  id: 'FB-PRICED-NO-PRICE',
  status: 'Priced' as const,
  price: null,
};

const mockCompletedOrder = {
  ...mockOrder,
  id: 'FB-COMPLETED',
  status: 'Completed' as const,
};

const mockCancelledOrder = {
  ...mockOrder,
  id: 'FB-CANCELLED',
  status: 'Cancelled' as const,
};

const mockOrdersById: Record<string, any> = {
  'FB-ABC123': mockOrder,
  'FB-PRICED': mockPricedOrder,
  'FB-PRICED-NO-PRICE': mockPricedNoPriceOrder,
  'FB-COMPLETED': mockCompletedOrder,
  'FB-CANCELLED': mockCancelledOrder,
};

function getMockOrder(id: string) {
  return mockOrdersById[id] ?? mockOrder;
}

vi.mock('@server/modules/orders/repositories/orders.repository.js', () => ({
  ordersRepository: {
    create: vi.fn((_db, data) => Promise.resolve({ ...mockOrder, id: data.id })),
    findById: vi.fn((_db, id, options) => {
      if (id === 'FB-ABC123') return Promise.resolve(mockOrder);
      if (id === 'FB-PRICED') return Promise.resolve(mockPricedOrder);
      if (id === 'FB-PRICED-NO-PRICE') return Promise.resolve(mockPricedNoPriceOrder);
      if (id === 'FB-COMPLETED') return Promise.resolve(mockCompletedOrder);
      if (id === 'FB-CANCELLED') return Promise.resolve(mockCancelledOrder);
      if (id === 'FB-DELETED') {
        return options?.includeDeleted
          ? Promise.resolve({ ...mockOrder, id: 'FB-DELETED', deletedAt: new Date() })
          : Promise.resolve(null);
      }
      return Promise.resolve(null);
    }),
    findMany: vi.fn(() => Promise.resolve([mockOrder])),
    update: vi.fn((_db, id, data) =>
      Promise.resolve({ ...getMockOrder(id), id, ...data }),
    ),
    compareAndSwapStatus: vi.fn(() => Promise.resolve({ count: 1 })),
    softDelete: vi.fn((_db, id) => Promise.resolve({ ...mockOrder, id, deletedAt: new Date() })),
    restore: vi.fn((_db, id) => Promise.resolve({ ...mockOrder, id, deletedAt: null })),
    findActiveByUserId: vi.fn(() => Promise.resolve([mockOrder])),
    search: vi.fn(() => Promise.resolve([mockOrder])),
  },
}));

vi.mock('@server/modules/orders/repositories/order-status-events.repository.js', () => ({
  orderStatusEventsRepository: {
    create: vi.fn(() => Promise.resolve({ id: 'ose_1' })),
    findByOrderId: vi.fn(() => Promise.resolve([])),
  },
}));

vi.mock('@shared/utils/ids.js', () => ({
  makeId: vi.fn(() => 'ose_1'),
  makeOrderId: vi.fn(() => 'FB-TEST001'),
}));

vi.mock('@server/platform/integrations/telegram/telegramNotifications.js', () => ({
  notifyStaffNewOrder: vi.fn(() => Promise.resolve()),
  notifyCustomerStatusChange: vi.fn(() => Promise.resolve()),
  notifyStaffPriceConfirmed: vi.fn(() => Promise.resolve()),
}));

vi.mock('@server/modules/business/businessAvailability.service.js', () => ({
  businessAvailabilityService: {
    validateOrderDate: vi.fn((date: string) => {
      if (date === 'invalid-date') {
        return Promise.resolve({ valid: false, error: 'The selected date is not available.' });
      }
      return Promise.resolve({ valid: true });
    }),
  },
}));

vi.mock('@server/platform/config/prisma.js', () => {
  const prismaClient = {
    $transaction: vi.fn((callback: (tx: unknown) => unknown) => callback(prismaClient)),
  };
  return {
    getPrisma: vi.fn(() => prismaClient),
  };
});

describe('ordersService.create', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('creates an order with initial Received event and notifies staff', async () => {
    const data = {
      contactName: 'Test User',
      contactPhone: '+251911111111',
      eventType: 'Birthday',
      guestCount: 30,
      eventDate: '2026-07-15',
      flavor: 'Vanilla',
      tierCount: 2,
    };
    const order = await ordersService.create(data, 'usr_123');
    expect(order.id).toBe('FB-TEST001');
    expect(order.contactName).toBe('Test User');
    expect(orderStatusEventsRepository.create).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        orderId: 'FB-TEST001',
        fromStatus: null,
        toStatus: 'Received',
      }),
    );
  });

  it('throws ValidationError when selected date is unavailable', async () => {
    const data = {
      contactName: 'Test User',
      contactPhone: '+251911111111',
      eventType: 'Birthday',
      guestCount: 30,
      eventDate: 'invalid-date',
      flavor: 'Vanilla',
      tierCount: 2,
    };
    await expect(ordersService.create(data, 'usr_123'))
      .rejects.toThrow('The selected date is not available.');
  });
});

describe('ordersService.findAll', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns orders', async () => {
    const result = await ordersService.findAll({});
    expect(result).toHaveLength(1);
  });

  it('rejects customer order listings without a user id', async () => {
    await expect(ordersService.findAll({ role: 'customer' }))
      .rejects.toThrow('Customer order lookup requires a user.');
  });
});

describe('ordersService.findById', () => {
  it('returns order by id', async () => {
    const order = await ordersService.findById('FB-ABC123');
    expect(order?.id).toBe('FB-ABC123');
  });

  it('returns null for missing order', async () => {
    const order = await ordersService.findById('FB-NOPE');
    expect(order).toBeNull();
  });
});

describe('ordersService.update', () => {
  const actor = { userId: 'usr_001', source: 'admin_api' as const };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('throws NotFoundError when the order does not exist', async () => {
    await expect(ordersService.update('FB-NOPE', { status: 'Designing' }, actor))
      .rejects.toThrow('Order not found');
  });

  it('promotes only pre-price orders to Priced when price is set', async () => {
    vi.mocked(ordersRepository.findById)
      .mockResolvedValueOnce(mockOrder as any)
      .mockResolvedValueOnce({ ...mockOrder, price: 5000, status: 'Priced' } as any);

    const result = await ordersService.update('FB-ABC123', { price: 5000 }, actor);
    expect(result?.status).toBe('Priced');
    expect(ordersRepository.compareAndSwapStatus).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        id: 'FB-ABC123',
        expectedStatus: 'Received',
        nextStatus: 'Priced',
      }),
    );
  });

  it('does not revert terminal orders to Priced when price is set', async () => {
    const result = await ordersService.update('FB-COMPLETED', { price: 5000 }, actor);
    expect(result?.status).toBe('Completed');
    expect(ordersRepository.compareAndSwapStatus).not.toHaveBeenCalled();
  });

  it('does not revert cancelled orders to Priced when price is set', async () => {
    const result = await ordersService.update('FB-CANCELLED', { price: 5000 }, actor);
    expect(result?.status).toBe('Cancelled');
    expect(ordersRepository.compareAndSwapStatus).not.toHaveBeenCalled();
  });

  it('throws ValidationError on an invalid explicit status transition and does not write commercials', async () => {
    await expect(ordersService.update('FB-COMPLETED', { status: 'Priced', price: 9999 }, actor))
      .rejects.toThrow('Cannot change status from Completed to Priced');
    expect(ordersRepository.update).not.toHaveBeenCalled();
  });

  it('throws ValidationError when depositAmount exceeds finalPrice instead of silently clamping', async () => {
    await expect(
      ordersService.update('FB-ABC123', { finalPrice: 5000, depositAmount: 6000 }, actor),
    ).rejects.toThrow('Deposit amount cannot exceed final price.');
    expect(ordersRepository.update).not.toHaveBeenCalled();
  });

  it('throws ValidationError when recording a deposit before the final price exists', async () => {
    await expect(
      ordersService.update('FB-ABC123', { depositAmount: 2000 }, actor),
    ).rejects.toThrow('Please set the final price before recording a deposit.');
    expect(ordersRepository.update).not.toHaveBeenCalled();
  });

  it('calculates the remaining balance from the final price and deposit', async () => {
    await ordersService.update('FB-ABC123', { finalPrice: 5000, depositAmount: 2000 }, actor);

    expect(ordersRepository.update).toHaveBeenCalledWith(
      expect.anything(),
      'FB-ABC123',
      expect.objectContaining({
        finalPrice: 5000,
        depositAmount: 2000,
        remainingBalance: 3000,
      }),
    );
  });

  it('throws ValidationError on invalid money values', async () => {
    await expect(ordersService.update('FB-ABC123', { price: 'abc' }, actor))
      .rejects.toThrow('Please enter a valid amount.');
  });
});

describe('ordersService.changeStatus', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('updates status atomically and records status event', async () => {
    vi.mocked(ordersRepository.findById)
      .mockResolvedValueOnce(mockOrder as any)
      .mockResolvedValueOnce({ ...mockOrder, status: 'Designing' } as any);

    const result = await ordersService.changeStatus('FB-ABC123', 'Designing', {
      userId: 'usr_001',
      source: 'admin_api',
    });

    expect(result?.status).toBe('Designing');
    expect(ordersRepository.compareAndSwapStatus).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        id: 'FB-ABC123',
        expectedStatus: 'Received',
        nextStatus: 'Designing',
      }),
    );
    expect(orderStatusEventsRepository.create).toHaveBeenCalled();
  });

  it('throws ConflictError when concurrent status update occurs', async () => {
    vi.mocked(ordersRepository.compareAndSwapStatus).mockResolvedValueOnce({ count: 0 });

    await expect(
      ordersService.changeStatus('FB-ABC123', 'Designing', {
        userId: 'usr_001',
        source: 'admin_api',
      }),
    ).rejects.toThrow('Order status changed. Please refresh and try again.');

    expect(orderStatusEventsRepository.create).not.toHaveBeenCalled();
  });
});

describe('ordersService.acceptPrice', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('throws when order not found', async () => {
    await expect(ordersService.acceptPrice('FB-NOPE', 'usr_123', 'customer'))
      .rejects.toThrow('Order not found');
  });

  it('throws when order is deleted', async () => {
    await expect(ordersService.acceptPrice('FB-DELETED', 'usr_123', 'customer'))
      .rejects.toThrow('Order not found');
  });

  it('throws when customer tries to confirm another customer order', async () => {
    await expect(ordersService.acceptPrice('FB-PRICED', 'usr_OTHER', 'customer'))
      .rejects.toThrow('You can only confirm your own cake order');
  });

  it('throws when order is not in Priced status', async () => {
    await expect(ordersService.acceptPrice('FB-ABC123', 'usr_123', 'customer'))
      .rejects.toThrow('cannot be confirmed');
  });

  it('throws when no price is set', async () => {
    await expect(ordersService.acceptPrice('FB-PRICED-NO-PRICE', 'usr_123', 'customer'))
      .rejects.toThrow('Cake price is not ready yet');
  });

  it('accepts price and updates to Confirmed transactionally', async () => {
    vi.mocked(ordersRepository.findById)
      .mockResolvedValueOnce(mockPricedOrder as any)
      .mockResolvedValueOnce({ ...mockPricedOrder, status: 'Confirmed', finalPrice: 5000 } as any);

    const result = await ordersService.acceptPrice('FB-PRICED', 'usr_123', 'customer');
    expect(result.status).toBe('Confirmed');
    expect(ordersRepository.compareAndSwapStatus).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        id: 'FB-PRICED',
        expectedStatus: 'Priced',
        nextStatus: 'Confirmed',
        data: expect.objectContaining({
          finalPrice: 5000,
          remainingBalance: 5000,
        }),
      }),
    );
    expect(orderStatusEventsRepository.create).toHaveBeenCalled();
  });

  it('calculates the remaining balance after an existing deposit', async () => {
    const pricedWithDeposit = {
      ...mockPricedOrder,
      depositAmount: 2000,
    };
    vi.mocked(ordersRepository.findById)
      .mockResolvedValueOnce(pricedWithDeposit as any)
      .mockResolvedValueOnce({ ...pricedWithDeposit, status: 'Confirmed' } as any);

    await ordersService.acceptPrice('FB-PRICED', 'usr_123', 'customer');

    expect(ordersRepository.compareAndSwapStatus).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        data: expect.objectContaining({
          finalPrice: 5000,
          remainingBalance: 3000,
        }),
      }),
    );
  });

  it('rejects confirming a price when the deposit exceeds the final price', async () => {
    vi.mocked(ordersRepository.findById).mockResolvedValueOnce({
      ...mockPricedOrder,
      depositAmount: 6000,
    } as any);

    await expect(ordersService.acceptPrice('FB-PRICED', 'usr_123', 'customer'))
      .rejects.toThrow('Deposit amount cannot exceed final price.');
    expect(ordersRepository.compareAndSwapStatus).not.toHaveBeenCalled();
  });

  it('throws ConflictError when order is confirmed concurrently', async () => {
    vi.mocked(ordersRepository.compareAndSwapStatus).mockResolvedValueOnce({ count: 0 });

    await expect(ordersService.acceptPrice('FB-PRICED', 'usr_123', 'customer'))
      .rejects.toThrow('Order status changed. Please refresh and try again.');

    expect(orderStatusEventsRepository.create).not.toHaveBeenCalled();
  });
});

describe('ordersService.softDelete', () => {
  it('soft deletes an order', async () => {
    const result = await ordersService.softDelete('FB-ABC123');
    expect(result.deletedAt).toBeTruthy();
  });
});

describe('ordersService.restore', () => {
  it('restores a deleted order', async () => {
    const result = await ordersService.restore('FB-DELETED');
    expect(result.deletedAt).toBeNull();
  });
});

describe('ordersService.getTimeline', () => {
  it('returns status events', async () => {
    const events = await ordersService.getTimeline('FB-ABC123');
    expect(events).toEqual([]);
  });
});

describe('ordersService.findActiveByUserId', () => {
  it('returns active orders for user', async () => {
    const orders = await ordersService.findActiveByUserId('usr_123');
    expect(orders).toHaveLength(1);
  });
});

describe('ordersService.search', () => {
  it('returns matching orders', async () => {
    const orders = await ordersService.search('birthday');
    expect(orders).toHaveLength(1);
  });
});

describe('ordersService.searchForStaff', () => {
  it('returns empty array when user is not staff or admin', async () => {
    const result = await ordersService.searchForStaff('birthday', { id: 'usr_cust', role: 'customer' });
    expect(result).toEqual([]);
  });

  it('returns search results when user is staff or admin', async () => {
    const result = await ordersService.searchForStaff('birthday', { id: 'usr_staff', role: 'staff' });
    expect(result).toHaveLength(1);
    const adminResult = await ordersService.searchForStaff('birthday', { id: 'usr_admin', role: 'admin' });
    expect(adminResult).toHaveLength(1);
  });
});

describe('ordersService.findByIdForUser', () => {
  it('returns null when order is not found or is soft-deleted', async () => {
    const notFound = await ordersService.findByIdForUser('FB-NOPE', { id: 'usr_123', role: 'customer' });
    expect(notFound).toBeNull();

    const deleted = await ordersService.findByIdForUser('FB-DELETED', { id: 'usr_123', role: 'customer' });
    expect(deleted).toBeNull();
  });

  it('returns order when user is staff or admin', async () => {
    const staffResult = await ordersService.findByIdForUser('FB-ABC123', { id: 'usr_other', role: 'staff' });
    expect(staffResult?.id).toBe('FB-ABC123');

    const adminResult = await ordersService.findByIdForUser('FB-ABC123', { id: 'usr_other', role: 'admin' });
    expect(adminResult?.id).toBe('FB-ABC123');
  });

  it('returns order when customer owns the order', async () => {
    const result = await ordersService.findByIdForUser('FB-ABC123', { id: 'usr_123', role: 'customer' });
    expect(result?.id).toBe('FB-ABC123');
  });

  it('returns null when customer does not own the order', async () => {
    const result = await ordersService.findByIdForUser('FB-ABC123', { id: 'usr_stranger', role: 'customer' });
    expect(result).toBeNull();
  });
});

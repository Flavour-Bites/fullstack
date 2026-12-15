import { beforeEach, describe, expect, it, vi } from 'vitest';
import { submitDepositProof, confirmDeposit } from '@server/modules/orders/services/deposit.service.js';
import { ordersRepository } from '@server/modules/orders/repositories/orders.repository.js';
import { orderStatusEventsRepository } from '@server/modules/orders/repositories/order-status-events.repository.js';
import {
  notifyCustomerDepositConfirmed,
  notifyStaffDepositSubmitted,
} from '@server/platform/integrations/telegram/telegramNotifications.js';

vi.mock('@server/modules/orders/repositories/orders.repository.js', () => ({
  ordersRepository: {
    findById: vi.fn(),
    update: vi.fn(),
  },
}));

vi.mock('@server/modules/orders/repositories/deposit.repository.js', () => ({
  depositRepository: {
    createPayment: vi.fn(() => Promise.resolve({ id: 'dep_1' })),
    findLatestByOrderId: vi.fn(() => Promise.resolve(null)),
    updatePayment: vi.fn(() => Promise.resolve({ id: 'dep_1' })),
  },
}));

vi.mock('@server/modules/orders/repositories/order-status-events.repository.js', () => ({
  orderStatusEventsRepository: {
    create: vi.fn(() => Promise.resolve({ id: 'ose_1' })),
  },
}));

vi.mock('@shared/utils/ids.js', () => ({
  makeId: vi.fn(() => 'ose_1'),
}));

vi.mock('@server/platform/integrations/telegram/telegramNotifications.js', () => ({
  notifyStaffDepositSubmitted: vi.fn(() => Promise.resolve()),
  notifyCustomerDepositConfirmed: vi.fn(() => Promise.resolve()),
}));

vi.mock('@server/platform/config/prisma.js', () => {
  const prismaClient = {
    $transaction: vi.fn((callback: (tx: unknown) => unknown) => callback(prismaClient)),
  };
  return {
    getPrisma: vi.fn(() => prismaClient),
  };
});

describe('deposit.service', () => {
  const baseOrder = {
    id: 'FB-100',
    userId: 'usr_cust',
    contactName: 'Sara',
    eventType: 'Birthday',
    eventDate: '2026-12-06',
    status: 'Confirmed',
    price: 5000,
    finalPrice: 5000,
    depositAmount: 0,
    remainingBalance: 5000,
    paymentStatus: 'unpaid',
    deletedAt: null,
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('submitDepositProof', () => {
    it('saves payment method and reference, creates event, and notifies staff', async () => {
      vi.mocked(ordersRepository.findById).mockResolvedValue(baseOrder as any);
      vi.mocked(ordersRepository.update).mockResolvedValue({
        ...baseOrder,
        depositPaymentMethod: 'telebirr',
        depositReference: 'TXN998877',
      } as any);

      const updated = await submitDepositProof('FB-100', 'usr_cust', 'customer', {
        paymentMethod: 'telebirr',
        reference: 'TXN998877',
      });

      expect(updated.depositReference).toBe('TXN998877');
      expect(ordersRepository.update).toHaveBeenCalledWith(
        expect.anything(),
        'FB-100',
        {
          depositPaymentMethod: 'telebirr',
          depositReference: 'TXN998877',
          depositStatus: 'PROOF_SUBMITTED',
        },
      );
      expect(orderStatusEventsRepository.create).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          orderId: 'FB-100',
          note: 'Submitted TELEBIRR deposit reference: TXN998877',
        }),
      );
      expect(notifyStaffDepositSubmitted).toHaveBeenCalled();
    });

    it('rejects another customer submitting proof', async () => {
      vi.mocked(ordersRepository.findById).mockResolvedValue(baseOrder as any);

      await expect(
        submitDepositProof('FB-100', 'usr_other', 'customer', {
          paymentMethod: 'cbe',
          reference: 'CBE123',
        }),
      ).rejects.toThrow('You can only submit payment proof for your own cake order.');
    });

    it('rejects proof submission if deposit is already verified', async () => {
      vi.mocked(ordersRepository.findById).mockResolvedValue({
        ...baseOrder,
        paymentStatus: 'partial',
      } as any);

      await expect(
        submitDepositProof('FB-100', 'usr_cust', 'customer', {
          paymentMethod: 'cbe',
          reference: 'CBE123',
        }),
      ).rejects.toThrow('Deposit has already been verified');
    });
  });

  describe('confirmDeposit', () => {
    it('calculates 40% deposit, updates paymentStatus to partial, and notifies customer', async () => {
      vi.mocked(ordersRepository.findById).mockResolvedValue(baseOrder as any);
      vi.mocked(ordersRepository.update).mockResolvedValue({
        ...baseOrder,
        depositAmount: 2000,
        remainingBalance: 3000,
        paymentStatus: 'partial',
      } as any);

      const updated = await confirmDeposit('FB-100', {
        userId: 'usr_admin',
        source: 'admin_api',
      });

      expect(updated.depositAmount).toBe(2000);
      expect(updated.remainingBalance).toBe(3000);
      expect(ordersRepository.update).toHaveBeenCalledWith(
        expect.anything(),
        'FB-100',
        expect.objectContaining({
          depositAmount: 2000,
          remainingBalance: 3000,
          paymentStatus: 'partial',
          depositPaidAt: expect.any(Date),
        }),
      );
      expect(orderStatusEventsRepository.create).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          orderId: 'FB-100',
          changedById: 'usr_admin',
          note: expect.stringContaining('2,000 ETB'),
        }),
      );
      expect(notifyCustomerDepositConfirmed).toHaveBeenCalled();
    });

    it('is idempotent if deposit is already confirmed', async () => {
      vi.mocked(ordersRepository.findById).mockResolvedValue({
        ...baseOrder,
        paymentStatus: 'partial',
        depositStatus: 'CONFIRMED',
      } as any);

      const res = await confirmDeposit('FB-100', { userId: 'usr_admin', source: 'admin_api' });
      expect(res.paymentStatus).toBe('partial');
      expect(ordersRepository.update).not.toHaveBeenCalled();
    });
  });
});


import type { Prisma } from '@prisma/client';

type DbClient = Prisma.TransactionClient;

export const depositRepository = {
  createPayment(
    tx: DbClient,
    data: Prisma.DepositPaymentUncheckedCreateInput,
  ) {
    return tx.depositPayment.create({ data });
  },

  findLatestByOrderId(tx: DbClient, orderId: string) {
    return tx.depositPayment.findFirst({
      where: { orderId },
      orderBy: { createdAt: 'desc' },
    });
  },

  updatePayment(
    tx: DbClient,
    id: string,
    data: Prisma.DepositPaymentUncheckedUpdateInput,
  ) {
    return tx.depositPayment.update({
      where: { id },
      data,
    });
  },
};


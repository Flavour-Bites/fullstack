-- CreateEnum
CREATE TYPE "DepositStatus" AS ENUM ('PENDING', 'PROOF_SUBMITTED', 'UNDER_REVIEW', 'CONFIRMED', 'REJECTED', 'EXPIRED');

-- AlterTable
ALTER TABLE "CustomCakeRequest" ADD COLUMN     "depositDeadline" TIMESTAMP(3),
ADD COLUMN     "depositStatus" "DepositStatus" NOT NULL DEFAULT 'PENDING';

-- CreateTable
CREATE TABLE "DepositPayment" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "transactionReference" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "status" "DepositStatus" NOT NULL DEFAULT 'PROOF_SUBMITTED',
    "verifiedById" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DepositPayment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DepositPayment_orderId_status_idx" ON "DepositPayment"("orderId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "DepositPayment_method_transactionReference_key" ON "DepositPayment"("method", "transactionReference");

-- AddForeignKey
ALTER TABLE "DepositPayment" ADD CONSTRAINT "DepositPayment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "CustomCakeRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;


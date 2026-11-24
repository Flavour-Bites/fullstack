import type { OrderStatus } from '@prisma/client';
import { ValidationError } from '../../../platform/errors/index';

export const ORDER_WORKFLOW: OrderStatus[] = [
  'Received',
  'Designing',
  'Priced',
  'Confirmed',
  'InProgress',
  'Ready',
  'Completed',
];

export const VALID_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  Received: ['Designing', 'Priced', 'Cancelled'],
  Designing: ['Priced', 'Cancelled'],
  Priced: ['Confirmed', 'Cancelled'],
  Confirmed: ['InProgress', 'Cancelled'],
  InProgress: ['Ready'],
  Ready: ['Completed'],
  Completed: [],
  Cancelled: [],
};

export function canTransitionOrder(from: OrderStatus, to: OrderStatus): boolean {
  if (from === to) return true;
  return VALID_TRANSITIONS[from]?.includes(to) ?? false;
}

export const isValidTransition = canTransitionOrder;

export function assertValidTransition(from: OrderStatus, to: OrderStatus): void {
  if (!canTransitionOrder(from, to)) {
    throw new ValidationError(`Cannot change status from ${from} to ${to}.`);
  }
}

export function normalizeMoney(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return Math.round(parsed);
}


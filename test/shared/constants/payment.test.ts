import { describe, expect, it } from 'vitest';
import {
  DEPOSIT_PERCENTAGE,
  PAYMENT_RAILS,
  calculateDeposit,
} from '../../../src/shared/constants/payment';

describe('payment constants and helpers', () => {
  it('defines 40% deposit percentage', () => {
    expect(DEPOSIT_PERCENTAGE).toBe(0.4);
  });

  it('calculates 40% rounded deposit correctly', () => {
    expect(calculateDeposit(6000)).toBe(2400);
    expect(calculateDeposit(2500)).toBe(1000);
    expect(calculateDeposit(0)).toBe(0);
    expect(calculateDeposit(3333)).toBe(1333);
  });

  it('contains supported Ethiopian payment rails: Telebirr and CBE', () => {
    const railIds = PAYMENT_RAILS.map((r) => r.id);
    expect(railIds).toContain('telebirr');
    expect(railIds).toContain('cbe');

    const telebirr = PAYMENT_RAILS.find((r) => r.id === 'telebirr');
    expect(telebirr?.accountNumber).toBe('0952047442');
    expect(telebirr?.accountName).toContain('Flavour Bites');

    const cbe = PAYMENT_RAILS.find((r) => r.id === 'cbe');
    expect(cbe?.accountNumber).toBe('1000624893751');
    expect(cbe?.accountName).toContain('Yodit');
  });
});


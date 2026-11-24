export interface PaymentRail {
  readonly id: string;
  readonly name: string;
  readonly shortName: string;
  readonly accountNumber: string;
  readonly accountName: string;
  readonly instructions: string;
  readonly instructionsAm?: string;
}

export const DEPOSIT_PERCENTAGE = 0.4; // 40%

export const PAYMENT_RAILS: readonly PaymentRail[] = [
  {
    id: 'telebirr',
    name: 'Telebirr',
    shortName: 'Telebirr',
    accountNumber: '0952047442',
    accountName: 'Flavour Bites / Yodit Ashenafi',
    instructions:
      'Send 40% deposit via Telebirr to 0952047442 (Flavour Bites / Yodit Ashenafi). Include your Order ID in the transaction note or share the receipt with @flavour_bites_bot.',
    instructionsAm:
      '40% ቅድመ ክፍያ በቴሌብር ወደ 0952047442 (Flavour Bites / Yodit Ashenafi) ይላኩ። በትራንዛክሽን ማስታወሻው ላይ የትዕዛዝ ቁጥርዎን ያካትቱ።',
  },
  {
    id: 'cbe',
    name: 'Commercial Bank of Ethiopia (CBE)',
    shortName: 'CBE',
    accountNumber: '1000624893751',
    accountName: 'Yodit Ashenafi',
    instructions:
      'Transfer 40% deposit to CBE Account 1000624893751 (Yodit Ashenafi). Include your Order ID in the transfer reason or share the receipt with @flavour_bites_bot.',
    instructionsAm:
      '40% ቅድመ ክፍያ በኢትዮጵያ ንግድ ባንክ (CBE) ሂሳብ 1000624893751 (Yodit Ashenafi) ያስገቡ። የትዕዛዝ ቁጥርዎን በምክንያት ቦታ ይጥቀሱ።',
  },
] as const;

export function calculateDeposit(price: number): number {
  return Math.round((price || 0) * DEPOSIT_PERCENTAGE);
}


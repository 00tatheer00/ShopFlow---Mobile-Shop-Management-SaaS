/**
 * Where shops send their ShopFlow subscription payments. Shown to shop owners
 * on the dashboard and in billing emails, so the values are public. Override
 * per deployment with the NEXT_PUBLIC_SHOPFLOW_PAYMENT_* environment variables.
 */
const accountNumber = process.env.NEXT_PUBLIC_SHOPFLOW_PAYMENT_ACCOUNT_NUMBER || '03143176526';
const accountTitle = process.env.NEXT_PUBLIC_SHOPFLOW_PAYMENT_ACCOUNT_TITLE || 'Syed Muhammad SAqlain';
const walletNumber = process.env.NEXT_PUBLIC_SHOPFLOW_PAYMENT_WALLET_NUMBER || accountNumber;

export const SHOPFLOW_PAYMENT_CHANNELS = {
  bankName: process.env.NEXT_PUBLIC_SHOPFLOW_PAYMENT_BANK_NAME || 'Meezan Bank Ltd',
  accountTitle,
  accountNumber,
  iban: process.env.NEXT_PUBLIC_SHOPFLOW_PAYMENT_IBAN || 'PK49MEZN0002890108392101',
  walletNumber,
  easyPaisa: `${walletNumber} (${accountTitle})`,
  jazzCash: `${walletNumber} (${accountTitle})`,
  whatsapp: process.env.NEXT_PUBLIC_SHOPFLOW_PAYMENT_WHATSAPP || walletNumber,
  monthlyFee: process.env.NEXT_PUBLIC_SHOPFLOW_MONTHLY_FEE_LABEL || 'Rs. 8,000 / month',
};

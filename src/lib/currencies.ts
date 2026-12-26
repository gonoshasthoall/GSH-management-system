export const DEFAULT_CURRENCY_RATES: Record<string, number> = {
  USD: 1,
  BDT: 145,
  EUR: 0.92,
  GBP: 0.79,
  INR: 84.5,
  SAR: 3.75,
  AED: 3.67,
  MYR: 4.45,
  SGD: 1.34,
  CAD: 1.39,
  AUD: 1.54,
  JPY: 155,
  CNY: 7.24,
  KWD: 0.31,
  QAR: 3.64,
  OMR: 0.38,
  TRY: 34.8,
  THB: 34.5,
};

export interface CurrencyMeta {
  code: string;
  symbol: string;
  nameEn: string;
  nameBn: string;
}

export const CURRENCIES: CurrencyMeta[] = [
  { code: 'BDT', symbol: '৳', nameEn: 'Bangladeshi Taka', nameBn: 'বাংলাদেশি টাকা' },
  { code: 'USD', symbol: '$', nameEn: 'US Dollar', nameBn: 'মার্কিন ডলার' },
  { code: 'EUR', symbol: '€', nameEn: 'Euro', nameBn: 'ইউরো' },
  { code: 'GBP', symbol: '£', nameEn: 'British Pound', nameBn: 'ব্রিটিশ পাউন্ড' },
  { code: 'INR', symbol: '₹', nameEn: 'Indian Rupee', nameBn: 'ভারতীয় রুপি' },
  { code: 'SAR', symbol: '﷼', nameEn: 'Saudi Riyal', nameBn: 'সৌদি রিয়াল' },
  { code: 'AED', symbol: 'د.إ', nameEn: 'UAE Dirham', nameBn: 'ইউএই দিরহাম' },
  { code: 'MYR', symbol: 'RM', nameEn: 'Malaysian Ringgit', nameBn: 'মালয়েশিয়ান রিঙ্গিত' },
  { code: 'SGD', symbol: 'S$', nameEn: 'Singapore Dollar', nameBn: 'সিঙ্গাপুর ডলার' },
  { code: 'CAD', symbol: 'C$', nameEn: 'Canadian Dollar', nameBn: 'কানাডিয়ান ডলার' },
  { code: 'AUD', symbol: 'A$', nameEn: 'Australian Dollar', nameBn: 'অস্ট্রেলিয়ান ডলার' },
  { code: 'KWD', symbol: 'د.ك', nameEn: 'Kuwaiti Dinar', nameBn: 'কুয়েতি দিনার' },
  { code: 'QAR', symbol: 'ر.ق', nameEn: 'Qatari Riyal', nameBn: 'কাতারি রিয়াল' },
  { code: 'OMR', symbol: 'ر.ع.', nameEn: 'Omani Rial', nameBn: 'ওমানি রিয়াল' },
  { code: 'JPY', symbol: '¥', nameEn: 'Japanese Yen', nameBn: 'জাপানি ইয়েন' },
  { code: 'CNY', symbol: '¥', nameEn: 'Chinese Yuan', nameBn: 'চীনা ইউয়ান' },
  { code: 'TRY', symbol: '₺', nameEn: 'Turkish Lira', nameBn: 'তুর্কি লিরা' },
  { code: 'THB', symbol: '฿', nameEn: 'Thai Baht', nameBn: 'থাই বাথ' },
];

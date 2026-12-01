export interface AppVersionInfo {
  version: string;
  buildId: string;
  releaseDate: string;
  title: string;
  highlights: string[];
  urgent?: boolean;
}

// Current Production Release Version of ShopFlow
export const CURRENT_APP_VERSION: AppVersionInfo = {
  version: '2.0.0',
  buildId: '20261201-invoice-form-v1',
  releaseDate: '2026-11-30',
  title: 'New Sale is now the Invoice Form',
  highlights: [
    'New Sale opens the Invoice Form, on one screen',
    'Cleaner Sales Record with Cash, Online and Bills',
    'Bigger Home cards; Expenses today instead of Cash in galla',
    'Shop bill prints on A4; Tax / POS slip on 80mm or 58mm',
  ],
  urgent: false,
};

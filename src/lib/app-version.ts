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
  version: '1.8.1',
  buildId: '20261201-invoice-form-v1',
  releaseDate: '2026-11-30',
  title: 'Invoice Form like your paper pad',
  highlights: [
    'Invoice Form: fill a bill exactly like your paper invoice pad',
    'Choose the bill style when printing: Shop bill or Tax / POS',
    'Bill shows IMEI, GB, colour and PTA / Non PTA / JV for each phone',
    'Cleaner update message',
  ],
  urgent: false,
};

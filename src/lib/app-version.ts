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
  version: '2.1.0',
  buildId: '20261201-invoice-form-v1',
  releaseDate: '2026-11-30',
  title: 'Cleaner bills and admin',
  highlights: [
    'Bills print without the QR code',
    'Super Admin in the same clean iPhone style',
  ],
  urgent: false,
};

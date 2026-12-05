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
  version: '2.0.2',
  buildId: '20261201-invoice-form-v1',
  releaseDate: '2026-11-30',
  title: 'Bills print at the exact paper size',
  highlights: [
    'A4 invoice prints on a proper A4 page',
    '80mm and 58mm slips print at the exact roll width, nothing cut',
    'Only the bill prints, in the style you chose',
  ],
  urgent: false,
};

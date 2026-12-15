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
  version: '2.5.1',
  buildId: '20261215-imei-required',
  releaseDate: '2026-12-15',
  title: 'Phones need IMEI, clear pop-up messages',
  highlights: [
    'A new phone cannot be saved without its IMEI',
    'Every error now also shows as a pop-up message',
  ],
  urgent: false,
};

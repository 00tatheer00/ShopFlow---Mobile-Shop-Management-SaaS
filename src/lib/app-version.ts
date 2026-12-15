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
  version: '2.5.4',
  buildId: '20261215-fixes',
  releaseDate: '2026-12-15',
  title: 'Fixes: clear pop-ups on every save and error',
  highlights: [
    'Every form now shows a pop-up when saved or when something is wrong',
    'Stock In: one IMEI box per phone',
    'Bill: type only the last 4 IMEI digits to pick the phone',
    'Set stock with − / + when adding a product; one IMEI box per phone',
    'A new phone cannot be saved without its IMEI',
    'Every error now also shows as a pop-up message',
  ],
  urgent: false,
};

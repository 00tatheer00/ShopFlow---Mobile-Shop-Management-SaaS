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
  version: '2.6.0',
  buildId: '20261215-launch-polish',
  releaseDate: '2026-12-15',
  title: 'Cleaner screens and fixes before launch',
  highlights: [
    'Clearer words on every screen, one Back button, pop-ups cover the full screen',
    'Stock In needs a cost; low stock alert pops up once a day',
    'Fixed: picking a saved name/number in a form opened Reports',
    'Old open tabs reload themselves after an update',
    'Every form now shows a pop-up when saved or when something is wrong',
    'Stock In: one IMEI box per phone',
    'Bill: type only the last 4 IMEI digits to pick the phone',
    'Set stock with − / + when adding a product; one IMEI box per phone',
    'A new phone cannot be saved without its IMEI',
    'Every error now also shows as a pop-up message',
  ],
  urgent: true,
};

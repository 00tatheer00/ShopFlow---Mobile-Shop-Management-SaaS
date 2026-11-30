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
  version: '1.5.0',
  buildId: '20261130-no-udhaar-v1',
  releaseDate: '2026-11-30',
  title: 'Cleaner Home, Sales date filters',
  highlights: [
    'Udhaar (credit) removed: every bill is paid in full',
    'Professional Home screen that fits on one screen',
    'Sales Record: Today, Yesterday, Week, Month or any date',
    'Live Pakistan date and time in the top bar',
  ],
  urgent: false,
};

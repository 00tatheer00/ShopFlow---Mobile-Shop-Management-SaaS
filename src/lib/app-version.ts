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
  version: '1.5.2',
  buildId: '20261201-admin-6500-v1',
  releaseDate: '2026-11-30',
  title: 'Super Admin fixes, Rs. 6,500 fee',
  highlights: [
    'Monthly fee is now Rs. 6,500 for every shop',
    'Add your shop logo from Settings (shows in the top bar and on bills)',
    'Udhaar (credit) removed: every bill is paid in full',
    'Professional Home screen that fits on one screen',
    'Sales Record: Today, Yesterday, Week, Month or any date',
    'Live Pakistan date and time in the top bar',
  ],
  urgent: false,
};

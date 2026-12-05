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
  version: '2.4.0',
  buildId: '20261201-invoice-form-v1',
  releaseDate: '2026-11-30',
  title: 'Daily report and weekly backup by email',
  highlights: [
    'Every night at 11: today\'s sale, profit and galla by email',
    'Every Sunday: full backup of your shop data by email',
  ],
  urgent: false,
};

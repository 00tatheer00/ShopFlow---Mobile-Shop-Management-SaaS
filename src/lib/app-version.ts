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
  version: '2.5.0',
  buildId: '20261209-notices',
  releaseDate: '2026-12-09',
  title: 'Alerts in the app, monthly backup by email',
  highlights: [
    'Day summary, Day Closing and fee reminders now show in the bell with a pop-up',
    'Full shop backup (zip) by email on the 1st of every month',
  ],
  urgent: false,
};

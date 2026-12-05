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
  version: '2.4.2',
  buildId: '20261205-security',
  releaseDate: '2026-12-05',
  title: 'Stronger security',
  highlights: [
    'Login is blocked for 15 minutes after 5 wrong passwords',
    'Extra browser protection on every page',
  ],
  urgent: false,
};

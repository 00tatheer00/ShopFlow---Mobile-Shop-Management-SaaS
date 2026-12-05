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
  version: '2.4.1',
  buildId: '20261205-audit-fixes',
  releaseDate: '2026-12-05',
  title: 'Small fixes after full system check',
  highlights: [
    'Sales Record period buttons now fit on phone screens',
    'Live clock in the top bar runs smoother',
  ],
  urgent: false,
};

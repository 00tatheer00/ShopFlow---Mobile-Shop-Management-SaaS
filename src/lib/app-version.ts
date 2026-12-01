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
  version: '1.9.0',
  buildId: '20261201-invoice-form-v1',
  releaseDate: '2026-11-30',
  title: 'New clean iPhone-style look',
  highlights: [
    'Clean iPhone-style design across the app',
    'Clear system font, soft colours and simple icons',
    'Same big buttons, easier to read on phones',
  ],
  urgent: false,
};

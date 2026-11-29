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
  version: '1.3.0',
  buildId: '20261129-big-buttons-v1',
  releaseDate: '2026-11-29',
  title: 'New Home Screen with Big Buttons',
  highlights: [
    'Simple home screen: big colour buttons for Sale, Stock, Udhaar and more',
    'No side menu: every screen has its own big button bar and a Home button',
    'Keyboard shortcuts: F2 New Sale, F3 Products, F4 Udhaar',
    'Detailed product table with profit, margin, stock value and low-stock filter',
    'Safer checkout and udhaar with improved security',
  ],
  urgent: false,
};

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
  version: '2.2.0',
  buildId: '20261201-invoice-form-v1',
  releaseDate: '2026-11-30',
  title: 'New Add Product with photos',
  highlights: [
    'Add a photo to every phone',
    'New Add Product: storage, RAM, colour, PTA, condition, warranty',
    'Add IMEIs while adding a phone',
    'New Sale fills phone details from the product',
  ],
  urgent: false,
};

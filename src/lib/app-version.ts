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
  version: '2.3.0',
  buildId: '20261201-invoice-form-v1',
  releaseDate: '2026-11-30',
  title: 'Returns, discount, Excel import and more',
  highlights: [
    'Return or exchange items from Sales Record',
    'Discount on New Sale (owner sets the cashier limit)',
    'Import stock and customers from Excel; download your data',
    'IMEI Check: when sold, to whom, warranty left',
    'Bill on WhatsApp; day summary to the owner',
    'Unsaved bill is kept if the internet goes',
  ],
  urgent: false,
};

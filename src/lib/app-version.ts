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
  version: '1.8.0',
  buildId: '20261201-invoice-form-v1',
  releaseDate: '2026-11-30',
  title: 'Invoice Form like your paper pad',
  highlights: [
    'Invoice Form: fill a bill exactly like your paper invoice pad',
    'Choose the bill style when printing: Shop bill or Tax / POS',
    'Bill shows IMEI, GB, colour and PTA / Non PTA / JV for each phone',
    'Take part cash and part online on one bill',
    'Your header line, extra phone numbers and warranty note print on every bill',
    'Day Closing: count the cash at night and see if anything is short',
    'Monthly fee is now Rs. 6,500 for every shop',
    'Add your shop logo from Settings (shows in the top bar and on bills)',
    'Udhaar (credit) removed: every bill is paid in full',
    'Professional Home screen that fits on one screen',
    'Sales Record: Today, Yesterday, Week, Month or any date',
    'Live Pakistan date and time in the top bar',
  ],
  urgent: false,
};

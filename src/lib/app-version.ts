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
  version: '1.4.0',
  buildId: '20261129-easy-home-v1',
  releaseDate: '2026-11-29',
  title: 'Naya aasaan Home screen',
  highlights: [
    'Har kaam ki rangeen tasveer — padhne ki zaroorat kam',
    'Bada hara "نئی سیل" button sab se upar',
    'Aaj ka hisaab: sale, galla, bachat aur udhaar bade cards mein',
    'Aaj ki bachat ka seedha hisaab: sale − laagat − kharcha',
  ],
  urgent: false,
};

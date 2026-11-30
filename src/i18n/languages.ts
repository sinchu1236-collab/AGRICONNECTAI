import en from './en.json';
import kn from './kn.json';
import hi from './hi.json';

export interface LanguageConfig {
  code: string;
  name: string;
  nativeName: string;
  speechLang: string;
  hasLocalPack: boolean;
}

/**
 * English + All 22 Scheduled Languages of the Constitution of India.
 * Kannada (kn), Hindi (hi), and English (en) have complete local JSON bundles.
 * The remaining 19 languages are dynamically translated via Gemini AI on selection.
 */
export const SCHEDULED_LANGUAGES: LanguageConfig[] = [
  { code: 'en', name: 'English', nativeName: 'English', speechLang: 'en-IN', hasLocalPack: true },
  { code: 'kn', name: 'Kannada', nativeName: 'ಕನ್ನಡ', speechLang: 'kn-IN', hasLocalPack: true },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', speechLang: 'hi-IN', hasLocalPack: true },
  { code: 'as', name: 'Assamese', nativeName: 'অসমীয়া', speechLang: 'as-IN', hasLocalPack: false },
  { code: 'bn', name: 'Bengali', nativeName: 'বাংলা', speechLang: 'bn-IN', hasLocalPack: false },
  { code: 'brx', name: 'Bodo', nativeName: 'बड़ो', speechLang: 'hi-IN', hasLocalPack: false },
  { code: 'doi', name: 'Dogri', nativeName: 'डोगरी', speechLang: 'hi-IN', hasLocalPack: false },
  { code: 'gu', name: 'Gujarati', nativeName: 'ગુજરાતી', speechLang: 'gu-IN', hasLocalPack: false },
  { code: 'ks', name: 'Kashmiri', nativeName: 'कॉशुर', speechLang: 'ur-IN', hasLocalPack: false },
  { code: 'kok', name: 'Konkani', nativeName: 'कोंकणी', speechLang: 'kok-IN', hasLocalPack: false },
  { code: 'mai', name: 'Maithili', nativeName: 'मैथिली', speechLang: 'hi-IN', hasLocalPack: false },
  { code: 'ml', name: 'Malayalam', nativeName: 'മലയാളം', speechLang: 'ml-IN', hasLocalPack: false },
  { code: 'mni', name: 'Manipuri', nativeName: 'মৈতৈলোন্', speechLang: 'bn-IN', hasLocalPack: false },
  { code: 'mr', name: 'Marathi', nativeName: 'मराठी', speechLang: 'mr-IN', hasLocalPack: false },
  { code: 'ne', name: 'Nepali', nativeName: 'नेपाली', speechLang: 'ne-NP', hasLocalPack: false },
  { code: 'or', name: 'Odia', nativeName: 'ଓଡ଼ିଆ', speechLang: 'or-IN', hasLocalPack: false },
  { code: 'pa', name: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ', speechLang: 'pa-IN', hasLocalPack: false },
  { code: 'sa', name: 'Sanskrit', nativeName: 'संस्कृतम्', speechLang: 'hi-IN', hasLocalPack: false },
  { code: 'sat', name: 'Santali', nativeName: 'ᱥᱟᱱᱛᱟᱲᱤ', speechLang: 'hi-IN', hasLocalPack: false },
  { code: 'sd', name: 'Sindhi', nativeName: 'سنڌي', speechLang: 'sd-IN', hasLocalPack: false },
  { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்', speechLang: 'ta-IN', hasLocalPack: false },
  { code: 'te', name: 'Telugu', nativeName: 'తెలుగు', speechLang: 'te-IN', hasLocalPack: false },
  { code: 'ur', name: 'Urdu', nativeName: 'اردو', speechLang: 'ur-IN', hasLocalPack: false },
];

export type TranslationKeys = keyof typeof en;
export type TranslationDict = Record<TranslationKeys, string>;

export const LOCAL_TRANSLATIONS: Record<string, TranslationDict> = {
  en,
  kn,
  hi,
};

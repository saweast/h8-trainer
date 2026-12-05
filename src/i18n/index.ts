import i18n from 'i18next'
import LanguageDetector from 'i18next-browser-languagedetector'
import { initReactI18next } from 'react-i18next'
import en from './locales/en.json'
import ru from './locales/ru.json'
import uk from './locales/uk.json'

export const LANGUAGES = ['uk', 'en', 'ru'] as const
export type Language = (typeof LANGUAGES)[number]

void i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: { uk: { translation: uk }, en: { translation: en }, ru: { translation: ru } },
    // Ukrainian unless the user picked another language in the profile (the device language never switches it).
    fallbackLng: 'uk',
    supportedLngs: LANGUAGES,
    load: 'languageOnly',
    detection: { order: ['localStorage'], lookupLocalStorage: 'h8.lang', caches: ['localStorage'] },
    interpolation: { escapeValue: false },
  })

function syncHtmlLang(lng: string) {
  document.documentElement.lang = lng
}
syncHtmlLang(i18n.resolvedLanguage ?? 'uk')
i18n.on('languageChanged', syncHtmlLang)

export function isLanguage(value: unknown): value is Language {
  return LANGUAGES.includes(value as Language)
}

export function currentLanguage(): Language {
  const lng = i18n.resolvedLanguage
  return isLanguage(lng) ? lng : 'uk'
}

/** True when Russian is among the device's preferred languages (e.g. ["uk", "ru-UA"]). */
export function deviceHasRussian(): boolean {
  if (typeof navigator === 'undefined') return false
  const langs = navigator.languages?.length ? navigator.languages : [navigator.language]
  return langs.some((l) => typeof l === 'string' && l.toLowerCase().startsWith('ru'))
}

/** Languages offered in the profile: Russian only on Russian-language devices, or once it is picked. */
export function availableLanguages(): Language[] {
  return deviceHasRussian() || currentLanguage() === 'ru' ? ['uk', 'en', 'ru'] : ['uk', 'en']
}

/** Language names, each in its own language. */
export const LANGUAGE_LABELS: Record<Language, string> = { uk: 'Українська', en: 'English', ru: 'Русский' }

const INTL_LOCALES: Record<Language, string> = { uk: 'uk-UA', en: 'en-US', ru: 'ru-RU' }

/** BCP 47 tag for Intl formatters. */
export function intlLocale(lang: Language): string {
  return INTL_LOCALES[lang]
}

export default i18n

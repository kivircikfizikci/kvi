export const SITE_LOCALES = [
  { value: 'en', label: 'EN' },
  { value: 'tr', label: 'TR' },
] as const

export type SiteLocale = (typeof SITE_LOCALES)[number]['value']

const STORAGE_KEY = 'kvi-site-locale'

export const normalizeSiteLocale = (value?: string | null): SiteLocale => {
  const normalized = value?.toLowerCase()
  return SITE_LOCALES.find((locale) => normalized?.startsWith(locale.value))?.value ?? 'en'
}

export const readSiteLocale = (): SiteLocale => {
  if (typeof window === 'undefined') return 'en'
  return normalizeSiteLocale(localStorage.getItem(STORAGE_KEY) ?? navigator.language)
}

export const applySiteLocale = (locale: SiteLocale) => {
  if (typeof document === 'undefined') return
  document.documentElement.lang = locale
  localStorage.setItem(STORAGE_KEY, locale)
  window.dispatchEvent(new CustomEvent('kvi:locale-change', { detail: locale }))
}

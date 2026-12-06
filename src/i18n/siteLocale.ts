export type SiteLocale = 'en' | 'tr'

const STORAGE_KEY = 'kvi-site-locale'

export const normalizeSiteLocale = (value?: string | null): SiteLocale => value?.toLowerCase().startsWith('tr') ? 'tr' : 'en'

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

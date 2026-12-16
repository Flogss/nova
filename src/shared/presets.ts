import type { CountryCode, SiteResolution } from './types'
import { COUNTRIES, ipPhrase, tldCountry } from './countries'

export interface SitePreset {
  id: string
  label: string
  /** Premier label du domaine, pour reconnaître une variante inconnue (amazon.com.mx). */
  brand: string
  domains: string[]
  /** 'tld' = pays du domaine (.com → US) ; 'proxy' = pas d'exigence, pays du proxy. */
  country: CountryCode | 'tld' | 'proxy'
}

export const SITE_PRESETS: SitePreset[] = [
  { id: 'amazon', label: 'Amazon', brand: 'amazon', country: 'tld', domains: ['amazon.fr', 'amazon.de', 'amazon.co.uk', 'amazon.com', 'amazon.it', 'amazon.es', 'amazon.ca', 'amazon.nl', 'amazon.com.be', 'amazon.pl', 'amazon.se'] },
  { id: 'vinted', label: 'Vinted', brand: 'vinted', country: 'tld', domains: ['vinted.fr', 'vinted.de', 'vinted.it', 'vinted.es', 'vinted.co.uk', 'vinted.be', 'vinted.nl', 'vinted.pl', 'vinted.at', 'vinted.pt', 'vinted.se', 'vinted.ie'] },
  { id: 'ebay', label: 'eBay', brand: 'ebay', country: 'tld', domains: ['ebay.fr', 'ebay.de', 'ebay.co.uk', 'ebay.com', 'ebay.it', 'ebay.es', 'ebay.ca', 'ebay.nl', 'ebay.be', 'ebay.ch', 'ebay.at', 'ebay.pl', 'ebay.ie'] },
  { id: 'zalando', label: 'Zalando', brand: 'zalando', country: 'tld', domains: ['zalando.fr', 'zalando.de', 'zalando.it', 'zalando.es', 'zalando.co.uk', 'zalando.nl', 'zalando.be', 'zalando.ch', 'zalando.at', 'zalando.pl', 'zalando.se', 'zalando.ie'] },
  { id: 'leboncoin', label: 'Leboncoin', brand: 'leboncoin', country: 'FR', domains: ['leboncoin.fr'] },
  { id: 'cdiscount', label: 'Cdiscount', brand: 'cdiscount', country: 'FR', domains: ['cdiscount.com'] },
  { id: 'fnac', label: 'Fnac', brand: 'fnac', country: 'FR', domains: ['fnac.com'] },
  { id: 'rakuten', label: 'Rakuten', brand: 'rakuten', country: 'FR', domains: ['rakuten.fr'] },
  { id: 'etsy', label: 'Etsy', brand: 'etsy', country: 'proxy', domains: ['etsy.com'] },
  { id: 'facebook', label: 'Facebook', brand: 'facebook', country: 'proxy', domains: ['facebook.com'] },
  { id: 'instagram', label: 'Instagram', brand: 'instagram', country: 'proxy', domains: ['instagram.com'] },
  { id: 'tiktok', label: 'TikTok', brand: 'tiktok', country: 'proxy', domains: ['tiktok.com'] },
  { id: 'google-ads', label: 'Google Ads', brand: 'ads', country: 'proxy', domains: ['ads.google.com'] },
  { id: 'shopify', label: 'Shopify', brand: 'shopify', country: 'proxy', domains: ['shopify.com'] },
]

/** « https://www.Amazon.fr/gp/x?y » → « amazon.fr » ; null si ce n'est pas un domaine. */
export function normalizeDomain(input: string): string | null {
  let s = input.trim().toLowerCase()
  s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
  s = s.split(/[/?#]/)[0] ?? ''
  s = s.replace(/^[^@]*@/, '').replace(/:\d+$/, '').replace(/^www\./, '').replace(/\.$/, '')
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(s) && /\.[a-z]{2,}$/.test(s) ? s : null
}

function startUrl(domain: string): string {
  const labels = domain.split('.')
  const bare = labels.length === 2 || (labels.length === 3 && /\.(co|com|org)\.[a-z]{2}$/.test(domain))
  return bare ? `https://www.${domain}/` : `https://${domain}/`
}

export function resolveSite(input: string): SiteResolution | null {
  const domain = normalizeDomain(input)
  if (!domain) return null
  const preset =
    SITE_PRESETS.find((p) => p.domains.includes(domain)) ??
    SITE_PRESETS.find((p) => p.country === 'tld' && domain.split('.')[0] === p.brand)
  let country: CountryCode | undefined
  if (!preset || preset.country === 'tld') country = tldCountry(domain) ?? (preset && domain.endsWith('.com') ? 'US' : undefined)
  else if (preset.country !== 'proxy') country = preset.country
  const info = country ? COUNTRIES[country] : undefined
  return {
    domain,
    presetId: preset?.id,
    label: preset?.label ?? domain,
    country,
    countryName: info?.name,
    prep: info?.prep,
    requirements: [
      country ? `${ipPhrase(country)} exigée` : 'IP du pays du proxy',
      'Proxy dédié, jamais partagé',
      'Fuseau, langue, écran : automatiques',
    ],
    startUrl: startUrl(domain),
  }
}

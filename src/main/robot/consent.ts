import type { Frame, Page } from 'patchright'

const SELECTORS = [
  '#didomi-notice-agree-button',
  '#onetrust-accept-btn-handler',
  '#axeptio_btn_acceptAll',
  '#CybotCookiebotDialogBodyLevelButtonLevelOptinAllowAll',
  '[data-testid="uc-accept-all-button"]',
  '.fc-cta-consent',
  '#truste-consent-button',
  '.qc-cmp2-summary-buttons button[mode="primary"]',
  '#sp-cc-accept',
].join(', ')

const TEXTS = [
  'Tout accepter', 'Accepter et fermer', 'Accepter', "J'accepte", 'OK pour moi', 'Accept all', 'Accept', 'I agree', 'Agree',
  'Alle akzeptieren', 'Akzeptieren', 'Accetta tutto', 'Accetta', 'Aceptar todo', 'Aceptar', 'Alles accepteren',
]
// Texte exact (casse et espaces ignorés) ; l'apostrophe droite accepte aussi l'apostrophe typographique.
export const CONSENT_TEXT = new RegExp(`^\\s*(?:${TEXTS.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/'/g, "['’]")).join('|')})\\s*$`, 'i')

/** Cadre principal puis iframes, jusqu'à 2 niveaux. */
const frames = (page: Page): Frame[] => {
  const lvl1 = page.mainFrame().childFrames()
  return [page.mainFrame(), ...lvl1, ...lvl1.flatMap((f) => f.childFrames())]
}

/** Clique le premier bouton « tout accepter » visible (3 s max). Ne lève jamais d'erreur. */
export async function acceptConsent(page: Page, budgetMs = 3000): Promise<boolean> {
  const end = Date.now() + budgetMs
  do {
    for (const f of frames(page)) {
      for (const loc of [f.locator(SELECTORS), f.getByRole('button', { name: CONSENT_TEXT })]) {
        try {
          const target = loc.filter({ visible: true }).first()
          if (await target.count()) {
            await target.click({ timeout: 1500 })
            return true
          }
        } catch {
          // Cadre détaché ou bouton masqué entre-temps : on continue.
        }
      }
    }
    await new Promise((r) => setTimeout(r, 300))
  } while (Date.now() < end && !page.isClosed())
  return false
}

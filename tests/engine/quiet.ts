import { chromium } from 'patchright'

// Chrome sans fenêtre : ces tests ne doivent pas passer devant le travail en cours. FENETRE=1 pour de vraies fenêtres.
const launch = chromium.launchPersistentContext.bind(chromium)
if (!process.env.FENETRE) chromium.launchPersistentContext = (dir, o) => launch(dir, { ...o, headless: true })

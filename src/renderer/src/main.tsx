import './styles.css'
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'motion/react'
import { setApi } from './api'
import { App } from './App'
import { SheetWindow } from './features/ProfileSheet'
import { FingerprintToast } from './views/FingerprintToast'

async function boot() {
  if (window.api) setApi(window.api)
  else if (__WEB_DEMO__) setApi((await import('./mock')).createMockApi())
  else throw new Error('API indisponible : preload non chargé')

  const params = new URLSearchParams(location.search)
  const view = params.get('view')
  const isToast = view === 'toast'
  if (isToast) document.documentElement.classList.add('toast-window')

  createRoot(document.getElementById('root') as HTMLElement).render(
    <MotionConfig reducedMotion="user" transition={{ ease: [0.22, 1, 0.36, 1] }}>
      {isToast ? <FingerprintToast profileId={params.get('profile') ?? ''} /> : view === 'sheet' ? <SheetWindow profileId={params.get('profile') ?? ''} /> : <App />}
    </MotionConfig>,
  )
}

void boot()

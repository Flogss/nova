import { useCallback, useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { api, run } from './api'
import { startStore, useAppEvent, useAppState } from './store'
import { Sidebar, TitleBar, type View } from './Shell'
import { ConfirmDialog, EASE, Toasts, type ConfirmOpts } from './ui'
import { DashboardView } from './views/Dashboard'
import { GroupsView } from './views/Groups'
import { MailView } from './views/Mail'
import { ParcelsView } from './views/Parcels'
import { ProfilesView } from './views/Profiles'
import { ProxiesView } from './views/Proxies'
import { SettingsView } from './views/Settings'
import { Splash } from './views/Splash'
import { LaunchCheckPopover, type LaunchTarget } from './features/LaunchCheckPopover'
import { NewProfileModal } from './features/NewProfileModal'
import { ImportProxiesModal, ProxyFormModal } from './features/ProxyForms'
import { ProfileSheet } from './features/ProfileSheet'
import { ScorePanel } from './features/ScorePanel'
import { ExportModal, ImportProfileModal } from './features/Transfer'

export function App() {
  useEffect(() => startStore(), [])
  const state = useAppState()
  const [splash, setSplash] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [view, setView] = useState<View>('profiles')
  const [groupFilter, setGroupFilter] = useState<string | null>(null)
  const [profileModal, setProfileModal] = useState<{ editId: string | null } | null>(null)
  const [proxyModal, setProxyModal] = useState<{ editId: string | null; onSaved?: (id: string) => void } | null>(null)
  const [importProxies, setImportProxies] = useState(false)
  const [scoreId, setScoreId] = useState<string | null>(null)
  const [launch, setLaunch] = useState<LaunchTarget | null>(null)
  const [exportId, setExportId] = useState<string | null>(null)
  const [sheetId, setSheetId] = useState<string | null>(null)
  const [importProfile, setImportProfile] = useState(false)
  const [confirm, setConfirm] = useState<ConfirmOpts | null>(null)

  const endSplash = useCallback(() => setSplash(false), [])
  const closeScore = useCallback(() => setScoreId(null), [])

  // Actions du menu contextuel natif (main) et des corrections.
  useAppEvent((e) => {
    if (e.type === 'open-score') {
      setView('profiles')
      setScoreId(e.id)
    } else if (e.type === 'open-edit') setProfileModal({ editId: e.id })
    else if (e.type === 'open-export') setExportId(e.id)
    else if (e.type === 'open-sheet') setSheetId(e.id)
    else if (e.type === 'ask-delete') {
      const p = state?.profiles.find((x) => x.id === e.id)
      if (p)
        setConfirm({
          title: 'Supprimer le profil ?',
          message: `Supprimer « ${p.name} » ? Sa fiche et son historique seront effacés ; son dossier (cookies, documents) partira dans la corbeille.`,
          confirmLabel: 'Supprimer',
          danger: true,
          onConfirm: () => run(api.deleteProfile(p.id), 'Profil supprimé'),
        })
    }
  })

  const onLaunch = (id: string, rect: DOMRect) => {
    if (state?.running.includes(id)) void run(api.focusProfile(id))
    else setLaunch({ id, rect })
  }

  const navigate = (v: View) => {
    setView(v)
    setScoreId(null)
    if (v !== 'profiles') setGroupFilter(null)
  }

  return (
    <div className="h-screen flex flex-col bg-app-gradient text-t1 overflow-hidden">
      <TitleBar />
      {state && (
        <div className="flex-1 flex min-h-0">
          <Sidebar view={view} onNavigate={navigate} state={state} />
          <main className="relative flex-1 min-w-0">
            <div className="absolute inset-0 overflow-y-auto px-7 pt-6 pb-8">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div key={view} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2, ease: EASE }}>
                  {view === 'dashboard' && (
                    <DashboardView
                      state={state}
                      onOpenProfile={(id) => {
                        setView('profiles')
                        setScoreId(id)
                      }}
                    />
                  )}
                  {view === 'profiles' && (
                    <ProfilesView
                      state={state}
                      groupId={groupFilter}
                      onClearGroup={() => setGroupFilter(null)}
                      onNew={() => setProfileModal({ editId: null })}
                      onScore={setScoreId}
                      onLaunch={onLaunch}
                      onEdit={(id) => setProfileModal({ editId: id })}
                      onSheet={setSheetId}
                    />
                  )}
                  {view === 'proxies' && (
                    <ProxiesView
                      state={state}
                      onAdd={() => setProxyModal({ editId: null })}
                      onEdit={(id) => setProxyModal({ editId: id })}
                      onImport={() => setImportProxies(true)}
                      onConfirm={setConfirm}
                    />
                  )}
                  {view === 'groups' && (
                    <GroupsView
                      state={state}
                      onOpen={(id) => {
                        setGroupFilter(id)
                        setView('profiles')
                      }}
                      onConfirm={setConfirm}
                    />
                  )}
                  {view === 'mail' && <MailView state={state} onOpenSheet={setSheetId} onConfirm={setConfirm} />}
                  {view === 'parcels' && <ParcelsView state={state} />}
                  {view === 'settings' && <SettingsView state={state} onImportProfile={() => setImportProfile(true)} />}
                </motion.div>
              </AnimatePresence>
            </div>
            <ScorePanel id={scoreId} state={state} onClose={closeScore} onLaunch={onLaunch} />
          </main>

          <NewProfileModal
            open={profileModal !== null}
            editId={profileModal?.editId ?? null}
            state={state}
            defaultGroupId={groupFilter}
            onClose={() => setProfileModal(null)}
            onAddProxy={(onSaved) => setProxyModal({ editId: null, onSaved })}
          />
          <ProxyFormModal open={proxyModal !== null} editId={proxyModal?.editId ?? null} state={state} onClose={() => setProxyModal(null)} onSaved={proxyModal?.onSaved} />
          <ImportProxiesModal open={importProxies} onClose={() => setImportProxies(false)} />
          <ExportModal id={exportId} state={state} onClose={() => setExportId(null)} />
          <ProfileSheet id={sheetId} state={state} onClose={() => setSheetId(null)} />
          <ImportProfileModal open={importProfile} onClose={() => setImportProfile(false)} />
          <LaunchCheckPopover target={launch} state={state} onClose={() => setLaunch(null)} />
          <ConfirmDialog opts={confirm} onClose={() => setConfirm(null)} />
        </div>
      )}
      <Toasts />
      <AnimatePresence>{splash && <Splash onDone={endSplash} />}</AnimatePresence>
    </div>
  )
}

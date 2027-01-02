import type { Api } from './types'

type Invokable = Exclude<keyof Api, 'onState' | 'onEvent'>

/** Méthodes appelables via IPC (le preload construit window.api à partir de cette liste). */
export const API_METHODS = [
  'getState', 'createProfile', 'updateProfile', 'deleteProfile', 'regenerateFingerprint', 'launchProfile',
  'stopProfile', 'focusProfile', 'getScore', 'startWarmup', 'cancelWarmup', 'applyFix', 'exportProfile',
  'importProfile', 'addProxy', 'updateProxy', 'deleteProxy', 'importProxies', 'testProxy', 'testProxyDraft',
  'rotateProxyIp', 'resolveSite', 'createGroup', 'updateGroup', 'deleteGroup', 'updateSettings',
  'redetectChrome', 'chooseChromePath', 'openDataFolder', 'openExternal', 'getDashboard', 'showProfileMenu',
  'listDocuments', 'addDocuments', 'openDocument', 'trashDocument', 'openDocumentsFolder', 'openInProfile', 'addParcels', 'deleteParcel',
  'testConnection', 'openSheetWindow', 'addMails', 'updateMail', 'deleteMail', 'openMail',
  'connectResend', 'checkResend', 'sendMail', 'copyMailboxPassword', 'connectMailbox', 'disconnectMailbox', 'openWebmail', 'setAutoPdf', 'listMessages', 'readMessage', 'mailAction', 'hideSender', 'openMailPdfFolder',
] as const satisfies readonly Invokable[]

export type ApiMethod = (typeof API_METHODS)[number]

// Erreur de compilation si une méthode de l'interface Api manque dans la liste.
type Missing = Exclude<Invokable, ApiMethod>
export const API_COMPLETE: [Missing] extends [never] ? true : Missing = true

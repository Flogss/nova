import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import { API_METHODS, type ApiMethod } from '../shared/api'
import type { Api } from '../shared/types'
import * as S from '../shared/schemas'
import type { Core } from './core'

const id = z.string().min(1).max(64)
const httpsUrl = z.string().max(2048).refine((u) => URL.canParse(u) && new URL(u).protocol === 'https:', 'Lien https attendu')

/** Arguments attendus pour chaque méthode : tout ce qui vient du renderer est validé ici (frontière de confiance). */
export const ARGS = {
  getState: z.tuple([]),
  createProfile: z.tuple([S.NewProfileInputZ]),
  updateProfile: z.tuple([id, S.ProfilePatchZ]),
  deleteProfile: z.tuple([id]),
  regenerateFingerprint: z.tuple([id]),
  launchProfile: z.tuple([id]),
  stopProfile: z.tuple([id]),
  focusProfile: z.tuple([id]),
  getScore: z.tuple([id]),
  startWarmup: z.tuple([id]),
  cancelWarmup: z.tuple([id]),
  applyFix: z.tuple([id, S.FixActionZ]),
  exportProfile: z.tuple([id, S.ExportOptsZ]),
  importProfile: z.tuple([S.ImportOptsZ]),
  addProxy: z.tuple([S.ProxyInputZ]),
  updateProxy: z.tuple([id, S.ProxyInputZ]),
  deleteProxy: z.tuple([id]),
  importProxies: z.tuple([z.string().max(1_000_000), S.ProxyDefaultsZ]),
  testProxy: z.tuple([id]),
  testProxyDraft: z.tuple([S.ProxyInputZ]),
  rotateProxyIp: z.tuple([id]),
  resolveSite: z.tuple([z.string().max(2048)]),
  createGroup: z.tuple([z.string().trim().min(1).max(40)]),
  updateGroup: z.tuple([id, S.GroupPatchZ]),
  deleteGroup: z.tuple([id]),
  updateSettings: z.tuple([S.SettingsPatchZ]),
  redetectChrome: z.tuple([]),
  chooseChromePath: z.tuple([]),
  openDataFolder: z.tuple([]),
  // Liens externes : https uniquement.
  openExternal: z.tuple([httpsUrl]),
  getDashboard: z.tuple([]),
  showProfileMenu: z.tuple([id]),
  listDocuments: z.tuple([id]),
  addDocuments: z.tuple([id]),
  openDocument: z.tuple([id, S.DocNameZ]),
  trashDocument: z.tuple([id, S.DocNameZ]),
  openDocumentsFolder: z.tuple([id]),
  openInProfile: z.tuple([id, httpsUrl]),
  addParcels: z.tuple([S.ParcelInputZ]),
  deleteParcel: z.tuple([id]),
  testConnection: z.tuple([]),
  openSheetWindow: z.tuple([id]),
  addMails: z.tuple([S.MailInputZ]),
  updateMail: z.tuple([id, S.MailPatchZ]),
  deleteMail: z.tuple([id]),
  openMail: z.tuple([id]),
  connectResend: z.tuple([S.DomainZ, S.ResendKeyZ.optional()]),
  checkResend: z.tuple([S.MailDomainZ, z.boolean().optional()]),
  sendMail: z.tuple([S.MailDomainZ, S.MailDraftZ]),
  copyMailboxPassword: z.tuple([S.MailDomainZ]),
  connectMailbox: z.tuple([S.MailboxInputZ]),
  disconnectMailbox: z.tuple([S.MailDomainZ]),
  setAutoPdf: z.tuple([S.MailDomainZ, z.boolean()]),
  listMessages: z.tuple([S.MailDomainZ, S.MailAddressZ.optional()]),
  readMessage: z.tuple([S.MailDomainZ, S.MailRefZ]),
  mailAction: z.tuple([S.MailDomainZ, S.MailActionZ, S.MailRefsZ]),
  hideSender: z.tuple([S.MailAddressZ, z.boolean()]),
  openWebmail: z.tuple([S.DomainZ]),
  openMailPdfFolder: z.tuple([]),
} satisfies { [K in ApiMethod]: z.ZodType<Parameters<Api[K]>> }

export type IpcResult = { ok: true; data: unknown } | { ok: false; error: { code: string; message: string } }

export function registerIpc(core: Core, trusted: (e: IpcMainInvokeEvent) => boolean) {
  ipcMain.handle('api', async (e, method: unknown, args: unknown): Promise<IpcResult> => {
    try {
      if (!trusted(e)) throw new Error('Origine refusée')
      if (typeof method !== 'string' || !(API_METHODS as readonly string[]).includes(method)) throw new Error('Méthode inconnue')
      const m = method as ApiMethod
      const parsed = ARGS[m].parse(args) as unknown[]
      const data = await (core[m] as (...a: unknown[]) => Promise<unknown>)(...parsed)
      return { ok: true, data }
    } catch (err) {
      if (err instanceof z.ZodError) return { ok: false, error: { code: 'INVALID', message: err.issues[0]?.message ?? 'Données invalides' } }
      return { ok: false, error: { code: 'ERROR', message: err instanceof Error ? err.message : String(err) } }
    }
  })
}

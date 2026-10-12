import { describe, it, expect } from 'vitest'
import { copyRows, recoveryBarFor, tabsHoldingCopy } from './recoveryView'
import { copyStandingText, discardAllConfirmText, discardConfirmText } from './recoveryText'
import { buildRecoveryCopy } from './recoveryCopy'
import { translations } from '../i18n'
import type { KeptCopy } from './recoveryOffer'
import type { CopyRow, RecoveryViewState } from './recoveryView'
import type { OpenDocument, Section } from '../../types'

const SAVED_AT = '2026-10-05T12:12:00.000Z'

function section(title: string): Section {
   return { id: `section-${title}`, title, collapsed: false, blocks: [] }
}

function tab(overrides: Partial<OpenDocument> = {}): OpenDocument {
   return {
      tabKey:                'tab-1',
      kind:                  'documint',
      meta:                  { title: 'Facture 2026-0142', fields: [] },
      sections:              [section('file')],
      docTheme:              'light',
      docAccent:             '#2dcea8',
      documentId:            'doc-1',
      saveStatus:            'clean',
      pendingNewDocFolderId: null,
      syncedUpdatedAt:       SAVED_AT,
      ...overrides,
   } as OpenDocument
}

function kept(name: string, standing: KeptCopy['standing'], changeCount = 3, documentId: string | null = 'doc-1'): KeptCopy {
   const copy = buildRecoveryCopy({ document: tab({ documentId }), changeCount }, Date.parse('2026-10-05T12:36:00.000Z'), null, 'C:/Cairn')
   return { name, copy, standing }
}

function state(overrides: Partial<RecoveryViewState> = {}): RecoveryViewState {
   return { kept: [], reopenedFrom: {}, copyTabs: {}, restoredBars: {}, confirming: null, later: new Set(), ...overrides }
}

describe('recoveryBarFor', () => {
   const fileCopy = kept('facture', { state: 'changes' })

   it('offers a file tab its copy, with the file saved since when it was', () => {
      expect(recoveryBarFor(tab(), state({ kept: [fileCopy] }))).toMatchObject({ kind: 'offer', name: 'facture', changeCount: 3, fileNewer: null })
      const newer = kept('facture', { state: 'file-newer', fileSavedAt: 1 })
      expect(recoveryBarFor(tab(), state({ kept: [newer] }))).toMatchObject({ kind: 'offer', fileNewer: { savedAt: 1 } })
   })

   it('asks before a discard, puts the bar away on Decide later, and says a restore went in until the next edit', () => {
      expect(recoveryBarFor(tab(), state({ kept: [fileCopy], confirming: 'facture' }))).toMatchObject({ kind: 'confirm', draft: false })
      expect(recoveryBarFor(tab(), state({ kept: [fileCopy], later: new Set(['facture']) }))).toBeNull()
      const restoredTab = tab()
      const restoredBars = { 'tab-1': { name: 'facture', changeCount: 3, content: restoredTab.kind === 'documint' ? restoredTab.sections : null } }
      expect(recoveryBarFor(restoredTab, state({ kept: [fileCopy], restoredBars }))).toEqual({ kind: 'restored', changeCount: 3 })
      expect(recoveryBarFor(tab({ sections: [section('typed')] }), state({ kept: [fileCopy], restoredBars }))?.kind).toBe('offer')
   })

   it('frames a draft reopened from its copy, and the read-only tab showing a copy', () => {
      const draft = kept('quote', { state: 'never-saved' }, 1, null)
      const draftTab = tab({ tabKey: 'quote-tab', documentId: null, syncedUpdatedAt: null })
      expect(recoveryBarFor(draftTab, state({ kept: [draft], reopenedFrom: { 'quote-tab': 'quote' } }))).toMatchObject({ kind: 'draft', gone: false })
      const gone = kept('delivery', { state: 'gone' })
      expect(recoveryBarFor(draftTab, state({ kept: [gone], reopenedFrom: { 'quote-tab': 'delivery' } }))).toMatchObject({ kind: 'draft', gone: true })
      expect(recoveryBarFor(tab({ tabKey: 'copy-tab', documentId: null }), state({ kept: [fileCopy], copyTabs: { 'copy-tab': 'facture' } })))
         .toMatchObject({ kind: 'copy', name: 'facture', title: 'Facture 2026-0142' })
   })

   it('marks every tab holding a copy, a tab put away with Decide later too, never the copy tab itself', () => {
      const tabs = [tab(), tab({ tabKey: 'tab-2', documentId: 'doc-2' }), tab({ tabKey: 'copy-tab', documentId: null })]
      const marks = tabsHoldingCopy(tabs, state({ kept: [fileCopy], copyTabs: { 'copy-tab': 'facture' }, later: new Set(['facture']) }))
      expect([...marks]).toEqual(['tab-1'])
   })
})

describe('copyRows', () => {
   it('lists this Binder first and names another Binder from the known list, or from its folder', () => {
      const archive = { ...kept('report', { state: 'elsewhere' }), copy: { ...kept('report', { state: 'elsewhere' }).copy, binderPath: 'D:\\Binders\\Cairn Archive' } }
      const unknown = { ...archive, name: 'other', copy: { ...archive.copy, binderPath: 'E:/Old/Notes' } }
      const rows = copyRows([kept('facture', { state: 'changes' }), archive, unknown], [{ path: 'd:/binders/cairn archive', name: 'Cairn Archive', lastOpenedAt: '' }], true)
      expect(rows.here.map(row => row.name)).toEqual(['facture'])
      expect(rows.elsewhere.map(row => row.binder)).toEqual([
         { path: 'D:\\Binders\\Cairn Archive', name: 'Cairn Archive' },
         { path: 'E:/Old/Notes', name: 'Notes' },
      ])
   })
})

describe('recovery words', () => {
   function row(overrides: Partial<CopyRow>): CopyRow {
      return { name: 'copy', title: 'Invoice', standing: { state: 'changes' }, writtenAt: 0, changeCount: 3, lastSavedAt: null, binder: null, ...overrides }
   }
   const now = new Date(2026, 9, 5, 15, 0).getTime()

   it('says one change in the singular, in both languages', () => {
      const one = row({ changeCount: 1, lastSavedAt: new Date(2026, 9, 5, 14, 12).getTime() })
      expect(copyStandingText(one, translations.en, 'en', now)).toBe('1 change since 14:12')
      expect(copyStandingText(one, translations.fr, 'fr', now)).toBe('1 modification depuis 14:12')
      expect(discardConfirmText(one, translations.en)).toBe('Discard this recovery copy? The change in it is lost.')
      expect(discardConfirmText(row({}), translations.fr)).toBe('Supprimer cette copie de récupération ? Ses 3 modifications seront perdues.')
      expect(discardAllConfirmText([one], translations.en)).toBe(discardConfirmText(one, translations.en))
      expect(discardAllConfirmText([one, row({})], translations.en)).toBe('Discard all 2 recovery copies? Their changes are lost.')
   })

   it('dates an earlier copy by day and month name, and names where it waits', () => {
      const earlier = row({ lastSavedAt: new Date(2026, 9, 3, 9, 12).getTime() })
      expect(copyStandingText(earlier, translations.fr, 'fr', now)).toBe('3 modifications depuis 3 oct. 09:12')
      expect(copyStandingText(row({ standing: { state: 'elsewhere' }, binder: { path: 'D:/A', name: 'Cairn Archive' } }), translations.en, 'en', now))
         .toBe('In Cairn Archive. Offered when you open that Binder.')
      expect(copyStandingText(row({ standing: { state: 'never-saved' } }), translations.fr, 'fr', now)).toBe('Jamais enregistré')
   })

   it('gives every counted recovery and crash string its one form, agreeing in French', () => {
      const pairs: [keyof typeof translations.en, keyof typeof translations.en][] = [
         ['recoveryBarChangesOne', 'recoveryBarChanges'],
         ['recoveryRestoredOne', 'recoveryRestored'],
         ['recoveryDiscardConfirmOne', 'recoveryDiscardConfirm'],
         ['recoveryRowChangesOne', 'recoveryRowChanges'],
         ['recoveryChipOne', 'recoveryChipMany'],
         ['recoveryCountOne', 'recoveryCountMany'],
         ['crashSavedSinceOne', 'crashSavedSince'],
         ['appDocKeptOne', 'appDocKept'],
         ['appDocRiskOne', 'appDocRisk'],
         ['logClearConfirmOne', 'logClearConfirm'],
      ]
      for (const [one, many] of pairs) {
         for (const lang of ['en', 'fr'] as const) {
            expect(translations[lang][one], `${lang} ${one}`).not.toContain('{count}')
            expect(translations[lang][many], `${lang} ${many}`).toContain('{count}')
         }
      }
      expect(translations.fr.crashSavedSinceOne).toContain('1 modification depuis, pas encore enregistrée.')
      expect(translations.fr.appDocKeptOne).toContain('conservée')
      expect(translations.fr.appDocRiskOne).toContain('perdue')
   })
})

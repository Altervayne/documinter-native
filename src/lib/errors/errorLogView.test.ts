import { describe, it, expect } from 'vitest'
import { errorArea, errorCountText, firstSeenClock, lastSeenClock, logHeadline, logRowTime, operationLabelKey } from './errorLogView'
import { ERROR_OPERATIONS } from './errorOperations'
import { createTestChannel } from './errorTestSupport'
import { translations } from '../i18n'

describe('errorLogView', () => {
   it('keeps the first sentence the writer saw, and the operation when nothing was shown', () => {
      const { channel } = createTestChannel()
      const saved = channel.report('document.save.autosave', 'locked', undefined, {
         shown: 'Couldn\'t save "Invoice 2026-0142". Your changes are still here, not saved yet.',
      })
      expect(logHeadline(saved)).toBe('Couldn\'t save "Invoice 2026-0142".')
      const single = channel.report('document.open', 'gone', undefined, { shown: 'Couldn\'t open that document' })
      expect(logHeadline(single)).toBe('Couldn\'t open that document')
      expect(logHeadline(channel.report('unhandled.rejection', 'late'))).toBe('An unhandled failure')
   })

   it('files entries under the area they came from', () => {
      const { channel } = createTestChannel()
      expect(errorArea(channel.report('binder.list-documents', 'x'))).toBe('binder')
      expect(errorArea(channel.report('document.save.manual', 'x'))).toBe('binder')
      expect(errorArea(channel.report('export.typst.pdf', 'x'))).toBe('export')
      expect(errorArea(channel.report('render.dock-panel', 'x'))).toBe('panel')
      expect(errorArea(channel.report('render.workspace-pane', 'x'))).toBe('page')
      expect(errorArea(channel.report('typst.compile.preview', 'x'))).toBe('page')
      expect(errorArea(channel.report('render.header', 'x'))).toBeNull()
      expect(errorArea(channel.report('recovery.delete', 'x'))).toBe('binder')
   })

   it('names every operation in the app language', () => {
      const { channel } = createTestChannel()
      expect(operationLabelKey(channel.report('document.save.autosave', 'x'))).toBe('opSave')
      expect(operationLabelKey(channel.report('export.typst.pdf', 'x'))).toBe('opExportPdf')
      expect(operationLabelKey(channel.report('render.dock-panel', 'x', { panelId: 'data' }))).toBe('opShowData')
      expect(operationLabelKey(channel.report('render.dock-panel', 'y', { panelId: 'pages' }))).toBe('opShowPanel')
      expect(operationLabelKey(channel.report('render.workspace-pane', 'x', { paneId: 'typst-canvas' }))).toBe('opShowPage')
      expect(operationLabelKey(channel.report('tin.open', 'x'))).toBe('opOpenTin')
      expect(operationLabelKey({ ...channel.report('tin.open', 'y'), operation: 'press.compile' })).toBeNull()
   })

   it('has a French name with its accents for every operation', () => {
      const { channel } = createTestChannel()
      for (const operation of ERROR_OPERATIONS) {
         const key = operationLabelKey(channel.report(operation, 'x'))
         expect(key, operation).not.toBeNull()
         expect(translations.fr[key!], operation).toBeTruthy()
         expect(translations.fr[key!], operation).not.toBe(translations.en[key!])
      }
      expect(translations.fr.opDeleteDocument).toBe("Suppression d'un document")
   })

   it('prints the clock for this session and the date for an earlier one', () => {
      const { channel, advance } = createTestChannel()
      channel.report('document.open', 'x')
      advance(27_000)
      const entry = channel.report('document.open', 'x')
      expect(firstSeenClock(entry)).toBe('14:31:40')
      expect(lastSeenClock(entry)).toBe('14:32:07')
      expect(logRowTime(entry, false, 'en')).toBe('14:32:07')
      expect(logRowTime(entry, true, 'en')).toBe('5 Oct 14:32')
      expect(logRowTime(entry, true, 'fr')).toBe('5 oct. 14:32')
   })

   it('counts errors in the app language', () => {
      const labels = { logCountOne: '1 erreur', logCountMany: '{count} erreurs' }
      expect(errorCountText(1, labels)).toBe('1 erreur')
      expect(errorCountText(4, labels)).toBe('4 erreurs')
   })
})

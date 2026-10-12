import { describe, it, expect } from 'vitest'
import { formatReport, formatReportLog, formatTimestamp } from './errorReport'
import { TEST_ENVIRONMENT, TEST_START, createTestChannel } from './errorTestSupport'
import type { ErrorEntry } from './errorEntry'

const SAVE_ENTRY: ErrorEntry = {
   ...TEST_ENVIRONMENT,
   id:               'E-7Q2K',
   sessionId:        'session-test',
   operation:        'document.save.autosave',
   kind:             'failure',
   source:           'native',
   name:             'Error',
   message:          'Could not write ~\\Documents\\Cairn\\Invoice 2026-0142.mint: Access is denied. (os error 5)',
   causes:           ['Tauri command save_document: std::io::Error PermissionDenied (os error 5)'],
   stack: [
      'Error: Could not write ~\\Documents\\Cairn\\Invoice 2026-0142.mint: Access is denied. (os error 5)',
      '    at Hx (tauri://localhost/assets/index-C9f2a1d4.js:41:18322)',
      '    at async Sd (tauri://localhost/assets/index-C9f2a1d4.js:41:17904)',
   ].join('\n'),
   shown:            'Impossible d\'enregistrer "Invoice 2026-0142". Vos modifications sont toujours là, pas encore enregistrées.',
   context: {
      documentKind: 'typst', documentTitle: 'Invoice 2026-0142', pageCount: 2, blockCount: 38, dataDriven: true,
      surface: 'binder', trigger: 'autosave',
   },
   firstSeen:        TEST_START,
   lastSeen:         TEST_START + 27_000,
   utcOffsetMinutes: 120,
   count:            3,
}

const SAVE_REPORT = [
   'Documinter error report E-7Q2K',
   'What failed: Saving a document (document.save.autosave)',
   'Shown:       Impossible d\'enregistrer "Invoice 2026-0142". Vos modifications sont toujours là, pas encore enregistrées.',
   'Message:     Could not write ~\\Documents\\Cairn\\Invoice 2026-0142.mint: Access is denied. (os error 5)',
   'Cause:       Tauri command save_document: std::io::Error PermissionDenied (os error 5)',
   'Where:       Binder, autosave',
   'When:        2026-10-05 14:32:07 +02:00 (3 times since 14:31:40)',
   'Document:    Typst, "Invoice 2026-0142", 2 pages, 38 blocks, data-driven',
   'App:         Documinter 2.0.4 (desktop), build a446c9e',
   'Platform:    Windows 11 Pro 10.0.26200, x64, WebView2 129.0.2792.65',
   'Language:    fr',
   '',
   'Stack:',
   '  Error: Could not write ~\\Documents\\Cairn\\Invoice 2026-0142.mint: Access is denied. (os error 5)',
   '      at Hx (tauri://localhost/assets/index-C9f2a1d4.js:41:18322)',
   '      at async Sd (tauri://localhost/assets/index-C9f2a1d4.js:41:17904)',
].join('\n')

const PANEL_ENTRY: ErrorEntry = {
   ...TEST_ENVIRONMENT,
   id:               'E-4M8D',
   sessionId:        'session-test',
   operation:        'render.dock-panel',
   kind:             'failure',
   source:           'render',
   name:             'TypeError',
   message:          'Cannot read properties of undefined (reading \'children\')',
   causes:           [],
   componentStack:   ['Data panel (surface)', 'DockGroup', 'DockHost'],
   context:          { panelId: 'data' },
   firstSeen:        Date.UTC(2026, 9, 5, 12, 29, 51),
   lastSeen:         Date.UTC(2026, 9, 5, 12, 29, 51),
   utcOffsetMinutes: 120,
   count:            1,
}

describe('formatReport', () => {
   it('writes the exact report text for a repeated save failure', () => {
      expect(formatReport(SAVE_ENTRY)).toBe(SAVE_REPORT)
   })

   it('leaves out the lines without a value and adds the component stack of a crash', () => {
      expect(formatReport(PANEL_ENTRY)).toBe([
         'Documinter error report E-4M8D',
         'What failed: Showing a panel (render.dock-panel)',
         'Message:     TypeError: Cannot read properties of undefined (reading \'children\')',
         'Where:       Data panel',
         'When:        2026-10-05 14:29:51 +02:00',
         'App:         Documinter 2.0.4 (desktop), build a446c9e',
         'Platform:    Windows 11 Pro 10.0.26200, x64, WebView2 129.0.2792.65',
         'Language:    fr',
         '',
         'Component stack:',
         '  in Data panel (surface)',
         '  in DockGroup',
         '  in DockHost',
      ].join('\n'))
   })

   it('aligns the continuation lines of a multi-line message', () => {
      const report = formatReport({ ...PANEL_ENTRY, name: 'Error', message: 'first line\nsecond line', componentStack: undefined })
      expect(report).toContain('Message:     first line\n             second line')
   })

   it('dates the first time when a repeat spans midnight', () => {
      const entry = { ...PANEL_ENTRY, count: 2, firstSeen: Date.UTC(2026, 9, 4, 21, 59, 0) }
      expect(formatReport(entry)).toContain('When:        2026-10-05 14:29:51 +02:00 (2 times since 2026-10-04 23:59:00)')
   })

   it('reports an entry built by the channel', () => {
      const { channel } = createTestChannel()
      const entry = channel.report('export.typst.pdf', 'Could not write C:\\Users\\flooo\\Desktop\\a.pdf: denied', {
         surface: 'export-dialog', target: 'pdf',
      })
      const report = formatReport(entry)
      expect(report).toContain('What failed: Exporting to PDF (export.typst.pdf)')
      expect(report).toContain('Message:     Could not write ~\\Desktop\\a.pdf: denied')
      expect(report).toContain('Where:       Export dialog, PDF')
      expect(report).not.toContain('Shown:')
      expect(report).not.toContain('Stack:')
   })
})

describe('formatTimestamp', () => {
   it('prints negative and fractional offsets', () => {
      expect(formatTimestamp(Date.UTC(2026, 0, 1, 0, 0, 0), -300)).toBe('2025-12-31 19:00:00 -05:00')
      expect(formatTimestamp(Date.UTC(2026, 0, 1, 0, 0, 0), 330)).toBe('2026-01-01 05:30:00 +05:30')
   })
})

describe('formatReportLog', () => {
   it('writes one head, then each entry under its separator without the head lines', () => {
      const earlier: ErrorEntry = {
         ...PANEL_ENTRY, id: 'E-9C1R', operation: 'document.open', appVersion: '2.0.3', appBuild: '9733fa6',
         name: 'InvalidStateError', message: 'The database connection is closing.', componentStack: undefined,
         context: { surface: 'binder', documentKind: 'documint', documentTitle: 'Onboarding checklist' },
         lastSeen: Date.UTC(2026, 9, 3, 16, 11, 42), firstSeen: Date.UTC(2026, 9, 3, 16, 10, 58), count: 4,
      }
      const log = formatReportLog([SAVE_ENTRY, earlier], TEST_ENVIRONMENT, Date.UTC(2026, 9, 5, 12, 40, 12), 120)
      expect(log).toBe([
         'Documinter error log: 2 errors, copied 2026-10-05 14:40:12 +02:00',
         'App:         Documinter 2.0.4 (desktop), build a446c9e',
         'Platform:    Windows 11 Pro 10.0.26200, x64, WebView2 129.0.2792.65',
         'Language:    fr',
         '',
         '== 1 of 2 ==',
         'E-7Q2K',
         ...SAVE_REPORT.split('\n').slice(1, 8),
         '',
         ...SAVE_REPORT.split('\n').slice(12),
         '',
         '== 2 of 2 ==',
         'E-9C1R',
         'What failed: Opening a document (document.open)',
         'Message:     InvalidStateError: The database connection is closing.',
         'Where:       Binder',
         'When:        2026-10-03 18:11:42 +02:00 (4 times since 18:10:58)',
         'Document:    Documint, "Onboarding checklist"',
         'App:         Documinter 2.0.3 (desktop), build 9733fa6',
      ].join('\n'))
   })

   it('counts a single error in the singular', () => {
      expect(formatReportLog([PANEL_ENTRY], TEST_ENVIRONMENT, TEST_START, 120).split('\n')[0])
         .toBe('Documinter error log: 1 error, copied 2026-10-05 14:31:40 +02:00')
   })
})

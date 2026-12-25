import { describe, expect, it } from 'vitest'

// Every dialog sits in the one ModalFrame: no component draws a modal scrim of its own.

const SOURCES = import.meta.glob<string>('/src/**/*.tsx', { query: '?raw', import: 'default', eager: true })

const DIALOGS = [
   '/src/molecules/BinderFolderDeleteDialog.tsx',
   '/src/molecules/ConfirmDialog.tsx',
   '/src/molecules/DeleteBinderDialog.tsx',
   '/src/molecules/DiskConflictDialog.tsx',
   '/src/molecules/ExportQuarantineDialog.tsx',
   '/src/molecules/MathBuilderModal.tsx',
   '/src/molecules/NewDocumentDialog/index.tsx',
   '/src/molecules/PromptDialog.tsx',
   '/src/molecules/SaveAsDialog.tsx',
   '/src/molecules/TinImportDialog.tsx',
   '/src/organisms/ExportModal.tsx',
   '/src/organisms/PromoteToTypstDialog/index.tsx',
   '/src/organisms/SaveTypstTemplateDialog.tsx',
   '/src/organisms/TinSchemasDialog.tsx',
   '/src/organisms/errors/DialogBoundary.tsx',
]

const FRAME = '/src/molecules/ModalFrame.tsx'

// Draws its own crash card and no header.
const BARE_DIALOG = '/src/organisms/errors/DialogBoundary.tsx'

describe('the dialogs', () => {
   it('each render in ModalFrame', () => {
      for (const path of DIALOGS) {
         const source = SOURCES[path]
         expect(source, path).toBeDefined()
         expect(source, path).toMatch(/import \{ ModalFrame \} from '[./]+(molecules\/)?ModalFrame'/)
         expect(source, path).toContain('<ModalFrame')
      }
   })

   it('title their band header with ModalHeader, never the plain text tone or a hairline of their own', () => {
      for (const path of DIALOGS.filter(path => path !== BARE_DIALOG)) {
         const source = SOURCES[path]
         expect(source, path).toMatch(/import \{ ModalHeader \} from '[./]+(molecules\/)?ModalHeader'/)
         const header = source.match(/header=\{([\s\S]*?)\}\s*\n\s*(strip|footer|>|\/\/)/)?.[1]
         expect(header, path).toBeDefined()
         expect(header, path).toContain('<ModalHeader')
         expect(header, path).not.toMatch(/text-text|border-b/)
      }
   })

   it('leave the scrim and the modal layer to ModalFrame alone', () => {
      const drawingAScrim = Object.entries(SOURCES)
         .filter(([path]) => path !== FRAME && !path.includes('.test.'))
         .filter(([, source]) => /fixed inset-0[^"'`]*z-\[10000\]|inset-0[^"'`]*bg-black\//.test(source))
         .map(([path]) => path)
      expect(drawingAScrim).toEqual([])
   })
})

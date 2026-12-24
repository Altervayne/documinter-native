// -- React Imports --
import { useCallback, useState } from 'react'

// -- Type Imports --
import type { T } from '../lib/i18n'
import type { TypstTemplate, TypstTemplateSource } from '../lib/typst/templateLibrary/typstTemplate'
import type { SaveTypstTemplateChoice } from '../organisms/SaveTypstTemplateDialog'

// -- Lib Imports --
import { captureTypstTemplate } from '../lib/typst/templateLibrary/typstTemplate'
import { fillShown, reportError } from '../lib/errors'

// -- Context Imports --
import { useToast } from '../contexts/ToastContext'
import { useBinderBackend } from '../contexts/BinderBackendContext'

/** The document Save as template was opened on, as it was then. */
export interface TypstTemplateSaveRequest {
   source: TypstTemplateSource
   title:  string
}

function templateOf(source: TypstTemplateSource, choice: SaveTypstTemplateChoice, thumbnail: Awaited<SaveTypstTemplateChoice['thumbnail']>): TypstTemplate {
   const now = Date.now()
   return captureTypstTemplate({
      name:       choice.name,
      source,
      startsWith: choice.startsWith,
      thumbnail,
      id:         choice.replaces?.id ?? crypto.randomUUID(),
      createdAt:  choice.replaces?.createdAt ?? now,
      now,
      newId:      () => crypto.randomUUID(),
   })
}

/**
 * Save as template on a Typst document: which document the dialog is open on, and the save it confirms. The
 * dialog closes at once; the template is stored when page one's thumbnail has settled. A replace keeps the
 * replaced template's id and creation time, so its file is overwritten rather than doubled.
 */
export function useTypstTemplateSaving(t: T, onSaved: () => void) {
   const backend = useBinderBackend()
   const { showToast } = useToast()
   const [request, setRequest] = useState<TypstTemplateSaveRequest | null>(null)

   const open   = useCallback((next: TypstTemplateSaveRequest) => setRequest(next), [])
   const cancel = useCallback(() => setRequest(null), [])

   const save = useCallback(async (choice: SaveTypstTemplateChoice) => {
      const current = request
      setRequest(null)
      if (current === null) return
      const saved = choice.replaces !== null ? t.typstTemplateReplaced : t.templateSaved
      try {
         await backend.saveTemplate(templateOf(current.source, choice, await choice.thumbnail))
         onSaved()
         showToast(saved, { type: 'success' })
      } catch (error) {
         reportError('template.save-typst', error, { target: 'template', documentKind: 'typst' }, {
            shown: fillShown(t.templateSaveFailed, { name: choice.name }),
         })
      }
   }, [request, backend, onSaved, showToast, t])

   return { request, open, cancel, save }
}

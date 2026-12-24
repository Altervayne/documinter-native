import { useCallback, useEffect, useState } from 'react'
import { BUILT_IN_TEMPLATES, captureTemplate } from '../lib/documentTemplate'
import type { DocumentTemplate, TemplateChrome } from '../lib/documentTemplate'
import { freshTemplateCopy, isDocumintTemplate, isTypstTemplate, type LibraryTemplate } from '../lib/libraryTemplate'
import type { TypstTemplate } from '../lib/typst/templateLibrary/typstTemplate'
import { downloadTemplate, downloadTypstTemplate, loadTemplateFile } from '../lib/templateBackupFile'
import { useToast } from '../contexts/ToastContext'
import { useLang } from '../contexts/LangContext'
import { useBinderBackend } from '../contexts/BinderBackendContext'
import { fillShown, reportError } from '../lib/errors'

/**
 * Loads the saved templates (newest-updated first) and exposes the template actions: save-from-chrome
 * (capture a live document's chrome under a name), save a Typst template, rename, delete, duplicate,
 * export and import. `templates` lists the Documint ones, the built-in templates
 * (documentTemplate.BUILT_IN_TEMPLATES) merged ahead of the stored ones; they are not renamed / deleted in
 * place (duplicate makes an editable, stored copy). `typstTemplates` lists the Typst ones. Mutations bump
 * the shared data version (onChanged) so the list re-reads. Mirrors useBinderDocuments' shape.
 */
export function useTemplates(dataVersion: number, onChanged: () => void) {
   const { showToast } = useToast()
   const { t } = useLang()
   const backend = useBinderBackend()

   const [stored, setStored]       = useState<LibraryTemplate[]>([])
   const [isLoading, setIsLoading] = useState(true)
   // Bumped by a failed list's Try again.
   const [listAttempt, setListAttempt] = useState(0)

   useEffect(() => {
      let active = true
      backend.listTemplates()
         .then(list => { if (active) { setStored(list); setIsLoading(false) } })
         .catch(error => {
            if (!active) return
            setIsLoading(false)
            reportError('template.list', error, { surface: 'binder' }, { shown: t.templateListFailed, retry: () => setListAttempt(attempt => attempt + 1) })
         })
      return () => { active = false }
   }, [dataVersion, listAttempt, t, backend])

   // Capture a live document's chrome into a named template and store it (values blanked, pages
   // stripped, presentation/format normalized by captureTemplate).
   const handleSave = useCallback(async (name: string, source: TemplateChrome) => {
      try {
         const template = captureTemplate(name, source, crypto.randomUUID(), Date.now())
         await backend.saveTemplate(template)
         onChanged()
         showToast(t.templateSaved, { type: 'success' })
      } catch (error) {
         reportError('template.save', error, { target: 'template' }, { shown: fillShown(t.templateSaveFailed, { name }) })
      }
   }, [onChanged, showToast, t, backend])

   // Store a Typst template Save as template composed. `replaces` says it takes the place of a template of the
   // same name (it carries that template's id), for the toast.
   const handleSaveTypst = useCallback(async (template: TypstTemplate, replaces: boolean) => {
      const saved = replaces ? t.typstTemplateReplaced : t.templateSaved
      const attempt = async (): Promise<void> => {
         try {
            await backend.saveTemplate(template)
            onChanged()
            showToast(saved, { type: 'success' })
         } catch (error) {
            // Saving the same template, id included, again is harmless.
            reportError('template.save-typst', error, { target: 'template', documentKind: 'typst' }, {
               shown: fillShown(t.templateSaveFailed, { name: template.name }),
               retry: () => { void attempt() },
            })
         }
      }
      await attempt()
   }, [onChanged, showToast, t, backend])

   const handleRename = useCallback(async (id: string, name: string) => {
      try {
         await backend.renameTemplate(id, name, Date.now())
         onChanged()
         showToast(t.templateRenamed, { type: 'success' })
      } catch (error) {
         reportError('template.rename', error, { target: 'template' }, { shown: fillShown(t.templateRenameFailed, { name }) })
         onChanged()
      }
   }, [onChanged, showToast, t, backend])

   const handleDelete = useCallback(async (id: string) => {
      try {
         await backend.deleteTemplate(id)
         onChanged()
         showToast(t.templateDeleted, { type: 'success' })
      } catch (error) {
         const name = stored.find(template => template.id === id)?.name ?? ''
         reportError('template.delete', error, { target: 'template' }, { shown: fillShown(t.templateDeleteFailed, { name }) })
         onChanged()
      }
   }, [onChanged, showToast, t, backend, stored])

   // Duplicate any template (built-in or stored) into a fresh, editable, stored copy. The `builtIn`
   // flag is dropped so the copy is fully editable / deletable.
   const handleDuplicate = useCallback(async (template: LibraryTemplate) => {
      try {
         const now = Date.now()
         const name = template.name + t.templateCopySuffix
         let copy: LibraryTemplate
         if (isTypstTemplate(template)) {
            copy = { ...freshTemplateCopy(template, crypto.randomUUID(), now), name }
         } else {
            const { builtIn: _builtIn, ...rest } = template
            copy = { ...rest, id: crypto.randomUUID(), name, createdAt: now, updatedAt: now }
         }
         await backend.saveTemplate(copy)
         onChanged()
         showToast(t.templateDuplicated, { type: 'success' })
      } catch (error) {
         reportError('template.duplicate', error, { target: 'template' }, { shown: fillShown(t.templateDuplicateFailed, { name: template.name }) })
      }
   }, [onChanged, showToast, t, backend])

   // Save a template as a portable file: a Documint one as `.documinter-template.json`, a Typst one as the
   // `.mintplate` the Binder stores it in.
   const handleExport = useCallback(async (template: LibraryTemplate): Promise<void> => {
      const attempt = async (): Promise<void> => {
         try {
            if (isTypstTemplate(template)) await downloadTypstTemplate(template)
            else await downloadTemplate(template)
            showToast(t.templateExported, { type: 'success' })
         } catch (error) {
            reportError('template.export', error, { target: 'template' }, {
               shown: fillShown(t.templateExportFailed, { name: template.name }),
               retry: () => { void attempt() },
            })
         }
      }
      await attempt()
   }, [showToast, t])

   // Import a template file: pick it, store it as a fresh template (new id + timestamps). A file that is not a
   // template is the file's problem and says so plainly; a failed read or write is reported.
   const handleImport = useCallback(() => {
      loadTemplateFile(
         imported => {
            const template = freshTemplateCopy(imported, crypto.randomUUID(), Date.now())
            backend.saveTemplate(template)
               .then(() => { onChanged(); showToast(t.templateImported, { type: 'success' }) })
               .catch(error => reportError('template.import', error, { target: 'template' }, { shown: t.templateImportFailed }))
         },
         () => showToast(t.templateImportInvalid, { type: 'error' }),
      ).catch(error => reportError('template.import', error, { target: 'template' }, { shown: t.readFileFailed }))
   }, [onChanged, showToast, t, backend])

   const templates: DocumentTemplate[] = [...BUILT_IN_TEMPLATES, ...stored.filter(isDocumintTemplate)]
   const typstTemplates = stored.filter(isTypstTemplate)

   return {
      templates, typstTemplates, isLoading,
      handleSave, handleSaveTypst, handleRename, handleDelete, handleDuplicate, handleExport, handleImport,
   }
}

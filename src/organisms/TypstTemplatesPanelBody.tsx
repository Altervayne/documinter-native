// -- React Imports --
import { useState } from 'react'

// -- Library Imports --
import { LayoutTemplate, Plus } from 'lucide-react'

// -- Type Imports --
import type { TypstTemplate } from '../lib/typst/templateLibrary/typstTemplate'

// -- Molecule / Hook / Context Imports --
import { TypstTemplateCard } from './Binder/TypstTemplateCard'
import { PromptDialog } from '../molecules/PromptDialog'
import { ConfirmDialog } from '../molecules/ConfirmDialog'
import { useTemplates } from '../hooks/useTemplates'
import { useLang } from '../contexts/LangContext'

interface TypstTemplatesPanelBodyProps {
   /** Opens Save as template for the active document. */
   onSaveAsTemplate: () => void
   /** Creates a new document from a template and opens it. */
   onUse:            (template: TypstTemplate) => void
   /** Bumped when a template is saved from elsewhere (File > Save as template), so the list reads again. */
   refreshToken:     number
}

/** The Templates panel on a Typst document: the Typst templates, newest first, under the Save as template button,
 *  with the empty library's hint when there is none. Owns its own `useTemplates`, as the Documint panel does. */
export function TypstTemplatesPanelBody({ onSaveAsTemplate, onUse, refreshToken }: TypstTemplatesPanelBodyProps) {
   const { t } = useLang()
   const [version, setVersion] = useState(0)
   // Both counters only grow, so their sum changes whenever either does.
   const templates = useTemplates(version + refreshToken, () => setVersion(current => current + 1))
   const [renaming, setRenaming] = useState<TypstTemplate | null>(null)
   const [pendingDelete, setPendingDelete] = useState<TypstTemplate | null>(null)

   function handleConfirmRename(name: string) {
      const template = renaming
      setRenaming(null)
      if (template) void templates.handleRename(template.id, name)
   }

   function handleConfirmDelete() {
      const template = pendingDelete
      setPendingDelete(null)
      if (template) void templates.handleDelete(template.id)
   }

   return (
      <div className="flex-1 min-h-0 flex flex-col">
         <div className="px-2 pt-2">
            <button
               type="button"
               onClick={onSaveAsTemplate}
               className="w-full flex items-center justify-center gap-2 px-2 py-1.5 text-xs font-medium text-accent/70 hover:text-accent hover:bg-accent/8 rounded-md border border-dashed border-accent/25 hover:border-accent/50 transition-colors cursor-pointer"
            >
               <Plus size={13} />
               {t.saveAsTemplate}
            </button>
         </div>

         <div className="flex-1 min-h-0 overflow-y-auto p-2 flex flex-col gap-2">
            {templates.typstTemplates.map(template => (
               <TypstTemplateCard
                  key={template.id}
                  template={template}
                  onUse={() => onUse(template)}
                  onDuplicate={() => void templates.handleDuplicate(template)}
                  onExport={() => void templates.handleExport(template)}
                  onRename={() => setRenaming(template)}
                  onDelete={() => setPendingDelete(template)}
               />
            ))}

            {!templates.isLoading && templates.typstTemplates.length === 0 && (
               <div className="mt-1 flex flex-col items-center gap-2 py-6 px-3 rounded-lg border border-dashed border-accent/25 bg-accent/[0.03] text-center">
                  <LayoutTemplate size={20} className="text-accent/35" />
                  <div className="flex flex-col gap-0.5">
                     <span className="text-xs font-medium text-muted/60">{t.typstTemplatesEmpty}</span>
                     <span className="text-xs font-medium text-accent/55">{t.typstTemplatesEmptyHint}</span>
                  </div>
               </div>
            )}
         </div>

         {renaming && (
            <PromptDialog
               title={t.templateRenameTitle}
               label={t.saveAsTemplateLabel}
               initialValue={renaming.name}
               confirmLabel={t.templateRenameConfirm}
               cancelLabel={t.binderUnsavedCancel}
               onConfirm={handleConfirmRename}
               onCancel={() => setRenaming(null)}
            />
         )}

         {pendingDelete && (
            <ConfirmDialog
               title={t.templateDeleteTitle}
               message={t.templateDeleteWarning}
               confirmLabel={t.templateDelete}
               cancelLabel={t.binderUnsavedCancel}
               danger
               onConfirm={handleConfirmDelete}
               onCancel={() => setPendingDelete(null)}
            />
         )}
      </div>
   )
}

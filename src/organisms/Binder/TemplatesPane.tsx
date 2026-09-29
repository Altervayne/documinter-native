import { LayoutTemplate, Upload } from 'lucide-react'
import type { ReactNode } from 'react'
import type { DocumentTemplate } from '../../lib/documentTemplate'
import type { LibraryTemplate } from '../../lib/libraryTemplate'
import type { TypstTemplate } from '../../lib/typst/templateLibrary/typstTemplate'
import { useLang } from '../../contexts/LangContext'
import { TemplateCard } from './TemplateCard'
import { TypstTemplateCard } from './TypstTemplateCard'

interface TemplatesPaneProps {
   templates:      DocumentTemplate[]
   typstTemplates: TypstTemplate[]
   isLoading:      boolean
   onUse:          (template: LibraryTemplate) => void
   onApply:        (template: DocumentTemplate) => void
   onDuplicate:    (template: LibraryTemplate) => void
   onExport:       (template: LibraryTemplate) => void
   onRename:       (template: LibraryTemplate) => void
   onDelete:       (template: LibraryTemplate) => void
   onImport:       () => void
}

/**
 * The binder's Templates view: a header over the library in two sections, Documint then Typst. The Documint
 * grid always holds at least one built-in; the Typst one says where its templates come from while it is empty.
 */
export function TemplatesPane({ templates, typstTemplates, isLoading, onUse, onApply, onDuplicate, onExport, onRename, onDelete, onImport }: TemplatesPaneProps) {
   const { t } = useLang()

   return (
      <div className="flex flex-1 flex-col min-h-0">
         <div className="px-6 pt-4 pb-3 border-b border-border flex items-start justify-between gap-3">
            <div>
               <div className="flex items-center gap-2 text-sm font-semibold text-text">
                  <LayoutTemplate size={15} className="text-accent" />
                  {t.binderTemplates}
               </div>
               <div className="mt-1 text-xs text-muted">{t.templatesHint}</div>
            </div>
            <button
               type="button"
               onClick={onImport}
               className="shrink-0 flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border border-border text-muted hover:text-text hover:border-accent/50 transition-colors cursor-pointer"
            >
               <Upload size={13} />
               {t.templateImport}
            </button>
         </div>

         <div className="flex-1 overflow-y-auto p-6">
            {isLoading ? (
               <div className="text-muted text-sm">…</div>
            ) : (
               <div className="flex flex-col gap-6">
                  <TemplatesSection title={t.newDocKindDocumint}>
                     <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))' }}>
                        {templates.map(template => (
                           <TemplateCard
                              key={template.id}
                              template={template}
                              onUse={() => onUse(template)}
                              onApply={() => onApply(template)}
                              onDuplicate={() => onDuplicate(template)}
                              onExport={() => onExport(template)}
                              onRename={() => onRename(template)}
                              onDelete={() => onDelete(template)}
                           />
                        ))}
                     </div>
                  </TemplatesSection>
                  <TemplatesSection title={t.newDocKindTypst}>
                     {typstTemplates.length > 0 ? (
                        <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))' }}>
                           {typstTemplates.map(template => (
                              <TypstTemplateCard
                                 key={template.id}
                                 template={template}
                                 onUse={() => onUse(template)}
                                 onDuplicate={() => onDuplicate(template)}
                                 onExport={() => onExport(template)}
                                 onRename={() => onRename(template)}
                                 onDelete={() => onDelete(template)}
                              />
                           ))}
                        </div>
                     ) : (
                        <div className="flex flex-col gap-0.5 text-xs">
                           <span className="font-medium text-muted/60">{t.typstTemplatesEmpty}</span>
                           <span className="font-medium text-accent/55">{t.typstTemplatesEmptyHint}</span>
                        </div>
                     )}
                  </TemplatesSection>
               </div>
            )}
         </div>
      </div>
   )
}

function TemplatesSection({ title, children }: { title: string; children: ReactNode }) {
   return (
      <section className="flex flex-col gap-3">
         <h3 className="text-[0.68rem] font-semibold uppercase tracking-[0.05em] text-muted/75">{title}</h3>
         {children}
      </section>
   )
}

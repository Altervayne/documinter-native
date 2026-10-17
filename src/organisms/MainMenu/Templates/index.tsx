/*
 * The Templates section of the Main menu: the template library on its own page (it used to be a tab of the Binder),
 * grouped by kind, Documint then Typst. A white strip holds the search and the kind switch; the verb "Import
 * template" is in row 2 (registered through sectionVerbs). A card's Use button starts a document from the template
 * in the folder the Binder was last browsing, and Apply lays a Documint template's look over the active document.
 */

// -- React Imports --
import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'

// -- Atom Imports --
import { KindMark } from '../../../atoms/KindMark'
import { SegmentedIconToggle } from '../../../atoms/SegmentedIconToggle'

// -- Molecule Imports --
import { ConfirmDialog } from '../../../molecules/ConfirmDialog'
import { PromptDialog } from '../../../molecules/PromptDialog'

// -- Context / Hook Imports --
import { useBinderBackend } from '../../../contexts/BinderBackendContext'
import { useLang } from '../../../contexts/LangContext'
import { useTemplates } from '../../../hooks/useTemplates'

// -- Utils Imports --
import { isDocumintTemplate } from '../../../lib/libraryTemplate'
import { filterTemplates, templateDisplayName, type TemplateKindFilter } from '../../../lib/templateFilter'

// -- Component Imports --
import { SectionContent, SectionStrip, StripSearch } from '../SectionParts'
import { useSectionVerbs, type SectionVerbsRef } from '../sectionVerbs'
import { TemplateSectionCard } from './TemplateSectionCard'

// -- Type Imports --
import type { DocumentKind } from '../../../types'
import type { DocumentTemplate } from '../../../lib/documentTemplate'
import type { LibraryTemplate } from '../../../lib/libraryTemplate'

interface TemplatesSectionProps {
   /** Start a document from the template (App files it in the folder the Binder was last browsing). */
   onUse:        (template: LibraryTemplate) => void
   /** Lay a Documint template's look over the document in the active tab. */
   onApply:      (template: DocumentTemplate) => void
   /** Bumped when templates change behind the page's back (a Tin import). */
   refreshToken: number
   verbsRef:     SectionVerbsRef
}

const GRID_STYLE = { gridTemplateColumns: 'repeat(auto-fill, minmax(232px, 1fr))' }

export function TemplatesSection({ onUse, onApply, refreshToken, verbsRef }: TemplatesSectionProps) {
   const { t } = useLang()
   const backend = useBinderBackend()

   // The page re-reads when a template changes (its own actions, an Explorer edit the watcher reconciled, a Tin).
   const [dataVersion, setDataVersion] = useState(0)
   const bumpData = useCallback(() => setDataVersion(version => version + 1), [])
   useEffect(() => backend.subscribe(bumpData), [backend, bumpData])
   const [seenRefreshToken, setSeenRefreshToken] = useState(refreshToken)
   if (seenRefreshToken !== refreshToken) {
      setSeenRefreshToken(refreshToken)
      setDataVersion(version => version + 1)
   }

   const templates = useTemplates(dataVersion, bumpData)
   const [query, setQuery]           = useState('')
   const [kindFilter, setKindFilter] = useState<TemplateKindFilter>('all')
   const [renameTarget, setRenameTarget]   = useState<LibraryTemplate | null>(null)
   const [deleteTarget, setDeleteTarget]   = useState<LibraryTemplate | null>(null)

   useSectionVerbs(verbsRef, { importTemplate: () => templates.handleImport() })

   const nameOf = (template: LibraryTemplate) => templateDisplayName(template, t)
   const documintShown = filterTemplates(templates.templates, query, kindFilter, nameOf)
   const typstShown    = filterTemplates(templates.typstTemplates, query, kindFilter, nameOf)
   const searching     = query.trim() !== ''
   const nothingMatches = documintShown.length === 0 && typstShown.length === 0

   function card(template: LibraryTemplate) {
      return (
         <TemplateSectionCard
            key={template.id}
            template={template}
            onUse={() => onUse(template)}
            onApply={() => { if (isDocumintTemplate(template)) onApply(template) }}
            onDuplicate={() => void templates.handleDuplicate(template)}
            onExport={() => templates.handleExport(template)}
            onRename={() => setRenameTarget(template)}
            onDelete={() => setDeleteTarget(template)}
         />
      )
   }

   return (
      <div data-templates-page="" className="flex min-h-0 flex-1 flex-col">
         <SectionStrip>
            <StripSearch value={query} onChange={setQuery} placeholder={t.templatesSearch} />
            <span className="flex-1" />
            <SegmentedIconToggle<TemplateKindFilter>
               ariaLabel={t.templatesKindLabel}
               value={kindFilter}
               onChange={setKindFilter}
               options={[
                  { value: 'all',      label: t.templatesAll },
                  { value: 'documint', label: t.newDocKindDocumint, icon: <KindMark kind="documint" tone="list" size={14} title={null} /> },
                  { value: 'typst',    label: t.newDocKindTypst,    icon: <KindMark kind="typst" tone="list" size={14} title={null} /> },
               ]}
            />
         </SectionStrip>

         <SectionContent>
            <p className="mb-4 max-w-[640px] text-[12.5px] text-muted">{t.templatesHint}</p>
            {templates.isLoading ? (
               <div className="text-sm text-muted">…</div>
            ) : searching && nothingMatches ? (
               <div className="py-10 text-center text-sm text-muted">{t.templatesNoResults}</div>
            ) : (
               <>
                  {kindFilter !== 'typst' && documintShown.length > 0 && (
                     <TemplateGroup kind="documint" title={t.newDocKindDocumint}>
                        <div className="grid gap-3" style={GRID_STYLE}>{documintShown.map(card)}</div>
                     </TemplateGroup>
                  )}
                  {kindFilter !== 'documint' && (typstShown.length > 0 || !searching) && (
                     <TemplateGroup kind="typst" title={t.newDocKindTypst}>
                        {typstShown.length > 0 ? (
                           <div className="grid gap-3" style={GRID_STYLE}>{typstShown.map(card)}</div>
                        ) : (
                           <div className="flex flex-col gap-0.5 text-xs">
                              <span className="font-medium text-muted">{t.typstTemplatesEmpty}</span>
                              <span className="text-muted">{t.typstTemplatesEmptyHint}</span>
                           </div>
                        )}
                     </TemplateGroup>
                  )}
               </>
            )}
         </SectionContent>

         {renameTarget && (
            <PromptDialog
               title={t.templateRenameTitle}
               label={t.saveAsTemplateLabel}
               initialValue={renameTarget.name}
               confirmLabel={t.templateRenameConfirm}
               cancelLabel={t.binderUnsavedCancel}
               onConfirm={name => { const target = renameTarget; setRenameTarget(null); void templates.handleRename(target.id, name) }}
               onCancel={() => setRenameTarget(null)}
            />
         )}

         {deleteTarget && (
            <ConfirmDialog
               title={t.templateDeleteTitle}
               message={t.templateDeleteWarning}
               confirmLabel={t.templateDelete}
               cancelLabel={t.binderUnsavedCancel}
               danger
               onConfirm={() => { const target = deleteTarget; setDeleteTarget(null); void templates.handleDelete(target.id) }}
               onCancel={() => setDeleteTarget(null)}
            />
         )}
      </div>
   )
}

function TemplateGroup({ kind, title, children }: { kind: DocumentKind; title: string; children: ReactNode }) {
   return (
      <section className="mb-[22px]">
         <h3 className="mb-2.5 mt-1 flex items-center gap-2 text-[13px] font-semibold text-text">
            <KindMark kind={kind} tone="list" />
            {title}
         </h3>
         {children}
      </section>
   )
}

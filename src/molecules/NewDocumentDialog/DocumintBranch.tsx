// -- React Imports --
import type { CSSProperties, ReactNode } from 'react'

// -- Icon Imports --
import { FilePlus, Infinity as InfinityIcon, LayoutTemplate, Moon, RectangleHorizontal, RectangleVertical, Sun } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Lib Imports --
import { selectedIconClassName, selectedRowClassName } from '../../lib/selectedRow'
import { DOCUMINT_BLANK_ID, documintChoiceFor } from '../../lib/newDocumentChoice'

// -- Component Imports --
import { ColorSwatchField } from '../ColorSwatchField'
import { SegmentedIconToggle } from '../../atoms/SegmentedIconToggle'

// -- Type Imports --
import type { DocumentTemplate } from '../../lib/documentTemplate'
import type { PageKind } from '../../lib/format'
import type { DocumintChoice, DocumintChrome } from '../../lib/newDocumentChoice'

interface DocumintBranchProps {
   templates: DocumentTemplate[]
   isLoading: boolean
   value:     DocumintChoice
   onChange:  (next: DocumintChoice) => void
}

// #############
// # COMPONENT #
// #############

/**
 * The Documint body of the New document dialog: Blank or a template on the left, the chosen template's fields, the
 * accent, the theme and the page format on the right.
 */
export function DocumintBranch({ templates, isLoading, value, onChange }: DocumintBranchProps) {
   const { t } = useLang()
   const { selectedId, chrome } = value
   const selectedTemplate = selectedId === DOCUMINT_BLANK_ID ? null : templates.find(template => template.id === selectedId) ?? null

   // Selecting an entry resets the settings to its own chrome; later edits layer on until the next.
   function selectEntry(template: DocumentTemplate | null) {
      onChange(documintChoiceFor(template))
   }

   function setChrome(patch: Partial<DocumintChrome>) {
      onChange({ selectedId, chrome: { ...chrome, ...patch } })
   }

   // Switching kind keeps the template's margins when the kind still matches, else a bare kind.
   const formatKind: PageKind = chrome.format?.kind ?? 'infinite'
   function setFormatKind(kind: PageKind) {
      if (kind === 'infinite') { setChrome({ format: undefined }); return }
      const templateFormat = selectedTemplate?.format
      setChrome({ format: templateFormat?.kind === kind ? templateFormat : { kind } })
   }

   const displayName = (template: DocumentTemplate) =>
      template.builtIn && template.id === 'builtin-default' ? t.templateBuiltinDefault : template.name

   const scaffoldFields = selectedTemplate?.meta.fields ?? []

   return (
      <>
         <div className="w-56 shrink-0 border-r border-border bg-dialog-side overflow-y-auto p-2 flex flex-col gap-1">
            <TemplateRow
               label={t.newDocumentBlank}
               icon={<FilePlus size={14} className={`shrink-0 ${selectedIconClassName(selectedId === DOCUMINT_BLANK_ID, 'text-muted')}`} />}
               selected={selectedId === DOCUMINT_BLANK_ID}
               onSelect={() => selectEntry(null)}
            />
            {!isLoading && templates.length > 0 && <div className="my-1 h-px bg-border mx-1" />}
            {templates.map(template => (
               <TemplateRow
                  key={template.id}
                  label={displayName(template)}
                  icon={<span className="shrink-0 h-3 w-3 rounded-sm ring-1 ring-black/10" style={{ background: template.docAccent } as CSSProperties} />}
                  badge={template.builtIn ? <LayoutTemplate size={11} className="shrink-0 text-muted" /> : undefined}
                  selected={selectedId === template.id}
                  onSelect={() => selectEntry(template)}
               />
            ))}
         </div>

         <div className="flex-1 overflow-y-auto bg-window p-4 flex flex-col gap-4">
            <div>
               <div className="text-xs font-medium text-muted mb-1.5">{t.newDocumentFields}</div>
               {scaffoldFields.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                     {scaffoldFields.map(field => (
                        <span
                           key={field.id}
                           className="rounded border border-border px-1.5 py-0.5 text-[0.65rem] text-muted"
                           style={field.color === 'accent' ? ({ color: chrome.accent, borderColor: chrome.accent } as CSSProperties) : undefined}
                        >
                           {field.label}
                        </span>
                     ))}
                  </div>
               ) : (
                  <div className="text-[0.7rem] text-muted italic">{t.templateNoFields}</div>
               )}
            </div>

            <div className="flex items-center justify-between gap-3">
               <span className="text-xs font-medium text-text">{t.accent}</span>
               <ColorSwatchField value={chrome.accent} title={t.accent} ariaLabel={t.accent} onChange={hex => setChrome({ accent: hex })} />
            </div>

            <div className="flex flex-col gap-1.5">
               <span className="text-xs font-medium text-text">{t.theme}</span>
               <SegmentedIconToggle
                  ariaLabel={t.theme}
                  value={chrome.theme}
                  onChange={theme => setChrome({ theme })}
                  options={[
                     { value: 'light', label: t.light, icon: <Sun size={13} /> },
                     { value: 'dark',  label: t.dark,  icon: <Moon size={13} /> },
                  ]}
               />
            </div>

            <div className="flex flex-col gap-1.5">
               <span className="text-xs font-medium text-text">{t.formatKindLabel}</span>
               <SegmentedIconToggle
                  ariaLabel={t.formatKindLabel}
                  value={formatKind}
                  onChange={setFormatKind}
                  options={[
                     { value: 'infinite',     label: t.formatKindInfinite,    icon: <InfinityIcon size={13} /> },
                     { value: 'a4-portrait',  label: t.formatKindA4Portrait,  icon: <RectangleVertical size={13} /> },
                     { value: 'a4-landscape', label: t.formatKindA4Landscape, icon: <RectangleHorizontal size={13} /> },
                  ]}
               />
            </div>
         </div>
      </>
   )
}

// #################################
// # SHARED PRIMITIVE (FILE-LOCAL) #
// #################################

interface TemplateRowProps {
   label:    string
   icon:     ReactNode
   badge?:   ReactNode
   selected: boolean
   onSelect: () => void
}

function TemplateRow({ label, icon, badge, selected, onSelect }: TemplateRowProps) {
   return (
      <button
         type="button"
         onClick={onSelect}
         className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-md text-sm text-left transition-colors cursor-pointer ${
            selected ? '' : 'text-text/80 hover:text-text'
         } ${selectedRowClassName(selected)}`}
      >
         {icon}
         <span className="min-w-0 flex-1 truncate">{label}</span>
         {badge}
      </button>
   )
}

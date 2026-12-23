/*
 * A section of a Typst Block panel: a header row naming a concern, then its fields. Clicking the header collapses or
 * expands it; the caller keeps the state per section id, so it holds whichever node is selected. The header marks a
 * section holding a value off its default with a dot, and one hiding a warning while collapsed with the warning
 * sign, so collapsing never hides one. An optional section costs one line with a plus until it is used; once used, a
 * minus removes it when the caller allows.
 */

// -- React Imports --
import type { ReactNode } from 'react'

// -- Icon Imports --
import { ChevronDown, Minus, Plus, TriangleAlert } from 'lucide-react'

// -- Lib / Context Imports --
import { clsx } from '../lib/clsx'
import { useLang } from '../contexts/LangContext'

// #########
// # TYPES #
// #########

export interface PanelSectionOptional {
   used:      boolean
   onAdd:     () => void
   /** Absent for a section that goes away with what it holds. */
   onRemove?: () => void
}

interface TypstPanelSectionProps {
   /** Stable across languages: the collapsed state and the tests key on it. */
   id:        string
   title:     string
   collapsed: boolean
   onToggle:  () => void
   changed?:  boolean
   /** A warning shows inside: marked on the header while the section is collapsed. */
   warning?:  boolean
   /** The warning stays on the header while the section is open. */
   warnsOpen?: boolean
   /** How many things it lists, shown after the title. */
   count?:    number
   optional?: PanelSectionOptional
   children?: ReactNode
}

// #############
// # CONSTANTS #
// #############

const ACTION_CLASS = 'flex h-[22px] w-[22px] shrink-0 cursor-pointer items-center justify-center rounded-[5px] border-0 bg-transparent text-muted transition-colors hover:bg-hover hover:text-text'

// #############
// # COMPONENT #
// #############

export function TypstPanelSection({ id, title, collapsed, onToggle, changed = false, warning = false, warnsOpen = false, count, optional, children }: TypstPanelSectionProps) {
   const { t } = useLang()
   const used = optional === undefined || optional.used
   const isOpen = used && !collapsed

   return (
      <section data-panel-section={id} data-collapsed={used && collapsed ? '' : undefined} className="border-b border-border">
         <div className={clsx('flex h-8 items-center gap-1 bg-panel-head pl-2 pr-1.5 hover:bg-hover', isOpen && 'border-b border-border')}>
            <button
               type="button"
               aria-expanded={used ? isOpen : undefined}
               title={used ? undefined : t.typstSectionAdd}
               onClick={used ? onToggle : optional?.onAdd}
               className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-left"
            >
               {used
                  ? <ChevronDown size={13} className={clsx('shrink-0 text-muted transition-transform', collapsed && '-rotate-90')} />
                  : <Plus size={13} className="shrink-0 text-muted" />}
               <span className={clsx('min-w-0 flex-1 truncate text-[11.5px] tracking-[0.01em]', used ? 'font-semibold text-text' : 'font-medium text-muted')}>{title}</span>
               {warning && used && (collapsed || warnsOpen) && (
                  <span data-section-warning="" title={t.typstSectionWarning} className="inline-flex shrink-0 text-yellow"><TriangleAlert size={13} /></span>
               )}
               {changed && used && <span data-section-changed="" title={t.typstSectionChanged} className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent-fill" />}
               {count !== undefined && <span className="shrink-0 font-mono text-[10.5px] text-muted">{count}</span>}
            </button>
            {!used && optional !== undefined && (
               <button type="button" aria-label={`${t.typstSectionAdd}: ${title}`} title={t.typstSectionAdd} onClick={optional.onAdd} className={ACTION_CLASS}>
                  <Plus size={14} />
               </button>
            )}
            {used && optional?.onRemove !== undefined && (
               <button type="button" aria-label={`${t.typstSectionRemove}: ${title}`} title={t.typstSectionRemove} onClick={optional.onRemove} className={ACTION_CLASS}>
                  <Minus size={14} />
               </button>
            )}
         </div>
         {isOpen && <div className="flex flex-col gap-3 px-3 pt-1 pb-3.5">{children}</div>}
      </section>
   )
}

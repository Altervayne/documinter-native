// -- React Imports --
import type { ReactNode } from 'react'

// -- Icon Imports --
import { Database, RotateCcw, TriangleAlert, X } from 'lucide-react'

// -- Lib / Context Imports --
import { clsx } from '../lib/clsx'
import { useLang } from '../contexts/LangContext'

// -- Component Imports --
import { DataTypeIcon } from '../atoms/DataTypeIcon'
import { SetDot } from '../atoms/SetDot'

// #########
// # TYPES #
// #########

/** A field holding a value off its default: the default's name, and the edit that goes back to it. */
export interface FieldReset {
   to:      string
   onReset: () => void
}

/** What a field shows of the property it can read from the data: the button that picks the field, and once a field
 *  is picked, its chip, what this copy reads, a note when the binding cannot read, and the unbind cross. The
 *  field's own control then sits under `fallbackLabel`: it prints when the data gives nothing usable. */
export interface FieldBinding {
   /** The type of field the property reads: its glyph and the words around it. */
   type:          'color' | 'image'
   /** The path the property reads as its chip shows it, null while it reads nothing. */
   chip:          string | null
   /** What this copy (or this sample) reads, null for no line; a color shows beside it, and a value that is not one
    *  is said as a warning. */
   value:         { text: string; swatch: string | null; isUnusable: boolean } | null
   /** The color a style rule prints over the value, said under it. */
   note?:         { text: string; swatch: string }
   /** Why the binding prints its fallback, null when it reads its field. */
   problem:       string | null
   isOpen:        boolean
   /** The database button's tooltip: "Image from data" or "Color from data". */
   title:         string
   clearTitle:    string
   fallbackLabel: string
   /** The field's source tag and reset arrow sit beside the fallback's label, since they are about the fallback. */
   tagsFallback?: boolean
   /** The line under the fallback, saying when it prints. */
   fallbackHelp?: string
   onOpen:        (button: HTMLButtonElement) => void
   onClear:       () => void
}

interface TypstInspectorFieldProps {
   label:    string
   children: ReactNode
   /** A line under the control saying what the choice does. */
   help?:    string
   /** Present while the value is off its default: the label turns full contrast and gets a reset arrow. */
   reset?:   FieldReset | null
   /** Marks a value set here with a dot before the label. */
   isMarked?: boolean
   /** A short note before the reset arrow, saying whose value this is. */
   ownTag?:  string
   /** Content at the end of the label row (an action on the field). */
   trailing?: ReactNode
   /** The property can read its value from the data: a database button ends the label row. */
   binding?: FieldBinding
}

/** A muted line under a bound field's chip, after the color it names. */
function BoundLine({ text, swatch, ...marks }: { text: string; swatch: string | null; 'data-bound-value'?: ''; 'data-bound-note'?: '' }) {
   return (
      <span {...marks} className="flex items-center gap-1.5 text-[11.5px] leading-snug text-muted">
         {swatch !== null && <span data-bound-swatch="" className="size-2.5 shrink-0 rounded-[3px] shadow-[inset_0_0_0_1px_rgba(0,0,0,0.18)]" style={{ background: swatch }} />}
         <span className="min-w-0 break-words">{text}</span>
      </span>
   )
}

// #############
// # COMPONENT #
// #############

/** One field of a Typst Block panel: its label over its control, and an optional help line. */
export function TypstInspectorField({ label, children, help, reset, isMarked, ownTag, trailing, binding }: TypstInspectorFieldProps) {
   const { t } = useLang()
   const resetTitle = reset == null ? '' : t.typstFieldResetTo.replace('{value}', () => reset.to)
   const isBound = binding?.chip != null
   const tagsFallback = isBound && binding.tagsFallback === true
   const pushesEnd = tagsFallback ? ownTag === undefined : reset == null && trailing === undefined
   const tags = (
      <>
         {reset != null && (
            <button
               type="button"
               data-field-reset=""
               title={resetTitle}
               aria-label={`${label}: ${resetTitle}`}
               onClick={reset.onReset}
               className={clsx(
                  'inline-flex h-[18px] w-[18px] shrink-0 cursor-pointer items-center justify-center rounded border-0 bg-transparent text-muted transition-colors hover:bg-hover hover:text-text',
                  (ownTag === undefined || tagsFallback) && 'ml-auto',
               )}
            >
               <RotateCcw size={12} />
            </button>
         )}
         {trailing !== undefined && <span className={clsx('flex shrink-0 items-center', reset == null && 'ml-auto')}>{trailing}</span>}
      </>
   )
   return (
      <div className="flex min-w-0 flex-1 flex-col gap-1" data-bound={isBound ? '' : undefined}>
         <div className="flex min-h-4 items-center gap-1">
            {isMarked === true && <SetDot />}
            <span data-field-label="" className={clsx('min-w-0 truncate text-[11.5px] leading-4 font-medium', reset == null ? 'text-muted' : 'text-text')}>{label}</span>
            {ownTag !== undefined && <span data-style-own="" className="ml-auto shrink-0 text-[10.5px] leading-4 text-accent-text">{ownTag}</span>}
            {!tagsFallback && tags}
            {binding !== undefined && (
               <button
                  type="button"
                  data-field-data=""
                  title={binding.title}
                  aria-label={`${label}: ${binding.title}`}
                  aria-pressed={isBound}
                  onClick={event => binding.onOpen(event.currentTarget)}
                  className={clsx(
                     'inline-flex h-[18px] w-[18px] shrink-0 cursor-pointer items-center justify-center rounded border-0 transition-colors',
                     pushesEnd && 'ml-auto',
                     isBound || binding.isOpen ? 'bg-data/20 text-data' : 'bg-transparent text-faint hover:bg-hover hover:text-data',
                  )}
               >
                  <Database size={12} />
               </button>
            )}
         </div>
         {binding?.chip != null ? (
            <>
               <div data-bound-row="" className="flex min-h-7 items-center gap-1.5 rounded-md border border-data/40 bg-data/6 py-0 pl-1.5 pr-1">
                  <DataTypeIcon type={binding.type} size={13} className="shrink-0 text-data" />
                  <span data-bound-chip="" className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-data">{binding.chip}</span>
                  <button
                     type="button"
                     data-bound-clear=""
                     title={binding.clearTitle}
                     aria-label={`${label}: ${binding.clearTitle}`}
                     onClick={binding.onClear}
                     className="inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded border-0 bg-transparent text-muted transition-colors hover:bg-hover hover:text-text"
                  >
                     <X size={13} />
                  </button>
               </div>
               {binding.value !== null && (binding.value.isUnusable ? (
                  <span data-bound-unusable="" className="flex gap-[5px] text-[11px] leading-snug text-yellow">
                     <TriangleAlert size={12} className="mt-px shrink-0" /><span className="min-w-0 break-words">{binding.value.text}</span>
                  </span>
               ) : (
                  <BoundLine text={binding.value.text} swatch={binding.value.swatch} data-bound-value="" />
               ))}
               {binding.note !== undefined && <BoundLine text={binding.note.text} swatch={binding.note.swatch} data-bound-note="" />}
               {binding.problem !== null && <span data-bound-problem="" className="text-[11px] leading-snug text-yellow">{binding.problem}</span>}
               <div data-fallback="" className="flex flex-col gap-1 pt-0.5">
                  <div className="flex min-h-4 items-center gap-1">
                     <span className="min-w-0 truncate text-[11px] leading-4 font-medium text-muted">{binding.fallbackLabel}</span>
                     {tagsFallback && tags}
                  </div>
                  {children}
               </div>
               {(binding.fallbackHelp ?? help) !== undefined && <span className="text-[11px] leading-snug text-muted">{binding.fallbackHelp ?? help}</span>}
            </>
         ) : (
            <>
               {children}
               {help !== undefined && <span className="text-[11px] leading-snug text-muted">{help}</span>}
            </>
         )}
      </div>
   )
}

/*
 * One field of a style: its label over its control. A value the style sets has a dot, a full contrast label and an
 * arrow back; one it follows is drawn dashed and names where it comes from.
 */

// -- React Imports --
import type { ReactNode } from 'react'

// -- Icon Imports --
import { CornerDownRight, RotateCcw } from 'lucide-react'

// -- Context / Lib Imports --
import { useLang } from '../../contexts/LangContext'
import { sourceName } from './styleLabels'

// -- Component Imports --
import { Checkbox } from '../../atoms/Checkbox'
import { SetDot } from '../../atoms/SetDot'
import { TypstInspectorField } from '../../molecules/TypstInspectorField'

// -- Type Imports --
import type { ResolvedField, StyleSource } from '../../lib/typst/styles/resolve'
import type { FieldBinding } from '../../molecules/TypstInspectorField'
import type { EditedField } from './styleEdits'

export function SourceTag({ source, followedName }: { source: StyleSource; followedName?: string }) {
   const { t } = useLang()
   const name = followedName ?? sourceName(t, source)
   return (
      <span data-style-source="" className="inline-flex shrink-0 items-center gap-[3px] text-[11px] leading-4 text-muted" title={t.typstStyleFollows.replace('{source}', name)}>
         <CornerDownRight size={11} className="text-faint" />
         {name}
      </span>
   )
}

interface StyleFieldProps<Value> {
   label:     string
   field:     EditedField<Value>
   /** A value as the reset arrow names it. */
   valueText: (value: Value) => string
   /** The control names the source itself. */
   namesSource?: boolean
   /** Says at the end of the label row that a value set here is one object's own. */
   setTag?:   string
   /** The value can be read from the data, the control then holding its fallback: read, only a tagged field is marked as
    *  set, whether its fallback is or not. */
   binding?:  FieldBinding
   /** No arrow back beside the fallback of a value read from the data. */
   keepsFallback?: boolean
   children:  ReactNode
}

export function StyleField<Value>({ label, field, valueText, namesSource, setTag, binding, keepsFallback, children }: StyleFieldProps<Value>) {
   const { t } = useLang()
   const isSet = field.shown.source === 'set'
   const isBound = binding !== undefined && binding.chip !== null
   const isMarked = isBound ? setTag !== undefined : isSet
   const resetTo = `${valueText(field.follows.value)}, ${field.followedName ?? sourceName(t, field.follows.source)}`
   return (
      <div className="style-field" data-style-field={field.name} data-follows={isSet ? undefined : ''}>
         <TypstInspectorField
            label={label}
            isMarked={isMarked}
            reset={isSet && !(isBound && keepsFallback === true) ? { to: resetTo, onReset: field.reset } : null}
            ownTag={isMarked ? setTag : undefined}
            trailing={isSet || namesSource === true ? undefined : <SourceTag source={field.shown.source} followedName={field.followedName} />}
            binding={binding}
         >
            {children}
         </TypstInspectorField>
      </div>
   )
}

/** A yes or no field: the checkbox with its label, on one line. */
export function StyleCheckField({ label, field, disabled, isPlain }: {
   label: string
   field: EditedField<boolean>
   disabled?: boolean
   /** A followed value is drawn as any checkbox and names no source. */
   isPlain?: boolean
}) {
   const { t } = useLang()
   const isSet = field.shown.source === 'set'
   const resetTitle = t.typstFieldResetTo.replace('{value}', sourceName(t, field.follows.source))
   return (
      <div className="style-field relative flex min-h-[18px] items-center gap-1.5" data-style-field={field.name} data-follows={isSet || isPlain === true ? undefined : ''}>
         {isSet && <SetDot className="absolute top-1/2 -left-[9px] -mt-[3px]" />}
         <Checkbox checked={field.shown.value} onChange={field.set} disabled={disabled} label={label} className={`text-xs ${isSet ? 'text-text' : 'text-muted'}`} />
         <span className="ml-auto flex shrink-0 items-center">
            {isSet ? (
               <button
                  type="button"
                  data-field-reset=""
                  title={resetTitle}
                  aria-label={`${label}: ${resetTitle}`}
                  onClick={field.reset}
                  className="inline-flex h-[18px] w-[18px] cursor-pointer items-center justify-center rounded border-0 bg-transparent text-muted transition-colors hover:bg-hover hover:text-text"
               >
                  <RotateCcw size={12} />
               </button>
            ) : isPlain === true ? null : <SourceTag source={field.shown.source} />}
         </span>
      </div>
   )
}

/** The words of a followed value's source, for a control that shows them inside itself. */
export function InsideSource({ field, followedName }: { field: ResolvedField<unknown>; followedName?: string }) {
   const { t } = useLang()
   if (field.source === 'set') return null
   const name = followedName ?? sourceName(t, field.source)
   return <span data-style-source="" className="mr-[5px] min-w-0 truncate text-[11px] leading-4 text-muted" title={t.typstStyleFollows.replace('{source}', name)}>{name}</span>
}

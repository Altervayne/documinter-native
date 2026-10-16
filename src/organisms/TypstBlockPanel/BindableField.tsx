/*
 * A Block panel field whose property can read its value from the data: the field with a database button ending its
 * label row, the field picker the button opens, and once a field is picked, the chip, what this copy reads and the
 * unbind cross over the field's own control, kept as the fallback. Binding and unbinding are one undo step each and
 * never touch the stored value. The picker lists only the fields of the property's type that can be read where it is
 * printed ("This item" or "This row" first), and ends with a row that makes a new field of that type and picks it
 * in the same step. A menu's Image from data... or Color from data... asks for the picker through `bindRequest`.
 */

// -- React Imports --
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'

// -- Context / Hook Imports --
import { useFieldChips } from '../../contexts/FieldChipContext'
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { useRuleFieldChoices } from '../../hooks/useRuleFieldChoices'

// -- Lib Imports --
import { todayIso } from '../../lib/today'
import { hexColorOf } from '../../lib/typst/model/dataValues'
import { withNewValueField } from '../../lib/typst/model/pressFieldSeeding'
import { bindingPathOf, bindingPathProblem, bindingProblem, bindingScopeArrays, clearPropertyBinding, setPropertyBinding } from '../../lib/typst/model/propertyBindings'
import { propertyFieldType } from '../../lib/typst/model/propertyFrom'
import { TYPST_STRUCTURE_UNDO_KIND, typstBindingUndoKind } from '../../lib/typst/model/undoKinds'
import { boundValueLine } from '../../lib/typst/press/boundValue'
import { fieldScopeKindAt } from '../../lib/typst/press/fieldPicker'

// -- Component Imports --
import { RuleFieldPicker } from '../../molecules/RuleFieldPicker'
import { TypstInspectorField } from '../../molecules/TypstInspectorField'

// -- Type Imports --
import type { FieldReset } from '../../molecules/TypstInspectorField'
import type { BindingProblem, BindingTarget } from '../../lib/typst/model/propertyBindings'
import type { DataPath, OperationResult, TypstDocument } from '../../lib/typst/model/types'
import type { RuleFieldEntry } from '../../lib/typst/rules/ruleFieldEntries'

// #############
// # CONSTANTS #
// #############

// The picker's width in the rule picker, and the gap kept between it and the panel it opens beside.
const PICKER_WIDTH = 300
const PICKER_GAP = 8

// ###########
// # HELPERS #
// ###########

/** Where the picker opens: beside the dock group holding the button (on the side with room, over the canvas), level
 *  with the button; under the button itself when no dock holds it. */
function anchorBeside(button: HTMLElement): DOMRect {
   const rect = button.getBoundingClientRect()
   const group = button.closest('[data-dock-group]')?.getBoundingClientRect()
   if (group === undefined) return rect
   const opensLeft = group.left > window.innerWidth / 2
   return new DOMRect(opensLeft ? group.left - PICKER_WIDTH - PICKER_GAP : group.right + PICKER_GAP, rect.top, 0, rect.height)
}

function sameTarget(first: BindingTarget, second: BindingTarget): boolean {
   return first.nodeId === second.nodeId && first.property === second.property && first.cellId === second.cellId
}

// #############
// # COMPONENT #
// #############

interface BindableFieldProps {
   target:         BindingTarget
   label:          string
   /** The field's own control: its value prints when the data gives nothing usable. Given the path the property
    *  reads (null while it reads nothing) when a function. */
   children:       ReactNode | ((path: DataPath | null) => ReactNode)
   reset?:         FieldReset | null
   /** The line under the control while the property reads nothing. */
   help?:          string
   /** The line under the fallback while it reads a field, given that field's path. */
   fallbackHelp?:  (path: DataPath) => string
   /** What the control is called once bound; "Fallback image" or "Fallback color" by default. */
   fallbackLabel?: string
}

export function BindableField({ target, label, children, reset, help, fallbackHelp, fallbackLabel }: BindableFieldProps) {
   const { t, lang } = useLang()
   const editing = useTypstEditing()
   const chips = useFieldChips()
   const { document } = editing
   const wrapper = useRef<HTMLDivElement>(null)
   const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null)
   const type = propertyFieldType(target.property)
   const path = bindingPathOf(document, target) ?? null
   const problem = path === null ? null : bindingProblem(document, { ...target, path })

   // A menu asked for this picker: opened once the field shows, a frame later, then the request is spent.
   const request = editing.bindRequest
   const isRequested = request !== null && request !== undefined && sameTarget(request, target)
   const { requestBind } = editing
   useEffect(() => {
      if (!isRequested) return
      const frame = requestAnimationFrame(() => {
         const button = wrapper.current?.querySelector('[data-field-data]')
         if (button instanceof HTMLElement) setAnchorRect(anchorBeside(button))
         requestBind(null)
      })
      return () => cancelAnimationFrame(frame)
   }, [isRequested, requestBind])

   function commitBinding(operation: (current: TypstDocument) => OperationResult): void {
      editing.commit(typstBindingUndoKind(target.nodeId, target.property, target.cellId), operation, { coalesce: false })
   }

   function bindTo(chosen: DataPath): void {
      setAnchorRect(null)
      commitBinding(current => setPropertyBinding(current, target, chosen))
   }

   function bindToNewField(scope: DataPath | null): void {
      setAnchorRect(null)
      const options = { today: todayIso(), firstSample: { id: crypto.randomUUID(), name: t.typstDataDefaultSample }, language: lang }
      editing.commit(
         TYPST_STRUCTURE_UNDO_KIND,
         current => withNewValueField(current, scope, type, options, (next, created) => setPropertyBinding(next, target, created)),
         { coalesce: false },
      )
   }

   const problemText = (found: BindingProblem, shownPath: DataPath): string => {
      if (found === 'undeclaredPath') return t.typstBindingUndeclared.replace('{path}', () => shownPath)
      if (found === 'outOfScope') return t.typstBindingOutOfScope.replace('{path}', () => shownPath)
      return t.typstBindingWrongType.replace('{path}', () => shownPath).replace('{type}', () => (type === 'color' ? t.typstTypeColor : t.typstTypeImage))
   }

   const chipView = path === null ? null : chips?.chipView(path)
   const defaultHelp = (shown: DataPath): string => (type === 'image' ? t.typstFallbackImageHelp : t.typstFallbackColorHelp).replace('{field}', () => shown)
   const title = type === 'image' ? t.typstImageFromData : t.typstColorFromData

   return (
      <div ref={wrapper} className="contents" data-bindable={target.property}>
         <TypstInspectorField
            label={label}
            reset={reset}
            help={help}
            binding={{
               type,
               chip:          path === null ? null : chipView === null || chipView === undefined ? path : `${chipView.prefix}${chipView.name}`,
               valueLine:     path === null ? null : boundValueLine(document, target.nodeId, path, type, editing.selectedCopy ?? null, t),
               problem:       path === null || problem === null ? null : problemText(problem, path),
               isOpen:        anchorRect !== null,
               title,
               clearTitle:    t.typstStopFromData,
               fallbackLabel: fallbackLabel ?? (type === 'image' ? t.typstFallbackImage : t.typstFallbackColor),
               fallbackHelp:  path === null ? undefined : (fallbackHelp ?? defaultHelp)(path),
               onOpen:        button => setAnchorRect(current => (current === null ? anchorBeside(button) : null)),
               onClear:       () => commitBinding(current => clearPropertyBinding(current, target)),
            }}
         >
            {typeof children === 'function' ? children(path) : children}
         </TypstInspectorField>
         {anchorRect !== null && (
            <BindingPicker
               target={target}
               anchorRect={anchorRect}
               title={title}
               onPick={bindTo}
               onNew={bindToNewField}
               onCancel={() => setAnchorRect(null)}
            />
         )}
      </div>
   )
}

// ##########
// # PICKER #
// ##########

interface BindingPickerProps {
   target:     BindingTarget
   anchorRect: DOMRect
   title:      string
   onPick:     (path: DataPath) => void
   onNew:      (scope: DataPath | null) => void
   onCancel:   () => void
}

/** The fields of the property's type the binding can read where it is printed, the item's own first. */
function BindingPicker({ target, anchorRect, title, onPick, onNew, onCancel }: BindingPickerProps) {
   const { t } = useLang()
   const { document } = useTypstEditing()
   const type = propertyFieldType(target.property)
   const arrays = bindingScopeArrays(document, target)
   const scope = arrays.find(array => array !== null) ?? null
   const fields = document.press?.fields ?? []
   const choices = useRuleFieldChoices({ array: scope, numbered: false }, { onlyType: type })
   const entriesFor = (query: string): RuleFieldEntry[] => choices.entriesFor(query)
      .filter(entry => !entry.isRowNumber && entry.builtIn === undefined && bindingPathProblem(fields, entry.path, target.property, arrays) === null)
   const rowLabel = fieldScopeKindAt(document, target.nodeId) === 'item' ? t.typstPickerThisItem : t.typstFieldPickerThisRow
   return (
      <RuleFieldPicker
         anchorRect={anchorRect}
         entriesFor={entriesFor}
         valueOf={choices.valueOf}
         swatchOf={type === 'color' ? entry => hexColorOf(choices.valueOf(entry)) : undefined}
         rowLabel={rowLabel}
         newEntry={{ label: type === 'color' ? t.typstNewColorField : t.typstNewImageField, onChoose: () => onNew(scope) }}
         footer={type === 'color' ? t.typstPickerColorOnly : t.typstPickerImageOnly}
         ariaLabel={title}
         keepsOpenOn="[data-field-data]"
         onPick={onPick}
         onCancel={onCancel}
      />
   )
}

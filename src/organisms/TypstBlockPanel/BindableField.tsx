/*
 * A field whose property can read its value from the data: the field with a database button ending its
 * label row, the field picker the button opens, and once a field is picked, the chip, what this copy reads and the
 * unbind cross over the field's own control, kept as the fallback. Binding and unbinding are one undo step each and
 * never touch the stored value. The picker lists only the fields of the property's type that can be read where it is
 * printed ("This item" or "This row" first), and ends with a row that makes a new field of that type and picks it
 * in the same step. A menu's Image from data... or Color from data... asks for the picker through `bindRequest`. The
 * Block panel's fields read the document (BindableField); BindingHost takes what it reads as given, for the accent,
 * whose panel never renders with the document.
 */

// -- React Imports --
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'

// -- Context / Hook Imports --
import { useFieldChips } from '../../contexts/FieldChipContext'
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing, useTypstEditingActions } from '../../contexts/TypstEditingContext'
import { useRuleFieldChoices } from '../../hooks/useRuleFieldChoices'

// -- Lib Imports --
import { todayIso } from '../../lib/today'
import { itemPathOf } from '../../lib/typst/model/dataPath'
import { hexColorOf } from '../../lib/typst/model/dataValues'
import { withNewValueField } from '../../lib/typst/model/pressFieldSeeding'
import { bindingPathOf, bindingPathProblem, bindingProblem, bindingScopeArrays, clearPropertyBinding, setPropertyBinding } from '../../lib/typst/model/propertyBindings'
import { propertyFieldType } from '../../lib/typst/model/propertyFrom'
import { TYPST_STRUCTURE_UNDO_KIND, typstBindingUndoKind } from '../../lib/typst/model/undoKinds'
import { boundValueOf, ruleTextColor } from '../../lib/typst/press/boundValue'
import { fieldScopeKindAt } from '../../lib/typst/press/fieldPicker'

// -- Component Imports --
import { RuleFieldPicker } from '../../molecules/RuleFieldPicker'
import { TypstInspectorField } from '../../molecules/TypstInspectorField'

// -- Type Imports --
import type { FieldBinding, FieldReset } from '../../molecules/TypstInspectorField'
import type { CopyTrail } from '../../lib/typst/copyRegions'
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

/** The cell or the row range a target names inside its node. */
function holderOf(target: BindingTarget): string | number | undefined {
   return target.nodeId === null ? undefined : target.cellId ?? target.row
}

function sameTarget(first: BindingTarget, second: BindingTarget): boolean {
   return first.nodeId === second.nodeId && first.property === second.property && holderOf(first) === holderOf(second)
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
   return (
      <BlockBinding target={target} fallbackHelp={fallbackHelp} fallbackLabel={fallbackLabel}>
         {(binding, path) => (
            <TypstInspectorField label={label} reset={reset} help={help} binding={binding}>
               {typeof children === 'function' ? children(path) : children}
            </TypstInspectorField>
         )}
      </BlockBinding>
   )
}

type BlockBindingProps = Omit<BindingHostProps, 'document' | 'copy' | 'request'>

/** The binding of a property of the selected block, read in the copy picked on the page. */
export function BlockBinding(props: BlockBindingProps) {
   const { document, selectedCopy, bindRequest } = useTypstEditing()
   return <BindingHost {...props} document={document} copy={selectedCopy ?? null} request={bindRequest ?? null} />
}

interface BindingHostProps {
   target:         BindingTarget
   /** What the binding is read in: the document, or as much of it as the target reads. */
   document:       TypstDocument
   copy:           CopyTrail | null
   /** The property a menu asked the picker for. */
   request:        BindingTarget | null
   fallbackHelp?:  (path: DataPath) => string
   fallbackLabel?: string
   tagsFallback?:  boolean
   /** The field showing the binding, given the path it reads (null while it reads nothing). */
   children:       (binding: FieldBinding, path: DataPath | null) => ReactNode
}

export function BindingHost({ target, document, copy, request, fallbackHelp, fallbackLabel, tagsFallback, children }: BindingHostProps) {
   const { t, lang } = useLang()
   const { commit, requestBind } = useTypstEditingActions()
   const chips = useFieldChips()
   const wrapper = useRef<HTMLDivElement>(null)
   const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null)
   const type = propertyFieldType(target.property)
   const path = bindingPathOf(document, target) ?? null
   const problem = path === null ? null
      : target.nodeId === null ? bindingPathProblem(document.press?.fields ?? [], path, target.property, [null])
      : bindingProblem(document, { ...target, path })

   // A menu asked for this picker: opened once the field shows, a frame later, then the request is spent.
   const isRequested = request !== null && sameTarget(request, target)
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
      commit(typstBindingUndoKind(target.nodeId ?? 'styles', target.property, holderOf(target)), operation, { coalesce: false })
   }

   function bindTo(chosen: DataPath): void {
      setAnchorRect(null)
      commitBinding(current => setPropertyBinding(current, target, chosen))
   }

   function bindToNewField(scope: DataPath | null): void {
      setAnchorRect(null)
      const options = { today: todayIso(), firstSample: { id: crypto.randomUUID(), name: t.typstDataDefaultSample }, language: lang }
      commit(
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
   const chipName = chipView === null || chipView === undefined ? path : `${chipView.prefix}${chipView.name}`
   const isOfRow = path !== null && itemPathOf(path) !== null && target.nodeId !== null && target.row !== undefined
   const defaultHelp = (shown: DataPath): string => (type === 'image' ? t.typstFallbackImageHelp : t.typstFallbackColorHelp).replace('{field}', () => shown)
   const title = type === 'image' ? t.typstImageFromData : t.typstColorFromData
   const value = path === null ? null : boundValueOf(document, target, path, copy, t)
   const ruleColor = path === null || target.nodeId === null || target.property !== 'color' ? null : ruleTextColor(document, target.nodeId, target.row, copy)
   const binding: FieldBinding = {
      type,
      chip:          isOfRow ? `${t.typstFieldPickerThisRow} . ${chipName}` : chipName,
      // A binding that cannot read its field says why, which its value would only repeat.
      value:         value?.isUnusable === true && problem !== null ? null : value,
      problem:       path === null || problem === null ? null : problemText(problem, path),
      isOpen:        anchorRect !== null,
      title,
      clearTitle:    t.typstStopFromData,
      fallbackLabel: fallbackLabel ?? (type === 'image' ? t.typstFallbackImage : t.typstFallbackColor),
      tagsFallback,
      fallbackHelp:  path === null ? undefined : (fallbackHelp ?? defaultHelp)(path),
      onOpen:        button => setAnchorRect(current => (current === null ? anchorBeside(button) : null)),
      onClear:       () => commitBinding(current => clearPropertyBinding(current, target)),
      ...(ruleColor === null ? {} : { note: { text: t.typstBoundRuleWins.replace('{color}', ruleColor), swatch: ruleColor } }),
   }

   return (
      <div ref={wrapper} className="contents" data-bindable={target.property}>
         {children(binding, path)}
         {anchorRect !== null && (
            <BindingPicker
               target={target}
               document={document}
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
   document:   TypstDocument
   anchorRect: DOMRect
   title:      string
   onPick:     (path: DataPath) => void
   onNew:      (scope: DataPath | null) => void
   onCancel:   () => void
}

/** The fields of the property's type the binding can read where it is printed, the item's own first. */
function BindingPicker({ target, document, anchorRect, title, onPick, onNew, onCancel }: BindingPickerProps) {
   const { t } = useLang()
   const type = propertyFieldType(target.property)
   const arrays = bindingScopeArrays(document, target)
   const scope = arrays.find(array => array !== null) ?? null
   const fields = document.press?.fields ?? []
   const choices = useRuleFieldChoices({ array: scope, numbered: false }, { onlyType: type })
   const entriesFor = (query: string): RuleFieldEntry[] => choices.entriesFor(query)
      .filter(entry => !entry.isRowNumber && entry.builtIn === undefined && bindingPathProblem(fields, entry.path, target.property, arrays) === null)
   const rowLabel = target.nodeId !== null && fieldScopeKindAt(document, target.nodeId) === 'item' ? t.typstPickerThisItem : t.typstFieldPickerThisRow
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

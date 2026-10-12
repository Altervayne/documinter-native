/*
 * The Fill-in slot section of a text block in the Block panel, at its top: the box that makes the block a slot and
 * back, then, hanging from it and ruled in the template hue, what the slot is: a help line, its label (its name in
 * Structure), its placeholder (the page shows the label while it is empty) and its overflow rule while the block sits
 * in a fixed-size placed frame, the only place the rule does anything. The block's own fields follow it. Turning the
 * setting on or off is one undo step: on keeps the text and starts the label from the block's name, focused and
 * selected; off keeps the text and the formatting and drops the rest of the setting. In a placed item it holds alone,
 * the item's name carries across: on, the item's label becomes the slot's; off, the slot's label names the item. The
 * label and the placeholder commit on leaving their field.
 */

// -- Icon Imports --
import { Minimize2, Scissors, TextCursorInput, TriangleAlert } from 'lucide-react'

// -- Type Imports --
import type { BlockNode, SlotOverflow, SlotSetting } from '../lib/typst/model/types'
import type { T } from '../lib/i18n'

// -- Lib / Context / Hook Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { nodeDisplayName } from '../lib/typst/blockKinds'
import { setSlotKeepingName } from '../lib/typst/model/placedName'
import { slotFrameOf } from '../lib/typst/model/slotSetting'
import { typstPropertyUndoKind } from '../lib/typst/model/undoKinds'

// -- Component Imports --
import { Checkbox } from '../atoms/Checkbox'
import { SegmentedIconToggle } from '../atoms/SegmentedIconToggle'
import { TypstInspectorField } from '../molecules/TypstInspectorField'

// #############
// # CONSTANTS #
// #############

// Shrink's smallest size; the emitted helper stops there.
const SHRINK_FLOOR_PT = 8

// A new label is the block's name as Structure shows it, cut to this length.
const LABEL_LENGTH = 60

const INPUT_CLASS = 'w-full rounded-md border border-border bg-control px-2 py-1 text-xs text-text outline-none focus:border-accent-fill/60'

// #############
// # COMPONENT #
// #############

interface TypstSlotFieldsProps {
   /** A text block: a paragraph, a heading or a callout. */
   leaf: BlockNode
}

export function TypstSlotFields({ leaf }: TypstSlotFieldsProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const slot = leaf.slot
   const frame = slotFrameOf(editing.document, leaf.id)
   const commitSlot = (next: SlotSetting | null, property: string): void => {
      editing.commit(typstPropertyUndoKind(leaf.id, property), document => setSlotKeepingName(document, leaf.id, next), { coalesce: false })
   }
   const toggle = (checked: boolean): void => {
      if (!checked) {
         commitSlot(null, 'slot')
         return
      }
      // In a frame of a set height the rule starts at Warn, which never changes what prints.
      const fresh: SlotSetting = { label: nodeDisplayName(leaf, t, LABEL_LENGTH), placeholder: '', ...frame === null ? {} : { overflow: 'warn' as const } }
      commitSlot(fresh, 'slot')
      editing.focusSlotLabel(leaf.id)
   }
   // A slot just made takes the focus on its label, its text selected, once.
   const focusLabel = (input: HTMLInputElement | null): void => {
      if (input === null || editing.slotLabelFocus !== leaf.id) return
      input.focus()
      input.select()
      editing.focusSlotLabel(null)
   }

   return (
      <div className="flex flex-col gap-2" data-slot-fields={leaf.id}>
         <Checkbox
            checked={slot !== undefined}
            onChange={toggle}
            title={slot === undefined ? t.typstSlotToggleHint : undefined}
            label={<span className="inline-flex items-center gap-1.5"><TextCursorInput size={13} className="text-template" />{t.typstSlotSection}</span>}
            className="text-xs font-medium text-text"
         />

         {slot !== undefined && (
            <div className="flex flex-col gap-3 border-l-2 border-template pl-3">
               <span className="text-[0.68rem] leading-snug text-muted">{t.typstSlotSectionHelp}</span>

               <TypstInspectorField label={t.typstSlotLabel} help={t.typstSlotLabelHelp}>
                  <input
                     key={`${leaf.id}:${slot.label}`}
                     ref={focusLabel}
                     type="text"
                     defaultValue={slot.label}
                     aria-label={t.typstSlotLabel}
                     onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }}
                     onBlur={event => {
                        const label = event.currentTarget.value.trim()
                        if (label !== '' && label !== slot.label) commitSlot({ ...slot, label }, 'slotLabel')
                     }}
                     className={INPUT_CLASS}
                  />
               </TypstInspectorField>

               <TypstInspectorField label={t.typstSlotPlaceholder} help={t.typstSlotPlaceholderHelp}>
                  <input
                     key={`${leaf.id}:${slot.placeholder}`}
                     type="text"
                     defaultValue={slot.placeholder}
                     placeholder={slot.label}
                     aria-label={t.typstSlotPlaceholder}
                     onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }}
                     onBlur={event => {
                        const placeholder = event.currentTarget.value
                        if (placeholder !== slot.placeholder) commitSlot({ ...slot, placeholder }, 'slotPlaceholder')
                     }}
                     className={INPUT_CLASS}
                  />
               </TypstInspectorField>

               {frame !== null && (
                  <TypstInspectorField label={t.typstSlotOverflow} help={overflowHelp(slot.overflow, t)}>
                     <SegmentedIconToggle<SlotOverflow>
                        options={[
                           { value: 'shrink', label: t.typstSlotShrink, icon: <Minimize2 size={13} /> },
                           { value: 'clip',   label: t.typstSlotClip,   icon: <Scissors size={13} /> },
                           { value: 'warn',   label: t.typstSlotWarn,   icon: <TriangleAlert size={13} /> },
                        ]}
                        value={slot.overflow ?? 'warn'}
                        onChange={overflow => commitSlot({ ...slot, overflow }, 'slotOverflow')}
                        ariaLabel={t.typstSlotOverflow}
                     />
                  </TypstInspectorField>
               )}
               {frame !== null && slot.overflow === 'shrink' && (
                  <TypstInspectorField label={t.typstSlotSmallestSize}>
                     <span className="py-1 text-xs text-muted">{`${SHRINK_FLOOR_PT} pt`}</span>
                  </TypstInspectorField>
               )}
            </div>
         )}
      </div>
   )
}

// ###########
// # HELPERS #
// ###########

function overflowHelp(overflow: SlotOverflow | undefined, t: T): string {
   switch (overflow) {
      case 'shrink': return t.typstSlotShrinkHelp
      case 'clip':   return t.typstSlotClipHelp
      default:       return t.typstSlotWarnHelp
   }
}

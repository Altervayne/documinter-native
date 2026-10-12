/*
 * The Fill-in slot section of a text block in the Block panel, while the block is a slot (the section's plus and
 * minus turn the setting on and off; its label is the name in the panel header): a help line, its placeholder (the
 * page shows the label while it is empty), and its overflow rule while the block sits in a fixed-size placed frame,
 * the only place the rule does anything. The placeholder commits on leaving its field; each change is one undo step.
 */

// -- Icon Imports --
import { Minimize2, Scissors, TriangleAlert } from 'lucide-react'

// -- Type Imports --
import type { BlockNode, SlotOverflow, SlotSetting } from '../lib/typst/model/types'
import type { T } from '../lib/i18n'

// -- Lib / Context / Hook Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { setSlotKeepingName } from '../lib/typst/model/placedName'
import { slotFrameOf } from '../lib/typst/model/slotSetting'
import { typstPropertyUndoKind } from '../lib/typst/model/undoKinds'

// -- Component Imports --
import { SegmentedIconToggle } from '../atoms/SegmentedIconToggle'
import { TypstInspectorField } from '../molecules/TypstInspectorField'
import { PANEL_INPUT_CLASS } from '../molecules/typstPanelClasses'

// #############
// # CONSTANTS #
// #############

// Shrink's smallest size; the emitted helper stops there.
const SHRINK_FLOOR_PT = 8

// #############
// # COMPONENT #
// #############

interface TypstSlotFieldsProps {
   /** A text block set as a slot: a paragraph, a heading or a callout. */
   leaf: BlockNode
}

export function TypstSlotFields({ leaf }: TypstSlotFieldsProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const slot = leaf.slot
   if (slot === undefined) return null
   const frame = slotFrameOf(editing.document, leaf.id)
   const commit = (next: SlotSetting, property: string): void => {
      editing.commit(typstPropertyUndoKind(leaf.id, property), document => setSlotKeepingName(document, leaf.id, next), { coalesce: false })
   }

   return (
      <div className="flex flex-col gap-3" data-slot-fields={leaf.id}>
         <span className="text-[11.5px] leading-snug text-muted">{t.typstSlotSectionHelp}</span>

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
                  if (placeholder !== slot.placeholder) commit({ ...slot, placeholder }, 'slotPlaceholder')
               }}
               className={PANEL_INPUT_CLASS}
            />
         </TypstInspectorField>

         {frame !== null && (
            <TypstInspectorField
               label={t.typstSlotOverflow}
               help={overflowHelp(slot.overflow, t)}
               reset={slot.overflow === undefined ? null : {
                  to:      t.typstSlotWarn,
                  onReset: () => commit({ label: slot.label, placeholder: slot.placeholder }, 'slotOverflow'),
               }}
            >
               <SegmentedIconToggle<SlotOverflow>
                  options={[
                     { value: 'shrink', label: t.typstSlotShrink, icon: <Minimize2 size={13} /> },
                     { value: 'clip',   label: t.typstSlotClip,   icon: <Scissors size={13} /> },
                     { value: 'warn',   label: t.typstSlotWarn,   icon: <TriangleAlert size={13} /> },
                  ]}
                  value={slot.overflow ?? 'warn'}
                  onChange={overflow => commit({ ...slot, overflow }, 'slotOverflow')}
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

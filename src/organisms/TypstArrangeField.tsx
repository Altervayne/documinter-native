// -- Icon Imports --
import { ArrowDown, ArrowDownToLine, ArrowUp, ArrowUpToLine } from 'lucide-react'

// -- Type Imports --
import type { ReactNode } from 'react'
import type { NodeId } from '../lib/typst/model/types'
import type { StackStep } from '../lib/typst/model/placedStacking'

// -- Context / Hook Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { useTypstNodeCommands } from '../hooks/useTypstNodeCommands'

// -- Utils Imports --
import { ARRANGE_STEPS, arrangeLabel, canRestack } from '../lib/typst/arrangeMenuEntries'
import { shortcutText } from '../lib/shortcuts/shortcutText'

// -- Component Imports --
import { SegmentedIconToggle } from '../atoms/SegmentedIconToggle'
import { TypstInspectorField } from '../molecules/TypstInspectorField'

// #############
// # CONSTANTS #
// #############

const ICON_SIZE = 13

const STEP_ICONS: Record<StackStep, ReactNode> = {
   forward:  <ArrowUp size={ICON_SIZE} />,
   backward: <ArrowDown size={ICON_SIZE} />,
   front:    <ArrowUpToLine size={ICON_SIZE} />,
   back:     <ArrowDownToLine size={ICON_SIZE} />,
}

// #############
// # COMPONENT #
// #############

/** A page item's Order field: the four stacking actions of the Arrange menu as a row of icon buttons. They are
 *  actions, so nothing stays selected; a button is disabled at the end of the layer it heads for. */
export function TypstArrangeField({ itemId }: { itemId: NodeId }) {
   const { t } = useLang()
   const { document } = useTypstEditing()
   const commands = useTypstNodeCommands()
   const options = ARRANGE_STEPS.map(({ step, shortcut }) => ({
      value:    step,
      label:    arrangeLabel(step, t),
      title:    `${arrangeLabel(step, t)} (${shortcutText(shortcut, t)})`,
      icon:     STEP_ICONS[step],
      disabled: !canRestack(document, itemId, step),
   }))
   const help = t.typstArrangeOrderHelp
      .replace('{forward}', () => shortcutText('bringForward', t))
      .replace('{backward}', () => shortcutText('sendBackward', t))
   return (
      <TypstInspectorField label={t.typstArrangeOrder} help={help}>
         <div data-arrange="">
            <SegmentedIconToggle<StackStep | 'none'>
               options={options}
               value="none"
               onChange={value => { if (value !== 'none') commands.restack(itemId, value) }}
               ariaLabel={t.typstArrangeOrder}
               iconOnly
            />
         </div>
      </TypstInspectorField>
   )
}

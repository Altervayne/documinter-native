/*
 * Repeat for each item of, in the Data section of a node that can start repeating: the same choices as its context
 * menu (the arrays with New Array field..., a block wrapped in a Repeat, a grid row repeated in place, This block or
 * This row for a block in a grid cell), opened under the button. Absent where a repeat cannot start; the node's menu
 * says why.
 */

// -- React Imports --
import { useState } from 'react'

// -- Icon Imports --
import { Repeat } from 'lucide-react'

// -- Context / Hook Imports --
import { useFieldChips } from '../../contexts/FieldChipContext'
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { useRuleActions } from '../../hooks/useRuleActions'
import { useTypstRepeatCommands } from '../../hooks/useTypstRepeatCommands'

// -- Lib Imports --
import { startRepeatEntries } from '../../lib/typst/repeatMenuEntries'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { ContextMenu } from '../../molecules/ContextMenu'

// -- Type Imports --
import type { FlowNode } from '../../lib/typst/model/types'

export function RepeatStartField({ node }: { node: FlowNode }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const chips = useFieldChips()
   const commands = useTypstRepeatCommands()
   const rules = useRuleActions()
   const [menu, setMenu] = useState<DOMRect | null>(null)
   const anchorRect = menu ?? new DOMRect()
   const [entry] = startRepeatEntries({ t, document: editing.document, itemCount: array => chips?.itemCount(array) ?? 0, anchorRect, commands, rules }, node)
   if (entry === undefined || !('type' in entry) || entry.type !== 'submenu' || entry.disabled === true) return null
   return (
      <div>
         <Button variant="ghost" size="sm" onClick={event => setMenu(event.currentTarget.getBoundingClientRect())}>
            <Repeat size={13} />{t.typstRepeatForEach}
         </Button>
         {menu !== null && (
            <ContextMenu position={{ x: menu.left, y: menu.bottom + 4 }} entries={entry.entries} onClose={() => setMenu(null)} className="min-w-[250px]" />
         )}
      </div>
   )
}

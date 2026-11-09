// -- Icon Imports --
import { Heading } from 'lucide-react'

// -- Type Imports --
import type { NodeId } from '../lib/typst/model/types'
import type { OutlineEntry } from '../lib/typst/structureTree'

// -- Lib / Context Imports --
import { selectedIconClassName, selectedRowClassName } from '../lib/selectedRow'
import { buildOutline } from '../lib/typst/structureTree'
import { useLang } from '../contexts/LangContext'
import { useTypstDocument, useTypstEditingActions, useTypstTabState } from '../contexts/TypstEditingContext'

// #############
// # CONSTANTS #
// #############

// Each outline level steps in by this much.
const OUTLINE_INDENT_PX = 16

// #############
// # COMPONENT #
// #############

/** The Outline dock panel of a Typst document: its title and headings, nested by level. A click selects one
 *  and brings it into view on the page. */
export function TypstOutlinePanel() {
   const { t } = useLang()
   const document = useTypstDocument()
   const { selectedId } = useTypstTabState()
   const { reveal } = useTypstEditingActions()
   const outline = buildOutline(document)

   return (
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-2">
         {outline.length === 0 ? (
            <div className="px-2 py-5 text-center text-xs text-muted">{t.typstOutlineEmpty}</div>
         ) : outline.map(entry => (
            <OutlineRow key={entry.nodeId} entry={entry} isSelected={selectedId === entry.nodeId} onReveal={reveal} />
         ))}
      </div>
   )
}

// #########
// # PARTS #
// #########

interface OutlineRowProps {
   entry:      OutlineEntry
   isSelected: boolean
   onReveal:   (nodeId: NodeId) => void
}

function OutlineRow({ entry, isSelected, onReveal }: OutlineRowProps) {
   const { t } = useLang()
   return (
      <button
         type="button"
         onClick={() => onReveal(entry.nodeId)}
         className={`flex h-7 w-full shrink-0 items-center gap-1.5 rounded-md pr-1 text-left text-xs transition-colors cursor-pointer ${
            isSelected ? '' : 'text-muted hover:text-text'
         } ${selectedRowClassName(isSelected)}`}
         style={{ paddingLeft: 4 + (entry.level - 1) * OUTLINE_INDENT_PX }}
      >
         <Heading size={13} className={`shrink-0 ${selectedIconClassName(isSelected, 'text-faint')}`} />
         <span className={`min-w-0 flex-1 truncate ${entry.text === '' ? 'italic opacity-60' : ''}`}>
            {entry.text === '' ? t.typstCatalogHeading : entry.text}
         </span>
      </button>
   )
}

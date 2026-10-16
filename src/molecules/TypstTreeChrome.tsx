/*
 * The chrome over a table printing a tree, on one page, never printed (treeChrome.ts says what goes where): the ring
 * on the cell clicked and the dashed linked ring on the same cell of every other line, flashing once when an edit
 * lands; where a hidden row would have printed, a dashed hairline across the table and a pill at its right edge naming
 * the row; and the amber line where the indent stops growing, with its tag.
 */

// -- Icon Imports --
import { EyeOff, TriangleAlert } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

// -- Type Imports --
import type { PageTreeChrome, TreeBox } from '../lib/typst/press/treeChrome'

import './typstRepeatChrome.css'

interface TypstTreeChromeProps {
   scale:  number
   chrome: PageTreeChrome
   /** The linked rings' flash: a new serial plays it once, null keeps them still. */
   pulse:  number | null
}

// The hidden rows' pills sit this far right of the table's edge, in screen pixels.
const PILL_OFFSET_PX = 8

function boxStyle(box: TreeBox, scale: number) {
   return { left: box.x * scale, top: box.y * scale, width: box.width * scale, height: box.height * scale }
}

export function TypstTreeChrome({ scale, chrome, pulse }: TypstTreeChromeProps) {
   const { t } = useLang()
   const { picked, linked, hidden, cap } = chrome
   return (
      <>
         {linked.map(cell => (
            <div
               key={`linked-${cell.key}-${pulse ?? 0}`}
               data-tree-linked={cell.key}
               className={pulse === null ? 'repeat-linked-ring' : 'repeat-linked-ring is-pulse'}
               style={boxStyle(cell.box, scale)}
            />
         ))}
         {picked !== null && <div data-tree-cell-ring="" className="tree-cell-ring" style={boxStyle(picked, scale)} />}
         {hidden.map(mark => (
            <div key={mark.key} data-tree-hidden={mark.key}>
               <div className="tree-hidden-hairline" style={{ left: mark.x * scale, top: mark.y * scale, width: mark.width * scale }} />
               <div className="tree-hidden-pills" style={{ left: (mark.x + mark.width) * scale + PILL_OFFSET_PX, top: mark.y * scale }}>
                  {mark.rows.map((row, index) => (
                     <span
                        key={index}
                        data-tree-hidden-name=""
                        className="tree-hidden-pill"
                        title={(row.subItems === 0 ? t.typstTreeHiddenCueOne : t.typstTreeHiddenCue)
                           .replace('{name}', () => row.name)
                           .replace('{count}', () => String(row.subItems))}
                     >
                        <EyeOff size={11} className="shrink-0" />
                        <span className="tree-hidden-pill-text">{row.name}</span>
                     </span>
                  ))}
               </div>
            </div>
         ))}
         {cap !== null && (
            <>
               <div data-tree-cap="" className="tree-cap-line" style={{ left: cap.x * scale, top: cap.top * scale, height: (cap.bottom - cap.top) * scale }} />
               <div className="tree-cap-tag" style={{ left: cap.tagRight * scale - PILL_OFFSET_PX, top: cap.tagY * scale }}>
                  <TriangleAlert size={12} className="shrink-0" />{t.typstTreeCapCue.replace('{level}', () => String(cap.level))}
               </div>
            </>
         )}
      </>
   )
}

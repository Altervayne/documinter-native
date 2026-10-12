// -- Icon Imports --
import { LayoutTemplate, Ruler, TriangleAlert } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Hook Imports --
import { useLengthFormat } from '../../hooks/useLengthFormat'

// -- Lib Imports --
import { formatLength, formatSize } from '../../lib/lengthUnits'
import { paperTag } from '../../lib/typst/templateWords'

// -- Component Imports --
import { Button } from '../../atoms/Button'

// -- Type Imports --
import type { ReactNode } from 'react'
import type { TypstMarginsNote } from '../../lib/typst/newTypstChoice'

interface TypstMarginsLineProps {
   note:           TypstMarginsNote
   /** Scales a template's margins to a paper it was not made for. */
   onScaleMargins: () => void
}

/** The line under the paper cards saying what margins the new page gets; a template's kept margins that leave
 *  little room for text on the chosen paper turn it into a warning with a fix. */
export function TypstMarginsLine({ note, onScaleMargins }: TypstMarginsLineProps) {
   const { t } = useLang()
   const lengthFormat = useLengthFormat()
   const length = (millimetres: number) => formatLength(millimetres, lengthFormat)

   switch (note.kind) {
      case 'blank':
         return <Line icon={<Ruler size={12} />}>{t.newDocMarginsBlank.replace('{length}', () => length(note.marginMm))}</Line>
      case 'template': {
         const { top, bottom, left, right } = note.margins
         return (
            <Line icon={<LayoutTemplate size={12} />}>
               {t.newDocMarginsTemplate
                  .replace('{top}', () => length(top)).replace('{bottom}', () => length(bottom))
                  .replace('{left}', () => length(left)).replace('{right}', () => length(right))}
            </Line>
         )
      }
      case 'scaled': {
         const madeFor = t.newDocMadeFor.replace('{paper}', () => paperTag(note.madeFor.paper, note.madeFor.landscape, t, lengthFormat))
         return <Line icon={<LayoutTemplate size={12} />}>{`${t.newDocMarginsScaled.replace('{length}', () => length(note.marginMm))} ${madeFor}`}</Line>
      }
      case 'madeFor': {
         const madeFor = t.newDocMadeFor.replace('{paper}', () => paperTag(note.madeFor.paper, note.madeFor.landscape, t, lengthFormat))
         const { smallRoom } = note
         if (smallRoom === null) return <Line icon={<LayoutTemplate size={12} />}>{madeFor}</Line>
         const room = t.typstPaperSmallRoom.replace('{size}', () => formatSize(Math.max(0, smallRoom.width), Math.max(0, smallRoom.height), lengthFormat))
         return (
            <div data-new-document-margins="warning" className="shrink-0 flex items-center gap-2 px-2.5 py-2 rounded-md border border-yellow/40 bg-yellow/10 text-xs leading-[17px] text-yellow">
               <TriangleAlert size={12} className="shrink-0" />
               <span className="min-w-0 flex-1">{`${madeFor} ${room}`}</span>
               <Button size="sm" className="shrink-0" onClick={onScaleMargins}>{t.typstPaperScaleMargins}</Button>
            </div>
         )
      }
   }
}

function Line({ icon, children }: { icon: ReactNode; children: string }) {
   return (
      <div data-new-document-margins="" className="shrink-0 flex items-start gap-2 text-xs leading-[17px] text-muted">
         <span className="shrink-0 mt-0.5 flex">{icon}</span>
         <span>{children}</span>
      </div>
   )
}

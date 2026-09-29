// -- Icon Imports --
import { LayoutTemplate, Ruler, TriangleAlert } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Lib Imports --
import { formatMillimetres } from '../../lib/typst/paperCatalog'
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
   const { t, lang } = useLang()
   const millimetres = (value: number) => formatMillimetres(value, lang)

   switch (note.kind) {
      case 'blank':
         return <Line icon={<Ruler size={12} />}>{t.newDocMarginsBlank.replace('{mm}', millimetres(note.marginMm))}</Line>
      case 'template': {
         const { top, bottom, left, right } = note.margins
         return (
            <Line icon={<LayoutTemplate size={12} />}>
               {t.newDocMarginsTemplate
                  .replace('{top}', millimetres(top)).replace('{bottom}', millimetres(bottom))
                  .replace('{left}', millimetres(left)).replace('{right}', millimetres(right))}
            </Line>
         )
      }
      case 'scaled': {
         const madeFor = t.newDocMadeFor.replace('{paper}', paperTag(note.madeFor.paper, note.madeFor.landscape, t, lang))
         return <Line icon={<LayoutTemplate size={12} />}>{`${t.newDocMarginsScaled.replace('{mm}', millimetres(note.marginMm))} ${madeFor}`}</Line>
      }
      case 'madeFor': {
         const madeFor = t.newDocMadeFor.replace('{paper}', paperTag(note.madeFor.paper, note.madeFor.landscape, t, lang))
         if (note.smallRoom === null) return <Line icon={<LayoutTemplate size={12} />}>{madeFor}</Line>
         const room = t.typstPaperSmallRoom
            .replace('{width}', millimetres(Math.max(0, note.smallRoom.width)))
            .replace('{height}', millimetres(Math.max(0, note.smallRoom.height)))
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

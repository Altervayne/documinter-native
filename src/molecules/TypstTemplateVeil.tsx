// -- Type Imports --
import type { PageRect } from '../lib/typst/pageContentArea'

interface TypstTemplateVeilProps {
   /** The flow's area on the page, in page points. */
   rect:    PageRect
   scale:   number
   title:   string
   /** A double-click on the veil leaves template mode. */
   onLeave: () => void
}

/** The tinted veil over a page's flow while its page template is open: the flow is inert under it, and a
 *  double-click on it goes back to the content. Chrome, never printed. */
export function TypstTemplateVeil({ rect, scale, title, onLeave }: TypstTemplateVeilProps) {
   return (
      <div
         title={title}
         onDoubleClick={event => { event.stopPropagation(); onLeave() }}
         className="absolute bg-(--template-veil)"
         style={{ left: rect.x * scale, top: rect.y * scale, width: rect.width * scale, height: rect.height * scale }}
      />
   )
}

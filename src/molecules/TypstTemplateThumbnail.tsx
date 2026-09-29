// -- Type Imports --
import type { PaperSize } from '../lib/typst/model/types'

// -- Lib Imports --
import { clsx } from '../lib/clsx'
import { pageSizeMm } from '../lib/typst/paperCatalog'

interface TypstTemplateThumbnailProps {
   /** Page one as a PNG data URL; absent, the paper's outline stands in for it. */
   thumbnail?: string
   paper:      PaperSize
   landscape:  boolean
   /** The box the page is fitted into, in CSS pixels, keeping its paper's shape. */
   boxWidth:   number
   boxHeight:  number
   /** The deeper shadow of the large preview in Save as template. */
   isLarge?:   boolean
}

/** A Typst template's page one, drawn in its paper's shape: the image stored with the template, or a dashed outline
 *  of the paper when there is none. */
export function TypstTemplateThumbnail({ thumbnail, paper, landscape, boxWidth, boxHeight, isLarge = false }: TypstTemplateThumbnailProps) {
   const size = pageSizeMm({ paper, landscape })
   const scale = Math.min(boxWidth / size.width, boxHeight / size.height)
   const style = { width: `${(size.width * scale).toFixed(1)}px`, height: `${(size.height * scale).toFixed(1)}px` }

   if (thumbnail === undefined) {
      return <span data-template-thumbnail="outline" aria-hidden="true" className="inline-block shrink-0 rounded-[1.5px] border border-dashed border-muted/55" style={style} />
   }
   return (
      <img
         data-template-thumbnail="page"
         src={thumbnail}
         alt=""
         aria-hidden="true"
         draggable={false}
         className={clsx(
            'shrink-0 rounded-[1.5px] bg-white select-none pointer-events-none ring-1 ring-text/20',
            isLarge ? 'shadow-md' : 'shadow-sm',
         )}
         style={style}
      />
   )
}

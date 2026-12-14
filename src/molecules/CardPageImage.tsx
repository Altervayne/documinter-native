// A4 in points, the shape the outline takes when the page is not known.
const A4_WIDTH_PT  = 595.28
const A4_HEIGHT_PT = 841.89

interface CardPageImageProps {
   /** The page as an image; null draws the page as blank paper while it loads. */
   url:      string | null
   /** The stored page size; absent, A4 portrait. */
   widthPt?:  number
   heightPt?: number
   /** A dashed paper outline instead of a page: nothing is stored to show. */
   outline?:  boolean
}

/** One page of a Typst document, its top drawn in the card's page box: 208 px wide at most, as tall as the page's
 *  shape makes it up to 188 px, so a tall page bleeds off the bottom of the band. The box is sized from the page's
 *  own size, so nothing shifts while the image loads and a landscape page keeps its shape. */
export function CardPageImage({ url, widthPt = A4_WIDTH_PT, heightPt = A4_HEIGHT_PT, outline = false }: CardPageImageProps) {
   const shape = { aspectRatio: `${widthPt} / ${heightPt}` }
   if (outline) {
      return <div data-page-image="outline" aria-hidden="true" className="w-full max-w-[208px] max-h-[188px] rounded-[2px] border border-dashed border-muted/55" style={shape} />
   }
   return (
      <div
         data-page-image={url === null ? 'blank' : 'page'}
         aria-hidden="true"
         className="w-full max-w-[208px] max-h-[188px] overflow-hidden rounded-[2px] bg-white shadow-sm ring-1 ring-text/20"
         style={shape}
      >
         {url !== null && <img src={url} alt="" draggable={false} className="h-full w-full object-cover object-top select-none pointer-events-none" />}
      </div>
   )
}

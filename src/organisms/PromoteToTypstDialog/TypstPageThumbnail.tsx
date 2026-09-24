// -- React Imports --
import { useState } from 'react'

// -- Type Imports --
import type { TypstPageDescriptor } from '../../lib/typst/compilePreview'

// -- Lib / Hook Imports --
import { pageImageUrl, pagePixelsPerPt } from '../../lib/typst/pageImage'
import { typstPageFill } from '../../lib/typst/documintStyle'
import { useDevicePixelRatio } from '../../hooks/useDevicePixelRatio'

interface TypstPageThumbnailProps {
   /** Page 1 as compiled, or null while it compiles: the slot is then a blank sheet, with no spinner. */
   page:     TypstPageDescriptor | null
   docTheme: 'light' | 'dark'
   width:    number
   height:   number
}

/** Page 1 of the promoted document as the compiler sets it, fading in once its image has loaded. */
export function TypstPageThumbnail({ page, docTheme, width, height }: TypstPageThumbnailProps) {
   const devicePixelRatio = useDevicePixelRatio()
   const [loadedUrl, setLoadedUrl] = useState<string | null>(null)

   const pixelsPerPt = page === null ? null : pagePixelsPerPt(page, width, devicePixelRatio)
   const url = page === null || pixelsPerPt === null ? null : pageImageUrl(page.hash, pixelsPerPt)

   return (
      <div
         data-typst-thumbnail=""
         className="relative overflow-hidden rounded-sm shadow-lg"
         style={{ width, height, backgroundColor: typstPageFill(docTheme) }}
      >
         {url !== null && (
            <img
               src={url}
               alt=""
               draggable={false}
               onLoad={() => setLoadedUrl(url)}
               className={`absolute inset-0 h-full w-full select-none transition-opacity duration-[120ms] ease-out ${loadedUrl === url ? 'opacity-100' : 'opacity-0'}`}
            />
         )}
      </div>
   )
}

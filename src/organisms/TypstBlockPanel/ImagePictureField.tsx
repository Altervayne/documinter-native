// -- Icon Imports --
import { Image as ImageIcon } from 'lucide-react'

// -- Context / Lib Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { isVectorImage } from '../../lib/typst/imageFrameWords'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { VectorBadge } from '../../atoms/VectorBadge'
import { TypstInspectorField } from '../../molecules/TypstInspectorField'
import { BindableField } from './BindableField'

// -- Type Imports --
import type { BlockNode, NodeId } from '../../lib/typst/model/types'

interface ImagePictureFieldProps {
   image:        BlockNode
   /** Opens the image's editor window beside the button, where its picture is replaced. */
   onOpenEditor: (nodeId: NodeId, anchor: HTMLElement) => void
   /** False where filling a page template keeps the picture. */
   canReplace?:  boolean
   /** True where the picture can be read from the data (not where filling a page template). */
   canBind?:     boolean
   /** A line under the control: a flow image takes its height from its own file. */
   help?:        string
}

/** Whether the image holds a picture of its own: a file in the document, or a marked-up drawing. */
function hasOwnPicture(image: BlockNode): boolean {
   return image.asset !== undefined || image.imageMarkup !== undefined
}

/** An image's picture, named by its caption, and Replace. Where it can read the data, a database button reads the
 *  picture from an Image field and the picture here becomes the fallback: with none, nothing prints for an item
 *  whose field names no file, and Choose a fallback image... adds one. */
export function ImagePictureField({ image, onOpenEditor, canReplace = true, canBind = false, help }: ImagePictureFieldProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const isVector = isVectorImage(editing.document, image)
   const picture = (
      <div className="flex flex-col gap-1.5">
         <div className="flex items-center gap-2">
            <ImageIcon size={13} className="shrink-0 text-muted" />
            <span className="min-w-0 flex-1 truncate text-xs text-text">{image.caption ?? t.typstCatalogImage}</span>
            {isVector && <VectorBadge />}
            {canReplace && <Button variant="default" size="sm" onClick={event => onOpenEditor(image.id, event.currentTarget)}>{t.typstTemplateReplace}</Button>}
         </div>
         {isVector && <span data-vector-note="" className="text-[11px] leading-snug text-muted">{t.typstVectorNote}</span>}
      </div>
   )
   if (!canBind) return <TypstInspectorField label={t.typstTemplateImage}>{picture}</TypstInspectorField>
   return (
      <BindableField target={{ nodeId: image.id, property: 'image' }} label={t.typstTemplateImage} help={help}>
         {path => path !== null && !hasOwnPicture(image) ? (
            <div className="flex flex-col items-start gap-1.5">
               <span className="text-[11px] leading-snug text-muted">{t.typstNoFallbackImage.replace('{field}', () => path)}</span>
               {canReplace && <Button variant="default" size="sm" onClick={event => onOpenEditor(image.id, event.currentTarget)}><ImageIcon size={12} />{t.typstChooseFallback}</Button>}
            </div>
         ) : picture}
      </BindableField>
   )
}

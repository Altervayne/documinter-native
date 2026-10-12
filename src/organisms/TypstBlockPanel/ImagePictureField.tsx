// -- Icon Imports --
import { Image as ImageIcon } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { TypstInspectorField } from '../../molecules/TypstInspectorField'

// -- Type Imports --
import type { BlockNode, NodeId } from '../../lib/typst/model/types'

interface ImagePictureFieldProps {
   image:        BlockNode
   /** Opens the image's editor window beside the button, where its picture is replaced. */
   onOpenEditor: (nodeId: NodeId, anchor: HTMLElement) => void
   /** False where filling a page template keeps the picture. */
   canReplace?:  boolean
}

/** An image's picture, named by its caption, and Replace. */
export function ImagePictureField({ image, onOpenEditor, canReplace = true }: ImagePictureFieldProps) {
   const { t } = useLang()
   return (
      <TypstInspectorField label={t.typstTemplateImage}>
         <div className="flex items-center gap-2">
            <ImageIcon size={13} className="shrink-0 text-muted" />
            <span className="min-w-0 flex-1 truncate text-xs text-text">{image.caption ?? t.typstCatalogImage}</span>
            {canReplace && <Button variant="default" size="sm" onClick={event => onOpenEditor(image.id, event.currentTarget)}>{t.typstTemplateReplace}</Button>}
         </div>
      </TypstInspectorField>
   )
}

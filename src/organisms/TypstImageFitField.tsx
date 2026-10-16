/*
 * The Block panel's fields for an image alone in a placed frame: Fit frame to image, which gives the frame its
 * picture's shape again (disabled, its reason in the tooltip, while the frame follows its picture already or has no
 * file), and how the image fills a frame given another shape (Cover crops it, Contain shows it whole, Stretch
 * distorts it). Each change is one undo step.
 */

// -- Icon Imports --
import { Ratio } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Lib Imports --
import { fitFrameToImage, frameFitRefusal, setImageFit } from '../lib/typst/model/placedOperations'
import { frameFitRefusalText } from '../lib/typst/imageFrameWords'
import { typstPropertyUndoKind } from '../lib/typst/model/undoKinds'

// -- Component Imports --
import { Button } from '../atoms/Button'
import { ImageFitGlyph } from '../atoms/ImageFitGlyph'
import { SegmentedIconToggle } from '../atoms/SegmentedIconToggle'
import { TypstInspectorField } from '../molecules/TypstInspectorField'

// -- Type Imports --
import type { BlockNode, ImageFit, PlacedNode } from '../lib/typst/model/types'

export function TypstImageFitField({ frame }: { frame: PlacedNode }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const image = frame.body[0] as BlockNode
   const imageId = image.id
   const frameId = frame.id
   const refusal = frameFitRefusalText(frame, t)
   // A frame whose image is read from the data fits the image it falls back to.
   const fitTitle = image.from?.image === undefined ? t.typstImageFitFrame : t.typstFitUsesFallback
   const setFit = (fit: ImageFit): void => {
      editing.commit(typstPropertyUndoKind(imageId, 'fit'), document => setImageFit(document, imageId, fit), { coalesce: false })
   }

   return (
      <>
         <div className="flex min-w-0 items-center gap-2">
            <Button
               variant="default"
               size="sm"
               disabled={refusal !== null}
               title={refusal ?? fitTitle}
               className="disabled:cursor-default disabled:opacity-50 disabled:hover:bg-hover"
               onClick={() => editing.commit(typstPropertyUndoKind(frameId, 'fit-frame'), document => fitFrameToImage(document, frameId), { coalesce: false })}
            >
               <Ratio size={13} />{t.typstImageFitFrame}
            </Button>
            {frameFitRefusal(frame) === 'follows' && <span className="min-w-0 truncate text-[0.68rem] text-muted">{t.typstPlacedFollowsImage}</span>}
         </div>
         <TypstInspectorField
            label={t.typstImageFit}
            reset={image.fit === undefined ? null : { to: t.typstImageFitCover, onReset: () => setFit('cover') }}
         >
            <SegmentedIconToggle<ImageFit>
               options={[
                  { value: 'cover',   label: t.typstImageFitCover,   title: t.typstImageFitCoverTitle,   icon: <ImageFitGlyph fit="cover" size={14} /> },
                  { value: 'contain', label: t.typstImageFitContain, title: t.typstImageFitContainTitle, icon: <ImageFitGlyph fit="contain" size={14} /> },
                  { value: 'stretch', label: t.typstImageFitStretch, title: t.typstImageFitStretchTitle, icon: <ImageFitGlyph fit="stretch" size={14} /> },
               ]}
               value={image.fit ?? 'cover'}
               onChange={setFit}
               ariaLabel={t.typstImageFit}
               iconOnly
            />
         </TypstInspectorField>
      </>
   )
}

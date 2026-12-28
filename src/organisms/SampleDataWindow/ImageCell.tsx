// -- React Imports --
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

// -- Icon Imports --
import { ImageOff, ImagePlus, Upload, X } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Lib Imports --
import { imageValueLabel, isImageDataUri } from '../../lib/typst/model/dataValues'
import { SAMPLE_IMAGE_FOLDER } from '../../lib/typst/model/sampleImages'
import { stepsKey } from '../../lib/typst/press/sampleValues'

// -- Hook Imports --
import { useViewportClampedPosition } from '../../hooks/useViewportClampedPosition'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { cellKey } from './cellTools'

// -- Type Imports --
import type { JsonStep, JsonValue } from '../../lib/typst/model/jsonText'
import type { CellTools } from './cellTools'

interface ImageCellProps {
   id:        string
   fieldKey:  string
   value:     JsonValue | undefined
   steps:     JsonStep[]
   /** The validation flags this value. */
   isProblem: boolean
   tools:     CellTools
   onWrite:   (steps: readonly JsonStep[], valueText: string) => void
}

const PICKER_WIDTH = 312

/** An Image value: its picture and path in a button (or Pick an image), ringed red with a crossed image when it
 *  names no sample image. A data URI carries its own picture, shown by its type. The button opens the sample images to pick from, Import..., and the path itself. */
export function ImageCell({ id, fieldKey, value, steps, isProblem, tools, onWrite }: ImageCellProps) {
   const { t } = useLang()
   const key = cellKey('image', stepsKey(steps))
   const isOpen = tools.openCell === key
   const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null)
   // Where the button is the moment the picker opens (a Pick an image elsewhere scrolls the cell into view first).
   const anchorRect = isOpen && trigger !== null ? trigger.getBoundingClientRect() : null

   const path = typeof value === 'string' ? value : ''
   const held = tools.images.find(image => image.path === path)
   const picture = isImageDataUri(path) ? path : held?.src
   const label = imageValueLabel(path)
   const isEmpty = path === ''

   return (
      <>
         <button
            ref={setTrigger}
            id={id}
            type="button"
            data-sample-picker-trigger
            data-image-cell={fieldKey}
            title={isEmpty ? t.typstPickImage : label}
            onClick={() => tools.onOpenCell(isOpen ? null : key)}
            className={`flex h-[26px] w-[172px] max-w-full cursor-pointer items-center gap-1.5 rounded-md border bg-control py-0 pl-[3px] pr-1.5 text-left text-[11px] hover:border-faint ${
               isProblem ? 'border-red' : isOpen ? 'border-accent-fill' : 'border-border'
            } ${isEmpty ? 'text-muted' : 'font-mono text-text'}`}
         >
            {isEmpty ? <ImagePlus size={13} className="ml-[3px] shrink-0" /> : (
               <span className="flex h-[18px] w-[26px] shrink-0 items-center justify-center overflow-hidden rounded-[3px] bg-white shadow-[0_0_0_1px_var(--color-border)]">
                  {picture !== undefined && <img src={picture} alt="" className="size-full object-contain" />}
               </span>
            )}
            <span className="min-w-0 flex-1 truncate">{isEmpty ? t.typstPickImage : label}</span>
            {!isEmpty && picture === undefined && <ImageOff size={13} className="shrink-0 text-red" />}
         </button>
         {isOpen && anchorRect !== null && (
            <ImagePicker
               anchorRect={anchorRect}
               title={fieldKey}
               path={path}
               tools={tools}
               onPick={next => { onWrite(steps, JSON.stringify(next)); tools.onOpenCell(null) }}
               onTypePath={next => onWrite(steps, JSON.stringify(next))}
               onImport={() => { tools.onOpenCell(null); tools.onImport({ assignTo: { sampleId: tools.sampleId, steps } }) }}
               onClose={() => tools.onOpenCell(null)}
            />
         )}
      </>
   )
}

interface ImagePickerProps {
   anchorRect: DOMRect
   title:      string
   path:       string
   tools:      CellTools
   onPick:     (path: string) => void
   onTypePath: (path: string) => void
   onImport:   () => void
   onClose:    () => void
}

/** The sample images as thumbnails, Import..., and the path field with its hint. */
function ImagePicker({ anchorRect, title, path, tools, onPick, onTypePath, onImport, onClose }: ImagePickerProps) {
   const { t } = useLang()
   const { ref, top, left } = useViewportClampedPosition<HTMLDivElement>({ type: 'rect', rect: anchorRect })
   const [draft, setDraft] = useState<string | null>(null)

   // A press outside closes it, except on a picker button (which toggles its own).
   useEffect(() => {
      function handlePointerDown(event: PointerEvent): void {
         const target = event.target as HTMLElement
         if (ref.current?.contains(target) || target.closest('[data-sample-picker-trigger]') !== null) return
         onClose()
      }
      document.addEventListener('pointerdown', handlePointerDown)
      return () => document.removeEventListener('pointerdown', handlePointerDown)
   }, [onClose, ref])

   function commitPath(): void {
      if (draft !== null && draft !== path) onTypePath(draft)
      setDraft(null)
   }

   return createPortal(
      <div
         ref={ref}
         role="dialog"
         aria-label={title}
         data-image-picker
         className="fixed z-[10001] flex flex-col gap-2 rounded-lg border border-border bg-raised p-2.5 shadow-xl"
         style={{ top, left, width: PICKER_WIDTH, animation: 'menu-in 120ms ease-out both', transformOrigin: '0% 0%' }}
         onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); onClose() } }}
      >
         <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate font-mono text-[11.5px] text-muted">{title}</span>
            <button type="button" aria-label={t.close} title={t.close} onClick={onClose} className="cursor-pointer rounded p-0.5 text-muted hover:text-text">
               <X size={13} />
            </button>
         </div>
         {tools.images.length > 0 && (
            <div className="grid max-h-[196px] grid-cols-3 gap-1.5 overflow-y-auto">
               {tools.images.map(image => (
                  <button
                     key={image.path}
                     type="button"
                     data-image-tile={image.path}
                     aria-pressed={image.path === path}
                     onClick={() => onPick(image.path)}
                     className={`flex cursor-pointer flex-col gap-[3px] rounded-[7px] bg-raised p-1 text-left hover:bg-hover ${
                        image.path === path ? 'shadow-[0_0_0_2px_var(--color-accent-fill)]' : 'shadow-[0_0_0_1px_var(--color-border)]'
                     }`}
                  >
                     <span className="flex h-[42px] w-full items-center justify-center overflow-hidden rounded-[4px] bg-white">
                        <img src={image.src} alt="" className="size-full object-contain" />
                     </span>
                     <span className="truncate font-mono text-[10px] text-muted">{image.path.slice(SAMPLE_IMAGE_FOLDER.length + 1)}</span>
                  </button>
               ))}
            </div>
         )}
         <div>
            <Button variant="default" size="sm" onClick={onImport}><Upload size={12} />{t.typstSampleImagesImport}</Button>
         </div>
         <label className="flex flex-col gap-1">
            <span className="text-[11px] text-muted">{t.typstImagePathLabel}</span>
            <input
               type="text"
               spellCheck={false}
               autoComplete="off"
               value={draft ?? path}
               onChange={event => setDraft(event.target.value)}
               onKeyDown={event => { if (event.key === 'Enter') { commitPath(); onClose() } }}
               onBlur={commitPath}
               className="w-full rounded-md border border-border bg-control px-[7px] py-[3px] font-mono text-[11.5px] text-text outline-none focus:border-accent-fill/60"
            />
            <span className="text-[11px] leading-snug text-muted">{t.typstImagePathHint}</span>
         </label>
      </div>,
      document.body,
   )
}

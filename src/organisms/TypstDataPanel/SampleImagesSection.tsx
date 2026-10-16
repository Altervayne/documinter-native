// -- React Imports --
import { useRef, useState } from 'react'
import type { MouseEvent } from 'react'

// -- Icon Imports --
import { Pencil, Shrink, Trash2, Upload } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'

// -- Lib Imports --
import { SAMPLE_IMAGE_MAX_EDGE } from '../../lib/imageDownscale'
import { canRenameSampleImage, SAMPLE_IMAGE_FOLDER } from '../../lib/typst/model/sampleImages'
import { sampleImageRows } from '../../lib/typst/press/sampleImageRows'

// -- Hook Imports --
import { usePressActions } from '../../hooks/usePressActions'
import { useSampleImageImport } from '../../hooks/useSampleImageImport'

// -- Component Imports --
import { ContextMenu } from '../../molecules/ContextMenu'
import { SectionHead } from './SectionHead'

interface SampleImagesSectionProps {
   /** The panel's import, shared with the files dropped on it. */
   imageImport: ReturnType<typeof useSampleImageImport>
   /** A file is being dragged over the panel. */
   isDropTarget: boolean
}

const FOLDER_PREFIX = `${SAMPLE_IMAGE_FOLDER}/`

/** The Data panel's Sample images: the images every sample names, stored under samples/ and exported beside the
 *  sample files. Import... (or files dropped on the panel) adds, a row renames in place (the part after samples/)
 *  and removes from its buttons or its menu. */
export function SampleImagesSection({ imageImport, isDropTarget }: SampleImagesSectionProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const actions = usePressActions()
   const press = editing.document.press
   const rows = sampleImageRows(press, editing.document.assets, t)
   const [menu, setMenu] = useState<{ path: string; x: number; y: number } | null>(null)
   const [renaming, setRenaming] = useState<string | null>(null)

   return (
      <>
         <SectionHead
            label={t.typstSampleImages}
            count={rows.length}
            actionLabel={t.typstSampleImagesImport}
            actionIcon={<Upload size={13} />}
            onAction={() => imageImport.open()}
            disabled={imageImport.isReading}
         />
         <input {...imageImport.inputProps} />
         <div data-sample-images className={`rounded-md ${isDropTarget ? 'outline-2 -outline-offset-2 outline-dashed outline-accent-fill' : ''}`}>
            <p className="mb-1 px-1 text-[11px] leading-snug text-muted">{t.typstSampleImagesHint.replace('{max}', String(SAMPLE_IMAGE_MAX_EDGE))}</p>
            <div className="flex flex-col">
               {rows.map(row => (
                  <div
                     key={row.path}
                     data-sample-image={row.path}
                     onContextMenu={(event: MouseEvent<HTMLDivElement>) => {
                        event.preventDefault()
                        setMenu({ path: row.path, x: event.clientX, y: event.clientY })
                     }}
                     className="group flex min-h-[34px] items-center gap-2 rounded-md px-1 py-[3px] text-xs text-muted hover:bg-hover"
                  >
                     <span className="flex h-5 w-[30px] shrink-0 items-center justify-center overflow-hidden rounded-[3px] bg-white shadow-[0_0_0_1px_var(--color-border)]">
                        {row.src !== null && <img src={row.src} alt="" className="size-full object-contain" />}
                     </span>
                     <span className="flex min-w-0 flex-1 flex-col gap-px">
                        {renaming === row.path ? (
                           <RenameField
                              path={row.path}
                              onCommit={next => { if (next !== row.path) actions.renameSampleImage(row.path, next); setRenaming(null) }}
                              onCancel={() => setRenaming(null)}
                           />
                        ) : (
                           <span className="truncate font-mono text-[11px] text-text">{row.path}</span>
                        )}
                        <small data-sample-image-detail className="truncate text-[10.5px] text-muted">{row.detail}</small>
                     </span>
                     {row.isScaledDown && <Shrink size={13} className="shrink-0 text-muted" aria-hidden="true" />}
                     <button
                        type="button"
                        title={t.typstDataSampleRename}
                        aria-label={`${t.typstDataSampleRename} ${row.path}`}
                        onClick={() => setRenaming(row.path)}
                        className="hidden shrink-0 cursor-pointer rounded p-[3px] text-muted hover:text-text group-hover:flex"
                     >
                        <Pencil size={12} />
                     </button>
                     <button
                        type="button"
                        title={t.typstSampleImageRemove}
                        aria-label={`${t.typstSampleImageRemove} ${row.path}`}
                        onClick={() => actions.removeSampleImage(row.path)}
                        className="hidden shrink-0 cursor-pointer rounded p-[3px] text-muted hover:text-red group-hover:flex"
                     >
                        <Trash2 size={12} />
                     </button>
                  </div>
               ))}
            </div>
         </div>
         {menu !== null && (
            <ContextMenu
               position={{ x: menu.x, y: menu.y }}
               onClose={() => setMenu(null)}
               entries={[
                  { label: t.typstDataSampleRename, onSelect: () => setRenaming(menu.path) },
                  { type: 'separator' },
                  { label: t.typstSampleImageRemove, danger: true, onSelect: () => actions.removeSampleImage(menu.path) },
               ]}
            />
         )}
      </>
   )
}

interface RenameFieldProps {
   path:     string
   onCommit: (path: string) => void
   onCancel: () => void
}

/** The part of a path after samples/, edited in place: Enter renames when the new path is free and reads as an
 *  image under samples/, Escape or a press elsewhere leaves it. A path that cannot be taken rings red. */
function RenameField({ path, onCommit, onCancel }: RenameFieldProps) {
   const editing = useTypstEditing()
   const [draft, setDraft] = useState(path.slice(FOLDER_PREFIX.length))
   const settled = useRef(false)
   const next = `${FOLDER_PREFIX}${draft.trim()}`
   const isValid = next === path || (editing.document.press !== undefined && canRenameSampleImage(editing.document.press, path, next))

   function leave(): void {
      if (settled.current) return
      settled.current = true
      onCancel()
   }

   return (
      <span className="flex items-center font-mono text-[11px]">
         <span className="shrink-0 text-faint">{FOLDER_PREFIX}</span>
         <input
            autoFocus
            type="text"
            spellCheck={false}
            autoComplete="off"
            aria-label={path}
            aria-invalid={!isValid}
            value={draft}
            onFocus={event => event.currentTarget.select()}
            onChange={event => setDraft(event.target.value)}
            onKeyDown={event => {
               if (event.key === 'Escape') { event.stopPropagation(); leave() }
               if (event.key === 'Enter' && isValid) {
                  settled.current = true
                  onCommit(next)
               }
            }}
            onBlur={leave}
            className={`min-w-0 flex-1 rounded border bg-control px-1 py-px text-text outline-none ${isValid ? 'border-border focus:border-accent-fill/60' : 'border-red'}`}
         />
      </span>
   )
}

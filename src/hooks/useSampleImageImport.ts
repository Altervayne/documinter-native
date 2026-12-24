/*
 * Importing image files into the sample images, from a button (a hidden file input it drives) or from files dropped
 * on the Data panel: the import runs in one undo step and the toast says how many images were added and how many
 * photos were scaled down. `options` land the first image at a path or in an Image value (sampleImageImport.ts).
 */

// -- React Imports --
import { useRef, useState } from 'react'
import type { ChangeEvent } from 'react'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useToast } from '../contexts/ToastContext'

// -- Lib Imports --
import { sampleImagesImportedText } from '../lib/typst/press/sampleImageToast'

// -- Hook Imports --
import { usePressActions } from './usePressActions'

// -- Type Imports --
import type { SampleImageImportOptions } from '../lib/typst/model/sampleImageImport'

/** What the file picker accepts: the formats Typst reads. */
export const ACCEPT = 'image/png,image/jpeg,image/gif,image/webp,image/svg+xml,.png,.jpg,.jpeg,.gif,.webp,.svg'

/** Whether a dropped file looks like an image the import reads. */
export function isImportableImage(file: File): boolean {
   return file.type.startsWith('image/') || /\.(png|jpe?g|gif|webp|svg)$/i.test(file.name)
}

export function useSampleImageImport() {
   const { t } = useLang()
   const { showToast } = useToast()
   const actions = usePressActions()
   const inputRef = useRef<HTMLInputElement>(null)
   const optionsRef = useRef<SampleImageImportOptions | undefined>(undefined)
   const [isReading, setIsReading] = useState(false)

   /** Imports the files and returns the paths they landed at (none when nothing could be read). */
   async function importFiles(files: readonly File[], options?: SampleImageImportOptions): Promise<string[]> {
      const images = files.filter(isImportableImage)
      if (images.length === 0) return []
      setIsReading(true)
      try {
         const imported = await actions.importSampleImages(images, options)
         if (imported.paths.length > 0) showToast(sampleImagesImportedText(imported.paths.length, imported.scaled, t), { type: 'success' })
         return imported.paths
      } finally {
         setIsReading(false)
      }
   }

   return {
      isReading,
      importFiles,
      /** Opens the file picker; what it picks is imported with `options`. */
      open: (options?: SampleImageImportOptions): void => {
         optionsRef.current = options
         inputRef.current?.click()
      },
      /** The props of the hidden input the caller renders beside its button. */
      inputProps: {
         ref:      inputRef,
         type:     'file' as const,
         accept:   ACCEPT,
         multiple: true,
         hidden:   true,
         onChange: (event: ChangeEvent<HTMLInputElement>) => {
            const files = Array.from(event.target.files ?? [])
            event.target.value = ''
            void importFiles(files, optionsRef.current)
         },
      },
   }
}

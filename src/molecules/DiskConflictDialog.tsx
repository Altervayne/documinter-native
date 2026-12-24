import { useEffect } from 'react'
import { Button } from '../atoms/Button'
import { useLang } from '../contexts/LangContext'
import { ModalFrame } from './ModalFrame'
import { ModalHeader } from './ModalHeader'

interface DiskConflictDialogProps {
   /** The conflicting document's title, woven into the body copy. */
   title:      string
   onKeepMine: () => void
   onLoadDisk: () => void
   /** Its own words, for something else than a document. */
   words?:     { body: string; keepMine: string; loadDisk: string }
}

/** Shown when a document open in a tab with unsaved edits, or the open schema, was also changed on disk. Forces a
 *  deliberate choice between the edits here and the disk version. Escape keeps the edits here (the safe default). */
export function DiskConflictDialog({ title, onKeepMine, onLoadDisk, words }: DiskConflictDialogProps) {
   const { t } = useLang()
   const { body, keepMine, loadDisk } = words ?? { body: t.diskConflictBody, keepMine: t.diskConflictKeepMine, loadDisk: t.diskConflictLoadDisk }

   useEffect(() => {
      function onKeyDown(event: KeyboardEvent) {
         if (event.key === 'Escape') onKeepMine()
      }
      document.addEventListener('keydown', onKeyDown)
      return () => document.removeEventListener('keydown', onKeyDown)
   }, [onKeepMine])

   return (
      <ModalFrame
         label={t.diskConflictTitle}
         className="w-full max-w-sm"
         header={<ModalHeader title={t.diskConflictTitle} />}
         footer={
            <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-border">
               <Button size="sm" variant="ghost" onClick={onLoadDisk}>{loadDisk}</Button>
               <Button size="sm" variant="primary" onClick={onKeepMine}>{keepMine}</Button>
            </div>
         }
      >
         <div className="px-4 py-3 text-sm text-muted leading-relaxed">{body.replace(/\{(?:title|name)\}/, () => title)}</div>
      </ModalFrame>
   )
}

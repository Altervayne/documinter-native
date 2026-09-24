// -- React Imports --
import { useEffect, useState } from 'react'

// -- Library Imports --
import { createPortal } from 'react-dom'
import { ArrowRight, Check, FileText, FileType, Info, Minus } from 'lucide-react'

// -- Type Imports --
import type { T } from '../../lib/i18n'
import type { DocumintSource, PromotionResult } from '../../lib/typst/model/promote'
import type { PromotionCarryLine, PromotionDropLine } from '../../lib/typst/promotionLines'

// -- Lib / Hook / Context Imports --
import { promotedCopyTitle, promotionReport } from '../../lib/typst/model/promotionModes'
import { promotionLines } from '../../lib/typst/promotionLines'
import { usePromotionPreview } from '../../hooks/usePromotionPreview'
import { useLang } from '../../contexts/LangContext'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { DocumintPageThumbnail } from './DocumintPageThumbnail'
import { TypstPageThumbnail } from './TypstPageThumbnail'

// #############
// # CONSTANTS #
// #############

// An A4 sheet at thumbnail size: 175 px wide, the height in the sheet's own proportion.
const THUMBNAIL_WIDTH_PX  = 175
const THUMBNAIL_HEIGHT_PX = 248

// #########
// # TYPES #
// #########

interface PromoteToTypstDialogProps {
   source:        DocumintSource
   /** False for an original never saved: the copy can only open as an unsaved tab, so the choice is locked. */
   isSourceSaved: boolean
   /** `promotion` is the copy the dialog previewed, or null when its images were still being hashed. */
   onPromote:     (promotion: PromotionResult | null, openNewDocument: boolean) => void
   onCancel:      () => void
}

// ###########
// # HELPERS #
// ###########

function carryText(line: PromotionCarryLine, t: T): string {
   switch (line) {
      case 'flow':       return t.promoteCarriesFlow
      case 'template':   return t.promoteCarriesTemplate
      case 'callouts':   return t.promoteCarriesCallouts
      case 'atomic':     return t.promoteCarriesAtomic
      case 'pageBreaks': return t.promoteCarriesPageBreaks
   }
}

function dropText(line: PromotionDropLine, t: T): string {
   switch (line) {
      case 'sectionBreaks': return t.promoteDropsSectionBreaks
      case 'infinitePage':  return t.promoteDropsInfinite
      case 'watermark':     return t.promoteDropsWatermark
      case 'credit':        return t.promoteDropsCredit
   }
}

// #############
// # COMPONENT #
// #############

/** The Promote to Typst dialog: both first pages side by side, what carries over and what does not, the one-way
 *  note, and the choice to open the copy. Promote works from the first frame: it never waits on the Typst
 *  thumbnail. Enter promotes, Escape cancels. */
export function PromoteToTypstDialog({ source, isSourceSaved, onPromote, onCancel }: PromoteToTypstDialogProps) {
   const { t } = useLang()
   const { promotion, firstPage } = usePromotionPreview(source)
   const [openNewDocument, setOpenNewDocument] = useState(true)

   const lines = promotionLines(promotionReport(source))
   const title = source.meta.title || t.untitledDoc
   const willOpen = !isSourceSaved || openNewDocument
   const isLandscape = source.format?.kind === 'a4-landscape'
   const thumbnailWidth  = isLandscape ? THUMBNAIL_HEIGHT_PX : THUMBNAIL_WIDTH_PX
   const thumbnailHeight = isLandscape ? THUMBNAIL_WIDTH_PX : THUMBNAIL_HEIGHT_PX

   function promote(): void {
      onPromote(promotion, willOpen)
   }

   useEffect(() => {
      function handleKeyDown(event: KeyboardEvent) {
         if (event.key === 'Escape') onCancel()
         // A focused button answers Enter itself.
         else if (event.key === 'Enter' && !(event.target instanceof HTMLButtonElement)) {
            event.preventDefault()
            onPromote(promotion, willOpen)
         }
      }
      document.addEventListener('keydown', handleKeyDown)
      return () => document.removeEventListener('keydown', handleKeyDown)
   }, [onCancel, onPromote, promotion, willOpen])

   const [introBefore, introAfter] = t.promoteIntro.split('{title}')

   return createPortal(
      <div
         className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/40 px-4"
         onMouseDown={onCancel}
      >
         <div
            role="dialog"
            className="w-full max-w-[620px] max-h-[calc(100%-48px)] rounded-lg border border-border bg-raised shadow-xl overflow-hidden flex flex-col"
            style={{ animation: 'menu-in 120ms ease-out both' }}
            onMouseDown={event => event.stopPropagation()}
         >
            <div className="shrink-0 px-4 pt-4 pb-3 border-b border-border text-sm font-semibold text-text">{t.documentPromoteToTypst}</div>

            <div className="min-h-0 flex-1 overflow-y-auto p-4 flex flex-col gap-3.5 text-[13px] leading-relaxed text-text/85">
               <p>{introBefore}<b className="font-semibold text-text">{title}</b>{introAfter}</p>

               <div className="flex items-center justify-center gap-5 rounded-lg border border-border bg-canvas px-3.5 pt-4 pb-3">
                  <div className="flex flex-col items-center gap-2">
                     <DocumintPageThumbnail source={source} width={thumbnailWidth} height={thumbnailHeight} />
                     <span className="flex items-center gap-1.5 text-xs text-muted">
                        <FileText size={13} className="shrink-0" />
                        <span className="truncate max-w-[180px]">{title}</span>
                     </span>
                  </div>
                  <span className="mb-[26px] flex text-muted"><ArrowRight size={20} /></span>
                  <div className="flex flex-col items-center gap-2">
                     <TypstPageThumbnail page={firstPage} docTheme={source.docTheme} width={thumbnailWidth} height={thumbnailHeight} />
                     <span className="flex items-center gap-1.5 text-xs text-muted">
                        <span className="shrink-0 px-1.5 py-0.5 rounded font-mono text-[0.6rem] font-semibold leading-none bg-accent/15 text-accent">
                           {t.newDocKindTypst}
                        </span>
                        <span className="truncate max-w-[180px]">{promotedCopyTitle(title)}</span>
                     </span>
                  </div>
               </div>

               <div className="grid grid-cols-[1.35fr_1fr] gap-[18px]">
                  <PromotionList title={t.promoteCarriesTitle} items={lines.carries.map(line => carryText(line, t))} isCarried />
                  <PromotionList title={t.promoteDropsTitle} items={lines.drops.map(line => dropText(line, t))} isCarried={false} />
               </div>

               <div className="flex gap-2 rounded-md border border-border bg-el/50 px-2.5 py-2 text-[0.74rem] leading-[1.55] text-muted/70">
                  <Info size={12} className="mt-0.5 shrink-0 text-muted" />
                  <span>{t.promoteOneWay}</span>
               </div>
            </div>

            <div className="shrink-0 flex items-center justify-end gap-2 px-4 py-3 border-t border-border">
               <label
                  className={`mr-auto inline-flex items-center gap-2 text-[12.5px] text-text select-none ${isSourceSaved ? 'cursor-pointer' : 'cursor-not-allowed'}`}
                  title={isSourceSaved ? undefined : t.promoteOpenLocked}
               >
                  <input
                     type="checkbox"
                     className={`h-[15px] w-[15px] accent-accent ${isSourceSaved ? '' : 'opacity-55 cursor-not-allowed'}`}
                     checked={willOpen}
                     disabled={!isSourceSaved}
                     onChange={event => setOpenNewDocument(event.target.checked)}
                  />
                  {t.promoteOpenNew}
               </label>
               <Button size="sm" variant="ghost" onClick={onCancel}>{t.binderUnsavedCancel}</Button>
               <Button size="sm" variant="primary" onClick={promote} autoFocus>
                  <FileType size={13} />{t.promoteConfirm}
               </Button>
            </div>
         </div>
      </div>,
      document.body,
   )
}

// #################################
// # SHARED PRIMITIVE (FILE-LOCAL) #
// #################################

interface PromotionListProps {
   title:     string
   items:     string[]
   isCarried: boolean
}

function PromotionList({ title, items, isCarried }: PromotionListProps) {
   return (
      <div>
         <div className="mb-1.5 text-[0.68rem] leading-4 font-medium uppercase tracking-[0.025em] text-muted/70">{title}</div>
         <ul className="flex flex-col gap-1.5">
            {items.map(item => (
               <li key={item} className="flex items-start gap-2 text-[12.5px] leading-[1.45]">
                  <span
                     className={`mt-px inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full ${
                        isCarried ? 'bg-accent/15 text-accent' : 'bg-muted/15 text-muted'
                     }`}
                  >
                     {isCarried ? <Check size={11} /> : <Minus size={11} />}
                  </span>
                  <span>{item}</span>
               </li>
            ))}
         </ul>
      </div>
   )
}

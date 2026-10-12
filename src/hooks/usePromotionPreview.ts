// -- React Imports --
import { useEffect, useState } from 'react'

// -- Type Imports --
import type { DocumintSource, PromotionResult } from '../lib/typst/model/promote'
import type { TypstPageDescriptor } from '../lib/typst/compilePreview'

// -- Lib Imports --
import { isTauri } from '../lib/platform'
import { compileTypstPreview } from '../lib/typst/compilePreview'
import { EMPTY_QUARANTINE_HISTORY } from '../lib/typst/quarantineCompile'
import { quarantinePanelWording } from '../lib/typst/blockDiagnostics'
import { assetKeyLookup, prepareAssetKeys } from '../lib/typst/model/assetKeys'
import { collectPromotionImageSources } from '../lib/typst/model/promote'
import { promoteAsCopy } from '../lib/typst/model/promotionModes'
import { typstPageWords } from '../lib/typst/pageWords'
import { reportError } from '../lib/errors'
import { TYPST_DOCUMENT_LOOK } from '../lib/typst/emitDocument'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

export interface PromotionPreview {
   /** The promoted copy (fresh ids, suffixed name), once its images are hashed; null before. */
   promotion: PromotionResult | null
   /** Page 1 of the copy as the compiler sets it; null while it compiles, off-desktop, or when it failed. */
   firstPage: TypstPageDescriptor | null
}

/** Promotes `source` as a copy and compiles its first page, for the promotion dialog. A block the copy cannot
 *  compile is set as its error panel, as on the page. `source` is read once per identity. */
export function usePromotionPreview(source: DocumintSource): PromotionPreview {
   const { t, lang } = useLang()
   const [promotion, setPromotion] = useState<PromotionResult | null>(null)
   const [firstPage, setFirstPage] = useState<TypstPageDescriptor | null>(null)

   useEffect(() => {
      let isCurrent = true
      async function prepare(): Promise<void> {
         const keys = await prepareAssetKeys(collectPromotionImageSources(source))
         const promoted = promoteAsCopy(source, {
            assetKeyFor:       assetKeyLookup(keys),
            defaultMasterName: t.typstDefaultMasterName,
            generateId:        () => crypto.randomUUID(),
         })
         if (!isCurrent) return
         setPromotion(promoted)
         if (!isTauri()) return
         const result = await compileTypstPreview(
            promoted.document,
            {
               title:        source.meta.title,
               ...TYPST_DOCUMENT_LOOK,
               pageWords:    typstPageWords(promoted.document.styles.text?.lang, lang),
               missingImage: t.typstMissingImage,
            },
            undefined,
            EMPTY_QUARANTINE_HISTORY,
            quarantinePanelWording(promoted.document, t),
         )
         if (isCurrent && result.ok && result.pages.length > 0) setFirstPage(result.pages[0])
      }
      // The dialog shows no preview; Promote still works.
      prepare().catch(error => reportError('document.promote.preview', error, { documentKind: 'documint', surface: 'dialog' }, { kind: 'degraded' }))
      return () => { isCurrent = false }
   }, [source, t, lang])

   return { promotion, firstPage }
}

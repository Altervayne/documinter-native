// -- React Imports --
import { useEffect, useRef, useState } from 'react'

// -- Type Imports --
import type { TypstTemplateSource, TypstTemplateStart } from '../lib/typst/templateLibrary/typstTemplate'

// -- Lib Imports --
import { isTauri } from '../lib/platform'
import { compileTypstPreview } from '../lib/typst/compilePreview'
import { EMPTY_QUARANTINE_HISTORY } from '../lib/typst/quarantineCompile'
import { quarantinePanelWording } from '../lib/typst/blockDiagnostics'
import { typstPageWords } from '../lib/typst/pageWords'
import { capturePageThumbnail } from '../lib/typst/templateLibrary/templateThumbnail'
import { templateThumbnailDocument } from '../lib/typst/templateLibrary/typstTemplate'
import { reportError } from '../lib/errors'
import { TYPST_DOCUMENT_LOOK } from '../lib/typst/emitDocument'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

export interface TypstTemplateThumbnail {
   /** Page one as a PNG data URL once captured; null while it is taken, off-desktop, or when it failed. */
   thumbnail: string | null
   /** False until the capture has settled, either way. */
   isSettled: boolean
   /** Resolves with the thumbnail of the latest choice once its capture settles, for a save that must not miss it. */
   whenReady: () => Promise<string | null>
}

/** Page one of the template `source` makes when it starts with `startsWith`, as a template thumbnail: the template's
 *  own content is compiled (slots empty, no title, the text only when kept), never the document on screen, and its
 *  page one is rendered at thumbnail density by the native side. Taken again when the choice changes. */
export function useTypstTemplateThumbnail(source: TypstTemplateSource, startsWith: TypstTemplateStart): TypstTemplateThumbnail {
   const { t, lang } = useLang()
   const [thumbnail, setThumbnail] = useState<string | null>(null)
   const [isSettled, setSettled] = useState(false)
   const readyRef = useRef<Promise<string | null>>(Promise.resolve(null))

   useEffect(() => {
      let isCurrent = true
      async function capture(): Promise<string | null> {
         if (!isTauri()) return null
         const content = templateThumbnailDocument(source.typst, startsWith)
         const result = await compileTypstPreview(
            content,
            {
               // A template never keeps the document title.
               title:        '',
               ...TYPST_DOCUMENT_LOOK,
               pageWords:    typstPageWords(content.styles.text?.lang, lang),
               missingImage: t.typstMissingImage,
            },
            undefined,
            EMPTY_QUARANTINE_HISTORY,
            quarantinePanelWording(content, t),
         )
         if (!result.ok || result.pages.length === 0) return null
         return capturePageThumbnail(result.pages[0])
      }
      // A template saves without its thumbnail rather than not at all.
      const ready = capture().catch(error => {
         reportError('template.thumbnail', error, { documentKind: 'typst' }, { kind: 'degraded' })
         return null
      })
      readyRef.current = ready
      void ready.then(captured => {
         if (!isCurrent) return
         setThumbnail(captured)
         setSettled(true)
      })
      return () => { isCurrent = false }
   }, [source, startsWith, t, lang])

   return { thumbnail, isSettled, whenReady: () => readyRef.current }
}

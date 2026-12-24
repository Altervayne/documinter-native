// -- React Imports --
import { useEffect, useEffectEvent, useState } from 'react'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

// -- Utils Imports --
import { collectImageDataUrls, createTypstAssetTable, type AssetPathResolver } from '../lib/typst/assetTable'
import { emitTypstDocument, projectEmitOptions, TYPST_DOCUMENT_LOOK, type TypstEnvelope } from '../lib/typst/emitDocument'
import { typstPageWords } from '../lib/typst/pageWords'
import { reportError } from '../lib/errors'

// -- Type Imports --
import type { WrittenSource } from '../lib/typst/sourceWriter'
import type { TypstDocument } from '../lib/typst/model/types'

// The source pane names images by the same content-hash paths the compiler holds them under, without sending
// the compiler anything: the paths depend on the bytes alone.
const sourceAssetTable = createTypstAssetTable(async () => {})

interface ResolvedAssets {
   key:     string
   resolve: AssetPathResolver
}

/** The key of the images a document names, cheap to compare: their asset hashes, not their bytes. */
function imageAssetKey(typstDocument: TypstDocument, dataUrls: readonly string[]): string {
   const hashByDataUrl = new Map(Object.entries(typstDocument.assets).map(([hash, asset]) => [asset.src, hash]))
   return dataUrls.map(dataUrl => hashByDataUrl.get(dataUrl) ?? '').join(',')
}

/** The generated source of a Typst document as the compiler receives it for the PDF: the main file, its side
 *  files and the source map. Null while the image paths are still being worked out. */
export function useTypstSourceBundle(
   typstDocument: TypstDocument,
   title:         string,
): WrittenSource | null {
   const { t, lang } = useLang()
   const [resolved, setResolved] = useState<ResolvedAssets | null>(null)
   const dataUrls = collectImageDataUrls(typstDocument)
   const key = imageAssetKey(typstDocument, dataUrls)

   const preparePaths = useEffectEvent(() => sourceAssetTable.prepare(dataUrls))

   // The paths follow key: they are worked out again only when the document names other images.
   useEffect(() => {
      let isCurrent = true
      preparePaths().then(resolve => {
         if (isCurrent) setResolved({ key, resolve })
      }).catch(error => reportError('typst.source-pane', error, { documentKind: 'typst', paneId: 'typst-source' }))
      return () => { isCurrent = false }
   }, [key])

   if (resolved === null || resolved.key !== key) return null
   const envelope: TypstEnvelope = {
      title,
      ...TYPST_DOCUMENT_LOOK,
      pageWords:    typstPageWords(typstDocument.styles.text?.lang, lang),
      missingImage: t.typstMissingImage,
   }
   return emitTypstDocument(typstDocument, envelope, projectEmitOptions(resolved.resolve))
}

/*
 * The fonts a Documint HTML export embeds. The faces are the variable TTF files the Typst compiler also
 * bundles, read through Vite asset URLs so there is one copy of each. The builder is pure; the loader
 * reads the bytes once per session and every export and measurement receives the same string.
 */

// -- Asset Imports --
import interUrl from '../../src-tauri/fonts/Inter[opsz,wght].ttf?url'
import jetBrainsMonoUrl from '../../src-tauri/fonts/JetBrainsMono[wght].ttf?url'

export interface ExportFontFace {
   family: string
   /** CSS weight range of the variable file, for example `100 900`. */
   weightRange: string
   base64: string
}

// The OFL requires the copyright line and licence notice to travel with the font software.
export const EXPORT_FONT_NOTICE = [
   'Inter: Copyright 2020 The Inter Project Authors (https://github.com/rsms/inter).',
   'JetBrains Mono: Copyright 2020 The JetBrains Mono Project Authors (https://github.com/JetBrains/JetBrainsMono).',
   'Both fonts are licensed under the SIL Open Font License, Version 1.1 (https://scripts.sil.org/OFL).',
]

// Bytes per btoa call: a multiple of 3, so the chunks concatenate into valid base64 with no inner padding.
const BASE64_CHUNK_BYTES = 30000

export function buildFontFaceCss(faces: ExportFontFace[], notice: string[] = EXPORT_FONT_NOTICE): string {
   const comment = `/* ${notice.join('\n   ')} */\n`
   const rules = faces.map(face => (
      `@font-face { font-family: '${face.family}'; font-style: normal; font-weight: ${face.weightRange}; font-display: block; `
      + `src: url(data:font/ttf;base64,${face.base64}) format('truetype'); }`
   ))
   return comment + rules.join('\n')
}

export function bytesToBase64(bytes: Uint8Array): string {
   let encoded = ''
   for (let offset = 0; offset < bytes.length; offset += BASE64_CHUNK_BYTES) {
      encoded += btoa(String.fromCharCode(...bytes.subarray(offset, offset + BASE64_CHUNK_BYTES)))
   }
   return encoded
}

async function fetchBase64(url: string): Promise<string> {
   const response = await fetch(url)
   if (!response.ok) throw new Error(`Font request failed: ${response.status} ${url}`)
   return bytesToBase64(new Uint8Array(await response.arrayBuffer()))
}

let cachedCss: Promise<string> | null = null

/** The embedded `@font-face` block, read once per session. A failed read clears the cache so the next call retries. */
export function loadExportFontCss(): Promise<string> {
   if (!cachedCss) {
      cachedCss = Promise.all([fetchBase64(interUrl), fetchBase64(jetBrainsMonoUrl)])
         .then(([inter, jetBrainsMono]) => buildFontFaceCss([
            { family: 'Inter', weightRange: '100 900', base64: inter },
            { family: 'JetBrains Mono', weightRange: '100 800', base64: jetBrainsMono },
         ]))
         .catch(error => {
            cachedCss = null
            throw error
         })
   }
   return cachedCss
}

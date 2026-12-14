import { describe, expect, it } from 'vitest'

import { buildFontFaceCss, bytesToBase64, EXPORT_FONT_NOTICE } from './exportFonts'

const FACES = [
   { family: 'Inter', weightRange: '100 900', base64: 'AAAA' },
   { family: 'JetBrains Mono', weightRange: '100 800', base64: 'BBBB' },
]

describe('buildFontFaceCss', () => {
   const css = buildFontFaceCss(FACES)

   it('declares each family with its weight range and an inline source', () => {
      expect(css).toContain("font-family: 'Inter'")
      expect(css).toContain('font-weight: 100 900')
      expect(css).toContain("font-family: 'JetBrains Mono'")
      expect(css).toContain('font-weight: 100 800')
      expect(css).toContain('url(data:font/ttf;base64,AAAA)')
      expect(css).toContain('url(data:font/ttf;base64,BBBB)')
   })

   it('blocks rendering instead of swapping', () => {
      expect(css.match(/font-display: block/g)).toHaveLength(2)
   })

   it('declares no italic face and no network URL', () => {
      expect(css).not.toContain('italic')
      expect(css).not.toContain('http://')
      expect(css).not.toMatch(/url\(https?:/)
   })

   it('carries the copyright and licence notice as a comment', () => {
      expect(css.startsWith('/*')).toBe(true)
      for (const line of EXPORT_FONT_NOTICE) expect(css).toContain(line)
      expect(css).toContain('SIL Open Font License')
   })
})

describe('bytesToBase64', () => {
   it('matches a single-call encoding across chunk boundaries', () => {
      const bytes = new Uint8Array(70001).map((_, index) => index % 251)
      let binary = ''
      for (const byte of bytes) binary += String.fromCharCode(byte)
      expect(bytesToBase64(bytes)).toBe(btoa(binary))
   })
})

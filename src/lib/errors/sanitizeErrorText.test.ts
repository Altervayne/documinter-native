import { describe, it, expect } from 'vitest'
import {
   capLength, sanitizeErrorText, shortenHomeDirectory, stripDataUrls, stripJsonInput,
   MAX_MESSAGE_LENGTH,
} from './sanitizeErrorText'

function parseFailure(input: string): string {
   try {
      JSON.parse(input)
   } catch (error) {
      return (error as Error).message
   }
   throw new Error('expected the parse to fail')
}

describe('stripJsonInput', () => {
   it('drops the input a real JSON.parse error quotes, keeping the reason', () => {
      const message = parseFailure('the secret contract text here')
      expect(message).toContain('secret')
      const stripped = stripJsonInput(message)
      expect(stripped).not.toContain('secret')
      expect(stripped).toContain('[input] is not valid JSON')
      expect(stripped).toContain('Unexpected token')
   })

   it('drops a quoted input that holds quotes of its own', () => {
      const stripped = stripJsonInput(`Unexpected token 'x', "{"title": "Private"}x" is not valid JSON`)
      expect(stripped).toBe(`Unexpected token 'x', [input] is not valid JSON`)
   })

   it('drops a whole quoted value and keeps text before it', () => {
      expect(stripJsonInput('"undefined" is not valid JSON')).toBe('[input] is not valid JSON')
      expect(stripJsonInput('Could not read ~/a.mint: "nope" is not valid JSON'))
         .toBe('Could not read ~/a.mint: [input] is not valid JSON')
   })

   it('drops the quoted token of a WebKit parse error', () => {
      expect(stripJsonInput('JSON Parse error: Unexpected identifier "salary"'))
         .toBe('JSON Parse error: Unexpected identifier [input]')
   })

   it('leaves a parse error without input alone', () => {
      expect(stripJsonInput('Unexpected end of JSON input')).toBe('Unexpected end of JSON input')
   })
})

describe('stripDataUrls', () => {
   it('replaces the payload and keeps the media type', () => {
      expect(stripDataUrls('Failed to load data:image/png;base64,iVBORw0KGgoAAAANSUhEUg== as an image'))
         .toBe('Failed to load data:image/png;base64,[data] as an image')
   })

   it('replaces a data URL inside quotes', () => {
      expect(stripDataUrls('src="data:image/jpeg;base64,/9j/4AAQSk+/=" failed'))
         .toBe('src="data:image/jpeg;base64,[data]" failed')
   })
})

describe('shortenHomeDirectory', () => {
   it('replaces the known home folder whichever slash a path uses', () => {
      const home = 'C:\\Users\\Jean Dupont'
      expect(shortenHomeDirectory('Could not write C:\\Users\\Jean Dupont\\Documents\\a.mint', home))
         .toBe('Could not write ~\\Documents\\a.mint')
      expect(shortenHomeDirectory('forbidden path: C:/Users/Jean Dupont/Documents/a.mint', home))
         .toBe('forbidden path: ~/Documents/a.mint')
   })

   it('replaces the usual profile roots when the home folder is not known', () => {
      expect(shortenHomeDirectory('Could not write C:\\Users\\flooo\\Documents\\Cairn\\Invoice.mint', null))
         .toBe('Could not write ~\\Documents\\Cairn\\Invoice.mint')
      expect(shortenHomeDirectory('open /Users/marie/Documents/x.mint failed', null))
         .toBe('open ~/Documents/x.mint failed')
      expect(shortenHomeDirectory('"/home/marie/notes/x.mint"', null)).toBe('"~/notes/x.mint"')
   })
})

describe('sanitizeErrorText', () => {
   it('scrubs and caps in one pass', () => {
      const long = `C:\\Users\\flooo\\a.mint ${'x'.repeat(5000)}`
      const sanitized = sanitizeErrorText(long, null, MAX_MESSAGE_LENGTH)
      expect(sanitized.startsWith('~\\a.mint')).toBe(true)
      expect(sanitized).toHaveLength(MAX_MESSAGE_LENGTH)
      expect(sanitized.endsWith('...')).toBe(true)
   })

   it('keeps a short text as it is', () => {
      expect(capLength('short', 10)).toBe('short')
   })
})

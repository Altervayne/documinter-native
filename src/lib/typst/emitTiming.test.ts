import { describe, expect, it } from 'vitest'

import { emitTypstDocument, previewEmitOptions } from './emitDocument'
import { editText } from './model/textEdits'
import { typingFixture, type TypingFixtureName } from './typingFixtures'
import type { TypstDocument } from './model/types'

// The preview emit of the memoirs after one keystroke in a middle paragraph, timed with the emit cache and without:
// each round splices one character into the paragraph and emits the edited document, as the compile after a
// keystroke does. The numbers go to the console; the bound is loose so a slow machine does not flake.

const ROUNDS = 50

function percentile(values: readonly number[], fraction: number): number {
   const sorted = [...values].sort((first, second) => first - second)
   return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))]
}

function middleParagraph(document: TypstDocument): string {
   const paragraphs = document.flow.filter(node => node.kind === 'block' && node.type === 'p')
   return paragraphs[Math.floor(paragraphs.length / 2)].id
}

function keystrokeEmits(name: TypingFixtureName, cache: boolean): { p50: number; p95: number } {
   const { document: start, envelope } = typingFixture(name)
   const nodeId = middleParagraph(start)
   let document = start
   emitTypstDocument(document, envelope, { ...previewEmitOptions(() => null, new Map()), cache })
   const timings: number[] = []
   for (let round = 0; round < ROUNDS; round += 1) {
      document = editText(document, { nodeId, field: { kind: 'richText' }, splice: { offset: 10 + round, deleteLength: 0, insert: 'a' } }).document
      const started = performance.now()
      emitTypstDocument(document, envelope, { ...previewEmitOptions(() => null, new Map()), cache })
      timings.push(performance.now() - started)
   }
   return { p50: percentile(timings, 0.5), p95: percentile(timings, 0.95) }
}

describe('the preview emit after one keystroke', () => {
   it('is timed on the 20 and 100 page memoirs and the styled chapters', () => {
      const report = {
         'memoir-20':           keystrokeEmits('memoir-20', true),
         'memoir-100':          keystrokeEmits('memoir-100', true),
         'styled':              keystrokeEmits('styled', true),
         'styled-data':         keystrokeEmits('styled-data', true),
         'styled-own':          keystrokeEmits('styled-own', true),
         'styled-captions':     keystrokeEmits('styled-captions', true),
         'contents':            keystrokeEmits('contents', true),
         'memoir-20 uncached':  keystrokeEmits('memoir-20', false),
         'memoir-100 uncached': keystrokeEmits('memoir-100', false),
      }
      console.log(`keystroke emit, ms: ${JSON.stringify(report, (_key, value: unknown) => (typeof value === 'number' ? Number(value.toFixed(2)) : value))}`)
      expect(report['memoir-100'].p50).toBeLessThan(500)
      expect(report.styled.p50).toBeLessThan(500)
      expect(report['styled-data'].p50).toBeLessThan(500)
      expect(report['styled-own'].p50).toBeLessThan(500)
      expect(report['styled-captions'].p50).toBeLessThan(500)
      expect(report.contents.p50).toBeLessThan(500)
   }, 60000)
})

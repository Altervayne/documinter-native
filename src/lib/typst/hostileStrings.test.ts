import { describe, it, expect } from 'vitest'

import fixtureText from './hostileStrings.fixture.json?raw'
import { SourceWriter } from './sourceWriter'
import { inlineLeafRuns } from './inlineTypst'
import type { InlineRun } from '../../types'

// The shared hostile-string corpus: model text that today's markup would misread (comments, markers, marks
// inside words, shorthands, every newline kind, non-ASCII). The native test suite compiles each `source` in
// three contexts and checks every glyph maps back to its model character through `segments`, so a writer
// change that breaks either side fails one of the two suites.
interface HostileCase {
   name:     string
   lang:     string
   runs:     InlineRun[]
   model:    string
   source:   string
   segments: [number, number, number, number, string][]
}

const cases = (JSON.parse(fixtureText) as { cases: HostileCase[] }).cases

describe('the hostile-string fixture', () => {
   it('holds the measured corpus', () => {
      expect(cases.length).toBeGreaterThanOrEqual(22)
      expect(new Set(cases.map(entry => entry.name)).size).toBe(cases.length)
   })

   it.each(cases.map(entry => [entry.name, entry] as const))('is what the writer emits for %s', (_name, entry) => {
      const writer = new SourceWriter()
      writer.leaf('case', { kind: 'body' }, inlineLeafRuns(entry.runs))
      const written = writer.finish()
      const leaf = written.sourceMap.leaves[0]
      expect(written.main).toBe(entry.source)
      expect(leaf.modelText).toBe(entry.model)
      expect(leaf.segments.map(segment => [segment.sourceStart, segment.sourceEnd, segment.modelStart, segment.modelEnd, segment.kind]))
         .toEqual(entry.segments)
   })
})

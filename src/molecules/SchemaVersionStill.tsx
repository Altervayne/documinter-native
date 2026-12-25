// -- Component Imports --
import { SchemaStill } from './SchemaStill'

// -- Type Imports --
import type { SchemaRecord } from '../lib/schemaRecord'

interface SchemaVersionStillProps {
   schema: Pick<SchemaRecord, 'published' | 'cards'>
   hits?:  ReadonlySet<string>
   here?:  ReadonlySet<string>
}

/** The last saved version of a schema as a small map in a frame, beside its name in a list. */
export function SchemaVersionStill({ schema, hits, here }: SchemaVersionStillProps) {
   return (
      <span className="block h-[98px] w-[156px] shrink-0 rounded-md border border-border bg-canvas p-[5px]">
         <SchemaStill schema={{ draft: schema.published, published: [], cards: schema.cards, folded: [] }} hits={hits} here={here} isClose />
      </span>
   )
}

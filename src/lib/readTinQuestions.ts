/*
 * What merging a Tin asks before it writes anything: the schemas that are here at another version. Edits still in the
 * open editor are saved first; when they cannot be, that schema counts as having unsaved changes.
 */

// -- Utils Imports --
import { reportError } from './errors'
import { schemasToAsk } from './tinSchemas'
import { followersBySchema } from './typst/schemas/schemaLibrary'

// -- Type Imports --
import type { BinderBackend } from './binderBackend'
import type { SchemaSession } from './schemaSession'
import type { TinFile } from './tinFile'
import type { TinSchemaQuestion } from './tinSchemas'
import type { SchemaFollower } from './typst/schemas/schemaLibrary'

export interface CountedTinQuestion extends TinSchemaQuestion {
   /** The documents and templates here that the Tin's version would leave behind. Null when they could not be read. */
   behindCount: number | null
}

type QuestionBackend = Pick<BinderBackend, 'listSchemas' | 'listDocuments' | 'listTemplates'>

async function readFollowers(backend: QuestionBackend): Promise<Map<string, SchemaFollower[]> | null> {
   try {
      return followersBySchema(await backend.listDocuments(), await backend.listTemplates())
   } catch (error) {
      reportError('schema.list', error, { target: 'schema' }, { kind: 'degraded' })
      return null
   }
}

export async function readTinQuestions(backend: QuestionBackend, session: SchemaSession, tin: TinFile): Promise<CountedTinQuestion[]> {
   const inTin = tin.schemas ?? []
   if (inTin.length === 0) return []
   const isFlushed = await session.flush()
   const unsavedId = isFlushed ? null : session.getOpen()?.record.id ?? null
   const questions = schemasToAsk(inTin, await backend.listSchemas(), unsavedId)
   if (questions.length === 0) return []
   const followers = await readFollowers(backend)
   return questions.map(question => ({
      ...question,
      behindCount: followers === null ? null : (followers.get(question.here.id) ?? []).filter(follower => follower.revision !== question.inTin.revision).length,
   }))
}

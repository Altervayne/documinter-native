// -- Utils Imports --
import { fillShown, reportError } from './errors'

// -- Type Imports --
import type { ErrorOperation } from './errors'
import type { T } from './i18n'

/** Reports the files of one import that could not be read or written, as one failure saying how many. */
export function reportImportFailures(operation: ErrorOperation, failures: readonly unknown[], t: T): void {
   const count = failures.length
   if (count === 0) return
   const failure = count === 1 ? failures[0] : new AggregateError(failures, `${count} files could not be imported`)
   reportError(operation, failure, { surface: 'binder', trigger: 'drop' }, {
      shown: count === 1 ? t.importFilesFailedOne : fillShown(t.importFilesFailedMany, { count }),
   })
}

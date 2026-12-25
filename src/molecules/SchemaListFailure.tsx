// -- Context Imports --
import { useLang } from '../contexts/LangContext'

// -- Component Imports --
import { Button } from '../atoms/Button'

/** In place of the schemas when they could not be read: an empty list would say there are none. */
export function SchemaListFailure({ onRetry }: { onRetry: () => void }) {
   const { t } = useLang()
   return (
      <div data-schema-list-failure="" className="flex flex-col items-center gap-2.5 p-10 text-center text-[12.5px] text-muted">
         <span>{t.schemaListFailed}</span>
         <Button size="sm" onClick={onRetry}>{t.errorTryAgain}</Button>
      </div>
   )
}

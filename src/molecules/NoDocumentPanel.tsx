// -- Context Imports --
import { useLang } from '../contexts/LangContext'

/** The body every dock panel shows while no document is open, so the docks keep their layout. */
export function NoDocumentPanel() {
   const { t } = useLang()
   return <div data-no-document-panel="" className="px-3 py-[18px] text-center text-xs text-muted">{t.panelNoDocument}</div>
}

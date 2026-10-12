// -- React Imports --
import type { ReactNode } from 'react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Component Imports --
import { PageViewBoundary } from './PageViewBoundary'
import { PanelBoundary } from './PanelBoundary'

// -- Type Imports --
import type { PaneId } from '../../types'

/** The panes a document is written in; the other panes show it another way (Markdown, the preview, the
 *  source). */
const WRITING_PANES: readonly PaneId[] = ['wysiwyg', 'typst-canvas']

/** One workspace pane: the writing surface gets the page view's card, any other pane the panel card,
 *  named by its label. */
export function WorkspacePaneBoundary({ paneId, label, children }: { paneId: PaneId; label: string; children: ReactNode }) {
   const { t } = useLang()
   if (WRITING_PANES.includes(paneId)) return <PageViewBoundary paneId={paneId}>{children}</PageViewBoundary>
   return (
      <PanelBoundary
         operation="render.workspace-pane"
         context={{ surface: 'workspace-pane', paneId }}
         shown={t.panelStopped.replace('{panel}', () => label)}
      >
         {children}
      </PanelBoundary>
   )
}

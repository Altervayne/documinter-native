/*
 * The Main menu: the screen that replaces the workspace while a section is open. A rail of sections on the left and
 * the section's page on the right, under the band's row 2 (the way back, the section as a tab joined to its page,
 * its verbs; see MainMenuRowTwo). Which section shows is App's view (lib/appView); this component draws it.
 *
 * The Binder, Templates and Schemas pages need what App holds (the document and tab handlers, the open schema), so App
 * builds them and passes them in. Settings takes the few values App holds that it shows (the theme and the view settings).
 */

// -- React Imports --
import type { ReactNode } from 'react'

// -- Component Imports --
import { MainMenuBoundary } from '../errors/MainMenuBoundary'
import { AboutSection } from './About'
import { ErrorLogSection } from './ErrorLog'
import { Home, type HomeOpenTab } from './Home'
import { MainMenuRail } from './MainMenuRail'
import { RecoveryCopiesSection } from './RecoveryCopies'
import { SettingsSection, type SettingsSectionProps } from './Settings'

// -- Type Imports --
import type { MainMenuSection } from '../../lib/appView'
import type { DocumentKind } from '../../types'

interface MainMenuProps {
   section:          MainMenuSection
   onSelectSection:  (section: MainMenuSection) => void
   binderName:       string
   /** Bumped when the Binder's documents change behind Home's back. */
   refreshToken:     number
   openTabs:         readonly HomeOpenTab[]
   /** A destructive verb of row 2 (Clear, Discard all) waits for its answer in the page's strip. */
   asking:           boolean
   onAsk:            (asking: boolean) => void
   onNewDocument:    (kind: DocumentKind) => void
   onOpenBinder:     () => void
   onOpenDocument:   (documentId: string) => void
   onActivateTab:    (tabKey: string) => void
   /** The Binder, Templates and Schemas pages (each in its own error boundary), built by App. */
   binderPage:       ReactNode
   templatesPage:    ReactNode
   schemasPage:      ReactNode
   /** A Ctrl+Shift+O pressed on the workspace, waiting for the rail's Binder switcher to open. */
   switcherRequested:        boolean
   onSwitcherRequestHandled: () => void
   /** The switcher's Manage Binders...: Settings, Binders. */
   onManageBinders:          () => void
   settings:                 SettingsSectionProps
}

export function MainMenu(props: MainMenuProps) {
   const { section } = props
   return (
      <div data-main-menu="" className="flex min-h-0 flex-1">
         <MainMenuRail
            section={section}
            onSelect={props.onSelectSection}
            tabCount={props.openTabs.length}
            switcherRequested={props.switcherRequested}
            onSwitcherRequestHandled={props.onSwitcherRequestHandled}
            onManageBinders={props.onManageBinders}
         />
         <div data-main-menu-page={section} className="flex min-w-0 flex-1 flex-col">
            <MainMenuBoundary resetKey={section}>
               {section === 'home' && (
                  <Home
                     binderName={props.binderName}
                     refreshToken={props.refreshToken}
                     openTabs={props.openTabs}
                     onNewDocument={props.onNewDocument}
                     onOpenBinder={props.onOpenBinder}
                     onOpenDocument={props.onOpenDocument}
                     onActivateTab={props.onActivateTab}
                  />
               )}
               {section === 'binder' && props.binderPage}
               {section === 'templates' && props.templatesPage}
               {section === 'schemas' && props.schemasPage}
               {section === 'settings' && <SettingsSection {...props.settings} />}
               {section === 'errorLog' && <ErrorLogSection asking={props.asking} onAsk={props.onAsk} />}
               {section === 'recovery' && <RecoveryCopiesSection asking={props.asking} onAsk={props.onAsk} />}
               {section === 'about' && <AboutSection />}
            </MainMenuBoundary>
         </div>
      </div>
   )
}

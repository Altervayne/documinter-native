/*
 * The one menu the Typst page keeps open at a time (useTypstCanvasMenu): a node's, the page's or a guide's.
 */

// -- Component Imports --
import { TypstGuideMenu } from './TypstGuideMenu'
import { TypstNodeMenu } from './TypstNodeMenu'
import { TypstPageMenu } from './TypstPageMenu'

// -- Type Imports --
import type { TypstCanvasMenu } from '../hooks/useTypstCanvasMenu'
import type { GuideAxis } from '../lib/typst/guideGesture'

interface TypstCanvasMenusProps {
   canvasMenu:  TypstCanvasMenu
   /** The percent the page is shown at, for the zoom's level. */
   zoomPercent: number | null
   /** A new guide at a point of the page, as a ruler drag released there lands. */
   onAddGuide:  (axis: GuideAxis, clientX: number, clientY: number) => void
}

export function TypstCanvasMenus({ canvasMenu, zoomPercent, onAddGuide }: TypstCanvasMenusProps) {
   const { menu, close } = canvasMenu
   if (menu === null) return null
   switch (menu.kind) {
      case 'guide': return <TypstGuideMenu key={menu.serial} request={menu.request} onClose={close} />
      case 'node':  return <TypstNodeMenu key={menu.serial} request={menu.request} onClose={close} />
      case 'page':  return <TypstPageMenu key={menu.serial} request={menu.request} onClose={close} zoomPercent={zoomPercent} onAddGuide={onAddGuide} />
   }
}

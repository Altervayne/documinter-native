/*
 * One canvas page drawn by itself, its chrome (TypstCanvasPage.tsx) inside a frame of its own (TypstPageFrame.tsx), the
 * way the canvas draws a page in view. For the tests of a page and of what sits on one; the canvas itself writes its
 * frames' facts for every page at once.
 */

// -- React Imports --
import { createElement, useLayoutEffect, useState } from 'react'
import type { ComponentProps } from 'react'

// -- Utils Imports --
import { createPageFrameStore, type PageFrameFacts } from '../lib/typst/pageFrames'
import { createPageHostStore, type PageHostStore } from '../lib/typst/pageHosts'
import { createPageLoadScheduler, type PageLoadScheduler } from '../lib/typst/pageLoadScheduler'

// -- Component Imports --
import { TypstCanvasPage } from './TypstCanvasPage'
import { TypstPageFrame } from './TypstPageFrame'

// #########
// # TYPES #
// #########

export type FramedCanvasPageProps = Omit<ComponentProps<typeof TypstCanvasPage>, 'scale'> & {
   displayWidthPx?: number
   standbyWidthPx?: number
   docTheme?:       'light' | 'dark'
   pageLoads?:      PageLoadScheduler
   onShown?:        (pageIndex: number, hash: string) => void
   textHosts?:      PageHostStore
}

// #############
// # COMPONENT #
// #############

export function FramedCanvasPage({ displayWidthPx, standbyWidthPx, docTheme = 'light', pageLoads, onShown, textHosts, ...chrome }: FramedCanvasPageProps) {
   const [frames] = useState(createPageFrameStore)
   const [ownLoads] = useState(createPageLoadScheduler)
   const [ownHosts] = useState(createPageHostStore)
   const { pageIndex, page, masterId } = chrome
   const facts: PageFrameFacts[] = []
   facts[pageIndex] = { page, masterId, displayWidthPx, standbyWidthPx }

   useLayoutEffect(() => {
      frames.setOnShown(onShown ?? (() => undefined))
      frames.update(facts)
   })

   return createElement(TypstPageFrame, {
      pageIndex,
      frames,
      docTheme,
      pageLoads: pageLoads ?? ownLoads,
      textHosts: textHosts ?? ownHosts,
      children:  scale => createElement(TypstCanvasPage, { ...chrome, scale }),
   })
}

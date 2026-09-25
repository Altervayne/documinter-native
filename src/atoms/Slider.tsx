/*
 * The app's range control, drawn from the theme tokens in place of the browser's range input: a track, the
 * filled part and a round thumb. Pointer drags follow the pointer with capture, so a drag that leaves the
 * track keeps going; the arrow keys step, Page Up and Down step ten times, Home and End jump to the ends.
 * `onChange` fires for every value it passes through, like the native input did.
 */

// -- React Imports --
import { useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react'

// -- Utils Imports --
import { clsx } from '../lib/clsx'
import { clampToStep } from '../lib/sliderClamp'

// -- Style Imports --
import './fieldControls.css'

// #########
// # TYPES #
// #########

interface SliderProps {
   value:      number
   min:        number
   max:        number
   step?:      number
   onChange:   (value: number) => void
   /** Called once when a drag or a key press ends, with the final value. */
   onCommit?:  (value: number) => void
   ariaLabel:  string
   disabled?:  boolean
   className?: string
   style?:     CSSProperties
   title?:     string
}

// #############
// # COMPONENT #
// #############

export function Slider({ value, min, max, step = 1, onChange, onCommit, ariaLabel, disabled, className, style, title }: SliderProps) {
   const trackRef = useRef<HTMLDivElement>(null)
   const [isDragging, setIsDragging] = useState(false)
   const span = max - min
   const ratio = span <= 0 ? 0 : Math.min(1, Math.max(0, (value - min) / span))

   function valueAtPointer(clientX: number): number {
      const rect = trackRef.current?.getBoundingClientRect()
      if (rect === undefined || rect.width === 0) return value
      return clampToStep(min + ((clientX - rect.left) / rect.width) * span, min, max, step)
   }

   function emit(next: number): void {
      if (next !== value) onChange(next)
   }

   function handlePointerDown(event: PointerEvent<HTMLDivElement>): void {
      if (disabled || event.button !== 0) return
      event.preventDefault()
      event.currentTarget.focus()
      event.currentTarget.setPointerCapture(event.pointerId)
      setIsDragging(true)
      emit(valueAtPointer(event.clientX))
   }

   function handlePointerMove(event: PointerEvent<HTMLDivElement>): void {
      if (!isDragging) return
      emit(valueAtPointer(event.clientX))
   }

   function handlePointerUp(event: PointerEvent<HTMLDivElement>): void {
      if (!isDragging) return
      event.currentTarget.releasePointerCapture?.(event.pointerId)
      setIsDragging(false)
      onCommit?.(valueAtPointer(event.clientX))
   }

   function handleKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
      if (disabled) return
      let next: number | null = null
      switch (event.key) {
         case 'ArrowRight':
         case 'ArrowUp':   next = value + step; break
         case 'ArrowLeft':
         case 'ArrowDown': next = value - step; break
         case 'PageUp':    next = value + step * 10; break
         case 'PageDown':  next = value - step * 10; break
         case 'Home':      next = min; break
         case 'End':       next = max; break
      }
      if (next === null) return
      event.preventDefault()
      const bounded = clampToStep(next, min, max, step)
      emit(bounded)
      onCommit?.(bounded)
   }

   return (
      <div
         ref={trackRef}
         role="slider"
         tabIndex={disabled ? -1 : 0}
         aria-label={ariaLabel}
         aria-valuemin={min}
         aria-valuemax={max}
         aria-valuenow={value}
         aria-disabled={disabled || undefined}
         title={title}
         className={clsx('app-slider', isDragging && 'is-dragging', disabled && 'is-disabled', className)}
         style={style}
         onPointerDown={handlePointerDown}
         onPointerMove={handlePointerMove}
         onPointerUp={handlePointerUp}
         onPointerCancel={handlePointerUp}
         onKeyDown={handleKeyDown}
      >
         <span className="app-slider-track" />
         <span className="app-slider-fill" style={{ width: `${ratio * 100}%` }} />
         <span className="app-slider-thumb" style={{ left: `${ratio * 100}%` }} />
      </div>
   )
}

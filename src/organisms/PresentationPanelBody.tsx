// -- React Imports --
import { useRef } from 'react'

// -- Library Imports --
import { Trash2, Upload, PanelTop, Columns2, AlignLeft, AlignCenter, AlignRight, ArrowLeftToLine, ArrowRightToLine } from 'lucide-react'

// -- Component / Hook Imports --
import { SliderWithNumberInput } from '../atoms/SliderWithNumberInput'
import { Checkbox } from '../atoms/Checkbox'
import { SegmentedIconToggle } from '../atoms/SegmentedIconToggle'
import { SelectMenu } from '../molecules/SelectMenu'
import { useLang } from '../contexts/LangContext'
import { useStoredChoice } from '../hooks/useStoredChoice'

// -- Lib Imports --
import { downscalePickedImage } from '../lib/imageDownscale'
import { PRESENTATION_SPACING_LINKED_CHOICE } from '../lib/panelSettings'
import {
   makeWatermark,
   makeHeader,
   applyLinkedWatermarkSpacing,
   WATERMARK_MIN_OPACITY,
   WATERMARK_MAX_OPACITY,
   WATERMARK_MIN_ROTATION,
   WATERMARK_MAX_ROTATION,
   WATERMARK_MIN_TILE_SIZE,
   WATERMARK_MAX_TILE_SIZE,
   WATERMARK_MIN_SPACING,
   WATERMARK_MAX_SPACING,
   WATERMARK_MIN_OFFSET,
   WATERMARK_MAX_OFFSET,
   WATERMARK_MIN_SIZE,
   WATERMARK_MAX_SIZE,
   WATERMARK_DEFAULT_SIZE,
   WATERMARK_DEFAULT_ASPECT_RATIO,
   HEADER_MIN_MAX_HEIGHT,
   HEADER_MAX_MAX_HEIGHT,
   HEADER_LOGO_MAX_EDGE,
   type DocPresentationExtras,
   type Watermark,
   type WatermarkPosition,
   type Header,
   type HeaderPlacement,
   type HeaderAlign,
   type HeaderLogoSide,
} from '../lib/presentation'

// #########
// # TYPES #
// #########

interface PresentationPanelBodyProps {
   /** The active document's presentation extras (undefined = none set yet). */
   presentation?: DocPresentationExtras
   /** Commit a new extras object (or undefined to clear all extras) - a real document change. */
   onChange: (next: DocPresentationExtras | undefined) => void
}

// #############
// # COMPONENT #
// #############

/**
 * The document-level Presentation editor body, chrome-free so the same form serves the floating
 * PresentationWindow (Document -> Presentation...) and a docked side panel. Its controls mutate the
 * document's `presentation` object; the live preview is the watermark rendered behind the sheet, so
 * there is deliberately no in-editor preview. Navigation lives in its own NavPanelBody, so this body
 * covers Watermark + Header only. `.doc-settings-panel` owns the scroll + padding (neutralized in doc.css).
 */
export function PresentationPanelBody({ presentation, onChange }: PresentationPanelBodyProps) {
   const watermark = presentation?.watermark
   const header = presentation?.header

   // Patch the watermark field, collapsing an emptied extras object back to undefined so no empty
   // shell lingers in storage / export.
   function updateWatermark(nextWatermark: Watermark | undefined): void {
      const nextExtras: DocPresentationExtras = { ...presentation, watermark: nextWatermark }
      if (!nextExtras.watermark) delete nextExtras.watermark
      onChange(Object.keys(nextExtras).length === 0 ? undefined : nextExtras)
   }

   // Patch the header field, same collapse-to-undefined convention as updateWatermark.
   function updateHeader(nextHeader: Header | undefined): void {
      const nextExtras: DocPresentationExtras = { ...presentation, header: nextHeader }
      if (!nextExtras.header) delete nextExtras.header
      onChange(Object.keys(nextExtras).length === 0 ? undefined : nextExtras)
   }

   return (
      <div className="doc-settings-panel flex-1 min-h-0 overflow-y-auto" style={{ padding: '0.85rem 0.95rem' }}>
         <div className="presentation-editor">
            <WatermarkSection watermark={watermark} onChange={updateWatermark} />
            <HeaderSection header={header} onChange={updateHeader} />
         </div>
      </div>
   )
}

// #####################
// # WATERMARK SECTION #
// #####################

interface WatermarkSectionProps {
   watermark: Watermark | undefined
   onChange:  (next: Watermark | undefined) => void
}

const POSITION_OPTIONS: WatermarkPosition[] = [
   'center', 'top', 'bottom', 'top-left', 'top-right', 'bottom-left', 'bottom-right',
]

function WatermarkSection({ watermark, onChange }: WatermarkSectionProps) {
   const { t } = useLang()
   const inputRef = useRef<HTMLInputElement>(null)
   // Whether the spacing sliders are linked (one "density" knob driving spacingX === spacingY) or
   // unlinked. A UI choice kept across sessions; the model always stores spacingX / spacingY independently.
   const [spacingLinked, setSpacingLinked] = useStoredChoice(PRESENTATION_SPACING_LINKED_CHOICE)

   async function handleFile(file: File | undefined): Promise<void> {
      if (!file || !file.type.startsWith('image/')) return
      const image = await downscalePickedImage(file, t.imagePickFailed)
      if (image === null) return
      const { src, width, height } = image
      const aspectRatio = height > 0 ? width / height : WATERMARK_DEFAULT_ASPECT_RATIO
      // Keep the existing settings when replacing; a fresh pick gets defaults. Either way the new
      // image's own aspect ratio wins.
      onChange(watermark ? { ...watermark, src, aspectRatio } : makeWatermark(src, aspectRatio))
   }

   const positionLabels: Record<WatermarkPosition, string> = {
      'center':       t.presentationWatermarkPositionCenter,
      'top':          t.presentationWatermarkPositionTop,
      'bottom':       t.presentationWatermarkPositionBottom,
      'top-left':     t.presentationWatermarkPositionTopLeft,
      'top-right':    t.presentationWatermarkPositionTopRight,
      'bottom-left':  t.presentationWatermarkPositionBottomLeft,
      'bottom-right': t.presentationWatermarkPositionBottomRight,
   }

   return (
      <section className="presentation-section">
         <span className="presentation-section-label">{t.presentationWatermarkSection}</span>

         {/* Hidden picker, driven by the choose / replace buttons below. */}
         <input
            ref={inputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={event => { void handleFile(event.target.files?.[0]); event.target.value = '' }}
         />

         {!watermark ? (
            // Empty state: just the picker + a hint. No watermark renders behind the sheet yet.
            <div className="presentation-empty">
               <button type="button" className="presentation-btn" onClick={() => inputRef.current?.click()}>
                  <Upload size={13} />{t.presentationWatermarkChoose}
               </button>
               <p className="presentation-hint">{t.presentationWatermarkEmptyHint}</p>
            </div>
         ) : (
            <>
               {/* A thumbnail of the chosen asset (the raw image, not the themed live watermark that
                   previews behind the sheet). */}
               <div className="presentation-thumb-row">
                  <span className="presentation-thumb" style={{ backgroundImage: `url("${watermark.src}")` }} aria-hidden="true" />
                  <div className="presentation-thumb-actions">
                     <button type="button" className="presentation-btn" onClick={() => inputRef.current?.click()}>
                        <Upload size={13} />{t.presentationWatermarkReplace}
                     </button>
                     <button type="button" className="presentation-btn presentation-btn-danger" onClick={() => onChange(undefined)}>
                        <Trash2 size={13} />{t.presentationWatermarkRemove}
                     </button>
                  </div>
               </div>

               {/* Opacity (clamped for legibility); typed/shown as a whole-number percent. */}
               <SliderWithNumberInput
                  label={t.presentationWatermarkOpacity}
                  min={WATERMARK_MIN_OPACITY}
                  max={WATERMARK_MAX_OPACITY}
                  step={0.01}
                  value={watermark.opacity}
                  displayScale={100}
                  unit="%"
                  onChange={next => onChange({ ...watermark, opacity: next })}
               />

               {/* Rotation applies to both the single and tiled watermark. */}
               <SliderWithNumberInput
                  label={t.presentationWatermarkRotation}
                  min={WATERMARK_MIN_ROTATION}
                  max={WATERMARK_MAX_ROTATION}
                  step={1}
                  value={watermark.rotation}
                  unit="Â°"
                  onChange={next => onChange({ ...watermark, rotation: next })}
               />

               {/* Position offset: a fine X/Y nudge on top of the anchor / pattern phase, composed with
                   rotation. Applies to both the single and tiled watermark. */}
               <SliderWithNumberInput
                  label={t.presentationWatermarkOffsetX}
                  min={WATERMARK_MIN_OFFSET}
                  max={WATERMARK_MAX_OFFSET}
                  step={1}
                  value={watermark.offsetX}
                  unit="px"
                  onChange={next => onChange({ ...watermark, offsetX: next })}
               />
               <SliderWithNumberInput
                  label={t.presentationWatermarkOffsetY}
                  min={WATERMARK_MIN_OFFSET}
                  max={WATERMARK_MAX_OFFSET}
                  step={1}
                  value={watermark.offsetY}
                  unit="px"
                  onChange={next => onChange({ ...watermark, offsetY: next })}
               />

               <Checkbox
                  className="presentation-toggle"
                  checked={watermark.tile}
                  onChange={tile => onChange({ ...watermark, tile })}
                  label={t.presentationWatermarkTile}
               />

               {watermark.tile ? (
                  <>
                     {/* Tile size: the rendered width of one motif; height derives from the stored
                         aspect ratio so the image is never squashed. */}
                     <SliderWithNumberInput
                        label={t.presentationWatermarkTileSize}
                        min={WATERMARK_MIN_TILE_SIZE}
                        max={WATERMARK_MAX_TILE_SIZE}
                        step={4}
                        value={watermark.tileSize}
                        unit="px"
                        onChange={next => onChange({ ...watermark, tileSize: next })}
                     />

                     {/* Spacing: linked by default (one slider drives spacingX === spacingY); "adjust axes
                         separately" unlinks it into independent horizontal / vertical sliders. */}
                     {spacingLinked ? (
                        <SliderWithNumberInput
                           label={t.presentationWatermarkSpacing}
                           min={WATERMARK_MIN_SPACING}
                           max={WATERMARK_MAX_SPACING}
                           step={2}
                           value={watermark.spacingX}
                           unit="px"
                           onChange={next => onChange(applyLinkedWatermarkSpacing(watermark, next))}
                        />
                     ) : (
                        <>
                           <SliderWithNumberInput
                              label={t.presentationWatermarkSpacingHorizontal}
                              min={WATERMARK_MIN_SPACING}
                              max={WATERMARK_MAX_SPACING}
                              step={2}
                              value={watermark.spacingX}
                              unit="px"
                              onChange={next => onChange({ ...watermark, spacingX: next })}
                           />
                           <SliderWithNumberInput
                              label={t.presentationWatermarkSpacingVertical}
                              min={WATERMARK_MIN_SPACING}
                              max={WATERMARK_MAX_SPACING}
                              step={2}
                              value={watermark.spacingY}
                              unit="px"
                              onChange={next => onChange({ ...watermark, spacingY: next })}
                           />
                        </>
                     )}

                     <Checkbox
                        className="presentation-toggle"
                        checked={!spacingLinked}
                        onChange={unlinked => {
                           setSpacingLinked(!unlinked)
                           // Re-linking collapses to a single value (spacingX wins) so the linked
                           // slider has one position to resume from.
                           if (!unlinked) onChange(applyLinkedWatermarkSpacing(watermark, watermark.spacingX))
                        }}
                        label={t.presentationWatermarkSpacingAdjustSeparately}
                     />
                  </>
               ) : (
                  <>
                     {/* Size + position apply to a single (non-tiled) image only. Size is a percent of
                         page width; height stays `auto` so the aspect ratio is preserved. */}
                     <SliderWithNumberInput
                        label={t.presentationWatermarkSize}
                        min={WATERMARK_MIN_SIZE}
                        max={WATERMARK_MAX_SIZE}
                        step={1}
                        value={watermark.size ?? WATERMARK_DEFAULT_SIZE}
                        unit="%"
                        onChange={next => onChange({ ...watermark, size: next })}
                     />

                     <div className="presentation-field">
                        <span className="presentation-field-label">{t.presentationWatermarkPosition}</span>
                        <SelectMenu<WatermarkPosition>
                           className="presentation-select"
                           ariaLabel={t.presentationWatermarkPosition}
                           value={watermark.position}
                           options={POSITION_OPTIONS.map(position => ({ value: position, label: positionLabels[position] }))}
                           onChange={position => onChange({ ...watermark, position })}
                        />
                     </div>
                  </>
               )}
            </>
         )}
      </section>
   )
}

// #####################
// # HEADER SECTION #
// #####################

interface HeaderSectionProps {
   header:   Header | undefined
   onChange: (next: Header | undefined) => void
}

function HeaderSection({ header, onChange }: HeaderSectionProps) {
   const { t } = useLang()
   const inputRef = useRef<HTMLInputElement>(null)

   async function handleFile(file: File | undefined): Promise<void> {
      if (!file || !file.type.startsWith('image/')) return
      // A logo doesn't need the watermark's full-size cap; HEADER_LOGO_MAX_EDGE keeps it small.
      const image = await downscalePickedImage(file, t.imagePickFailed, HEADER_LOGO_MAX_EDGE)
      if (image === null) return
      const { src } = image
      // Keep the existing placement / align / maxHeight when replacing; a fresh pick gets defaults.
      onChange(header ? { ...header, src } : makeHeader(src))
   }

   const isAlignIgnored = header?.placement === 'beside' && header.logoSide === 'right'

   return (
      <section className="presentation-section">
         <span className="presentation-section-label">{t.presentationHeaderSection}</span>

         {/* Hidden picker, driven by the choose / replace buttons below. */}
         <input
            ref={inputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={event => { void handleFile(event.target.files?.[0]); event.target.value = '' }}
         />

         {!header ? (
            // Empty state: just the picker + a hint. No logo renders in the header yet.
            <div className="presentation-empty">
               <button type="button" className="presentation-btn" onClick={() => inputRef.current?.click()}>
                  <Upload size={13} />{t.presentationHeaderChoose}
               </button>
               <p className="presentation-hint">{t.presentationHeaderEmptyHint}</p>
            </div>
         ) : (
            <>
               {/* A thumbnail of the chosen asset (the live logo renders in the document header,
                   following the document theme). */}
               <div className="presentation-thumb-row">
                  <span className="presentation-thumb" style={{ backgroundImage: `url("${header.src}")` }} aria-hidden="true" />
                  <div className="presentation-thumb-actions">
                     <button type="button" className="presentation-btn" onClick={() => inputRef.current?.click()}>
                        <Upload size={13} />{t.presentationHeaderReplace}
                     </button>
                     <button type="button" className="presentation-btn presentation-btn-danger" onClick={() => onChange(undefined)}>
                        <Trash2 size={13} />{t.presentationHeaderRemove}
                     </button>
                  </div>
               </div>

               {/* Placement: on its own line above the title, or inline beside it. */}
               <div className="presentation-field">
                  <span className="presentation-field-label">{t.presentationHeaderPlacement}</span>
                  <SegmentedIconToggle<HeaderPlacement>
                     ariaLabel={t.presentationHeaderPlacement}
                     value={header.placement}
                     onChange={placement => onChange({ ...header, placement })}
                     options={[
                        { value: 'above',  label: t.presentationHeaderPlacementAbove,  icon: <PanelTop size={14} /> },
                        { value: 'beside', label: t.presentationHeaderPlacementBeside, icon: <Columns2 size={14} /> },
                     ]}
                  />
               </div>

               {/* Alignment: horizontal placement of the logo (or, for "beside" + logoSide 'left', the
                   logo+title group; ignored for "beside" + logoSide 'right', which pins them to opposite ends). */}
               <div className="presentation-field">
                  <span className="presentation-field-label">{t.presentationHeaderAlign}</span>
                  <SegmentedIconToggle<HeaderAlign>
                     ariaLabel={t.presentationHeaderAlign}
                     value={header.align}
                     onChange={align => onChange({ ...header, align })}
                     options={[
                        { value: 'left',   label: t.presentationHeaderAlignLeft,   icon: <AlignLeft size={14} />,   disabled: isAlignIgnored },
                        { value: 'center', label: t.presentationHeaderAlignCenter, icon: <AlignCenter size={14} />, disabled: isAlignIgnored },
                        { value: 'right',  label: t.presentationHeaderAlignRight,  icon: <AlignRight size={14} />,  disabled: isAlignIgnored },
                     ]}
                  />
               </div>

               {/* Logo side ("beside" only): which end of the row the logo pins to. Left (default) keeps
                   logo+title grouped per `align`; right pins the logo opposite the title. */}
               {header.placement === 'beside' && (
                  <div className="presentation-field">
                     <span className="presentation-field-label">{t.presentationHeaderLogoSide}</span>
                     <SegmentedIconToggle<HeaderLogoSide>
                        ariaLabel={t.presentationHeaderLogoSide}
                        value={header.logoSide}
                        onChange={logoSide => onChange({ ...header, logoSide })}
                        options={[
                           { value: 'left',  label: t.presentationHeaderLogoSideLeft,  icon: <ArrowLeftToLine size={14} /> },
                           { value: 'right', label: t.presentationHeaderLogoSideRight, icon: <ArrowRightToLine size={14} /> },
                        ]}
                     />
                  </div>
               )}

               {/* Max height: a px cap on the rendered logo. */}
               <SliderWithNumberInput
                  label={t.presentationHeaderMaxHeight}
                  min={HEADER_MIN_MAX_HEIGHT}
                  max={HEADER_MAX_MAX_HEIGHT}
                  step={2}
                  value={header.maxHeight}
                  unit="px"
                  onChange={next => onChange({ ...header, maxHeight: next })}
               />
            </>
         )}
      </section>
   )
}

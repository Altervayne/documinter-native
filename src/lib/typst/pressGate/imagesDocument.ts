/*
 * The images from data pass test, built by hand as a model (no UI): a logo sheet whose images read their files from
 * the data. A poster at the root reads the fair's poster and has no image of its own, so nothing prints without one.
 * Its cards repeat over `exhibitors`, each with a logo frame (an image frame of set size, fit contain) reading the
 * item's logo over a gray image of its own. A grid row repeats over `photos`, an array of plain image paths, each
 * cell's image reading the item itself over the same gray image. Three sample images: a PNG logo (4 x 2 px), an SVG
 * logo (10 x 5) and a PNG poster (2 x 4); the gray fallback is 3 x 3, so a page's images tell which file printed.
 * Four samples: Spring fair (each held image, then every hostile or empty value Sable listed), Missing logo (a
 * well-formed path to a file the document does not hold: the preview prints the fallback, a compile of the folder
 * stops), No images (nothing given: every frame prints its fallback, the poster nothing), and Inline images (one data
 * URI of each type the page draws, each its own size and color, then data URIs that fall back, and a path beside them).
 */

// -- Utils Imports --
import { FIELD_CHIP_TEXT } from '../../inline'
import { typstPageWords } from '../pageWords'

// -- Type Imports --
import type { InlineRun } from '../../../types'
import type { TypstEnvelope } from '../emitDocument'
import type { AssetHash, BlockNode, DataField, DataSample, GridNode, PlacedNode, RepeatNode, SampleImage, TypstAsset, TypstDocument } from '../model/types'

// #############
// # CONSTANTS #
// #############

/** The nodes reading images. */
export const POSTER_ID = 'fair-poster'
export const CARDS_ID = 'exhibitor-cards'
export const LOGO_FRAME_ID = 'card-logo'
export const LOGO_ID = 'card-logo-image'
export const PHOTOS_ID = 'photos-row'
export const PHOTO_ID = 'photo-image'

/** The images, as data URLs, and their asset keys (the hash of a raster's bytes, of an SVG's data URL). */
export const LOGO_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAIAAADwyuo0AAAAEElEQVR42mM4IKMBRwzIHABuegghU2oI+QAAAABJRU5ErkJggg=='
export const LOGO_SVG = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMCIgaGVpZ2h0PSI1IiB2aWV3Qm94PSIwIDAgMTAgNSI+PHJlY3Qgd2lkdGg9IjEwIiBoZWlnaHQ9IjUiIGZpbGw9IiMxYTVmYjQiLz48L3N2Zz4='
export const POSTER_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAAECAIAAAArjXluAAAAEElEQVR42mNQW5QJRAzYKACDdAmJbuFxnwAAAABJRU5ErkJggg=='
export const FALLBACK_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAMAAAADCAIAAADZSiLoAAAAEUlEQVR42mOYNXMaBDFgYQEA8UEQEuMpBl8AAAAASUVORK5CYII='

export const IMAGE_KEYS = {
   logoPng:  '5b298b4099d3826d732a63fb00a39918',
   logoSvg:  'b119b3f2688083d087265898ec4e8e52',
   poster:   'acd1a99fc2018e28760df5d17072c5a5',
   fallback: '7d53cd57942aca5095c678b02269b0e7',
} as const

/** Images the data carries as data URIs, one per type the page draws: PNG 5 x 2 px, JPEG 6 x 3, GIF 7 x 2, WebP
 *  8 x 3 and SVG 9 x 2, each of one color (magenta, cyan, orange, violet, brown) so a page tells which printed. */
export const DATA_URIS = {
   png:  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAUAAAACCAIAAAAfCIEKAAAAEklEQVR42mM8wXCCAQkwMaACAC9AAZQXLQ51AAAAAElFTkSuQmCC',
   jpeg: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAIBAQEBAQIBAQECAgICAgQDAgICAgUEBAMEBgUGBgYFBgYGBwkIBgcJBwYGCAsICQoKCgoKBggLDAsKDAkKCgr/2wBDAQICAgICAgUDAwUKBwYHCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgr/wAARCAADAAYDAREAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAABv/EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAVAQEBAAAAAAAAAAAAAAAAAAAICf/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AGBEI3v/2Q==',
   gif:  'data:image/gif;base64,R0lGODdhBwACAIEAAP+AAAAAAAAAAAAAACwAAAAABwACAAAICAABCBxIkGBAADs=',
   webp: 'data:image/webp;base64,UklGRhwAAABXRUJQVlA4TBAAAAAvB4AAAAcQBex//wMR0f8A',
   svg:  'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI5IiBoZWlnaHQ9IjIiIHZpZXdCb3g9IjAgMCA5IDIiPjxyZWN0IHdpZHRoPSI5IiBoZWlnaHQ9IjIiIGZpbGw9IiM1YTNjMWUiLz48L3N2Zz4=',
} as const

/** The paths the sample images are held at. */
export const IMAGE_PATHS = {
   logoPng: 'samples/atelier-pli.png',
   logoSvg: 'samples/encres-delorme.svg',
   poster:  'samples/poster.png',
} as const

/** A well-formed path to a file the document does not hold. */
export const UNKNOWN_LOGO = 'samples/unknown-logo.png'

/** The ids of the three samples. */
export const IMAGE_SAMPLES = { spring: 'spring-fair', missing: 'missing-logo', none: 'no-images', inline: 'inline-images' } as const

const FIELDS: DataField[] = [
   { key: 'fair', type: 'object', fields: [{ key: 'name', type: 'string' }, { key: 'poster', type: 'image' }] },
   { key: 'exhibitors', type: 'array', itemType: 'object', fields: [{ key: 'name', type: 'string' }, { key: 'logo', type: 'image' }] },
   { key: 'photos', type: 'array', itemType: 'image' },
]

// The held logos, then every value Sable showed must fall back: null, empty, a step out of the folder, a device
// name, a drive, a URL, a backslash, an absent key, a number, a trailing space.
const EXHIBITORS = [
   { name: 'Atelier Pli', logo: IMAGE_PATHS.logoPng },
   { name: 'Encres Delorme', logo: IMAGE_PATHS.logoSvg },
   { name: 'Reliure Ferrand', logo: null },
   { name: 'Studio Grain', logo: '' },
   { name: 'Papeterie du Rhone', logo: `../${IMAGE_PATHS.logoPng}` },
   { name: 'Les Cahiers Bleus', logo: 'con.png' },
   { name: 'Moulin Vallis', logo: 'C:/logo.png' },
   { name: 'Encre et Plume', logo: 'https://example.com/logo.png' },
   { name: 'Papiers Anciens', logo: IMAGE_PATHS.logoPng.replace('/', '\\') },
   { name: 'Atelier Sans Logo' },
   { name: 'Imprimerie 42', logo: 42 },
   { name: 'Le Relieur', logo: `${IMAGE_PATHS.logoPng} ` },
]

function sampleJson(data: object): string {
   return `${JSON.stringify(data, null, 2)}\n`
}

/** Each held image, then values that print the fallback. */
export const SPRING_SAMPLE_JSON = sampleJson({
   fair:       { name: 'Spring fair', poster: IMAGE_PATHS.poster },
   exhibitors: EXHIBITORS,
   photos:     [IMAGE_PATHS.poster, 7, IMAGE_PATHS.logoPng, 'samples/nul'],
})

/** One logo names a file the document does not hold. */
export const MISSING_SAMPLE_JSON = sampleJson({
   fair:       { name: 'Spring fair' },
   exhibitors: [{ name: 'Atelier Pli', logo: IMAGE_PATHS.logoPng }, { name: 'Encres Delorme', logo: UNKNOWN_LOGO }],
   photos:     [],
})

/** No image anywhere. */
export const NO_IMAGES_SAMPLE_JSON = sampleJson({
   fair:       { name: 'Autumn fair' },
   exhibitors: [{ name: 'Atelier Pli' }, { name: 'Encres Delorme' }],
   photos:     [],
})

// A data URI of each type, then data URIs that fall back: a type the page does not draw (jpg, bmp), a type in upper
// case, a value that is not an image, no base64 marker, an empty payload, a trailing space.
const INLINE_EXHIBITORS = [
   { name: 'Atelier Pli', logo: DATA_URIS.png },
   { name: 'Encres Delorme', logo: DATA_URIS.jpeg },
   { name: 'Reliure Ferrand', logo: DATA_URIS.gif },
   { name: 'Studio Grain', logo: DATA_URIS.webp },
   { name: 'Papeterie du Rhone', logo: DATA_URIS.jpeg.replace('image/jpeg', 'image/jpg') },
   { name: 'Les Cahiers Bleus', logo: 'data:image/bmp;base64,Qk0=' },
   { name: 'Moulin Vallis', logo: DATA_URIS.png.replace('image/png', 'IMAGE/PNG') },
   { name: 'Encre et Plume', logo: 'data:text/plain;base64,TG9nbw==' },
   { name: 'Papiers Anciens', logo: DATA_URIS.png.replace(';base64', '') },
   { name: 'Atelier Sans Logo', logo: 'data:image/png;base64,' },
   { name: 'Le Relieur', logo: `${DATA_URIS.png} ` },
]

/** Data URIs of each type and data URIs that fall back, a sample image's path beside them. */
export const INLINE_SAMPLE_JSON = sampleJson({
   fair:       { name: 'Inline fair', poster: DATA_URIS.svg },
   exhibitors: INLINE_EXHIBITORS,
   photos:     [DATA_URIS.png, IMAGE_PATHS.poster, DATA_URIS.svg],
})

const SAMPLES: DataSample[] = [
   { id: IMAGE_SAMPLES.spring, name: 'Spring fair', json: SPRING_SAMPLE_JSON },
   { id: IMAGE_SAMPLES.missing, name: 'Missing logo', json: MISSING_SAMPLE_JSON },
   { id: IMAGE_SAMPLES.none, name: 'No images', json: NO_IMAGES_SAMPLE_JSON },
   { id: IMAGE_SAMPLES.inline, name: 'Inline images', json: INLINE_SAMPLE_JSON },
]

const SAMPLE_IMAGES: SampleImage[] = [
   { path: IMAGE_PATHS.logoPng, asset: IMAGE_KEYS.logoPng },
   { path: IMAGE_PATHS.logoSvg, asset: IMAGE_KEYS.logoSvg },
   { path: IMAGE_PATHS.poster, asset: IMAGE_KEYS.poster, originalWidthPx: 4960, originalHeightPx: 9920 },
]

const ASSETS: Record<AssetHash, TypstAsset> = {
   [IMAGE_KEYS.logoPng]:  { src: LOGO_PNG, widthPx: 4, heightPx: 2 },
   [IMAGE_KEYS.logoSvg]:  { src: LOGO_SVG, widthPx: 10, heightPx: 5 },
   [IMAGE_KEYS.poster]:   { src: POSTER_PNG, widthPx: 2, heightPx: 4 },
   [IMAGE_KEYS.fallback]: { src: FALLBACK_PNG, widthPx: 3, heightPx: 3 },
}

// ###########
// # HELPERS #
// ###########

function chip(path: string): InlineRun {
   return { text: FIELD_CHIP_TEXT, field: path }
}

/** A card: the logo frame in its top right corner, then the exhibitor's name. */
function cardTemplate(): (PlacedNode | BlockNode)[] {
   const logo: PlacedNode = {
      kind: 'placed', id: LOGO_FRAME_ID, label: 'Logo',
      dx: { unit: 'mm', value: 60 }, dy: { unit: 'mm', value: 0 },
      width: { unit: 'mm', value: 20 }, height: { unit: 'mm', value: 10 },
      body: [{ kind: 'block', id: LOGO_ID, type: 'image', asset: IMAGE_KEYS.fallback, fit: 'contain', from: { image: 'exhibitors[].logo' } }],
   }
   return [logo, { kind: 'block', id: 'card-name', type: 'h4', richText: [chip('exhibitors[].name')] }]
}

/** One grid row per photo, its image reading the item itself over the gray image. */
function photosRow(): GridNode {
   return {
      kind: 'grid', id: PHOTOS_ID,
      columns: [{ kind: 'length', length: { unit: 'mm', value: 30 } }],
      cells: [{ id: 'photo-cell', body: [{ kind: 'block', id: PHOTO_ID, type: 'image', asset: IMAGE_KEYS.fallback, blockWidth: 50, from: { image: 'photos[]' } }] }],
      repeat: { array: 'photos' },
   }
}

// ##############
// # PUBLIC API #
// ##############

/** The logo sheet, showing `activeSample` (Spring fair by default). */
export function buildImagesDocument(activeSample: string = IMAGE_SAMPLES.spring): TypstDocument {
   const cards: RepeatNode = { kind: 'repeat', id: CARDS_ID, array: 'exhibitors', body: cardTemplate() }
   return {
      styles:  { base: 'plain', text: { lang: 'en', sizePt: 10 } },
      masters: [{ id: 'sheet', name: 'Sheet', paper: 'a4', margins: { top: 20, right: 20, bottom: 20, left: 20 }, items: [] }],
      flow:    [
         { kind: 'title', id: 'title', richText: [chip('fair.name')] },
         { kind: 'block', id: POSTER_ID, type: 'image', blockWidth: 30, from: { image: 'fair.poster' } },
         cards,
         photosRow(),
      ],
      assets:  { ...ASSETS },
      press:   { fields: FIELDS, samples: SAMPLES, activeSample, images: SAMPLE_IMAGES },
   }
}

/** The envelope the sheet is exported under. */
export function imagesEnvelope(): TypstEnvelope {
   return { title: 'Logo sheet', docTheme: 'light', docAccent: '#2dcea8', pageWords: typstPageWords('en', 'en') }
}

/** The compiler's file of each raster the preview names, as the asset table would give it. */
export function imagesAssetPath(dataUrl: string): string | null {
   const key = Object.entries(ASSETS).find(([, asset]) => asset.src === dataUrl)?.[0]
   return key === undefined || !dataUrl.startsWith('data:image/png') ? null : `/assets/${key}.png`
}

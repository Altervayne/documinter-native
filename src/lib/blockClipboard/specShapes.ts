/*
 * The shapes of the specs a block editor owns, as the clipboard reader holds them: a graph, a diagram and an image
 * markup overlay. Each one is checked key by key and value by value, so a renderer never meets a field of the wrong
 * type. The values a renderer already clamps (a sample count, a bin count) are checked as numbers only.
 */

// -- Utils Imports --
import { VALID_EDGE_ARROWS, VALID_EDGE_ROUTINGS, VALID_NODE_SHAPES } from '../diagram/types'
import { VALID_MARKUP_KINDS } from '../imageMarkup/types'
import {
   eachOf, expectBoolean, expectId, expectKeys, expectNumber, expectObject, expectOneOf, expectString, optional,
} from './shapeChecks'

// -- Type Imports --
import type { GraphType, OverlayKind } from '../graph/types'
import type { MarkupElementKind } from '../imageMarkup/types'
import type { JsonObject } from './shapeChecks'

// #############
// # CONSTANTS #
// #############

const GRAPH_TYPES: ReadonlySet<string> = new Set(Object.keys({
   'bar': true, 'bar-grouped': true, 'bar-stacked': true, 'line': true, 'area': true, 'pie': true, 'donut': true,
   'function': true, 'scatter': true, 'histogram': true,
} satisfies Record<GraphType, true>))

const OVERLAY_KINDS: ReadonlySet<string> = new Set(Object.keys({
   mean: true, median: true, trend: true, reference: true, equation: true, stddev: true, range: true, movingAverage: true,
} satisfies Record<OverlayKind, true>))

const ORIENTATIONS: ReadonlySet<string> = new Set(['horizontal', 'vertical'])
const TREND_FITS:   ReadonlySet<string> = new Set(['linear', 'polynomial', 'exponential', 'logarithmic', 'power'])
const Y_SCALES:     ReadonlySet<string> = new Set(['linear', 'log'])
const SOURCE_ORIENTS: ReadonlySet<string> = new Set(['columns', 'rows'])

const OPTION_STRINGS  = ['title', 'xLabel', 'yLabel'] as const
const OPTION_BOOLEANS = ['legend', 'showValues', 'showPoints', 'barPeakLine'] as const
const OPTION_NUMBERS  = ['donutHole', 'yMin', 'yMax', 'barWidth', 'lineWidth', 'areaFillOpacity'] as const

const MARKUP_STYLES:        ReadonlySet<string> = new Set(['solid', 'dashed', 'dotted'])
const MARKUP_ARROWHEADS:    ReadonlySet<string> = new Set(['full', 'chevron'])
const MARKUP_HEAD_POSITIONS: ReadonlySet<string> = new Set(['end', 'middle'])

const MARKUP_BASE_KEYS = ['id', 'kind', 'stroke', 'strokeWidth', 'fill', 'fillOpacity', 'strokeStyle']

/** Per element kind: the numbers and strings it requires, and the optional keys it may carry beside the base ones. */
const MARKUP_FIELDS: Record<MarkupElementKind, { numbers: string[]; strings: string[]; optional: string[] }> = {
   rect:     { numbers: ['x', 'y', 'w', 'h'], strings: [], optional: ['radius'] },
   ellipse:  { numbers: ['x', 'y', 'w', 'h'], strings: [], optional: [] },
   line:     { numbers: ['x1', 'y1', 'x2', 'y2'], strings: [], optional: [] },
   arrow:    { numbers: ['x1', 'y1', 'x2', 'y2'], strings: [], optional: ['arrowhead', 'arrowheadPosition'] },
   text:     { numbers: ['x', 'y'], strings: ['text'], optional: ['fontSize', 'textColor', 'background'] },
   callout:  { numbers: ['x', 'y', 'w', 'h', 'tipX', 'tipY'], strings: ['text'], optional: ['fontSize', 'textColor'] },
   freehand: { numbers: [], strings: [], optional: ['points'] },
}

// ###########
// # HELPERS #
// ###########

function checkPoint(value: unknown, path: string): void {
   const point = expectObject(value, path)
   expectKeys(point, path, ['x', 'y'])
   expectNumber(point.x, `${path}.x`)
   expectNumber(point.y, `${path}.y`)
}

function checkNumberOrNull(value: unknown, path: string): void {
   if (value !== null) expectNumber(value, path)
}

function checkStringOrNull(value: unknown, path: string): void {
   if (value !== null) expectString(value, path)
}

function checkNamedSeries(value: unknown, path: string, keys: readonly string[]): JsonObject {
   const series = expectObject(value, path)
   expectKeys(series, path, keys)
   expectString(series.name, `${path}.name`)
   optional(series, 'color', path, expectString)
   return series
}

// #########
// # GRAPH #
// #########

function checkGraphData(value: unknown, path: string): void {
   const data = expectObject(value, path)
   expectKeys(data, path, ['labels', 'series', 'categoryColors'])
   eachOf(data.labels, `${path}.labels`, expectString)
   eachOf(data.series, `${path}.series`, (entry, seriesPath) => {
      const series = checkNamedSeries(entry, seriesPath, ['name', 'values', 'color'])
      eachOf(series.values, `${seriesPath}.values`, checkNumberOrNull)
   })
   // A sparse list is written with null in its holes.
   optional(data, 'categoryColors', path, (colors, colorsPath) => eachOf(colors, colorsPath, checkStringOrNull))
}

function checkOverlay(value: unknown, path: string): void {
   const overlay = expectObject(value, path)
   expectKeys(overlay, path, ['kind', 'series', 'value', 'orientation', 'label', 'showEquation', 'sigma', 'window', 'fit', 'degree', 'expression'])
   expectOneOf(overlay.kind, `${path}.kind`, OVERLAY_KINDS)
   optional(overlay, 'series', path, (series, seriesPath) => { if (series !== 'all') expectNumber(series, seriesPath) })
   for (const key of ['value', 'sigma', 'window', 'degree']) optional(overlay, key, path, expectNumber)
   optional(overlay, 'orientation', path, (orientation, orientationPath) => expectOneOf(orientation, orientationPath, ORIENTATIONS))
   optional(overlay, 'fit', path, (fit, fitPath) => expectOneOf(fit, fitPath, TREND_FITS))
   for (const key of ['label', 'expression']) optional(overlay, key, path, expectString)
   optional(overlay, 'showEquation', path, expectBoolean)
}

function checkGraphOptions(value: unknown, path: string): void {
   const options = expectObject(value, path)
   expectKeys(options, path, [...OPTION_STRINGS, ...OPTION_BOOLEANS, ...OPTION_NUMBERS, 'overlays', 'yScale', 'axisOrigin'])
   for (const key of OPTION_STRINGS) optional(options, key, path, expectString)
   for (const key of OPTION_BOOLEANS) optional(options, key, path, expectBoolean)
   for (const key of OPTION_NUMBERS) optional(options, key, path, expectNumber)
   optional(options, 'overlays', path, (overlays, overlaysPath) => eachOf(overlays, overlaysPath, checkOverlay))
   optional(options, 'yScale', path, (scale, scalePath) => expectOneOf(scale, scalePath, Y_SCALES))
   optional(options, 'axisOrigin', path, checkPoint)
}

function checkGraphSource(value: unknown, path: string): void {
   const source = expectObject(value, path)
   expectKeys(source, path, ['handle', 'labelColumn', 'orient'])
   expectId(source.handle, `${path}.handle`)
   optional(source, 'labelColumn', path, expectNumber)
   optional(source, 'orient', path, (orient, orientPath) => expectOneOf(orient, orientPath, SOURCE_ORIENTS))
}

function checkFunctionPlot(value: unknown, path: string): void {
   const plot = expectObject(value, path)
   expectKeys(plot, path, ['domain', 'equations'])
   const domain = expectObject(plot.domain, `${path}.domain`)
   expectKeys(domain, `${path}.domain`, ['xMin', 'xMax', 'samples'])
   for (const key of ['xMin', 'xMax', 'samples']) expectNumber(domain[key], `${path}.domain.${key}`)
   eachOf(plot.equations, `${path}.equations`, (entry, equationPath) => {
      const equation = checkNamedSeries(entry, equationPath, ['name', 'expression', 'color'])
      expectString(equation.expression, `${equationPath}.expression`)
   })
}

function checkScatterPlot(value: unknown, path: string): void {
   const plot = expectObject(value, path)
   expectKeys(plot, path, ['series'])
   eachOf(plot.series, `${path}.series`, (entry, seriesPath) => {
      const series = checkNamedSeries(entry, seriesPath, ['name', 'color', 'points'])
      eachOf(series.points, `${seriesPath}.points`, checkPoint)
   })
}

function checkHistogramData(value: unknown, path: string): void {
   const histogram = expectObject(value, path)
   expectKeys(histogram, path, ['samples', 'bins', 'name', 'color'])
   eachOf(histogram.samples, `${path}.samples`, expectNumber)
   optional(histogram, 'bins', path, expectNumber)
   optional(histogram, 'name', path, expectString)
   optional(histogram, 'color', path, expectString)
}

// ##############
// # PUBLIC API #
// ##############

export function checkGraphSpec(value: unknown, path: string): void {
   const spec = expectObject(value, path)
   expectKeys(spec, path, ['type', 'data', 'options', 'source', 'functionPlot', 'scatterPlot', 'histogramData'])
   expectOneOf(spec.type, `${path}.type`, GRAPH_TYPES)
   checkGraphData(spec.data, `${path}.data`)
   checkGraphOptions(spec.options, `${path}.options`)
   optional(spec, 'source', path, checkGraphSource)
   optional(spec, 'functionPlot', path, checkFunctionPlot)
   optional(spec, 'scatterPlot', path, checkScatterPlot)
   optional(spec, 'histogramData', path, checkHistogramData)
}

export function checkDiagramSpec(value: unknown, path: string): void {
   const spec = expectObject(value, path)
   expectKeys(spec, path, ['nodes', 'edges', 'options'])
   eachOf(spec.nodes, `${path}.nodes`, (entry, nodePath) => {
      const node = expectObject(entry, nodePath)
      expectKeys(node, nodePath, ['id', 'x', 'y', 'width', 'height', 'shape', 'label', 'fill', 'stroke', 'textColor'])
      expectId(node.id, `${nodePath}.id`)
      for (const key of ['x', 'y', 'width', 'height']) expectNumber(node[key], `${nodePath}.${key}`)
      expectOneOf(node.shape, `${nodePath}.shape`, VALID_NODE_SHAPES)
      expectString(node.label, `${nodePath}.label`)
      for (const key of ['fill', 'stroke', 'textColor']) optional(node, key, nodePath, expectString)
   })
   eachOf(spec.edges, `${path}.edges`, (entry, edgePath) => {
      const edge = expectObject(entry, edgePath)
      expectKeys(edge, edgePath, ['id', 'from', 'to', 'label', 'arrow', 'routing', 'waypoints', 'stroke', 'dashed'])
      for (const key of ['id', 'from', 'to']) expectId(edge[key], `${edgePath}.${key}`)
      for (const key of ['label', 'stroke']) optional(edge, key, edgePath, expectString)
      optional(edge, 'arrow', edgePath, (arrow, arrowPath) => expectOneOf(arrow, arrowPath, VALID_EDGE_ARROWS))
      optional(edge, 'routing', edgePath, (routing, routingPath) => expectOneOf(routing, routingPath, VALID_EDGE_ROUTINGS))
      optional(edge, 'waypoints', edgePath, (waypoints, waypointsPath) => eachOf(waypoints, waypointsPath, checkPoint))
      optional(edge, 'dashed', edgePath, expectBoolean)
   })
   const options = expectObject(spec.options, `${path}.options`)
   expectKeys(options, `${path}.options`, ['title', 'canvas'])
   optional(options, 'title', `${path}.options`, expectString)
   optional(options, 'canvas', `${path}.options`, (canvasValue, canvasPath) => {
      const canvas = expectObject(canvasValue, canvasPath)
      expectKeys(canvas, canvasPath, ['width', 'height'])
      expectNumber(canvas.width, `${canvasPath}.width`)
      expectNumber(canvas.height, `${canvasPath}.height`)
   })
}

export function checkMarkupOverlay(value: unknown, path: string): void {
   const overlay = expectObject(value, path)
   expectKeys(overlay, path, ['width', 'height', 'elements'])
   expectNumber(overlay.width, `${path}.width`)
   expectNumber(overlay.height, `${path}.height`)
   eachOf(overlay.elements, `${path}.elements`, (entry, elementPath) => {
      const element = expectObject(entry, elementPath)
      const kind = expectOneOf(element.kind, `${elementPath}.kind`, VALID_MARKUP_KINDS) as MarkupElementKind
      const fields = MARKUP_FIELDS[kind]
      expectKeys(element, elementPath, [...MARKUP_BASE_KEYS, ...fields.numbers, ...fields.strings, ...fields.optional])
      expectId(element.id, `${elementPath}.id`)
      for (const key of ['stroke', 'fill']) optional(element, key, elementPath, expectString)
      for (const key of ['strokeWidth', 'fillOpacity', 'radius', 'fontSize']) optional(element, key, elementPath, expectNumber)
      optional(element, 'strokeStyle', elementPath, (style, stylePath) => expectOneOf(style, stylePath, MARKUP_STYLES))
      for (const key of fields.numbers) expectNumber(element[key], `${elementPath}.${key}`)
      for (const key of fields.strings) expectString(element[key], `${elementPath}.${key}`)
      for (const key of ['textColor', 'background']) optional(element, key, elementPath, expectString)
      optional(element, 'arrowhead', elementPath, (head, headPath) => expectOneOf(head, headPath, MARKUP_ARROWHEADS))
      optional(element, 'arrowheadPosition', elementPath, (position, positionPath) => expectOneOf(position, positionPath, MARKUP_HEAD_POSITIONS))
      if (kind === 'freehand') eachOf(element.points, `${elementPath}.points`, checkPoint)
   })
}

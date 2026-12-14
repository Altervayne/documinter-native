/*
 * The checks the clipboard reader is built from: each one either returns the value as the type it expects or
 * throws a MalformedBlocksError naming the path of the fault, so the first fault refuses the whole payload.
 */

// #########
// # TYPES #
// #########

export type JsonObject = Record<string, unknown>

export class MalformedBlocksError extends Error {
   readonly path: string

   constructor(path: string, reason: string) {
      super(reason)
      this.path = path
   }
}

// ##############
// # PUBLIC API #
// ##############

export function fail(path: string, reason: string): never {
   throw new MalformedBlocksError(path, reason)
}

export function expectObject(value: unknown, path: string): JsonObject {
   if (value === null || typeof value !== 'object' || Array.isArray(value)) fail(path, 'expected an object')
   return value as JsonObject
}

export function expectKeys(object: JsonObject, path: string, allowed: readonly string[]): void {
   for (const key of Object.keys(object)) {
      if (!allowed.includes(key)) fail(`${path}.${key}`, 'unknown key')
   }
}

export function expectArray(value: unknown, path: string): unknown[] {
   if (!Array.isArray(value)) fail(path, 'expected an array')
   return value
}

export function expectString(value: unknown, path: string): string {
   if (typeof value !== 'string') fail(path, 'expected a string')
   return value
}

export function expectId(value: unknown, path: string): string {
   if (expectString(value, path).trim() === '') fail(path, 'expected a non-empty id')
   return value as string
}

export function expectNumber(value: unknown, path: string): number {
   if (typeof value !== 'number' || !Number.isFinite(value)) fail(path, 'expected a finite number')
   return value
}

export function expectBoolean(value: unknown, path: string): boolean {
   if (typeof value !== 'boolean') fail(path, 'expected a boolean')
   return value
}

export function expectTrue(value: unknown, path: string): void {
   if (value !== true) fail(path, 'expected true')
}

export function expectOneOf(value: unknown, path: string, allowed: ReadonlySet<string>): string {
   if (typeof value !== 'string' || !allowed.has(value)) fail(path, 'unexpected value')
   return value
}

/** Runs `check` on the field when the object has it. */
export function optional(object: JsonObject, key: string, path: string, check: (value: unknown, path: string) => unknown): void {
   if (key in object) check(object[key], `${path}.${key}`)
}

/** Runs `check` on every entry of an array. */
export function eachOf(value: unknown, path: string, check: (entry: unknown, path: string) => unknown): void {
   expectArray(value, path).forEach((entry, index) => check(entry, `${path}[${index}]`))
}

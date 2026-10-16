/*
 * The checked-in folders of the Press pass test, read and written by the Vitest suites that produce them and
 * compiled by the native suite (typst_press_gate_tests.rs, typst_rules_gate_tests.rs). A folder written by a
 * test must match the checked-in one file for file; run with UPDATE_PRESS_GATE=1 to write the folders again
 * after a deliberate change. Test support only: it reads the disk through Node.
 */

// -- Library Imports --
import { expect } from 'vitest'

interface GoldenFileSystem {
   readFileSync:  (path: URL) => Uint8Array
   writeFileSync: (path: URL, data: Uint8Array) => void
   mkdirSync:     (path: URL, options: { recursive: true }) => void
   rmSync:        (path: URL, options: { recursive: true; force: true }) => void
   readdirSync:   (path: URL, options: { recursive: true }) => string[]
   statSync:      (path: URL) => { isFile: () => boolean }
}

// A variable module name keeps the Node module out of the app's type program, which has no Node types.
const NODE_FILE_SYSTEM = 'node:fs'
const fileSystem = await import(/* @vite-ignore */ NODE_FILE_SYSTEM) as GoldenFileSystem

/** The folder every checked-in gate folder sits in. */
export const GATE_FOLDER = new URL('../../../../src-tauri/tests/press-gate/', import.meta.url)

const UPDATE = Boolean((import.meta.env as Record<string, unknown>).UPDATE_PRESS_GATE)

const decoder = new TextDecoder()

function readGolden(folder: URL): Map<string, Uint8Array> {
   const found = new Map<string, Uint8Array>()
   for (const name of fileSystem.readdirSync(folder, { recursive: true })) {
      const path = name.replaceAll('\\', '/')
      const url = new URL(path, folder)
      if (fileSystem.statSync(url).isFile()) found.set(path, fileSystem.readFileSync(url))
   }
   return found
}

function writeGolden(folder: URL, files: Map<string, Uint8Array>): void {
   fileSystem.rmSync(folder, { recursive: true, force: true })
   for (const [path, bytes] of files) {
      const url = new URL(path, folder)
      fileSystem.mkdirSync(new URL('.', url), { recursive: true })
      fileSystem.writeFileSync(url, bytes)
   }
}

/** Holds `files` to the checked-in folder, file for file (written first when updating). */
export function expectGolden(folder: URL, files: Map<string, Uint8Array>): void {
   if (UPDATE) writeGolden(folder, files)
   const golden = readGolden(folder)
   expect([...golden.keys()].sort()).toEqual([...files.keys()].sort())
   for (const [path, bytes] of files) expect(decoder.decode(golden.get(path)), path).toBe(decoder.decode(bytes))
}

/** A checked-in file of src-tauri/tests (beside the gate folders), as text. */
export function readTestsFile(path: string): string {
   return decoder.decode(fileSystem.readFileSync(new URL(`../${path}`, GATE_FOLDER)))
}

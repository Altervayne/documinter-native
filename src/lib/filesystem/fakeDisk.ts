/*
 * A disk in memory for the backend's tests: what plugin-fs does with files and folders, a failing rename onto a folder
 * that exists included. `failOn` makes one call fail; `events` lists the calls that changed something.
 */

// -- Type Imports --
import type { DirEntry } from '@tauri-apps/plugin-fs'

type DiskCall = 'readTextFile' | 'writeTextFile' | 'rename' | 'remove' | 'mkdir' | 'readDir'

const files = new Map<string, string>()
const directories = new Set<string>()

export const disk = {
   files,
   directories,
   events: [] as string[],
   failOn: null as ((call: DiskCall, path: string, target?: string) => boolean) | null,
   reset(root: string): void {
      files.clear()
      directories.clear()
      directories.add(root)
      disk.events = []
      disk.failOn = null
   },
   /** The paths of the files under a folder, sorted. */
   under(directory: string): string[] {
      return [...files.keys()].filter(path => path.startsWith(`${directory}/`)).sort()
   },
}

const missing = (path: string): string => `failed to open file at path: ${path} (os error 2)`

function check(call: DiskCall, path: string, target?: string): void {
   if (disk.failOn?.(call, path, target) === true) throw `${call} refused: ${path} (os error 32)`
}

function isThere(path: string): boolean {
   return files.has(path) || directories.has(path)
}

function parentOf(path: string): string {
   return path.slice(0, path.lastIndexOf('/'))
}

export const fakeFileSystem = {
   exists: async (path: string): Promise<boolean> => isThere(path),
   mkdir: async (path: string): Promise<void> => {
      check('mkdir', path)
      if (!directories.has(path)) disk.events.push(`mkdir ${path}`)
      for (let directory = path; directory.includes('/'); directory = parentOf(directory)) directories.add(directory)
   },
   readDir: async (path: string): Promise<DirEntry[]> => {
      check('readDir', path)
      if (!directories.has(path)) throw missing(path)
      const inside = (candidate: string): boolean => candidate !== path && parentOf(candidate) === path
      const entry = (candidate: string, isFile: boolean): DirEntry => ({ name: candidate.slice(path.length + 1), isFile, isDirectory: !isFile, isSymlink: false })
      return [
         ...[...directories].filter(inside).map(directory => entry(directory, false)),
         ...[...files.keys()].filter(inside).map(file => entry(file, true)),
      ]
   },
   readTextFile: async (path: string): Promise<string> => {
      check('readTextFile', path)
      const text = files.get(path)
      if (text === undefined) throw missing(path)
      return text
   },
   readFile: async (path: string): Promise<Uint8Array> => { throw missing(path) },
   writeFile: async (): Promise<void> => {},
   writeTextFile: async (path: string, text: string): Promise<void> => {
      check('writeTextFile', path)
      if (!directories.has(parentOf(path))) throw missing(path)
      files.set(path, text)
      disk.events.push(`write ${path}`)
   },
   remove: async (path: string): Promise<void> => {
      check('remove', path)
      if (!isThere(path)) throw missing(path)
      files.delete(path)
      directories.delete(path)
      for (const file of [...files.keys()]) if (file.startsWith(`${path}/`)) files.delete(file)
      for (const directory of [...directories]) if (directory.startsWith(`${path}/`)) directories.delete(directory)
      disk.events.push(`remove ${path}`)
   },
   rename: async (from: string, to: string): Promise<void> => {
      check('rename', from, to)
      if (!isThere(from)) throw missing(from)
      if (directories.has(to)) throw `rename onto a folder: ${to} (os error 5)`
      const moved = (path: string): string => to + path.slice(from.length)
      const isMoved = (path: string): boolean => path === from || path.startsWith(`${from}/`)
      for (const [path, text] of [...files]) {
         if (!isMoved(path)) continue
         files.delete(path)
         files.set(moved(path), text)
      }
      for (const directory of [...directories]) {
         if (!isMoved(directory)) continue
         directories.delete(directory)
         directories.add(moved(directory))
      }
      disk.events.push(`rename ${from} -> ${to}`)
   },
}

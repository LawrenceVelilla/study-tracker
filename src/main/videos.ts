import { protocol, shell } from 'electron'
import { randomUUID } from 'node:crypto'
import { constants, createReadStream, existsSync } from 'node:fs'
import { copyFile, mkdir, stat, unlink } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { Readable } from 'node:stream'

const TYPES: Record<string, string> = { '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/mp4', '.webm': 'video/webm' }
const NAME = /^[0-9a-f-]{36}\.(mp4|m4v|mov|webm)$/

// Must run before the app is ready. `stream` lets the player seek.
protocol.registerSchemesAsPrivileged([{ scheme: 'practice', privileges: { standard: true, secure: true, stream: true } }])

/** The app's own copies of practice videos. The window can only reach files in this folder, as practice://video/<name>. */
export function videoStore(folder: string) {
  protocol.handle('practice', async (request) => {
    const name = new URL(request.url).pathname.slice(1)
    const path = join(folder, name)
    const size = NAME.test(name) ? await stat(path).then((s) => s.size, () => 0) : 0
    if (!size) return new Response(null, { status: 404 })
    const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get('range') ?? '')
    const start = range ? Number(range[1]) : 0
    const end = range?.[2] ? Math.min(Number(range[2]), size - 1) : size - 1
    if (start > end) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } })
    return new Response(Readable.toWeb(createReadStream(path, { start, end })) as ReadableStream, {
      status: range ? 206 : 200,
      headers: {
        'content-type': TYPES[extname(name)], 'accept-ranges': 'bytes', 'content-length': String(end - start + 1),
        ...(range && { 'content-range': `bytes ${start}-${end}/${size}` }),
      },
    })
  })

  return {
    /** Copies the video in, then runs `save` with its new name. If saving fails, the copy goes away again. */
    async add(source: unknown, save: (file: string) => void): Promise<void> {
      const extension = typeof source === 'string' ? extname(source).toLowerCase() : ''
      if (!TYPES[extension]) throw new Error('Choose an MP4, MOV, M4V or WebM video.')
      const info = await stat(source as string).catch(() => null)
      if (!info?.isFile() || !info.size) throw new Error('That video could not be read.')
      const file = randomUUID() + extension
      const path = join(folder, file)
      await mkdir(folder, { recursive: true })
      try {
        // On a Mac's own disk this shares the original's space until one of them changes.
        await copyFile(source as string, path, constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE)
        save(file)
      } catch (error) {
        await unlink(path).catch(() => {})
        if ((error as NodeJS.ErrnoException).code === 'ENOSPC') throw new Error('There is not enough space on this Mac for that video.')
        throw error
      }
    },
    /** To the Trash, so a wrong click can be undone in Finder. */
    async trash(file: string): Promise<void> {
      const path = join(folder, file)
      if (existsSync(path)) await shell.trashItem(path)
    },
  }
}

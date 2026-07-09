import { svelte } from '@sveltejs/vite-plugin-svelte'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'

const projectRoot = path.dirname(fileURLToPath(import.meta.url))
const settingsDir = path.resolve(projectRoot, 'src/cropper-settings')

type IncomingBody = {
  name?: string
  settings?: unknown
}

function settingsApi(): Plugin {
  return {
    name: 'cropper-settings-api',
    configureServer(server) {
      server.middlewares.use('/api/settings', async (req, res, next) => {
        try {
          if (req.method === 'GET') {
            await mkdir(settingsDir, { recursive: true })
            const files = (await readdir(settingsDir)).filter((file) => file.endsWith('.json')).sort()
            const settings = await Promise.all(
              files.map(async (fileName) => {
                const raw = await readFile(path.join(settingsDir, fileName), 'utf8')
                return {
                  fileName,
                  name: fileName.replace(/\.json$/, ''),
                  settings: JSON.parse(raw),
                }
              }),
            )

            sendJson(res, 200, { settings })
            return
          }

          if (req.method === 'POST') {
            const body = await readBody(req) as IncomingBody
            const name = sanitizeFileName(body.name || 'nastaveni')
            const fileName = `${name}.json`

            if (!body.settings || typeof body.settings !== 'object') {
              sendJson(res, 400, { error: 'Missing settings object.' })
              return
            }

            await mkdir(settingsDir, { recursive: true })
            await writeFile(
              path.join(settingsDir, fileName),
              `${JSON.stringify(body.settings, null, 2)}\n`,
              'utf8',
            )

            sendJson(res, 200, { fileName, name, settings: body.settings })
            return
          }

          sendJson(res, 405, { error: 'Method not allowed.' })
        } catch (error) {
          server.config.logger.error(error instanceof Error ? error.message : String(error))
          next(error)
        }
      })
    },
  }
}

function readBody(req: NodeJS.ReadableStream) {
  return new Promise((resolve, reject) => {
    let data = ''

    req.setEncoding('utf8')
    req.on('data', (chunk) => {
      data += chunk
    })
    req.on('end', () => {
      try {
        resolve(JSON.parse(data || '{}'))
      } catch (error) {
        reject(error)
      }
    })
    req.on('error', reject)
  })
}

function sendJson(res: NodeJS.WritableStream & { statusCode?: number; setHeader?: (name: string, value: string) => void }, statusCode: number, body: unknown) {
  res.statusCode = statusCode
  res.setHeader?.('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(body))
}

function sanitizeFileName(value: string) {
  const normalized = value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

  return normalized || `nastaveni-${Date.now()}`
}

export default defineConfig({
  plugins: [svelte(), settingsApi()],
})

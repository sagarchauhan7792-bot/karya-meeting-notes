import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const assets = JSON.parse(readFileSync(resolve(root, 'apps/android/dependencies.json'), 'utf8'))
const source = process.argv[2] ? resolve(process.argv[2]) : null
for (const asset of assets) {
  const dest = resolve(root, asset.path)
  const sum = data => createHash('sha256').update(data).digest('hex')
  if (existsSync(dest) && sum(readFileSync(dest)) === asset.sha256) {
    console.log('Verified', asset.path)
    continue
  }
  if (!source) throw Error('Missing or invalid '+asset.path+'. Extract Karya-Portable.zip and run node tools/restore-android-assets.mjs <extracted meeting-notes directory>')
  const data = readFileSync(resolve(source, asset.path))
  if (sum(data) !== asset.sha256 || data.length !== asset.bytes) throw Error('Wrong version: '+asset.path)
  mkdirSync(dirname(dest), { recursive: true })
  writeFileSync(dest, data)
  console.log('Restored', asset.path)
}

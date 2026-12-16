import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const assets = JSON.parse(readFileSync(resolve(root, 'apps/android/dependencies.json'), 'utf8'))
const source = process.argv[2] ? resolve(process.argv[2]) : null
if (source && !existsSync(resolve(source, 'apps/android'))) throw Error(source+' is not an extracted Karya-Portable meeting-notes directory (apps/android not found). Pass the folder that contains apps/android.')
for (const asset of assets) {
  const dest = resolve(root, asset.path)
  const sum = data => createHash('sha256').update(data).digest('hex')
  if (existsSync(dest) && sum(readFileSync(dest)) === asset.sha256) {
    console.log('Verified', asset.path)
    continue
  }
  if (!source) throw Error('Missing or invalid '+asset.path+'. Android binaries are not in this checkout. Extract Karya-Portable.zip, then pass the path to the extracted meeting-notes directory: node tools/restore-android-assets.mjs /path/to/Karya-Portable/meeting-notes')
  if (!existsSync(resolve(source, asset.path))) throw Error(asset.path+' not found in '+source+'. Use a Karya-Portable archive that matches apps/android/dependencies.json.')
  const data = readFileSync(resolve(source, asset.path))
  if (sum(data) !== asset.sha256 || data.length !== asset.bytes) throw Error('Wrong version: '+asset.path)
  mkdirSync(dirname(dest), { recursive: true })
  writeFileSync(dest, data)
  console.log('Restored', asset.path)
}

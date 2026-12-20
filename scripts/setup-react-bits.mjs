import {createHash} from 'node:crypto'
import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {basename} from 'node:path'

const pinned = {
  SpotlightCard: 'c20166b02fa49e563b2b3d78abcb5e22d07c496fa31cf846697c8fedac1ba3f3',
  GradientText: 'e8b62fe80b4a2f964b9875cdaa65d3f4caf37583cd8aac53600a172d6e9d1be2',
}
const dir = new URL('../src/components/', import.meta.url)
await mkdir(dir, {recursive:true})
for (const [name, expected] of Object.entries(pinned)) {
  const names = [name+'.jsx', name+'.css']
  const already = await Promise.all(names.map(p => readFile(new URL(p, dir)).then(()=>true,()=>false)))
  if (already.every(Boolean)) continue
  const response = await fetch('https://reactbits.dev/r/'+name+'-JS-CSS.json', {signal:AbortSignal.timeout(15000)})
  if (!response.ok) throw new Error(name+' download failed: '+response.status)
  const raw = Buffer.from(await response.arrayBuffer())
  if (createHash('sha256').update(raw).digest('hex') !== expected) throw new Error(name+' changed upstream. Review the registry source before updating the pinned digest.')
  const item = JSON.parse(raw)
  for (const p of names) {
    const source = item.files.find(f=>basename(f.path)===p)?.content
    if (typeof source !== 'string') throw new Error('Missing file: '+p)
    await writeFile(new URL(p,dir),source)
  }
}

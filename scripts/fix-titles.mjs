#!/usr/bin/env node
// Repairs a grabbed guide in place so every <programme> has a <title>.
//
// Usage: node scripts/fix-titles.mjs <guide.xml.gz>
//
// Some sources (seen with rikstv.no) occasionally send a programme with only a
// <sub-title>. The app needs a <title>, so the sub-title is promoted to title.
// Programmes with neither are dropped. Runs before validate.mjs.

import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync, gzipSync } from 'node:zlib'

const path = process.argv[2] ?? 'guide.xml.gz'
const gz = path.endsWith('.gz')
const raw = readFileSync(path)
const xml = (gz ? gunzipSync(raw) : raw).toString('utf8')

let promoted = 0
let dropped = 0
const fixed = xml.replace(/<programme\s[^>]*>[\s\S]*?<\/programme>\n?/g, prog => {
  if (/<title[\s>]/.test(prog)) return prog
  if (/<sub-title[\s>]/.test(prog)) {
    promoted++
    return prog.replace(/<sub-title(\s[^>]*)?>([\s\S]*?)<\/sub-title>/, '<title$1>$2</title>')
  }
  dropped++
  return ''
})

if (promoted || dropped) {
  writeFileSync(path, gz ? gzipSync(fixed, { level: 9 }) : fixed)
}
console.log(`fix-titles: ${promoted} sub-title(s) promoted to title, ${dropped} untitled programme(s) dropped`)

#!/usr/bin/env node
// Checks a freshly grabbed guide before it may replace the committed one.
//
// Usage: node scripts/validate.mjs <guide.xml.gz> [channels.xml]
//
// Exits 1 (so the workflow skips the commit) if the guide is missing, unparseable,
// too small, covers too few channels in the next 24 h, or has too few programmes.
// No dependencies: runs on plain Node.
// On success, writes `channels` and `programmes` (formatted, e.g. 2,140) to $GITHUB_OUTPUT when set.

import { readFileSync, existsSync, statSync, appendFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'

const MIN_BYTES = 4 * 1024
const MIN_CHANNEL_SHARE = 0.7
const MIN_PROGRAMMES = 200
const WINDOW_MS = 24 * 60 * 60 * 1000

const guidePath = process.argv[2] ?? 'guide.xml.gz'
const channelsPath = process.argv[3] ?? new URL('../channels.xml', import.meta.url).pathname

const errors = []
const fail = msg => {
  console.error(`::error::${msg}`)
  process.exit(1)
}

// ---- Load ----------------------------------------------------------------------------
if (!existsSync(guidePath)) fail(`${guidePath} not found`)
const size = statSync(guidePath).size
if (size < MIN_BYTES) fail(`${guidePath} is only ${size} bytes (minimum ${MIN_BYTES})`)

let xml
try {
  const raw = readFileSync(guidePath)
  xml = (guidePath.endsWith('.gz') ? gunzipSync(raw) : raw).toString('utf8')
} catch (e) {
  fail(`cannot read ${guidePath}: ${e.message}`)
}

// ---- Parse (light XMLTV parser: enough to check structure and count) -----------------
if (!/<tv[\s>]/.test(xml) || !/<\/tv>\s*$/.test(xml)) fail('not an XMLTV document (no <tv> root or truncated)')

const decode = s =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&amp;/g, '&')
    .trim()
const attr = (tag, name) => {
  const m = tag.match(new RegExp(`\\s${name}="([^"]*)"`))
  return m ? decode(m[1]) : null
}
// XMLTV time: YYYYMMDDhhmmss +hhmm
const parseTime = s => {
  const m = s?.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?\s*([+-])(\d{2})(\d{2})$/)
  if (!m) return null
  const [, y, mo, d, h, mi, se = '00', sign, oh, om] = m
  const offset = (sign === '-' ? -1 : 1) * (+oh * 60 + +om) * 60000
  return Date.UTC(+y, +mo - 1, +d, +h, +mi, +se) - offset
}

const guideChannels = new Map() // id -> display name
for (const m of xml.matchAll(/<channel\s[^>]*>([\s\S]*?)<\/channel>/g)) {
  const id = attr(m[0].slice(0, m[0].indexOf('>') + 1), 'id')
  const name = m[1].match(/<display-name[^>]*>([\s\S]*?)<\/display-name>/)
  if (!id) errors.push('a <channel> has no id')
  else if (!name) errors.push(`channel ${id} has no <display-name>`)
  else guideChannels.set(id, decode(name[1]))
}

const programmes = []
let badProgrammes = 0
for (const m of xml.matchAll(/<programme\s([^>]*)>([\s\S]*?)<\/programme>/g)) {
  const open = `<programme ${m[1]}>`
  const start = parseTime(attr(open, 'start'))
  const stop = parseTime(attr(open, 'stop'))
  const channel = attr(open, 'channel')
  const title = m[2].match(/<title[^>]*>([\s\S]*?)<\/title>/)
  if (start == null || stop == null || !channel || !title) {
    badProgrammes++
    continue
  }
  programmes.push({ channel, start, stop, title: decode(title[1]) })
}
if (badProgrammes) errors.push(`${badProgrammes} <programme> element(s) lack start/stop with UTC offset, channel or title`)

// ---- Expected channels ----------------------------------------------------------------
const expected = new Map() // xmltv_id -> name from channels.xml
for (const m of readFileSync(channelsPath, 'utf8').matchAll(/<channel\s([^>]*)>([^<]*)<\/channel>/g)) {
  const id = attr(` ${m[1]}`, 'xmltv_id') || attr(` ${m[1]}`, 'site_id')
  expected.set(id, decode(m[2]))
}

// ---- Coverage -------------------------------------------------------------------------
const now = Date.now()
const until = now + WINDOW_MS
const total = new Map()
const next24h = new Map()
for (const p of programmes) {
  total.set(p.channel, (total.get(p.channel) ?? 0) + 1)
  if (p.stop > now && p.start < until) next24h.set(p.channel, (next24h.get(p.channel) ?? 0) + 1)
}

console.log(`Guide: ${guidePath} (${(size / 1024).toFixed(0)} KB gz)`)
console.log(`${'channel'.padEnd(26)} ${'id'.padEnd(30)} ${'24h'.padStart(5)} ${'total'.padStart(6)}`)
let covered = 0
for (const [id, name] of expected) {
  const n24 = next24h.get(id) ?? 0
  if (n24 > 0) covered++
  const flag = n24 > 0 ? '' : guideChannels.has(id) ? '  <- no programmes' : '  <- missing from guide'
  console.log(`${name.slice(0, 26).padEnd(26)} ${id.slice(0, 30).padEnd(30)} ${String(n24).padStart(5)} ${String(total.get(id) ?? 0).padStart(6)}${flag}`)
}
const share = expected.size ? covered / expected.size : 0
console.log(
  `\n${covered}/${expected.size} channels (${Math.round(share * 100)} %) have programmes in the next 24 h; ` +
    `${programmes.length} programmes in total.`
)

// A few match-like titles per country, as a hint (does not fail the job).
const sample = []
const seenTitles = new Set()
const perCountry = new Map()
const KEY = /^(TV2Sport[12]|VSport[123]|VSportPremierLeague|SkySports|TNTSports|ZiggoSport|ESPN)[.0-9]/
const byKeyFirst = [...programmes].sort((a, b) => KEY.test(b.channel) - KEY.test(a.channel))
for (const p of byKeyFirst) {
  if (!/ - | vs\.? | v /i.test(p.title) || seenTitles.has(p.title)) continue
  const country = p.channel.split('@')[0].split('.').pop()
  if ((perCountry.get(country) ?? 0) >= 2) continue
  seenTitles.add(p.title)
  perCountry.set(country, (perCountry.get(country) ?? 0) + 1)
  sample.push(p)
}
if (sample.length) console.log(`Sample match titles:\n${sample.map(p => `  ${p.channel}: ${p.title}`).join('\n')}`)

if (share < MIN_CHANNEL_SHARE)
  errors.push(`only ${Math.round(share * 100)} % of channels have programmes in the next 24 h (minimum ${MIN_CHANNEL_SHARE * 100} %)`)
if (programmes.length < MIN_PROGRAMMES)
  errors.push(`only ${programmes.length} programmes (minimum ${MIN_PROGRAMMES})`)

if (errors.length) {
  for (const e of errors) console.error(`::error::${e}`)
  process.exit(1)
}

const channelsWithData = [...total.keys()].filter(id => expected.has(id)).length
if (process.env.GITHUB_OUTPUT) {
  appendFileSync(process.env.GITHUB_OUTPUT, `channels=${channelsWithData}\nprogrammes=${programmes.length.toLocaleString('en-US')}\n`)
}
console.log('OK')

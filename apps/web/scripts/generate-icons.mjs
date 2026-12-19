// Raster PWA icons for the static PWA (ported from the retired
// scripts/generate-icons.mjs at repo root, deleted with the abc/dhf apps).
// Dependency-free and deterministic: raw RGBA scanlines + node:zlib deflate,
// so the committed PNGs are reproducible byte-for-byte with `pnpm
// --filter @lunas/web generate:icons`.
//
// The design mirrors public/favicon.svg: a teal rounded square with a white
// health cross. The maskable variant is full-bleed (launchers crop it to
// their own shape) with the cross inside the 80% safe zone.
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync } from 'node:zlib'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const OUTPUT_DIR = path.resolve(__dirname, '../public/icons')

// Brand tokens from favicon.svg / manifest theme_color.
const BACKGROUND = { r: 0x0d, g: 0x65, b: 0x65 }
const CROSS = { r: 0xff, g: 0xff, b: 0xff }

// favicon.svg geometry normalized to the icon edge (64-unit source):
// rounded square rx=14; cross arms 24 long, 4.2 thick, corner r=1.8.
const CORNER_RADIUS = 14 / 64
const CROSS_HALF_LENGTH = 12 / 64
const CROSS_HALF_THICKNESS = 2.1 / 64
const CROSS_CORNER_RADIUS = 1.8 / 64

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[n] = c >>> 0
  }
  return table
})()

function crc32(buffer) {
  let crc = 0xffffffff
  for (const byte of buffer) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const typeAndData = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(typeAndData))
  return Buffer.concat([length, typeAndData, crc])
}

/** Signed distance to a centered rounded rectangle (negative = inside). */
function roundedRectDistance(px, py, halfWidth, halfHeight, radius) {
  const qx = Math.abs(px) - (halfWidth - radius)
  const qy = Math.abs(py) - (halfHeight - radius)
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0))
  return outside + Math.min(Math.max(qx, qy), 0) - radius
}

function insideCross(px, py, size) {
  const halfLength = CROSS_HALF_LENGTH * size
  const halfThickness = CROSS_HALF_THICKNESS * size
  const radius = CROSS_CORNER_RADIUS * size
  return (
    roundedRectDistance(px, py, halfThickness, halfLength, radius) <= 0 ||
    roundedRectDistance(px, py, halfLength, halfThickness, radius) <= 0
  )
}

/**
 * Encode one icon. 2x2 supersampling keeps the rounded corners and cross
 * edges smooth without any imaging dependency. `maskable` paints the
 * background full-bleed so launcher crops never expose transparent corners.
 */
function encodePng(size, { maskable = false } = {}) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr.writeUInt8(8, 8) // bit depth
  ihdr.writeUInt8(6, 9) // color type: RGBA

  const radius = maskable ? 0 : CORNER_RADIUS * size
  const half = size / 2
  const raw = Buffer.alloc(size * (1 + size * 4))
  let offset = 0
  for (let y = 0; y < size; y += 1) {
    raw.writeUInt8(0, offset) // filter: none
    offset += 1
    for (let x = 0; x < size; x += 1) {
      let backgroundHits = 0
      let crossHits = 0
      for (const sub of [0.25, 0.75]) {
        const px = x + sub - half
        const py = y + sub - half
        const insideBackground = maskable || roundedRectDistance(px, py, half, half, radius) <= 0
        if (insideBackground) {
          backgroundHits += 1
          if (insideCross(px, py, size)) {
            crossHits += 1
          }
        }
      }
      const alpha = backgroundHits / 4
      const crossMix = backgroundHits > 0 ? crossHits / backgroundHits : 0
      raw.writeUInt8(Math.round(BACKGROUND.r + (CROSS.r - BACKGROUND.r) * crossMix), offset)
      raw.writeUInt8(Math.round(BACKGROUND.g + (CROSS.g - BACKGROUND.g) * crossMix), offset + 1)
      raw.writeUInt8(Math.round(BACKGROUND.b + (CROSS.b - BACKGROUND.b) * crossMix), offset + 2)
      raw.writeUInt8(Math.round(alpha * 255), offset + 3)
      offset += 4
    }
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

const ICONS = [
  { name: 'icon-192.png', size: 192, options: {} },
  { name: 'icon-512.png', size: 512, options: {} },
  { name: 'icon-maskable-512.png', size: 512, options: { maskable: true } },
]

mkdirSync(OUTPUT_DIR, { recursive: true })
for (const icon of ICONS) {
  const file = path.join(OUTPUT_DIR, icon.name)
  writeFileSync(file, encodePng(icon.size, icon.options))
  console.log(`wrote ${file} (${icon.size}x${icon.size})`)
}

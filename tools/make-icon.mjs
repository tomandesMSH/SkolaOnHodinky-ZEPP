// Generates assets/common.{r,s}/icon.png: a timetable grid on a dark circle,
// one cell highlighted as a substitution. No dependencies; run with `npm run icon`.
import { writeFileSync, mkdirSync } from 'node:fs'
import { deflateSync } from 'node:zlib'

const SIZE = 248
const BG = [0x12, 0x1a, 0x2b]
const CELL = [0x2f, 0x6f, 0xde] // normal lesson
const EMPTY = [0x24, 0x2e, 0x44]
const SUBST = [0xff, 0x9f, 0x0a] // suplování
const NOW = [0x30, 0xd1, 0x58] // current lesson
// 4 columns (days) x 5 rows (lessons): 0 empty, 1 lesson, 2 substitution, 3 now
const PATTERN = [
  [1, 1, 1, 1],
  [3, 1, 2, 1],
  [1, 1, 1, 1],
  [1, 2, 1, 0],
  [0, 1, 1, 0],
]
const COLORS = [EMPTY, CELL, SUBST, NOW]

const px = Buffer.alloc(SIZE * SIZE * 4)
const c = SIZE / 2
const r = SIZE / 2 - 1
const cols = PATTERN[0].length
const rows = PATTERN.length
const cw = 30
const ch = 20
const gap = 6
const gridW = cols * cw + (cols - 1) * gap
const gridH = rows * ch + (rows - 1) * gap
const ox = Math.round(c - gridW / 2)
const oy = Math.round(c - gridH / 2)

for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    const i = (y * SIZE + x) * 4
    const d = Math.hypot(x + 0.5 - c, y + 0.5 - c)
    const alpha = Math.max(0, Math.min(1, r - d + 0.5)) // anti-aliased edge
    let rgb = BG
    const gx = x - ox
    const gy = y - oy
    const col = Math.floor(gx / (cw + gap))
    const row = Math.floor(gy / (ch + gap))
    if (gx >= 0 && gy >= 0 && col < cols && row < rows && gx % (cw + gap) < cw && gy % (ch + gap) < ch) {
      rgb = COLORS[PATTERN[row][col]]
    }
    px[i] = rgb[0]
    px[i + 1] = rgb[1]
    px[i + 2] = rgb[2]
    px[i + 3] = Math.round(alpha * 255)
  }
}

const crcTable = Array.from({ length: 256 }, (_, k) => {
  let v = k
  for (let j = 0; j < 8; j++) v = v & 1 ? 0xedb88320 ^ (v >>> 1) : v >>> 1
  return v >>> 0
})
const crc32 = (buf) => {
  let v = 0xffffffff
  for (const b of buf) v = crcTable[(v ^ b) & 0xff] ^ (v >>> 8)
  return (v ^ 0xffffffff) >>> 0
}
const chunk = (type, data) => {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}

const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE)
for (let y = 0; y < SIZE; y++) px.copy(raw, y * (SIZE * 4 + 1) + 1, y * SIZE * 4, (y + 1) * SIZE * 4)
const ihdr = Buffer.alloc(13)
ihdr.writeUInt32BE(SIZE, 0)
ihdr.writeUInt32BE(SIZE, 4)
ihdr[8] = 8 // bit depth
ihdr[9] = 6 // RGBA
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
])

for (const dir of ['assets/common.r', 'assets/common.s']) {
  mkdirSync(dir, { recursive: true })
  writeFileSync(dir + '/icon.png', png)
}
console.log('wrote icon.png (' + png.length + ' bytes)')

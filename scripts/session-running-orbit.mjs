import sharp from 'sharp'

// Four equal arcs repeat after a quarter turn. A 600 ms loop at 60 fps
// keeps the original 2.4 s revolution and leaves tinting to currentColor.
export async function buildRunningOrbit() {
  const size = 48
  const count = 36
  const times = Array.from({ length: count + 1 }, (_, i) => Math.round(i * 600 / count))
  const frames = await Promise.all(Array.from({ length: count }, (_, i) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="10" fill="none" stroke="white" stroke-width="1.7" stroke-linecap="round"
        stroke-dasharray="4.5 11.208" transform="rotate(${90 * i / count} 12 12)"/>
    </svg>`
    return sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer()
  }))
  return sharp(Buffer.concat(frames), {
    raw: { width: size, height: size * count, channels: 4, pageHeight: size },
  }).webp({
    lossless: true, loop: 0,
    delay: frames.map((_, i) => times[i + 1] - times[i]),
  }).toBuffer()
}

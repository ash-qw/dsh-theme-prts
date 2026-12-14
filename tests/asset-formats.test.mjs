import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import sharp from 'sharp'
import { createAvatarService } from '../src/server/avatars.js'
import { createBackgroundService } from '../src/server/backgrounds.js'

for (const format of ['png', 'jpeg', 'webp', 'avif', 'gif']) {
  test(`encoded ${format} follows the avatar and background format policies`, async t => {
    const dir = await mkdtemp(join(tmpdir(), 'prts-image-formats-'))
    t.after(() => rm(dir, { recursive: true, force: true }))
    const avatars = await createAvatarService(join(dir, 'avatars'))
    const backgrounds = await createBackgroundService(join(dir, 'backgrounds'))
    const input = await sharp({ create: { width: 32, height: 20, channels: 3, background: '#7c3af1' } })
      .toFormat(format).toBuffer()
    const image = input.toString('base64')
    const { user } = await avatars.save({ role: 'user', revision: 0, image })
    const avatar = await sharp(Buffer.from(user.split(',')[1], 'base64')).metadata()
    assert.deepEqual([avatar.format, avatar.width, avatar.height], ['png', 256, 256])
    assert.equal(avatars.edit('user').image, image)
    const save = backgrounds.save({ slot: 'full', revision: 0, image })
    if (format === 'gif') {
      await assert.rejects(save, { status: 400 })
      assert.equal(backgrounds.snapshot().revision, 0)
    } else {
      const { full } = await save
      const output = await sharp(await backgrounds.image(full.id)).metadata()
      assert.deepEqual([output.format, output.width, output.height], ['webp', 32, 20])
    }
  })
}

test('HEIF is accepted only with the AV1 codec', async () => {
  const { supportedImageFormat } = await import('../src/server/image-format.js')
  for (const compression of ['hevc', undefined, 'jpeg']) {
    assert.equal(supportedImageFormat({ format: 'heif', compression }, { gif: true }), false)
  }
  assert.equal(supportedImageFormat({ format: 'heif', compression: 'av1' }), true)
  assert.equal(supportedImageFormat({ format: 'avif' }), true)
})

test('preserved WebP still requires decodable pixels and never retains metadata or trailing data', async () => {
  const { prepareBackgroundImage } = await import('../src/server/backgrounds.js')
  const source = () => sharp({ create: { width: 100, height: 50, channels: 3, background: '#227788' } })
  const original = await source().webp().toBuffer()
  const tagged = await source().withMetadata({ orientation: 6 }).webp().toBuffer()
  const oriented = await prepareBackgroundImage(tagged)
  const meta = await sharp(oriented.data).metadata()
  assert.deepEqual([meta.width, meta.height], [50, 100])
  assert.equal(meta.exif, undefined)
  assert.equal(meta.icc, undefined)
  const extra = Buffer.from('unknown-trailing-data')
  const cleaned = await prepareBackgroundImage(Buffer.concat([original, extra]))
  assert.equal(cleaned.data.includes(extra), false)
  const oversized = await sharp({ create: { width: 4000, height: 200, channels: 3, background: '#fed' } }).webp().toBuffer()
  assert.equal((await prepareBackgroundImage(oversized)).info.width, 3840)
  // Preserve a valid container and frame header, truncate the pixel payload.
  const pixels = Buffer.alloc(100 * 50 * 3)
  for (let i = 0; i < pixels.length; i++) pixels[i] = (i * 73 + Math.floor(i / 79)) % 256
  const textured = await sharp(pixels, { raw: { width: 100, height: 50, channels: 3 } }).webp().toBuffer()
  const truncated = Buffer.from(textured.subarray(0, Math.floor(textured.length / 4) * 2))
  truncated.writeUInt32LE(truncated.length - 8, 4)
  truncated.writeUInt32LE(truncated.length - 20, 16)
  assert.equal((await sharp(truncated).metadata()).width, 100)
  await assert.rejects(prepareBackgroundImage(truncated), { status: 400 })
})

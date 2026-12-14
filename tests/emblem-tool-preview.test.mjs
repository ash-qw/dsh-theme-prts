import test from 'node:test'
import assert from 'node:assert/strict'
import { registerEmblemToolPreview } from '../src/client/emblem-tool-preview.js'

const React = { createElement: (tag, props, ...children) => ({ tag, props, children }) }
const text = value => ({ type: 'text', text: JSON.stringify(value) })

function toolPreview() {
  let component
  const dispose = () => {}
  const ctx = { slots: {
    inject(name, register) { assert.equal(name, 'tool.call.toolview'); return register() },
    register(options, render) {
      assert.equal(options.key, 'prts_emblem_preview')
      component = render
      return dispose
    },
  } }
  assert.equal(registerEmblemToolPreview(ctx, React), dispose)
  return block => component({ block })
}

test('optional tool previews can be disposed when the host has no slot or React is unavailable', () => {
  registerEmblemToolPreview({}, React)()
  registerEmblemToolPreview({ slots: { inject() { assert.fail('cannot render without React') } } })()
})

test('partial result chunks and failed preview calls show status text without requesting an image', () => {
  const render = toolPreview()
  assert.match(render().children[0], /正在生成/)
  const partial = [{ type: 'text', text: '{"draftId":' }, { type: 'image', url: 'example.png' }, text({ progress: .5 })]
  assert.equal(render({ content: partial }).tag, 'div')
  assert.match(render({ content: partial, isError: true }).children[0], /失败/)
  for (const draftId of ['../../escape', 'x'.repeat(81), '']) {
    assert.equal(render({ content: [text({ draftId })] }).tag, 'div')
  }
})

test('the last completed draft supplies a local preview and a caption without applying an emblem', () => {
  const render = toolPreview()
  const node = render({ content: [
    text({ draftId: 'earlier' }),
    text({ draftId: 'abc-123', label: '示例', particles: { standard: 1000 }, previewUrl: 'https://untrusted.invalid' }),
    text({ progress: 1 }),
  ] })
  assert.equal(node.children[0].props.src, '/prts-theme-api/emblems/draft/abc-123/preview.png')
  assert.equal(node.children[0].props.alt, '粒子徽记预览')
  assert.match(node.children[1].children[0], /示例.*1000.*未应用/)
  const fallback = render({ content: [text({ draftId: 'only-id' })] })
  assert.match(fallback.children[1].children[0], /自定义徽记/)
  assert.doesNotMatch(fallback.children[1].children[0], /undefined/)
})

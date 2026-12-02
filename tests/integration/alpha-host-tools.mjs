// Run with Node 24 inside an installed Alpha.3 host. All services and assets
// belong to this short-lived process; no live sessions or preferences are used.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'

const requireHost = createRequire(process.env.PRTS_DSH_PACKAGE || '/usr/local/lib/node_modules/@deepseek-ai/dsh/package.json')
const host = name => import(requireHost.resolve('@deepseek-ai/' + name))
const { Context } = await host('cordis')
const { NativeToolRegistry } = await host('dsh-tools/pipeline')
const { PtcToolRegistry } = await host('dsh-tool-registry-ptc')
const { Session } = await host('dsh-session')
const pluginRoot = process.env.PRTS_PLUGIN_ROOT || '/data/profiles/web/node_modules/@ash-qw/dsh-theme-prts'
const plugin = await import(join(pluginRoot, 'lib/index.js'))
const directory = await mkdtemp(join(tmpdir(), 'prts-tool-contract-'))
const previousHome = process.env.DSH_HOME
process.env.DSH_HOME = directory
const ctx = new Context()
const routes = new Set()

try {
  for (const [name, config] of [
    ['dsh-session'], ['dsh-fs-local'], ['dsh-subprocess-local'], ['dsh-sandbox-local', {}],
    ['dsh-session-projection'], ['dsh-sandbox-policy', { mode: 'danger-full-access' }],
    ['dsh-system-prompt', {}], ['dsh-tools'], ['dsh-ptc-runtime-node', { executionMode: 'per-call' }],
  ]) await ctx.plugin((await host(name)).default, config)
  // Fixed working directory and an in-memory uploaded attachment are fixtures;
  // registries, pipeline, Node PTC runtime, image processing and plugin are real.
  ctx.provide('workingDirectory', { defaultDirectory: directory, get: () => directory, ensure: async () => directory })
  ctx.provide('connection', { admit: () => ({}) })
  ctx.provide('webServer', { register: route => { routes.add(route); return () => routes.delete(route) } })
  const sharp = (await import(createRequire(join(pluginRoot, 'package.json')).resolve('sharp'))).default
  const bytes = await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="384" height="384"><rect width="384" height="384" fill="white"/><path d="M192 30L350 340H34Z" fill="black"/></svg>')).png().toBuffer()
  ctx.provide('attachments', { readImage: async () => ({ data: bytes }) })
  const theme = await ctx.plugin(plugin, { aiToolsEnabled: true })
  const offNative = ctx.tools.setRoot(new NativeToolRegistry())
  assert.equal(ctx.tools.getAll().filter(tool => tool.name.startsWith('prts_')).length, 13)
  assert.equal(routes.size, 3)
  const session = Session.create('prts-tool-contract')
  session.append('turn/start', { turn: 1 })
  session.append('user/message', { role: 'user', id: 'prts-probe-user', source: { kind: 'user' }, content: [
    { type: 'text', text: '主题工具功能验证（临时回放）' },
    { type: 'image', attachment: { attachmentId: 'fixture-image', mediaType: 'image/png', name: 'probe.png', bytes: bytes.length } },
  ] }, { surfaceOp: 'append' })
  const agent = { ctx, id: 'prts-tool-contract', session, options: {} }
  let step = 0
  const execute = async (name, args = {}) => {
    step++
    const call = { type: 'tool-call', id: 'prts-call-' + step, name, arguments: JSON.stringify(args) }
    session.append('step/start', { turn: 1, step })
    session.append('assistant/message', { turn: 1, step, stream: [], message: {
      role: 'assistant', id: 'prts-probe-assistant-' + step, source: { kind: 'model', provider: 'fixture', model: 'contract' }, content: [call],
    } }, { surfaceOp: 'append' })
    const batch = await ctx.tools.execute({ calls: [call], signal: AbortSignal.timeout(20_000), agent, log: { turn: 1, step } })
    session.append('step/end', { turn: 1, step })
    return batch.results[0].result
  }
  const status = await execute('prts_theme_status')
  assert.equal(status.isError, false)
  assert.equal(status.value.enabled, true)
  const nativePreview = await execute('prts_emblem_preview', { attachmentId: 'fixture-image', label: 'Native 功能验证' })
  assert.equal(nativePreview.isError, false, JSON.stringify(nativePreview))
  assert.equal(nativePreview.value.applied, false)
  assert.equal(nativePreview.value.revision, 0)
  assert(nativePreview.value.particles.standard > 0)
  offNative()
  const ptc = new PtcToolRegistry(ctx, { name: 'run_code' })
  const offPtc = ptc.mountRoot()
  const result = await execute('run_code', { description: '主题状态和徽记预览验证', code: [
    'console.log(JSON.stringify(await tools.prts_theme_status({})));',
    'console.log(JSON.stringify(await tools.prts_emblem_preview({attachmentId:"fixture-image",label:"PTC 功能验证"})));',
  ].join('\n') })
  assert.equal(result.isError, false, JSON.stringify(result))
  const nested = session.snapshotEvents().filter(event => event.type === 'tool/ptc-dispatch')
  assert.deepEqual(nested.map(event => event.data.name), ['prts_theme_status', 'prts_emblem_preview'])
  assert(nested.every(event => event.data.isError === false && event.data.rootCallId === 'prts-call-3'))
  const ptcPreview = JSON.parse(nested[1].data.content.find(part => part.type === 'text').text)
  assert.equal(ptcPreview.applied, false)
  assert.equal(ptcPreview.revision, 0)
  assert(ptcPreview.particles.standard > 0)
  session.append('turn/end', { turn: 1, reason: { kind: 'completed' } })
  if (process.env.PRTS_TOOL_OUTPUT) {
    const output = resolve(process.env.PRTS_TOOL_OUTPUT)
    await mkdir(output, { recursive: true })
    await writeFile(join(output, 'records.json'), JSON.stringify(session.snapshotEvents().map(event => ({ type: 'event', event }))))
    for (const value of [nativePreview.value, ptcPreview]) await writeFile(join(output, value.draftId + '.png'), await readFile(value.previewPath))
  }
  await theme.dispose()
  assert.equal(routes.size, 0)
  await ctx.plugin(plugin, { aiToolsEnabled: false })
  assert.deepEqual(ptc.bindings().map(tool => tool.name), ['prts_theme_status'])
  const disabled = await execute('run_code', { description: '检查已关闭的主题工具', code: 'console.log(JSON.stringify(await tools.prts_theme_status({})))' })
  assert.equal(disabled.isError, false)
  assert.match(disabled.content[0].text, /"enabled":false/)
  const denied = await execute('run_code', { description: '检查不可用工具', code: 'await tools.prts_emblem_preview({attachmentId:"fixture-image"})' })
  assert.equal(denied.isError, true)
  offPtc()
  ctx.tools.setRoot(new NativeToolRegistry())
  assert.deepEqual(ctx.tools.getAll().map(tool => tool.name), ['prts_theme_status'])
  assert.equal((await execute('prts_theme_status')).value.enabled, false)
  assert.equal((await execute('prts_emblem_preview', { attachmentId: 'fixture-image' })).isError, true)
  console.log('PASS: 13 registrations; Native/PTC status and preview; nested results; disabled gates; route disposal')
} finally {
  await ctx.fiber.dispose()
  await rm(directory, { recursive: true, force: true })
  if (previousHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = previousHome
}

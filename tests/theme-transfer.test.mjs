import { createAvatarStore } from '../src/client/custom-avatar.js'
import { createBackgroundStore } from '../src/client/custom-background.js'
import { createCustomEmblemStore } from '../src/client/custom-emblem.js'
import { createDom } from './helpers/dom.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import sharp from 'sharp'
import { createBackgroundService, registerBackgroundApi } from '../src/server/backgrounds.js'
import { createAvatarService, registerAvatarApi } from '../src/server/avatars.js'
import { createEmblemService, EMBLEMS } from '../src/server/emblems.js'
import { registerEmblemApi, registerAssetEvents } from '../src/server/api.js'
import { DEFAULT_PREFERENCES } from '../src/client/preferences.js'
import { readTransferFile, createThemeTransfer, validateThemePackage, mergeThemePreferences, ignoredThemePackageFields } from '../src/client/theme-transfer.js'

const pack = () => ({format:'prts-theme',version:1,preferences:{...DEFAULT_PREFERENCES}})
test('packages reject future versions and malformed settings without mutating the input',()=>{
  const value=pack();assert.equal(validateThemePackage(value),value)
  assert.throws(()=>validateThemePackage({...value,version:2}))
  assert.throws(()=>validateThemePackage({...value,preferences:{version:999,enabled:true}}))
  assert.throws(()=>validateThemePackage({...value,preferences:{version:12,sidebarOpacity:'x'}}))
  assert.throws(()=>validateThemePackage({...value,preferences:{version:12,rightSidebarOpacity:'x'}}))
  assert.throws(()=>validateThemePackage({...value,preferences:{version:12,motion:'unknown'}}))
  assert.throws(()=>validateThemePackage({...value,assets:{}}))
  assert.equal(mergeThemePreferences({...DEFAULT_PREFERENCES,previewTools:false},{version:11,glass:'soft'}).previewTools,false)
  const merged=mergeThemePreferences({...DEFAULT_PREFERENCES,rightSidebarOpacity:.42,rightSidebarBlur:19},{version:12,sidebarOpacity:.2,sidebarBlur:11})
  assert.deepEqual([merged.sidebarOpacity,merged.sidebarBlur,merged.rightSidebarOpacity,merged.rightSidebarBlur],[.2,11,.42,19])
})

test('import preview identifies fields this version will discard',()=>{
  const value=pack()
  assert.deepEqual(ignoredThemePackageFields(value),[])
  value.preferences.futureMotion='gentle'
  value.assets={
    backgrounds:{full:null,sidebar:null,conversation:null,futureSlot:null},
    backgroundRegions:{full:null,sidebar:null,conversation:null},
    avatars:{user:null,assistant:null},
    emblems:{items:[],hero:null,conversation:[{kind:'builtin',key:'rhodes-island',label:'罗德岛',futureEffect:true}]},
    futureAssets:{enabled:true},
  }
  assert.equal(validateThemePackage(value),value)
  assert.deepEqual(ignoredThemePackageFields(value),[
    '设置.futureMotion','素材.futureAssets','背景.futureSlot','徽记.conversation[0].futureEffect',
  ])
})

async function fixture(t) {
  const directory=await mkdtemp(join(tmpdir(),'prts-transfer-'))
  const backgrounds=await createBackgroundService(join(directory,'backgrounds'))
  const avatars=await createAvatarService(join(directory,'avatars'))
  const emblems=await createEmblemService(join(directory,'emblems'))
  const routes=[]
  const ctx={connection:{admit:()=>({})},webServer:{register:route=>{routes.push(route);return()=>{}}}}
  const dispose=[registerBackgroundApi(ctx,backgrounds),registerAvatarApi(ctx,avatars),registerEmblemApi(ctx,emblems),registerAssetEvents(ctx,{backgrounds,avatars,emblems})]
  const server=createServer((req,res)=>{const route=routes.find(r=>req.url.startsWith(r.path));if(route)void route.handler(req,res);else {res.statusCode=404;res.end()}})
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(async()=>{for(const fn of dispose)fn();await Promise.all([emblems.dispose(), backgrounds.dispose(), avatars.dispose()]);await new Promise(resolve=>server.close(resolve));await rm(directory,{recursive:true,force:true})})
  let preferences={...DEFAULT_PREFERENCES,enabled:true,bootAnimation:false},revision=1,reject=false,onSave,onResponse,onAssetConfiguration
  const calls=[],downloads=[]
  const window={fetch:async(path,options)=>{calls.push({path,options});const response=await fetch(`http://127.0.0.1:${server.address().port}`+path,options);await onResponse?.(path,options);return response},
    Blob,URL:{createObjectURL:blob=>{downloads.push(blob);return 'blob:test'},revokeObjectURL(){}},setTimeout:fn=>{fn()},
    document:{body:{append(){}},createElement:()=>({click(){},remove(){}})},
    FileReader:class {readAsDataURL(blob){blob.arrayBuffer().then(bytes=>{this.result='data:image/webp;base64,'+Buffer.from(bytes).toString('base64');this.onload()})}}}
  const transfer=createThemeTransfer({window,onAssetConfiguration:(kind,value)=>onAssetConfiguration?.(kind,value),getPreferences:()=>preferences,checkWritable:()=>revision,themeVersion:'test',savePreferences:async(next,expected)=>{if(onSave)await onSave();if(reject||revision!==expected)throw Error('模拟设置冲突');preferences=next;revision++}})
  return {directory,backgrounds,avatars,emblems,transfer,calls,downloads,window,onAssetConfiguration:fn=>{onAssetConfiguration=fn},get preferences(){return preferences},reject:()=>{reject=true},onSave:fn=>{onSave=fn},onResponse:fn=>{onResponse=fn}}
}

test('configuration-only import and restore never touch asset services',async t=>{
  const f=await fixture(t)
  const value=await f.transfer.export(false)
  assert.equal(value.assets,undefined)
  value.preferences.previewTools=false
  await f.transfer.import(value)
  assert.equal(f.preferences.previewTools,false)
  assert.equal(f.calls.length,0)
  assert.equal(f.downloads.length,1)
  await f.transfer.restore()
  assert.equal(f.preferences.previewTools,true)
})

test('full package restores backgrounds, editable avatars, custom emblems and order; failures roll assets back',async t=>{
  const f=await fixture(t)
  const image=await sharp({create:{width:32,height:32,channels:4,background:'#eecc22'}}).png().toBuffer()
  const region={x:.7,y:.1,width:.2,height:.5}
  await f.backgrounds.save({slot:'sidebar',image:image.toString('base64'),region,revision:0})
  const crop={zoom:2,x:.4,y:.6}
  await f.avatars.save({role:'user',image:image.toString('base64'),crop,revision:0})
  const draft=await f.emblems.preview({bytes:image,label:'徽记',params:{mode:'alpha'}})
  await f.emblems.save({version:2,hero:null,conversation:[{kind:'custom',key:'custom-one',label:'徽记',draftId:draft.id},{kind:'builtin',key:'rhodes-island'}]},0)
  const value=await f.transfer.export(true)
  assert.deepEqual(ignoredThemePackageFields(value),[])
  assert.equal(value.assets.emblems.items.length,1)
  assert.deepEqual(value.assets.avatars.user.crop,crop)
  assert.ok(value.assets.backgrounds.sidebar)
  assert.deepEqual(value.assets.backgroundRegions.sidebar,region)
  await f.backgrounds.save({slot:'sidebar',image:null,revision:1})
  await f.avatars.save({role:'user',image:null,revision:1})
  await f.transfer.import(value)
  assert.ok(f.backgrounds.snapshot().sidebar)
  assert.deepEqual(f.backgrounds.snapshot().sidebar.region,region)
  assert.deepEqual(f.avatars.edit('user').crop,crop)
  const restored=f.emblems.snapshot().configuration
  assert.equal(restored.conversation[0].kind,'custom')
  assert.notEqual(restored.conversation[0].draftId,draft.id)
  assert.equal(restored.conversation[1].key,'rhodes-island')
  const broken=structuredClone(value)
  broken.assets.backgrounds.sidebar=null
  f.reject()
  await assert.rejects(f.transfer.import(broken),/模拟设置冲突/)
  assert.ok(f.backgrounds.snapshot().sidebar)
  assert.deepEqual(f.backgrounds.snapshot().sidebar.region,region)
  assert.deepEqual(f.avatars.edit('user').crop,crop)
  assert.equal(f.emblems.snapshot().configuration.conversation[0].draftId,restored.conversation[0].draftId)
})

test('rollback refuses to overwrite an avatar changed by another client during import',async t=>{
  const f=await fixture(t)
  const value=await f.transfer.export(true)
  const image=await sharp({create:{width:16,height:16,channels:4,background:'#123456'}}).png().toBuffer()
  value.assets.avatars.user = { image: image.toString('base64'), crop: { zoom: 2, x: .5, y: .5 } }
  f.onSave(async()=>{
    await f.avatars.save({role:'user',image:image.toString('base64'),revision:f.avatars.snapshot().revision})
    throw Error('设置冲突')
  })
  await assert.rejects(f.transfer.import(value),/部分素材未能自动恢复/)
  assert.equal(f.avatars.edit('user').image,image.toString('base64'))
  assert.equal(f.transfer.hasBackup,true)
})

test('progress tracks completed work and reports rollback without claiming success',async t=>{
  const f=await fixture(t), exported=[], imported=[]
  const value=await f.transfer.export(true,state=>exported.push(state))
  await f.transfer.import(value,state=>imported.push(state))
  for(const states of [exported,imported]) {
    assert.equal(states[0].value,0)
    assert.equal(states.at(-1).value,1)
    assert.ok(states.every((state,index)=>state.label && state.value>=0 && state.value<=1 && (!index || state.value>=states[index-1].value)))
  }
  f.reject()
  const failed=[]
  await assert.rejects(f.transfer.import(value,state=>failed.push(state)),/模拟设置冲突/)
  assert.equal(failed.at(-1).value,null)
  assert.match(failed.at(-1).label,/回退/)
  assert.ok(failed.every(state=>state.value!==1))
})

test('cancel export and import backup before any mutation, then allow another operation',async t=>{
  const f=await fixture(t)
  const stopped=new AbortController();stopped.abort()
  await assert.rejects(f.transfer.export(true,undefined,stopped.signal),{name:'AbortError'})
  assert.equal(f.calls.length,0)
  const value=await f.transfer.export(true), controller=new AbortController()
  f.calls.length=0
  await assert.rejects(f.transfer.import(value,()=>controller.abort(),controller.signal),{name:'AbortError'})
  assert.ok(f.calls.every(call=>!call.options.method))
  assert.equal(f.downloads.length,0)
  await f.transfer.export(false)
})

test('cancel during a confirmed asset write waits for response and rolls it back',async t=>{
  const f=await fixture(t)
  const image=await sharp({create:{width:16,height:16,channels:4,background:'#123456'}}).png().toBuffer()
  await f.backgrounds.save({slot:'full',image:image.toString('base64'),revision:0})
  const value=await f.transfer.export(true)
  value.assets.backgrounds.full=null
  value.preferences.previewTools=false
  const controller=new AbortController(), states=[]
  f.onResponse((path,options)=>{if(options.method==='POST')controller.abort()})
  f.calls.length=0
  await assert.rejects(f.transfer.import(value,state=>states.push(state),controller.signal),/操作已取消，已回退/)
  assert.ok(f.backgrounds.snapshot().full)
  assert.equal(f.preferences.previewTools,true)
  assert.equal(f.calls.filter(call=>call.options.method==='POST').length,2)
  assert.ok(states.some(state=>state.cancellable===false && /回退/.test(state.label)))
  assert.ok(states.every(state=>state.value!==1))
  await f.transfer.export(false)
})

test('cancellation aborts an active file reader and an active export request',async()=>{
  let aborted=false
  const controller=new AbortController()
  const reading=readTransferFile({FileReader:class {readAsText(){} abort(){aborted=true}}},{},controller.signal)
  controller.abort()
  await assert.rejects(reading,{name:'AbortError'})
  assert.equal(aborted,true)
  const network=new AbortController()
  let received
  const transfer=createThemeTransfer({window:{fetch:(_,options)=>new Promise((resolve,reject)=>{
    received=options.signal
    received.addEventListener('abort',()=>reject(Object.assign(Error('aborted'),{name:'AbortError'})),{once:true})
  })},getPreferences:()=>({...DEFAULT_PREFERENCES}),checkWritable:()=>1})
  const exporting=transfer.export(true,undefined,network.signal)
  assert.equal(received,network.signal)
  network.abort()
  await assert.rejects(exporting,{name:'AbortError'})
  await transfer.export(false)
})

test('cancel rollback conflict preserves the concurrent change and warns about incomplete recovery',async t=>{
  const f=await fixture(t), value=await f.transfer.export(true), controller=new AbortController()
  let intercepted=false
  const image=await sharp({create:{width:16,height:16,channels:4,background:'#123456'}}).png().toBuffer()
  value.assets.backgrounds.sidebar = image.toString('base64')
  f.onResponse(async(path,options)=>{
    if(options.method==='POST' && !intercepted){
      intercepted=true
      await f.backgrounds.save({slot:'full',image:image.toString('base64'),revision:f.backgrounds.snapshot().revision})
      controller.abort()
    }
  })
  await assert.rejects(f.transfer.import(value,undefined,controller.signal),/部分素材未能自动恢复/)
  assert.ok(f.backgrounds.snapshot().full)
  assert.equal(f.transfer.hasBackup,true)
})


test('import and rollback synchronize all three stores without server events or focus', async t => {
  const f = await fixture(t)
  const { window } = createDom('', { url: 'http://localhost/' })
  const { document } = window
  // Use the AbortSignal implementation belonging to the real Node HTTP client.
  window.AbortController = AbortController
  window.fetch = f.window.fetch
  const stores = {
    avatars: createAvatarStore({ window, document }),
    backgrounds: createBackgroundStore({ window, document }),
    emblems: createCustomEmblemStore({ window, emblems: EMBLEMS }),
  }
  t.after(() => {
    for (const store of Object.values(stores)) store.dispose()
    window.close()
  })
  await Promise.all(Object.values(stores).map(store => store.refresh()))
  f.onAssetConfiguration((kind, value) => stores[kind].applySnapshot(value))
  const empty = await f.transfer.export(true)
  const next = structuredClone(empty)
  const image = (await sharp({ create: { width: 32, height: 32, channels: 4, background: '#eecc22' } }).png().toBuffer()).toString('base64')
  const roles = ['user', 'assistant']
  for (const role of roles) next.assets.avatars[role] = { image, crop: { x: .5, y: .5, zoom: 1 } }
  next.assets.backgrounds.sidebar = image
  next.assets.emblems.conversation.reverse()
  const root = document.documentElement
  const assertDisplayed = () => {
    for (const role of roles) {
      const src = f.avatars.snapshot()[role]
      assert.ok(src)
      assert.equal(root.style.getPropertyValue('--prts-custom-' + role + '-avatar'), 'url("' + src + '")')
    }
    assert.ok(root.style.getPropertyValue('--prts-background-sidebar').includes(f.backgrounds.snapshot().sidebar.id))
    assert.deepEqual(stores.emblems.get().conversation.map(item => item.key), next.assets.emblems.conversation.map(item => item.key))
    for (const [kind, store] of Object.entries(stores)) assert.equal(store.revision, f[kind].revision)
  }
  assert.equal(root.style.getPropertyValue('--prts-custom-user-avatar'), '')
  assert.equal(root.hasAttribute('data-prts-background-sidebar'), false)
  await f.transfer.import(next)
  assertDisplayed()
  f.reject()
  await assert.rejects(f.transfer.import(empty), /模拟设置冲突/)
  assertDisplayed()
})

const digest = buffer => createHash('sha256').update(buffer).digest('hex')

for (const channels of [3, 4]) {
  test(`round trip and failed import preserve the exact ${channels}-channel WebP and region after restart`, async t => {
    const f = await fixture(t)
    const raw = Buffer.alloc(256 * 144 * channels)
    for (let i = 0; i < raw.length; i++) raw[i] = (i * 73 + Math.floor(i / 79)) % 256
    const png = await sharp(raw, { raw: { width: 256, height: 144, channels } }).png().toBuffer()
    const region = { x: .15, y: .1, width: .5, height: .4 }
    const initial = await f.backgrounds.save({ slot: 'full', image: png.toString('base64'), region, revision: 0 })
    const original = digest(await f.backgrounds.image(initial.full.id))
    const value = await f.transfer.export(true)
    assert.equal(digest(Buffer.from(value.assets.backgrounds.full, 'base64')), original)
    await f.backgrounds.save({ slot: 'full', image: null, revision: 1 })
    await f.transfer.import(value)
    assert.equal(digest(await f.backgrounds.image(f.backgrounds.snapshot().full.id)), original)
    value.assets.backgrounds.full = null
    value.assets.backgroundRegions.full = null
    f.reject()
    await assert.rejects(f.transfer.import(value), /模拟设置冲突/)
    const reopened = await createBackgroundService(join(f.directory, 'backgrounds'))
    t.after(() => reopened.dispose())
    const restored = reopened.snapshot().full
    assert.deepEqual(restored.region, region)
    assert.equal(digest(await reopened.image(restored.id)), original)
    const backup = JSON.parse(await f.downloads.at(-1).text())
    assert.equal(digest(Buffer.from(backup.assets.backgrounds.full, 'base64')), original)
  })
}

test('identical assets create no writes and a region-only import and restore reuse the image', async t => {
  const f = await fixture(t)
  const image = (await sharp({ create: { width: 64, height: 32, channels: 3, background: '#246' } }).png().toBuffer()).toString('base64')
  const initial = await f.backgrounds.save({ slot: 'sidebar', image, revision: 0 })
  await f.avatars.save({ role: 'user', image, revision: 0, crop: { zoom: 2, x: .4, y: .6 } })
  const value = await f.transfer.export(true)
  value.preferences.rightSidebarBlur = 12
  const writes = () => f.calls.filter(call => call.options.method === 'POST')
  await f.transfer.import(value)
  assert.equal(f.preferences.rightSidebarBlur, 12)
  assert.equal(writes().length, 0)
  assert.deepEqual(f.backgrounds.snapshot(), initial)
  const region = { x: .15, y: .1, width: .5, height: .4 }
  value.assets.backgroundRegions.sidebar = region
  await f.transfer.import(value)
  assert.equal(writes().length, 1)
  assert.deepEqual(JSON.parse(writes()[0].options.body), { slot: 'sidebar', region, revision: 1 })
  assert.equal(f.backgrounds.snapshot().sidebar.id, initial.sidebar.id)
  await f.transfer.restore()
  assert.equal(writes().length, 2)
  assert.deepEqual(f.backgrounds.snapshot().sidebar, initial.sidebar)
  assert.equal(f.avatars.snapshot().revision, 1)
  assert.equal(f.emblems.snapshot().revision, 0)
})

test('an edit to a skipped asset during import is preserved and prevents a false success', async t => {
  const f = await fixture(t)
  const value = await f.transfer.export(true)
  const image = (await sharp({ create: { width: 32, height: 32, channels: 3, background: '#159' } }).png().toBuffer()).toString('base64')
  value.assets.backgrounds.full = image
  value.preferences.previewTools = false
  let intercepted = false
  f.onResponse(async (path, options) => {
    if (!intercepted && path.endsWith('/backgrounds/configuration') && options.method === 'POST') {
      intercepted = true
      await f.avatars.save({ role: 'user', image, revision: 0 })
    }
  })
  await assert.rejects(f.transfer.import(value), /素材在操作期间发生变化/)
  assert.equal(intercepted, true)
  assert.equal(f.backgrounds.snapshot().full, null)
  assert.equal(f.avatars.edit('user').image, image)
  assert.equal(f.preferences.previewTools, true)
})

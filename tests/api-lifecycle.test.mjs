import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {registerAvatarApi,AVATAR_API} from '../src/server/avatars.js'
import {registerBackgroundApi,BACKGROUND_API} from '../src/server/backgrounds.js'
import {registerEmblemApi, registerAssetEvents, ASSET_EVENTS_API} from '../src/server/api.js'
import {API} from '../src/server/emblems.js'
import {apply} from '../src/index.js'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'

for (const [register, api] of [
  [registerAvatarApi, AVATAR_API],
  [registerBackgroundApi, BACKGROUND_API],
  [registerEmblemApi, API],
]) test(api + ' uses the authenticated WebServer peer on supported DSH RCs', async t => {
  let route
  const dispose = register({
    connection: { admit() { throw new Error('WebServer already handled admission') } },
    webServer: { register(value) { route = value; return () => {} } },
  }, { snapshot: () => ({ revision: 0 }) })
  assert.equal(route.auth, 'required')
  const active = new AbortController()
  const peer = { signal: active.signal }
  const server = createServer((req, res) => void route.handler(req, res, peer))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => { dispose(); server.closeAllConnections(); server.close() })
  const url = `http://127.0.0.1:${server.address().port}${api}/configuration`
  assert.equal((await fetch(url)).status, 200)
  active.abort()
  assert.equal((await fetch(url)).status, 401)
})

for (const [register, api] of [[registerAvatarApi, AVATAR_API], [registerBackgroundApi, BACKGROUND_API], [registerEmblemApi, API]]) {
  test(api + ' releases SSE subscriptions on disconnect, reconnect and disposal', { timeout: 10_000 }, async t => {
    let route, revision = 0, closed
    const listeners = new Set()
    const dispose = register({ connection: {}, webServer: { register(value) { route = value; return () => {} } } }, {
      get revision() { return revision },
      subscribe(listener) {
        listeners.add(listener)
        return () => { listeners.delete(listener); closed?.() }
      },
    })
    const peer = { signal: new AbortController().signal }
    const server = createServer((req, res) => void route.handler(req, res, peer))
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    t.after(() => { dispose(); server.closeAllConnections(); server.close() })
    const url = `http://127.0.0.1:${server.address().port}${api}/events`
    for (let attempt = 0; attempt < 3; attempt++) {
      const controller = new AbortController()
      const response = await fetch(url, { signal: controller.signal })
      assert.equal(response.status, 200)
      const reader = response.body.getReader()
      const decode = packet => new TextDecoder().decode(packet.value)
      assert.match(decode(await reader.read()), new RegExp(`"revision":${revision}`))
      assert.equal(listeners.size, 1)
      revision++
      for (const listener of listeners) listener(revision)
      assert.equal(decode(await reader.read()), `data: {"revision":${revision}}\n\n`)
      const unsubscribed = new Promise(resolve => { closed = resolve })
      if (attempt < 2) {
        controller.abort()
        await reader.cancel().catch(() => {})
      } else {
        dispose()
        assert.equal((await reader.read()).done, true)
      }
      await unsubscribed
      assert.equal(listeners.size, 0)
    }
  })
}

for(const [register,api] of [[registerAvatarApi,AVATAR_API],[registerEmblemApi,API]])test(api+' captures admission and stops retired handlers',async t=>{
  let active=true,handler,removed=false,admissions=0
  const ctx={get connection(){if(!active)throw Error('cannot get required service "connection" in inactive context');return{admit(){admissions++;return{}}}},
    webServer:{register(route){handler=route.handler;return()=>{removed=true}}}}
  const dispose=register(ctx,{snapshot:()=>({revision:0})})
  const server=createServer((req,res)=>void handler(req,res))
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>{dispose();server.closeAllConnections();server.close()})
  const url=`http://127.0.0.1:${server.address().port}${api}/configuration`
  active=false
  assert.equal((await fetch(url)).status,200)
  assert.equal(admissions,1)
  dispose()
  assert.equal(removed,true)
  assert.equal((await fetch(url)).status,503)
  assert.equal(admissions,1)
})

test('plugin registers route and worker cleanup with Cordis effects',async()=>{
  const old=process.env.DSH_HOME
  const directory=await mkdtemp(tmpdir()+'/prts-lifecycle-')
  process.env.DSH_HOME=directory
  const cleanups=[],removed=[]
  try{
    await apply({inject(names, fn) { assert.ok(['settings','systemPrompt'].includes(names[0])); },attachments:{},tools:{register:()=>()=>removed.push('tool')},connection:{admit:()=>({})},
      webServer:{register:route=>()=>removed.push(route.path)},
      effect:body=>{cleanups.push(body());return()=>{}},
      on(name){assert.equal(name,'app-boot/config-reload');return()=>{}}})
    assert.equal(cleanups.length,1)
    await cleanups[0]()
    assert.ok(removed.includes(AVATAR_API));assert.ok(removed.includes(API))
  }finally{
    if(old===undefined)delete process.env.DSH_HOME;else process.env.DSH_HOME=old
    await rm(directory,{recursive:true,force:true})
  }
})

for(const enabled of [undefined,false,true])test(`AI tool registration follows the instance switch: ${enabled}`,async()=>{
  const old=process.env.DSH_HOME,directory=await mkdtemp(tmpdir()+'/prts-tool-switch-')
  process.env.DSH_HOME=directory
  const cleanups=[],registered=new Set(),routes=new Set()
  try{
    await apply({inject(){},on(){return()=>{}},attachments:{},tools:{register:tool=>{registered.add(tool.name);return()=>registered.delete(tool.name)}},connection:{admit:()=>({})},
      webServer:{register:route=>{routes.add(route.path);return()=>routes.delete(route.path)}},
      effect:body=>{cleanups.push(body());return()=>{}}},enabled===undefined?undefined:{aiToolsEnabled:enabled})
    assert.equal(registered.size,enabled===false?1:13)
    if(enabled!==false)assert.deepEqual([...registered].sort(),['prts_avatar_apply','prts_avatar_inspect','prts_background_apply','prts_background_configure','prts_background_inspect','prts_background_preview','prts_emblem_apply','prts_emblem_inspect','prts_emblem_preview','prts_theme_export','prts_theme_import','prts_theme_import_preview','prts_theme_status'])
    assert.deepEqual(routes, new Set([AVATAR_API, BACKGROUND_API, API, ASSET_EVENTS_API]))
    for(const dispose of cleanups)await dispose()
    assert.equal(registered.size,0);assert.equal(routes.size,0)
  }finally{
    if(old===undefined)delete process.env.DSH_HOME;else process.env.DSH_HOME=old
    await rm(directory,{recursive:true,force:true})
  }
})

 test('volatile AI switch unregisters and restores tools without removing manual APIs',async()=>{
  const old=process.env.DSH_HOME,directory=await mkdtemp(tmpdir()+'/prts-tool-live-')
  process.env.DSH_HOME=directory
  let enabled=true,notify,unsubscribed=false,statusTool,oldApply,prompt,disposePrompt
  const cleanups=[],tools=new Set(),routes=new Set()
  try{
    await apply({inject(names,fn){if(names[0]==='systemPrompt')fn({
      systemPrompt:{context(value){prompt=value;return()=>{prompt=null}}},
      effect(register){disposePrompt=register()},
    })},attachments:{},on(name,fn){assert.equal(name,'app-boot/config-reload');notify=fn;return()=>{unsubscribed=true}},
      tools:{register(tool){if(tool.name==='prts_theme_status')statusTool=tool;if(tool.name==='prts_background_apply')oldApply=tool;assert.ok(!tools.has(tool.name));tools.add(tool.name);return()=>tools.delete(tool.name)}},connection:{admit:()=>({})},
      webServer:{register:route=>{routes.add(route.path);return()=>routes.delete(route.path)}},effect:body=>{cleanups.push(body());return()=>{}}},
      {aiToolsEnabled:{get:()=>enabled}})
    assert.equal(tools.size,13);notify();assert.equal(tools.size,13)
    enabled=false;notify();assert.equal(tools.size,1);assert.deepEqual(routes, new Set([AVATAR_API, BACKGROUND_API, API, ASSET_EVENTS_API]))
    assert.equal((await statusTool.execute()).enabled,false)
    assert.match(prompt.text(),/当前已关闭/);assert.equal(prompt.required,true)
    assert.throws(()=>oldApply.execute({},{}),/手动打开/)
    assert.ok(tools.has('prts_theme_status'))
    enabled=true;notify();assert.equal(tools.size,13);assert.deepEqual(routes, new Set([AVATAR_API, BACKGROUND_API, API, ASSET_EVENTS_API]))
    assert.equal((await statusTool.execute()).enabled,true)
    assert.match(prompt.text(),/当前已开启/)
    for(const dispose of cleanups)await dispose()
    assert.equal(tools.size,0);assert.equal(routes.size,0);assert.equal(unsubscribed,true);disposePrompt();assert.equal(prompt,null)
  }finally{
    if(old===undefined)delete process.env.DSH_HOME;else process.env.DSH_HOME=old
    await rm(directory,{recursive:true,force:true})
  }
 })

test('one authenticated SSE connection reports only asset revisions and releases all three subscriptions', { timeout: 10000 }, async t => {
  const services = {}
  for (const key of ['backgrounds', 'avatars', 'emblems']) {
    const listeners = new Set()
    services[key] = {
      revision: 0, listeners,
      snapshot() { assert.fail('large asset snapshots are not needed for a version event') },
      subscribe(callback) { listeners.add(callback); return () => listeners.delete(callback) },
      save() { this.revision++; for (const callback of listeners) callback(this.revision) },
    }
  }
  let route, peer = new AbortController()
  const dispose = registerAssetEvents({
    connection: { admit() { assert.fail('required routes already have an authenticated peer') } },
    webServer: { register(value) { route = value; return () => {} } },
  }, services)
  assert.equal(route.auth, 'required')
  assert.equal(route.kind, 'exact')
  assert.equal(route.path, '/prts-theme-api/events')
  const server = createServer((req, res) => route.handler(req, res, peer))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => { dispose(); server.closeAllConnections(); server.close() })
  const url = `http://127.0.0.1:${server.address().port}${route.path}`
  const count = n => {
    for (const service of Object.values(services)) assert.equal(service.listeners.size, n)
  }
  const connect = async () => {
    const response = await fetch(url)
    assert.equal(response.status, 200)
    assert.match(response.headers.get('content-type'), /text\/event-stream/)
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
    let buffer = ''
    return { reader, async next() {
      while (!buffer.includes('\n\n')) {
        const { value, done } = await reader.read()
        assert.equal(done, false)
        buffer += value
      }
      const index = buffer.indexOf('\n\n')
      const data = buffer.slice(0, index)
      buffer = buffer.slice(index + 2)
      assert.match(data, /^data: /)
      return JSON.parse(data.slice(6))
    } }
  }
  assert.equal((await fetch(url, { method: 'POST' })).status, 405)
  assert.deepEqual(await (await fetch(url + '?once=1')).json(), { avatars: 0, backgrounds: 0, emblems: 0 })
  count(0)
  const first = await connect()
  count(1)
  assert.deepEqual(await first.next(), { backgrounds: 0, avatars: 0, emblems: 0 })
  services.avatars.save()
  assert.deepEqual(await first.next(), { backgrounds: 0, avatars: 1, emblems: 0 })
  peer.abort()
  assert.equal((await first.reader.read()).done, true)
  count(0)
  assert.equal((await fetch(url)).status, 401)
  services.emblems.save()
  peer = new AbortController()
  const second = await connect()
  assert.deepEqual(await second.next(), { backgrounds: 0, avatars: 1, emblems: 1 })
  count(1)
  dispose()
  assert.equal((await second.reader.read()).done, true)
  count(0)
  assert.equal((await fetch(url)).status, 503)
})

import { API, draftView, fault } from './emblems.js'

// Avoid repeated groups: multi-megabyte images can exhaust V8's regexp stack.
export function isBase64(value){return typeof value==='string'&&value.length%4===0&&/^[A-Za-z0-9+/]*={0,2}$/.test(value)}

export async function body(req) {
  const chunks=[];let size=0
  for await(const chunk of req){size+=chunk.length;if(size>16*1024*1024)throw fault(413,'请求过大');chunks.push(chunk)}
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{throw fault(400,'请求数据无效')}
}
export function json(res,status,value){res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(JSON.stringify(value))}
export function isThemeRequestAdmitted(connection, request, peer) {
  // The RC WebServer authenticates required routes before passing their peer to the handler.
  return peer === undefined ? !('rejection' in connection.admit(request)) : !peer.signal.aborted
}

export const ASSET_EVENTS_API = '/prts-theme-api/events'

export function assetRevisions(services) {
  return Object.fromEntries(Object.entries(services).map(([key, service]) => [key, service.revision]))
}

// A legacy /<kind>/events subscriber receives { revision }. New clients share one
// stream of revision numbers, never the (potentially very large) images or masks.
export function createRevisionStreams(services) {
  const active = new Set()
  const entries = Object.entries(services)
  function open(res, signal) {
    res.writeHead(200, {
      'content-type': 'text/event-stream', 'cache-control': 'no-cache', 'x-accel-buffering': 'no',
    })
    const revisions = assetRevisions(services)
    const send = () => res.write(`data: ${JSON.stringify(revisions)}\n\n`)
    const stops = entries.map(([key, service]) => service.subscribe(revision => {
      revisions[key] = revision
      send()
    }))
    const timer = setInterval(() => res.write(': heartbeat\n\n'), 25000)
    function close() {
      if (!active.delete(close)) return
      clearInterval(timer)
      for (const stop of stops) stop()
      signal?.removeEventListener('abort', close)
      res.off('close', close)
      if (!res.destroyed && !res.writableEnded) res.end()
    }
    active.add(close)
    res.once('close', close)
    signal?.addEventListener('abort', close, { once: true })
    send()
  }
  return { open, dispose() { for (const close of active) close() } }
}

export function registerAssetEvents(ctx, services) {
  const connection = ctx.connection
  const streams = createRevisionStreams(services)
  let disposed = false
  const unregister = ctx.webServer.register({
    kind: 'exact', path: ASSET_EVENTS_API, auth: 'required',
    handler(req, res, peer) {
      if (disposed) return json(res, 503, { error: '主题服务正在重新加载' })
      if (!isThemeRequestAdmitted(connection, req, peer)) return json(res, 401, { error: '请先登录 DSH' })
      if (req.method !== 'GET') return json(res, 405, { error: '请求方法不支持' })
      if (new URL(req.url, 'http://localhost').searchParams.get('once') === '1') {
        return json(res, 200, assetRevisions(services))
      }
      streams.open(res, peer?.signal)
    },
  })
  return () => { disposed = true; unregister(); streams.dispose() }
}

export function registerEmblemApi(ctx,service) {
  const connection=ctx.connection
  let disposed=false
  const streams = createRevisionStreams({ revision: service })
  const dispose=ctx.webServer.register({kind:'prefix',path:API,auth:'required',handler:async(req,res,peer)=>{
    try {
      if(disposed){json(res,503,{error:'主题服务正在重新加载，请稍后重试'});return}
      if(!isThemeRequestAdmitted(connection,req,peer)){json(res,401,{error:'请先登录 DSH'});return}
      const path=new URL(req.url,'http://localhost').pathname.slice(API.length)
      if (req.method === 'GET' && path === '/events') return streams.open(res, peer?.signal)
      if(req.method==='GET'&&path==='/configuration'){json(res,200,service.snapshot());return}
      const exported=path.match(/^\/draft\/([a-zA-Z0-9-]+)\/export$/)
      if(req.method==='GET'&&exported){json(res,200,await service.exportAsset(exported[1]));return}
      const match=path.match(/^\/draft\/([a-zA-Z0-9-]+)(?:\/(preview\.png|source))?$/)
      if(req.method==='GET'&&match){
        if(!match[2]){const d=await service.draft(match[1]);json(res,200,{...draftView(d),value:d.value,previewPoints:d.previewPoints});return}
        const bytes=await service.image(match[1],match[2]==='source')
        res.writeHead(200,{'content-type':match[2]==='source'?'application/octet-stream':'image/png','cache-control':'private, max-age=3600','x-content-type-options':'nosniff'});res.end(bytes);return
      }
      if(req.method!=='POST')throw fault(404,'接口不存在')
      if(req.headers['x-prts-request']!=='1')throw fault(403,'缺少请求标识')
      const controller=new AbortController()
      res.on('close',()=>{if(!res.writableEnded)controller.abort(new Error('请求已取消'))})
      const data=await body(req)
      if(path==='/configuration'){json(res,200,await service.save(data.configuration,data.revision,controller.signal));return}
      if(path==='/import'){
        const d=await service.importAsset(data,controller.signal)
        json(res,200,{...draftView(d),value:d.value,previewPoints:d.previewPoints});return
      }
      if(path==='/preview'){
        if(data.image && !isBase64(data.image))throw fault(400,'图片编码无效')
        const d=await service.preview({bytes:data.image?Buffer.from(data.image,'base64'):undefined,baseId:data.draftId,params:data.params,label:data.label},controller.signal)
        json(res,200,{...draftView(d),value:d.value,previewPoints:d.previewPoints});return
      }
      throw fault(404,'接口不存在')
    }catch(error){if(!res.headersSent)json(res,error.status||500,{error:error.message});else res.end()}
  }})
  return()=>{disposed=true;dispose();streams.dispose()}
}

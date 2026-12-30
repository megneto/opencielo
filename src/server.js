import './load.js'
import http from 'node:http'
import { readFileSync, mkdirSync } from 'node:fs'
import { timingSafeEqual } from 'node:crypto'
import { resolve } from 'node:path'
import { open, check } from './db.js'
import { startPricing } from './prices.js'
import { runEvm } from './evm.js'
import { alchemy } from './alchemy.js'
import { runSol } from './sol.js'
import { telegram, runTelegram } from './telegram.js'
import { networks } from '../web/shared.js'

const port = Number(process.env.PORT || 4317),
  host = process.env.HOST || '127.0.0.1'
const local = ['127.0.0.1', 'localhost', '::1'].includes(host)
const password = process.env.TEAM_PASSWORD
if (!local && (!password || password.length < 16))
  throw Error('团队模式请在 .env 设置至少 16 位 TEAM_PASSWORD')
const auth = Buffer.from('Basic ' + Buffer.from('team:' + password).toString('base64'))
const dir = resolve(process.env.DATA_DIR || 'data')
mkdirSync(dir, { recursive: true })
const clients = new Set(),
  status = {},
  tg = { enabled: telegram }
let feedVersion = 0
const epoch = Date.now().toString(36)
const feedTag = () => epoch + '-' + feedVersion
function notify(type) {
  if (type === 'feed' || type === 'config') feedVersion++
  for (const c of clients) if (!c.write('data: ' + type + '\n\n')) c.end()
}
const pricing = process.env.PRICES !== '0'
const db = open(resolve(dir, 'opencielo.sqlite'), notify, telegram, pricing)
if (pricing) startPricing(db)
const chains = (process.env.CHAINS ?? Object.keys(networks).join(','))
  .split(',')
  .map((x) => x.trim())
const streams = process.env.ALCHEMY_API_KEY ? alchemy(db, process.env.ALCHEMY_API_KEY) : null
for (const c of Object.keys(networks)) {
  if (!chains.includes(c)) status[c] = { state: 'off' }
  else if (c === 'sol') runSol(db, status)
  else {
    const hasStream = !!streams?.supports?.(c)
    const repair = !hasStream || process.env.ALCHEMY_REPAIR !== '0'
    if (repair && hasStream && /alchemy\.com/i.test(process.env[c.toUpperCase() + '_RPC'] || ''))
      throw Error('请移除重复的 Alchemy 扫块 RPC，避免消耗免费额度。')
    // Status may be requested while the first chain ID or block is still in flight.
    status[c] = { state: repair ? 'slow' : 'idle' }
    if (hasStream) streams.add(c, repair)
    if (repair) runEvm(c, db, status)
  }
}
function health() {
  const view = { ...status }
  if (streams)
    for (const [chain, stream] of Object.entries(streams.states)) {
      const usage = streams.usage()
      const down = usage.used >= usage.limit
      const active = db.watch(chain).size > 0
      const waiting =
        stream.mode === 'webhook'
          ? !stream.lastHook
          : !stream.total || stream.active !== stream.total
      const issue = !active
        ? ''
        : down
          ? 'Alchemy 今日预算已用完'
          : stream.jobError ||
            stream.error ||
            (stream.logsOnly ? '节点不支持原生币订阅，已切为日志订阅' : '') ||
            (waiting ? (stream.mode === 'webhook' ? '等待签名回调' : '订阅连接中') : '')
      const base = view[chain]
      const state = !active
        ? 'idle'
        : base.state === 'error'
          ? 'error'
          : issue || base.state === 'slow'
            ? 'slow'
            : 'ok'
      view[chain] = { ...base, state, stream: { ...stream, usage, issue } }
    }
  return view
}
if (telegram) runTelegram(db, tg)
const keep = Number(process.env.KEEP_DAYS || 30)
if (Number.isInteger(keep) && keep > 0) setInterval(() => db.prune(keep), 3600000).unref()
setInterval(() => notify('status'), 5000).unref()
const assets = new Map(
  ['index.html', 'style.css', 'app.js', 'shared.js', 'art.js', 'demo.js', 'i18n.js', 'mark.svg'].map(
    (name) => [
      '/' + name,
      {
        data: readFileSync(new URL('../web/' + name, import.meta.url)),
        type: { html: 'text/html', css: 'text/css', js: 'text/javascript', svg: 'image/svg+xml' }[
          name.split('.').pop()
        ],
      },
    ],
  ),
)
const server = http.createServer(async (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  )
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Cache-Control', 'no-store')
  const send = (data, code = 200) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify(data))
  }
  try {
    if (local && !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(req.headers.host))
      return send({}, 403)
    const hook = /^\/hooks\/alchemy\/(eth|bsc|base|arb)$/.exec(req.url)
    if (hook && req.method === 'POST') {
      const receive = streams?.hooks[hook[1]]
      if (!receive) return send({}, 404)
      const signature = req.headers['x-alchemy-signature']
      if (!/^[a-f0-9]{64}$/i.test(signature || '')) return send({}, 401)
      const chunks = []
      let size = 0
      for await (const data of req) {
        size += data.length
        if (size > 4 * 1024 * 1024) return send({}, 413)
        chunks.push(data)
      }
      return send({}, receive(Buffer.concat(chunks), signature))
    }
    if (password) {
      const actual = Buffer.from(req.headers.authorization || '')
      if (actual.length !== auth.length || !timingSafeEqual(auth, actual)) {
        res.setHeader('WWW-Authenticate', 'Basic realm="opencielo", charset="UTF-8"')
        return send({}, 401)
      }
    }
    const url = new URL(req.url, 'http://localhost')
    const path = url.pathname
    if (req.method === 'POST' && path === '/api/update') {
      if (req.headers['x-opencielo'] !== '1' || req.headers['sec-fetch-site'] === 'cross-site')
        return send({}, 403)
      let raw = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        raw += chunk
        check(raw.length < 600000, '请求过大')
      }
      const body = JSON.parse(raw)
      return send(db.update(body.op, body))
    }
    if (req.method !== 'GET') return send({}, 405)
    if (path === '/api/config') return send(db.config())
    if (path === '/api/status')
      return send({
        app: 'opencielo',
        version: '0.6.0',
        feedTag: feedTag(),
        status: health(),
        tg: { ...tg, pending: db.pending() },
        native: process.env.NATIVE !== '0',
        prices: pricing,
        priceJobs: pricing ? db.priceCount() : 0,
      })
    if (path === '/api/feed')
      return send({ ...db.feed(Object.fromEntries(url.searchParams)), feedTag: feedTag() })
    if (path === '/api/stats') return send(db.stats())
    if (path === '/api/stream') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'X-Accel-Buffering': 'no',
        Connection: 'keep-alive',
      })
      clients.add(res)
      res.on('close', () => clients.delete(res))
      res.write('retry: 2000\ndata: config\n\n')
      return
    }
    const asset = assets.get(path === '/' ? '/index.html' : path)
    if (!asset) return send({}, 404)
    res.writeHead(200, { 'Content-Type': asset.type + '; charset=utf-8' })
    res.end(asset.data)
  } catch (e) {
    send({ error: e.status ? e.message : '请求异常' }, e.status || 400)
  }
})
server.listen(port, host, async () => {
  const url = 'http://' + (host === '::1' ? '[::1]' : '127.0.0.1') + ':' + server.address().port
  console.log('opencielo ' + url)
  if (
    process.argv.includes('--open') &&
    process.platform === 'win32' &&
    (local || host === '0.0.0.0')
  ) {
    const { spawn } = await import('node:child_process')
    spawn('explorer.exe', [url], {
      windowsHide: true,
      stdio: 'ignore',
      env: { SystemRoot: process.env.SystemRoot, PATH: process.env.PATH },
    }).on('error', () => console.log(url))
  }
})
server.on('error', (e) => {
  console.error(
    e.code === 'EADDRINUSE' ? '端口已占用，请检查服务是否已启动，或在 .env 更改 PORT。' : e.code,
  )
  process.exit(1)
})

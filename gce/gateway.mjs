import { createServer, request } from 'node:http'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const cookie = '__Host-opencielo'
const lifetime = 7 * 86400
const assets = new Map([
  ['/mark.svg', ['image/svg+xml', '../web/mark.svg']],
  ['/auth/login.js', ['text/javascript', 'login.js']],
  ['/auth/login', ['text/html', 'login.html']],
].map(([path, [type, file]]) => [path, [type, readFileSync(new URL(file, import.meta.url))]]))
const routes = new Set(['/', '/app.js', '/style.css', '/art.js', '/shared.js', '/demo.js', '/i18n.js',
  '/api/status', '/api/feed', '/api/stats', '/api/config', '/api/stream'])

async function identity(key, method, body) {
  const response = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:' + method + '?key=' + key, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12000),
    headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  })
  const data = await response.json()
  if (!response.ok) throw Error('Authentication unavailable')
  return data
}

export function gateway({
  host,
  extraOrigins = [],
  proxySecret = '',
  password,
  key,
  allowed,
  call = identity,
  port = 4317,
}) {
  if (!host || !password || !key || !allowed.size) throw Error('Missing access configuration')
  const auth = 'Basic ' + Buffer.from('team:' + password).toString('base64')
  const origin = 'https://' + host
  const allowedOrigins = new Set([
    origin,
    ...extraOrigins
      .map((o) => String(o || '').trim().replace(/\/+$/, ''))
      .filter((o) => /^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(o)),
  ])
  const sessions = new Map()
  const sends = new Map()
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
    const end = (status, body = '{}', type = 'application/json') => {
      res.writeHead(status, { 'Content-Type': type + '; charset=utf-8' })
      res.end(body)
    }
    function asset(path) {
      const [type, data] = assets.get(path)
      return end(200, data, type)
    }
    try {
      if (req.headers.host !== host || !/^\/(?!\/)/.test(req.url)) return end(403)
      const path = req.url.split('?')[0]
      const post = req.method === 'POST'
      if (!post && req.method !== 'GET') return end(405)
      if (
        post &&
        (!allowedOrigins.has(req.headers.origin) ||
          !/^application\/json(?:;|$)/i.test(req.headers['content-type'] || ''))
      )
        return end(403)
      const fwdOrigin = String(req.headers['x-forwarded-origin'] || '').trim().replace(/\/+$/, '')
      const proxyTrusted = !proxySecret || req.headers['x-proxy-secret'] === proxySecret
      const activeOrigin =
        proxyTrusted && allowedOrigins.has(fwdOrigin)
          ? fwdOrigin
          : allowedOrigins.has(req.headers.origin)
            ? req.headers.origin
            : origin
      if (!post && assets.has(path)) return asset(path)
      const token = (req.headers.cookie || '').split(/;\s*/).find(x => x.startsWith(cookie + '='))?.slice(cookie.length + 1)
      const session = sessions.get(token)
      const setCookie = (value, ttl) => res.setHeader('Set-Cookie',
        cookie + '=' + value + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + ttl)
      if (post && path === '/auth/logout') {
        sessions.delete(token)
        setCookie('', 0)
        return end(200)
      }
      if (post && (path === '/auth/send' || path === '/auth/verify')) {
        let raw = ''
        for await (const chunk of req) {
          raw += chunk
          if (raw.length > 4096) return end(413)
        }
        const input = JSON.parse(raw)
        const email = String(input.email || '').trim().toLowerCase()
        if (path === '/auth/send') {
          // Give unknown, rate-limited and valid addresses the same public response.
          if (allowed.has(email) && !(sends.get(email) > Date.now())) {
            sends.set(email, Date.now() + 60000)
            call(key, 'sendOobCode', { requestType: 'EMAIL_SIGNIN', email,
              continueUrl: activeOrigin + '/', canHandleCodeInApp: true })
              .catch(() => console.warn('Email delivery request failed'))
          }
          return end(202)
        }
        if (!allowed.has(email) || !/^[\w-]{12,1024}$/.test(input.code || '')) return end(401)
        let result
        try {
          result = await call(key, 'signInWithEmailLink', { email, oobCode: input.code })
        } catch { return end(401) }
        if (!result.idToken || !result.localId || result.email?.toLowerCase() !== email) return end(401)
        const id = randomBytes(32).toString('hex')
        for (const [sid, record] of sessions) if (record.until <= Date.now()) sessions.delete(sid)
        sessions.delete(token)
        sessions.set(id, { email, until: Date.now() + lifetime * 1000 })
        setCookie(id, lifetime)
        return end(200)
      }
      const valid = () => session && sessions.has(token) && session.until > Date.now() && allowed.has(session.email)
      if (!valid()) {
        if (!post && path === '/') return asset('/auth/login')
        return end(401)
      }
      res.setHeader('X-Opencielo-Access', 'email')
      if (!post && path === '/app.js') {
        return end(200, readFileSync(new URL('../web/app.js', import.meta.url)), 'text/javascript')
      }
      if (post ? path !== '/api/update' || req.headers['x-opencielo'] !== '1' : !routes.has(path)) return end(404)
      const headers = { authorization: auth }
      if (post) Object.assign(headers, { 'x-opencielo': '1', 'content-type': 'application/json' })
      // Never forward client credentials, address headers, absolute URLs or hook paths.
      const upstream = request({ host: '127.0.0.1', port, method: req.method, path: req.url, headers }, (reply) => {
        if (reply.statusCode === 401) { reply.resume(); return end(502) }
        res.writeHead(reply.statusCode, { 'content-type': reply.headers['content-type'] || 'application/json' })
        reply.on('error', () => res.destroy())
        reply.pipe(res)
      })
      upstream.on('error', () => res.headersSent ? res.destroy() : end(502))
      const timer = path === '/api/stream' && setInterval(() => {
        if (!valid()) res.end('event: expired\ndata: expired\n\n')
      }, 5000)
      res.on('close', () => { clearInterval(timer); upstream.destroy() })
      req.pipe(upstream)
    } catch { if (!res.headersSent) end(400) }
  })
  return server
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const env = process.env
  const allowed = new Set(readFileSync('/etc/opencielo-web/allow.txt', 'utf8')
    .split(/\s+/).filter(Boolean).map(x => x.toLowerCase()))
  const extraOrigins = String(env.EXTRA_ORIGINS || '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)
  gateway({
    host: env.PUBLIC_HOST,
    extraOrigins,
    proxySecret: env.PROXY_SECRET || '',
    password: env.TEAM_PASSWORD,
    key: env.IDENTITY_KEY,
    allowed,
  }).listen(4380, '127.0.0.1')
}

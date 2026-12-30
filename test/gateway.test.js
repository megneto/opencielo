import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { gateway } from '../gce/gateway.mjs'

test('email gateway protects private APIs, rejects replay and enforces account removal', async t => {
  const listen = async server => {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    t.after(() => { server.closeAllConnections(); server.close() })
    return server.address().port
  }
  const backend = createServer((req, res) => {
    assert.equal(req.headers.authorization, 'Basic ' + Buffer.from('team:private').toString('base64'))
    assert.equal(req.headers.cookie, undefined)
    res.end('private')
  })
  const port = await listen(backend)
  const email = 'allowed@example.com'
  const allowed = new Set([email])
  const code = 'sample-code-for-unit-test'
  let sends = 0, used = false
  const call = async (_, action, data) => {
    if (action === 'sendOobCode') { sends++; return {} }
    if (data.oobCode !== code || used) throw Error('expired')
    used = true
    return { idToken: 'sample', email, localId: 'example' }
  }
  const host = 'test.invalid'
  const server = gateway({ host, password: 'private', key: 'local', allowed, call, port })
  const publicPort = await listen(server)
  const send = async (path, data, cookie = '', origin = 'https://' + host) => {
    const client = (await import('node:http')).request({
      host: '127.0.0.1', port: publicPort, path, method: data ? 'POST' : 'GET',
      headers: { host, cookie, origin, 'content-type': 'application/json', authorization: 'Basic bogus' },
    })
    client.end(data && JSON.stringify(data))
    const [res] = await once(client, 'response')
    let body = ''
    for await (const chunk of res) body += chunk
    return { status: res.statusCode, headers: res.headers, body }
  }
  assert.match((await send('/')).body, /登录团队监控台/)
  for (const path of ['/api/config', '/api/status', '/api/feed', '/api/stream', '/app.js'])
    assert.equal((await send(path)).status, 401)
  assert.equal((await send('/auth/send', { email: 'unknown@example.com' })).status, 202)
  assert.equal(sends, 0)
  await send('/auth/send', { email })
  await send('/auth/send', { email })
  assert.equal(sends, 1)
  assert.equal((await send('/auth/verify', { email, code }, '', 'https://wrong.invalid')).status, 403)
  assert.equal((await send('/auth/verify', { email: 'unknown@example.com', code })).status, 401)
  const response = await send('/auth/verify', { email, code })
  assert.equal(response.status, 200)
  const value = response.headers['set-cookie'][0]
  assert.match(value, /HttpOnly; Secure; SameSite=Lax/)
  const cookie = value.split(';')[0]
  assert.equal((await send('/auth/verify', { email, code })).status, 401)
  assert.equal((await send('/api/feed', null, cookie)).body, 'private')
  for (const assetPath of ['/style.css', '/art.js', '/shared.js', '/demo.js', '/i18n.js'])
    assert.equal((await send(assetPath, null, cookie)).status, 200)
  assert.equal((await send('/api/update', {}, cookie)).status, 404)
  assert.equal((await send('/hooks/anything', null, cookie)).status, 404)
  allowed.clear()
  assert.equal((await send('/api/feed', null, cookie)).status, 401)
  allowed.add(email)
  await send('/auth/logout', {}, cookie)
  assert.equal((await send('/api/feed', null, cookie)).status, 401)
})

test('email gateway supports proxied Cloudflare Pages origin for continueUrl and CSRF', async (t) => {
  const listen = async (server) => {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    t.after(() => { server.closeAllConnections(); server.close() })
    return server.address().port
  }
  const backend = createServer((_req, res) => res.end('ok'))
  const port = await listen(backend)
  const email = 'allowed@example.com'
  const allowed = new Set([email])
  let continueUrl = ''
  const call = async (_k, action, data) => {
    if (action === 'sendOobCode') { continueUrl = data.continueUrl; return {} }
    return { idToken: 'tok', email, localId: 'uid' }
  }
  const host = 'origin.invalid'
  const proxyOrigin = 'https://proxy.pages.dev'
  const server = gateway({
    host,
    extraOrigins: [proxyOrigin],
    password: 'private',
    key: 'local',
    allowed,
    call,
    port,
  })
  const publicPort = await listen(server)
  const send = async (path, data, origin = proxyOrigin, fwd = proxyOrigin) => {
    const client = (await import('node:http')).request({
      host: '127.0.0.1',
      port: publicPort,
      path,
      method: data ? 'POST' : 'GET',
      headers: {
        host,
        origin,
        'x-forwarded-origin': fwd,
        'content-type': 'application/json',
      },
    })
    client.end(data && JSON.stringify(data))
    const [res] = await once(client, 'response')
    let body = ''
    for await (const chunk of res) body += chunk
    return { status: res.statusCode, headers: res.headers, body }
  }
  assert.equal((await send('/auth/send', { email })).status, 202)
  assert.equal(continueUrl, proxyOrigin + '/')
  assert.equal((await send('/auth/send', { email }, 'https://evil.invalid', 'https://evil.invalid')).status, 403)
  const verify = await send('/auth/verify', { email, code: 'valid-code-123456' })
  assert.equal(verify.status, 200)
  assert.match(verify.headers['set-cookie'][0], /^__Host-opencielo=/)
})

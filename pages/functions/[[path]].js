const FORWARD_HEADERS = [
  'cookie',
  'content-type',
  'accept',
  'accept-language',
  'x-opencielo',
  'last-event-id',
]

export async function onRequest(context) {
  const { request, env, next } = context
  const backend = String(env.BACKEND_ORIGIN || '').trim().replace(/\/+$/, '')
  if (!backend) return next()

  let target
  const incoming = new URL(request.url)
  try {
    target = new URL(incoming.pathname + incoming.search, backend)
    if (!['https:', 'http:'].includes(target.protocol)) throw Error('invalid protocol')
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid BACKEND_ORIGIN configuration' }), {
      status: 500,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    })
  }

  const headers = new Headers()
  for (const name of FORWARD_HEADERS) {
    const val = request.headers.get(name)
    if (val != null) headers.set(name, val)
  }
  const origin = request.headers.get('origin')
  if (origin) headers.set('origin', origin)
  headers.set('x-forwarded-origin', incoming.origin)
  if (env.PROXY_SECRET) headers.set('x-proxy-secret', env.PROXY_SECRET)

  const init = {
    method: request.method,
    headers,
    redirect: 'manual',
  }
  if (!['GET', 'HEAD'].includes(request.method)) init.body = request.body

  try {
    const upstream = await fetch(target.toString(), init)
    const outHeaders = new Headers(upstream.headers)
    outHeaders.delete('content-encoding')
    outHeaders.delete('content-length')
    outHeaders.set('cache-control', 'no-store')
    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: outHeaders,
    })
  } catch {
    return new Response(JSON.stringify({ error: 'Upstream opencielo backend unavailable' }), {
      status: 502,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    })
  }
}

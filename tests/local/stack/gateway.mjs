// Local stand-in for the Supabase gateway, for testing only. Not used in production.
// Serves /auth/v1 (password login with test users), /storage/v1 (files on disk) and proxies /rest/v1 to PostgREST.
import { createHmac } from 'node:crypto'
import { createServer, request as httpRequest } from 'node:http'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, normalize } from 'node:path'

const SECRET = process.env.JWT_SECRET
const STORAGE = process.env.STORAGE_DIR ?? '/tmp/nashty-stack/storage'
const PORT = 54321
const REST = { host: 'localhost', port: 54330 }

const USERS = {
  'owner@test.local': { id: '00000000-0000-4000-a000-000000000001', password: 'owner-pass-1' },
  'operator@test.local': { id: '00000000-0000-4000-a000-000000000002', password: 'operator-pass-1' },
  'stranger@test.local': { id: '00000000-0000-4000-a000-000000000003', password: 'stranger-pass-1' },
}

const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url')
function sign(payload) {
  const head = b64({ alg: 'HS256', typ: 'JWT' })
  const body = b64(payload)
  const sig = createHmac('sha256', SECRET).update(`${head}.${body}`).digest('base64url')
  return `${head}.${body}.${sig}`
}
function verify(token) {
  const [head, body, sig] = (token ?? '').split('.')
  if (!sig) return null
  const good = createHmac('sha256', SECRET).update(`${head}.${body}`).digest('base64url')
  if (good !== sig) return null
  const p = JSON.parse(Buffer.from(body, 'base64url').toString())
  if (p.exp && p.exp < Date.now() / 1000) return null
  return p
}

if (process.argv.includes('--anon-key')) {
  console.log(sign({ role: 'anon', iss: 'local', exp: Math.floor(Date.now() / 1000) + 3600 * 24 * 365 }))
  process.exit(0)
}

function session(email) {
  const u = USERS[email]
  const exp = Math.floor(Date.now() / 1000) + 3600
  const user = { id: u.id, email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} }
  return {
    access_token: sign({ sub: u.id, email, role: 'authenticated', aud: 'authenticated', exp }),
    token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: b64(email), user,
  }
}

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
  'access-control-expose-headers': '*',
}
function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'content-type': 'application/json', ...cors, ...headers })
  res.end(body === undefined ? '' : typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body))
}
const readBody = (req) =>
  new Promise((ok) => {
    const parts = []
    req.on('data', (c) => parts.push(c))
    req.on('end', () => ok(Buffer.concat(parts)))
  })

function bearer(req) {
  const a = req.headers.authorization ?? ''
  return a.startsWith('Bearer ') ? a.slice(7) : req.headers.apikey
}

createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return send(res, 204)
  const url = new URL(req.url, `http://localhost:${PORT}`)
  const path = url.pathname

  if (path.startsWith('/rest/v1/')) {
    const headers = { ...req.headers, host: `${REST.host}:${REST.port}`, authorization: `Bearer ${bearer(req)}` }
    const up = httpRequest({ ...REST, method: req.method, path: path.slice(8) + url.search, headers }, (r) => {
      res.writeHead(r.statusCode, { ...r.headers, ...cors })
      r.pipe(res)
    })
    up.on('error', () => send(res, 502, { message: 'rest down' }))
    req.pipe(up)
    return
  }

  if (path === '/auth/v1/token') {
    const body = JSON.parse((await readBody(req)).toString() || '{}')
    const grant = url.searchParams.get('grant_type')
    if (grant === 'password') {
      const u = USERS[(body.email ?? '').toLowerCase()]
      if (!u || u.password !== body.password) return send(res, 400, { error: 'invalid_grant', error_description: 'Invalid login credentials', code: 'invalid_credentials', msg: 'Invalid login credentials' })
      return send(res, 200, session(body.email.toLowerCase()))
    }
    if (grant === 'refresh_token') {
      const email = Buffer.from(body.refresh_token ?? '', 'base64url').toString()
      if (!USERS[email]) return send(res, 400, { error: 'invalid_grant', msg: 'Invalid Refresh Token' })
      return send(res, 200, session(email))
    }
    return send(res, 400, { msg: 'unsupported grant' })
  }
  if (path === '/auth/v1/user') {
    const p = verify(bearer(req))
    if (!p?.sub) return send(res, 401, { msg: 'invalid token' })
    return send(res, 200, { id: p.sub, email: p.email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} })
  }
  if (path === '/auth/v1/logout') return send(res, 204)
  if (path === '/auth/v1/recover') return send(res, 200, {})

  const pub = path.match(/^\/storage\/v1\/object\/public\/([^/]+)\/(.+)$/)
  if (pub && req.method === 'GET') {
    const file = normalize(join(STORAGE, pub[1], pub[2]))
    if (!file.startsWith(STORAGE) || !existsSync(file)) return send(res, 404, { message: 'not found' })
    const type = file.endsWith('.webp') ? 'image/webp' : 'image/jpeg'
    return send(res, 200, readFileSync(file), { 'content-type': type })
  }
  const up = path.match(/^\/storage\/v1\/object\/([^/]+)\/(.+)$/)
  if (up && (req.method === 'POST' || req.method === 'PUT')) {
    const p = verify(bearer(req))
    if (!p?.sub || p.role !== 'authenticated') return send(res, 403, { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' })
    const body = await readBody(req)
    const type = req.headers['content-type'] ?? ''
    if (!['image/webp', 'image/jpeg'].includes(type)) return send(res, 400, { statusCode: '415', error: 'invalid_mime_type', message: `mime type ${type} is not supported` })
    if (body.length > 400 * 1024) return send(res, 413, { statusCode: '413', error: 'Payload too large', message: 'The object exceeded the maximum allowed size' })
    const file = normalize(join(STORAGE, up[1], up[2]))
    if (!file.startsWith(STORAGE)) return send(res, 400, { message: 'bad path' })
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, body)
    return send(res, 200, { Key: `${up[1]}/${up[2]}` })
  }

  send(res, 404, { message: 'not found in local gateway' })
}).listen(PORT)

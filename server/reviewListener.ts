import Fastify from 'fastify'
import { networkInterfaces } from 'node:os'
import { isIPv4 } from 'node:net'
import { AppError } from './errors.js'
import { reviewPage } from './reviewPage.js'
import type { ReviewStore } from './reviewStore.js'
import type { ReviewList } from '../shared/review.js'

interface Network { address: string, netmask: string }
const port = 4320

function privateIp(ip: string) {
  return isIPv4(ip) && /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(ip)
}

function networks(): Network[] {
  return Object.values(networkInterfaces()).flatMap(entries => entries ?? [])
    .filter(n => !n.internal && n.family === 'IPv4' && privateIp(n.address) && n.netmask !== '255.255.255.255')
    .sort((a, b) => Number(b.address.startsWith('192.168.')) - Number(a.address.startsWith('192.168.')))
}

function allowed(ip: string, n: Network): boolean {
  if (!privateIp(ip)) return false
  const remote = ip.split('.').map(Number)
  const local = n.address.split('.').map(Number)
  return n.netmask.split('.').every((part, i) => (remote[i] & Number(part)) === (local[i] & Number(part)))
}

const policy = [
  "default-src 'none'", "script-src 'unsafe-inline'", "style-src 'unsafe-inline'",
  "img-src data: blob:", "media-src data: blob:", "connect-src 'self'",
  "frame-src 'self' blob:", "form-action 'none'", "base-uri 'none'", "frame-ancestors 'none'",
].join('; ')

export function createReviewServer(store: ReviewStore, network: Network) {
  // This server never registers BayTools routes, static directories or file resolvers.
  const app = Fastify({
    logger: false, bodyLimit: 24 * 1024 * 1024, requestTimeout: 30000, connectionTimeout: 15000,
    keepAliveTimeout: 5000, forceCloseConnections: true, exposeHeadRoutes: false,
  })
  app.server.maxConnections = 64
  const host = network.address + ':' + port
  const page = reviewPage()
  const buckets = new Map<string, { start: number, count: number, searches: number }>()
  const denied = () => new AppError(404, 'NOT_FOUND', '页面不存在或已停止分享')
  app.addHook('onRequest', async (request, reply) => {
    reply.headers({
      'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff',
      'content-security-policy': policy, 'x-frame-options': 'DENY', 'cross-origin-resource-policy': 'same-origin',
      'permissions-policy': 'camera=(), microphone=(), geolocation=(), usb=(), display-capture=()',
    })
    const { ip, headers } = request
    if (!allowed(ip, network) || headers.host !== host || (headers.origin !== undefined && headers.origin !== 'http://' + host)) throw denied()
    const now = Date.now()
    let bucket = buckets.get(ip)
    if (!bucket || now - bucket.start >= 60000) {
      if (buckets.size >= 1024) {
        for (const [key, entry] of buckets) if (now - entry.start >= 60000) buckets.delete(key)
        if (buckets.size >= 1024) throw denied()
      }
      bucket = { start: now, count: 0, searches: 0 }
      buckets.set(ip, bucket)
    }
    if (++bucket.count > 180) {
      throw new AppError(429, 'RATE_LIMIT', '请求频繁，请稍后重试')
    }
    if (!/^\/r\/[a-f0-9-]{36}(?:\/(?:data|search|sync))?$/.test(request.url)) throw denied()
    if (request.url.endsWith('/data')) {
      store.check(request.url.split('/')[2], network.address, headers.authorization)
      if (request.method === 'PUT' && !/^application\/json(?:\s*;|$)/i.test(headers['content-type'] ?? '')) throw denied()
    }
    if (request.url.endsWith('/search') || request.url.endsWith('/sync')) {
      store.check(request.url.split('/')[2], network.address, headers.authorization)
      if (request.method !== 'POST' || !/^application\/json(?:\s*;|$)/i.test(headers['content-type'] ?? '')) throw denied()
      if (++bucket.searches > 40) throw new AppError(429, 'RATE_LIMIT', '多语言搜索过于频繁，请稍后重试')
    }
  })
  app.setNotFoundHandler(async () => { throw denied() })
  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof AppError) {
      const retryAfterMs = error.code === 'LANGUAGE_SYNC_COOLDOWN' ? (error.details as { retryAfterMs: number }).retryAfterMs : undefined
      return reply.code(error.statusCode).send({ message: error.message, retryAfterMs })
    }
    const status = (error as { statusCode?: number }).statusCode
    const code = status && status >= 400 && status < 500 ? status : 500
    return reply.code(code).send({ message: code === 413 ? '回填内容过大' : '请求无法处理，请重试' })
  })
  type Route = { Params: { id: string } }
  app.get<Route>('/r/:id', async (request, reply) => {
    if (!store.hasPage(request.params.id, network.address)) throw denied()
    return reply.type('text/html; charset=utf-8').send(page)
  })
  app.get<Route>('/r/:id/data', async r => store.read(r.params.id, network.address, r.headers.authorization))
  app.put<Route>('/r/:id/data', async r => store.save(r.params.id, network.address, r.headers.authorization, r.body))
  app.post<Route>('/r/:id/search', { bodyLimit: 4096 }, async r => store.search(r.params.id, network.address, r.headers.authorization, r.body))
  app.post<Route>('/r/:id/sync', { bodyLimit: 1024 }, async r => {
    // Allow the upstream 30-second download timeout to report a safe error to the page.
    r.raw.socket.setTimeout?.(35_000)
    return store.sync(r.params.id, network.address, r.headers.authorization, r.body)
  })
  return app
}

export class ReviewListener {
  private server?: ReturnType<typeof createReviewServer>
  private address: string | null = null
  private timer?: NodeJS.Timeout
  private warning: string | null = null

  constructor(private store: ReviewStore) {}

  list(): ReviewList {
    const tasks = this.store.list().map(t => t.link && !t.link.startsWith('http://' + this.address + ':') ? { ...t, link: null } : t)
    return { tasks, addresses: networks().map(n => n.address), bind: this.address, warning: this.warning ?? this.store.warning }
  }

  private async listen(address: string) {
    if (this.address === address) return
    if (this.server) throw new AppError(409, 'REVIEW_BIND', '请先停止其他网卡上的分享')
    const network = networks().find(n => n.address === address)
    if (!network) throw new AppError(400, 'REVIEW_ADDRESS', '所选内网地址不可用，请检查网卡')
    const server = createReviewServer(this.store, network)
    try {
      await server.listen({ host: network.address, port })
    } catch {
      await server.close()
      throw new AppError(409, 'REVIEW_PORT', '无法在所选网卡启动分享，请检查端口 4320 是否被占用')
    }
    this.address = address
    this.server = server
    this.warning = null
  }

  async close() {
    clearTimeout(this.timer)
    const server = this.server
    this.server = undefined
    this.address = null
    if (server) await server.close()
  }

  private async schedule() {
    clearTimeout(this.timer)
    const grants = this.store.grants().filter(g => g.address === this.address)
    if (!grants.length) return this.close()
    const delay = Math.min(24 * 3600000, ...grants.map(g => Date.parse(g.expiresAt) - Date.now()))
    this.timer = setTimeout(() => { void this.store.run(() => this.schedule()) }, Math.max(1, delay)).unref()
  }

  async restore() {
    await this.store.run(async () => {
      const grant = this.store.grants()[0]
      if (!grant) return
      try {
        await this.listen(grant.address)
        await this.schedule()
      } catch {
        this.warning = '未能恢复内网分享。请检查原网卡、端口或停止后重新分享。'
      }
    })
  }

  async share(id: string, options: { address: string, hours: number } | null) {
    return this.store.run(async () => {
      if (options) {
        if (!Number.isInteger(options.hours) || options.hours < 1 || options.hours > 720) {
          throw new AppError(400, 'REVIEW_HOURS', '有效期为 1 至 720 个整小时')
        }
        await this.listen(options.address)
      }
      try {
        await this.store.setSharing(id, options)
      } finally {
        await this.schedule()
      }
      if (!this.store.grants().length) this.warning = null
      return this.store.admin(id)
    })
  }
}

import { describe, expect, it, vi } from 'vitest'
import worker from '../src/index'

vi.mock('@resvg/resvg-wasm/index_bg.wasm?module', () => ({ default: {} }))
vi.mock('@resvg/resvg-wasm', () => ({
  initWasm: () => {
    throw new Error('HEAD must not render an image')
  },
}))

describe('preview HTTP responses', () => {
  const base = 'https://example.test/og/facilities/'
  const first = async () => ({ name: 'Test', facilityType: 'Clinic' })
  const bind = vi.fn<(id: string) => { first: typeof first }>(() => ({ first }))
  const prepare = vi.fn<(sql: string) => { bind: typeof bind }>(() => ({ bind }))
  const env = { REGISTRY: { prepare } as unknown as D1Database }

  it('handles HEAD without rendering and includes cache and safety headers', async () => {
    const response = await worker.fetch(new Request(base + 'test', { method: 'HEAD' }), env)
    expect(response.status).toBe(200)
    expect(response.body).toBeNull()
    expect(response.headers.get('content-type')).toBe('image/png')
    expect(response.headers.get('cache-control')).toContain('max-age=86400')
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(bind).toHaveBeenCalledWith('test')
  })

  it('rejects unsupported methods and malformed IDs before database work', async () => {
    prepare.mockClear()
    const post = await worker.fetch(new Request(base + 'test', { method: 'POST' }), env)
    expect(post.status).toBe(405)
    expect(post.headers.get('allow')).toBe('GET, HEAD')
    for (const id of ['%', 'a'.repeat(257), '']) {
      const response = await worker.fetch(new Request(base + id), env)
      expect(response.status).toBe(404)
      expect(response.headers.get('content-security-policy')).toContain("default-src 'none'")
    }
    expect(prepare).not.toHaveBeenCalled()
  })
})

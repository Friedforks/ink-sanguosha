/** Outbound fetch routed through the Go gateway's guarded egress proxy.

 * The gateway blocks loopback/private/link-local destinations at dial time
 * (inside DialContext.Control), closing the DNS-rebinding window that the
 * DoH pre-check in models.ts cannot cover. Only the loopback rules engine
 * can reach the proxy (same bearer guard as /internal/db).
 */
export function goEgress(origin: string, token: string): typeof fetch {
  const endpoint = origin.replace(/\/+$/, '') + '/internal/fetch'
  return async (input, init = {}) => {
    const url = typeof input === 'string' || input instanceof URL ? String(input) : input.url
    const headers: Record<string, string> = {}
    const raw = init.headers
    if (raw) {
      if (Array.isArray(raw)) for (const [key, value] of raw) headers[key] = String(value)
      else for (const [key, value] of Object.entries(raw)) headers[key] = String(value)
    }
    const body = typeof init.body === 'string'
      ? Buffer.from(init.body, 'utf8').toString('base64')
      : ''
    const signal = init.signal
    const controller = new AbortController()
    if (signal) {
      if (signal.aborted) controller.abort()
      else signal.addEventListener('abort', () => controller.abort(), { once: true })
    }
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ url, method: init.method ?? 'POST', headers, body, timeoutMs: 60_000 }),
      signal: controller.signal,
      redirect: 'manual',
    })
    if (!resp.ok) throw new Error('egress proxy HTTP ' + resp.status)
    const data = (await resp.json()) as { status: number; headers: Record<string, string>; body: string }
    const bytes = Uint8Array.from(Buffer.from(data.body, 'base64'))
    return new Response(bytes, { status: data.status, headers: data.headers })
  }
}

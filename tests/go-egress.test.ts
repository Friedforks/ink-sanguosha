import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { goEgress } from '../server/go-egress'

test('goEgress routes custom calls through the guarded proxy and rebuilds the response', async () => {
  const upstream = createServer(async (req, res) => {
    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(chunk as Buffer)
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    assert.equal(req.headers.authorization, 'Bearer bridge-token')
    assert.equal(body.url, 'https://api.example.com/chat/completions')
    assert.equal(body.method, 'POST')
    assert.equal(body.headers.Authorization, 'Bearer secret')
    assert.ok(body.body.length > 0, 'request body forwarded')
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({
      status: 200,
      headers: { 'Content-Type': 'application/json' },
      body: Buffer.from('{"ok":true}').toString('base64'),
    }))
  })
  await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve))
  const port = (upstream.address() as { port: number }).port
  const transport = goEgress(`http://127.0.0.1:${port}`, 'bridge-token')
  const resp = await transport('https://api.example.com/chat/completions', {
    method: 'POST',
    headers: { Authorization: 'Bearer secret', 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'x' }),
  })
  assert.equal(resp.status, 200)
  assert.equal(resp.headers.get('content-type'), 'application/json')
  assert.equal(await resp.text(), '{"ok":true}')
  upstream.close()
})

test('goEgress propagates aborts to the proxy request', async () => {
  const upstream = createServer(() => { /* never respond */ })
  await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve))
  const port = (upstream.address() as { port: number }).port
  const transport = goEgress(`http://127.0.0.1:${port}`, 'bridge-token')
  const controller = new AbortController()
  const pending = transport('https://slow.example.com/chat/completions', { signal: controller.signal })
  controller.abort()
  await assert.rejects(pending)
  upstream.close()
})

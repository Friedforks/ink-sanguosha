import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import test from 'node:test'
import {localModel} from '../backend/local-model'

test('self-hosted inference accepts only its configured endpoint and never follows redirects', async t => {
  let redirected = 0
  const server = createServer((req, res) => {
    if (req.url === '/agent/decide') {
      res.writeHead(307, {Location: '/elsewhere'})
    } else {
      redirected++
    }
    res.end()
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve())))
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const base = 'http://127.0.0.1:' + address.port
  const endpoint = base + '/agent/decide'
  const local = localModel(endpoint)
  const seat = {op: 'seat', kind: 'model', provider: 'localrl'}
  assert.equal(local.seat({...seat, endpoint: base.replace('127.0.0.1','localhost') + '/agent'}).endpoint, endpoint)
  assert.equal(local.seat(seat).endpoint, endpoint)
  for (const url of [base + '/other', 'http://127.0.0.1:1/agent', endpoint + '?key=x', endpoint + '#fragment']) {
    assert.throws(() => local.seat({...seat, endpoint: url}))
    await assert.rejects(async () => local.request(url))
  }
  const publicSeat = {...seat, provider:'custom', endpoint:'https://example.com/v1'}
  assert.equal(local.seat(publicSeat), publicSeat)
  const response = await local.request(endpoint, {method:'POST', redirect:'follow'})
  assert.equal(response.status, 307)
  await response.body?.cancel()
  assert.equal(redirected, 0)
})

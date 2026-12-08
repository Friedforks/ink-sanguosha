import {DEFAULT_LOCAL_RL_URL, localEndpointURL} from '../server/local-rl'
import {TableError} from '../server/models'
import type {Data} from '../server/room'

function canonical(input: string) {
  const url = new URL(localEndpointURL(input))
  if (url.search || url.hash) throw new TableError('本地推理地址不能包含查询参数或片段。')
  url.hostname = '127.0.0.1'
  return url.href
}

export function localModel(config = DEFAULT_LOCAL_RL_URL, send: typeof fetch = fetch) {
  const endpoint = canonical(config)
  function check(input: string) {
    if (canonical(input) !== endpoint) throw new TableError('此服务器只允许使用管理员配置的本地推理地址。', 403)
  }
  return {
    seat(data: Data): Data {
      if (data.op !== 'seat' || data.kind !== 'model' || typeof data.provider !== 'string' || data.provider.trim() !== 'localrl') return data
      if (data.endpoint != null && typeof data.endpoint !== 'string') throw new TableError('本地推理地址无效。')
      if (typeof data.endpoint === 'string' && data.endpoint.trim()) check(data.endpoint)
      return {...data, endpoint}
    },
    // Check the destination again for rooms saved before an administrator
    // changed their configuration. Connect to the numeric loopback address.
    request: ((input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
      check(input instanceof Request ? input.url : String(input))
      return send(endpoint, {...init, redirect: 'manual'})
    }) satisfies typeof fetch,
  }
}

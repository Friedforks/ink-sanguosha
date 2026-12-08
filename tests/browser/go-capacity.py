"""Local multi-room propagation benchmark. Requires Python 3.11+ and aiohttp."""
import argparse
import asyncio
import json
import math
from time import perf_counter
from uuid import uuid4
from urllib.parse import urlparse
import aiohttp


async def benchmark(base, rooms, observers, steps):
    if urlparse(base).hostname not in {'localhost', '127.0.0.1', '::1'}:
        raise ValueError('Use an isolated loopback Go service')
    if min(rooms, steps) < 1 or observers < 0 or observers + 5 > 100:
        raise ValueError('Use at least one room and at most 95 observers per table')
    sessions, sockets, tables = [], [], []
    latency, payloads = [], []
    def client():
        c = aiohttp.ClientSession(cookie_jar=aiohttp.CookieJar(unsafe=True),timeout=aiohttp.ClientTimeout(total=30))
        sessions.append(c)
        return c
    async def post(c, op, **kw):
        async with c.post(base + '/api/table', json={'op': op, **kw}) as r:
            answer = await r.json()
            if r.status != 200:
                raise RuntimeError((op, r.status, answer.get('error')))
            return answer['room']
    async def table():
        host = client()
        room = await post(host,'create',name='压测房主',size=5,mode='identity')
        code, clients = room['code'], [host]
        tables.append((host, code))
        for n in range(1,5+observers):
            c = client()
            await post(c,'join',code=code,name=f'压测席{n}')
            clients.append(c)
        for i,c in enumerate(clients[:5]):
            await post(c,'seat',code=code,index=i,kind='human')
        await post(host,'start',code=code)
        for _ in range(5):
            states = await asyncio.gather(*(post(c,'state',code=code) for c in clients[:5]))
            i = next(i for i,v in enumerate(states) if v.get('decision'))
            decision = states[i]['decision']
            await post(clients[i],'act',code=code,decisionId=decision['id'],optionId=decision['options'][0]['id'])
        peers = []
        for c in clients:
            sock = await c.ws_connect(base+'/api/table/ws?code='+code)
            sockets.append(sock)
            first = await sock.receive_json()
            assert first['type']=='snapshot'
            peers.append(sock)
        return host,code,peers
    async def exchange(item):
        host,code,peers = item
        for i in range(steps+1):
            mark = 'bench-'+uuid4().hex[:12]
            async def receive(sock):
                size=0
                while True:
                    frame=await asyncio.wait_for(sock.receive_str(),12)
                    size+=len(frame.encode('utf8'))
                    if mark in frame:
                        return perf_counter(),size
            waits = [asyncio.create_task(receive(sock)) for sock in peers]
            start=perf_counter()
            await post(host,'chat',code=code,clientId=mark,text=mark)
            delivered = await asyncio.gather(*waits)
            if i:
                latency.append((max(t for t,_ in delivered)-start)*1000)
                payloads.append(sum(n for _,n in delivered))
            await asyncio.sleep(1.05)
    try:
        active=await asyncio.gather(*(table() for _ in range(rooms)))
        await asyncio.gather(*(exchange(t) for t in active))
        latency.sort()
        quant=lambda p:round(latency[math.ceil(len(latency)*p)-1],2)
        print(json.dumps({'rooms':rooms,'connections':rooms*(5+observers),'samples':len(latency),'publicChatLastReceiverMs':{'p50':quant(.5),'p95':quant(.95),'p99':quant(.99)},'meanTableUpdateBytes':round(sum(payloads)/len(payloads))}))
    finally:
        await asyncio.gather(*(s.close() for s in sockets),return_exceptions=True)
        await asyncio.gather(*(post(c,'close',code=code) for c,code in tables),return_exceptions=True)
        await asyncio.gather(*(c.close() for c in sessions))

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('url')
    p.add_argument('--rooms',type=int,default=3)
    p.add_argument('--observers',type=int,default=3)
    p.add_argument('--steps',type=int,default=8)
    a=p.parse_args()
    asyncio.run(benchmark(a.url.rstrip('/'),a.rooms,a.observers,a.steps))


import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createPortraitResolver, heroAsset, heroImage, portraitByIndex, portraitByName, portraitNames, visibleActor } from '../app/game-ui/public-portrait'
import { Portrait, PortraitBadge } from '../app/game-ui/visuals'
import { heroesForRuleset, team3v3Heroes } from '../game/catalog'
import { createGame } from '../game/engine'
import { kingdomView } from '../game/kingdoms'
import { kingdomHeroesForEdition } from '../game/kingdoms-catalog'
import { duelHeroes } from '../game/ranked-pool'
import { portraitFiles } from '../lib/portrait-files.mjs'

const catalogue = (['classic','mobile'] as const).flatMap(edition=>[
  ...heroesForRuleset('all',edition), ...kingdomHeroesForEdition(edition),
  ...duelHeroes(edition), ...team3v3Heroes('all',edition), ...team3v3Heroes('all',edition,1),
])
const pathFor = (name:string) => heroAsset(name)+'.webp'
const basename = (name:string) => pathFor(name).split('/').at(-1)!
const badge = (names:string[]) => renderToStaticMarkup(createElement(PortraitBadge,{names}))

test('立绘 · 所有玩法及旧统帅池的编号、头像名称、选将与牌桌指向同一画稿',()=>{
  for (const h of catalogue) {
    const label = h.name+' '+h.portrait
    const byIndex = portraitByIndex(h.portrait)
    const byName = portraitByName(h.name)
    assert.ok(byIndex && byName,label)
    assert.equal(pathFor(byIndex.name),pathFor(h.name),label)
    assert.equal(pathFor(byName.name),pathFor(h.name),label)
    assert.equal(byName.faction,h.faction,label)
    const url=heroImage(h.name,h.faction)
    if (!url.startsWith('data:')) {
      const html=renderToStaticMarkup(createElement(Portrait,{index:h.portrait}))
      assert.ok(html.includes(url) && badge([h.name]).includes(url),label)
    }
  }
  assert.equal(portraitByIndex(-1),undefined)
  assert.equal(portraitByName('暗将'),undefined)
  assert.equal(portraitByIndex(0)?.name,'曹操')
  assert.equal(portraitByIndex(4300+24)?.name,'张任')
  assert.equal(portraitByIndex(5004)?.name,'卞夫人')
})

test('立绘 · 独立版本不能借用旧图，开源版缺图回退至对应姓名与势力',()=>{
  const sourceOnly=createPortraitResolver(portraitFiles('tests/no-private-portrait-folder'))
  for (const [name,base] of [
    ['界·孙权','孙权'],['SP孙尚香','孙尚香'],['sp庞统','庞统'],['sp太史慈','太史慈'],
    ['陈武董袭·旧','陈武董袭'],['国战于禁','于禁'],
  ]) {
    assert.notEqual(pathFor(name),pathFor(base))
    const partial=createPortraitResolver([basename(base)])
    assert.equal(partial(name),sourceOnly(name))
    const uri=sourceOnly(name)
    assert.ok(uri.startsWith('data:image/svg+xml'),name)
    const svg=decodeURIComponent(uri.split(',')[1])
    for (const letter of name+portraitByName(name)!.faction) assert.ok(svg.includes('>'+letter+'</text>'),name)
  }
  assert.equal(pathFor('仲帝袁术'),pathFor('袁术'))
  assert.equal(pathFor('国战黄月英'),pathFor('黄月英'))
  assert.equal(pathFor('界徐盛'),pathFor('徐盛'))
  assert.equal(createPortraitResolver([basename('SP孙尚香')])('SP孙尚香'),pathFor('SP孙尚香')+'?v=ink221')
})

test('立绘 · 国战暗置、明置、移除副将与全知回放使用相应的可见范围',()=>{
  const game=createGame(['甲','乙','丙','丁'],8204,'standard','random','kingdoms',0,undefined,'mobile')
  const p=game.players[0]
  p.kingdom={edition:'mobile',head:'吕范',deputy:'蒋钦',headShown:false,deputyShown:false}
  const view=(owner:boolean)=>({seat:0,hero:'吕范',faction:'吴',kingdom:kingdomView(p,owner)})
  assert.equal(badge(portraitNames(view(false))),'')
  assert.equal(badge(portraitNames(view(true))),'')
  assert.deepEqual(visibleActor(view(true),'尚义'),{name:'1号席',faction:''})
  assert.deepEqual(portraitNames(view(true),true),['吕范','蒋钦'])
  p.kingdom.deputyShown=true
  assert.deepEqual(portraitNames(view(true)),['蒋钦'])
  assert.equal(visibleActor(view(true),'调度')?.name,'蒋钦')
  const deputy=badge(portraitNames(view(false)))
  assert.ok(deputy.includes(heroImage('蒋钦')) && !deputy.includes(heroImage('吕范')))
  p.kingdom.headShown=true
  assert.equal(visibleActor(view(false),'尚义')?.portrait,heroImage('蒋钦'))
  const pair=badge(portraitNames(view(false)))
  assert.ok(pair.includes(heroImage('吕范')) && pair.includes(heroImage('蒋钦')))
  p.flags.kgRemovedSlots=['deputy']
  assert.deepEqual(portraitNames(view(true),true),['吕范'])
})

test('立绘 · 构建清单仅收录真实 WebP，完整素材发布逐图校验可用性和重复文件',t=>{
  // INK_REQUIRE_PORTRAITS=1 enforces complete coverage for the private release.
  const files=new Set<string>(portraitFiles())
  const expected=new Map(catalogue.map(h=>[basename(h.name),h.name]))
  const missing:string[]=[]
  const owners=new Map<string,string>()
  for(const [file,name] of expected) {
    const uri=heroImage(name)
    if(!files.has(file)) {
      missing.push(name)
      assert.ok(uri.startsWith('data:image/svg+xml'),name)
      continue
    }
    assert.equal(uri.split('?')[0],pathFor(name),name)
    const bytes=readFileSync('public/assets/heroes/'+file)
    assert.equal(bytes.toString('ascii',0,4),'RIFF',file)
    assert.equal(bytes.readUInt32LE(4)+8,bytes.length,file)
    assert.equal(bytes.toString('ascii',8,12),'WEBP',file)
    let frames=0
    for(let i=12;i<bytes.length;) {
      const kind=bytes.toString('ascii',i,i+4)
      const size=bytes.readUInt32LE(i+4)
      assert.ok(size>0 && i+8+size<=bytes.length,file)
      assert.ok(kind!=='ANIM' && kind!=='ANMF',file)
      if(kind==='VP8 ' || kind==='VP8L') frames++
      i+=8+size+(size%2)
    }
    assert.equal(frames,1,file)
    const digest=createHash('sha256').update(bytes).digest('hex')
    assert.ok(!owners.has(digest),name+' 与 '+owners.get(digest)+' 重复')
    owners.set(digest,name)
  }
  t.diagnostic('独立画稿 '+owners.size+'/'+expected.size+'，未绘制 '+missing.length)
  if(process.env.INK_REQUIRE_PORTRAITS==='1') assert.equal(missing.length,0,'缺图 '+missing.join('、'))
})

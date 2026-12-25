import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync, readdirSync } from 'node:fs'
import { heroImage, visibleActor } from '../app/game-ui/public-portrait'
import { heroes, team3v3Heroes } from '../game/catalog'
import { kingdomHeroesForEdition } from '../game/kingdoms-catalog'

test('立绘 · 已有的武将原稿仍可用，所有武将都获得本地图片或姓名势力印',()=>{
  const all=[...heroes,...team3v3Heroes('all','mobile'),...kingdomHeroesForEdition('mobile')]
  for(const h of all) {
    const uri=heroImage(h.name,h.faction)
    if(uri.startsWith('data:')) {
      const svg=decodeURIComponent(uri.split(',')[1])
      assert.ok(svg.includes('>'+h.faction+'</text>'),h.name)
      for(const ch of h.name.replace(/\s/g,''))assert.ok(svg.includes('>'+ch+'</text>'),h.name)
    } else {
      assert.ok(existsSync('public'+uri.split('?')[0]),h.name)
    }
  }
  for(const file of readdirSync('public/assets/heroes').filter(name=>name.endsWith('.webp'))){
    const name=file.slice(0,-5).split('-').map(code=>String.fromCodePoint(parseInt(code,16))).join('')
    assert.equal(heroImage(name).split('?')[0],'/assets/heroes/'+file)
  }
})
test('立绘 · 隐藏武将无图像泄露，无法将牌谱文本注入 SVG',()=>{
  const hidden=visibleActor({seat:2,hero:'',faction:''} as Parameters<typeof visibleActor>[0])
  assert.equal(hidden?.portrait,undefined)
  const svg=decodeURIComponent(heroImage('隐<x/><script>','魏').split(',')[1])
  assert.ok(!svg.includes('<script>')&&!svg.includes('<x/>'))
})

import {heroesForRuleset} from '../../game/catalog';
const heroes = new Map(heroesForRuleset('all').map(h => [h.name,h]));
const skills = (name:string) => heroes.get(name)?.skills.map(s=>s.name) ?? [];
export function oldRank(hero:string,role:string,lord:{hero:string,faction:string}){
  const h=heroes.get(hero),set=new Set(skills(hero));
  const bonus=(...names:string[])=>names.reduce((s,k)=>s+Number(set.has(k)),0);
  let score=(h?.hp??3)*2+bonus('制衡','英姿','闭月','进趋','缔盟','窃听','突袭','龙魂')*5;
  score+=bonus('归心','急救','破军','奸雄','遗计','潜袭','铁骑','诛害','绝境','涉猎','攻心')*4;
  if(role==='主公') score+=bonus('护驾','救援','激将')*6+bonus('奸雄','归心','放逐','仁德')*7;
  if(role==='忠臣'){
    score+=bonus('急救','青囊','慷忾','节命','仁德','鬼道','鬼才','倾国','补益')*6;
    if(lord?.faction===h?.faction&&lord&&skills(lord.hero).some(k=>['护驾','激将','救援'].includes(k)))score+=5;
  }
  if(role==='反贼') score+=bonus('破军','铁骑','完杀','烈弓','咆哮','无双','马术','苦肉','诈降','双雄')*6;
  if(role==='内奸') score+=bonus('浴火','龙魂','不屈','制衡','洛神','武圣','潜心','涅槃','奸雄')*5;
  return score+Number(hero.startsWith('界'));
}


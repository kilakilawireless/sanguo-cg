// 狀態視窗：能力與配點、裝備、道具、技能、聲望。
import {h,modal,toast,bar,ask,injTag,choose} from './ui.mjs';
import {injuryOf,treatCost} from '../core/injury.mjs';
import {elemMod,raceMod} from '../core/combat.mjs';
import {G,save,repTitle} from '../game.mjs';
import {FIST_ATK,careTargets,useFieldSkill,stats,allocBp,jobTitle,equip,unequip,useItemOutside,canEquip,capOf,forgetSkill,BAG_SIZE,weaponOf,removeItem,useLv,betterGear,gearUpgrades} from '../core/player.mjs';
import {BP_KEYS,BP_NAMES,STAT_NAMES,ELEMS,ELEM_NAMES,singleCapAt,expFor} from '../core/stats.mjs';
import {ITEMS,SLOTS,SLOT_NAMES,WEAPON_TYPE_NAMES,sellPrice} from '../data/items.mjs';
// 盾、飾品只有文字版做得出來：主遊戲沒有這類道具時不列空格（第 67 輪）
const HAS_SLOT=new Set(Object.values(ITEMS).map(it=>it.slot).filter(Boolean));
import {SKILLS,SKILL_EXP,SKILL_SLOTS,weaponOk} from '../data/skills.mjs';
import {JOBS,gearCap,skillCap} from '../data/jobs.mjs';
import {OFFICERS,PARTY_MAX} from '../data/officers.mjs';
import {officerStats,officerUnit} from '../core/officer.mjs';
import {partyOf,setPetOut,releasePet} from '../core/player.mjs';
import {petStats,gradeSum,PET_MAX,petSkills,petLearnLv} from '../core/pet.mjs';
import {MONSTERS} from '../data/monsters.mjs';
import {QUESTS,QUEST_ORDER} from '../data/quests.mjs';
import {PLACES} from '../data/places.mjs';
import {RECIPES,CRAFT_EXP} from '../data/recipes.mjs';
import {questOf,questProgress,promoteCheck} from '../core/player.mjs';

export function itemLine(id){const it=ITEMS[id],b=[];
 if(it.slot){b.push(`${it.lv}級`);if(it.type)b.push(WEAPON_TYPE_NAMES[it.type]);if(it.armor)b.push({heavy:'鎧',light:'衣',robe:'袍'}[it.armor]);
  for(const k of ['atk','def','agi','spr','matk'])if(it[k])b.push(`${{atk:'攻',def:'防',agi:'敏',spr:'精',matk:'魔攻'}[k]}${it[k]>0?'+':''}${it[k]}`);if(it.ranged)b.push('遠距');}
 else if(it.desc)b.push(it.desc);
 return b.join(' ');}

// 收材料的委託寫哪裡採得到（第一個有這種材料的地方＋要哪種採集技能；第 89 輪）
// 圖鑑清單：打倒過的寫名字和打倒幾隻，沒打過的寫？？？，都寫在哪裡出沒（第 349、353 輪）；能不能抓、寵物裡有沒有（第 362 輪）；最上面寫打倒最多的是哪種（第 356 輪）；照出現等級由低到高排（第 364 輪）、可切只看還沒打倒的（第 359 輪）
function monWhere(id){return Object.values(PLACES).filter(pl=>[...(pl.mons||[]),...Array.from({length:pl.floors||1},(_,i)=>pl.floorMons?.(i+1)||[]).flat(),...(pl.boss?.group||[])].some(m=>m[0]===id)).map(pl=>pl.name+(pl.boss?.group[0][0]===id?'（頭目）':'')).join('、');}
// 圖鑑寫這種怪出現的等級範圍（樓層等級同 view/field.mjs floorLv；第 360 輪），最低等級比你高 3 級以上標紅（第 361 輪）
function monLv(id){let lo=Infinity,hi=-Infinity;const add=(a,b)=>{lo=Math.min(lo,a);hi=Math.max(hi,b);};
 for(const pl of Object.values(PLACES)){if(!pl.lv)continue;if((pl.mons||[]).some(m=>m[0]===id))add(pl.lv[0],pl.lv[1]);
  for(let f=1;f<=(pl.floors||0);f++)if((pl.floorMons?.(f)||[]).some(m=>m[0]===id)){const a=pl.lv[0]+Math.floor((f-1)*(pl.lv[1]-pl.lv[0])/Math.max(1,pl.floors-1));add(a,Math.min(pl.lv[1],a+2));}
  for(const m of pl.boss?.group||[])if(m[0]===id)add(m[1],m[1]);}
 return lo<=hi?[lo,hi]:null;}
const lvText=([a,b])=>a===b?`Lv${a}`:`Lv${a}～${b}`;
// 打倒過的也寫種族、屬性、你打牠加減多少（同 core/battle.mjs；第 350 輪）
const DEX_RACE={human:'人形',beast:'野獸',plant:'植物',undead:'不死',dragon:'龍',flying:'飛行',insect:'昆蟲',special:'特殊',metal:'金屬',demon:'邪魔'};
function showDex(p){const seen=new Set(p.rec?.seen||[]),ids=Object.keys(MONSTERS).sort((a,b)=>(monLv(a)?.[0]??999)-(monLv(b)?.[0]??999));
 const top=Object.entries(p.rec?.n||{}).filter(([id])=>MONSTERS[id]).sort((a,b)=>b[1]-a[1])[0];
 modal(`圖鑑 ${seen.size}/${ids.length}`,h('div',{class:'col'},top?h('div',{class:'small'},`打倒最多的是${MONSTERS[top[0]].name}（${top[1]} 隻）`+(seen.size<ids.length?`，還差 ${ids.length-seen.size} 種收齊。`:'，全部收齊了！')):null,seen.size>0&&seen.size<ids.length?(b=>(b.onclick=()=>{const on=b.dataset.on!=='1';b.dataset.on=on?'1':'';b.textContent=on?'全部列出':'只看還沒打倒的';for(const r of b.parentNode.querySelectorAll('[data-seen]'))r.style.display=on?'none':'';},b))(h('button',{class:'small'},'只看還沒打倒的')):null,...ids.map(id=>h('div',{'data-seen':seen.has(id)?'1':null,class:'small'+(seen.has(id)?'':' muted')},seen.has(id)?h('b',{},MONSTERS[id].name):'？？？',seen.has(id)?`　${DEX_RACE[MONSTERS[id].race]||''}・${ELEMS.filter(k=>MONSTERS[id].elem?.[k]).map(k=>ELEM_NAMES[k]+MONSTERS[id].elem[k]).join('')||'無屬性'}・你打牠${(v=>(v>0?'+':'')+v)(Math.round(elemMod(p.elem,MONSTERS[id].elem)+raceMod('human',MONSTERS[id].race)))}%`+(p.rec?.n?.[id]?`・打倒 ${p.rec.n[id]} 隻`:'')+(MONSTERS[id].boss?'・頭目抓不到':(p.pets||[]).some(x=>x.mon===id)?'・寵物裡有':'・可捕捉'):'',`　${monWhere(id)||'不明'}`,(r=>r?h('span',{class:r[0]-p.lv>=3?'red':null},`（${lvText(r)}${r[0]-p.lv>=3?'，比你高':''}）`):null)(monLv(id))))));}
export function whereGather(id){for(const pl of Object.values(PLACES))for(const [sk,l] of Object.entries(pl.gather||{}))if(l.includes(id))return `　${pl.name}用${SKILLS[sk]?.name||sk}採得到`;return '';}

// 跟身上那件比：武器看攻擊、防具看防禦（第 95 輪：之前要自己記身上穿什麼）
export function vsWorn(p,id){const it=ITEMS[id],cur=it.slot&&p.equip[it.slot];if(!it.slot)return null;
 if(!cur)return h('span',{class:'green'},'　這格空著');if(cur===id)return '　穿著中';
 // 每項能力都比（袍子加精神、鞋子加敏捷，只比防禦看不出來；第 120 輪）
 const N={atk:'攻',def:'防',agi:'敏',spr:'精',matk:'魔攻'},k=it.slot==='weapon'?'atk':'def',ds=Object.keys(N).map(x=>[x,(it[x]||0)-(ITEMS[cur][x]||0)]).filter(([x,d])=>d||x===k);
 return h('span',{},'　比身上',...ds.map(([x,d])=>h('span',{class:d>0?'green':d<0?'red':''},`${N[x]}${d>0?'+':''}${d} `)));}
// 配點預覽：這項 +1 點後能力會多多少（第 123 輪）
const plusOne=(p,s,k)=>{const q=structuredClone(p);if(!allocBp(q,k,1).ok)return '';const t=stats(q);
 return ['maxHp','maxMp','atk','def','agi','spr','rec'].map(x=>[x,t[x]-s[x]]).filter(([,d])=>d).map(([x,d])=>`${STAT_NAMES[x==='maxHp'?'hp':x==='maxMp'?'mp':x]}${d>0?'+':''}${d}`).join(' ');};
// 寵物、傭兵的經驗條：這一級走到哪、還差多少（第 116 輪）
// g＝上一場拿的經驗（G.last，不存檔）：照它估再幾場升級（第 214 輪）
// 主角照最近幾場贏的平均經驗算還要幾場（p.rec.xp；第 392 輪），寵物、傭兵照上一場
const expRow=(x,g,n=1,where='')=>{const a=expFor(x.lv),z=expFor(x.lv+1),left=Math.max(0,z-x.exp);return h('div',{class:'row small'},'經驗 ',bar(x.exp-a,z-a,'#d6a84a'),h('span',{class:'muted'},` 還差 ${left} 升 Lv${x.lv+1}${g>0&&left?`（照${n>1?`${where?`在${where}`:''}最近 ${n} 場平均 ${Math.round(g)} 經驗`:'上一場'}約 ${Math.ceil(left/g)} 場）`:''}`));};
// 寵物、傭兵有最近幾場的經驗就照平均（x.xp；第 396 輪）
const avgRow=(x,g)=>x.xp?.length>1?expRow(x,x.xp.reduce((a,b)=>a+b,0)/x.xp.length,x.xp.length):expRow(x,g);
// 寵物、傭兵升下一級會多多少（成長是固定的；第 153 輪）
// 寵物、傭兵的技能寫耗魔、現在夠放幾次（第 312、313 輪）
const skMp=(s,mp)=>{const d=SKILLS[s.id],c=typeof d.mp==='function'?d.mp(s.lv):0;return `${d.name} Lv${s.lv}${c>0?`（耗魔 ${c}，現在夠放 ${Math.floor(mp/c)} 次）`:''}`;};
const fieldGain=(id,x)=>{const d=SKILLS[id],L=useLv(G.p,id);if(id==='treat'){const r=Math.max(0,x.o.inj-d.cure(L));return x.o.inj>0?(r?`（→ 受傷 ${r}）`:'（會治好）'):'（沒受傷）';}const n=Math.min(d.heal(L),x.max-x.o.hp);return n>0?`（補 +${n}）`:'（不用補）';};
const fieldNeed=id=>{const t=careTargets(G.p),n=id==='treat'?t.filter(x=>x.o.inj>0).length:t.filter(x=>x.o.hp<x.max).length;return n?`${n} 人${id==='treat'?'受傷':'掉血'}`:(id==='treat'?'沒人受傷':'大家都滿血');};
// 技能還要幾場／幾次升級：戰鬥技能照上一場拿的（第 215 輪）；治療、急救每次 150×等級；採集照上次採到的材料等級×成功率（第 216 輪）
// 製造照做得出的最高級配方（第 217 輪）
const cl=(id,L)=>Math.max(0,...Object.values(RECIPES).filter(r=>r.skill===id&&r.lv<=L).map(r=>r.lv));
function skillEta(sk,next){
 const left=next-sk.exp,d=SKILLS[sk.id],L=useLv(G.p,sk.id),g=G.last?.skill?.[sk.id];if(left<=0||L<1)return '';
 const t=d.kind==='field'?`約再用 ${Math.ceil(left/(150*L))} 次`:d.kind==='craft'&&cl(sk.id,L)?`做 ${cl(sk.id,L)} 級的約再做 ${Math.ceil(left/CRAFT_EXP(cl(sk.id,L)))} 個`:d.kind==='gather'&&G.lastGather?.[sk.id]?`照上次採到的約再採 ${Math.ceil(left/(100*G.lastGather[sk.id]*Math.min(1,(60+4*L)/100)))} 次`:g>0?`照上一場約 ${Math.ceil(left/g)} 場`:'';
 return t?h('span',{class:'muted'},`（${t}）`):'';
}
// 野外治療、急救用完寫離下一級還要用幾次（第 228 輪）
const fieldLeft=(p,id)=>{const s=p.skills.find(x=>x.id===id),L=useLv(p,id),next=SKILL_EXP[s?.lv];if(!s||!next||s.lv>=capOf(p,id)||L<1)return '';return `${SKILLS[id].name}還差 ${next-s.exp} 經驗升 Lv${s.lv+1}，約再用 ${Math.ceil((next-s.exp)/(150*L))} 次。`;};
// 在外面用了藥寫還剩幾個（第 241 輪）
const leftOf=id=>{const n=G.p.bag.filter(x=>x.id===id).reduce((a,x)=>a+(x.n||1),0);return n?`還剩 ${n} 個。`:`${ITEMS[id].name}用完了。`;};
// 受傷的寵物、傭兵寫醫院治好要多少（第 222 輪）
const cureTag=o=>o.inj>0?h('span',{class:'small muted'},` 治傷 ${treatCost(o.inj,o.lv)} 金`):null;
const petSortOf=()=>G.p.settings?.petSort||'';
// 沒在出戰的寵物寫幾場前出戰過（x.at；第 383 輪）；排序多「最久沒出戰的在前」，沒出戰過的最前面（第 384 輪）
// 寵物排序多「打贏最多的在前」、放生確認寫一起打贏過幾場（第 373 輪）
const petOrder=a=>{const petSort=petSortOf();return petSort==='grade'?[...a].sort((x,y)=>gradeSum(y)-gradeSum(x)):petSort==='lv'?[...a].sort((x,y)=>y.lv-x.lv):petSort==='wins'?[...a].sort((x,y)=>(y.wins||0)-(x.wins||0)):petSort==='idle'?[...a].sort((x,y)=>(x.at??-1)-(y.at??-1)):a;};
const nextLv=(a,b)=>{const N={maxHp:'生命',maxMp:'魔力',atk:'攻擊',def:'防禦',agi:'敏捷',spr:'精神',rec:'回復',matk:'魔攻'},d=Object.keys(N).map(k=>[k,(b[k]||0)-(a[k]||0)]).filter(([,v])=>v);
 return d.length?h('div',{class:'small muted'},'升一級：'+d.map(([k,v])=>`${N[k]}${v>0?'+':''}${v}`).join(' ')):null;};
// 藥瓶數＋隊裡最低生命比例，點了開道具頁（野外第 150／164 輪，大地圖第 167 輪，城裡第 170 輪）
// 狀態鈕：背包有比身上好的裝備就標「可換裝 N」、直接開裝備頁（城鎮第 202 輪，大地圖、野外第 203 輪）
// 沒配的點數也標（第 300 輪）
export function statusButton(p,open){const u=gearUpgrades(p).length,b=p.freeBp||0;return h('button',{class:u||b?'on':'',onclick:()=>open(b?'stat':u?'equip':'stat')},b?`狀態・可配點 ${b}`:u?`狀態・可換裝 ${u}`:'狀態');}
// 藥只剩 2 個以下就標紅（第 242 輪）
export function potButton(p,onclick){const n=p.bag.filter(x=>ITEMS[x.id].kind==='use'&&(ITEMS[x.id].hp||ITEMS[x.id].mp)).reduce((a,x)=>a+x.n,0);
 const pct=Math.floor(Math.min(...careTargets(p).map(x=>x.o.hp/x.max))*100);
 // 主角魔力不夠放最便宜的戰鬥技能時也寫一下（第 261 輪）
 const c=p.skills.filter(s=>['phys','magic','heal','status'].includes(SKILLS[s.id].kind)&&useLv(p,s.id)>0).map(s=>SKILLS[s.id].mp(useLv(p,s.id))),dry=c.length&&p.mp<Math.min(...c);
 return h('button',{class:n>2?'':'red',onclick},`藥 ${n}`,pct<100?h('small',{style:{color:pct<30?'#ff8a7a':pct<60?'#ffd27a':''}},` 最低 ${pct}%`):null,dry?h('small',{style:{color:'#7ab8ff'}},' 沒魔'):null);}
export function openStatus(tab='stat',onChange){
 let cur=tab;
 const m=modal('狀態',(refresh)=>{
  const p=G.p,s=stats(p),done=()=>{save();refresh();onChange?.();};
  // 頁籤上標有事做的：能力有點數沒配、裝備有更好的可換（第 298 輪）；寵物、傭兵有幾個受傷（第 299 輪）
  const tabs=h('div',{class:'tabs'},...[['stat',p.freeBp?`能力・${p.freeBp}`:'能力'],['equip',gearUpgrades(p).length?`裝備・${gearUpgrades(p).length}`:'裝備'],['bag','道具'],['skill','技能'],['pet',(n=>n?`寵物・${n} 傷`:'寵物')((p.pets||[]).filter(x=>injuryOf(x.inj)).length)],['party',(n=>n?`隊伍・${n} 傷`:'隊伍')(partyOf(p).filter(o=>injuryOf(o.inj)).length)]].map(([k,n])=>h('button',{class:cur===k?'on':'',onclick:()=>{cur=k;refresh();}},n)));
  let body;
  if(cur==='stat'){
   const cap=singleCapAt(p.lv);
   // 裝備加了多少：脫光算一次相減（第 121 輪）
   const bare=stats({...p,equip:{}}),gearAdd=Object.fromEntries(['atk','def','agi','spr','rec'].map(k=>[k,s[k]-bare[k]]));
   body=h('div',{class:'col'},
    h('div',{},h('b',{class:'gold'},p.name),` Lv${p.lv}　${jobTitle(p)}　稱號「${repTitle(p)}」`),
    injuryOf(p.inj)?h('div',{class:'small'},injTag(p.inj),` 受傷程度 ${p.inj}：戰鬥時攻擊、防禦、敏捷、精神、回復 −${Math.round(injuryOf(p.inj).down*100)}%，到醫院治傷（${treatCost(p.inj,p.lv)} 金）。`):null,
    (xs=>xs.length>1?expRow(p,xs.reduce((a,b)=>a+b,0)/xs.length,xs.length,PLACES[p.rec.xpAt]?.name):expRow(p,G.last?.p))(p.rec?.xp||[]),h('div',{class:'small muted'},`聲望 ${p.job==='none'?'（遊民不累積）':p.rep}`+(r=>r&&(r.win||r.lose||r.run)?`・戰績 ${r.win} 勝 ${r.lose} 敗${r.run?` 逃 ${r.run}`:''}（勝率 ${Math.round(100*r.win/Math.max(1,r.win+r.lose+r.run))}%）、打倒 ${r.kills} 隻${r.best?`、最高一擊 ${r.best[1]}（${r.best[0]}）`:''}${r.seen?.length?`、圖鑑 ${r.seen.length}/${Object.keys(MONSTERS).length} 種`:''}`:'')(p.rec),p.rec?.seen?.length?h('button',{class:'small',onclick:()=>showDex(p)},'看圖鑑'):null), // 主角經驗也畫成條（第 118 輪）
    // 晉級還差什麼（第 147 輪）
    (c=>c.rows.length?h('div',{class:'small'+(c.ok?' green':'')},c.ok?`晉級條件都達到了，回城找師傅晉級為${c.name}。`:`晉級為${c.name}還差：`+c.rows.filter(r=>!r[1]).map(([n,,now])=>`${n}（${now}）`).join('、')):null)(promoteCheck(p)),
    h('div',{class:'small'},'屬性：',ELEMS.filter(k=>p.elem[k]).map(k=>`${ELEM_NAMES[k]}${p.elem[k]}`).join(' ')),
    // 打四種純屬性怪的加減，被打時正負相反（同 core/combat.mjs elemMod；第 251 輪）
    h('div',{class:'small muted'},'打純屬性的怪：',ELEMS.map(k=>{const v=Math.round(elemMod(p.elem,{[k]:10}));return `${ELEM_NAMES[k]}${v>0?'+':''}${v}%`;}).join(' '),'（被牠們打時正負相反）'),
    h('div',{},p.freeBp?h('span',{class:'green'},`可分配 ${p.freeBp} 點（單項上限 ${cap}）`):h('span',{class:'muted small'},`升級得 4 點自己分配，單項上限 ${cap}`)),
    ...BP_KEYS.map(k=>h('div',{class:'bp-row'},h('span',{},BP_NAMES[k]),h('b',{},p.bp[k]/100),h('span',{class:'small muted'},p.freeBp?plusOne(p,s,k):''),
      h('button',{disabled:!p.freeBp,onclick:()=>{const r=allocBp(p,k,1);if(!r.ok)toast(r.msg);done();}},'+1'),
      // 「全」直接寫會加幾點（加到這項上限或點數用完；第 122 輪）
      (n=>h('button',{disabled:p.freeBp<4||n<=0,onclick:()=>{const r=allocBp(p,k,n);if(!r.ok)toast(r.msg);done();}},n>1&&p.freeBp>=4?`全 +${n}`:'全'))(Math.min(p.freeBp,cap-p.bp[k]/100)))),
    h('table',{class:'stat'},...[['hp',`${p.hp}/${s.maxHp}`],['mp',`${p.mp}/${s.maxMp}`],['atk',!p.equip.weapon&&p.job==='fighter'?`${s.atk+FIST_ATK(p.lv)}（空手）`:s.atk],['def',s.def],['agi',s.agi],['spr',s.spr],['rec',s.rec]].map(([k,v])=>h('tr',{},h('td',{},STAT_NAMES[k]),h('td',{},v,gearAdd[k]?h('span',{class:'small muted'},`（裝備 ${gearAdd[k]>0?'+':''}${gearAdd[k]}）`):null))),
     s.matk?h('tr',{},h('td',{},'魔攻'),h('td',{},s.matk)):null),
    // 接了的委託在外面也看得到進度（第 87 輪）
    ...QUEST_ORDER.filter(id=>questOf(p,id)?.state==='active').map((id,i)=>{const q=QUESTS[id],n=Math.min(q.need.n,questProgress(p,id)),ok=n>=q.need.n;
     return h('div',{class:'small'},i?'':h('b',{},'委託　'),`${q.name}：${q.need.item?ITEMS[q.need.item].name:MONSTERS[q.need.kill]?.name||q.need.kill} ${n}/${q.need.n}`,
      h('span',{class:ok?'green':'muted'},ok?`　回${PLACES[q.town]?.name||''}找${q.giver}回報`:q.need.item?whereGather(q.need.item):''));}));
  }else if(cur==='equip'){
   // 背包裡有比身上好的：一鍵換上（武器只換同一類，免得技能用不了；第 200 輪）；下面的清單比身上好的、穿得了的排前面（第 201 輪）
   const better=id=>betterGear(p,id),ups=gearUpgrades(p);
   // 最上面寫整套裝備合計加了多少（第 290 輪）；空格寫背包有幾件能穿（第 311 輪）
   const s1=stats(p),b0=stats({...p,equip:{}}),sum=['atk','def','agi','spr','rec'].map(k=>[k,s1[k]-b0[k]]).filter(([,v])=>v).map(([k,v])=>`${STAT_NAMES[k]} ${v>0?'+':''}${v}`);
   body=h('div',{class:'col'},sum.length?h('div',{class:'small muted'},`裝備合計：${sum.join('、')}`):null,ups.length?h('button',{class:'primary',onclick:()=>{const got=ups.filter(id=>equip(p,id).ok).map(id=>ITEMS[id].name);toast(got.length?`換上了${got.join('、')}。`:'沒有換。');done();}},`換上比較好的 ${ups.length} 件（${ups.map(id=>ITEMS[id].name).join('、')}）`):null,...SLOTS.filter(sl=>p.equip[sl]||HAS_SLOT.has(sl)).map(sl=>{const id=p.equip[sl];return h('div',{class:'row'},h('span',{style:{width:'3em'}},SLOT_NAMES[sl]),h('span',{class:'grow'},id?ITEMS[id].name:h('span',{class:'muted'},'（無）',(n=>n?h('span',{class:'green'},`・背包有 ${n} 件能穿`):null)(new Set(p.bag.filter(x=>ITEMS[x.id].slot===sl&&canEquip(p,x.id).ok).map(x=>x.id)).size)),id?h('div',{class:'small muted'},itemLine(id)):null),
     id?h('button',{onclick:()=>{const r=unequip(p,sl);toast(r.msg);done();}},'卸下'):null);}),
    h('div',{class:'small muted'},`${JOBS[p.job].name}能用：${p.job==='none'?'所有 1 級裝備':Object.keys(WEAPON_TYPE_NAMES).map(w=>[w,gearCap(p.job,p.rank,{slot:'weapon',type:w})]).filter(x=>x[1]>0).map(([w,c])=>`${WEAPON_TYPE_NAMES[w]}（到 ${c} 級）`).join('、')||'空手'}`),
    ...p.bag.filter(x=>ITEMS[x.id].slot).sort((a,b)=>(better(b.id)-better(a.id))||(canEquip(p,b.id).ok-canEquip(p,a.id).ok)).map(x=>{const ok=canEquip(p,x.id);return h('div',{class:'row'},h('span',{class:'grow'},ITEMS[x.id].name,h('div',{class:'small muted'},itemLine(x.id),ok.ok?vsWorn(p,x.id):`（${ok.msg}）`)),h('button',{disabled:!ok.ok,onclick:()=>{const r=equip(p,x.id);toast(r.msg);done();}},'裝備'));}));
  }else if(cur==='bag'){
   // 有傭兵或寵物時先選對誰用，寫每個人的生命魔力（第 151 輪）
   const mpMax=x=>x.ref==='p'?s.maxMp:x.ref.startsWith('o:')?officerStats(x.o.id,x.o.lv).maxMp:petStats(x.o).maxMp;
   // 選對誰用時寫這瓶實際會補多少（第 309 輪）
   const useOn=async id=>{const it=ITEMS[id],ts=careTargets(p);let ref='p';
    if(ts.length>1){ref=await choose(`${it.name}・對誰用`,ts.map(x=>{const mm=mpMax(x);
     return {label:x.name,value:x.ref,disabled:!(it.hp&&x.o.hp<x.max||it.mp&&x.o.mp<mm),note:`生命 ${x.o.hp}/${x.max}　魔力 ${x.o.mp}/${mm}`+(g=>g.length?`　會補${g.join('、')}`:'')([it.hp&&x.o.hp<x.max?`生命 ${Math.min(it.hp,x.max-x.o.hp)}`:'',it.mp&&x.o.mp<mm?`魔力 ${Math.min(it.mp,mm-x.o.mp)}`:''].filter(Boolean))};}));if(!ref)return;}
    const r=useItemOutside(p,id,ref);toast(r.msg+(r.ok?leftOf(id):''));done();};
   // 補血藥一鍵給生命比例最低的人（第 162 輪），魔力藥給魔力比例最低的（第 163 輪）
   const neediest=id=>{const mp=!ITEMS[id].hp,r=x=>mp?x.o.mp/mpMax(x):x.o.hp/x.max;return careTargets(p).filter(x=>r(x)<1).sort((a,b)=>r(a)-r(b))[0];};
   // 道具欄的東西寫商店收購價，要騰位置時知道先賣哪個（第 207 輪）；裝備寫跟身上比、穿不穿得了（第 315 輪），穿得了的有「穿上」鈕（第 316 輪），穿不了寫原因（第 317 輪）
   const sellTag=x=>ITEMS[x.id].kind==='key'||!sellPrice(x.id)?'':`　賣 ${sellPrice(x.id)} 金${x.n>1?`（共 ${sellPrice(x.id)*x.n}）`:''}`;
   // 補藥寫全隊還缺多少、要幾瓶才補滿（第 329 輪）
   const needTag=x=>{const it=ITEMS[x.id];if(it.kind!=='use'||!(it.hp||it.mp))return '';const k=it.hp?'生命':'魔力',miss=careTargets(p).reduce((a,t)=>a+Math.max(0,it.hp?t.max-t.o.hp:mpMax(t)-t.o.mp),0);if(!miss)return '';const n=Math.ceil(miss/(it.hp||it.mp));return `　全隊缺${k} ${miss}，補滿要 ${n} 瓶`+(n>x.n?`（還差 ${n-x.n}）`:'');};
   // 「整理」照種類排：藥、魔石、材料、武器、防具、重要道具，同種照道具表順序（第 130 輪）；最上面寫魔石共值多少（第 289 輪）
   const ORD=['use','crystal','material','weapon','armor','key'],IDX=Object.keys(ITEMS),rank=x=>{const k=ORD.indexOf(ITEMS[x.id].kind);return (k<0?9:k)*1e4+IDX.indexOf(x.id);};
   body=h('div',{class:'col'},h('div',{class:'row'},h('span',{class:'small muted grow'},`道具欄 ${p.bag.length}/${BAG_SIZE}`+(cv=>cv?`・魔石共值 ${cv} 金`:'')(p.bag.filter(x=>ITEMS[x.id].kind==='crystal').reduce((a,x)=>a+sellPrice(x.id)*x.n,0))),p.bag.length>1?h('button',{class:'small',onclick:()=>{p.bag.sort((a,b)=>rank(a)-rank(b));toast('照種類排好了。');done();}},'整理'):null),
    // 道具欄快滿時一鍵丟掉最便宜的一格（不丟藥、重要道具、接著的委託要的東西，要確認；第 401 輪）
    p.bag.length>=BAG_SIZE-2?(x=>x?h('button',{class:'small',onclick:async()=>{if(await ask(`丟掉${ITEMS[x.id].name}${x.n>1?`（${x.n} 個）`:''}？只值 ${sellPrice(x.id)*x.n} 金，丟了就找不回來。`,'丟掉')){removeItem(p,x.id,x.n);done();}}},`丟掉最便宜的一格：${ITEMS[x.id].name}${x.n>1?` ×${x.n}`:''}（值 ${sellPrice(x.id)*x.n} 金）`):null)((qi=>p.bag.filter(x=>!['key','use'].includes(ITEMS[x.id].kind)&&!qi.has(x.id)).sort((a,b)=>sellPrice(a.id)*a.n-sellPrice(b.id)*b.n)[0])(new Set(QUEST_ORDER.filter(id=>questOf(p,id)?.state==='active'&&QUESTS[id].need.item).map(id=>QUESTS[id].need.item)))):null,
    ...p.bag.map(x=>h('div',{class:'row'},h('span',{class:'grow'},ITEMS[x.id].name,x.n>1?` ×${x.n}`:'',h('div',{class:'small muted'},itemLine(x.id),sellTag(x),needTag(x),ITEMS[x.id].slot?(c=>c.ok?vsWorn(p,x.id):h('span',{class:'red'},`　穿不了：${c.msg}`))(canEquip(p,x.id)):null)),
     ITEMS[x.id].kind==='use'?h('button',{onclick:()=>useOn(x.id)},'使用'):null,
     ITEMS[x.id].slot&&canEquip(p,x.id).ok?h('button',{onclick:()=>{const r=equip(p,x.id);toast(r.msg);done();}},'穿上'):null,
     ITEMS[x.id].kind==='use'&&(ITEMS[x.id].hp||ITEMS[x.id].mp)&&careTargets(p).length>1&&neediest(x.id)?h('button',{class:'small',onclick:()=>{const t=neediest(x.id);const r=useItemOutside(p,x.id,t.ref);toast(r.msg+(r.ok?leftOf(x.id):''));done();}},(t=>{const it=ITEMS[x.id],n=it.hp?Math.min(it.hp,t.max-t.o.hp):Math.min(it.mp,mpMax(t)-t.o.mp);return `給${t.name}（+${n}${it.hp?'生命':'魔力'}）`;})(neediest(x.id))):null,
     // 道具欄滿了在野外也能騰位置（重要道具不能丟；第 84 輪）
     ITEMS[x.id].kind!=='key'?h('button',{class:'small',onclick:async()=>{if(await ask(`丟掉${ITEMS[x.id].name}${x.n>1?`（${x.n} 個）`:''}？丟了就找不回來，回城賣給商店比較划算。`,'丟掉')){removeItem(p,x.id,x.n);done();}}},'丟'):null)));
  }else if(cur==='pet'){
   const RACE={human:'人形',beast:'野獸',plant:'植物',undead:'不死',dragon:'龍',flying:'飛行',insect:'昆蟲',special:'特殊',metal:'金屬',demon:'邪魔'};
   body=h('div',{class:'col'},h('div',{class:'small muted'},`寵物 ${p.pets.length}/${PET_MAX}。戰鬥中用「捕捉」抓怪物，血越少越好抓。帶寵物出戰時，你每回合行動一次，寵物也行動一次。`),
    p.pets.length>1?h('div',{class:'row small'},'排序：',...[['','抓到順序'],['grade','檔次高的在前'],['lv','等級高的在前'],['wins','打贏最多的在前'],['idle','最久沒出戰的在前']].map(([k,n])=>h('button',{class:'small'+(petSortOf()===k?' on':''),onclick:()=>{(p.settings||={}).petSort=k;done();}},n))):null,
    ...petOrder(p.pets).map(x=>{const t=petStats(x),out=p.petOut===x.uid,m=MONSTERS[x.mon];return h('div',{class:'panel col'},
     h('div',{class:'row'},h('b',{class:'gold grow'},`${x.name} Lv${x.lv}`,injTag(x.inj),cureTag(x)),h('span',{class:'small muted'},`${RACE[m.race]}　檔次合計 ${gradeSum(x)}`,(o=>o.length&&o.every(y=>gradeSum(y)<gradeSum(x))?h('span',{class:'green'},'・同種最好'):null)(p.pets.filter(y=>y.mon===x.mon&&y.uid!==x.uid)),PLACES[x.from]?`・在${PLACES[x.from].name}抓的`:'',x.wins?`・一起打贏 ${x.wins} 場`:'',!out&&x.at!=null?(k=>k>0?`・${k} 場前出戰過`:'・剛出戰過')(((p.rec?.win||0)+(p.rec?.lose||0)+(p.rec?.run||0))-x.at):''),
      h('button',{class:out?'on':'',onclick:()=>{setPetOut(p,x.uid);done();}},out?'出戰中':'出戰'),
      h('button',{class:'small',onclick:async()=>{if(await ask(`放生${x.name}（Lv${x.lv}，檔次合計 ${gradeSum(x)}${x.wins?`，一起打贏過 ${x.wins} 場`:''}${(o=>o.length&&o.every(y=>gradeSum(y)<gradeSum(x))?'，是同種最好的一隻':'')(p.pets.filter(y=>y.mon===x.mon&&y.uid!==x.uid))}${out?'，正在出戰':''}）？放生後就找不回來了。`,'放生')){releasePet(p,x.uid);done();}}},'放生')),
     h('div',{class:'row small wrap'},h('span',{class:'nw'},'生命 ',bar(x.hp,t.maxHp,'#c8463a'),` ${x.hp}/${t.maxHp}`),h('span',{class:'nw'},'魔力 ',bar(x.mp,t.maxMp,'#4f9ee8'),` ${x.mp}/${t.maxMp}`)),
     avgRow(x,G.last?.pet?.[x.uid]),
     h('div',{class:'small muted'},`攻擊 ${t.atk}　防禦 ${t.def}　敏捷 ${t.agi}　精神 ${t.spr}　回復 ${t.rec}`),
     // 寵物的屬性與打四種純屬性怪的加減（同主角那行；第 254 輪）；同種最好的標綠字在上面那行（第 256 輪）
     h('div',{class:'small muted'},`屬性 ${ELEMS.filter(k=>m.elem?.[k]).map(k=>`${ELEM_NAMES[k]}${m.elem[k]}`).join(' ')||'無'}・打純屬性：`+ELEMS.map(k=>{const v=Math.round(elemMod(m.elem,{[k]:10}));return `${ELEM_NAMES[k]}${v>0?'+':''}${v}%`;}).join(' ')),
     nextLv(t,petStats({...x,lv:x.lv+1})),
     petSkills(x).length?h('div',{class:'small'},'技能：',petSkills(x).map(s=>skMp(s,x.mp)).join('、'),
      // 學來的技能可以到寵物小屋升級（第 140 輪）；技能寫耗魔、現在夠放幾次（第 312 輪）
      (x.learned||[]).some(s=>s.lv<petLearnLv(x))?h('span',{class:'gold'},`　寵物小屋可以升到 Lv${petLearnLv(x)}`):null):null);}));
  }else if(cur==='party'){
   // 站位那行也寫隊伍幾人（第 297 輪）
   const list=partyOf(p);
   const row=p.settings.row||'back';
   body=h('div',{class:'col'},h('div',{class:'row'},h('span',{class:'grow'},`你的站位：${row==='front'?'前排':'後排'}　隊伍 ${list.length+1}/${PARTY_MAX+1} 人`),
     h('button',{onclick:()=>{p.settings.row=row==='front'?'back':'front';done();}},row==='front'?'改站後排':'改站前排')),
    h('div',{class:'small muted'},'寵物會站在你另一排的同一個位置。強力魔法打十字範圍，站位會影響誰被波及。'),
    list.length?null:h('div',{class:'muted'},'還沒有傭兵同行。到法蘭城的酒吧招募吧。'),
    ...list.map(o=>{const d=OFFICERS[o.id],t=officerStats(o.id,o.lv);return h('div',{class:'panel col'},
     h('div',{class:'row'},h('b',{class:'gold grow'},`${d.name} Lv${o.lv}`,injTag(o.inj),cureTag(o)),h('span',{class:'small'},`見習${JOBS[d.job].name}`+(o.wins?`・一起打贏 ${o.wins} 場`:''))),
     h('div',{class:'row small wrap'},h('span',{class:'nw'},'生命 ',bar(o.hp,t.maxHp,'#c8463a'),` ${o.hp}/${t.maxHp}`),h('span',{class:'nw'},'魔力 ',bar(o.mp,t.maxMp,'#4f9ee8'),` ${o.mp}/${t.maxMp}`)),
     avgRow(o,G.last?.off?.[o.id]),
     h('div',{class:'small muted'},`攻擊 ${t.atk}　防禦 ${t.def}　敏捷 ${t.agi}　精神 ${t.spr}　回復 ${t.rec}${t.matk?`　魔攻 ${t.matk}`:''}`),
     nextLv(t,officerStats(o.id,o.lv+1)),
     h('div',{class:'small'},'技能：',officerUnit(o,0).skills.map(s=>skMp(s,o.mp)).join('、'),
      // 之後幾級會學新招（第 133 輪）
      (d.later||[]).filter(([,lv])=>o.lv<lv).map(([id,lv])=>h('span',{class:'muted'},`　Lv${lv} 學會${SKILLS[id].name}`))));}));
  }else{
   body=h('div',{class:'col'},h('div',{class:'small muted'},`技能欄 ${p.skills.length}/${SKILL_SLOTS}。技能在戰鬥中使用會累積經驗，到職階上限就不再成長。`),
    ...p.skills.map(sk=>{const d=SKILLS[sk.id],cap=capOf(p,sk.id),next=SKILL_EXP[sk.lv],use=Math.max(1,Math.min(sk.lv,cap));return h('div',{class:'panel col'},
     h('div',{class:'row'},h('b',{class:'grow gold'},`${d.name} Lv${sk.lv}`),h('span',{class:'small muted'},`上限 ${cap}　耗魔 ${d.mp(use)}`+(cap&&d.mp(use)>0&&!['craft','gather'].includes(d.kind)?`（現在夠放 ${Math.floor(p.mp/d.mp(use))} 次）`:''))), // 魔力夠放幾次（第 124 輪）
     sk.lv>cap?h('div',{class:'small red'},cap?`現在的職業只能用到 Lv${cap}（等級沒掉）`:'現在的職業用不了（等級沒掉）'):null, // 轉職不降級（Leo 2026-10-29），戰鬥時壓到上限
     cap&&!weaponOk({weaponType:weaponOf(p)?.type},sk.id)?h('div',{class:'small red'},`手上的武器用不了，要拿${d.weapons.map(w=>WEAPON_TYPE_NAMES[w]||'空手').join('、')}`):null, // 換武器後看得出哪些招不能放（第 83 輪）
     h('div',{class:'small'},d.desc(use)),
     // 練到上限的寫晉級後可以練到幾級（第 375 輪）
     h('div',{class:'row small'},sk.lv<cap&&next?['經驗 ',bar(sk.exp,next,'#d6a84a'),` ${sk.exp}/${next}`,skillEta(sk,next)]:h('span',{class:'muted'},'已達上限'+(n=>cap&&sk.lv>=cap&&n>cap?`，晉級後可練到 Lv${n}`:'')(skillCap(p.job,p.rank+1,sk.id)||0)),h('span',{class:'grow'}),
      d.kind==='field'?h('span',{class:'muted'},fieldNeed(sk.id)+'　'):null,
      // 選對象時寫耗魔、夠用幾次（第 310 輪）
      d.kind==='field'?h('button',{class:'small',disabled:p.mp<d.mp(use),onclick:async()=>{const ref=await choose(`${d.name}・對誰用`,careTargets(p).map(x=>({label:x.name,value:x.ref,note:`生命 ${x.o.hp}/${x.max}${x.o.inj?`　受傷 ${x.o.inj}`:''}${fieldGain(sk.id,x)}`})),{text:`每次耗魔 ${d.mp(use)}，你的魔力 ${p.mp}（夠用 ${Math.floor(p.mp/Math.max(1,d.mp(use)))} 次）。`});if(!ref)return;const r=useFieldSkill(p,sk.id,ref);toast(r.msg+(r.ok?fieldLeft(p,sk.id):""));done();}},'使用'):null,
      h('button',{class:'small',onclick:async()=>{if(await ask(`忘記${d.name}後，技能經驗會全部消失。`,'忘記')){forgetSkill(p,sk.id);done();}}},'忘記')));}));
  }
  return h('div',{class:'col'},tabs,body);
 },{onClose:onChange});
 return m;
}

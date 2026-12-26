// 大地圖（點了就到）與野外、洞窟的「模擬行走」：角色自己往前走，走 5～7 秒隨機遇敵（Leo 2026-10-18）。
// 洞窟每層走路累積探索度，滿 100% 就找到往下的樓梯；頭目層滿了就能挑戰頭目。
import {h,mount,toast,talk,bar,choose,ask} from './ui.mjs';
import {G,go,save,hud} from '../game.mjs';
import {openStatus,potButton,statusButton} from './status.mjs';
import {PLACES,PLACE_ORDER,ROADS,TOWNS} from '../data/places.mjs';
import {ITEMS,sellPrice} from '../data/items.mjs';
import {MONSTERS} from '../data/monsters.mjs';
import {elemMod,raceMod} from '../core/combat.mjs';
import {injuryOf} from '../core/injury.mjs';
import {ELEMS,ELEM_NAMES,expFor,MAX_LEVEL} from '../core/stats.mjs';
import {MEDIC_JOBS,CRAFT_JOBS} from '../data/jobs.mjs';
import {SKILLS,SKILL_EXP} from '../data/skills.mjs';
import {QUESTS,QUEST_ORDER} from '../data/quests.mjs';
import * as P from '../core/player.mjs';
import {drawMotion,hasAction,preloadMotion} from '../motion.mjs';
import {bank} from './ui.mjs';

export function lockReason(p,id){
 const pl=PLACES[id];
 if(pl.need&&!P.countItem(p,pl.need))return `要有${ITEMS[pl.need].name}`;
 if(pl.needJob&&p.job==='none')return '要先就職';
 if(pl.needRank&&p.rank<pl.needRank)return pl.needRank>1?'要先晉級王宮職':'要先晉級正職';
 if(pl.needFlag&&!p.flags[pl.needFlag])return `要先打下${PLACES[Object.keys(PLACES).find(k=>PLACES[k].flag===pl.needFlag)].name}`;
 // 等級不夠的寫還差幾級（第 314 輪）
 if(pl.needLv&&p.lv<pl.needLv)return `要 ${pl.needLv} 級（還差 ${pl.needLv-p.lv}）`;
 return null;
}

// 接了的委託在哪裡做得：討伐的魔物出沒、收的材料採得到（大地圖標「委託」；第 90 輪；第 181 輪寫是哪個；第 336 輪寫進度 n/N）
function questHere(p,id){const pl=PLACES[id];
 const mons=new Set([...(pl.mons||[]),...Array.from({length:pl.floors||1},(_,i)=>pl.floorMons?.(i+1)||[]).flat(),...(pl.boss?.group||[])].map(x=>x[0])),mats=Object.values(pl.gather||{}).flat();
 return QUEST_ORDER.filter(q=>{const s=P.questOf(p,q),n=QUESTS[q].need;return s?.state==='active'&&P.questProgress(p,q)<n.n&&(n.kill?mons.has(n.kill):mats.includes(n.item));});}

// 跟自己等級比：偏強／適合／太簡單（第 127 輪）
const fitTag=(lv,[a,b])=>lv<a?h('small',{style:{color:'#ff8a7a'}},`怪比你高 ${a-lv} 級以上`):lv>b+4?h('small',{},'太簡單，經驗少'):h('small',{style:{color:'#8fe39b'}},'適合練功');
// 學了採集的人：這裡採得到哪些（只列自己等級夠的，最多兩樣；第 132 輪）
// 大地圖標這裡還有幾種沒打倒過（圖鑑沒收錄的；第 351 輪）
const newTag=(p,pl)=>{if(!p.rec?.seen)return null;const sn=new Set(p.rec.seen),n=new Set([...(pl.mons||[]),...Array.from({length:pl.floors||1},(_,i)=>pl.floorMons?.(i+1)||[]).flat(),...(pl.boss?.group||[])].map(x=>x[0]).filter(id=>!sn.has(id))).size;return n?h('small',{style:{color:'#e3c98f'}},`圖鑑缺 ${n} 種`):null;};
// 大地圖「可採」也寫成功率（幾種採集技能取最高的；第 339 輪）
const gatherTag=(p,pl)=>{const got=[...new Set(p.skills.filter(s=>SKILLS[s.id]?.kind==='gather'&&pl.gather?.[s.id]).flatMap(s=>pl.gather[s.id].filter(i=>ITEMS[i].tier<=P.useLv(p,s.id))))].map(i=>ITEMS[i].name);
 const r=Math.max(0,...p.skills.filter(s=>SKILLS[s.id]?.kind==='gather'&&pl.gather?.[s.id]?.some(i=>ITEMS[i].tier<=P.useLv(p,s.id))).map(s=>Math.min(100,60+4*P.useLv(p,s.id))));
 return got.length?h('small',{style:{color:'#cfe3a8'}},`可採${got.slice(0,2).join('、')}${got.length>2?'…':''}・成功 ${r}%`):null;};
export function showMap(){
 const p=G.p;
 // 還沒打通的地方不顯示（照原作，地圖是走過才知道）
 const seen=id=>!PLACES[id].needFlag||p.flags[PLACES[id].needFlag];
 const svg=`<svg viewBox="0 0 100 100" preserveAspectRatio="none">${ROADS.filter(r=>r.every(seen)).map(([a,b])=>`<line x1="${PLACES[a].x*100}" y1="${PLACES[a].y*100}" x2="${PLACES[b].x*100}" y2="${PLACES[b].y*100}" stroke="rgba(214,168,74,.45)" stroke-width=".6" stroke-dasharray="2 1.5"/>`).join('')}</svg>`;
 // 有頭目還沒平定的地方小字標「有頭目」（第 232 輪）
 // 有人受傷或最低生命不到五成：城鎮節點標一下，城裡都有醫院（第 262 輪）
 const ct=P.careTargets(p),inj=ct.filter(x=>injuryOf(x.o.inj)).length,lo=Math.floor(Math.min(...ct.map(x=>x.o.hp/x.max))*100),care=inj?`${inj} 人受傷，回城治`:lo<50?`最低生命 ${lo}%，回城補`:'';
 // 道具欄只剩 2 格以下：城鎮節點也標（第 268 輪）
 // 這座城有委託做完可以回報：城鎮節點也標（第 269 輪）
 const rep=t=>QUEST_ORDER.filter(q=>QUESTS[q].town===t&&P.questOf(p,q)?.state==='active'&&P.questProgress(p,q)>=QUESTS[q].need.n).length;
 // 晉級條件都夠了：有導師的城鎮節點標「可以晉級」（第 285 輪；維諾亞只有醫院、工房的導師）
 const pc=P.promoteCheck(p),promo=t=>pc.ok&&(t==='luoyang'||[...MEDIC_JOBS,...CRAFT_JOBS].includes(p.job));
 const full=p.bag.length>=P.BAG_SIZE-2?`道具欄 ${p.bag.length}/${P.BAG_SIZE}，回城賣`:'';
 // 上次在這裡打是幾場前（p.rec.at；第 382 輪）、每場約多少經驗（p.rec.px；第 395 輪）
 const rcN=(p.rec?.win||0)+(p.rec?.lose||0)+(p.rec?.run||0),lastAt=id=>(v=>v==null?'':rcN-v>0?`・${rcN-v} 場前來過`:'・剛在這裡打過')(p.rec?.at?.[id])+(x=>x>0?`，每場約 ${x} 經驗`:'')(p.rec?.px?.[id]);
 // 已平定的地點寫打倒頭目幾次（用圖鑑的打倒數 p.rec.n；第 366 輪）
 const nodes=PLACE_ORDER.filter(seen).map(id=>{const pl=PLACES[id],lock=lockReason(p,id);
  const town=TOWNS.includes(id);return h('button',{class:'node'+(town?' primary':''),style:{left:pl.x*100+'%',top:pl.y*100+'%'},disabled:!!lock,onclick:()=>town?go.town(id):enter(id)},
   pl.name,h('small',{},lock||(pl.lv?`Lv${pl.lv[0]}～${pl.lv[1]}`+(pl.flag&&p.flags[pl.flag]?'・已平定'+(k=>k>1?` ${k} 次`:'')(p.rec?.n?.[pl.boss?.group?.[0]?.[0]]||0):pl.boss&&pl.flag?'・有頭目':'')+(pl.lv?lastAt(id):''):'城鎮')),!lock&&pl.lv?fitTag(p.lv,pl.lv):null,!lock&&pl.lv?affTag(p,pl):null,!lock&&pl.lv?newTag(p,pl):null,!lock&&pl.gather?gatherTag(p,pl):null,!lock&&(q=>q.length?h('small',{class:'quest'},`委託：${QUESTS[q[0]].name} ${P.questProgress(p,q[0])}/${QUESTS[q[0]].need.n}${q.length>1?`+${q.length-1}`:''}`):null)(questHere(p,id)),town&&care?h('small',{class:'quest'},care):null,town&&full?h('small',{class:'quest'},full):null,town&&rep(id)?h('small',{class:'quest'},`${rep(id)} 個委託可回報`):null,town&&promo(id)?h('small',{class:'quest'},`可以晉級為${pc.name}`):null);});
 go.refresh=showMap;mount(h('div',{class:'screen bg',style:{'--bg':'url(./assets/scenes/snow.webp)'}},hud(statusButton(p,t=>openStatus(t,showMap)),potButton(p,()=>openStatus('bag',showMap))),
  h('div',{class:'place-title'},h('h2',{},'法蘭王國'),h('span',{class:'small muted'},'點地名直接前往。')),
  h('div',{class:'map',html:svg},...nodes)));
}

// 進野外時說這裡會遇到哪些怪（第 301 輪）、多是什麼屬性、你打牠們平均加減多少（屬性＋種族，同 core/battle.mjs；第 252 輪）；下樓時說那層的（第 253 輪）
// 大地圖每個點也標多是什麼屬性、你打牠們加減多少（第 330 輪）
function affOf(p,pl,floor=1){const list=(pl.floorMons?pl.floorMons(floor):pl.mons)||[],tot=list.reduce((a,x)=>a+x[1],0);if(!tot)return null;
 const el={};let v=0;for(const [id,w] of list){const m=MONSTERS[id];for(const k of ELEMS)el[k]=(el[k]||0)+(m.elem?.[k]||0)*w;v+=(elemMod(p.elem,m.elem)+raceMod('human',m.race))*w/tot;}
 return {list,top:ELEMS.reduce((a,k)=>el[k]>el[a]?k:a,ELEMS[0]),v:Math.round(v)};}
const affTag=(p,pl)=>(a=>a?h('small',{class:a.v>0?'green':a.v<0?'red':''},`多${ELEM_NAMES[a.top]}・你${a.v>0?'+':''}${a.v}%`):null)(affOf(p,pl));
function affinity(p,pl,floor=1){const a=affOf(p,pl,floor);if(!a)return '';const {list,top,v}=a;
 const nm=[...new Set([...list].sort((a,b)=>b[1]-a[1]).map(x=>MONSTERS[x[0]].name))],who=nm.slice(0,4).join('、')+(nm.length>4?` 等 ${nm.length} 種`:'');
 return `${floor>1?'這層':'這裡'}會遇到${who}，多是${ELEM_NAMES[top]}屬性，你打牠們平均${v>0?'有利 +':v<0?'不利 ':'加減 '}${v}%。`;}
function enter(id){const p=G.p;p.dungeon={place:id,floor:1,explore:0};save();go.field();const t=affinity(p,PLACES[id]);if(t)toast(t,3200);}

// 每層的怪物等級範圍（下樓時也寫出來；第 234 輪）
function floorLv(pl,floor){const lo=pl.lv[0]+(pl.floors?Math.floor((floor-1)*(pl.lv[1]-pl.lv[0])/Math.max(1,pl.floors-1)):0);return [lo,Math.min(pl.lv[1],lo+2)];}
function rollGroup(pl,floor){
 const [a,b]=pl.groups,n=a+Math.floor(Math.random()*(b-a+1)),list=pl.floorMons?pl.floorMons(floor):pl.mons,tot=list.reduce((s,x)=>s+x[1],0);
 const [lo,hi]=floorLv(pl,floor);
 return Array.from({length:n},()=>{let r=Math.random()*tot,m=list[0][0];for(const [id,w] of list){if((r-=w)<0){m=id;break;}}return [m,lo+Math.floor(Math.random()*(hi-lo+1))];});
}
// 遇敵：走 5～7 秒（平均 6 秒）隨機遇一次（Leo 2026-10-18 從 8 秒改成 6 秒）
const ENCOUNTER=()=>5+Math.random()*2;
const EXPLORE_PER_SEC=100/18; // ◎ 一層大約遇三次敵就走完
const GATHER_SEC=3; // ◎ 採集一次 3 秒；採集時一樣會遇敵（照原作）

// 場景圖左右邊接不起來，直接重複會在接縫看到一條硬邊：把原圖最右邊 3 成疊到開頭、由實漸淡，接縫兩邊就是同一塊（第 6 輪優化）
const tiles={},tileW=w=>w-Math.round(w*.3);
function tileOf(scene,img){
 const m=tiles[scene];if(m)return m.url;
 const w=img.naturalWidth,ht=img.naturalHeight,T=tileW(w),bw=w-T,c=document.createElement('canvas');c.width=T;c.height=ht;const g=c.getContext('2d');
 g.drawImage(img,0,0);
 const f=document.createElement('canvas');f.width=bw;f.height=ht;const fg=f.getContext('2d');fg.drawImage(img,T,0,bw,ht,0,0,bw,ht);
 const gr=fg.createLinearGradient(0,0,bw,0);gr.addColorStop(0,'#000');gr.addColorStop(1,'rgba(0,0,0,0)');fg.globalCompositeOperation='destination-in';fg.fillStyle=gr;fg.fillRect(0,0,bw,ht);
 g.drawImage(f,0,0);
 tiles[scene]={url:null};c.toBlob(b=>{if(b)tiles[scene].url=URL.createObjectURL(b);},'image/webp',.9);return null;
}
// 這一輪採集採到了什麼（遇敵打完回來接著算；換地方或重新按採集才歸零，第 105 輪）
let haul={key:'',got:{}};
// 這趟出城打了幾場、拿了多少經驗（同一個 p.dungeon 物件算一趟，第 128 輪）
let trip={d:null,n:0,exp:0,cv:0,g:0};
// 身上魔石值多少錢：這趟撿了多少，離開時一起寫（第 211 輪）
const cvOf=p=>p.bag.filter(x=>ITEMS[x.id].kind==='crystal').reduce((t,x)=>t+sellPrice(x.id)*x.n,0);
// 平均每場拿多少經驗，好比較哪裡練得快（第 210 輪）
// 打了兩場以上再寫照這趟的平均約再幾場升級（第 332 輪）
const tripText=()=>{const p=G.p,avg=trip.n?trip.exp/trip.n:0,need=expFor(p.lv+1)-p.exp;return `這趟打贏 ${trip.n} 場，經驗 +${trip.exp}${trip.n>1?`（每場約 ${Math.round(avg)}${avg>0&&need>0&&p.lv<MAX_LEVEL?`，約再 ${Math.ceil(need/avg)} 場升 Lv${p.lv+1}`:''}）`:''}`;};
// 離開、被抬回城時的總結（第 212 輪：被打倒也寫）；採集到的東西值多少也寫（第 292 輪）
// 魔石也寫每場約值多少（第 333 輪）；待了兩分鐘以上寫這趟幾分鐘、每分鐘經驗（第 334 輪）
const tripSum=()=>[trip.n?tripText():'',trip.cv?`撿到的魔石值 ${trip.cv} 金${trip.n>1?`（每場約 ${Math.round(trip.cv/trip.n)}）`:''}`:'',trip.g?`採集的東西值 ${trip.g} 金`:'',(m=>trip.n>1&&m>=2?`這趟約 ${Math.round(m)} 分鐘，每分鐘經驗約 ${Math.round(trip.exp/m)}`:'')((Date.now()-(trip.t0||Date.now()))/6e4)].filter(Boolean).join('，')+'。';
// 後面寫這次採到的賣得多少（第 291 輪）
const haulText=()=>{const e=Object.entries(haul.got),g=e.reduce((t,[i,n])=>t+sellPrice(i)*n,0);return e.length?e.map(([i,n])=>`${ITEMS[i].name} ×${n}`).join('、')+(g?`（可賣 ${g} 金）`:''):'';};
export function showField({paused=false,resume='walk'}={}){
 const p=G.p,d=p.dungeon,pl=PLACES[d.place];
 if(trip.d!==d)trip={d,n:0,exp:0,cv:0,g:0,t0:Date.now()};
 const isHall=pl.hall&&d.floor===pl.hall,isBossFloor=pl.boss&&d.floor===pl.boss.at;
 let mode=isHall||paused?'stop':resume,gt=0,lastGather=-1e9,next=ENCOUNTER(),acc=0,t=0,last=performance.now(),dead=false,flash=0,shown=-1;
 const img=new Image();img.src=`./assets/scenes/${pl.scene}.webp`;
 const cv=h('canvas'),ctx=cv.getContext('2d'),bgEl=h('div',{class:'stage-bg scroll-x',style:{backgroundImage:`url(./assets/scenes/${pl.scene}.webp)`}});
 const walking=()=>mode==='walk',gathering=()=>mode.startsWith('g:');
 const stopBtn=h('button',{onclick:()=>{mode=walking()?'stop':'walk';drawUi();}});
 const canGather=()=>p.skills.filter(s=>SKILLS[s.id].kind==='gather'&&pl.gather?.[s.id]);
 // 停止採集時順便寫這次拿了多少技能經驗（每個 100×材料等級，技能到上限就不寫；第 220 輪）
 // 採集停下時也寫離下一級還差多少、照這次的材料約再採幾次（第 227 輪）
 const haulExp=()=>{const id=haul.key.split(':')[1],s=p.skills.find(x=>x.id===id);if(!s||s.lv>=P.capOf(p,id))return '';const n=Object.entries(haul.got).reduce((t,[i,k])=>t+100*ITEMS[i].tier*k,0);const t=G.lastGather?.[id],L=P.useLv(p,id),left=(SKILL_EXP[s.lv]||0)-s.exp,eta=t&&left>0?`，還差 ${left} 升 Lv${s.lv+1}，約再採 ${Math.ceil(left/(100*t*Math.min(1,(60+4*L)/100)))} 次`:'';return n?`，${SKILLS[id].name}經驗 +${n}${eta}`:'';};
 async function gatherBtn(){
  if(gathering()){mode='stop';drawUi();return haulText()&&toast(`這次採到：${haulText()}${haulExp()}`,3000);}
  const list=canGather();const id=list.length===1?list[0].id:await choose('採集',list.map(s=>({label:`${SKILLS[s.id].name} Lv${P.useLv(p,s.id)}`,value:s.id,note:gotHere(s.id)})));
  if(!id)return;mode='g:'+id;gt=0;haul={key:p.place+':'+id,got:{}};drawUi();toast(`停下來${SKILLS[id].name}：${gotHere(id)}。每次耗 1 魔力，一樣會遇敵。`,3000);
 }
 // 野外上方：道具欄剩兩格以內就標出來，滿了撿的魔石會丟掉（第 206 輪）
 // 有人受傷（戰鬥能力打折）也標在上方，回城治傷（第 224 輪）
 const hurtTag=p=>{const n=P.careTargets(p).filter(x=>x.o.inj>0).length;return n?h('span',{class:'small',style:{color:'#ffb27a',textShadow:'0 1px 3px #000,0 0 2px #000'}},`　受傷 ${n} 人`):null;};
 // 野外上方也寫這裡做得到的委託進度（第 337 輪）
 // 點委託標籤打開狀態頁看委託（先停下來；第 403 輪）
 const questTag=p=>{const q=questHere(p,d.place);return q.length?h('span',{class:'small',title:'看委託',onclick:()=>{mode='stop';openStatus('stat',drawUi);},style:{color:'var(--gold2)',cursor:'pointer',textDecoration:'underline',textShadow:'0 1px 3px #000,0 0 2px #000'}},'　委託 '+q.map(id=>`${QUESTS[id].name} ${P.questProgress(p,id)}/${QUESTS[id].need.n}`).join('、')):null;};
 // 點道具欄快滿的標籤直接打開道具欄（先停下來；第 400 輪）
 const bagTag=p=>p.bag.length<P.BAG_SIZE-2?null:h('span',{class:'small',title:'打開道具欄',onclick:()=>{mode='stop';openStatus('bag',drawUi);},style:{color:'var(--red)',cursor:'pointer',textDecoration:'underline',textShadow:'0 1px 3px #000,0 0 2px #000'}},`　道具欄 ${p.bag.length}/${P.BAG_SIZE}${p.bag.length>=P.BAG_SIZE?' 滿了':''}`);
 // 採到的東西有委託要：寫還差幾個（湊齊的另外由 newlyReady 提示；第 188 輪）
 function questLeft(item){
  if(!item)return '';
  const left=Object.keys(QUESTS).filter(id=>QUESTS[id].need.item===item&&P.questOf(p,id)?.state==='active').map(id=>QUESTS[id].need.n-P.countItem(p,item)).filter(n=>n>0);
  return left.length?`（委託還差 ${Math.min(...left)} 個）`:'';
 }
 // 這裡採得到什麼、成功率多少（照 core/player.mjs gather；第 75 輪：之前開始採才知道採不到）；每樣的機率、技能再升幾級採得到什麼（第 338 輪）
 function gotHere(id){
  const L=P.useLv(p,id),all=pl.gather[id],ok=all.filter(i=>ITEMS[i].tier<=L);
  const nx=all.filter(i=>ITEMS[i].tier>L),t=nx.length?Math.min(...nx.map(i=>ITEMS[i].tier)):0;
  return ok.length?`採得到${ok.map(i=>ITEMS[i].name).join('、')}，成功率 ${Math.min(100,60+4*L)}%`+(ok.length>1?`（每樣約 ${Math.round(Math.min(100,60+4*L)/ok.length)}%）`:'')+(t?`，技能 Lv${t} 起還採得到${nx.filter(i=>ITEMS[i].tier===t).map(i=>ITEMS[i].name).join('、')}`:''):L<1?'現在的職業用不了':`要 ${Math.min(...all.map(i=>ITEMS[i].tier))} 級才採得到這裡的東西`;
 }
 const info=h('div',{class:'explore'});
 const bottom=h('div',{class:'float bottom'});
 const root=h('div',{class:'screen'});
 function drawUi(){
  // 沒有樓層的野外：上方寫這裡的怪幾級（第 238 輪）；最低的都比你高 3 級以上就標紅（第 239 輪）；有樓層的寫這層怪幾級（第 302 輪）、頭目打倒過（第 303 輪）
  root.replaceChildren(hud(h('button',{class:p.settings.auto?'on':'',onclick:()=>{p.settings.auto=!p.settings.auto;save();drawUi();}},'自動戰鬥'),statusButton(p,t=>{mode='stop';openStatus(t,drawUi);}),potBtn(),careBtn()),h('div',{class:'stage'},bgEl,cv,h('div',{class:'float top'},h('b',{class:'gold'},pl.name+(pl.floors?` ${d.floor}F`:''),pl.floors?h('span',{class:'small',style:{color:'var(--paper)',textShadow:'0 1px 3px #000,0 0 2px #000'}},`　共 ${pl.floors} 層${pl.boss?`，頭目在 ${pl.boss.at}F${pl.flag&&p.flags[pl.flag]?'（打倒過）':''}`:''}，這層怪 Lv${floorLv(pl,d.floor).join('～')}`):pl.lv?h('span',{class:'small',style:{color:pl.lv[0]-p.lv>=3?'#ff8a7a':'var(--paper)',textShadow:'0 1px 3px #000,0 0 2px #000'}},`　怪 Lv${pl.lv[0]}～${pl.lv[1]}${pl.lv[0]-p.lv>=3?`（比你高 ${pl.lv[0]-p.lv} 級以上）`:''}`):null,trip.n?h('span',{class:'small',style:{color:'var(--paper)',textShadow:'0 1px 3px #000,0 0 2px #000'}},`　${tripText()}`):null,bagTag(p),hurtTag(p),questTag(p))),bottom));
  stopBtn.textContent=walking()?'停下':'前進';
  const kids=[];
  if(pl.floors&&!isHall){updInfo();kids.push(info);}
  if(isHall)kids.push(h('span',{class:'grow'},'試煉洞窟 6 樓大廳。'),h('button',{class:'primary',onclick:trialOfficer},'找試煉官'));
  else if(pl.floors&&d.explore>=100){
   // 平定過的頭目：按鈕寫明是重打、不會再給晉級道具（第 225 輪）
   if(isBossFloor)kids.push(h('button',{class:'primary',onclick:fightBoss},p.flags[pl.flag]?(pl.reward?'重打頭目（不再給道具）':'重打頭目'):'挑戰頭目'));
   // 下樓鈕寫下一層的怪等級、是不是頭目層、多什麼屬性（第 331 輪）
   else if(d.floor<pl.floors)kids.push(h('button',{class:'primary',onclick:()=>{d.floor++;d.explore=0;save();stop();showField();const [a,b]=floorLv(pl,d.floor);toast(`來到 ${d.floor}F（共 ${pl.floors} 層），這層的怪 Lv${a}～${b}`+(pl.boss&&d.floor===pl.boss.at?'，頭目就在這層。':'。')+(pl.floorMons?affinity(p,pl,d.floor):''),3200);}},`下到 ${d.floor+1}F`,h('small',{},`Lv${floorLv(pl,d.floor+1).join('～')}`+(pl.boss&&d.floor+1===pl.boss.at?'・頭目':'')+(x=>x?`・多${ELEM_NAMES[x.top]}・你${x.v>0?'+':''}${x.v}%`:'')(pl.floorMons&&affOf(p,pl,d.floor+1)))));
  }
  if(!isHall&&canGather().length)kids.push(h('button',{class:gathering()?'on':'',onclick:gatherBtn},gathering()?`停止${SKILLS[mode.slice(2)].name}${(k=>k?`（採到 ${k}）`:'')(Object.values(haul.got).reduce((a,b)=>a+b,0))}`:'採集'));
  if(!isHall)kids.push(stopBtn);
  // 洞窟離開就從 1F 重來：走深了或探索過一段先確認（第 129 輪）
  kids.push(h('button',{onclick:async()=>{if(pl.floors&&!isHall&&(d.floor>1||d.explore>=20)){mode='stop';drawUi();if(!await ask(`現在在 ${d.floor}F、探索度 ${Math.floor(d.explore)}%。離開之後下次進來要從 1F 重新探索，確定離開嗎？`,'離開'))return;}stop();p.dungeon=null;save();go.map();if(trip.n||trip.g)toast(tripSum(),3000);}},pl.floors?'離開':'回地圖'));
  bottom.replaceChildren(...kids);
 }
 // 身上還有幾瓶回復用的道具，點了直接開道具頁（第 150 輪）；隊裡生命比例最低的寫在旁邊（第 164 輪）
 function careBtn(){const id=['treat','firstaid'].find(k=>P.useLv(p,k)>0&&P.careTargets(p).some(x=>k==='treat'?x.o.inj>0:x.o.hp<x.max*0.7));if(!id)return null;
  const n=P.careTargets(p).filter(x=>id==='treat'?x.o.inj>0:x.o.hp<x.max*0.7).length;
  return h('button',{class:p.mp>=SKILLS[id].mp(P.useLv(p,id))?'':'red',onclick:()=>{mode='stop';openStatus('skill',drawUi);}},`${SKILLS[id].name} ${n}`);}
 function potBtn(){return potButton(p,()=>{mode='stop';openStatus('bag',drawUi);});}
 function updInfo(){const k=Math.ceil((100-d.explore)/EXPLORE_PER_SEC/6); // 平均 6 秒遇一次敵：還要遇幾次才找到樓梯（第 107 輪）
  // 探索度旁寫這層的怪幾級；頭目層探索滿寫頭目名字等級（第 235 輪）；比你高 3 級以上標紅（第 240 輪）
  info.replaceChildren((([a,b])=>h('div',{class:'small'},`探索度 ${Math.floor(d.explore)}%・`,h('span',{class:a-p.lv>=3?'red':null},`這層的怪 Lv${a}～${b}${a-p.lv>=3?`（比你高 ${a-p.lv} 級以上）`:''}`),d.explore<100?`・大約再遇 ${k} 次敵就${isBossFloor?'找到頭目':'找到樓梯'}`:''))(floorLv(pl,d.floor)),bar(d.explore,100,'#d6a84a'));}
 function stop(){dead=true;}
 async function trialOfficer(){
  await talk([['試煉官','palaceGuard','能走到這裡，就有資格就職。讓我看看你手上的武器。']]);
  const r=P.askLetter(p);save();await talk([['試煉官','palaceGuard',r.msg]]);drawUi();
 }
 async function battle(enemies,{boss=false}={}){
  stop();const e0=p.exp,c0=cvOf(p),res=await go.battle({enemies,canEscape:!boss,scene:pl.scene});
  if(res==='win'&&trip.d===d){trip.n++;trip.exp+=p.exp-e0;trip.cv+=Math.max(0,cvOf(p)-c0);}
  // 輸給頭目時寫頭目幾級、建議練到幾級、沒帶寵物也提醒（第 237 輪）；先寫撐了幾回合、敵人還剩幾成（第 274 輪）
  if(res==='lose'){p.dungeon=null;const s=P.stats(p);p.hp=1;p.mp=Math.min(p.mp,s.maxMp);const home=pl.home||'luoyang';save();go.town(home);await talk([[home==='changan'?'維諾亞的醫生':'醫院的護士','suxin','你被人抬回醫院了。受了傷力氣會變小，先在這裡治傷再出城吧。']]);const bl=boss&&pl.boss?.group[0][1],tip=bl?[p.lv<bl&&`頭目 Lv${bl}，建議練到 Lv${bl} 再去`,!P.petOutOf(p)&&'帶寵物出戰勝率高很多'].filter(Boolean).join('，'):'';const ll=G.lastLoss?`撐了 ${G.lastLoss.round} 回合，打出 ${G.lastLoss.out||0} 傷害，敵人還剩 ${G.lastLoss.left}% 生命。`+(G.lastLoss.top?`傷你最重的是${G.lastLoss.top}。`:''):'';G.lastLoss=null;if(trip.n||trip.g||tip||ll)toast(ll+(tip?tip+'。':'')+(trip.n||trip.g?tripSum():''),tip?4500:3500);return null;}
  return res;
 }
 async function fightBoss(){
  // 頭目比你高 3 級以上也提醒（第 236 輪）
  // 沒帶寵物或受了傷就提醒（試算：帶寵物打頭目勝率 85～98%，不帶 40～91%）
  const w=[!P.petOutOf(p)&&(p.pets.length?'寵物沒有出戰':'還沒有寵物'),p.inj>=25&&'你受了傷',(g=>g>=3&&`頭目 Lv${pl.boss.group[0][1]}，比你高 ${g} 級`)(pl.boss.group[0][1]-p.lv)].filter(Boolean);
  mode='stop';drawUi();
  // 平定過又有晉級道具的：確認時也寫明打贏不會再給（第 226 輪）
  const again=p.flags[pl.flag]&&pl.reward?`${pl.name}已經平定過了，打贏不會再給${ITEMS[pl.reward].name}。`:'';
  if(w.length&&!await ask(`${again}${w.join('、')}。頭目比一般的怪強很多，輸了會被抬回城裡，確定要挑戰嗎？`,'挑戰'))return;
  const res=await battle(pl.boss.group,{boss:true});if(res!=='win'){if(res)showField();return;}
  const first=!p.flags[pl.flag],locked=PLACE_ORDER.filter(id=>lockReason(p,id));p.flags[pl.flag]=true;if(first&&pl.reward)P.addItem(p,pl.reward);p.dungeon=null;save();go.map();
  // 重打頭目不會再給晉級道具；後面附這趟總結（第 213 輪）；第一次平定寫打開了哪些地方，還差條件的也寫（第 264 輪）
  const opened=first?locked.filter(id=>PLACES[id].needFlag===pl.flag).map(id=>(r=>r?`${PLACES[id].name}（${r}）`:PLACES[id].name)(lockReason(p,id))):[];
  toast((first&&pl.reward?`得到${ITEMS[pl.reward].name}！`:`${pl.name}平定了！`)+(opened.length?`通往${opened.join('、')}的路打開了。`:'')+(trip.n||trip.g?tripSum():''),4500);
 }
 let lastDraw=0;
 function frame(now){
  if(dead||!cv.isConnected)return;
  // 停下來（或在大廳）時只剩待機動作：一秒重畫 20 次就夠（第 12 輪）
  if(mode==='stop'&&!flash&&now-lastDraw<48){last=now;requestAnimationFrame(frame);return;}lastDraw=now;
  const dt=Math.min(.1,(now-last)/1000);last=now;
  if(gathering()&&!flash){acc+=dt;gt+=dt;if(gt>=GATHER_SEC){gt=0;lastGather=now;const qr=P.itemQuestsReady(p),pc=P.promoteCheck(p).ok,r=P.gather(p,pl.gather,mode.slice(2)),qd=[...P.newlyReady(p,qr),P.promoteNote(p,pc)].filter(Boolean);if(r.item&&haul.key===p.place+':'+mode.slice(2))haul.got[r.item]=(haul.got[r.item]||0)+1;if(r.item){(G.lastGather||={})[mode.slice(2)]=ITEMS[r.item].tier;if(trip.d===d)trip.g+=sellPrice(r.item);}save();toast(r.msg+(r.item&&haulText()?`（這次 ${haulText()}）`:'')+questLeft(r.item)+(qd.length?' '+qd.join(' '):''),qd.length?3500:1400);if(!r.ok)mode='stop';drawUi();}}
  if(walking()&&!flash){t+=dt;acc+=dt;if(pl.floors&&d.explore<100){d.explore=Math.min(100,d.explore+EXPLORE_PER_SEC*dt);const e=Math.floor(d.explore);if(e!==shown){shown=e;updInfo();}if(d.explore>=100){mode='stop';save();drawUi();toast(isBossFloor?`前方有強大的氣息……${MONSTERS[pl.boss.group[0][0]]?.name||'頭目'} Lv${pl.boss.group[0][1]}${pl.boss.group.length>1?`，帶著 ${pl.boss.group.length-1} 個手下`:''}。`:'找到往下的樓梯了。');}}
   }
  if(acc>=next&&(walking()||gathering())&&!flash)flash=now;
  if(flash&&now-flash>350){flash=0;acc=0;next=ENCOUNTER();battle(rollGroup(pl,d.floor)).then(r=>{if(!r)return;const us=P.partyUnits(p),low=us.filter(u=>u.hp<u.maxHp*.3).map(u=>u.kind==='player'?'你':u.name);
   // 會補血的傭兵、寵物魔力不夠放 1 級補血：停下來提醒一次（補回來前不再提醒）
   const dry=us.filter(u=>u.kind!=='player'&&u.skills?.some(s=>s.id==='heal')&&u.mp<SKILLS.heal.mp(1)).map(u=>u.name),warnDry=dry.length&&!d.dryWarn;d.dryWarn=!!dry.length;
   // 道具欄剛滿也停下來提醒一次（不然自動走路會一直丟東西；整理後再滿才再提醒；第 399 輪）
   const full=p.bag.length>=P.BAG_SIZE,warnFull=full&&!d.fullWarn;d.fullWarn=full;
   const wasG=gathering()&&haulText();showField({paused:!!low.length||!!warnDry||warnFull,resume:mode});
   // 採集中被叫停：順便寫這次採到多少（第 131 輪）
   if(low.length)toast(`${low.join('、')}生命不到三成，先停下來。可以用道具補血，或回城治療。`+(wasG?`這次採到：${haulText()}${haulExp()}。`:''),3500);else if(warnDry)toast(`${dry.join('、')}魔力用完了，沒辦法再補血。回城補魔力會比較安全。`,3500)
   else if(warnFull)toast(`道具欄 ${p.bag.length}/${P.BAG_SIZE} 滿了，先停下來。再打撿到的東西會丟掉，到狀態→道具丟掉便宜的，或回城賣掉。`,3500);});return;}
  const W=cv.clientWidth,H=cv.clientHeight,dpr=Math.min(2,devicePixelRatio||1);if(cv.width!==W*dpr){cv.width=W*dpr;cv.height=H*dpr;}
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.clearRect(0,0,W,H);
  // 背景是畫布底下一條橫向重複的 CSS 圖，走路時只移動它（交給顯示卡），畫布每格只畫人物（第 1 輪優化）
  if(img.complete&&img.naturalWidth){
   const m=tileOf(pl.scene,img),s=Math.max(H/img.naturalHeight,W/img.naturalWidth),iw=(m?tileW(img.naturalWidth):img.naturalWidth)*s,off=(t*90)%iw;const bk=W+'|'+iw;
   if(bgEl._w!==bk){bgEl._w=bk;if(m)bgEl.style.backgroundImage=`url(${m})`;bgEl.style.width=(W+iw*2)+'px';bgEl.style.backgroundSize=`${iw}px ${img.naturalHeight*s}px`;}
   bgEl.style.transform=`translate3d(${-off}px,0,0)`;}
  const art=p.look;const ga=gathering()&&now-lastGather<700&&hasAction(art,'attack');drawMotion(ctx,bank(),art,ga?'attack':walking()&&hasAction(art,'walk')?'walk':'idle',ga?(now-lastGather)/1000:t,{x:W*.38,y:H*.82,height:Math.min(150,H*.3),facing:'right'});
  if(isHall)drawMotion(ctx,bank(),'palaceGuard','idle',now/1000,{x:W*.62,y:H*.82,height:Math.min(150,H*.3),facing:'left'});
  if(flash){ctx.fillStyle=`rgba(255,255,255,${Math.min(1,(now-flash)/350)})`;ctx.fillRect(0,0,W,H);}
  requestAnimationFrame(frame);
 }
 preloadMotion(bank(),[p.look,...(isHall?['palaceGuard']:[])]); // 走路、採集要整張動作圖
 go.refresh=drawUi;drawUi();mount(root);requestAnimationFrame(frame);
 if(d.floor===1&&!d.explore&&pl.desc)toast(pl.desc,3000);
}

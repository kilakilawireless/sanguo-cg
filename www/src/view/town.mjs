// 城鎮（法蘭城、維諾亞村）：曹操傳式選單，點設施找 NPC。就職、轉職、晉級、學技能、商店、醫院都在這裡。
import {h,mount,spriteCanvas,talk,toast,choose,modal,ask} from './ui.mjs';
import {G,go,save,hud,repTitle} from '../game.mjs';
import {openStatus,itemLine,vsWorn,potButton,statusButton,whereGather} from './status.mjs';
import * as P from '../core/player.mjs';
import {JOBS,COMBAT_JOBS,GATHER_JOBS,CRAFT_JOBS,MEDIC_JOBS,CHANGE_FEE,PROMOTE_FEE,RANK_SKILL,skillCap,gearCap} from '../data/jobs.mjs';
import {SKILLS,SKILL_SLOTS,SKILL_EXP} from '../data/skills.mjs';
import {ITEMS,SHOPS,SLOTS,sellPrice,WEAPON_TYPE_NAMES} from '../data/items.mjs';
import {expFor,MAX_LEVEL} from '../core/stats.mjs';
import {OFFICERS,OFFICER_ORDER,PARTY_MAX} from '../data/officers.mjs';
import {officerStats} from '../core/officer.mjs';
import {RECIPES,CRAFT_EXP} from '../data/recipes.mjs';
import {PET_SLOTS,PET_SKILL_SHOP,petSkills,petLearnLv,petLearnPrice,petStats} from '../core/pet.mjs';
import {PLACES,PLACE_ORDER} from '../data/places.mjs';
import {lockReason} from './field.mjs';
import {QUESTS,QUEST_ORDER} from '../data/quests.mjs';
import {goal} from './goal.mjs';
import {injuryOf} from '../core/injury.mjs';
export {goal};

const MENTOR_ART={lumber:'commonerM',miner:'shaolinMonk',hunter:'hfSpear',sword:'shuofeng',axe:'shaolinMonk',spear:'hfSpear',bow:'commonerM',fighter:'evilThug',guard:'palaceGuard',assassin:'hfBlade',wizard:'tombBell',sealer:'yunzhonghe',beastmaster:'commonerF',doctor:'suxin',nurse:'suxin',mage:'changming',sorcerer:'yunzhonghe',priest:'wudangTaoist'};
const FAC=[
 {id:'clinic',name:'醫院',who:'醫院的護士',art:'suxin',note:'治療、止痛藥'},
 {id:'guild',name:'職業公會',who:'受傷的士兵',art:'palaceGuard',note:'通行證、聲望'},
 {id:'tavern',name:'酒吧',who:'老闆娘',art:'commonerF',note:'招募傭兵'},
 {id:'board',name:'佈告欄',who:'居民的委託',art:'commonerM',note:'支線任務'},
 {id:'tamer',name:'寵物小屋',who:'寵物訓練師',art:'commonerF',note:'寵物學技能'},
 {id:'workshop',name:'採集者公會',who:'公會會長',art:'commonerM',note:'樵夫・礦工・獵人'},
 {id:'smithy',name:'工房',who:'工房師傅',art:'shaolinMonk',note:'打造武器防具、製藥、料理'},
 ...COMBAT_JOBS.map(j=>({id:'job_'+j,job:j,name:JOBS[j].hall,who:JOBS[j].mentor,art:MENTOR_ART[j],note:`${JOBS[j].name}導師`})),
 {id:'weapon',name:'武器店',who:SHOPS.weapon.keeper,art:'commonerM',note:'劍斧槍弓杖'},
 {id:'armor',name:'防具店',who:SHOPS.armor.keeper,art:'commonerF',note:'鎧、衣、袍'},
 {id:'goods',name:'道具店',who:SHOPS.goods.keeper,art:'aheng',note:'藥品、收購魔石材料'},
];
const F=id=>FAC.find(f=>f.id===id);
// 建築：同類的 NPC 收在同一棟裡，點建築再選要找誰（Leo 2026-10-19）。只有一個人的建築直接對話。
const BLD=[
 {id:'clinic',name:'醫院',art:'suxin',g:'life',in:['clinic']},
 {id:'tavern',name:'酒吧',art:'commonerF',g:'life',in:['tavern']},
 {id:'board',name:'佈告欄',art:'commonerM',g:'life',in:['board']},
 {id:'guild',name:'職業公會',art:'palaceGuard',g:'job',note:'通行證・戰鬥系職業',in:['guild',...['sword','axe','spear','bow','fighter','guard','assassin'].map(j=>'job_'+j)]},
 {id:'magic',name:'魔法公會',art:'changming',g:'job',note:'魔法系職業',in:['mage','sorcerer','wizard','priest'].map(j=>'job_'+j)},
 {id:'tamer',name:'寵物小屋',art:'commonerF',g:'job',note:'寵物學技能・封印師・馴獸師',in:['tamer','job_sealer','job_beastmaster']},
 {id:'workshop',name:'採集者公會',art:'commonerM',g:'job',in:['workshop']},
 {id:'smithy',name:'工房',art:'shaolinMonk',g:'shop',in:['smithy']},
 {id:'market',name:'商店街',art:'aheng',g:'shop',note:'武器店・防具店・道具店',in:['weapon','armor','goods']},
];
const GROUPS=[['life','城中'],['job','職業'],['shop','商店與工房']];
// 這座城有的建築，和建築裡的人
const buildings=FAC=>BLD.map(b=>({...b,list:b.in.map(id=>FAC.find(f=>f.id===id)).filter(Boolean)})).filter(b=>b.list.length);
const bldNote=b=>b.note||`${b.list[0].who}・${b.list[0].note}`;
// 委託做好了沒回報：佈告欄磚上標出來，免得忘了領報酬（第 113 輪）
const ready=p=>QUEST_ORDER.filter(id=>QUESTS[id].town===p.place&&P.questOf(p,id)?.state==='active'&&P.questProgress(p,id)>=QUESTS[id].need.n).length;
// 這座城還沒接、等級夠的委託：佈告欄磚上也標（第 322 輪）
const takeN=p=>QUEST_ORDER.filter(id=>QUESTS[id].town===p.place&&!P.questOf(p,id)&&p.lv>=QUESTS[id].minLv).length;
// 寵物技能欄沒滿、有還沒學又買得起的技能：寵物小屋也標（第 323 輪）
const petNew=p=>(p.pets||[]).filter(x=>{const have=petSkills(x);return have.length<PET_SLOTS&&Object.keys(PET_SKILL_SHOP).some(id=>!have.some(s=>s.id===id)&&p.gold>=petLearnPrice(x,id));}).length;
// 寵物學來的技能有能升級的：寵物小屋也標（第 142 輪）
const petUp=p=>(p.pets||[]).filter(x=>(x.learned||[]).some(s=>s.lv<petLearnLv(x))).length;
// 補血藥：全隊缺多少生命、大約要幾瓶（第 168 輪）；魔力藥照魔力算（第 169 輪）
const mpMaxOf=(p,x)=>x.ref==='p'?P.stats(p).maxMp:x.ref.startsWith('o:')?officerStats(x.o.id,x.o.lv).maxMp:petStats(x.o).maxMp;
const teamGap=(p,it)=>{if(it.kind!=='use'||!(it.hp||it.mp))return null;const k=it.hp?'hp':'mp',n=P.careTargets(p).reduce((a,x)=>a+Math.max(0,(k==='hp'?x.max:mpMaxOf(p,x))-x.o[k]),0);return n?{k,n,need:Math.ceil(n/it[k])}:null;};
const hpNeed=(p,it)=>{const g=teamGap(p,it);return g?`（全隊缺 ${g.n} ${g.k==='hp'?'生命':'魔力'}，約 ${g.need} 個）`:'';};
// 補到全隊夠用還要買幾個（扣掉身上已有的；第 174 輪）
const fillN=(p,id)=>{const g=teamGap(p,ITEMS[id]);return g?Math.max(0,g.need-P.countItem(p,id)):0;};
// 補完還有誰沒滿（錢不夠或只補生命時看得出差多少；第 173 輪）
const restLeft=(p,v)=>{const t=P.careTargets(p).map(x=>[x,v==='hp'?0:mpMaxOf(p,x)]).filter(([x,m])=>x.o.hp<x.max||m&&x.o.mp<m);
 return t.length?` 還沒滿：${t.map(([x,m])=>`${x.name} 生命 ${x.o.hp}/${x.max}${m?`、魔力 ${x.o.mp}/${m}`:''}`).join('；')}。`:'';};
// 隊裡有人生命不到一半就出城：先問一次，可以直接進醫院（第 171／172 輪）
// 主角魔力不夠放兩次最便宜的戰鬥技能也問（第 259 輪）
const lowMp=p=>{const c=p.skills.filter(s=>['phys','magic','heal','status'].includes(SKILLS[s.id].kind)&&P.useLv(p,s.id)>0).map(s=>SKILLS[s.id].mp(P.useLv(p,s.id)));if(!c.length)return null;const m=Math.min(...c);return p.mp<m*2?{m,mp:p.mp}:null;};
async function leaveTown(redraw){const p=G.p,lo=lowHp(p),lm=lowMp(p),hu=hurt(p),fb=p.bag.length>=P.BAG_SIZE-1,cl=(TOWN_FAC[p.place]||FAC).find(x=>x.id==='clinic'),sh=(TOWN_FAC[p.place]||FAC).find(x=>x.id==='goods');
 // 有人受傷也問（第 283 輪）；道具欄只剩 1 格以下也問，可以直接去賣東西（第 284 輪）
 if(lo<50||lm||hu||fb){const r=await choose('確認',[...(cl&&(lo<50||lm||hu)?[{label:'去醫院',value:'clinic'}]:[]),...(sh&&fb?[{label:`去${sh.name}賣東西`,value:'shop'}]:[]),{label:'直接出城',value:'go'},{label:'取消',value:false}],{text:[lo<50?`隊裡最低生命只剩 ${lo}%。`:'',lm?`你的魔力只剩 ${lm.mp}，最便宜的招要 ${lm.m}，放不了兩次。`:'',hu?`隊裡有 ${hu} 人受了傷，能力變低。`:'',fb?`道具欄 ${p.bag.length}/${P.BAG_SIZE}，打到的東西會放不下。`:'',lo<50||lm||hu?'外面的怪會一直打過來，要不要先去醫院？':'要不要先去賣掉一些？'].join('')});
  if(r==='clinic')return visit(cl,redraw);if(r==='shop')return visit(sh,redraw);if(r!=='go')return;}
 go.map();}
const lowHp=p=>Math.floor(Math.min(...P.careTargets(p).map(x=>x.o.hp/x.max))*100);
// 有人受傷：醫院也標（第 143 輪）；主角魔力不夠放兩次招也標（第 260 輪）；道具欄只剩 2 格以下：商店街／道具店標（第 267 輪）
const hurt=p=>P.careTargets(p).filter(x=>injuryOf(x.o.inj)).length;
// 晉級條件都達到：自己職業的師傅在的那棟也標（第 144 輪）
const mentorAt=(b,p)=>b.in?.includes('job_'+p.job)||b.id==='clinic'&&MEDIC_JOBS.includes(p.job)||b.id==='workshop'&&GATHER_JOBS.includes(p.job)||b.id==='smithy'&&CRAFT_JOBS.includes(p.job);
// 武器店、防具店有比身上好又買得起的：商店街磚上標幾個部位（第 318 輪；第 319 輪修成看商店街那棟）
// 商店街買得起、比身上好、身上沒有的武器防具（晉級前後比對新解鎖的，第 380 輪）
const shopBuy=p=>[...SHOPS.weapon.stock,...SHOPS.armor.stock].filter(x=>p.gold>=ITEMS[x].price&&P.betterGear(p,x)&&!P.countItem(p,x));
// 晉級後（付完晉級費）才多出來的 shopBuy：晉級選單先預告（第 381 輪）
const shopAfter=p=>{const b0=new Set(shopBuy(p)),r=p.rank,g=p.gold;try{p.rank++;p.gold-=PROMOTE_FEE[p.rank]||0;return shopBuy(p).filter(x=>!b0.has(x));}finally{p.rank=r;p.gold=g;}};
const shopUp=p=>new Set([...SHOPS.weapon.stock,...SHOPS.armor.stock].filter(x=>p.gold>=ITEMS[x].price&&P.betterGear(p,x)&&!P.countItem(p,x)).map(x=>ITEMS[x].slot)).size;
// 酒吧：隊伍沒滿、這座城有雇得起（或雇過）的傭兵（第 321 輪）
const hireN=p=>OFFICER_ORDER.filter(id=>(OFFICERS[id].town||'luoyang')===p.place&&P.canRecruit(p,id).ok).length;
// 工房：自己做得出（技能、材料、魔力都夠）又比身上好的裝備（第 320 輪）
const craftUp=p=>Object.keys(RECIPES).filter(id=>ITEMS[id]?.slot&&P.betterGear(p,id)&&P.canCraft(p,id).ok).length;
// 身上魔石值多少：商店街磚也標（第 324 輪）
const crystalG=p=>p.bag.filter(x=>ITEMS[x.id].kind==='crystal').reduce((a,x)=>a+sellPrice(x.id)*x.n,0);
// 採集、醫療、製造的導師不在 b.in 裡，另外對（第 325 輪）
const EXTRA_T={workshop:GATHER_JOBS,clinic:MEDIC_JOBS,smithy:CRAFT_JOBS};
// 導師那棟有還沒學、學得了又買得起的技能：磚上標幾招（第 319 輪）
const newSk=(p,b)=>p.skills.length>=SKILL_SLOTS?0:Object.entries(SKILLS).filter(([id,s])=>s.teacher&&(b.in?.includes('job_'+s.teacher)||(EXTRA_T[b.id]||[]).includes(s.teacher))&&!P.skillOf(p,id)&&P.capOf(p,id)>0&&p.gold>=s.price).length;
const bldFlag=(b,p)=>mentorAt(b,p)&&P.promoteCheck(p).ok?`可以晉級為${P.promoteCheck(p).name}`:b.id==='board'&&ready(p)?`${ready(p)} 個委託可回報`:b.id==='board'&&takeN(p)?`${takeN(p)} 個委託可以接`:b.id==='tamer'&&petUp(p)?`${petUp(p)} 隻寵物的技能可以升級`:b.id==='tamer'&&petNew(p)?`${petNew(p)} 隻寵物有空的技能欄、學得起`:b.id==='clinic'&&hurt(p)?`${hurt(p)} 人受傷要治`:b.id==='clinic'&&lowHp(p)<50?`隊裡最低生命 ${lowHp(p)}%`:b.id==='clinic'&&lowMp(p)?`魔力只剩 ${p.mp}`:b.id==='market'&&shopUp(p)?`${shopUp(p)} 個部位買得起更好的裝備`:newSk(p,b)?`有 ${newSk(p,b)} 招學得起`:b.id==='tavern'&&hireN(p)?`隊伍還有空位，${hireN(p)} 位傭兵可以加入`:b.id==='smithy'&&craftUp(p)?`做得出 ${craftUp(p)} 件比身上好的裝備`:['market','goods'].includes(b.id)&&p.bag.length>=P.BAG_SIZE-2?`道具欄 ${p.bag.length}/${P.BAG_SIZE}，賣掉騰位置`:['market','goods'].includes(b.id)&&crystalG(p)?`身上魔石可賣 ${crystalG(p)} 金`:'';
async function enterBld(b,redraw){
 if(b.list.length===1)return visit(b.list[0],redraw);
 const id=await choose(b.name,b.list.map(f=>({label:f.who,value:f.id,note:f.job?(G.p.job===f.job?'你的職業':JOBS[f.job].name):f.note})),{text:'要找誰？'});
 const f=b.list.find(f=>f.id===id);if(f)return visit(f,redraw);
}
// 維諾亞村：醫院、酒吧、工房、商店（◎ 照原作每個城鎮都有醫院和商店）
const TOWN_FAC={luoyang:FAC,changan:[{...F('clinic'),who:'維諾亞的醫生'},{...F('tavern'),who:'酒保'},F('board'),F('tamer'),F('smithy'),F('weapon'),F('armor'),F('goods')]};

// 晉級任務做完後：直接列出還差哪幾項（數字跟導師那裡的晉級條件同一份，不會寫錯）
export function showTown(id){
 const p=G.p;if(!TOWN_FAC[id])id=TOWN_FAC[p.place]?p.place:'luoyang';p.place=id;
 // 回城時 toast 這趟出城的總結再清掉（G.trip 由 battle.mjs 累計；第 388 輪）；留一份 G.lastTrip 給醫院比花費（第 391 輪）
 if(G.trip?.n||G.trip?.run||G.trip?.lose){const t=G.trip;G.lastTrip={...t,who:p};setTimeout(()=>toast(`回到城裡。這趟出城贏了 ${t.n} 場${t.run?`、逃了 ${t.run} 場`:''}${t.lose?`、輸了 ${t.lose} 場`:''}，共拿 ${t.exp} 經驗、值 ${t.v} 金的東西${t.lv?`，升了 ${t.lv} 級`:''}${t.cap?`，抓到 ${t.cap} 隻寵物`:''}。`,3500),300);}
 G.trip=null;save();const FAC=TOWN_FAC[id];
 const draw=()=>root.replaceChildren(
  hud(h('button',{class:p.settings.townList?'on':'',onclick:()=>{p.settings.townList=!p.settings.townList;save();draw();}},'清單'),statusButton(p,t=>openStatus(t,draw)),potButton(p,()=>openStatus('bag',draw)),h('button',{class:'primary',onclick:()=>leaveTown(draw)},'出城')),
  placeTitle(p,id,FAC),
  p.settings.townList?h('div',{class:'facilities scroll'},...GROUPS.flatMap(([g,title])=>{const list=buildings(FAC).filter(b=>b.g===g);return list.length?[h('div',{class:'fac-group'},title),...list.map(b=>h('button',{class:'fac','data-bid':b.id,onclick:()=>enterBld(b,draw)},spriteCanvas(b.art),h('span',{},h('b',{},b.name),h('small',{},bldNote(b)),bldFlag(b,p)?h('small',{style:{display:'block',color:'var(--gold2)'}},bldFlag(b,p)):null)))]:[];})):townScene(p,buildings(FAC),draw));
 const root=h('div',{class:p.settings.townList?'screen bg':'screen'});
 go.refresh=draw;draw();mount(root);
}

// 目標提示裡提到的設施（取最先提到的那個）：點提示就捲到那個人身上閃一下，新手找得到酒吧在哪（第 53 輪）
function placeTitle(p,id,FAC){
 const g=goal(p),t=buildings(FAC).map(b=>[b,g.indexOf(b.name)]).filter(x=>x[1]>=0).sort((a,b)=>a[1]-b[1])[0]?.[0];
 const show=e=>{const n=e.currentTarget.parentNode.querySelector(`[data-bid="${t.id}"]`);if(!n)return;n.scrollIntoView({behavior:'smooth',inline:'center',block:'nearest'});n.classList.remove('hint');void n.offsetWidth;n.classList.add('hint');};
 return h('div',{class:'place-title'+(t?' tap':''),onclick:t?show:null},h('h2',{},PLACES[id].name),h('span',{class:'muted small'},g,t?h('span',{class:'gold'},`（點這裡看${t.name}在哪）`):null));
}
// 師傅清單：教什麼、自己學過幾級（第 94 輪：之前看不出哪個已經學了）
const teachNote=(p,id)=>p.job===id?'你的職業':'教'+JOBS[id].main.map(s=>{const k=p.skills.find(x=>x.id===s);return SKILLS[s].name+(k?`（已學 Lv${k.lv}）`:'');}).join('、');
const say=(f,t)=>talk([[f.who,f.art,t]]);
async function visit(f,redraw){
 const p=G.p,done=r=>{save();redraw();if(r?.msg)return say(f,r.msg);};
 if(f.id==='clinic'){
  // 治傷列每個人（含酒吧休息的傭兵、沒出戰的寵物）的傷和各要多少（第 221 輪）
  const c=P.restCost(p),ch=P.restCost(p,'hp'),tc=P.treatAllCost(p);
  const v=await choose(`${f.name}・${f.who}`,[
   {label:`補生命和魔力（${c} 金）`,value:'all',disabled:!P.restNeed(p),note:(b=>([['主角',b.me],['傭兵',b.officers]].filter(x=>x[1]).map(([n,v])=>`${n} ${v}`).join('、')||(P.restNeed(p)?'只有寵物要補':'大家都很健康'))+'。補 1 點魔力送 2 點生命'+(P.isCombat(p)&&b.me?`，主角這份最多收 ${P.nurseCap(p)} 金`:''))(P.restCostBy(p))+(p.pets?.length?'，寵物免費':'')+(p.gold<c?`。錢不夠補滿，會有多少補多少`:'')},
   {label:`只補生命（${ch} 金）`,value:'hp',disabled:!P.restNeed(p,'hp'),note:'1 點 0.5 金'+(p.gold<ch?'，錢不夠會有多少補多少':'')},
   {label:`治傷（${tc} 金）`,value:'treat',disabled:!tc,note:tc?P.injuredCosts(p).map(({o,cost})=>`${o===p?'主角':o.uid?o.name:OFFICERS[o.id].name}${injuryOf(o.inj)?.name||'輕微擦傷'} ${cost} 金`).join('、')+'，全部治好'+(p.gold<tc?'，錢不夠時重傷會免費治到中傷，再用錢先治傷最重的':''):'沒有人受傷'},
   {label:`買止痛藥（${ITEMS.painkiller.price} 金）`,value:'pk',note:'就職要用'},
   {label:'拜師學醫',value:'medic',note:'醫生（治療）、護士（急救），不用推薦信'},
  ],{text:`「哪裡不舒服？」金錢 ${p.gold}`});
  // 補完寫花了多少、還剩多少（第 109 輪）；寵物有補到也寫（第 282 輪）；還有人受傷也寫（第 304 輪）
  if(['all','hp','treat'].includes(v)){const g0=p.gold,pn=v==='treat'?0:(p.pets||[]).filter(x=>{const t=petStats(x);return x.hp<t.maxHp||(v==='all'&&x.mp<t.maxMp);}).length,r=v==='treat'?P.treatAll(p):P.rest(p,v);if(r.ok&&pn)r.msg+=`寵物 ${pn} 隻也免費補好了。`;if(r.ok&&g0>p.gold)r.msg+=`（花了 ${g0-p.gold} 金，還剩 ${p.gold} 金`+(G.lastTrip?.who===p&&G.lastTrip.v>0?`；約是上趟出城撿到的東西（值 ${G.lastTrip.v} 金）的 ${Math.round(100*(g0-p.gold)/G.lastTrip.v)}%`:'')+'）';if(r.ok&&v!=='treat')r.msg+=restLeft(p,v);const il=r.ok?P.injuredCosts(p):[];if(il.length)r.msg+=v==='treat'?`還有 ${il.length} 人的傷沒治好（${P.treatAllCost(p)} 金）。`:`補血補不好受的傷，還有 ${il.length} 人受傷，按「治傷」（${P.treatAllCost(p)} 金）。`;return done(r);}
  if(v==='medic'){const j=await choose(`${f.name}・拜師`,MEDIC_JOBS.map(id=>({label:`${JOBS[id].mentor}（${JOBS[id].name}）`,value:id,note:teachNote(p,id)})));if(j)return mentor({id:'job_'+j,job:j,name:f.name,who:JOBS[j].mentor,art:MENTOR_ART[j]},redraw);return;}
  if(v==='pk'){if(p.gold<ITEMS.painkiller.price)return say(f,'「錢不夠喔。」');if(!P.addItem(p,'painkiller'))return say(f,'「你的道具欄滿了。」');p.gold-=ITEMS.painkiller.price;return done({msg:'「止痛藥給你。職業公會那邊有個受了傷的士兵，好像正需要。」'});}
  return;
 }
 if(f.id==='guild'){
  const v=await choose(`${f.name}`,[
   {label:'把止痛藥給受傷的士兵',value:'pk',note:'換試煉洞窟通行證'},
   {label:'問就職的事',value:'how'},
   {label:'查看聲望與稱號',value:'rep'},
   {label:'回到遊民',value:'quit',disabled:p.job==='none',note:'技能全忘、職階歸零'},
  ]);
  // 換到通行證後寫可以去哪、怪幾級，還差條件也寫（第 266 輪）
  if(v==='pk'){const r=P.givePainkiller(p);if(r.ok)r.msg+=Object.keys(PLACES).filter(id=>PLACES[id].need==='trialPass').map(id=>{const pl=PLACES[id],lk=lockReason(p,id);return `（${pl.name}：怪 Lv${pl.lv[0]}～${pl.lv[1]}${lk?`，還${lk}`:'，從大地圖進去'}）`;}).join('');return done(r);}
  if(v==='how')return talk([[ '公會書記','commonerM','想就職的話，先拿到試煉洞窟的通行證。洞窟 6 樓的試煉官看你手上拿什麼武器，就替你寫哪個職業的推薦信。'],['公會書記','commonerM','劍士、戰斧鬥士、騎士、弓箭手、忍者、格鬥士、士兵的導師都在這棟職業公會裡；魔術師、咒術師、巫師在魔法公會，杖拿推薦信去那裡。傳教士不用推薦信，去魔法公會答神父的問題就行。封印師、馴獸師在寵物小屋，也不用推薦信。'],['公會書記','commonerM',`已經有職業的人想換，就是轉職：要再拿一次推薦信、付 ${CHANGE_FEE} 金，聲望會歸零，從見習重新開始，技能等級不會掉，只是超過新職業上限的只能用到上限。`]]);
  if(v==='rep')return say({who:'公會書記',art:'commonerM'},p.job==='none'?'「遊民不會累積聲望。先就職吧。」':`「你的聲望是 ${p.rep}，稱號『${repTitle(p)}』。打怪、採集、製造都會累積聲望。」`);
  if(v==='quit'&&await ask(`回到遊民會忘掉所有技能（${p.skills.length} 個，學過的等級都不會留），職階歸零，穿不了的裝備收回道具欄。遊民不能學戰鬥技能，之後要重新就職。`,'回到遊民'))return done(P.quitJob(p));
  return;
 }
 if(f.id==='tavern')return tavern(f,redraw);
 if(f.id==='tamer')return tamer(f,redraw);
 if(f.id==='board')return board(redraw);
 if(f.id==='workshop'){
  const j=await choose('採集者公會',GATHER_JOBS.map(id=>({label:`${JOBS[id].mentor}（${JOBS[id].name}）`,value:id,note:teachNote(p,id)})),{text:'「出城砍樹、挖礦、打獵，也能過日子。採到的材料拿去道具店賣，以後還能拿來做東西。遊民也能先學採集。」'});
  if(j)return mentor({id:'job_'+j,job:j,name:'採集者公會',who:JOBS[j].mentor,art:MENTOR_ART[j]},redraw);
  return;
 }
 if(f.id==='smithy'){
  const mine=p.skills.filter(s=>SKILLS[s.id].kind==='craft');
  const j=await choose('工房',[{label:'製造',value:'craft',disabled:!mine.length,note:mine.length?mine.map(s=>`${SKILLS[s.id].name} Lv${s.lv}`).join('、'):'要先跟師傅學製造技能'},
   {label:'買師傅做好的裝備',value:'buy',note:'3、4 級的好裝備，比自己做貴'},
   ...CRAFT_JOBS.map(id=>({label:`${JOBS[id].mentor}（${JOBS[id].name}）`,value:id,note:teachNote(p,id)}))],
   {text:'「材料拿來，我這裡的爐子、木台隨你用。商店買不到的 3、4 級好裝備是工匠做的，師傅做好的成品也能直接買，不過自己採材料來做便宜得多；藥劑師做藥、廚師做菜也在這裡。不是本行的人也能學，但最多只能學到 2 級。」'});
  if(j==='craft')return workshopCraft(redraw);
  if(j==='buy')return shop(f,SHOPS.smithy,redraw);
  if(j)return mentor({id:'job_'+j,job:j,name:'工房',who:JOBS[j].mentor,art:'commonerM'},redraw);
  return;
 }
 if(f.job)return mentor(f,redraw);
 return shop(f,SHOPS[f.id],redraw);
}

// 還沒就職的人看得到這個職業拿什麼、穿什麼、本行學什麼（第 97 輪）
function jobBrief(j){const w=j.weapon?`拿${WEAPON_TYPE_NAMES[j.weapon]}`:'',a=(j.armor||[]).map(x=>({heavy:'鎧',light:'衣',robe:'袍'})[x]).join('、'),m=(j.main||[]).map(id=>SKILLS[id]?.name).filter(Boolean).join('、');
 return [w,a&&`穿${a}`,m&&`本行技能${m}`].filter(Boolean).join('，')+(w||a||m?'。':'');}
async function mentor(f,redraw){
 // 就職、轉職、晉級付了錢的寫花多少、剩多少（第 190 輪）
 // 就職、晉級後寫新能去的地方（needJob／needRank；第 265 輪）
 const locked0=PLACE_ORDER.filter(id=>lockReason(G.p,id)),opened=()=>(o=>o.length?`現在可以去${o.join('、')}了。`:'')(locked0.filter(id=>!lockReason(G.p,id)).map(id=>PLACES[id].name));
 const p=G.p,j=JOBS[f.job],mine=p.job===f.job,g0=p.gold,done=r=>{save();redraw();if(r?.msg)return say(f,r.msg+(p.gold<g0?`（花了 ${g0-p.gold} 金，剩 ${p.gold} 金）`:'')+(r.ok?opened():''));};
 const teach=Object.entries(SKILLS).filter(([,s])=>s.teacher===f.job);
 const opts=[];
 if(!mine)opts.push({label:p.job==='none'?`就職成為${j.ranks[0]}`:`轉職為${j.ranks[0]}（${CHANGE_FEE} 金）`,value:'join',note:j.gather||j.free?'不用推薦信':j.quiz?'要先答對問題':`要${ITEMS[j.letter]?.name||'推薦信'}`});
 if(j.quiz&&!mine)opts.push({label:'回答神父的問題',value:'quiz',disabled:!!p.flags.quizPassed});
 if(teach.length)opts.push({label:'學技能',value:'learn'});
 if(mine){const c=P.promoteCheck(p),miss=c.rows.filter(r=>!r[1]),wp=P.weaponOf(p),wcap=wp?[gearCap(p.job,p.rank,wp)||0,gearCap(p.job,p.rank+1,wp)||0]:null; // 選單上就看得到晉級還差什麼（第 102 輪）；條件達到時寫晉級後哪些技能上限提高（第 377 輪）、手上這類武器能拿到幾級（第 378 輪）
  opts.push({label:c.rows.length?`晉級為${c.name}`:'晉級',value:'promote',note:!c.rows.length?c.msg:c.ok?'條件都達到了'+(u=>u.length?`，晉級後技能上限：${u.join('、')}`:'')(p.skills.map(s=>[s.id,P.capOf(p,s.id),skillCap(p.job,p.rank+1,s.id)||0]).filter(([,a,b])=>b>a).map(([id,a,b])=>`${SKILLS[id].name} ${a}→${b}`))+(wcap&&wcap[1]>wcap[0]?`；${WEAPON_TYPE_NAMES[wp.type]||'武器'}可以拿到 ${wcap[0]}→${wcap[1]} 級`:'')+(n=>n?`；商店街會多 ${n} 件買得起、比身上好的裝備`:'')(shopAfter(p).length):`還差：${miss.map(([n,,now])=>`${n}（${now}）`).join('、')}`});}
 opts.push({label:'聊聊',value:'chat'});
 const v=await choose(`${j.hall}・${j.mentor}`,opts,{text:mine?`「${P.jobTitle(p)}，修行得怎麼樣？」`:`「這裡是${j.hall}，教的是${j.name}的本事。」${jobBrief(j)}`});
 if(v==='join'){
  const c=P.canTakeJob(p,f.job);if(!c.ok)return say(f,c.msg);
  if(p.job!=='none'){ // 先在副本上試轉一次，把會被限制的技能、會收回道具欄的裝備寫出來（第 101 輪）
   const q=JSON.parse(JSON.stringify(p));P.takeJob(q,f.job);
   const capped=q.skills.filter(s=>s.lv>P.capOf(q,s.id)).map(s=>{const c=P.capOf(q,s.id);return `${SKILLS[s.id].name} Lv${s.lv}→${c?`只能用到 Lv${c}`:'用不了'}`;}),
    off=SLOTS.filter(k=>p.equip[k]&&!q.equip[k]).map(k=>ITEMS[p.equip[k]].name);
   if(!await ask(`轉職要 ${CHANGE_FEE} 金，${P.jobTitle(p)}變成${j.ranks[0]}、聲望 ${p.rep} 歸零。技能等級不會掉${capped.length?`，但這些會被限制：${capped.join('、')}`:''}。${off.length?`穿不了的${off.join('、')}會收回道具欄。`:''}`,'轉職'))return;
  }
  return done(P.takeJob(p,f.job));
 }
 if(v==='quiz'){
  const ans=[];
  for(const [q,choices] of P.QUIZ){const a=await choose('神父的問題',choices.map((c,i)=>({label:c,value:i})),{text:q});if(a==null)return;ans.push(a);}
  return done(P.answerQuiz(p,ans));
 }
 if(v==='learn'){
  // 現在學得了的排前面，職業學不了的反灰（第 103 輪）；學得起的寫學完剩多少錢（第 185 輪）；寫 Lv1 耗魔（第 280 輪）；學過的寫還差多少熟練度升級（第 305 輪）；到上限的寫晉級後可練到幾級（第 376 輪）
  const rank=([id])=>P.skillOf(p,id)?2:P.capOf(p,id)?0:1;
  const id=await choose('學技能',[...teach].sort((a,b)=>rank(a)-rank(b)).map(([id,s])=>{const have=P.skillOf(p,id),cap=P.capOf(p,id);
   return {label:`${s.name}　${s.price} 金`,value:id,disabled:!!have||!cap,note:have?`已學會（Lv${have.lv}${SKILL_EXP[have.lv]&&have.lv<cap?`，還差 ${SKILL_EXP[have.lv]-have.exp} 熟練度升 Lv${have.lv+1}`:!cap?'，這職業用不了':have.lv>=cap?'，到上限了'+(n=>n>cap?`，晉級後可練到 Lv${n}`:'')(skillCap(p.job,p.rank+1,id)||0):''}）`:`${s.desc(1)}${typeof s.mp==='function'&&s.mp(1)>0?`Lv1 耗魔 ${s.mp(1)}（你現在 ${p.mp}）`:''}${cap?`（你的上限 ${cap} 級）`:'（現在的職業學不了）'}${!cap?'':p.gold<s.price?`　還差 ${s.price-p.gold} 金`:`　學完剩 ${p.gold-s.price} 金`}`};}),{text:`金錢 ${p.gold}。技能欄 ${p.skills.length}/${SKILL_SLOTS}${p.skills.length>=SKILL_SLOTS?'（滿了，先到狀態→技能忘掉一招）':''}。`}); // 錢不夠、欄滿先寫出來（第 79 輪）
  if(id)return done(P.learnSkill(p,id));
  return;
 }
 if(v==='promote'){
  const c=P.promoteCheck(p);
  if(!c.rows.length)return say(f,c.msg);
  const go2=await choose('晉級',[{label:`晉級為${c.name}`,value:'ok',disabled:!c.ok}],{text:h('div',{},...c.rows.map(([n,ok,now])=>h('div',{class:ok?'green':'red'},`${ok?'✓':'✗'} ${n}（${now}）`)),
   // 晉級後學過的技能上限變多少（第 286 輪）
   (u=>u.length?h('div',{class:'small muted'},`晉級後上限：${u.join('、')}`):null)(p.skills.map(s=>[s.id,P.capOf(p,s.id),skillCap(p.job,p.rank+1,s.id)]).filter(([,a,b])=>b>a).map(([id,a,b])=>`${SKILLS[id].name} ${a}→${b}`)))});
  // 晉級成功的訊息也寫哪些技能上限變了（第 287 輪）、手上這類武器能拿到幾級（第 379 輪）
  if(go2){const c0=Object.fromEntries(p.skills.map(s=>[s.id,P.capOf(p,s.id)])),wp=P.weaponOf(p),w0=wp?gearCap(p.job,p.rank,wp)||0:0,b0=new Set(shopBuy(p)),r=P.promote(p),up=r.ok?p.skills.filter(s=>P.capOf(p,s.id)>c0[s.id]).map(s=>`${SKILLS[s.id].name} ${c0[s.id]}→${P.capOf(p,s.id)}`):[];if(up.length)r.msg+=`技能上限提高了：${up.join('、')}。`;if(r.ok&&wp&&(gearCap(p.job,p.rank,wp)||0)>w0)r.msg+=`${WEAPON_TYPE_NAMES[wp.type]||'武器'}現在可以拿到 ${gearCap(p.job,p.rank,wp)} 級（原本 ${w0} 級）。`;const nb=r.ok?shopBuy(p).filter(x=>!b0.has(x)):[];if(nb.length)r.msg+=`商店街多了 ${nb.length} 件買得起、比身上好的裝備：${nb.slice(0,3).map(x=>ITEMS[x].name).join('、')}${nb.length>3?'…':''}。`;return done(r);}
  return;
 }
 if(v==='chat')return say(f,CHAT[f.job]||(j.craft?`「${j.name}靠${SKILLS[j.main[0]].name}吃飯。技能等級越高，做得出越好的裝備；材料去野外採，或跟採集的人買。」`:'「好好修行。」'));
}
const CHAT={
 sword:'「劍士什麼都能打。連擊、乾坤一擲、迅速果斷，都是劍士的看家本領。」',
 axe:'「拿斧頭的人最容易打出必殺！諸刃雖然傷身，威力可是一流。」',
 spear:'「拿槍的人反擊最多。敵人越打你，你還手越多。」',
 bow:'「弓箭手站在後面放箭，近身的反擊打不到你。亂射能一口氣射好幾支。」',
 mage:'「魔法看的是精神與魔攻。屬性相剋的話，傷害能差上三成。」',
 lumber:'「伐木要在有樹的地方，芙蕾雅、盜賊的巢穴、樹精之森都行。伐木等級越高，砍得到越好的木材。」',
 miner:'「試煉洞窟裡有銅礦、鐵礦，運氣好還有銀礦。挖礦很耗力氣，魔力用光就挖不動了。」',
 hunter:'「芙蕾雅有獸肉、獸皮。樹精之森有鹿角、貂皮，不過那裡的魔物很兇。」',
 fighter:'「格鬥士不拿武器，靠的是一雙拳頭。氣功彈能打好幾個人，崩擊連防禦都擋不住；受了傷就用明鏡止水。」',
 guard:'「士兵不求殺得多，只求一個都不倒。護衛替同伴擋攻擊，聖盾讓敵人打不動你。」',
 assassin:'「忍者要快、要準。暗殺對頭目沒用，但對血少的魔物很靈；毒擊讓對方慢慢流血。」',
 wizard:'「巫師不求速勝。吸血魔法奪取生命補自己，恢復魔法讓同伴撐過難關。」',
 sealer:'「魔物也能變成夥伴。用封印比空手捕捉容易得多，頭目卻是怎樣都封不了的。」',
 beastmaster:'「寵物跟人一樣，要有人帶。寵物強化一下，牠就拚了命地打。」',
 doctor:'「受了傷，補血是補不回來的。醫生的治療，能在城外替同伴把傷治好，省下回醫院的路。」',
 nurse:'「護士隨隊出發，急救不必花大錢也能止血。技能等級越高，一次補得越多。」',
 sorcerer:'「咒術不傷人，卻能讓人睡、讓人亂、讓人忘。頭目心志堅定，比較難得手。中了石化或昏睡的隊友，要靠傳教士的潔淨魔法。」',
 priest:'「補血魔法的回復量看對象的回復力。傳教士晉級看的是補血魔法的等級，不是人的等級。」',
};

// 酒吧：招募或請傭兵離隊（原作的組隊，單機版由傭兵補滿五人）
async function tavern(f,redraw){
 const p=G.p;
 const v=await choose('酒吧・招募傭兵',OFFICER_ORDER.filter(id=>(OFFICERS[id].town||'luoyang')===p.place||p.party.includes(id)).map(id=>{const d=OFFICERS[id],o=p.officers[id],inParty=p.party.includes(id),c=P.canRecruit(p,id);
  return {label:`${d.name}　${JOBS[d.job].name}${o?` Lv${o.lv}`:''}　${inParty?'隊伍中':o?'在酒吧等你':d.fee?`${d.fee} 金`:'免費'}`,value:id,note:[`${d.front?'站前排':'站後排'}，會${d.skills.map(k=>SKILLS[k].name).join('、')}`+(d.later||[]).filter(([,lv])=>(o?.lv||0)<lv).map(([k,lv])=>`，Lv${lv} 學會${SKILLS[k].name}`).join(''),o?(p.lv-o.lv>=3?`比你低 ${p.lv-o.lv} 級`:''):`加入時 Lv${Math.max(1,p.lv-1)}`,o?(t=>`生命 ${o.hp}/${t.maxHp}、魔力 ${o.mp}/${t.maxMp}${injuryOf(o.inj)?`、${injuryOf(o.inj).name}`:''}`)(officerStats(id,o.lv)):'',o&&o.lv<MAX_LEVEL?`還差 ${expFor(o.lv+1)-o.exp} 經驗升 Lv${o.lv+1}`:'',o?.wins?`一起打贏 ${o.wins} 場`:'',!inParty&&o?.at!=null?(k=>k>0?`${k} 場前一起出戰過`:'剛一起出戰過')((p.rec?.win||0)+(p.rec?.lose||0)+(p.rec?.run||0)-o.at):'',inParty?'點了離隊':c.ok?(!o&&d.fee?`雇完剩 ${p.gold-d.fee} 金`:''):c.msg].filter(Boolean).join('。')};}), // 寫出站位和技能，挑傭兵看得出誰補血誰打（第 77 輪）；雇得起的寫雇完剩多少（第 296 輪）；雇過的寫還差多少經驗升級（第 308 輪）；不在隊上的寫幾場前一起出戰過（第 385 輪）
  {text:`隊伍 ${p.party.length+1}/${PARTY_MAX+1} 人。傭兵會自己判斷行動，經驗照各自的等級算。會用魔法的傭兵回城補魔力比較花錢。金錢 ${p.gold}`});
 if(!v)return;const d=OFFICERS[v];
 if(p.party.includes(v)){if(await ask(`請${d.name}離隊？他會留在酒吧，等級不會掉。`,'離隊')){const r=P.dismiss(p,v);save();redraw();toast(r.msg+(r.ok?partyN(p):''));}return;}
 const r=P.canRecruit(p,v);if(!r.ok)return talk([[d.name,d.art,r.msg]]);
 if(!p.officers[v])await talk([[d.name,d.art,d.intro]]);
 // 付了錢的寫花多少、剩多少（第 187 輪）
 const g0=p.gold,res=P.recruit(p,v);save();redraw();toast(res.msg+(p.gold<g0?`花了 ${g0-p.gold} 金，剩 ${p.gold} 金。`:'')+(res.ok?partyN(p):''));
}

// 招募、離隊後寫隊伍現在幾人（第 233 輪）
const partyN=p=>`隊伍現在 ${p.party.length+1}/${PARTY_MAX+1} 人。`;
// 能穿、而且這格空著或比身上的好：買／做好直接穿（第 99、100 輪）
const better=(p,id)=>{const it=ITEMS[id];if(!it.slot||!P.canEquip(p,id).ok)return false;const cur=p.equip[it.slot],k=it.slot==='weapon'?'atk':'def';return !cur||(it[k]||0)>(ITEMS[cur][k]||0);};
async function shop(f,s,redraw){
 const p=G.p;
 const v=await choose(`${s.name}・${s.keeper}`,[{label:'買',value:'buy'},{label:'賣',value:'sell'}],{text:`「歡迎光臨。」金錢 ${p.gold}`});
 if(v==='buy'){
  // 自己職業不能用的裝備收起來，點了才展開（武器店清單太長，手機要一直捲）
  // 能穿的照部位、等級排（工房師傅賣五十多件，混在一起很難找，第 60 輪）
  const ord=id=>ITEMS[id].slot?SLOTS.indexOf(ITEMS[id].slot)*10+ITEMS[id].lv:-1;
  const can=id=>!ITEMS[id].slot||P.canEquip(p,id).ok,mine=s.stock.filter(can).sort((a,b)=>ord(a)-ord(b)),other=s.stock.filter(id=>!can(id));let more=false;
  const row=id=>{const it=ITEMS[id],ok=it.slot?P.canEquip(p,id):{ok:true};
   // 藥水寫每點幾金，跟醫院比（帶出城才划算；第 368 輪）
   return h('div',{class:'row',style:ok.ok?null:{opacity:.55}},h('span',{class:'grow'},it.name,!it.slot&&P.countItem(p,id)?h('span',{class:'small muted'},`（身上 ${P.countItem(p,id)} 個）`):null,h('div',{class:'small muted'},itemLine(id),!it.slot&&(it.hp||it.mp)?`（每點 ${+(it.price/(it.hp||it.mp)).toFixed(2)} 金，醫院${it.hp?'補血':'補魔'}每點 ${it.hp?P.HP_PRICE:P.MP_PRICE} 金）`:'',it.slot&&!ok.ok?`（${ok.msg}）`:'',ok.ok?vsWorn(p,id):null,hpNeed(p,it)),ok.ok&&p.gold<it.price?h('div',{class:'small red'},`還差 ${it.price-p.gold} 金`):null),h('span',{class:'gold'},it.price),
    h('div',{class:'col',style:{gap:'4px'}},h('button',{disabled:p.gold<it.price,onclick:()=>buy(id)},'買'),
     // 藥一次買 5 瓶（錢不夠就買得起的數量；第 111 輪）；名字旁寫身上已經有幾個（第 149 輪）
     it.kind==='use'&&(n=>n>1?h('button',{onclick:()=>buy(id,false,n)},`買 ${n} 個`):null)(Math.min(5,Math.floor(p.gold/it.price))),
     (n=>n>1&&n!==Math.min(5,Math.floor(p.gold/it.price))&&p.gold>=n*it.price?h('button',{onclick:()=>buy(id,false,n)},`補足 ${n} 個`):null)(fillN(p,id)),
     // 買了直接穿上，不用再開狀態→裝備（第 99 輪）；買完的提示寫剩多少錢（第 186 輪）
     it.slot&&ok.ok&&better(p,id)?h('button',{disabled:p.gold<it.price,onclick:()=>buy(id,true)},'買來穿'):null));};
  // 買藥後寫補全隊還要幾個、或已經夠了（第 230 輪）
  const potLeft=id=>{if(!teamGap(p,ITEMS[id]))return '';const k=fillN(p,id);return k?`。要補滿全隊還差 ${k} 個`:'。身上的夠補滿全隊了';};
  const buy=(id,wear,n=1)=>{const it=ITEMS[id];if(!P.addItem(p,id,n)){toast('道具欄滿了');return;}p.gold-=it.price*n;const r=wear?P.equip(p,id):null;save();redraw();refresh();toast((r?.ok?`買了${it.name}，穿上了`:`買了${it.name}${n>1?` ${n} 個，身上共 ${P.countItem(p,id)} 個`:''}`)+`，剩 ${p.gold} 金`+potLeft(id));};
  let refresh;
  modal(`${s.name}・買`,(r)=>(refresh=r,h('div',{class:'col'},h('div',{class:'gold'},`金錢 ${p.gold}　道具欄 ${p.bag.length}/${P.BAG_SIZE}`),...mine.map(row),
   other.length?h('button',{onclick:()=>{more=!more;refresh();}},more?'收起其他職業的裝備':`其他職業的裝備（${other.length} 件）`):null,...(more?other.map(row):[]))));
 }else if(v==='sell'){
  // 魔石是主要收入：一鍵全賣（第 80 輪）；按鈕寫賣完後共有多少錢、全賣寫總價（第 182 輪）；寫道具欄、空出幾格（第 288 輪）
  const gems=()=>p.bag.filter(x=>ITEMS[x.id].kind==='crystal'),gemGold=()=>gems().reduce((a,x)=>a+sellPrice(x.id)*x.n,0);
  const mats=()=>p.bag.filter(x=>ITEMS[x.id].kind==='material'),matGold=()=>mats().reduce((a,x)=>a+sellPrice(x.id)*x.n,0);
  modal(`${s.name}・賣`,(refresh)=>h('div',{class:'col'},h('div',{class:'gold'},`金錢 ${p.gold}　道具欄 ${p.bag.length}/${P.BAG_SIZE}`),
   gems().length?h('button',{class:'primary',onclick:()=>{const g=gemGold();for(const x of gems())P.removeItem(p,x.id,x.n);p.gold+=g;save();redraw();refresh();toast(`魔石全部賣掉，得到 ${g} 金。`);}},`魔石全部賣掉（${gemGold()} 金 → 共 ${p.gold+gemGold()}，空出 ${gems().length} 格）`):null,
   // 比身上差的同類裝備也能一鍵賣，先問一聲（第 204 輪）
   // 採集系靠賣材料過活：材料也能一鍵賣，先問一聲（工房做東西要用；第 108 輪）
   mats().length?h('button',{onclick:async()=>{const g=matGold(),names=mats().map(x=>`${ITEMS[x.id].name}×${x.n}`).join('、');if(!await ask(`把 ${names} 全部賣掉，得到 ${g} 金？材料也能拿去工房做東西。`,'全部賣掉'))return;for(const x of mats())P.removeItem(p,x.id,x.n);p.gold+=g;save();redraw();refresh();toast(`材料全部賣掉，得到 ${g} 金。`);}},`材料全部賣掉（${matGold()} 金 → 共 ${p.gold+matGold()}，空出 ${mats().length} 格）`):null,(w=>w.length?h('button',{onclick:async()=>{const ws=P.worseGear(p),g=ws.reduce((a,x)=>a+sellPrice(x.id)*x.n,0);if(!await ask(`把比身上差的 ${ws.map(x=>ITEMS[x.id].name+(x.n>1?`×${x.n}`:'')).join('、')} 賣掉，得到 ${g} 金？`,'賣掉'))return;for(const x of ws)P.removeItem(p,x.id,x.n);p.gold+=g;save();redraw();refresh();toast(`賣掉了，得到 ${g} 金。`);}},`賣掉比身上差的裝備（${w.length} 種，${w.reduce((a,x)=>a+sellPrice(x.id)*x.n,0)} 金）`):null)(P.worseGear(p)),...sellOrder(p.bag.filter(x=>ITEMS[x.id].kind!=='key')).map(x=>
   h('div',{class:'row'},h('span',{class:'grow'},ITEMS[x.id].name,x.n>1?` ×${x.n}`:'',ITEMS[x.id].slot?h('div',{class:'small muted'},itemLine(x.id),P.canEquip(p,x.id).ok?vsWorn(p,x.id):'　穿不了'):null),h('span',{class:'gold'},sellPrice(x.id)),
    h('button',{onclick:()=>{P.removeItem(p,x.id);p.gold+=sellPrice(x.id);save();redraw();refresh();}},'賣'),
    x.n>1?h('button',{onclick:()=>{const n=x.n;P.removeItem(p,x.id,n);p.gold+=sellPrice(x.id)*n;save();redraw();refresh();}},`全賣 ${sellPrice(x.id)*x.n}`):null))));
 }
}

// 材料從哪裡來：哪些野外能用哪個採集技能採到、技能要幾級
function matFrom(m){
 const by={};for(const pl of Object.values(PLACES))for(const [sk,l] of Object.entries(pl.gather||{}))if(l.includes(m))(by[sk]||=[]).push(pl.name);
 return Object.entries(by).map(([sk,ns])=>`${SKILLS[sk].name} ${ITEMS[m].tier||1} 級：${ns.join('、')}`).join('；');
}
// 製造：列出會的製造技能能做的裝備（到技能上限為止），材料不夠的反灰
function workshopCraft(redraw){
 const p=G.p;
 modal('製造',(refresh)=>{
  // 做一個的提示也寫魔力剩多少（做好幾個的本來就有；第 191 輪）
  // 做完寫製造技能離下一級還差多少、做這個約再幾個（第 229 輪）
  const craftLeft=(p,id)=>{const rc=RECIPES[id],s=p.skills.find(x=>x.id===rc.skill),next=SKILL_EXP[s?.lv];if(!s||!next||s.lv>=P.capOf(p,rc.skill))return '';return `${SKILLS[rc.skill].name}還差 ${next-s.exp} 經驗升 Lv${s.lv+1}，做這個約再 ${Math.ceil((next-s.exp)/CRAFT_EXP(rc.lv))} 個。`;};
  const make=(id,wear)=>{const pc=P.promoteCheck(p).ok,res=P.craft(p,id),r=res.ok&&wear?P.equip(p,id):null;save();redraw();refresh();toast(res.msg+(r?.ok?'穿上了。':res.ok?`魔力剩 ${p.mp}。`:'')+(res.ok?craftLeft(p,id):'')+P.promoteNote(p,pc),pc?2000:3500);};
  // 一次做好幾個：材料、魔力、道具欄夠做幾個就做幾個，最多 20（第 110 輪）
  const howMany=id=>{const q=structuredClone(p);let n=0;while(n<20&&P.craft(q,id).ok)n++;return n;};
  const makeN=(id,n)=>{const pc=P.promoteCheck(p).ok;let k=0,up=0;for(;k<n;k++){const r=P.craft(p,id);if(!r.ok)break;up=r.up||up;}save();redraw();refresh();
   toast(`做出了 ${k} 個${ITEMS[id].name}！`+(up?`${SKILLS[RECIPES[id].skill].name}升到 ${up} 級！`:'')+`魔力剩 ${p.mp}。`+P.promoteNote(p,pc),3500);};
  const mine=p.skills.filter(s=>SKILLS[s.id].kind==='craft');
  const rows=Object.entries(RECIPES).filter(([,r])=>mine.some(s=>s.id===r.skill)&&r.lv<=Math.max(P.capOf(p,r.skill),1)),own=id=>JOBS[p.job].main.includes(id)?0:1; // 本行的製造技能排前面（第 74 輪）
  rows.sort((a,b)=>own(a[1].skill)-own(b[1].skill)||a[1].skill.localeCompare(b[1].skill)||a[1].lv-b[1].lv);
  // 可以只看材料魔力都夠、做得出來的（第 177 輪），記在存檔（第 178 輪）
  const craftOnlyOk=!!p.settings.craftOnlyOk,okN=rows.filter(([id])=>P.canCraft(p,id).ok).length,shown=craftOnlyOk?rows.filter(([id])=>P.canCraft(p,id).ok):rows;
  // 做一個拿多少技能經驗（技能到上限就不寫；第 218 輪）
  const expTag=r=>{const k=p.skills.find(x=>x.id===r.skill);return k&&k.lv<P.capOf(p,r.skill)?`　技能經驗 +${CRAFT_EXP(r.lv)}`:'';};
  return h('div',{class:'col'},h('div',{class:'row'},h('span',{class:'gold grow'},`魔力 ${p.mp}　道具欄 ${p.bag.length}/${P.BAG_SIZE}`),h('button',{class:'small'+(craftOnlyOk?' on':''),onclick:()=>{p.settings.craftOnlyOk=!craftOnlyOk;save();refresh();}},`只看做得出來的（${okN}）`)),craftOnlyOk&&!okN?h('div',{class:'small muted'},'現在沒有做得出來的，材料或魔力不夠。'):null,...shown.map(([id,r])=>{const c=P.canCraft(p,id);
   return h('div',{class:'row',style:c.ok?null:{opacity:.6}},h('span',{class:'grow'},`${ITEMS[id].name}（${r.lv} 級${SKILLS[r.skill].name}）`,
    h('div',{class:'small muted'},itemLine(id),ITEMS[id].slot&&P.canEquip(p,id).ok?vsWorn(p,id):null,hpNeed(p,ITEMS[id]),!ITEMS[id].slot&&P.countItem(p,id)?`（身上 ${P.countItem(p,id)} 個）`:''),h('div',{class:'small'},...r.mats.map(([m,n])=>h('span',{class:P.countItem(p,m)>=n?'green':'red'},`${ITEMS[m].name} ${P.countItem(p,m)}/${n}　`)),`魔力 ${P.craftMp(p,id)}`,expTag(r),(mv=>`・材料賣店值 ${mv} 金，成品賣 ${sellPrice(id)} 金`)(r.mats.reduce((t,[m,n])=>t+sellPrice(m)*n,0))),
    // 缺的材料寫哪裡採得到（借 status.mjs whereGather；第 402 輪）
    (w=>w.length?h('div',{class:'small muted'},'缺的'+w.join('；')):null)(r.mats.filter(([m,n])=>P.countItem(p,m)<n).map(([m])=>(g=>g?`${ITEMS[m].name}在${g.trim()}`:'')(whereGather(m))).filter(Boolean)),
    // 材料拿去賣值多少、成品賣多少，看做了划不划算（第 367 輪）
    !c.ok&&!c.msg.startsWith('材料')?h('div',{class:'small red'},c.msg):null, // 技能等級、魔力不夠也寫出來，不然反灰看不出為什麼（第 73 輪）
    ...r.mats.filter(([m,n])=>P.countItem(p,m)<n).map(([m])=>matFrom(m)&&h('div',{class:'small muted'},`${ITEMS[m].name}：${matFrom(m)}`))),
    h('div',{class:'col',style:{gap:'4px'}},h('button',{disabled:!c.ok,onclick:()=>make(id)},'做'),(n=>n>1?h('button',{onclick:()=>makeN(id,n)},`做 ${n} 個`):null)(c.ok?howMany(id):0),better(p,id)?h('button',{disabled:!c.ok,onclick:()=>make(id,true)},'做來穿'):null));}));
 });
}

// 寵物小屋：寵物花錢學技能、忘記學來的技能（選寵物時標哪隻有技能能升級，第 141 輪；也寫出戰中、現在的生命魔力，第 183 輪）
async function tamer(f,redraw){
 const p=G.p;
 if(!p.pets.length)return say(f,'「你還沒有寵物。戰鬥中用「捕捉」抓一隻，帶來我教牠本事。」');
 // 選寵物時寫離下一級還差多少經驗（第 306 輪）；現在學技能是幾級、幾級起學得更高（第 369 輪）；一起打贏幾場（第 374 輪）；沒出戰的寫幾場前出戰過（第 386 輪）
 const uid=await choose('寵物小屋・選寵物',p.pets.map(x=>({label:`${x.name} Lv${x.lv}${x.uid===p.petOut?'（出戰中）':''}${x.lv<MAX_LEVEL?`　還差 ${expFor(x.lv+1)-x.exp} 經驗升級`:''}`,value:x.uid,note:(st=>`生命 ${x.hp}/${st.maxHp}　魔力 ${x.mp}/${st.maxMp}　`)(petStats(x))+(x.wins?`一起打贏 ${x.wins} 場　`:'')+(x.uid!==p.petOut&&x.at!=null?(k=>k>0?`${k} 場前出戰過　`:'剛出戰過　')((p.rec?.win||0)+(p.rec?.lose||0)+(p.rec?.run||0)-x.at):'')+`技能 ${petSkills(x).length}/${PET_SLOTS}：${petSkills(x).map(s=>SKILLS[s.id].name).join('、')||'無'}`+((x.learned||[]).some(s=>s.lv<petLearnLv(x))?`　有技能可以升到 Lv${petLearnLv(x)}`:'')+(L=>`　現在學是 Lv${L}`+(L<5?`，${L*10} 級起學 Lv${L+1}`:'（最高）'))(petLearnLv(x))})),{text:`「學到的技能等級看寵物現在的等級，學了就不會再變；等級越高學費越貴。」金錢 ${p.gold}`});
 if(!uid)return;const x=p.pets.find(q=>q.uid===uid),have=petSkills(x);
 const v=await choose(`${x.name}・學技能（Lv${petLearnLv(x)}）`,[
  // 按不下去的寫原因：會了、欄滿、差多少錢；學得了的排前面（第 104 輪）
  // 照攻擊、精神哪個高標「適合」並排前面（第 106 輪）；寫耗魔、魔力滿時夠放幾次（第 281 輪）
  ...(st=>Object.keys(PET_SKILL_SHOP).map(id=>[id,petLearnPrice(x,id)]).map(([id,price])=>{const known=have.some(s=>s.id===id),full=have.length>=PET_SLOTS,poor=p.gold<price,fit=(SKILLS[id].kind==='phys')===(st.atk>=st.spr);
   return {label:`${SKILLS[id].name}　${price} 金${fit&&!known?'　適合牠':''}`,value:'learn:'+id,disabled:known||full||poor,why:(known?4:full||poor?2:0)+(fit?0:1),note:known?'已經會了':SKILLS[id].desc(petLearnLv(x))+(c=>c>0?`耗魔 ${c}（魔力滿時夠放 ${Math.floor(st.maxMp/c)} 次）`:'')(typeof SKILLS[id].mp==='function'?SKILLS[id].mp(petLearnLv(x)):0)+(full?'　技能欄滿了，先忘一招':poor?`　還差 ${price-p.gold} 金`:`　學完剩 ${p.gold-price} 金`)};}).sort((a,b)=>a.why-b.why))(petStats(x)),
  // 學過的比現在教得到的低：直接升級（第 139 輪）；學得起的寫學完剩多少錢（第 184 輪）
  ...(x.learned||[]).filter(s=>s.lv<petLearnLv(x)).map(s=>(price=>({label:`${SKILLS[s.id].name}升到 Lv${petLearnLv(x)}　${price} 金`,value:'relearn:'+s.id,disabled:p.gold<price,note:`現在 Lv${s.lv}`+(p.gold<price?`　還差 ${price-p.gold} 金`:`　學完剩 ${p.gold-price} 金`)}))(petLearnPrice(x,s.id))),
  ...(x.learned||[]).map(s=>({label:`忘記${SKILLS[s.id].name}`,value:'forget:'+s.id,note:'空出技能欄'}))],{text:(st=>`技能欄 ${have.length}/${PET_SLOTS}。金錢 ${p.gold}。${x.name}：攻擊 ${st.atk}、精神 ${st.spr}、魔力 ${st.maxMp}。攻擊高的學物理招，精神、魔力高的學魔法。現在學是 Lv${petLearnLv(x)}${petLearnLv(x)<5?`，升到 ${petLearnLv(x)*10} 級學 Lv${petLearnLv(x)+1}`:''}。`)(petStats(x))}); // 寵物適合學什麼（第 76 輪）；現在學幾級、幾級後學更高（第 307 輪）
 if(!v)return;const [op,id]=v.split(':');
 // 付了學費的提示寫花多少、剩多少（第 192 輪）
 const g0=p.gold,r=op==='learn'?P.petLearn(p,uid,id):op==='relearn'?P.petRelearn(p,uid,id):P.petForget(p,uid,id);save();redraw();toast(r.msg+(p.gold<g0?`花了 ${g0-p.gold} 金，剩 ${p.gold} 金。`:''));
}

// 賣東西清單照種類排：魔石、材料、藥、武器、防具，同種照道具表順序（背包順序不動；第 148 輪）
const SELL_ORD=['crystal','material','use','weapon','armor'],ITEM_IDX=Object.keys(ITEMS);
const sellOrder=list=>[...list].sort((a,b)=>{const r=x=>{const k=SELL_ORD.indexOf(ITEMS[x.id].kind);return (k<0?9:k)*1e4+ITEM_IDX.indexOf(x.id);};return r(a)-r(b);});
// 佈告欄：這座城的支線任務
async function board(redraw){
 // 可以回報的排最前，再來進行中、可以接、等級不夠，做完的最後（第 180 輪）
 const p=G.p,rk=id=>{const s=P.questOf(p,id);return !s?(p.lv<QUESTS[id].minLv?3:2):s.state==='done'?4:P.questProgress(p,id)>=QUESTS[id].need.n?0:1;},list=QUEST_ORDER.filter(id=>QUESTS[id].town===p.place).sort((a,b)=>rk(a)-rk(b));
 const status=id=>{const q=QUESTS[id],s=P.questOf(p,id),n=P.questProgress(p,id);
  const pay=`報酬 ${q.reward.gold} 金${q.reward.item?`＋${ITEMS[q.reward.item[0]].name}`:''}、經驗 ${q.reward.exp}${p.lv<MAX_LEVEL?`（這級的 ${Math.round(100*q.reward.exp/(expFor(p.lv+1)-expFor(p.lv)))}%）`:''}`+(q.need.item?`（交出的${ITEMS[q.need.item].name}拿去賣只值 ${sellPrice(q.need.item)*q.need.n} 金）`:'');
  // 接之前看得到報酬（第 86 輪）；經驗寫等於這級要的幾成（第 294 輪）；道具委託寫交出去的東西賣店值多少（第 365 輪）
  if(!s)return (p.lv<q.minLv?`要 ${q.minLv} 級（還差 ${q.minLv-p.lv} 級）`:'可以接')+(q.need.item&&P.countItem(p,q.need.item)?`・身上已有 ${Math.min(P.countItem(p,q.need.item),q.need.n)}/${q.need.n}`:'')+`・${pay}`+where(q);if(s.state==='done')return '已完成';return n>=q.need.n?`可以回報！・${pay}`:`進行中 ${n}/${q.need.n}・${pay}`+where(q);};
 // 進行中、可以回報的也寫報酬，上面一行寫各有幾個（第 219 輪）；還沒接的道具委託寫身上已有幾個（第 295 輪）
 // 委託寫去哪裡找（第 112 輪；第 179 輪：接之前也寫、洞窟每層和頭目都算）；地方後面寫怪的等級（第 293 輪）
 // 打怪委託寫那隻怪在那裡（或最多的那層）遇到的怪裡占幾成（第 335 輪）
 const share=(pl,k)=>Math.max(0,...[pl.mons||[],...Array.from({length:pl.floors||1},(_,i)=>pl.floorMons?.(i+1)||[])].map(l=>{const t=l.reduce((a,m)=>a+m[1],0);return t?Math.round(100*l.filter(m=>m[0]===k).reduce((a,m)=>a+m[1],0)/t):0;}));
 const where=q=>{if(q.need.kill){const ns=Object.values(PLACES).filter(pl=>[...(pl.mons||[]),...Array.from({length:pl.floors||1},(_,i)=>pl.floorMons?.(i+1)||[]).flat(),...(pl.boss?.group||[])].some(m=>m[0]===q.need.kill)).map(pl=>pl.name+(pl.lv?`（Lv${pl.lv[0]}～${pl.lv[1]}${(c=>c?`，占 ${c}%`:'，頭目隊裡')(share(pl,q.need.kill))}）`:''));return ns.length?`・在${ns.join('、')}`:'';}const m=matFrom(q.need.item);return m?`・${m}`:'';};
 const id=await choose('佈告欄',list.map(id=>({label:`${QUESTS[id].name}（${QUESTS[id].giver}）`,value:id,disabled:P.questOf(p,id)?.state==='done',note:status(id)})),{text:'城裡居民的委託。完成後回來找委託人領報酬。'+(c=>c?`（${c}）`:'')([[0,'可以回報'],[1,'進行中'],[2,'可以接']].map(([k,n])=>[n,list.filter(x=>rk(x)===k).length]).filter(x=>x[1]).map(([n,c])=>`${n} ${c}`).join('、'))});
 if(!id)return;const q=QUESTS[id],who={who:q.giver,art:q.art},s=P.questOf(p,id);
 // 接下時也寫去哪裡找（第 194 輪）
 if(!s){await say(who,q.text);const r=P.acceptQuest(p,id);save();redraw();return r.ok?toast(r.msg+(w=>w?`（${w.slice(1)}）`:'')(where(q)),3500):say(who,`「${r.msg}」`);}
 const r=P.finishQuest(p,id);
 if(!r.ok&&r.msg.startsWith('道具欄滿了'))return say(who,`「報酬裡有東西要給你，可是你身上放不下了。」${r.msg}`);
 if(!r.ok)return say(who,`「還沒好嗎？${q.need.item?`${ITEMS[q.need.item].name}要 ${q.need.n} 個，你身上有 ${P.questProgress(p,id)} 個。`:`還差 ${q.need.n-P.questProgress(p,id)} 隻。`}」`);
 // 回報完寫還有幾個能回報、能接，連著處理（第 193 輪）
 const rep=list.filter(x=>rk(x)===0).length,take=list.filter(x=>rk(x)===2).length;
 save();redraw();await say(who,q.done);toast(r.msg+(rep?` 還有 ${rep} 個委託可以回報。`:take?` 佈告欄還有 ${take} 個委託可以接。`:''),3500);
}

// 城鎮場景（照原作）：場景圖上站著各個 NPC，點人就對話、開功能；手機直拿時可以左右滑。主角站在廣場中間。
// 座標是 NPC 腳底在場景圖上的位置（%）。「清單」按鈕可以切回設施清單。
const NPC_POS={clinic:[12,64],tavern:[22,46],board:[69,34],guild:[82,44],magic:[70,72],tamer:[88,80],workshop:[26,80],smithy:[45,46],market:[34,34]};
const townScroll={};
function townScene(p,BL,redraw){
 const scene=h('div',{class:'town-scene'},
  ...BL.map(b=>{const [x,y]=NPC_POS[b.id]||[50,50];return h('button',{class:'npc','data-bid':b.id,style:{left:x+'%',bottom:(100-y)+'%'},onclick:()=>enterBld(b,redraw),title:bldNote(b)},
   h('span',{class:'plate'},b.name,bldFlag(b,p)?h('b',{class:'gold'},' ！'):null),spriteCanvas(b.art,{w:70,h:96,height:84,facing:x<50?'front-right':'front-left'}));}),
  h('div',{class:'npc me',style:{left:'50%',bottom:'36%'}},h('span',{class:'plate'},p.name),spriteCanvas(p.look,{w:70,h:96,height:84,facing:'front-right'})));
 const wrap=h('div',{class:'town-stage'},scene);
 // 手機直拿時只看得到三分之一的城：兩邊放箭頭，寫出那邊還有幾個地方，點了往那邊捲（第 2 輪優化）
 const xs=BL.map(b=>(NPC_POS[b.id]||[50])[0]/100);
 const fx=BL.filter(b=>bldFlag(b,p)).map(b=>(NPC_POS[b.id]||[50])[0]/100); // 有委託可回報的在畫面外：箭頭也標 ！
 const arrow=dir=>h('button',{class:'town-arrow '+dir,onclick:()=>wrap.scrollBy({left:(dir==='left'?-1:1)*wrap.clientWidth*.7,behavior:'smooth'})});
 const L=arrow('left'),R=arrow('right');
 const upd=()=>{const W=scene.offsetWidth,a=wrap.scrollLeft,b=a+wrap.clientWidth,nl=a>1?xs.filter(x=>x*W<a+20).length:0,nr=b<wrap.scrollWidth-1?xs.filter(x=>x*W>b-20).length:0;
  L.hidden=!nl;R.hidden=!nr;const lf=nl&&fx.some(x=>x*W<a+20),rf=nr&&fx.some(x=>x*W>b-20);L.textContent=`◀ ${nl}${lf?' ！':''}`;R.textContent=`${rf?'！ ':''}${nr} ▶`;L.title=`左邊還有 ${nl} 個地方`;R.title=`右邊還有 ${nr} 個地方`;};
 // 買東西、學技能後畫面會重畫：記住捲到哪裡，不要每次都跳回中間（第 4 輪）；第一次進城才置中
 wrap.addEventListener('scroll',()=>{upd();townScroll[p.place]=wrap.scrollLeft;},{passive:true});
 // 站在最邊邊的人，名牌會超出城的圖，右邊多出一條黑邊、還能多捲幾格（第 9 輪）：把超出的名牌往內推
 const fit=()=>{const W=scene.offsetWidth;for(const n of scene.querySelectorAll('.npc')){const x=n.dataset.x||(n.dataset.x=n.style.left);n.style.left=x;const c=n.offsetLeft+n.offsetWidth/2,hw=Math.max(...[...n.children].map(e=>e.offsetWidth))/2,d=Math.min(0,W-2-(c+hw))||Math.max(0,2-(c-hw));if(d)n.style.left=`calc(${x} + ${d}px)`;}upd();};
 new ResizeObserver(fit).observe(wrap);
 requestAnimationFrame(()=>{fit();wrap.scrollLeft=townScroll[p.place]??(wrap.scrollWidth-wrap.clientWidth)/2;upd();});
 return h('div',{class:'town-box'},wrap,L,R);
}

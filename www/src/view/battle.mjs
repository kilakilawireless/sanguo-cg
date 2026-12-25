// 戰鬥畫面：左邊敵方、右邊我方，各分前後兩排五格（照原作）。
// 規則都在 core/battle.mjs；這裡只負責下指令、照事件清單播動畫。速度 1x/2x/3x 只改播放快慢（戰鬥時鐘），結果完全一樣。
// 自動戰鬥：重複上一回合的指令（技能魔力不夠時核心會改成普攻）；沒有上一回合就普攻。
import {h,mount,modal,toast} from './ui.mjs';
import {G,save} from '../game.mjs';
import * as P from '../core/player.mjs';
import {createBattle,resolveRound,rewards,actionsOf,allies,foes,SLOT_ORDER} from '../core/battle.mjs';
import {SKILLS,SKILL_EXP,STATUS_NAMES,weaponOk} from '../data/skills.mjs';
import {ITEMS,sellPrice,WEAPON_TYPE_NAMES} from '../data/items.mjs';
import {autoCommand} from '../core/ai.mjs';
import {drawMotion,hasAction,preloadMotion} from '../motion.mjs';
import {drawVfx,createVfxBank,VFX} from '../vfx.mjs';
import {WEAPON_ART} from '../data/looks.mjs';
import {bank} from './ui.mjs';
import {officerGainExp,officerStats} from '../core/officer.mjs';
import {captureRate,petGainExp,petLearnLv,gradeSum,petStats} from '../core/pet.mjs';
import {makeRng} from '../core/rng.mjs';
import {OFFICERS} from '../data/officers.mjs';
import {MONSTERS} from '../data/monsters.mjs';
import {QUESTS} from '../data/quests.mjs';
import {PLACES,PLACE_ORDER} from '../data/places.mjs';
import {lockReason} from './field.mjs';
import {openStatus} from './status.mjs';
import {injuryOf} from '../core/injury.mjs';
import {expFor,MAX_LEVEL,ELEMS,ELEM_NAMES} from '../core/stats.mjs';
import {escapeRate,elemMod,raceMod} from '../core/combat.mjs';

const ELEM_COLOR={earth:'#c9a25a',water:'#5fb4ff',fire:'#ff7a3a',wind:'#8ee08a'};
const ST_MARK={poison:['毒','#9b5de5'],sleep:['睡','#5fb4ff'],stone:['石','#9a9a9a'],confuse:['亂','#ff8a3a'],drunk:['醉','#e85a8a'],forget:['忘','#c9a25a']};
let vbank=null;
// 敵人頭上標屬性：只寫有的，多的排前面
const elTag=u=>{const e=u.elem||{},ks=ELEMS.filter(k=>e[k]>0).sort((a,b)=>e[b]-e[a]);return ks.length?' '+ks.map(k=>ELEM_NAMES[k]).join(''):'';};

export function showBattle({enemies,canEscape=true,scene='forest'}){
 vbank||=createVfxBank();
 return new Promise(resolve=>{
  const p=G.p,b=createBattle({party:P.partyUnits(p),captureRoom:P.petRoom(G.p),enemies,seed:(Math.random()*2**31)>>>0,canEscape});
  // 委託要打的魔物名字後面標 ★（第 115 輪）；圖鑑還沒有的標「・新」（第 354 輪）
  // 這場我方打出、受到的傷害合計，勝利結算寫（第 278 輪）
  const tl={out:0,in:0,by:{},hurt:{},took:{}};
  const qMons=new Set(Object.keys(QUESTS).filter(id=>QUESTS[id].need.kill&&P.questOf(p,id)?.state==='active'&&P.questOf(p,id).kills<QUESTS[id].need.n).map(id=>QUESTS[id].need.kill)),seen0=p.rec?.seen&&new Set(p.rec.seen),nm=u=>u.name+(qMons.has(u.mon)?'★':'')+(seen0&&u.mon&&!seen0.has(u.mon)?'・新':'');
  preloadMotion(bank(),b.units.map(u=>u.art)); // 戰鬥會用到所有動作，整張動作圖一開場就下載
  // 每個單位的畫面狀態
  // 橫向：敵左我右；直向（手機直拿）：照原作斜對角，敵在左上、我方在右下
  const view=new Map();let W=960,H=540,portrait=false,fitTop=0,fitBot=540;
  function layout(){
   const pos=new Map();
   for(const u of b.units){
    const ds=SLOT_ORDER[u.slot%5],enemy=u.side==='enemy',front=u.row==='front';let x,y;
    if(portrait){x=210+(ds-2)*76+(enemy?-12:12); // 直向寬 420：左右各留 45 以上，最邊邊的人不會貼邊被切掉（第 10 輪）
     y=enemy?(front?340:215)-ds*16+40:(front?545:665)-ds*16+40;}
    else{x=enemy?(front?380:210)-(ds-2)*20:(front?590:790)+(ds-2)*20;y=168+ds*74;}
    pos.set(u,[x,y]);
   }
   // 直向畫面：敵人只有一排時上方三分之一會空著，把整個陣形上下置中（第 5 輪）；回合字樣留 60
   // 橫向畫面：只把有人站的範圍（加上頭頂的字）放大到填滿高度，窄橫向手機上人物和字都大一些（第 7 輪）
   if(!portrait){const ys=[...pos].map(([u,[,y]])=>[y-(u.h||90)-24,y+30]);fitTop=Math.min(...ys.map(a=>a[0]));fitBot=Math.max(...ys.map(a=>a[1]));}else{fitTop=0;fitBot=H;}
   let dy=0;if(portrait){const ys=[...pos].map(([u,[,y]])=>[y-(u.h||90),y+46]),top=Math.min(...ys.map(a=>a[0])),bot=Math.max(...ys.map(a=>a[1]));dy=Math.round(((60+H-6)-(top+bot))/2);}
   for(const u of b.units){
    const [x,y0]=pos.get(u),y=y0+dy;
    const v=view.get(u.uid);if(v){if(!v.tw&&v.x===v.hx&&v.y===v.hy){v.x=x;v.y=y;}v.hx=x;v.hy=y;}else view.set(u.uid,{hx:x,hy:y,x,y,act:'idle',t0:0,tw:null,alpha:1,hp:u.hp,mp:u.mp,dead:!u.alive});
   }
  }
  layout();
  const floats=[],fx=[];let clock=0,banner=null,waits=[],last=performance.now(),over=false,lastDraw=0;
  const S=()=>p.settings.speed||1;
  const wait=ms=>new Promise(r=>waits.push({at:clock+ms/1000,r}));
  const U=id=>b.units.find(u=>u.uid===id),V=id=>view.get(id),stv=new Map(); // stv：畫面上顯示的異常狀態
  const setAct=(id,act)=>{const v=V(id),u=U(id);v.act=hasAction(u.art,act)?act:(act==='hit'||act==='dodge'?'parry':'idle');if(!hasAction(u.art,v.act))v.act='idle';v.t0=clock;};
  const tween=(id,x,y,ms)=>{const v=V(id);v.tw={fx:v.x,fy:v.y,tx:x,ty:y,t0:clock,d:ms/1000};return wait(ms);};
  const float=(id,text,color='#fff',big=false)=>{const v=V(id);floats.push({x:v.x,y:v.y-(U(id).h||90)-10,text,color,t0:clock,big});};
  const effect=(key,id,{color=null,scale=.5}={})=>{const v=V(id);fx.push({key,x:v.x,y:v.y-(U(id).h||90)*.5,t0:clock,color,scale});};

  // 畫面
  const cv=h('canvas',{width:W,height:H}),ctx=cv.getContext('2d');
  const cmd=h('div',{class:'cmd'}),topbar=h('div',{class:'float top'});
  // 背景用 CSS 畫在畫布底下（只畫一次），畫布每格只畫人物（第 1 輪優化：原本每格都重新縮放整張背景）
  const root=h('div',{class:'screen'},h('div',{class:'stage'},h('div',{class:'stage-bg',style:{backgroundImage:`url(./assets/scenes/${scene}.webp)`,opacity:.75}}),cv,topbar),cmd);
  function drawTop(){
   topbar.replaceChildren(h('b',{class:'gold'},`第 ${Math.max(1,b.round+(over?0:1))} 回合`),h('span',{class:'grow'}),
    h('button',{class:p.settings.auto?'on':'',onclick:()=>{p.settings.auto=!p.settings.auto;save();drawTop();if(p.settings.auto&&phase==='cmd')autoCommands();}},'自動'),
    h('button',{class:S()>1?'on':'',onclick:()=>{p.settings.speed=S()%3+1;save();drawTop();}},`${S()}x`));
  }
  function render(now){
   if(!cv.isConnected)return;const dt=Math.min(.1,(now-last)/1000);last=now;clock+=dt*S();
   for(const w of waits.splice(0))if(clock>=w.at)w.r();else waits.push(w);
   // 沒有人在移動、沒有特效和跳字時，人物只有待機動作（一秒 6～12 格），畫面一秒重畫 20 次就夠，省手機電力（第 11 輪）
   const quiet=!fx.length&&!floats.length&&!(banner&&clock-banner.t0<1)&&![...view.values()].some(v=>v.tw)&&!b.units.some(u=>u.side==='enemy'&&V(u.uid).dead&&V(u.uid).alpha>0);
   if(quiet&&now-lastDraw<48){requestAnimationFrame(render);return;}lastDraw=now;
   // 畫布照容器比例縮放，保持 16:9 的邏輯座標
   const cw=cv.clientWidth,ch=cv.clientHeight,dpr=Math.min(2,devicePixelRatio||1);if(cv.width!==Math.round(cw*dpr)||cv.height!==Math.round(ch*dpr)){cv.width=Math.round(cw*dpr);cv.height=Math.round(ch*dpr);}
   const tall=cv.height>cv.width*1.1;if(tall!==portrait){portrait=tall;W=tall?420:960;H=tall?740:540;layout();}
   const k=Math.min(cv.width/W,cv.height/(fitBot-fitTop)),ox=(cv.width-W*k)/2,oy=cv.height/2-(fitTop+fitBot)/2*k;ctx.setTransform(1,0,0,1,0,0);ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.clearRect(0,0,cv.width,cv.height);
   ctx.setTransform(k,0,0,k,ox,oy);cv._k=k;cv._ox=ox;cv._oy=oy;
   // 字至少 10 個螢幕像素：畫面縮得很小時（窄手機）邏輯字級跟著放大
   const fs=n=>`bold ${Math.max(n,Math.round(n*10/12/(k*cw/cv.width)))}px serif`;
   const list=[...b.units].sort((a,c)=>V(a.uid).y-V(c.uid).y);
   const clampX=(t,x)=>{const w=ctx.measureText(t).width/2+3;return Math.max(w,Math.min(W-w,x));};
   for(const u of list){const v=V(u.uid);
    if(v.tw){const q=Math.min(1,(clock-v.tw.t0)/v.tw.d);v.x=v.tw.fx+(v.tw.tx-v.tw.fx)*q;v.y=v.tw.fy+(v.tw.ty-v.tw.fy)*q;if(q>=1)v.tw=null;}
    if(v.dead&&u.side==='enemy')v.alpha=Math.max(0,v.alpha-dt*S()*1.2);if(v.alpha<=0)continue;
    // 單次動作播完回到待機（倒下的保持倒地）
    const oneShot=!['idle','walk','run','critical'].includes(v.act);if(oneShot&&clock-v.t0>.6&&v.act!=='defeat')v.act=!v.dead?(v.hp/u.maxHp<.25&&hasAction(u.art,'critical')?'critical':'idle'):'defeat';
    ctx.save();ctx.globalAlpha=v.alpha;ctx.fillStyle='rgba(0,0,0,.35)';ctx.beginPath();ctx.ellipse(v.x,v.y,u.h*.32,u.h*.09,0,0,7);ctx.fill();
    if(u.tint)ctx.filter=u.tint;
    drawMotion(ctx,bank(),u.art,v.act,clock-v.t0,{x:v.x,y:v.y,height:u.h,facing:u.side==='enemy'?'front-right':(portrait?'back-left':'front-left'),weapon:u.kind==='player'?(u.weaponType==='fist'?'none':WEAPON_ART[u.weaponType]||null):null});
    ctx.restore();
    // 名字與血條：原作看不到敵人的血，只顯示名字
    if(target&&target.list.includes(u)){ctx.strokeStyle='#ffd75a';ctx.lineWidth=2;ctx.setLineDash([6,4]);ctx.beginPath();ctx.ellipse(v.hx,v.hy,u.h*.4,u.h*.12,0,0,7);ctx.stroke();ctx.setLineDash([]);}
   }
   // 第二輪才畫名字和血條，疊在所有人物上面，不會被後面的人蓋住
   for(const u of list){const v=V(u.uid);if(v.alpha<=0)continue;ctx.globalAlpha=v.alpha;ctx.textAlign='center';ctx.lineWidth=3;ctx.strokeStyle='#000';
    // 橫向畫面一排五個人上下只隔 74，名字畫在腳下會落到下一個人頭上、看錯是誰（第 4 輪）：改畫在身體外側（敵人左邊、我方右邊）；直向畫面照舊畫在腳下
    const side=!portrait,ex=u.h*.32,ay=v.hy-u.h*.3;
    // 直向畫面敵人左右只隔 76，「名字 Lv」一行會跟隔壁黏在一起（第 65 輪）：拆成兩行（名字、等級）
    if(u.side==='enemy'){if(side){ctx.font=fs(12);const t=`${nm(u)} Lv${u.lv}${elTag(u)}`;ctx.textAlign='right';ctx.strokeText(t,v.hx-ex,ay);ctx.fillStyle='#ffd9a0';ctx.fillText(t,v.hx-ex,ay);}
     else for(const [font,t,dy] of [[fs(12),nm(u),18],[fs(10),`Lv${u.lv}${elTag(u)}`,31]]){ctx.font=font;const lx=clampX(t,v.hx),ly=v.hy+dy;ctx.strokeText(t,lx,ly);ctx.fillStyle='#ffd9a0';ctx.fillText(t,lx,ly);}}
    else{const bw=72,bx=side?v.hx+ex:v.hx-bw/2,by=side?ay-14:v.hy+6;ctx.fillStyle='#000b';ctx.fillRect(bx,by,bw,11);ctx.fillStyle='#c8463a';ctx.fillRect(bx+1,by+1,(bw-2)*v.hp/u.maxHp,4);ctx.fillStyle='#4f9ee8';ctx.fillRect(bx+1,by+6,(bw-2)*v.mp/Math.max(1,u.maxMp),4);
     // 直向畫面隊友左右只隔 80，名字和數字擺一行會疊在一起：拆成兩行（名字、生命/魔力）
     const col=u.kind==='player'?'#bfe6ff':'#d8f0c8',lines=portrait?[[fs(12),u.name,30],[fs(10),`${v.hp}/${v.mp}`,42]]:[[fs(12),`${u.name} ${v.hp}/${v.mp}`,0]];
     if(side)ctx.textAlign='left';
     for(const [font,t,dy] of lines){ctx.font=font;const lx=side?bx:clampX(t,v.hx),ly=side?ay+10:v.hy+dy;ctx.strokeText(t,lx,ly);ctx.fillStyle=col;ctx.fillText(t,lx,ly);}
     ctx.textAlign='center';}
    const st=stv.get(u.uid);if(st&&!v.dead){const [ch,col]=ST_MARK[st],y=v.y-u.h-6;ctx.fillStyle=col;ctx.beginPath();ctx.arc(v.x,y,10,0,7);ctx.fill();ctx.strokeStyle='#000';ctx.lineWidth=2;ctx.stroke();ctx.font='bold 13px serif';ctx.fillStyle='#fff';ctx.fillText(ch,v.x,y+5);}
    ctx.globalAlpha=1;}
   for(let i=fx.length-1;i>=0;i--){const f=fx[i],d=VFX[f.key],n=Math.floor((clock-f.t0)*d.fps);if(n>=d.n){fx.splice(i,1);continue;}drawVfx(ctx,vbank,f.key,n,{x:f.x,y:f.y,scale:f.scale,color:f.color});}
   for(let i=floats.length-1;i>=0;i--){const f=floats[i],a=clock-f.t0;if(a>1){floats.splice(i,1);continue;}
    ctx.globalAlpha=Math.min(1,2-a*2);ctx.font=`bold ${f.big?30:24}px serif`;ctx.textAlign='center';ctx.lineWidth=4;ctx.strokeStyle='#000';ctx.strokeText(f.text,f.x,f.y-a*30);ctx.fillStyle=f.color;ctx.fillText(f.text,f.x,f.y-a*30);ctx.globalAlpha=1;}
   if(banner&&clock-banner.t0<1){ctx.font='bold 26px serif';ctx.textAlign='center';ctx.lineWidth=5;ctx.strokeStyle='#000';const by=portrait?120:fitTop+50;ctx.strokeText(banner.text,W/2,by);ctx.fillStyle='#f2d48a';ctx.fillText(banner.text,W/2,by);}
   requestAnimationFrame(render);
  }

  // 播事件
  async function play(ev){
   let cur=null,curAct=null,counter=false;
   const home=async id=>{const v=V(id);if(v.x!==v.hx||v.y!==v.hy){if(U(id).alive)setAct(id,hasAction(U(id).art,'run')?'run':'walk');await tween(id,v.hx,v.hy,200);if(U(id).alive)setAct(id,'idle');}};
   for(const e of ev){
    if(e.t==='round')continue;
    // 血條、魔力條跟著事件一格一格變，不要一開始就跳到回合結束的數字
    if(e.t==='hit'&&e.dmg>0){if(U(e.d)?.side==='ally'){tl.in+=e.dmg;tl.hurt[e.a]=(tl.hurt[e.a]||0)+e.dmg;tl.took[e.d]=(tl.took[e.d]||0)+e.dmg;}else if(U(e.a)?.side==='ally'){tl.out+=e.dmg;tl.by[e.a]=(tl.by[e.a]||0)+e.dmg;if(e.dmg>(tl.top?.[1]||0))tl.top=[U(e.a).name,e.dmg];}}
    if(e.hp!=null&&e.d&&V(e.d))V(e.d).hp=e.hp;if(e.t==='act'&&e.mp!=null)V(e.a).mp=e.mp;if(e.t==='mp')V(e.d).mp=e.mp;if(e.t==='die')V(e.d).dead=true;if(e.t==='revive')V(e.d).dead=false;
    if(e.t==='act'){if(cur&&cur!==e.a)await home(cur);cur=e.a;curAct=e;
     if(e.kind==='skill'){float(e.a,e.name+(e.lv?` Lv${e.lv}`:''),'#f2d48a');await wait(380);}
     else if(e.kind==='item'){float(e.a,e.name,'#bfe6ff');await wait(300);}
     else if(e.confused){float(e.a,'混亂','#ff8a3a');await wait(250);}
     else if(e.kind==='defend'){float(e.a,'防禦','#bfe6ff');setAct(e.a,'parry');await wait(300);}
     continue;}
    if(e.t==='counter'){counter=true;float(e.a,'反擊','#ffb46a');await wait(150);continue;}
    if(e.t==='hit'||e.t==='miss'){
     const sk=curAct?.kind==='skill'?SKILLS[curAct.skill]:null,magic=!!e.elem,melee=!counter&&!magic&&!(curAct?.ranged)&&!(sk&&!sk.melee);
     if(melee&&U(e.a).alive){const d=V(e.d);setAct(e.a,hasAction(U(e.a).art,'run')?'run':'walk');await tween(e.a,portrait?d.hx+(U(e.d).side==='enemy'?30:-30):d.hx+(U(e.d).side==='enemy'?70:-70),portrait?d.hy+(U(e.d).side==='enemy'?60:-60):d.hy,180);}
     const again=magic&&curAct?._cast;if(magic)curAct._cast=true; // 範圍魔法第二個目標起不再重播施法動作
     if(!again){setAct(e.a,magic&&hasAction(U(e.a).art,'special')?'special':'attack');await wait(magic?350:200);}
     if(e.t==='hit'){setAct(e.d,'hit');
      if(magic)effect(e.elem==='fire'?'V23':'V02',e.d,{color:ELEM_COLOR[e.elem],scale:e.elem==='fire'?.35:.45});else effect(e.crit?'V02':'V01',e.d,{scale:e.crit?.5:.6});
      float(e.d,String(e.dmg),e.crit?'#ffd75a':'#ffffff',e.crit);if(e.crit)float(e.a,'必殺！','#ffd75a');}
     else{setAct(e.d,'dodge');float(e.d,'Miss','#bbbbbb');}
     await wait(again?140:330);if(counter){counter=false;}
     continue;}
    if(e.t==='capture'){const d=V(e.d);if(cur&&cur!==e.a)await home(cur);cur=e.a;setAct(e.a,hasAction(U(e.a).art,'run')?'run':'walk');await tween(e.a,d.hx+(portrait?30:70),portrait?d.hy+60:d.hy,180);setAct(e.a,'attack');await wait(250);
     float(e.d,e.ok?'捕捉成功！':e.full?'寵物帶滿了':'捕捉失敗',e.ok?'#8fe39b':'#ff8a7a',e.ok);if(e.ok)effect('V09',e.d,{scale:.5});else setAct(e.d,'dodge');await wait(450);continue;}
    if(e.t==='die'){stv.delete(e.d);setAct(e.d,'defeat');await wait(350);continue;}
    if(e.t==='status'){if(!curAct?._cast){curAct&&(curAct._cast=true);setAct(e.a,hasAction(U(e.a).art,'special')?'special':'attack');await wait(350);}
     effect('V09',e.d,{color:ST_MARK[e.st][1],scale:.45});if(e.ok){stv.set(e.d,e.st);float(e.d,STATUS_NAMES[e.st]+'！',ST_MARK[e.st][1]);}else float(e.d,'抵抗','#bbbbbb');await wait(300);continue;}
    if(e.t==='stuck'){if(cur&&cur!==e.a)await home(cur);cur=null;float(e.a,STATUS_NAMES[e.st]+'中',ST_MARK[e.st][1]);await wait(350);continue;}
    if(e.t==='wake'){stv.delete(e.d);float(e.d,'醒了','#bfe6ff');await wait(200);continue;}
    if(e.t==='poison'){if(cur){await home(cur);cur=null;}float(e.d,String(e.dmg),ST_MARK.poison[1]);await wait(250);continue;}
    if(e.t==='recover'){stv.delete(e.d);float(e.d,STATUS_NAMES[e.st]+'解除','#bfe6ff');await wait(200);continue;}
    if(e.t==='cover'){float(e.a,'護衛','#8fd0ff');await wait(250);continue;}
    if(e.t==='cure'){stv.delete(e.d);effect('V09',e.d,{scale:.6});float(e.d,e.ok?'清心':'沒有異常','#8fe39b');await wait(350);continue;}
    if(e.t==='heal'){effect('V09',e.d,{scale:.6});float(e.d,'+'+e.n,'#8fe39b');await wait(SKILLS[curAct?.skill]?.area?220:450);continue;}
    if(e.t==='mp'){float(e.d,'+'+e.n,'#7fc4ff');await wait(300);continue;}
    if(e.t==='revive'){V(e.d).alpha=1;setAct(e.d,'idle');float(e.d,'復活','#8fe39b');await wait(400);continue;}
    if(e.t==='escape'){float(e.a,e.ok?'逃走了':'逃跑失敗',e.ok?'#bfe6ff':'#ff8a7a');if(e.ok){setAct(e.a,'run');await tween(e.a,W+80,V(e.a).y,500);}else await wait(500);continue;}
    if(e.t==='msg'){banner={text:e.text,t0:clock};await wait(500);continue;}
   }
   if(cur)await home(cur);
  }

  // 下指令
  let phase='cmd',cmds=[],target=null;
  const me=()=>allies(b).find(u=>u.kind==='player');
  const useItem=id=>P.removeItem(p,id);
  function clean(c){return {actor:c.actor,kind:c.kind,skill:c.skill,lv:c.lv,item:c.item,target:c.target};}
  // 這回合要下指令的人：主角（沒帶寵物時兩次），帶寵物時再加寵物一次
  const pet=()=>allies(b).find(u=>u.kind==='pet');
  const slots=()=>{const s=me().alive?Array(actionsOf(b,me())).fill('p'):[];if(pet()?.alive)s.push('pet');return s;};
  function autoCommands(){
   const base=p.lastCmds?.length?p.lastCmds:[];
   cmds=slots().map((who,i)=>{const prev=base[i]?.actor===who?base[i]:{kind:'attack'};const c={...prev,actor:who,useItem},u=U(who);
    if(c.kind==='item'&&!P.countItem(p,c.item))c.kind='attack';
    if(c.kind==='capture')c.kind='attack';
    if(c.kind==='skill'&&!u.skills.some(s=>s.id===c.skill))c.kind='attack';
    if(c.target&&!U(c.target)?.alive)c.target=null;return {...autoCommand(b,c,u,id=>P.countItem(p,id),ITEMS,i===0),actor:who,useItem};});
   runRound();
  }
  // 攻擊、物理技能、攻擊魔法選目標時寫對這隻的屬性＋種族相剋加減（同 core/battle.mjs 的算法；第 249、250 輪）
  const modTag=(a,u,c)=>{const sk=c.kind==='skill'?SKILLS[c.skill]:null;if(c.kind!=='attack'&&!['phys','magic'].includes(sk?.kind))return '';
   const v=Math.round(elemMod(sk?.kind==='magic'&&sk.elem?{[sk.elem]:10}:a.elem,u.elem)+raceMod(a.race,u.race));return v?`（相剋${v>0?'有利 +':'不利 '}${v}%）`:'';};
  // 寵物滿了捕捉鈕寫「（寵物滿）」，不然灰掉看不出原因（第 258 輪）
  // 第一個指令還沒下時有「照上回合」：整回合照上回合的指令打（同自動戰鬥那套；第 270 輪）
  // 按鈕上寫上回合主角做了什麼（第 271 輪）
  // 上回合的招有誰魔力不夠放了：按鈕標紅（核心會改成普攻；第 272 輪）
  const lastDry=()=>(p.lastCmds||[]).some(c=>{const u=U(c.actor),d=SKILLS[c.skill];if(c.kind!=='skill'||!u||!d)return false;const L=c.lv||u.skills.find(s=>s.id===c.skill)?.lv||1;return u.mp<d.mp(L);});
  const cmdName=c=>c.kind==='skill'&&SKILLS[c.skill]?`${SKILLS[c.skill].name}${c.lv?` Lv${c.lv}`:''}`:c.kind==='item'&&ITEMS[c.item]?ITEMS[c.item].name:c.kind==='defend'?'防禦':'攻擊';
  function drawCmd(){
   if(phase!=='cmd'){cmd.replaceChildren(h('div',{class:'hint'},over?'':'……'));return;}
   const sl=slots(),i=cmds.length,who=sl[i],m=U(who),isPet=who==='pet';
   if(target){cmd.replaceChildren(h('div',{class:'hint'},target.hint),h('div',{class:'list'},...target.list.map(u=>h('button',{onclick:()=>pick(u.uid)},`${nm(u)}${u.side==='ally'?` ${u.hp}/${u.maxHp}`:` Lv${u.lv}${elTag(u)}${u.hp<=u.maxHp*.3?'・快倒了':''}`}${target.c.kind==='capture'?`（${captureRate(me(),u)}%${(n=>n?`・已有 ${n} 隻`:'')(p.pets.filter(x=>x.mon===u.mon).length)}）`:''}${target.c.kind==='item'?itemGain(u,target.c.item):''}${target.c.kind==='skill'&&SKILLS[target.c.skill].kind==='heal'?healGain(u,target.c):''}${u.side==='enemy'?modTag(m,u,target.c):''}`)),h('button',{onclick:()=>{target=null;drawCmd();}},'取消')));return;}
   cmd.replaceChildren(h('div',{class:'row'},h('span',{class:'hint grow'},isPet?`寵物 ${m.name} 的行動`:sl.filter(x=>x==='p').length>1?`${m.name} 第 ${i+1}／2 次行動`:`${m.name} 的行動`,
     // 還沒抓過寵物：提醒可以抓（原作人人帶寵物，後面的頭目也是照帶寵物調的）
     !isPet&&!p.pets.length&&p.lv>=4&&b.captureRoom?h('span',{class:'small muted'},'　沒有寵物？把怪打到殘血再按「捕捉」'):null),i?h('button',{class:'small',onclick:()=>{cmds.pop();drawCmd();}},'重選上一個'):p.lastCmds?.length?h('button',{class:'small'+(lastDry()?' red':''),title:lastDry()?'魔力不夠的招會改成普攻':null,onclick:autoCommands},`照上回合（${[...new Set(p.lastCmds.filter(c=>c.actor==='p').map(cmdName))].join('＋')||'攻擊'}）`):null),
    isPet?h('div',{class:'btns pet'},
     h('button',{class:'primary',onclick:()=>askTarget({kind:'attack'},'enemy')},'攻擊'),
     h('button',{disabled:!m.skills.length,onclick:skillMenu},'技能'),
     h('button',{onclick:()=>push({kind:'defend'})},'防禦')):
    // 逃跑鈕寫這次成功率（每逃一次 +30%；第 248 輪）
    h('div',{class:'btns six'},
     h('button',{class:'primary',onclick:()=>askTarget({kind:'attack'},'enemy')},'攻擊'),
     h('button',{disabled:!m.skills.length,onclick:skillMenu},'技能'),
     h('button',{onclick:()=>push({kind:'defend'})},'防禦'),
     h('button',{onclick:itemMenu},'道具'),
     h('button',{disabled:!b.captureRoom&&!P.petRoom(p),title:!b.captureRoom&&!P.petRoom(p)?'寵物滿了，回狀態→寵物放生一隻才能再抓':null,onclick:()=>askTarget({kind:'capture'},'enemy')},!b.captureRoom&&!P.petRoom(p)?'捕捉（寵物滿）':'捕捉'),
     h('button',{disabled:!b.canEscape,onclick:()=>{cmds.push({actor:who,kind:'escape'});while(cmds.length<sl.length)cmds.push({actor:sl[cmds.length],kind:'skip'});runRound();}},b.canEscape?`逃跑 ${Math.round(escapeRate(b.escapeTries+1,m.luck||1,m.lv,Math.max(...foes(b).map(u=>u.lv)))*100)}%`:'逃跑')));
  }
  // 捕捉清單另寫同種已經有幾隻（第 155 輪）
  // 藥對這個人實際補多少（滿的寫不用補；第 152 輪）
  function itemGain(u,id){const it=ITEMS[id],a=it.hp?Math.min(it.hp,u.maxHp-u.hp):0,m=it.mp?Math.min(it.mp,u.maxMp-u.mp):0;
   return (it.mp&&!it.hp?` 魔力 ${u.mp}/${u.maxMp}`:'')+(a||m?`（補 ${[a?`生命 +${a}`:'',m?`魔力 +${m}`:''].filter(Boolean).join('、')}）`:'（不用補）');}
  // 補血魔法對這個人補多少：看他自己的回復（照 core/battle.mjs；第 156 輪）
  function healGain(u,c){const sk=SKILLS[c.skill],a=U(slots()[cmds.length]),L=c.lv||a?.skills.find(s=>s.id===c.skill)?.lv||1,n=Math.min(Math.floor(u.rec*(sk.healPct||60)/100*L),u.maxHp-u.hp);
   return n>0?`（補 +${n}）`:'（不用補）';}
  function askTarget(c,side){
   const list=side==='enemy'?foes(b).filter(u=>u.alive):side==='dead'?allies(b).filter(u=>!u.alive):allies(b).filter(u=>u.alive);
   if(side!=='enemy'&&list.length===1)return push({...c,target:list[0].uid});
   if(!list.length){toast('沒有可以選的對象');return;}
   target={c,list,hint:c.kind==='capture'?'選擇要捕捉的怪物（血越少越好抓）':side==='enemy'?'選擇目標（也可以直接點畫面上的敵人）':'選擇對象（也可以直接點畫面上的人）'};drawCmd();
  }
  function pick(uid){const c=target.c;target=null;push({...c,target:uid});}
  function push(c){const sl=slots();cmds.push({...c,actor:sl[cmds.length],useItem});if(cmds.length>=sl.length)runRound();else drawCmd();}
  async function skillMenu(){
   const m=U(slots()[cmds.length]);
   const go=(s,lv)=>{const d=SKILLS[s.id],c={kind:'skill',skill:s.id,lv:lv<s.lv?lv:undefined};d.area==='all'||d.target==='self'?push(c):askTarget(c,d.target);};
   // 照原作：學到 Lv2 以上的技能可以選用低等級（威力、耗魔都降），打雜兵省魔
   // 說明不隨等級變（魔法類）就把等級按鈕排成格子，手機上 Lv10 也不用捲；會變的（像連擊次數）照列表逐級寫
   const levels=s=>{const d=SKILLS[s.id],Ls=Array.from({length:s.lv},(_,i)=>s.lv-i),plain=L=>d.desc(L).replace(/（Lv\d+）/,''),same=Ls.every(L=>plain(L)===plain(1));
    const btn=(L,...kids)=>h('button',{disabled:m.mp<d.mp(L),onclick:()=>{dl.close();go(s,L);}},...kids);
    const ls=same?h('div',{},h('div',{class:'muted'},plain(1),`　魔力 ${m.mp}`),h('div',{class:'lvgrid'},...Ls.map(L=>btn(L,`Lv${L}`,h('small',{},`耗魔 ${d.mp(L)}`)))))
     :h('div',{class:'opts'},...Ls.map(L=>btn(L,`${d.name} Lv${L}　耗魔 ${d.mp(L)}`,h('small',{},d.desc(L)))));
    const dl=modal(`${d.name}・選等級`,ls);};
   // 手上的武器用不了的招反灰、寫要拿什麼（之前按了才在戰鬥紀錄說改普攻；第 82 輪）
   const list=h('div',{class:'opts'},...m.skills.map(s=>{const d=SKILLS[s.id],cost=d.mp(s.lv),low=d.mp(1),wok=weaponOk(m,s.id);
    return h('button',{disabled:!wok||m.mp<low,onclick:()=>{dlg.close();s.lv>1?levels(s):go(s,s.lv);}},`${d.name} Lv${s.lv}　耗魔 ${s.lv>1?`${low}～${cost}`:cost}`+(cost>0&&m.mp>=cost?`（夠放 ${Math.floor(m.mp/cost)} 次）`:''),h('small',{},wok?d.desc(s.lv):`要${d.weapons.map(w=>WEAPON_TYPE_NAMES[w]||'空手').join('、')}才能用`));}));
   const dlg=modal(`技能・魔力 ${m.mp}`,list); // 標題寫剩多少魔力、每招寫最高級夠放幾次（第 125 輪）
  }
  function itemMenu(){
   const usable=p.bag.filter(x=>ITEMS[x.id].kind==='use'&&ITEMS[x.id].battle);
   const list=h('div',{class:'opts'},usable.length?null:h('div',{class:'muted'},'沒有戰鬥中能用的道具。'),...usable.map(x=>h('button',{onclick:()=>{dlg.close();askTarget({kind:'item',item:x.id},'ally');}},`${ITEMS[x.id].name} ×${x.n}`,h('small',{},ITEMS[x.id].desc))));
   const dlg=modal('道具',list);
  }
  cv.addEventListener('click',e=>{
   if(!target)return;const r=cv.getBoundingClientRect(),k=cv._k||1,ox=cv._ox||0,oy=cv._oy||0,dpr=cv.width/r.width;
   const x=((e.clientX-r.left)*dpr-ox)/k,y=((e.clientY-r.top)*dpr-oy)/k;
   let best=null,bd=1e9;for(const u of target.list){const v=V(u.uid),d=Math.hypot(v.hx-x,v.hy-u.h*.5-y);if(d<bd&&d<u.h*.7){bd=d;best=u;}}
   if(best)pick(best.uid);
  });

  async function runRound(){
   if(cmds.some(c=>c.kind!=='escape'&&c.kind!=='skip'))p.lastCmds=cmds.map(clean);
   phase='play';drawCmd();const ev=resolveRound(b,cmds);cmds=[];drawTop();
   await play(ev);for(const u of b.units){const v=V(u.uid);v.hp=u.hp;v.mp=u.mp;v.dead=!u.alive;}
   if(b.over)return finish();
   phase='cmd';drawTop();
   if(!slots().length){await wait(150);cmds=[];return runRound();}
   if(p.settings.auto){await wait(150);autoCommands();}else drawCmd();
  }

  async function finish(){
   over=true;phase='end';drawCmd();const m=me();
   // 有人受傷就多寫一行全隊治好要多少（第 223 輪）
   p.hp=Math.max(b.over==='win'?1:0,m.hp);p.mp=m.mp;P.syncParty(p,allies(b));const hurtLines=P.injureParty(p,allies(b)).map(([n,v])=>`${n}受傷了（${injuryOf(v).name}），到醫院治傷。`);if(hurtLines.length)hurtLines.push(`醫院全部治好要 ${P.treatAllCost(p)} 金。`);
   // 記總戰績：勝、敗、逃、打倒幾隻（狀態頁顯示；第 346 輪）；我方最高一擊是誰打的、多少（第 347 輪）；打倒過的種類 seen 當圖鑑（第 348 輪）
   // 出戰中的寵物記一起打贏幾場（x.wins，寵物頁顯示；第 371 輪）；隊裡的傭兵也記（第 372 輪）
   {const rc=(p.rec||={win:0,lose:0,run:0,kills:0});if(tl.top&&tl.top[1]>(rc.best?.[1]||0)){if(rc.best&&b.over==='win')G.newBest=tl.top;rc.best=tl.top;}if(b.over==='win'){rc.win++;{const po=P.petOutOf(p);if(po)po.wins=(po.wins||0)+1;for(const id of p.party||[]){const o=p.officers?.[id];if(o)o.wins=(o.wins||0)+1;}}rc.kills+=foes(b).length;const sn=new Set(rc.seen||[]),n0=sn.size;const kn=(rc.n||={});for(const u of foes(b))if(u.mon){sn.add(u.mon);kn[u.mon]=(kn[u.mon]||0)+1;}rc.seen=[...sn];if(sn.size>n0)G.newSeen=sn.size-n0;}else if(b.over==='lose')rc.lose++;else if(b.over==='escaped')rc.run++;
   // 這趟出城輸、逃的也記（回城總結用；第 390 輪）
   if(b.over==='lose'||b.over==='escaped'){const t=(G.trip||={n:0,exp:0,v:0}),k=b.over==='lose'?'lose':'run';t[k]=(t[k]||0)+1;}
   // 每個地點最後一場是第幾場（地圖節點寫幾場前來過；第 382 輪）
   {const at=p.dungeon?.place||p.place,n=rc.win+rc.lose+rc.run;if(at)(rc.at||={})[at]=n;
   // 出戰的寵物也記最後一場是第幾場（寵物頁寫幾場前出戰；第 383 輪）
   const po=P.petOutOf(p);if(po)po.at=n;
   // 同行的傭兵也記（酒吧寫幾場前一起出戰過；第 385 輪）
   for(const id of p.party||[]){const o=p.officers?.[id];if(o)o.at=n;}}}
   // 輸了記下撐了幾回合、敵人還剩幾成生命，給野外的提示用（第 274 輪）
   if(b.over==='lose'){const fs=foes(b);G.lastLoss={round:b.round,left:Math.round(100*fs.reduce((a,u)=>a+Math.max(0,u.alive?u.hp:0),0)/Math.max(1,fs.reduce((a,u)=>a+u.maxHp,0))),out:tl.out,top:(t=>t&&U(t[0])&&tl.in?`${U(t[0]).name}（${Math.round(100*t[1]/tl.in)}%）`:'')(Object.entries(tl.hurt).sort((a,b)=>b[1]-a[1])[0])};banner={text:'全軍覆沒……',t0:clock};await wait(1200);save();return resolve('lose');}
   if(b.over==='escaped'){save();toast([`逃走了，這場打了 ${b.round} 回合。`,...hurtLines].join('　'),hurtLines.length?3000:1800);await wait(300);return resolve('escaped');}
   const r=rewards(b,p),lines=[],pc0=P.promoteCheck(p).ok;
   const ups=P.gainExp(p,r.exp),po0=P.petOutOf(p);G.last={p:r.exp,pet:po0?{[po0.uid]:r.petExp}:{},off:r.officerExp||{},skill:r.skillGain||{}};const ex=[...(po0&&r.petExp?[`${po0.name} +${r.petExp}`]:[]),...Object.entries(r.officerExp||{}).filter(([id,n])=>n&&p.officers[id]).map(([id,n])=>`${OFFICERS[id].name} +${n}`)];
   // 寵物（第 135 輪）、傭兵（第 136 輪）這場拿多少也寫
   // 主角離下一級還差多少、照這場的經驗大約再幾場（第 209 輪；第 393 輪改照最近 10 場平均，含這場）；後面寫這場打了幾回合（第 273 輪）
   const need=expFor(p.lv+1)-p.exp,xs=[...(p.rec?.xpAt===(p.dungeon?.place||p.place)&&p.rec.xp||[]),r.exp].slice(-10),avg=xs.reduce((a,b)=>a+b,0)/xs.length,left=avg>0&&need>0&&p.lv<MAX_LEVEL?`，還差 ${need} 升 Lv${p.lv+1}（照${xs.length>1?`最近 ${xs.length} 場平均`:'這場'}約 ${Math.ceil(need/avg)} 場）`:'';
   // 隊裡不只一個人出手時寫誰打最多（第 326 輪）
   // 寵物不是打最多的也寫牠打了幾成（第 370 輪）
   lines.push(`經驗 +${r.exp}`+(ex.length?`（${ex.join('、')}）`:'')+left+`。這場打了 ${b.round} 回合，打出 ${tl.out}、受到 ${tl.in} 傷害`+((t=>t.length>1?`，打最多的是${U(t[0][0])?.name}（${Math.round(100*t[0][1]/tl.out)}%）`+(e=>e&&e!==t[0]?`，${U(e[0]).name}打了 ${Math.round(100*e[1]/tl.out)}%`:'')(t.find(([k])=>U(k)?.kind==='pet')):'')(Object.entries(tl.by).sort((a,b)=>b[1]-a[1])))+((t=>t.length>1?`，挨打最多的是${U(t[0][0])?.name}（${Math.round(100*t[0][1]/tl.in)}%）`:'')(Object.entries(tl.took).sort((a,b)=>b[1]-a[1]))));
   // 升級那行之前被上面行尾的註解吃掉了，一直沒顯示；補回來並寫身上共有幾點沒配（第 195 輪）
   if(ups.length)lines.push(`升到 ${p.lv} 級！得到 ${ups.length*4} 點可以分配${p.freeBp>ups.length*4?`（共 ${p.freeBp} 點沒配）`:''}，在狀態裡加點。`);
   // 升級後剛好到了某個地方要的等級又沒別的限制：寫現在可以去了（第 263 輪）
   if(ups.length){const lv0=p.lv-ups.length,open=PLACE_ORDER.filter(id=>PLACES[id].needLv>lv0&&PLACES[id].needLv<=p.lv&&!lockReason(p,id)).map(id=>PLACES[id].name);if(open.length)lines.push(`現在可以去${open.join('、')}了。`);}
   // 交材料的委託：撿到要的東西也寫進度（湊齊的照舊由 newlyReady 提示；第 189 輪）
   const qi=Object.keys(QUESTS).filter(id=>QUESTS[id].need.item&&P.questOf(p,id)?.state==='active').map(id=>[id,P.questProgress(p,id)]);
   const qr=P.itemQuestsReady(p),gotIds=[],lostIds=[];for(const id of r.items)(P.addItem(p,id)?gotIds:lostIds).push(id);
   const got=gotIds.map(id=>ITEMS[id].name),lost=lostIds.map(id=>ITEMS[id].name),lostV=lostIds.reduce((t,id)=>t+sellPrice(id),0);
   // 魔石合計能賣多少錢，順便列身上魔石的總值（新經濟下錢很緊，看得到才好決定要不要回城）；丟下的也寫值多少（第 208 輪）
   // 撿到比身上好的裝備也寫出來（第 231 輪）
   const cv=gotIds.filter(id=>ITEMS[id].kind==='crystal').reduce((t,id)=>t+sellPrice(id),0),bagCv=p.bag.filter(x=>ITEMS[x.id].kind==='crystal').reduce((t,x)=>t+sellPrice(x.id)*x.n,0);
   if(got.length)lines.push(`得到 ${got.join('、')}`+(cv?`（魔石值 ${cv} 金，身上魔石共值 ${bagCv} 金）`:''));const up=[...new Set(gotIds)].filter(id=>ITEMS[id].slot&&P.betterGear(p,id));if(up.length)lines.push(`${up.map(id=>ITEMS[id].name).join('、')}比身上的好，到狀態→裝備換上。`);if(lost.length)lines.push(`道具欄滿了，丟下 ${lost.join('、')}${lostV?`（值 ${lostV} 金）`:''}。回城到道具店賣掉，或在狀態→道具丟掉便宜的東西騰位置。`);
   // 這趟出城（showTown 清掉 G.trip）贏了幾場、共拿多少經驗和多少錢的東西（第 387 輪）；也記升了幾級、抓了幾隻（回城總結用；第 389 輪）；p.rec.xp 留最近 10 場贏的經驗（狀態頁算平均；第 392 輪），換地點就重算（xpAt；第 394 輪）；寵物、傭兵各自記 x.xp（第 396 輪）
   {const t=(G.trip||={n:0,exp:0,v:0});t.n++;t.exp+=r.exp;{const push=(x,g)=>{if(x&&g>0)x.xp=[...(x.xp||[]),g].slice(-10);};push(po0,r.petExp);for(const [id,g] of Object.entries(r.officerExp||{}))push(p.officers?.[id],g);}
   {const rc=p.rec,at=p.dungeon?.place||p.place;if(rc){rc.xp=[...(rc.xpAt===at&&rc.xp||[]),r.exp].slice(-10);rc.xpAt=at;
   // 每個地點的每場經驗（新的佔三成的移動平均，地圖節點寫；第 395 輪）
   if(at){const px=(rc.px||={});px[at]=Math.round(px[at]==null?r.exp:px[at]*.7+r.exp*.3);}}}t.lv=(t.lv||0)+ups.length;t.v+=gotIds.reduce((a,id)=>a+sellPrice(id),0);if(t.n>1)lines.push(`這趟出城贏了 ${t.n} 場，共拿 ${t.exp} 經驗、值 ${t.v} 金的東西。`);}
   // 抓到已經有的種類時，比一下手上同種最好的那隻檔次（第 255 輪）
   const sameBest=x=>{const o=p.pets.filter(y=>y.mon===x.mon&&y.uid!==x.uid);if(!o.length)return '';const g=Math.max(...o.map(gradeSum)),d=gradeSum(x)-g;return `，手上同種最好的 ${g}${d>0?`，這隻高 ${d}`:d<0?`，這隻低 ${-d}`:'，一樣'}`;};
   // 捕捉到的寵物記在哪裡抓的（x.from＝地點 id，寵物頁顯示；第 363 輪）
   const rr=makeRng(b.rngState^0x2545f491);for(const c of r.captured){const x=P.addPet(p,c.mon,c.lv,rr);if(x){x.from=p.dungeon?.place||p.place;if(G.trip)G.trip.cap=(G.trip.cap||0)+1;}if(x)lines.push(`捕捉到 ${x.name} Lv${x.lv}（檔次合計 ${gradeSum(x)}${sameBest(x)}）！${p.petOut===x.uid?'牠會跟著出戰。':'在狀態的「寵物」裡可以換牠出戰。'}`);}
   const po=P.petOutOf(p),pl0=po&&petLearnLv(po);
   // 學技能的等級跟著升：提醒回寵物小屋（學過的技能停在當時的等級；第 138 輪）
   // 寵物升級也寫最大生命、魔力加了多少（第 197 輪）
   const ps0=po&&petStats(po);
   // 寵物升級也寫離下一級還差多少、照這場約幾場（第 244 輪）；傭兵升級也用（第 245 輪）；有 x.xp 就照最近平均（第 397 輪）
   const petLeft=(x,g)=>{const n=expFor(x.lv+1)-x.exp,k=x.xp?.length>1?x.xp.length:0;if(k)g=x.xp.reduce((a,b)=>a+b,0)/k;return n>0&&g>0&&x.lv<MAX_LEVEL?`還差 ${n} 升 Lv${x.lv+1}（照${k?`最近 ${k} 場平均`:'這場'}約 ${Math.ceil(n/g)} 場）。`:'';};
   if(po&&r.petExp&&petGainExp(po,r.petExp))lines.push(`${po.name}升到 ${po.lv} 級！`+petLeft(po,r.petExp)+(st=>`最大生命 +${st.maxHp-ps0.maxHp}、魔力 +${st.maxMp-ps0.maxMp}。`)(petStats(po))+(petLearnLv(po)>pl0?`寵物小屋現在教得到 Lv${petLearnLv(po)} 的技能了${po.learned?.some(s=>s.lv<petLearnLv(po))?'（學過的可以花學費升級）':''}。`:''));
   // 學會新招也寫（第 137 輪）；最大生命、魔力加了多少也寫（第 198 輪）
   for(const [id,n] of Object.entries(r.officerExp||{})){const o=p.officers[id],lv0=o?.lv,s0=o&&officerStats(id,lv0);if(o&&officerGainExp(o,n)){const nw=(OFFICERS[id].later||[]).filter(([,l])=>lv0<l&&l<=o.lv).map(([k])=>SKILLS[k].name),s1=officerStats(id,o.lv);lines.push(`${OFFICERS[id].name}升到 ${o.lv} 級！${petLeft(o,n)}最大生命 +${s1.maxHp-s0.maxHp}、魔力 +${s1.maxMp-s0.maxMp}。`+(nw.length?`學會了${nw.join('、')}。`:''));}}
   // 技能升級也寫現在的效果（第 199 輪）
   // 技能升級也寫離下一級還差多少、照這場約幾場（第 246 輪）
   const skLeft=(id,g)=>{const sk=p.skills.find(x=>x.id===id),nx=SKILL_EXP[sk?.lv];if(!sk||!nx||!g||sk.lv>=P.capOf(p,id))return '';return `　還差 ${nx-sk.exp} 升 Lv${sk.lv+1}（照這場約 ${Math.ceil((nx-sk.exp)/g)} 場）。`;};
   for(const [id,n] of Object.entries(r.skillGain)){const up=P.addSkillExp(p,id,n);if(up)lines.push(`${SKILLS[id].name}升到 Lv${up}！`+(SKILLS[id].desc?.(P.useLv(p,id))||'')+skLeft(id,n));}
   // 討伐委託的進度每場都寫，不用回佈告欄看（第 88 輪）；完成的照舊另寫一行
   const qk=Object.keys(QUESTS).filter(id=>QUESTS[id].need.kill&&P.questOf(p,id)?.state==='active').map(id=>[id,P.questOf(p,id).kills]),done=P.questKills(p,r.killed);
   for(const [id,k0] of qk){const q=QUESTS[id],k=P.questOf(p,id).kills;if(k>k0&&k<q.need.n)lines.push(`任務進度「${q.name}」${k}/${q.need.n}`);}
   for(const n of done)lines.push(`任務「${n}」的討伐完成了，回城回報。`);
   for(const [id,k0] of qi){const q=QUESTS[id],k=P.questProgress(p,id);if(k>k0&&k<q.need.n)lines.push(`任務進度「${q.name}」${ITEMS[q.need.item].name} ${k}/${q.need.n}`);}
   lines.push(...P.newlyReady(p,qr));
   lines.push(...hurtLines);
   // 補血藥剩 2 個以下、又有人生命不到一半：提醒回城補（第 243 輪）
   {const pots=p.bag.filter(x=>ITEMS[x.id].kind==='use'&&ITEMS[x.id].hp).reduce((a,x)=>a+x.n,0),lo=Math.min(...P.careTargets(p).map(x=>x.o.hp/x.max));if(b.over==='win'&&pots<=2&&lo<.5)lines.push(`補血藥${pots?`只剩 ${pots} 個`:'用完了'}，隊裡最低生命 ${Math.floor(lo*100)}%，回城補一補比較安全。`);}
   // 這場用過的技能魔力已經不夠放：提醒補魔（第 247 輪）
   {const used=Object.keys(r.skillGain||{}).filter(id=>typeof SKILLS[id]?.mp==='function'&&P.useLv(p,id)>0).map(id=>[id,SKILLS[id].mp(P.useLv(p,id))]).filter(([,c])=>c>0).sort((a,b)=>a[1]-b[1])[0];if(b.over==='win'&&used&&p.mp<used[1])lines.push(`魔力只剩 ${p.mp}，放不了${SKILLS[used[0]].name}（要 ${used[1]}），喝魔力藥或回城補魔。`);}
   if(p.job!=='none'){const g=P.gainRep(p,r.rep);if(g)lines.push(`聲望 +${g}`);}
   // 這場打完晉級條件剛好都達到：提醒回城（第 145 輪）
   if(P.promoteNote(p,pc0))lines.push(P.promoteNote(p,pc0));
   save();
   // 破了最高一擊紀錄寫出來（第一次不算；第 352 輪）
   if(G.newBest){lines.push(`新紀錄！最高一擊 ${G.newBest[1]}（${G.newBest[0]}）。`);G.newBest=null;}
   if(G.newSeen){const all=Object.keys(MONSTERS).length;lines.push(`圖鑑新增 ${G.newSeen} 種（共 ${p.rec.seen.length}/${all}）。`+(p.rec.seen.length>=all?'圖鑑全部收齊了，恭喜！':''));G.newSeen=0;}
   const box=h('div',{class:'col'},...lines.map(t=>h('div',{},t)));
   if(p.settings.auto&&!ups.length){
    // 自動戰鬥的結算只停 0.9 秒：抓到寵物、道具欄滿、任務完成、升級這類訊息另外用提示留久一點，免得一閃而過
    const note=lines.filter(t=>!/^(經驗 \+|得到 |聲望 \+|今天的聲望|任務進度)/.test(t));if(note.length)toast(note.join('　'),4000);
    cmd.replaceChildren(h('div',{class:'hint'},'勝利！'),box);await wait(900);return resolve('win');}
   // 道具欄滿丟下的東西：按鈕打開道具欄，丟掉或用掉東西騰出位置就自動撿回來（第 398 輪）
   const lostL=[...lostIds],pickBtn=lostL.length?h('button',{onclick:()=>openStatus('bag',()=>{const got=[];for(let i=lostL.length-1;i>=0;i--)if(P.addItem(p,lostL[i])){got.push(ITEMS[lostL[i]].name);lostL.splice(i,1);}if(got.length){save();toast(`撿回 ${got.join('、')}`+(lostL.length?`，還有 ${lostL.length} 個放不下`:''));}pickBtn.textContent=lostL.length?`整理道具欄，撿回丟下的（${lostL.length}）`:'丟下的都撿回來了';pickBtn.disabled=!lostL.length;})},`整理道具欄，撿回丟下的（${lostL.length}）`):null;
   cmd.replaceChildren(h('div',{class:'hint'},'勝利！'),box,pickBtn,h('button',{class:'primary',onclick:()=>resolve('win')},'繼續'));
  }

  mount(root);drawTop();requestAnimationFrame(render);
  if(p.settings.auto)wait(300).then(autoCommands);else drawCmd();
 });
}

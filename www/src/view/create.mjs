// 標題、創角（照原作：選造型、取名、分 30 點、屬性 10 點）、開場（照原作：里謝里雅堡的召喚之間）。
import {h,mount,spriteCanvas,talk,toast,ask} from './ui.mjs';
import {G,go,save,load,wipe} from '../game.mjs';
import {createPlayer,addItem,jobTitle} from '../core/player.mjs';
import {PLACES} from '../data/places.mjs';
import {BP_KEYS,BP_NAMES,STAT_NAMES,CREATE_BP,ELEMS,ELEM_NAMES,derive,validElement,singleCapAt} from '../core/stats.mjs';
import {LOOKS} from '../data/looks.mjs';

export function showTitle(){
 const saved=load();
 // 繼續鈕下面寫職業和在哪裡（第 342 輪）
 mount(h('div',{class:'screen bg title',style:{'--bg':'url(./assets/scenes/temple.webp)'}},
  h('h1',{},'魔力寶貝'),h('p',{class:'sub'},'法蘭王國篇'),
  saved?h('button',{class:'primary',onclick:()=>{G.p=saved;try{go.town();}catch(e){toast('存檔有地方讀不懂：'+e.message,5000);}}},`繼續（${saved.name} Lv${saved.lv}）`,h('small',{},(()=>{try{const r=saved.rec;return `${jobTitle(saved)}・在${PLACES[saved.dungeon?.place||saved.place]?.name||'法蘭城'}`+(r?.win?`・${r.win} 勝${r.seen?.length?`・圖鑑 ${r.seen.length} 種`:''}`:'');}catch{return '';}})())):null,
  h('button',{class:saved?'':'primary',onclick:async()=>{if(saved&&!await ask('會覆蓋現在的存檔，確定重新開始？','重新開始'))return;showCreate();}},'新的旅程'),
  G.broken?h('p',{class:'small red'},'舊存檔讀不到，已另外備份起來（sanguo-cg-v1-broken），開新遊戲不會蓋掉它。'):null,
  h('p',{class:'small muted'},'試玩版：法蘭城、維諾亞村、就職、轉職、晉級。')));
}

// 想不到名字可以按「隨機」（◎ 自訂的名字表；第 343 輪）
const NAMES=['亞克','莉娜','凱因','蘿絲','雷歐','艾莉','菲爾','米亞','卡爾','諾娃','伊恩','希雅','路克','塔莉','奧斯','琳恩'];
const PRESETS=[['近戰',{vit:8,str:12,tgh:5,qui:5,mgc:0},'劍士、戰斧鬥士、騎士這類打人的'],['弓手',{vit:6,str:10,tgh:4,qui:10,mgc:0},'弓箭手，出手快、會閃'],['法師',{vit:8,str:0,tgh:5,qui:5,mgc:12},'魔術師、傳教士這類放魔法、補血的'],['平均',{vit:6,str:6,tgh:6,qui:6,mgc:6},'還沒決定職業']];
export function showCreate(){
 const st={name:'',look:LOOKS[0].id,bp:{vit:0,str:0,tgh:0,qui:0,mgc:0},elem:{earth:0,water:0,fire:0,wind:0}};
 const cap=singleCapAt(1);
 const root=h('div',{class:'screen bg create',style:{'--bg':'url(./assets/scenes/temple.webp)'}});
 const draw=()=>{
  const used=BP_KEYS.reduce((n,k)=>n+st.bp[k],0),eSum=ELEMS.reduce((n,k)=>n+st.elem[k],0),d=derive(Object.fromEntries(BP_KEYS.map(k=>[k,st.bp[k]*100])));
  const okE=validElement(st.elem);
  root.replaceChildren(
   h('h2',{class:'gold'},'創造角色'),
   h('div',{class:'panel col'},h('b',{},'造型'),h('div',{class:'looks'},...LOOKS.map(l=>h('button',{class:st.look===l.id?'on':'',onclick:()=>{st.look=l.id;draw();}},spriteCanvas(l.id,{w:64,h:80,height:70}),h('div',{class:'small'},`${l.name}（${l.sex}）`)))),
    h('div',{class:'row'},'名字',h('input',{maxlength:8,value:st.name,placeholder:'最多 8 個字',oninput:e=>st.name=e.target.value}),h('button',{class:'small',onclick:()=>{const l=NAMES.filter(n=>n!==st.name);st.name=l[Math.floor(Math.random()*l.length)];draw();}},'隨機'))),
   h('div',{class:'panel col'},h('div',{class:'row'},h('b',{class:'grow'},'基本點數'),h('span',{class:used===CREATE_BP?'green':'gold'},`剩 ${CREATE_BP-used} 點`),h('span',{class:'small muted'},`單項最多 ${cap}`)),
    ...BP_KEYS.map(k=>h('div',{class:'bp-row'},h('span',{},BP_NAMES[k]),h('b',{},st.bp[k]),h('span',{class:'small muted'},{vit:'生命、回復',str:'攻擊',tgh:'防禦',qui:'敏捷（出手順序、閃躲）',mgc:'魔力、精神'}[k]),
     h('button',{disabled:!st.bp[k],onclick:()=>{st.bp[k]--;draw();}},'−'),h('button',{disabled:used>=CREATE_BP||st.bp[k]>=cap,onclick:()=>{st.bp[k]++;draw();}},'+'))),
    // 不知道怎麼配的新手可以一鍵套用（◎ 自訂的建議配點；第 340 輪）
    h('div',{class:'row small'},'建議：',...PRESETS.map(([n,v,t])=>h('button',{class:'small',title:t,onclick:()=>{st.bp={...v};draw();toast(`${n}：${t}`);}},n))),
    h('div',{class:'small'},...['hp','mp','atk','def','agi','spr','rec'].map(s=>h('span',{style:{marginRight:'10px'}},`${STAT_NAMES[s]} ${d[s]}`)))),
   h('div',{class:'panel col'},h('div',{class:'row'},h('b',{class:'grow'},'屬性'),h('span',{class:okE?'green':'gold'},okE?'可以':`合計 ${eSum}/10`)),
    h('div',{class:'small muted'},'地水火風共 10 點，最多兩種，要相鄰：地水、水火、火風、風地。地剋水、水剋火、火剋風、風剋地。'),
    // 照現在分的屬性寫剋誰、被誰剋（第 344 輪）
    (ks=>ks.length?h('div',{class:'small gold'},ks.map(k=>{const i=ELEMS.indexOf(k);return `${ELEM_NAMES[k]} ${st.elem[k]}：剋${ELEM_NAMES[ELEMS[(i+1)%4]]}、被${ELEM_NAMES[ELEMS[(i+3)%4]]}剋`;}).join('；')):null)(ELEMS.filter(k=>st.elem[k]>0)),
    // 屬性一鍵：單一屬性 10 點，或隨機挑相鄰兩種分 10 點（第 341 輪）
    h('div',{class:'row small'},'快速：',...ELEMS.map(k=>h('button',{class:'small',onclick:()=>{st.elem=Object.fromEntries(ELEMS.map(x=>[x,x===k?10:0]));draw();}},`全${ELEM_NAMES[k]}`)),h('button',{class:'small',onclick:()=>{const i=Math.floor(Math.random()*4),a=ELEMS[i],b=ELEMS[(i+1)%4],n=Math.floor(Math.random()*11);st.elem=Object.fromEntries(ELEMS.map(x=>[x,x===a?n:x===b?10-n:0]));draw();}},'隨機')),
    ...ELEMS.map(k=>h('div',{class:'bp-row'},h('span',{},ELEM_NAMES[k]),h('b',{},st.elem[k]),h('span',{}),
     h('button',{disabled:!st.elem[k],onclick:()=>{st.elem[k]--;draw();}},'−'),h('button',{disabled:eSum>=10,onclick:()=>{st.elem[k]++;draw();}},'+')))),
   // 決定鈕寫還缺什麼（第 345 輪）
   h('div',{class:'row'},h('button',{onclick:showTitle},'返回'),h('span',{class:'grow'}),h('button',{class:'primary',onclick:()=>{
    const r=createPlayer({name:st.name,look:st.look,bp:st.bp,elem:st.elem});if(!r.ok){toast(r.msg,3000);return;}
    wipe();G.p=r.player;save();opening();}},(m=>m.length?`決定（${m.join('、')}）`:'決定')([used<CREATE_BP&&`點數還剩 ${CREATE_BP-used}`,!okE&&(eSum<10?`屬性還剩 ${10-eSum}`:'屬性不對')].filter(Boolean)))));
 };
 draw();mount(root);
}

const SAGE='yunzhonghe';
async function opening(){
 mount(h('div',{class:'screen bg',style:{'--bg':'url(./assets/scenes/temple.webp)'}},h('div',{class:'place-title'},h('h2',{},'里謝里雅堡・召喚之間'))));
 const n=G.p.name;
 await talk([
  ['召喚師',SAGE,`……醒了嗎，${n}。從另一個世界被召喚來的冒險者。`],
  ['召喚師',SAGE,'這裡是法蘭城里謝里雅堡的召喚之間。這片大陸上的魔物越來越多，國王陛下下令召喚異世界的冒險者。'],
  ['召喚師',SAGE,'不過你現在只是個遊民，什麼本事都沒有。先去城裡的職業公會問問，怎麼才能就職。'],
  ['召喚師',SAGE,'一個人走不遠。城裡酒吧有個叫蓋爾的傭兵，正想找人同行，去找他吧。'],
  ['召喚師',SAGE,'這幾瓶回復藥你帶著。走吧，法蘭城就在城堡外面。'],
 ]);
 addItem(G.p,'potion',3);save();toast('得到回復藥 ×3');go.town();
}

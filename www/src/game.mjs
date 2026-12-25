// 全遊戲共用：目前的角色、存檔、換畫面。存檔 key：localStorage 'sanguo-cg-v1'（改格式要遷移舊檔）。
import {stats,jobTitle} from './core/player.mjs';
import {h,bar,injTag} from './view/ui.mjs';
import {titleOf,JOBS,REP_START} from './data/jobs.mjs';
import {ITEMS,SLOTS} from './data/items.mjs';
import {BP_KEYS,expFor} from './core/stats.mjs';
import {officerStats} from './core/officer.mjs';
import {petStats} from './core/pet.mjs';
import {SKILLS} from './data/skills.mjs';
import {OFFICERS} from './data/officers.mjs';
import {MONSTERS} from './data/monsters.mjs';
export const SAVE_KEY='sanguo-cg-v1';
export const G={p:null};
export const go={}; // 各畫面在 main.mjs 註冊：title、create、town、map、field、battle
export function save(){try{localStorage.setItem(SAVE_KEY,JSON.stringify(G.p));}catch{}}
// 讀不到的存檔先另外備份到 sanguo-cg-v1-broken，免得按「新的旅程」就整個蓋掉（第 3 輪防呆）
export function load(){let s=null;try{s=localStorage.getItem(SAVE_KEY);if(!s)return null;const p=migrate(JSON.parse(s));if(p)return p;}catch{}
 try{if(s&&localStorage.getItem(SAVE_KEY+'-broken')!==s)localStorage.setItem(SAVE_KEY+'-broken',s);}catch{}G.broken=!!s;return null;}
// 改版刪掉或改了 id 的道具、技能、傭兵，舊存檔裡的就拿掉，不然打開狀態視窗會當掉
function prune(p){p.bag=(p.bag||[]).filter(x=>ITEMS[x?.id]);for(const k of Object.keys(p.equip||{}))if(p.equip[k]&&!ITEMS[p.equip[k]])p.equip[k]=null;
 p.skills=(p.skills||[]).filter(x=>SKILLS[x?.id]);for(const id of Object.keys(p.officers||{}))if(!OFFICERS[id])delete p.officers[id];p.party=(p.party||[]).filter(id=>OFFICERS[id]&&p.officers[id]);
 p.pets=(p.pets||[]).filter(x=>MONSTERS[x?.mon]);if(p.petOut&&!p.pets.some(x=>x.uid===p.petOut))p.petOut=null;
 if(!JOBS[p.job])p.job='none';return p;}
// 缺欄位或數字壞掉的舊存檔補回預設值，免得算出 NaN 或打開畫面當掉
function repair(p){
 for(const [k,d] of Object.entries({lv:1,exp:0,freeBp:0,rank:0,rep:REP_START,gold:0,luck:3}))if(!Number.isFinite(p[k]))p[k]=d;
 p.bp={...Object.fromEntries(BP_KEYS.map(k=>[k,0])),...(p.bp&&typeof p.bp==='object'?p.bp:{})};for(const k of BP_KEYS)if(!Number.isFinite(p.bp[k]))p.bp[k]=0;
 p.equip={...Object.fromEntries(SLOTS.map(k=>[k,null])),...(p.equip&&typeof p.equip==='object'?p.equip:{})};
 for(const k of ['elem','officers','flags','quests'])if(!p[k]||typeof p[k]!=='object')p[k]={};
 for(const k of ['skills','bag','party','pets'])if(!Array.isArray(p[k]))p[k]=[];return p;}
function migrate(p){if(!p||p.v!==1)return null;repair(p);prune(p);const fill=(o,t)=>{o.hp=Number.isFinite(o.hp)?Math.min(o.hp,t.maxHp):t.maxHp;o.mp=Number.isFinite(o.mp)?Math.min(o.mp,t.maxMp):t.maxMp;};fill(p,stats(p));
 for(const x of p.skills){if(!Number.isFinite(x.lv))x.lv=1;if(!Number.isFinite(x.exp))x.exp=0;}for(const x of p.bag)if(!Number.isFinite(x.n))x.n=1;
 for(const o of Object.values(p.officers)){if(!Number.isFinite(o.lv))o.lv=1;if(!Number.isFinite(o.inj))o.inj=0;if(!Number.isFinite(o.exp))o.exp=0;if(o.wins!=null&&!Number.isFinite(o.wins))delete o.wins;if(o.at!=null&&!Number.isFinite(o.at))delete o.at;if(o.xp!=null)o.xp=Array.isArray(o.xp)?o.xp.filter(v=>Number.isFinite(v)&&v>0).slice(-10):[];fill(o,officerStats(o.id,o.lv));}
 p.petSeq=Number.isFinite(p.petSeq)?p.petSeq:0;
 if(!p.rec||typeof p.rec!=='object')p.rec={win:0,lose:0,run:0,kills:0};for(const k of ['win','lose','run','kills'])if(!Number.isFinite(p.rec[k]))p.rec[k]=0;if(p.rec.best&&!(Array.isArray(p.rec.best)&&Number.isFinite(p.rec.best[1])))delete p.rec.best;if(p.rec.seen)p.rec.seen=Array.isArray(p.rec.seen)?p.rec.seen.filter(id=>MONSTERS[id]):[];if(p.rec.n)p.rec.n=typeof p.rec.n==='object'?Object.fromEntries(Object.entries(p.rec.n).filter(([id,v])=>MONSTERS[id]&&Number.isFinite(v))):{};if(p.rec.xpAt!=null&&typeof p.rec.xpAt!=='string')delete p.rec.xpAt;if(p.rec.px)p.rec.px=typeof p.rec.px==='object'?Object.fromEntries(Object.entries(p.rec.px).filter(([,v])=>Number.isFinite(v)&&v>=0)):{};if(p.rec.xp)p.rec.xp=Array.isArray(p.rec.xp)?p.rec.xp.filter(v=>Number.isFinite(v)&&v>=0).slice(-10):[];if(p.rec.at)p.rec.at=typeof p.rec.at==='object'?Object.fromEntries(Object.entries(p.rec.at).filter(([,v])=>Number.isFinite(v)&&v>=0)):{};
 for(const x of p.pets){const m=MONSTERS[x.mon];if(!Number.isFinite(x.lv))x.lv=1;if(!Number.isFinite(x.exp))x.exp=expFor(x.lv);x.name||=m.name;x.uid||='pet'+(++p.petSeq);
  if(!Array.isArray(x.grade)||x.grade.length!==m.grade.length||!x.grade.every(Number.isFinite))x.grade=[...m.grade];if(!Number.isFinite(x.inj))x.inj=0;if(x.from!=null&&typeof x.from!=='string')delete x.from;if(x.wins!=null&&!Number.isFinite(x.wins))delete x.wins;if(x.at!=null&&!Number.isFinite(x.at))delete x.at;if(x.xp!=null)x.xp=Array.isArray(x.xp)?x.xp.filter(v=>Number.isFinite(v)&&v>0).slice(-10):[];fill(x,petStats(x));}
 if(p.petOut&&!p.pets.some(x=>x.uid===p.petOut))p.petOut=p.pets[0]?.uid??null;p.settings||={speed:1,auto:false};p.flags||={};p.officers||={};p.party||=[];p.pets||=[];p.petOut??=null;p.quests||={};if(!Number.isFinite(p.inj))p.inj=0;delete p.repPool;delete p.repDay;return p;}
export function wipe(){try{localStorage.removeItem(SAVE_KEY);}catch{}}
// 上方狀態列
export function hud(...right){
 const p=G.p,s=stats(p);
 return h('div',{class:'hud'},
  h('span',{class:'name'},p.name),injTag(p.inj),h('span',{},`Lv${p.lv} ${jobTitle(p)}`),
  h('span',{},'生命 ',bar(p.hp,s.maxHp,'#c8463a'),` ${p.hp}/${s.maxHp}`),
  h('span',{},'魔力 ',bar(p.mp,s.maxMp,'#4f9ee8'),` ${p.mp}/${s.maxMp}`),
  h('span',{class:'gold'},`${p.gold} 金`),p.freeBp?h('button',{class:'link',onclick:()=>go.status?.()},`可配點 ${p.freeBp}`):null,
  h('span',{class:'spacer'}),...right);
}
export const repTitle=p=>titleOf(p.rep);

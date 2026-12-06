export const catalog={"standard":[{"limit":5000,"names":["Stockings","Bare feet","Armpits"]},{"limit":9000,"names":["Butt in panties","Pussy in panties"]},{"limit":9850,"names":["Boobs","BJ"]},{"limit":9999,"names":["Full nude"]},{"limit":10000,"names":["Golden Ticket"]}],"vip":[{"limit":5000,"names":["Tits pic","Nude Foot job video","Nude butt pic"]},{"limit":9000,"names":["Full nude pic","Bj video"]},{"limit":9850,"names":["Pussy pic","Dildo ride video"]},{"limit":9999,"names":["Custom video"]},{"limit":10000,"names":["Golden Ticket"]}],"femdom":[{"limit":5000,"names":["Stocking Pic","Feet Pic","Tip Prompt (Demo)","One Task"]},{"limit":8500,"names":["Start Challenge","Stop Challenge","Kneeling Pose"]},{"limit":9600,"names":["One Hard Task","Three Hard Tasks","Peach Pic"]},{"limit":9999,"names":["Extreme Task","Finale Challenge"]},{"limit":10000,"names":["Golden Ticket"]}]};
export const modes=['standard','vip','femdom','cards','vip_cards'];
export const aliases={wheel:'standard',vip_wheel:'vip',femdom_wheel:'femdom',cards:'cards',vip_cards:'vip_cards'};
const day=86400000;
export class GameError extends Error {}
export const normalize=u=>typeof u==='string'&&/^[A-Za-z0-9_]{1,32}$/.test(u)?u.toLowerCase():null;
export function uid(u){return Number.isSafeInteger(u?.id)&&u.id>0?String(u.id):null;}
export function initial(){return {balances:Object.fromEntries(modes.map(m=>[m,0])),golden:0,rounds:{},receipts:{}};}
function randint(max){
 if(globalThis.crypto?.getRandomValues){
  const a=new Uint32Array(1), ceiling=0x100000000-(0x100000000%max);
  do{globalThis.crypto.getRandomValues(a);}while(a[0]>=ceiling);
  return a[0]%max;
 }
 return Math.floor(Math.random()*max); // Demo-only fallback for isolate runtimes without Web Crypto.
}
function publishRound(r){return r.outcome==='ready'?{id:r.id,level:r.level,chosen:null,outcome:'ready',bombCount:r.bombs.length}:{...r,bombCount:r.bombs.length};}
export function publicState(p){return {balances:p.balances,golden:p.golden,rounds:Object.fromEntries(Object.entries(p.rounds).map(([k,r])=>[k,publishRound(r)]))};}
function debit(p,m){if(!p.balances[m])throw new GameError('NO_TICKETS');p.balances[m]--;}
function board(level,id){const solo=randint(3);return {id,level,bombs:level<=3?[solo]:[0,1,2].filter(i=>i!==solo),chosen:null,outcome:'ready'};}
export function mutation(p,{operation,mode,nonce,act,roundId,level,pick,count,now=Date.now()}){
 if(!modes.includes(mode))throw new GameError('Invalid game.');
 if(operation==='gate'){
  if(!Object.hasOwn(catalog,mode))throw new GameError('Invalid game.');
  if(!p.balances[mode])throw new GameError('NO_TICKETS');
  return publicState(p);
 }
 if(typeof nonce!=='string'||!/^\w{7,10}_(?:[a-f0-9]{32}|\d{1,16})$/.test(nonce))throw new GameError('Invalid request.');
 const orderedAt=parseInt(nonce.split('_')[0],36);
 if(!Number.isSafeInteger(orderedAt)||orderedAt<now-day||orderedAt>now+300000)throw new GameError('Request expired. Reopen the game.');
 const kind=[operation,mode,act,roundId,level,pick,count].join(':');
 for(const [key,e] of Object.entries(p.receipts))if(e.at<now-day-300000)delete p.receipts[key];
 const old=p.receipts[nonce];
 if(old){if(old.kind!==kind)throw new GameError('This request ID was already used.');return {...old.out,...publicState(p)};}
 if(Object.keys(p.receipts).length>=1100)throw new GameError('Daily game limit reached.');
 let out={};
 if(operation==='grant'){
  if(!Number.isSafeInteger(count)||count<1||p.balances[mode]+count>100)throw new GameError('Maximum: 100 tickets per game.');
  p.balances[mode]+=count;out={balance:p.balances[mode]};
 }else if(operation==='spin'&&Object.hasOwn(catalog,mode)){
  debit(p,mode);
  const roll=randint(10000),tier=catalog[mode].findIndex(g=>roll<g.limit),items=catalog[mode][tier].names;
  if(tier===4)p.golden++;
  out={result:{id:nonce,mode,tier,prize:items[randint(items.length)]}};
 }else if(operation==='cards'&&(mode==='cards'||mode==='vip_cards')){
  const old=p.rounds[mode],last=mode==='vip_cards'?6:5;
  if(act==='start'){
   if(!old){debit(p,mode);p.rounds[mode]=board(1,nonce);}
  }else{
   if(!old||old.id!==roundId||old.level!==level)throw new GameError('Refresh to see your current board.');
   if(act==='pick'){
    if(old.outcome!=='ready'||!Number.isInteger(pick)||pick<0||pick>2)throw new GameError('This card is already settled.');
    old.chosen=pick;old.outcome=old.bombs.includes(pick)?'loss':old.level===last?'win':'safe';
   }else if(act==='next'){
    if(old.outcome==='ready')throw new GameError('Pick a card first.');
    if(old.outcome==='safe')p.rounds[mode]=board(old.level+1,old.id);
    else{debit(p,mode);p.rounds[mode]=board(1,nonce);}
   }else throw new GameError('Invalid action.');
  }
  out={round:publishRound(p.rounds[mode])};
 }else throw new GameError('Invalid action.');
 p.receipts[nonce]={kind,out,at:orderedAt};
 return {...out,...publicState(p)};
}

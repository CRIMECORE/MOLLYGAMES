'use strict';
const {createServer}=require('node:http');
const {createHmac,randomInt,randomUUID,timingSafeEqual}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const html=readFileSync(join(__dirname,'index.html'),'utf8');
const catalog=JSON.parse(html.match(/<script id="molly-catalog" type="application\/json">([^<]+)<\/script>/)[1]);
const modes=['standard','vip','femdom','cards','vip_cards'];
const alias={wheel:'standard',vip_wheel:'vip',femdom_wheel:'femdom',cards:'cards',vip_cards:'vip_cards'};
const isWheel=m=>Object.hasOwn(catalog,m);
const name=u=>typeof u==='string'&&/^[A-Za-z0-9_]{1,32}$/.test(u)?u.toLowerCase():null;
const userId=u=>Number.isSafeInteger(u)&&u>0?String(u):null;
function failure(code,message){return Object.assign(new Error(message),{status:code});}
function same(a,b){const x=Buffer.from(a??''),y=Buffer.from(b??'');return x.length===y.length&&timingSafeEqual(x,y);}
function validateInit(raw,token,now=Date.now()){
 if(typeof raw!=='string'||raw.length>12000)throw failure(401,'Open the game from Telegram.');
 const p=new URLSearchParams(raw), keys=[...p.keys()];
 if(new Set(keys).size!==keys.length)throw failure(401,'Invalid Telegram session.');
 const hash=p.get('hash'),date=Number(p.get('auth_date'));
 if(!/^[0-9a-f]{64}$/i.test(hash||'')||!Number.isSafeInteger(date)||date<=0||date*1000>now+300000||date*1000<now-86400000)throw failure(401,'Telegram session expired. Reopen the game.');
 p.delete('hash');
 const check=[...p.entries()].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>k+'='+v).join('\n');
 const secret=createHmac('sha256','WebAppData').update(token).digest();
 const expected=createHmac('sha256',secret).update(check).digest('hex');
 if(!same(hash.toLowerCase(),expected))throw failure(401,'Invalid Telegram session.');
 let user;try{user=JSON.parse(p.get('user'));}catch{}
 const id=userId(user?.id);if(!id)throw failure(401,'Missing Telegram user.');
 return {id,username:name(user.username)};
}
function createStore(file){
 const db=new DatabaseSync(file);db.exec(`
 PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;
 CREATE TABLE IF NOT EXISTS players(id TEXT PRIMARY KEY, username TEXT UNIQUE);
 CREATE TABLE IF NOT EXISTS tickets(id TEXT NOT NULL, mode TEXT NOT NULL, balance INTEGER NOT NULL CHECK(balance BETWEEN 0 AND 100), PRIMARY KEY(id,mode));
 CREATE TABLE IF NOT EXISTS golden(id TEXT PRIMARY KEY, balance INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS actions(id TEXT NOT NULL, op TEXT NOT NULL, kind TEXT NOT NULL, mode TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(id,op));
 CREATE TABLE IF NOT EXISTS rounds(id TEXT NOT NULL, mode TEXT NOT NULL, state TEXT NOT NULL, PRIMARY KEY(id,mode));
 CREATE TABLE IF NOT EXISTS grants(update_id TEXT PRIMARY KEY, result TEXT NOT NULL);
 `);
 const q=sql=>db.prepare(sql);
 function tx(fn){db.exec('BEGIN IMMEDIATE');try{const out=fn();db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}}
 function register(u){tx(()=>{
  if(u.username)q('UPDATE players SET username=NULL WHERE username=? AND id<>?').run(u.username,u.id);
  q('INSERT INTO players VALUES(?,?) ON CONFLICT(id) DO UPDATE SET username=excluded.username').run(u.id,u.username);
 });}
 function status(id){
  const balances=Object.fromEntries(modes.map(m=>[m,0]));
  for(const row of q('SELECT mode,balance FROM tickets WHERE id=?').all(id))if(Object.hasOwn(balances,row.mode))balances[row.mode]=row.balance;
  const rounds={};for(const row of q('SELECT mode,state FROM rounds WHERE id=?').all(id))rounds[row.mode]=publicRound(JSON.parse(row.state));
  return {balances,golden:q('SELECT balance FROM golden WHERE id=?').get(id)?.balance??0,rounds};
 }
 function give(username,mode,count,updateId=null){return tx(()=>{
  if(updateId){const prev=q('SELECT result FROM grants WHERE update_id=?').get(updateId);if(prev)return JSON.parse(prev.result);}
  if(!username||!modes.includes(mode)||!Number.isSafeInteger(count)||count<1||count>100)throw failure(400,'Use /addspins @username wheel 3.');
  const row=q('SELECT id FROM players WHERE username=?').get(username);
  if(!row)throw failure(404,'Player not found. Ask them to open the game once.');
  const balance=q('SELECT balance FROM tickets WHERE id=? AND mode=?').get(row.id,mode)?.balance??0;
  if(balance+count>100)throw failure(409,'That game can hold at most 100 tickets.');
  q('INSERT INTO tickets VALUES(?,?,?) ON CONFLICT(id,mode) DO UPDATE SET balance=excluded.balance').run(row.id,mode,balance+count);
  const result={mode,balance:balance+count};
  if(updateId)q('INSERT INTO grants VALUES(?,?)').run(updateId,JSON.stringify(result));
  return result;
 });}
 function debit(id,mode){
  if(!q('UPDATE tickets SET balance=balance-1 WHERE id=? AND mode=? AND balance>0').run(id,mode).changes)throw failure(409,'NO_TICKETS');
 }
 function operation(id,op,kind,mode,fn){return tx(()=>{
  if(typeof op!=='string'||!/^[0-9a-f]{32}$/.test(op))throw failure(400,'Invalid operation.');
  const prev=q('SELECT kind,mode,payload FROM actions WHERE id=? AND op=?').get(id,op);
  if(prev){
   if(prev.kind!==kind||prev.mode!==mode)throw failure(409,'Operation ID already used.');
   return {...JSON.parse(prev.payload),...status(id)};
  }
  const out=fn();
  q('INSERT INTO actions VALUES(?,?,?,?,?)').run(id,op,kind,mode,JSON.stringify(out));
  return {...out,...status(id)};
 });}
 function saveRound(id,mode,round){q('INSERT INTO rounds VALUES(?,?,?) ON CONFLICT(id,mode) DO UPDATE SET state=excluded.state').run(id,mode,JSON.stringify(round));}
 function roundFor(id,mode){const r=q('SELECT state FROM rounds WHERE id=? AND mode=?').get(id,mode);return r?JSON.parse(r.state):null;}
 function spin(id,mode,op){return operation(id,op,'spin',mode,()=>{
  debit(id,mode);
  const roll=randomInt(10000),tier=catalog[mode].findIndex(g=>roll<g.limit),names=catalog[mode][tier].names;
  if(tier===4)q('INSERT INTO golden VALUES(?,1) ON CONFLICT(id) DO UPDATE SET balance=golden.balance+1').run(id);
  return {result:{id:op,mode,prize:names[randomInt(names.length)],tier}};
 });}
 function cards(id,mode,{op,act,roundId,level,pick}){return operation(id,op,'cards-'+act,mode,()=>{
  const old=roundFor(id,mode), last=mode==='cards'?5:6;
  let round;
  if(act==='start'){
   if(old)return {round:publicRound(old)};
   debit(id,mode);round=board(1);
  }else if(act==='pick'){
   if(!old||old.id!==roundId||old.level!==level||old.outcome!=='ready')throw failure(409,'Refresh to see your current board.');
   if(!Number.isInteger(pick)||pick<0||pick>2)throw failure(400,'Invalid card.');
   round={...old,chosen:pick,outcome:old.bombs.includes(pick)?'loss':old.level===last?'win':'safe'};
  }else if(act==='next'){
   if(!old||old.id!==roundId||old.level!==level||old.outcome==='ready')throw failure(409,'Refresh to see your current board.');
   if(old.outcome==='safe')round=board(old.level+1,old.id);
   else{debit(id,mode);round=board(1);}
  }else throw failure(400,'Invalid card action.');
  saveRound(id,mode,round);return {round:publicRound(round)};
 });}
 function checkGate(id,mode){if(!status(id).balances[mode])throw failure(409,'NO_TICKETS');return status(id);}
 return {db,register,status,give,spin,cards,checkGate};
}
function board(level,id=randomUUID()){const solo=randomInt(3);return {id,level,bombs:level<=3?[solo]:[0,1,2].filter(i=>i!==solo),outcome:'ready',chosen:null};}
function publicRound(r){return r.outcome==='ready'?{id:r.id,level:r.level,chosen:null,outcome:'ready',bombCount:r.bombs.length}:{...r,bombCount:r.bombs.length};}
function buildServer({store,token='',secret='',admins=[],local=false,sendReply=null,page=html}){
 if(!local&&(!token||!secret||!admins.length))throw Error('Telegram mode requires BOT_TOKEN, WEBHOOK_SECRET, ADMIN_IDS.');
 if(!local&&!/^[A-Za-z0-9_-]{16,256}$/.test(secret))throw Error('WEBHOOK_SECRET must have 16–256 safe characters.');
 const launchPage=page.replace('<!--TELEGRAM_SDK-->',local?'':'<script defer src="https://telegram.org/js/telegram-web-app.js"></script>');
 const reply=sendReply||(async (chat,text)=>{
  const r=await fetch('https://api.telegram.org/bot'+token+'/sendMessage',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:chat,text}),signal:AbortSignal.timeout(8000)});
  if(!r.ok)throw Error('Telegram reply failed.');
 });
 function auth(req){return local?{id:'1',username:'demo'}:validateInit(req.headers['x-telegram-init-data'],token);}
 const header={'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer'};
 return createServer(async (req,res)=>{
  function json(code,value){res.writeHead(code,{...header,'content-type':'application/json; charset=utf-8'});res.end(JSON.stringify(value));}
  try{
   if(req.method==='GET'&&req.url==='/health')return json(200,{ok:true,service:'mollygames-arcade-staging'});
   if(req.method==='GET'&&req.url==='/'){res.writeHead(200,{...header,'content-type':'text/html; charset=utf-8'});return res.end(launchPage);}
   if(req.method==='POST'&&req.url==='/telegram/webhook'&&!local){
    if(!same(req.headers['x-telegram-bot-api-secret-token'],secret))throw failure(403,'Forbidden');
    const update=await body(req),m=update?.message;
    if(!m||m.chat?.type!=='private'||typeof m.text!=='string'||!userId(m.from?.id))return json(200,{ok:true});
    const from=userId(m.from.id);
    if(/^\/start(?:\s|$)/i.test(m.text)){store.register({id:from,username:name(m.from.username)});return json(200,{ok:true});}
    if(!/^\/addspins(?:@[\w]+)?(?:\s|$)/i.test(m.text)||!admins.includes(from))return json(200,{ok:true});
    const match=m.text.trim().match(/^\/addspins(?:@[\w]+)?\s+@([\w]{1,32})\s+(\w+)\s+([1-9]\d{0,2})$/i);
    let replyText;
    try{
     if(!match||!Number.isSafeInteger(update.update_id))throw failure(400,'Use /addspins @username wheel 3.');
     const [,u,which,n]=match,mode=Object.hasOwn(alias,which.toLowerCase())?alias[which.toLowerCase()]:null;
     const r=store.give(name(u),mode,Number(n),String(update.update_id));replyText='@'+u+' · '+which+' balance: '+r.balance;
    }catch(e){if(!e.status)throw e;replyText=e.message;}
    try{await reply(m.chat.id,replyText);}catch{console.warn('Could not deliver an admin confirmation.');}
    return json(200,{ok:true});
   }
   if(req.method==='GET'&&req.url==='/api/status'){const u=auth(req);store.register(u);return json(200,store.status(u.id));}
   if(req.method==='POST'&&['/api/gate','/api/spin','/api/cards'].includes(req.url)){
    const u=auth(req),data=await body(req);if(!modes.includes(data?.mode))throw failure(400,'Invalid game.');
    store.register(u);
    if(req.url==='/api/gate'&&isWheel(data.mode))return json(200,store.checkGate(u.id,data.mode));
    if(req.url==='/api/spin'&&isWheel(data.mode))return json(200,store.spin(u.id,data.mode,data.op));
    if(req.url==='/api/cards'&&!isWheel(data.mode))return json(200,store.cards(u.id,data.mode,data));
    throw failure(400,'Invalid action.');
   }
   return json(404,{error:'Not found.'});
  }catch(e){if(!res.headersSent)json(e.status||500,{error:e.status?e.message:'Server error.'});}
 });
}
async function body(req){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))throw failure(415,'Expected JSON.');
 let s='';req.setEncoding('utf8');for await(const x of req){s+=x;if(s.length>16384)throw failure(413,'Request too large.');}
 try{return JSON.parse(s);}catch{throw failure(400,'Invalid JSON.');}
}
module.exports={createStore,buildServer,validateInit};
if(require.main===module){
 const local=process.env.MG_LOCAL==='1'||process.argv[2]==='grant';
 const store=createStore(process.env.DB_FILE||join(__dirname,'arcade-stage.sqlite'));
 if(process.argv[2]==='grant'){
  if(process.env.MG_LOCAL!=='1')throw Error('The CLI is local-only. Set MG_LOCAL=1.');
  const [, , ,u,m,n]=process.argv;const mode=Object.hasOwn(alias,m??'')?alias[m]:null;
  console.log(store.give(name(u?.replace(/^@/,'')),mode,Number(n)));store.db.close();
 }else{
  const server=buildServer({store,local,token:process.env.BOT_TOKEN,secret:process.env.WEBHOOK_SECRET,admins:(process.env.ADMIN_IDS||'').split(',').map(s=>s.trim()).filter(s=>/^\d+$/.test(s))});
  const port=Number(process.env.PORT||4180);
  server.listen(port,local?'127.0.0.1':(process.env.HOST||'0.0.0.0'),()=>console.log('MollyGames staging listening on '+port));
 }
}

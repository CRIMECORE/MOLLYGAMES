import {createServer} from 'node:http';
import {createHmac,timingSafeEqual} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';
import {GameError,aliases,uid,mutation} from './game.mjs';
import {connectDatabase} from './postgres.mjs';

const expectedBot='mollygamebot',adminHandle='crazygamegirl';
const page=readFileSync(new URL('./index.html',import.meta.url),'utf8').replace('<!--TELEGRAM_SDK-->','<script defer src="https://telegram.org/js/telegram-web-app.js"></script>');
const bad=(status,message)=>Object.assign(new Error(message),{status});
function safeEqual(a,b){const x=Buffer.from(a??''),y=Buffer.from(b??'');return x.length===y.length&&timingSafeEqual(x,y);}
export function verifyInit(raw,token,now=Date.now()){
 if(typeof raw!=='string'||raw.length>12000)throw bad(401,'Open the game from Telegram.');
 const p=new URLSearchParams(raw), keys=[...p.keys()];
 if(new Set(keys).size!==keys.length)throw bad(401,'Invalid Telegram session.');
 const hash=p.get('hash'),date=Number(p.get('auth_date'));
 if(!/^[a-f0-9]{64}$/i.test(hash||'')||!Number.isSafeInteger(date)||date<=0||date*1000>now+300000||date*1000<now-86400000)
  throw bad(401,'Telegram session expired. Reopen the game.');
 p.delete('hash');
 const payload=[...p].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>k+'='+v).join('\n');
 const secret=createHmac('sha256','WebAppData').update(token).digest();
 if(!safeEqual(hash.toLowerCase(),createHmac('sha256',secret).update(payload).digest('hex')))throw bad(401,'Invalid Telegram session.');
 let user;try{user=JSON.parse(p.get('user'));}catch{}
 if(!uid(user))throw bad(401,'Missing Telegram user.');return user;
}
async function input(req){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))throw bad(415,'Expected JSON.');
 let s='';req.setEncoding('utf8');
 for await(const x of req){s+=x;if(s.length>16000)throw bad(413,'Request too large.');}
 try{return JSON.parse(s);}catch{throw bad(400,'Invalid JSON.');}
}
const auditModes={standard:'Classic Wheel',vip:'VIP Wheel',femdom:'Femdom Wheel',cards:'Bomb Cards',vip_cards:'VIP Cards'};
const auditRewards={cards:['Shoes','Socks','T-shirt','Skirt','Bra'],vip_cards:['Opening Scene','VIP Close-up','Special Scene','VIP Feature','Encore','Exclusive Finale']};
export function auditOutcome(u,data,operation,previous,result){
 const who=(normalizeUsername(u.username)?'@'+u.username+' · ':'')+'ID '+uid(u);
 const title=auditModes[data.mode];
 if(!title)return null;
 if(operation==='spin'&&result.result)return '🎡 '+title+'\n'+who+'\nPrize: '+result.result.prize;
 if(operation!=='cards'||!auditRewards[data.mode]||!result.round)return null;
 const {round}=result;
 if(round.id!==previous?.id&&round.outcome==='ready')return '🃏 '+title+'\n'+who+'\nRound started';
 if(data.act!=='pick')return null;
 if(round.outcome==='loss')return '💣 '+title+'\n'+who+'\nLevel '+round.level+' / card '+(round.chosen+1)+': bomb';
 const reward=auditRewards[data.mode][round.level-1];
 if(reward&&(round.outcome==='safe'||round.outcome==='win'))
  return '🃏 '+title+'\n'+who+'\nLevel '+round.level+' / card '+(round.chosen+1)+': '+reward+(round.outcome==='win'?' · round completed':'');
 return null;
}
const normalizeUsername=v=>typeof v==='string'&&/^[A-Za-z0-9_]{1,32}$/.test(v);

export function buildHttp(store,token){
 const headers={'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer'};
 return createServer(async(req,res)=>{
  function json(code,value){res.writeHead(code,{...headers,'content-type':'application/json; charset=utf-8'});res.end(JSON.stringify(value));}
  try{
   const route=req.url?.split('?')[0];
   if(req.method==='GET'&&route==='/health')return json(200,{ok:true,service:'mollygames-bothost'});
   if(req.method==='GET'&&route==='/'){res.writeHead(200,{...headers,'content-type':'text/html; charset=utf-8'});return res.end(page);}
   if(req.method==='GET'&&route==='/api/status'){
    const u=verifyInit(req.headers['x-telegram-init-data'],token);const id=uid(u);
    await store.register(id,u.username);return json(200,await store.state(id));
   }
   if(req.method==='POST'&&['/api/gate','/api/spin','/api/cards'].includes(route)){
    const u=verifyInit(req.headers['x-telegram-init-data'],token),id=uid(u),data=await input(req);
    const operation=route.slice(5);
    if(operation==='gate'){
     if(!['standard','vip','femdom'].includes(data?.mode))throw bad(400,'Invalid game.');
     const state=await store.state(id);if(!state.balances[data.mode])throw bad(409,'NO_TICKETS');return json(200,state);
    }
    return json(200,await store.change(id,p=>{
     const replay=Object.hasOwn(p.receipts,data?.op),previous=p.rounds[data?.mode];
     const result=mutation(p,{...data,operation,nonce:data?.op});
     return {result,event:replay?null:auditOutcome(u,data,operation,previous,result)};
    },true));
   }
   return json(404,{error:'Not found.'});
  }catch(e){
   if(!res.headersSent)json(e.status||(e instanceof GameError?409:500),{error:e.status||e instanceof GameError?e.message:'Server error.'});
   if(!e.status&&!(e instanceof GameError))console.warn('Arcade request failed.');
  }
 });
}
export function menuUrl(value){
 if(!value)return null;
 const u=new URL(value.startsWith('https://')?value:'https://'+value);
 if(u.protocol!=='https:'||u.username||u.password||u.port||u.pathname!=='/'||u.search||u.hash)throw Error('Set APP_URL to the root HTTPS address of your Mini App.');
 return u.href;
}
export function botHandler(store,api,appUrl){
 return async function handle(update){
  const msg=update?.message,id=uid(msg?.from);
  if(!id||msg.chat?.type!=='private'||String(msg.chat.id)!==id||typeof msg.text!=='string')return;
  const text=msg.text.trim();
  const reply=(text,extra={})=>api('sendMessage',{chat_id:msg.chat.id,text,...extra});
  if(/^\/start(?:\s|$)/i.test(text)){
   await store.register(id,msg.from.username);
   const extra=appUrl?{reply_markup:{inline_keyboard:[[{text:'Play',web_app:{url:appUrl}}]]}}:{};
   return reply('Open Play to enter Molly Games.',extra);
  }
  if(text==='/myid')return reply('Telegram ID: '+id);
  if(text==='/claimadmin'){
   if(msg.from.username?.toLowerCase()!==adminHandle)return reply('This account is not configured as administrator.');
   if(!await store.claim(id))return reply('An administrator is already set.');
   return reply('You are now the Molly Games administrator.');
  }
  if(!/^\/addspins(?:\s|$)/i.test(text)||await store.owner()!==id)return;
  try{
   const m=text.match(/^\/addspins\s+(@[a-z0-9_]{1,32}|\d{1,16})\s+(\w+)\s+([1-9]\d{0,2})$/i),key=m?.[2]?.toLowerCase();
   if(!m||!Object.hasOwn(aliases,key))throw new GameError('Use /addspins @username wheel 3.');
   const target=await store.resolveTarget(m[1]);if(!target)throw new GameError('Player not found. Ask them to open the app once.');
   const time=Number(msg.date)*1000;if(!Number.isSafeInteger(update.update_id)||!Number.isSafeInteger(time))throw new GameError('Missing Telegram update ID.');
   const mode=aliases[key],nonce=time.toString(36)+'_'+update.update_id;
   const result=await store.change(target,p=>mutation(p,{operation:'grant',mode,nonce,count:Number(m[3])}));
   return reply(m[1]+' · '+key+' balance: '+result.balances[mode]);
  }catch(e){if(e instanceof GameError)return reply(e.message);throw e;}
 };
}
function telegram(token){
 return async function api(method,args={},timeout=12000){
  let res,data;
  try{
   res=await fetch('https://api.telegram.org/bot'+token+'/'+method,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(timeout)});
   data=await res.json();
  }catch{throw Error('Telegram could not be reached for '+method+'.');}
  if(!res.ok||!data.ok)throw bad(data.error_code||res.status,'Telegram API rejected '+method+' ('+(data.error_code||res.status)+').');
  return data.result;
 };
}
async function main(){
 const token=process.env.BOT_TOKEN;
 if(!token||!/^\d+:[A-Za-z0-9_-]+$/.test(token))throw Error('Set BOT_TOKEN for @mollygamebot in BotHost.');
 if(!process.env.DATABASE_URL)throw Error('Set DATABASE_URL from the Supabase Session pooler.');
 const api=telegram(token),me=await api('getMe');
 if(me?.username?.toLowerCase()!==expectedBot)throw Error('This token is not for @mollygamebot. Nothing changed.');
 const hook=await api('getWebhookInfo');
 if(hook?.url)throw Error('This bot has an active webhook. Turn off the other deployment before starting BotHost.');
 const {pool,store}=connectDatabase(process.env.DATABASE_URL,process.env.SUPABASE_SSL_CERT);
 pool.on('error',()=>console.warn('Supabase idle connection dropped.'));
 try{await store.init();}catch(e){const code=/^[A-Z0-9_]+$/.test(e.code||'')?e.code:'DB_CONNECT';await pool.end();throw Error('Supabase setup failed ('+code+'). Check the Session pooler URL and TLS certificate.');}
 const appUrl=menuUrl(process.env.APP_URL||process.env.DOMAIN), server=buildHttp(store,token),handle=botHandler(store,api,appUrl);
 const port=Number(process.env.PORT||3000);
 await new Promise((r,j)=>server.listen(port,'0.0.0.0',r).once('error',j));
 console.log('Molly Games listening on '+port+' with Supabase schema mollygames_v2.');
 if(appUrl){
  try{const prior=await api('getChatMenuButton');if(prior?.type!=='web_app'||prior.web_app?.url===appUrl)
   await api('setChatMenuButton',{menu_button:{type:'web_app',text:'Play',web_app:{url:appUrl}}});
   else console.warn('A different Play URL is already set; update it manually in BotFather if intended.');
  }catch{console.warn('Could not set the Play button automatically. Use /setmenubutton in BotFather.');}
 }
 const signal=new AbortController();
 for(const sig of ['SIGTERM','SIGINT'])process.once(sig,()=>{signal.abort();server.close();});
 const auditWorker=(async()=>{
  while(!signal.signal.aborted){
   try{
    const owner=await store.owner();
    if(!owner||!await store.sendAudit(text=>api('sendMessage',{chat_id:owner,text})))
     await sleep(3000,undefined,{signal:signal.signal});
   }catch(e){if(!signal.signal.aborted){console.warn('Admin result notification will retry.');await sleep(3000);}}
  }
 })();
 let offset=0;
 while(!signal.signal.aborted){
  try{
   const updates=await api('getUpdates',{offset,timeout:25,allowed_updates:['message']},35000);
   for(const update of updates){
    if(signal.signal.aborted)break;
    await handle(update);offset=update.update_id+1;
   }
  }catch(e){
   if(e.status===409){console.warn('Telegram polling conflict: stop the other host or disable the previous webhook.');}
   else console.warn('Telegram listener will retry.');
   await sleep(2000);
  }
 }
 await auditWorker;
 await pool.end();
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error(e.message);process.exitCode=1;});

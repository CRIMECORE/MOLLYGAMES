'use strict';
const {setTimeout}=require('node:timers/promises');

async function connect({token,secret,botUsername,url,request=fetch,wait=setTimeout,log=console.log}){
 if(!/^\d+:[A-Za-z0-9_-]+$/.test(token||''))throw Error('Set BOT_TOKEN in your environment.');
 if(!/^[A-Za-z0-9_-]{16,256}$/.test(secret||''))throw Error('Set the same WEBHOOK_SECRET on host and locally.');
 const expected=(botUsername||'').replace(/^@/,'').toLowerCase();
 if(!/^[a-z0-9_]{5,32}$/.test(expected))throw Error('Set TEST_BOT_USERNAME to your separate bot username.');
 const app=new URL(url);
 if(app.protocol!=='https:'||app.username||app.password||app.search||app.hash||app.pathname!=='/'||app.port)throw Error('The Mini App must use an HTTPS origin at its root.');
 const webhook=new URL('/telegram/webhook',app).href;
 async function telegram(method,payload={}){
  let res,data;
  try{
   res=await request('https://api.telegram.org/bot'+token+'/'+method,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(12000)});
   data=await res.json();
  }catch{throw Error('Telegram request failed: '+method);}
  if(!res.ok||!data.ok)throw Error('Telegram rejected '+method+' ('+(data.error_code||res.status)+').');
  return data.result;
 }
 const bot=await telegram('getMe');
 if(!bot?.is_bot||bot.username?.toLowerCase()!==expected)throw Error('Token belongs to a different bot. No settings changed.');
 const prior=await telegram('getWebhookInfo');
 if(prior?.url&&prior.url!==webhook)throw Error('This bot already has a different webhook. No settings changed.');
 const existing=await telegram('getChatMenuButton');
 if(existing?.type==='web_app'&&existing.web_app?.url!==app.href)throw Error('This bot already has a different Mini App menu. No settings changed.');
 let healthy=false;
 for(let i=0;i<4&&!healthy;i++){
  try{
   const health=await request(new URL('/health',app).href,{signal:AbortSignal.timeout(17000)});
   const data=await health.json();
   healthy=health.ok&&data.service==='mollygames-arcade-staging';
  }catch{}
  if(!healthy&&i<3)await wait(3000);
 }
 if(!healthy)throw Error('The hosted staging app did not pass its health check. No Telegram settings changed.');
 await telegram('setWebhook',{url:webhook,secret_token:secret,allowed_updates:['message']});
 await telegram('setChatMenuButton',{menu_button:{type:'web_app',text:'Play',web_app:{url:app.href}}});
 const [after,menu]=await Promise.all([telegram('getWebhookInfo'),telegram('getChatMenuButton')]);
 if(after?.url!==webhook||menu?.web_app?.url!==app.href)throw Error('Telegram did not confirm both settings.');
 log('Verified test bot menu and webhook: https://t.me/'+bot.username);
 return {username:bot.username,webhook,menuUrl:app.href};
}
async function findAdmin({token,botUsername,probe,request=fetch,log=console.log}){
 if(!/^\d+:[A-Za-z0-9_-]+$/.test(token||'')||!/^mg_[A-Za-z0-9_-]{12,60}$/.test(probe||''))throw Error('Set BOT_TOKEN and a private ADMIN_PROBE beginning with mg_, followed by at least 12 letters or numbers.');
 const expected=(botUsername||'').replace(/^@/,'').toLowerCase();
 if(!/^[a-z0-9_]{5,32}$/.test(expected))throw Error('Set TEST_BOT_USERNAME.');
 async function get(method,payload={}){
  let res,data;
  try{res=await request('https://api.telegram.org/bot'+token+'/'+method,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(10000)});data=await res.json();}
  catch{throw Error('Telegram request failed: '+method);}
  if(!res.ok||!data.ok)throw Error('Telegram rejected '+method+'.');return data.result;
 }
 const bot=await get('getMe');
 if(!bot?.is_bot||bot.username?.toLowerCase()!==expected)throw Error('Token belongs to a different bot.');
 if((await get('getWebhookInfo'))?.url)throw Error('Do this before setting up the test webhook.');
 const updates=await get('getUpdates',{limit:100,timeout:0,allowed_updates:['message']});
 const ids=new Set(updates.map(x=>x.message).filter(m=>m?.chat?.type==='private'&&m.chat.id===m.from?.id&&Number.isSafeInteger(m.from.id)&&m.text?.trim()==='/start '+probe&&m.date>=Math.floor(Date.now()/1000)-900).map(m=>m.from.id));
 if(ids.size!==1)throw Error('Send the exact private /start message to this test bot, then retry.');
 const id=[...ids][0];log('Your ADMIN_IDS value: '+id);return id;
}
module.exports={connect,findAdmin};
if(require.main===module){
 const opts={token:process.env.BOT_TOKEN,secret:process.env.WEBHOOK_SECRET,botUsername:process.env.TEST_BOT_USERNAME,url:process.env.APP_URL,probe:process.env.ADMIN_PROBE};
 const run=process.argv[2]==='--find-admin'?findAdmin:connect;
 run(opts).catch(e=>{console.error(e.message);process.exitCode=1;});
}

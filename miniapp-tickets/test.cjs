'use strict';
const a=require('node:assert/strict');
const {createHmac,randomBytes}=require('node:crypto');
const {createStore,buildServer,validateInit}=require('./server.cjs');
const token='123456:test-token', secret='test_Webhook_secret_123';
const id=()=>randomBytes(16).toString('hex');
function signed(u,authDate=Math.floor(Date.now()/1000)){
 const p=new URLSearchParams({auth_date:String(authDate),user:JSON.stringify(u)});
 const key=createHmac('sha256','WebAppData').update(token).digest();
 const check=[...p].sort().map(([k,v])=>k+'='+v).join('\n');
 p.set('hash',createHmac('sha256',key).update(check).digest('hex'));return p.toString();
}
(async()=>{
 const user={id:10,username:'Fan'}, stranger={id:20,username:'Other'};
 a.equal(validateInit(signed(user),token).id,'10');
 a.throws(()=>validateInit(signed(user,1),token),/expired/);
 a.throws(()=>validateInit(signed(user).replace('Fan','Fraud'),token),/Invalid/);
 const db=createStore(':memory:'),replies=[];
 const srv=buildServer({store:db,token,secret,admins:['42'],sendReply:async(_,t)=>replies.push(t)});
 await new Promise((r,j)=>srv.listen(0,'127.0.0.1',r).once('error',j));
 const host='http://127.0.0.1:'+srv.address().port;
 async function request(path,body,headers={}){
  const r=await fetch(host+path,{headers:{...headers,...(body?{'content-type':'application/json'}:{})},...(body?{method:'POST',body:JSON.stringify(body)}:{})});
  return {status:r.status,data:await r.json()};
 }
 const api=(p,b,u=user)=>request('/api/'+p,b,{'x-telegram-init-data':signed(u)});
 const grant=(update,text,who=42,webSecret=secret)=>request('/telegram/webhook',{update_id:update,message:{chat:{id:who,type:'private'},from:{id:who},text}},{'x-telegram-bot-api-secret-token':webSecret});
 try{
  a.equal((await request('/api/status')).status,401);
  a.equal((await api('status')).data.balances.standard,0);
  a.equal((await api('gate',{mode:'standard'})).data.error,'NO_TICKETS');
  a.equal((await grant(10,'/addspins @fan wheel 2',42,'wrong')).status,403);
  await grant(11,'/addspins @fan wheel 2',20);
  a.equal((await api('status')).data.balances.standard,0);
  await grant(12,'/addspins @fan wheel 2');await grant(12,'/addspins @fan wheel 2');
  const balance=(await api('status')).data.balances;
  a.deepEqual(balance,{standard:2,vip:0,femdom:0,cards:0,vip_cards:0});
  a.match(replies.at(-1),/balance: 2/);
  a.equal((await api('gate',{mode:'standard'},stranger)).status,409);
  a.equal((await api('gate',{mode:'vip'})).status,409);
  a.equal((await api('cards',{mode:'cards',act:'start',op:id()})).status,409);
  const op=id(), spins=await Promise.all([api('spin',{mode:'standard',op}),api('spin',{mode:'standard',op})]);
  a.deepEqual(spins[0].data.result,spins[1].data.result);
  a.equal((await api('status')).data.balances.standard,1);
  a.equal((await api('spin',{mode:'vip',op})).status,409);
  await grant(13,'/addspins @fan cards 1');
  const started=await api('cards',{mode:'cards',act:'start',op:id()});
  a.equal(started.status,200);a.equal(started.data.balances.cards,0);
  a.equal(started.data.round.bombCount,1);a.equal(started.data.round.bombs,undefined);
  const continued=await api('cards',{mode:'cards',act:'start',op:id()});
  a.equal(continued.data.round.id,started.data.round.id);
  const args={mode:'cards',act:'pick',roundId:started.data.round.id,level:1,pick:0,op:id()};
  const picked=await api('cards',args),repeat=await api('cards',args);
  a.deepEqual(picked.data.round,repeat.data.round);
  a.equal((await api('cards',{...args,op:id()})).status,409);
  a.equal((await api('status')).data.balances.vip_cards,0);
  console.log('PASS: signed identity, admin access, webhook replay, isolated balances, duplicate spin, card resume and one pick per level.');
 }finally{srv.closeAllConnections();srv.close();db.db.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
import assert from 'node:assert/strict';
import {createHmac,randomBytes} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {connectDatabase,createStore,poolOptions} from './postgres.mjs';
import {buildHttp,botHandler,verifyInit,menuUrl} from './index.js';
const token='123:mock-token', u={id:22,username:'Fan22'}, admin={id:23,username:'crazygamegirl'}, other={id:24,username:'old_admin'};
function signed(user,date=Math.floor(Date.now()/1000)){
 const p=new URLSearchParams({auth_date:String(date),user:JSON.stringify(user)});
 const key=createHmac('sha256','WebAppData').update(token).digest();
 p.set('hash',createHmac('sha256',key).update([...p].sort().map(([k,v])=>k+'='+v).join('\n')).digest('hex'));return p.toString();
}
const op=()=>Date.now().toString(36)+'_'+randomBytes(16).toString('hex');
const pg=new PGlite();
const q={query:(sql,args)=>args.length?pg.query(sql,args).then(r=>({...r,rowCount:r.affectedRows})):pg.exec(sql).then(r=>({...r.at(-1),rowCount:r.at(-1)?.affectedRows}))};
await pg.exec("CREATE TABLE public.user_access(id int primary key, tries_left int); INSERT INTO public.user_access VALUES (1, 77);");
const store=createStore(q);await store.init();await store.init();
assert.equal((await pg.query('SELECT tries_left FROM public.user_access')).rows[0].tries_left,77);
assert.equal(poolOptions('postgresql://test:abc@example.test/db?sslmode=disable').ssl.rejectUnauthorized,true);
assert.equal(menuUrl('sample.bothost.ru'),'https://sample.bothost.ru/');
assert.throws(()=>verifyInit(signed(u).replace('Fan22','Fake'),token),/Invalid/);
const events=[];const handle=botHandler(store,async(m,p)=>events.push([m,p]),'https://sample.bothost.ru/');
const msg=(user,text,id)=>handle({update_id:id,message:{date:Math.floor(Date.now()/1000),chat:{id:user.id,type:'private'},from:user,text}});
const srv=buildHttp(store,token);
await new Promise((resolve,reject)=>srv.listen(0,'127.0.0.1',resolve).once('error',reject));
const app='http://127.0.0.1:'+srv.address().port;
async function api(path,body,user=u){
 const r=await fetch(app+path,{headers:{'X-Telegram-Init-Data':signed(user),...(body?{'Content-Type':'application/json'}:{})},...(body?{method:'POST',body:JSON.stringify(body)}:{})});
 return [r.status,await r.json()];
}
try{
 assert.equal((await (await fetch(app+'/health')).json()).service,'mollygames-bothost');
 await api('/api/status');
 await msg(other,'/claimadmin',1);await msg(other,'/addspins @fan22 wheel 9',2);assert.equal((await store.state('22')).balances.standard,0);
 await msg(admin,'/claimadmin',3);await msg(admin,'/addspins @Fan22 wheel 2',4);await msg(admin,'/addspins @Fan22 wheel 2',4);
 assert.deepEqual((await store.state('22')).balances,{standard:2,vip:0,femdom:0,cards:0,vip_cards:0});
 assert.equal((await api('/api/gate',{mode:'vip'}))[0],409);
 const request={mode:'standard',op:op()};
 const [a,b]=await Promise.all([api('/api/spin',request),api('/api/spin',request)]);
 assert.equal(a[0],200);assert.deepEqual(a[1].result,b[1].result);assert.equal((await store.state('22')).balances.standard,1);
 await msg({...admin,username:'renamed'},'/addspins @fan22 cards 1',5);
 const start=await api('/api/cards',{mode:'cards',act:'start',op:op()});
 assert.equal(start[0],200);assert.ok(!start[1].round.bombs);assert.equal(start[1].balances.cards,0);
 assert.equal((await api('/api/cards',{mode:'cards',act:'start',op:op()}))[1].round.id,start[1].round.id);
 assert.equal((await pg.query('SELECT tries_left FROM public.user_access')).rows[0].tries_left,77);
 assert.ok(events.some(([m,p])=>m==='sendMessage'&&p.text.includes('balance: 2')));
 console.log('PASS: PostgreSQL schema isolation, HMAC identity, one admin, duplicate grants and spins, separate game balances, cards resume.');
}finally{srv.closeAllConnections();srv.close();await pg.close();}

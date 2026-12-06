'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{DatabaseSync}=require('node:sqlite');
async function main(){
 const local=new DatabaseSync(':memory:');local.exec("CREATE TABLE arcade_players(id TEXT PRIMARY KEY,username TEXT,state TEXT,revision INTEGER);CREATE TABLE arcade_owner(key TEXT PRIMARY KEY,user_id TEXT);");
 const send=[];
 const db={run:async x=>{const s=local.prepare(x.q).run(...x.v);return {rowsAffected:Number(s.changes)};},get:async x=>local.prepare(x.q).get(...x.v),all:async x=>local.prepare(x.q).all(...x.v)};
 const ctx=vm.createContext({console,crypto:require('node:crypto').webcrypto});
 const sdk=new vm.SyntheticModule(['db','api','EndpointError'],function(){
  this.setExport('db',db);this.setExport('api',{getMe:async()=>({username:'mollygamebot'}),sendMessage:async ({chat_id,text})=>{send.push([chat_id,text]);}});
  this.setExport('EndpointError',class extends Error{constructor(msg,p){super(msg);this.parameters=p;}});
 },{context:ctx});
 const dsl=new vm.SyntheticModule(['sql'],function(){this.setExport('sql',(x,...v)=>({q:x.join('?'),v}));},{context:ctx});
 const mod=new Map();
 function load(f){if(!mod.has(f))mod.set(f,new vm.SourceTextModule(fs.readFileSync(f,'utf8'),{identifier:f,context:ctx}));return mod.get(f);}
 const linker=(spec,owner)=>spec==='sdk'?sdk:spec==='sdk/db'?dsl:load(path.resolve(path.dirname(owner.identifier),spec));
 const end=load(path.resolve('tgcloud/endpoints/arcade.js')), handler=load(path.resolve('tgcloud/handlers/message.js'));
 await end.link(linker);await end.evaluate();await handler.link(linker);await handler.evaluate();
 const user={id:10,username:'player1'},admin={id:20,username:'crazygamegirl'},oldAdmin={id:30,username:'lil_molly'};
 const call=(operation,mode,rest={},u=user)=>end.namespace.default({operation,mode,...rest},{initData:{user:u}});
 let update=1000,nonce=0;
 function op(){return Date.now().toString(36)+'_'+String(++nonce).padStart(32,'a');}
 async function msg(u,text,id=++update){return handler.namespace.default({from:u,chat:{type:'private',id:u.id},text,date:Math.floor(Date.now()/1000)},{update:{update_id:id}});}
 await call('status',null,{},user);
 await msg(oldAdmin,'/claimadmin');await msg(oldAdmin,'/addspins @player1 wheel 20');
 await a.rejects(call('gate','standard'),/NO_TICKETS/);
 await msg(admin,'/claimadmin');await msg(admin,'/addspins @player1 wheel 2',1200);await msg(admin,'/addspins @player1 wheel 2',1200);
 a.equal((await call('status')).balances.standard,2);await a.rejects(call('gate','vip'),/NO_TICKETS/);
 const forged={id:99,username:'crazygamegirl'};await msg(forged,'/claimadmin');await msg(forged,'/addspins @player1 wheel 20');a.equal((await call('status')).balances.standard,2);
 const sid=op(),x=await Promise.all([call('spin','standard',{nonce:sid}),call('spin','standard',{nonce:sid})]);
 a.equal(x[0].result.prize,x[1].result.prize);a.equal((await call('status')).balances.standard,1);
 await msg({...admin,username:'changed'},'/addspins @player1 vip_cards 1');
 const start=await call('cards','vip_cards',{act:'start',nonce:op()});a.equal(start.round.bombs,undefined);a.equal(start.balances.vip_cards,0);
 const again=await call('cards','vip_cards',{act:'start',nonce:op()});a.equal(again.round.id,start.round.id);
 const pick={act:'pick',nonce:op(),roundId:start.round.id,level:1,pick:0};
 const first=await call('cards','vip_cards',pick);await a.rejects(call('cards','vip_cards',{...pick,nonce:op()}),/already settled/);
 a.equal((await call('cards','vip_cards',pick)).round.outcome,first.round.outcome);
 const ui=fs.readFileSync('public/index.html','utf8');a.match(ui,/sdk.call\('arcade'/);a.match(ui,/telegram-web-app.js/);new vm.Script(ui.split('<script>')[1].split('</script>')[0]);
 local.close();
 console.log('PASS: one owner bound to ID, old admins rejected, replay-safe grants and concurrent spins, balance isolation, server-held cards and Telegram client adapter.');
}
main().catch(e=>{console.error(e);process.exitCode=1});
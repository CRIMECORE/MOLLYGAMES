'use strict';
const a=require('node:assert/strict');
const {connect,findAdmin}=require('./connect-telegram.cjs');
const root='https://sample.onrender.com/',hook=root+'telegram/webhook';
const base={token:'123:fake-token',secret:'test-secret-16-chars',botUsername:'sample_test_bot',url:root,wait:async()=>{},log:()=>{}};
const probe='mg_1234567890abcdef';
function mock({username='sample_test_bot',initial='',initialMenu=null,healthy=true}={}){
 const calls=[];let current=initial, menu=initialMenu;
 return {calls,request:async (url,opt)=>{
  const endpoint=new URL(url);if(endpoint.pathname==='/health'){calls.push('health');return {ok:healthy,json:async()=>({service:healthy?'mollygames-arcade-staging':'wrong'})};}
  const action=endpoint.pathname.split('/').pop(),body=JSON.parse(opt.body);calls.push(action);
  const data={
   getMe:()=>({is_bot:true,username}),
   getWebhookInfo:()=>({url:current}),
   getChatMenuButton:()=>menu||{type:'default'},
   setWebhook:()=>{a.equal(body.url,hook);a.equal(body.secret_token,base.secret);current=body.url;return true;},
   setChatMenuButton:()=>{a.equal(body.menu_button.web_app.url,root);menu=body.menu_button;return true;},
   getUpdates:()=>[{message:{chat:{type:'private',id:42},from:{id:42},date:Math.floor(Date.now()/1000),text:'/start '+probe}}]
  };
  return {ok:true,json:async()=>({ok:true,result:data[action]()})};
 }};
}
(async()=>{
 for(const opts of [{username:'wrong_bot'},{initial:'https://live.example.com/webhook'},{healthy:false},{initialMenu:{type:'web_app',web_app:{url:'https://different.example/'}}}]){
  const m=mock(opts);await a.rejects(connect({...base,request:m.request}));a.ok(!m.calls.includes('setWebhook')&&!m.calls.includes('setChatMenuButton'));
 }
 const ok=mock();a.equal((await connect({...base,request:ok.request})).menuUrl,root);
 const tmp=mock();a.equal(await findAdmin({...base,probe,request:tmp.request}),42);a.ok(!tmp.calls.includes('setWebhook'));
 console.log('PASS: test bot identity, safe refusal on old settings, hosted health check, registration verification and private ID probe.');
})().catch(e=>{console.error(e);process.exitCode=1});
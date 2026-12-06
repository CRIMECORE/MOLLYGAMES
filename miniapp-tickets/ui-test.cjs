'use strict';
const a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),{webcrypto}=require('node:crypto');
const {createStore,buildServer}=require('./server.cjs');
class El{
 constructor(){this.children=[];this.events={};this.dataset={};this.style={setProperty(){}};this.offsetWidth=102;this.classList={add(){},remove(){},toggle(){}};}
 append(...xs){this.children.push(...xs)} replaceChildren(...xs){this.children=xs;xs.forEach((x,i)=>x.offsetLeft=i*111)}
 addEventListener(k,v){this.events[k]=v} setAttribute(){} toggleAttribute(k,v){this[k]=v}
 showModal(){this.open=true} close(){this.open=false;this.events.close?.()} focus(){}
}
(async()=>{
 const store=createStore(':memory:'),server=buildServer({store,local:true});
 await new Promise((r,j)=>server.listen(0,'127.0.0.1',r).once('error',j));
 const base='http://127.0.0.1:'+server.address().port,html=fs.readFileSync('index.html','utf8');
 try{
  const els={},get=k=>els[k]??=new El(),buttons=Object.fromEntries(['standard','vip','femdom','golden','cards','vip_cards'].map(k=>[k,Object.assign(new El(),{dataset:{open:k}})])),listeners={};
  get('molly-catalog').textContent=html.match(/<script id="molly-catalog" type="application\/json">([^<]+)/)[1];
  const env=vm.createContext({document:{getElementById:get,querySelectorAll:()=>Object.values(buttons),createElement:()=>new El()},
   localStorage:{getItem:()=>null,setItem(){}},crypto:webcrypto,matchMedia:()=>({matches:true}),fetch:(p,o)=>fetch(base+p,o),
   location:{protocol:'http:'},window:{addEventListener:(k,v)=>listeners[k]=v},setInterval:()=>0});
  vm.runInContext(html.split('<script>')[1].split('</script>')[0],env);
  await vm.runInContext('statusSync()',env);
  a.equal(get('accessTickets').textContent,0);
  buttons.standard.events.click();await get('lessonStart').events.click();
  a.equal(get('noTickets').open,true);get('noTicketsClose').events.click();
  store.give('demo','standard',2);await vm.runInContext('statusSync()',env);
  a.equal(get('accessTickets').textContent,2);a.match(buttons.standard.ticketCount.textContent,/^2/);a.match(buttons.vip.ticketCount.textContent,/^0/);
  await get('lessonStart').events.click();a.equal(get('play').hidden,false);a.equal(get('accessTickets').textContent,2);
  await get('spin').events.click();a.equal(get('reward').open,true);a.equal(get('accessTickets').textContent,1);get('rewardClose').events.click();
  get('back').events.click();buttons.vip.events.click();await get('lessonStart').events.click();
  a.equal(get('noTickets').open,true);a.match(get('noTicketsDetail').textContent,/VIP Wheel/);get('noTicketsClose').events.click();
  get('lessonBack').events.click();buttons.cards.events.click();await get('lessonStart').events.click();
  a.equal(get('noTickets').open,true);get('noTicketsClose').events.click();
  store.give('demo','cards',1);await vm.runInContext('statusSync()',env);a.equal(get('accessTickets').textContent,1);
  await get('lessonStart').events.click();a.equal(get('cardsScreen').hidden,false);a.equal(get('accessTickets').textContent,0);a.equal(get('cardsBoard').children.length,3);
  a.equal(store.status('1').balances.standard,1);
  console.log('PASS: UI lock, grant refresh, mode-specific counters, click debit and cards entry.');
 }finally{server.closeAllConnections();server.close();store.db.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
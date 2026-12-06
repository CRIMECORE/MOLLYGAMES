import { api } from 'sdk';
import { aliases, GameError, mutation, uid } from '../lib/game.js';
import { register, claim, owner, change, resolveTarget } from '../lib/store.js';
const expectedBot='mollygamebot', adminHandle='crazygamegirl';

export default async function(message,ctx){
 if(message?.__mgPreflight===true){
  const me=await api.getMe();
  if(me?.username?.toLowerCase()!==expectedBot)throw Error('This token is not for @'+expectedBot+'.');
  console.log('MOLLY_TARGET_CONFIRMED');return true;
 }
 const id=uid(message?.from);
 if(!id||message.chat?.type!=='private'||String(message.chat.id)!==id||typeof message.text!=='string')return;
 const text=message.text.trim();
 const reply=text=>api.sendMessage({chat_id:message.chat.id,text});
 if(/^\/start(?:\s|$)/i.test(text)){await register(id,message.from.username);return reply('Open Play from the menu to enter Molly Games.');}
 if(text==='/myid')return reply('Telegram ID: '+id);
 if(text==='/claimadmin'){
  if(message.from.username?.toLowerCase()!==adminHandle)return reply('This account is not configured as an administrator.');
  if(!await claim(id))return reply('An administrator is already set.');
  return reply('You are now the Arcade administrator.');
 }
 if(!/^\/addspins(?:\s|$)/i.test(text)||await owner()!==id)return;
 try{
  const m=text.match(/^\/addspins\s+(@[a-z0-9_]{1,32}|\d{1,16})\s+(\w+)\s+([1-9]\d{0,2})$/i);
  if(!m||!Object.hasOwn(aliases,m[2]))throw new GameError('Use /addspins @username wheel 3.');
  const target=await resolveTarget(m[1]);if(!target)throw new GameError('Player not found. Ask them to open the Mini App once.');
  const update=ctx?.update?.update_id, stamp=Number(message.date)*1000;
  if(!Number.isSafeInteger(update)||!Number.isSafeInteger(stamp))throw new GameError('Missing Telegram update ID.');
  const mode=aliases[m[2]],nonce=stamp.toString(36)+'_'+update;
  const result=await change(target,p=>mutation(p,{operation:'grant',mode,nonce,count:Number(m[3])}));
  return reply(m[1]+' · '+m[2]+' balance: '+result.balances[mode]);
 }catch(e){if(e instanceof GameError)return reply(e.message);throw e;}
}

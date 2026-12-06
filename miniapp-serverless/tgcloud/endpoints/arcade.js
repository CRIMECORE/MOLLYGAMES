import { EndpointError } from 'sdk';
import { uid, mutation, GameError } from '../lib/game.js';
import { register, state, change } from '../lib/store.js';
export default async function(input,ctx){
 const u=ctx?.initData?.user,id=uid(u);
 if(!id)throw new EndpointError('Open the game from Telegram.');
 const {operation,mode,nonce,act,roundId,level,pick}=input||{};
 try{
  if(operation==='status'){
   await register(id,u.username); return state(id);
  }
  if(!['gate','spin','cards'].includes(operation))throw new GameError('Invalid action.');
  if(operation==='gate'){
   const data=await state(id);
   if(!['standard','vip','femdom'].includes(mode))throw new GameError('Invalid game.');
   if(!data.balances[mode])throw new GameError('NO_TICKETS');return data;
  }
  return change(id,p=>mutation(p,{operation,mode,nonce,act,roundId,level,pick}));
 }catch(e){if(e instanceof GameError)throw new EndpointError(e.message,{code:e.message==='NO_TICKETS'?'NO_TICKETS':'ARCADE_ERROR'});throw e;}
}

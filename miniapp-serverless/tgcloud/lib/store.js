import { db } from 'sdk';
import { sql } from 'sdk/db';
import { initial, normalize, publicState, GameError } from './game.js';

export async function register(id,username){
 const handle=normalize(username), blank=JSON.stringify(initial());
 await db.run(sql`INSERT INTO arcade_players(id,username,state,revision) VALUES(${id},${handle},${blank},0)
 ON CONFLICT(id) DO UPDATE SET username=excluded.username WHERE arcade_players.username IS NOT excluded.username`);
}
async function read(id){return db.get(sql`SELECT state,revision FROM arcade_players WHERE id=${id}`);}
export async function state(id){const row=await read(id);if(!row)throw new GameError('Open the app first.');return publicState(JSON.parse(row.state));}
export async function change(id,work){
 for(let i=0;i<12;i++){
  const row=await read(id);if(!row)throw new GameError('Open the app first.');
  const p=JSON.parse(row.state),result=work(p), next=JSON.stringify(p);
  if(next===row.state)return result;
  const out=await db.run(sql`UPDATE arcade_players SET state=${next},revision=revision+1 WHERE id=${id} AND revision=${row.revision}`);
  if(out.rowsAffected===1)return result;
 }
 throw new GameError('The balance is busy. Please retry the same action.');
}
export async function resolveTarget(value){
 if(/^\d{1,16}$/.test(value)){
  const row=await db.get(sql`SELECT id FROM arcade_players WHERE id=${value}`);
  return row?.id;
 }
 const handle=normalize(value.replace(/^@/,''));
 if(!handle)throw new GameError('Enter a valid @username or numeric Telegram ID.');
 const rows=await db.all(sql`SELECT id FROM arcade_players WHERE username=${handle} LIMIT 2`);
 if(rows.length>1)throw new GameError('That username is ambiguous. Use the player’s numeric Telegram ID.');
 return rows[0]?.id;
}
export async function owner(){return(await db.get(sql`SELECT user_id FROM arcade_owner WHERE key='owner'`))?.user_id;}
export async function claim(id){
 const result=await db.run(sql`INSERT INTO arcade_owner(key,user_id) VALUES('owner',${id}) ON CONFLICT(key) DO NOTHING`);
 return result.rowsAffected===1;
}

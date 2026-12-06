import pg from 'pg';
import {initial,normalize,publicState,GameError} from './game.mjs';
const {Pool}=pg;
export function poolOptions(value,cert){
 const u=new URL(value||'');
 if(!['postgres:','postgresql:'].includes(u.protocol))throw Error('DATABASE_URL must be a PostgreSQL connection string.');
 for(const k of ['sslmode','sslcert','sslkey','sslrootcert','ssl'])u.searchParams.delete(k);
 let ca=cert?.trim().replace(/\\n/g,'\n');
 if(ca&&!ca.includes('BEGIN CERTIFICATE'))ca=Buffer.from(ca,'base64').toString('utf8');
 return {connectionString:u.href,ssl:{rejectUnauthorized:true,...(ca?{ca}:{})},max:5,connectionTimeoutMillis:10000};
}
export function createStore(pool){
 const q=(sql,args=[])=>pool.query(sql,args);
 async function init(){
  await q(`CREATE SCHEMA IF NOT EXISTS mollygames_v2;
  REVOKE ALL ON SCHEMA mollygames_v2 FROM PUBLIC;
  CREATE TABLE IF NOT EXISTS mollygames_v2.players(
   id TEXT PRIMARY KEY, username TEXT, state JSONB NOT NULL, revision BIGINT NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS mollygames_v2_players_username ON mollygames_v2.players(username);
  CREATE TABLE IF NOT EXISTS mollygames_v2.owner(
   key TEXT PRIMARY KEY, user_id TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS mollygames_v2.audit_outbox(
   id BIGSERIAL PRIMARY KEY, body TEXT NOT NULL, retry_after TIMESTAMPTZ NOT NULL DEFAULT now()
  );`);
 }
 async function register(id,username){
  await q(`INSERT INTO mollygames_v2.players(id,username,state) VALUES($1,$2,$3)
  ON CONFLICT(id) DO UPDATE SET username=EXCLUDED.username
  WHERE mollygames_v2.players.username IS DISTINCT FROM EXCLUDED.username`,[id,normalize(username),JSON.stringify(initial())]);
 }
 const read=async id=>(await q('SELECT state,revision FROM mollygames_v2.players WHERE id=$1',[id])).rows[0];
 async function state(id){const r=await read(id);if(!r)throw new GameError('Open the app first.');return publicState(r.state);}
 async function change(id,work,withEvent=false){
  for(let i=0;i<12;i++){
   const row=await read(id);if(!row)throw new GameError('Open the app first.');
   const past=JSON.stringify(row.state),out=work(row.state),next=JSON.stringify(row.state);
   const result=withEvent?out.result:out,event=withEvent?out.event:null;
   if(next===past)return result;
   const updated=event
    ?await q(`WITH updated AS (
      UPDATE mollygames_v2.players SET state=$2,revision=revision+1 WHERE id=$1 AND revision=$3 RETURNING id
     ) INSERT INTO mollygames_v2.audit_outbox(body) SELECT $4 FROM updated`,[id,next,row.revision,event])
    :await q('UPDATE mollygames_v2.players SET state=$2,revision=revision+1 WHERE id=$1 AND revision=$3',[id,next,row.revision]);
   if(updated.rowCount===1)return result;
  }
  throw new GameError('The balance is busy. Please retry the same action.');
 }
 async function resolveTarget(value){
  if(/^\d{1,16}$/.test(value))return (await q('SELECT id FROM mollygames_v2.players WHERE id=$1',[value])).rows[0]?.id;
  const handle=normalize(value.replace(/^@/,''));if(!handle)throw new GameError('Invalid username.');
  const {rows}=await q('SELECT id FROM mollygames_v2.players WHERE username=$1 LIMIT 2',[handle]);
  if(rows.length>1)throw new GameError('That username is ambiguous. Use the numeric Telegram ID.');
  return rows[0]?.id;
 }
 async function owner(){return(await q("SELECT user_id FROM mollygames_v2.owner WHERE key='owner'")).rows[0]?.user_id;}
 async function claim(id){return(await q("INSERT INTO mollygames_v2.owner VALUES('owner',$1) ON CONFLICT(key) DO NOTHING",[id])).rowCount===1;}
 async function sendAudit(send){
  const client=await pool.connect();
  try{
   await client.query('BEGIN');
   const {rows:[item]}=await client.query('SELECT id,body FROM mollygames_v2.audit_outbox WHERE retry_after<=now() ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED');
   if(item){
    try{await send(item.body);}
    catch(e){
     await client.query("UPDATE mollygames_v2.audit_outbox SET retry_after=now()+interval '2 minutes' WHERE id=$1",[item.id]);
     await client.query('COMMIT');throw e;
    }
    await client.query('DELETE FROM mollygames_v2.audit_outbox WHERE id=$1',[item.id]);
   }
   await client.query('COMMIT');return Boolean(item);
  }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e;}
  finally{client.release();}
 }
 return {init,register,state,change,resolveTarget,owner,claim,sendAudit};
}
export function connectDatabase(value,certificate){const pool=new Pool(poolOptions(value,certificate));return {pool,store:createStore(pool)};}

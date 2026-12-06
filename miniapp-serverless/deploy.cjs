'use strict';
const {spawnSync}=require('node:child_process');
const {readFileSync}=require('node:fs');
const {dirname,resolve}=require('node:path');
function cliEntry(){
 for(const base of [resolve(__dirname,'node_modules/@tgcloud/cli/package.json')]){
  try{
   const pkg=JSON.parse(readFileSync(base,'utf8')),bin=typeof pkg.bin==='string'?pkg.bin:pkg.bin?.tgcloud;
   if(bin)return resolve(dirname(base),bin);
  }catch{}
 }
 throw Error('Install dependencies before deploying.');
}
const bin=cliEntry();
function run(args,capture=false){
 const r=spawnSync(process.execPath,[bin,...args],{cwd:__dirname,encoding:'utf8',stdio:capture?['inherit','pipe','pipe']:'inherit'});
 if(r.error)throw r.error;
 if(capture){process.stdout.write(r.stdout||'');process.stderr.write(r.stderr||'');}
 if(r.status!==0)throw Error('Telegram CLI stopped at '+args[0]+'.');
 return (r.stdout||'')+'\n'+(r.stderr||'');
}
try{
 console.log('Use only the Serverless CLI Access token from @BotFather for @mollygamebot. Do not use the ordinary bot token.');
 run(['login']);
 const probe=run(['run','handlers/message',JSON.stringify({__mgPreflight:true})],true);
 if(!probe.includes('MOLLY_TARGET_CONFIRMED'))throw Error('Could not confirm @mollygamebot. Nothing was pushed.');
 const status=run(['status'],true).replace(/\x1b\[[0-9;]*m/g,'');
 if(/Deleted locally|Removed locally|will be removed/i.test(status))throw Error('The bot contains other deployed files. Nothing was pushed.');
 const pushed=run(['push'],true);
 run(['migrate','--safe']);
 const links=[...pushed.matchAll(/https:\/\/app[0-9]+\.tgcloud\.ai\/?/ig)].map(x=>x[0]);
 console.log('Set this as the Play menu button URL in @BotFather: '+(links.at(-1)||'the tgcloud.ai Mini App URL shown by push'));
 console.log('Then @crazygamegirl sends /claimadmin to @mollygamebot in private.');
}catch(e){console.error(e.message);process.exitCode=1;}

'use strict';
const {createServer}=require('node:http');
const {createHmac,randomBytes}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const catalog=[['moon',35],['tape',35],['neon',20],['veil',9],['crown',1]];
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function createDemoServer({seed=process.env.DEMO_SEED||randomBytes(32),page=readFileSync(join(__dirname,'index.html'))}={}){
  function prizeFor(id){
    const hash=createHmac('sha256',seed).update(id.toLowerCase()).digest();
    const n=hash.readUInt32BE(0)*100/0x100000000;
    let ceiling=0;
    for(const [key,weight] of catalog)if(n<(ceiling+=weight))return key;
  }
  return createServer(async (req,res)=>{
    function send(status,body,type='application/json; charset=utf-8'){
      res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
      res.end(type.startsWith('application/json')?JSON.stringify(body):body);
    }
    if(req.method==='GET'&&req.url==='/')return send(200,page,'text/html; charset=utf-8');
    if(req.method!=='POST'||req.url!=='/api/spin')return send(404,{error:'Not found'});
    if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))return send(415,{error:'Expected JSON'});
    let body='';
    try{
      req.setEncoding('utf8');
      for await(const chunk of req){
        body+=chunk;
        if(body.length>1024){
          send(413,{error:'Payload too large'});
          return;
        }
      }
      const data=JSON.parse(body);
      if(typeof data?.id!=='string'||!uuid.test(data.id))return send(400,{error:'Invalid spin ID'});
      return send(200,{id:data.id,prize:prizeFor(data.id)});
    }catch{
      if(!res.headersSent&&!res.destroyed)send(400,{error:'Invalid request'});
    }
  });
}
module.exports={createDemoServer};
if(require.main===module){
  const port=Number(process.env.DEMO_PORT||4173);
  createDemoServer().listen(port,'127.0.0.1',()=>console.log('MollyGames demo: http://127.0.0.1:'+port));
}

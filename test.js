const assert=require('node:assert/strict');
const http=require('node:http');
const crypto=require('node:crypto');
const os=require('node:os'),path=require('node:path'),fs=require('node:fs');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'match3-test-'));
process.env.DB_PATH=path.join(dir,'test.sqlite');
process.env.APP_ORIGIN='http://localhost:3000';
const {handler,db}=require('./server');
const Engine=require('./engine');
const token=crypto.randomBytes(32).toString('base64url');
db.prepare('INSERT INTO sessions VALUES (?,?,?,?)').run(crypto.createHash('sha256').update(token).digest('hex'),'123','Тест',Date.now()+60000);
const server=http.createServer((req,res)=>handler(req,res).catch(e=>{res.writeHead(500);res.end(e.message)}));
async function main(){
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port;
 const post=(route,body,cookie='session='+token)=>fetch(base+route,{method:'POST',headers:{origin:process.env.APP_ORIGIN,'content-type':'application/json',cookie},body:JSON.stringify(body)});
 try{
  assert.equal((await post('/api/game',{},'')).status,401);
  const game=await (await post('/api/game',{})).json();
  const e=Engine.create(game.seed),ops=[];
  assert.equal((await post('/api/reward',{id:game.id,ops})).status,400);
  while(!e.ended()){const pair=e.possible();assert.ok(pair);assert.ok(e.play(...pair));ops.push(pair)}
  assert.ok(e.snapshot().score>=Engine.TARGET);
  const result=await post('/api/reward',{id:game.id,ops});assert.equal(result.status,200);
  const reward=await result.json();assert.equal(reward.cards[0].count,1);
  assert.equal((await post('/api/reward',{id:game.id,ops})).status,409);
  const me=await (await fetch(base+'/api/me',{headers:{cookie:'session='+token}})).json();
  assert.equal(me.user.uid,'123');assert.equal(me.cards[0].count,1);
  console.log('OK: authentication, replay, reward, persistence and duplicate protection');
 }finally{await new Promise(r=>server.close(r));db.close();fs.rmSync(dir,{recursive:true,force:true})}
}
main().catch(e=>{console.error(e);process.exitCode=1});

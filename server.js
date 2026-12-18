const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
const Engine=require('./engine');
const names=['RM','Jin','J-Hope','Jimin','Jungkook'];
const app=process.env.VK_APP_ID||'';
const origin=process.env.APP_ORIGIN||'http://localhost:3000';
const callback=origin+'/auth/callback';
const port=Number(process.env.PORT||3000);
const secure=origin.startsWith('https://');
const db=new DatabaseSync(process.env.DB_PATH||path.join(__dirname,'game.sqlite'));
db.exec(`PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS flows (state TEXT PRIMARY KEY, verifier TEXT NOT NULL, expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, uid TEXT NOT NULL, name TEXT NOT NULL, expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS games (id TEXT PRIMARY KEY, uid TEXT NOT NULL, seed INTEGER NOT NULL, expires INTEGER NOT NULL, claimed INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS cards (uid TEXT NOT NULL, card INTEGER NOT NULL, count INTEGER NOT NULL, PRIMARY KEY(uid,card));`);
const random=()=>crypto.randomBytes(32).toString('base64url');
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const now=()=>Date.now();
const cookie=(key,value,age)=>key+'='+value+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+age+(secure?'; Secure':'');
function cookies(req){return Object.fromEntries((req.headers.cookie||'').split(';').map(s=>s.trim().split('=')).filter(p=>p.length===2))}
function session(req){const token=cookies(req).session;if(!token||!/^[\w-]{43}$/.test(token))return null;
 return db.prepare('SELECT uid,name FROM sessions WHERE token=? AND expires>?').get(hash(token),now())||null}
function json(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data))}
function redirect(res,url,values=[]){res.writeHead(303,{'Location':url,'Set-Cookie':values,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});res.end()}
function read(req){return new Promise((resolve,reject)=>{let s='';req.on('data',b=>{s+=b;if(s.length>50000){reject(Error('body too large'));req.destroy()}});req.on('end',()=>{try{resolve(JSON.parse(s||'{}'))}catch{reject(Error('bad json'))}});req.on('error',reject)})}
function collection(uid){return db.prepare('SELECT card,count FROM cards WHERE uid=?').all(uid)}
const limits=new Map();
function limited(req){const remote=req.socket.remoteAddress,ip=remote==='127.0.0.1'?(req.headers['x-real-ip']||remote):remote,t=now();let x=limits.get(ip);if(!x||x.until<t){x={n:0,until:t+60000};limits.set(ip,x)}return ++x.n>240}
async function vkCall(route,params,body){
 const u=new URL('https://id.vk.ru/oauth2/'+route);u.search=new URLSearchParams(params);
 const r=await fetch(u,{method:'POST',body:new URLSearchParams(body),signal:AbortSignal.timeout(12000)});
 const data=await r.json();if(!r.ok||data.error)throw Error('VK authorization failed');return data;
}
const files={'/':'index.html','/index.html':'index.html','/engine.js':'engine.js','/app.js':'app.js'};
async function handler(req,res){
 if(limited(req))return json(res,429,{error:'Слишком много запросов'});
 const u=new URL(req.url,origin),p=u.pathname;
 if(req.method==='GET'&&p==='/auth/login'){
  if(!/^\d+$/.test(app))return json(res,503,{error:'VK App ID не настроен'});
  const state=random(),verifier=random(),challenge=crypto.createHash('sha256').update(verifier).digest('base64url');
  db.prepare('INSERT INTO flows VALUES (?,?,?)').run(state,verifier,now()+600000);
  const q=new URLSearchParams({response_type:'code',client_id:app,app_id:app,redirect_uri:callback,state,code_challenge:challenge,code_challenge_method:'s256',provider:'vkid',sdk_type:'vkid'});
  return redirect(res,'https://id.vk.ru/authorize?'+q,[cookie('oauth_state',state,600)]);
 }
 if(req.method==='GET'&&p==='/auth/callback'){
  const state=u.searchParams.get('state'), code=u.searchParams.get('code'), device=u.searchParams.get('device_id');
  if(!state||state!==cookies(req).oauth_state||!code||!device)return redirect(res,'/?auth=failed',[cookie('oauth_state','',0)]);
  const flow=db.prepare('SELECT verifier FROM flows WHERE state=? AND expires>?').get(state,now());
  db.prepare('DELETE FROM flows WHERE state=?').run(state);
  if(!flow)return redirect(res,'/?auth=failed',[cookie('oauth_state','',0)]);
  try{
   const token=await vkCall('auth',{grant_type:'authorization_code',redirect_uri:callback,client_id:app,code_verifier:flow.verifier,state,device_id:device},{code});
   if(token.state!==state||!token.access_token||!/^\d+$/.test(String(token.user_id)))throw Error('invalid token');
   const info=await vkCall('user_info',{client_id:app},{access_token:token.access_token});
   const user=info.user;if(!user||String(user.user_id)!==String(token.user_id))throw Error('invalid user');
   const uid=String(token.user_id),name=[user.first_name,user.last_name].filter(Boolean).join(' ').slice(0,100)||'Игрок';
   const s=random();db.prepare('INSERT INTO sessions VALUES (?,?,?,?)').run(hash(s),uid,name,now()+30*86400000);
   return redirect(res,'/',[cookie('session',s,2592000),cookie('oauth_state','',0)]);
  }catch{return redirect(res,'/?auth=failed',[cookie('oauth_state','',0)])}
 }
 const me=session(req);
 if(req.method==='GET'&&p==='/api/me')return json(res,200,{user:me,cards:me?collection(me.uid):[],configured:/^\d+$/.test(app)});
 if(req.method==='POST'&&p.startsWith('/api/')){
  if(req.headers.origin!==origin||!String(req.headers['content-type']||'').startsWith('application/json'))return json(res,403,{error:'Запрос отклонён'});
  if(!me)return json(res,401,{error:'Войди через ВК'});
  const body=await read(req);
  if(p==='/api/logout'){
   db.prepare('DELETE FROM sessions WHERE token=?').run(hash(cookies(req).session));
   res.setHeader('Set-Cookie',cookie('session','',0));return json(res,200,{ok:true});
  }
  if(p==='/api/game'){
   const id=random(),seed=crypto.randomBytes(4).readUInt32LE()||1;
   db.prepare('INSERT INTO games(id,uid,seed,expires) VALUES (?,?,?,?)').run(id,me.uid,seed,now()+3600000);
   return json(res,200,{id,seed});
  }
  if(p==='/api/reward'){
   if(typeof body.id!=='string'||!Array.isArray(body.ops)||body.ops.length>500)return json(res,400,{error:'Некорректная игра'});
   const game=db.prepare('SELECT * FROM games WHERE id=? AND uid=? AND expires>?').get(body.id,me.uid,now());
   if(!game||game.claimed)return json(res,409,{error:'Игра завершена или устарела'});
   const engine=Engine.create(game.seed);
   for(const op of body.ops){
    if(op==='shuffle'){if(!engine.shuffle())return json(res,400,{error:'Лишний ход'});}
    else if(Array.isArray(op)&&op.length===2){if(!engine.play(op[0],op[1]))return json(res,400,{error:'Недопустимый ход'});}
    else return json(res,400,{error:'Недопустимый ход'});
   }
   if(engine.snapshot().score<Engine.TARGET)return json(res,400,{error:'Цель не достигнута'});
   const card=crypto.randomInt(names.length);
   db.exec('BEGIN IMMEDIATE');
   try{
    const changed=db.prepare('UPDATE games SET claimed=1 WHERE id=? AND claimed=0').run(game.id);
    if(!changed.changes){db.exec('ROLLBACK');return json(res,409,{error:'Награда уже выдана'})}
    db.prepare('INSERT INTO cards VALUES (?,?,1) ON CONFLICT(uid,card) DO UPDATE SET count=count+1').run(me.uid,card);
    db.exec('COMMIT');
   }catch(e){db.exec('ROLLBACK');throw e}
   return json(res,200,{card,cards:collection(me.uid)});
  }
  return json(res,404,{error:'Не найдено'});
 }
 if(req.method==='GET'){
  const file=files[p]||(/^\/cards\/[0-4]\.jpg$/.test(p)?p.slice(1):null);
  if(file&&fs.existsSync(path.join(__dirname,file))){
   const ext=path.extname(file),type={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.jpg':'image/jpeg'}[ext];
   res.writeHead(200,{'Content-Type':type,'X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin'});
   return fs.createReadStream(path.join(__dirname,file)).pipe(res);
  }
 }
 return json(res,404,{error:'Не найдено'});
}
if(require.main===module)http.createServer((req,res)=>handler(req,res).catch(()=>{if(!res.headersSent)json(res,500,{error:'Ошибка сервера'});else res.end()})).listen(port,'127.0.0.1',()=>console.log('Listening on '+port));
module.exports={handler,db};

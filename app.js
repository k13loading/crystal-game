const E=MatchEngine,el=id=>document.getElementById(id),grid=el('board');
const names=['рубин','аквамарин','янтарь','изумруд','аметист','сапфир'];
const idols=['RM','Jin','J-Hope','Jimin','Jungkook'];
const delay=ms=>new Promise(r=>setTimeout(r,ms));
let engine,selected=-1,hints=[],busy=true,ended=false,me=null,cards=[],game=null,ops=[],pointer=null,suppress=false;
async function api(url,body){
 const r=await fetch(url,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const data=await r.json();if(!r.ok)throw Error(data.error||'Ошибка сервера');return data;
}
function message(s){el('status').textContent=s}
function draw(board=engine.snapshot().board,mode='',marked=[]){
 const set=new Set(marked);
 grid.innerHTML=board.map((v,i)=>'<button role="gridcell" class="cell '+(selected===i?'selected ':'')+(hints.includes(i)?'hint ':'')+(set.has(i)?mode:'')+'" data-i="'+i+'" aria-label="Строка '+((i>>3)+1)+', столбец '+(i%8+1)+', '+names[v]+'"><svg viewBox="0 0 64 64" aria-hidden="true"><use href="#g'+v+'"/></svg></button>').join('');
}
function update(){
 const {score,moves}=engine.snapshot();
 el('score').textContent=score.toLocaleString('ru-RU');el('moves').textContent=moves;
 el('goal').textContent=Math.min(score,E.TARGET).toLocaleString('ru-RU')+' / '+E.TARGET;
 el('bar').style.width=Math.min(100,score/E.TARGET*100)+'%';
}
function renderAccount(){
 el('accountName').textContent=me?me.name:'Гость';
 el('login').hidden=!!me;el('logout').hidden=!me;
 el('cardCount').textContent=cards.reduce((n,c)=>n+c.count,0);
 el('collectionGrid').innerHTML=idols.map((name,i)=>{
  const count=cards.find(c=>c.card===i)?.count||0;
  return '<div class="idolCard '+(!count?'locked':'')+'"><img src="/cards/'+i+'.jpg" alt=""><b>'+name+'</b><small>LALAPALUZA · '+(count?'× '+count:'Не получена')+'</small></div>';
 }).join('');
 el('collectionNote').textContent=me?'Карточка выдаётся случайно за победу.':'Войди через ВК, чтобы сохранять карточки.';
}
async function reset(){
 if(busy&&engine)return;
 busy=true;ended=false;selected=-1;hints=[];ops=[];game=null;
 if(el('result').open)el('result').close();
 el('retryReward').hidden=true;
 if(me){try{game=await api('/api/game',{})}catch(e){message(e.message);busy=true;return}}
 const seed=game?.seed||crypto.getRandomValues(new Uint32Array(1))[0]||1;
 engine=E.create(seed);draw();update();el('combo').textContent='Три в ряд';
 message('Выбери соседние кристаллы.');busy=false;
}
async function attempt(a,b){
 if(busy||ended||!engine.adjacent(a,b))return;
 busy=true;selected=-1;hints=[];
 const before=engine.snapshot().board,swapped=before.slice();[swapped[a],swapped[b]]=[swapped[b],swapped[a]];
 const result=engine.play(a,b);draw(swapped,'fall',[a,b]);await delay(170);
 if(!result){draw();message('Нет совпадения. Попробуй другую пару.');busy=false;return}
 ops.push([a,b]);
 for(const f of result.frames){
  if(f.hit.length){el('combo').textContent=f.chain>1?'Комбо ×'+f.chain:'+'+f.points+' очков';
   message('+'+f.points+' очков');draw(f.board,'match',f.hit);await delay(260)}
  else{draw(f.board,'fall',Array.from({length:64},(_,i)=>i));await delay(240)}
 }
 draw();update();
 if(engine.ended()){
  ended=true;const win=engine.snapshot().score>=E.TARGET;
  el('resultTitle').textContent=win?'Победа!':'Ходы закончились';
  el('resultText').textContent='Результат — '+engine.snapshot().score+' очков.';
  el('result').showModal();
  if(win&&me&&game){
   try{const r=await api('/api/reward',{id:game.id,ops});cards=r.cards;renderAccount();el('resultText').textContent+=' Карточка '+idols[r.card]+' добавлена в коллекцию.'}
   catch(e){el('resultText').textContent+=' Награда не сохранена: '+e.message;el('retryReward').hidden=false}
  }else if(win)el('resultText').textContent+=' Войди через ВК перед следующей игрой, чтобы получить карточку.';
 }
 busy=false;
}
function choose(i){
 if(busy||ended||!engine||!Number.isInteger(i))return;
 hints=[];if(selected===i){selected=-1;draw();return}
 if(selected>=0&&engine.adjacent(selected,i)){void attempt(selected,i);return}
 selected=i;draw();grid.querySelector('[data-i="'+i+'"]')?.focus({preventScroll:true});
}
grid.addEventListener('click',e=>{if(suppress){suppress=false;return}const b=e.target.closest('[data-i]');if(b)choose(+b.dataset.i)});
grid.addEventListener('pointerdown',e=>{const b=e.target.closest('[data-i]');if(b)pointer={id:e.pointerId,i:+b.dataset.i,x:e.clientX,y:e.clientY}});
window.addEventListener('pointerup',e=>{
 if(!pointer||pointer.id!==e.pointerId)return;const p=pointer;pointer=null;
 const dx=e.clientX-p.x,dy=e.clientY-p.y;if(Math.max(Math.abs(dx),Math.abs(dy))<18)return;
 suppress=true;setTimeout(()=>suppress=false,250);
 const j=Math.abs(dx)>Math.abs(dy)?p.i+Math.sign(dx):p.i+8*Math.sign(dy);void attempt(p.i,j);
});
window.addEventListener('pointercancel',()=>pointer=null);
grid.addEventListener('keydown',e=>{
 const i=+e.target.dataset.i,delta={ArrowLeft:-1,ArrowRight:1,ArrowUp:-8,ArrowDown:8}[e.key];
 if(delta!==undefined){e.preventDefault();if(engine?.adjacent(i,i+delta))grid.querySelector('[data-i="'+(i+delta)+'"]')?.focus()}
});
el('hint').onclick=()=>{if(busy||ended)return;selected=-1;hints=engine.possible()||[];draw();message('Подсвечена пара для доступного хода.')};
el('shuffle').onclick=()=>{if(busy||ended)return;if(ops.length>=500){message('Начни новую игру.');return}engine.shuffle();ops.push('shuffle');selected=-1;hints=[];draw();message('Поле перемешано. Ходы сохранены.')};
el('restart').onclick=el('again').onclick=()=>void reset();
el('closeResult').onclick=()=>el('result').close();
el('collection').onclick=()=>el('collectionDialog').showModal();
el('closeCollection').onclick=()=>el('collectionDialog').close();
el('login').onclick=()=>location.assign('/auth/login');
el('logout').onclick=async()=>{try{await api('/api/logout',{});location.reload()}catch(e){message(e.message)}};
el('retryReward').onclick=async()=>{
 try{const r=await api('/api/reward',{id:game.id,ops});cards=r.cards;renderAccount();el('resultText').textContent='Карточка '+idols[r.card]+' добавлена в коллекцию.';el('retryReward').hidden=true}
 catch(e){el('resultText').textContent=e.message}
};
(async()=>{
 try{const r=await api('/api/me');me=r.user;cards=r.cards;if(!r.configured){el('login').disabled=true;el('accountHint').textContent='Вход через ВК ещё не настроен.'}}
 catch{el('login').disabled=true;el('accountHint').textContent='Для входа нужен сервер игры.'}
 if(new URLSearchParams(location.search).get('auth')==='failed')el('accountHint').textContent='Не удалось войти через ВК. Попробуй снова.';
 renderAccount();busy=false;await reset();
})();

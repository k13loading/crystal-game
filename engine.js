(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.MatchEngine=factory()})(globalThis,function(){
 const N=8,K=6,TARGET=1500,MAX=30;
 function create(seed){
  let state=seed>>>0||1,board=[],score=0,moves=MAX;
  function rand(){state^=state<<13;state^=state>>>17;state^=state<<5;return (state>>>0)%K}
  function adjacent(a,b){return Number.isInteger(a)&&Number.isInteger(b)&&a>=0&&b>=0&&a<64&&b<64&&Math.abs((a>>3)-(b>>3))+Math.abs(a%8-b%8)===1}
  function swap(a,b){[board[a],board[b]]=[board[b],board[a]]}
  function matches(){
   const m=new Set();
   for(let r=0;r<N;r++)for(let c=0;c<N;c++){
    const i=r*N+c,v=board[i];if(v<0)continue;
    if(c<=5&&board[i+1]===v&&board[i+2]===v){let j=c;while(j<N&&board[r*N+j]===v)m.add(r*N+j++)}
    if(r<=5&&board[i+N]===v&&board[i+2*N]===v){let j=r;while(j<N&&board[j*N+c]===v)m.add(j++*N+c)}
   }return [...m];
  }
  function possible(){
   for(let i=0;i<64;i++)for(const j of [i%8<7?i+1:-1,i+8<64?i+8:-1]){
    if(j<0||board[i]===board[j])continue;
    swap(i,j);const ok=matches().length>0;swap(i,j);if(ok)return [i,j];
   }return null;
  }
  function generate(){
   do{board=[];for(let i=0;i<64;i++){let v;do{v=rand()}while(i%8>=2&&board[i-1]===v&&board[i-2]===v||i>=16&&board[i-8]===v&&board[i-16]===v);board.push(v)}}while(!possible());
  }
  function drop(){
   for(let c=0;c<8;c++){const vals=[];for(let r=7;r>=0;r--)if(board[r*8+c]>=0)vals.push(board[r*8+c]);
    for(let r=7;r>=0;r--)board[r*8+c]=vals[7-r]??rand();}
  }
  const snapshot=()=>({board:board.slice(),score,moves});
  const ended=()=>score>=TARGET||moves<=0;
  function play(a,b){
   if(ended()||!adjacent(a,b))return null;
   swap(a,b);let hit=matches();if(!hit.length){swap(a,b);return null}
   moves--;let chain=0;const frames=[];
   while(hit.length){chain++;const points=hit.length*10*chain;score+=points;
    frames.push({board:board.slice(),hit:hit.slice(),points,chain});
    hit.forEach(i=>board[i]=-1);drop();frames.push({board:board.slice(),hit:[],points,chain});hit=matches();
   }
   if(!possible())generate();
   return {frames,...snapshot()};
  }
  function shuffle(){if(ended())return false;generate();return true}
  generate();return {snapshot,play,shuffle,possible,adjacent,ended};
 }
 return {create,TARGET,MAX};
});

const http = require('http');
const crypto = require('crypto');
const rooms = new Map();
const path = [[1,6],[2,6],[3,6],[4,6],[5,6],[6,5],[6,4],[6,3],[6,2],[6,1],[6,0],[7,0],[8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[9,6],[10,6],[11,6],[12,6],[13,6],[14,6],[14,7],[14,8],[13,8],[12,8],[11,8],[10,8],[9,8],[8,9],[8,10],[8,11],[8,12],[8,13],[8,14],[7,14],[6,14],[6,13],[6,12],[6,11],[6,10],[6,9],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8],[0,7],[0,6]];
const safe = new Set([0,8,13,21,26,34,39,47]);
function reply(res, status, obj) {
  res.writeHead(status, {'Content-Type':'application/json','Cache-Control':'no-store'});
  res.end(JSON.stringify(obj));
}
function token(){return crypto.randomBytes(24).toString('hex')}
function code(){return Array.from({length:6},()=> 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[crypto.randomInt(32)]).join('')}
function player(name){return {name:String(name||'Player').trim().slice(0,20)||'Player',token:token(),pieces:[-1,-1,-1,-1]}}
function legal(p,d){return p.pieces.flatMap((v,i)=>v===-1 ? (d===6?[i]:[]) : (v+d<=56?[i]:[]))}
function state(r,me){
  return {code:r.code,phase:r.phase,turn:r.turn,die:r.die,choices:r.choices,me,
    winner:r.winner,version:r.version,message:r.message,
    players:r.players.map(p=>({name:p.name,pieces:p.pieces})),
    colors:r.colors};
}
function next(r){r.turn=(r.turn+1)%r.players.length;r.die=0;r.choices=[];r.sixes=0}
function globalPos(color,progress){return (color*13+progress)%52}
function handle(req,res,b){
  const action=b.action;
  if(action==='create'){
    let c;do{c=code()}while(rooms.has(c));
    let p=player(b.name),r={code:c,players:[p],colors:[0,1,2,3],phase:'lobby',turn:0,die:0,choices:[],sixes:0,winner:-1,version:0,message:'Waiting for players',updated:Date.now()};
    rooms.set(c,r);return reply(res,200,{...state(r,0),token:p.token});
  }
  const r=rooms.get(String(b.code||'').toUpperCase());
  if(!r)return reply(res,404,{error:'Room not found'});
  r.updated=Date.now();
  if(action==='join'){
    if(r.phase!=='lobby'||r.players.length>=4)return reply(res,409,{error:'Room is full or game started'});
    const p=player(b.name);r.players.push(p);r.version++;
    return reply(res,200,{...state(r,r.players.length-1),token:p.token});
  }
  const me=r.players.findIndex(p=>p.token===b.token);
  if(me<0)return reply(res,403,{error:'Invalid player session'});
  if(action==='state')return reply(res,200,state(r,me));
  if(action==='start'){
    if(me!==0||r.phase!=='lobby'||r.players.length<2)return reply(res,409,{error:'Host can start with 2 to 4 players'});
    r.phase='game';r.colors=r.players.length===2?[0,2]:r.players.length===3?[0,1,2]:[0,1,2,3];
    r.message=r.players[0].name+' starts';r.version++;
    return reply(res,200,state(r,me));
  }
  if(r.phase!=='game'||r.turn!==me)return reply(res,409,{error:'It is not your turn'});
  if(action==='roll'){
    if(r.die!==0)return reply(res,409,{error:'Choose a piece first'});
    const d=crypto.randomInt(1,7);r.die=d;r.sixes=d===6?r.sixes+1:0;
    r.message=r.players[me].name+' rolled '+d;
    if(r.sixes===3){r.message+=' — three sixes, turn passed';next(r)}
    else {r.choices=legal(r.players[me],d);if(!r.choices.length){r.message+=' — no moves';next(r)}}
  } else if(action==='move'){
    const i=b.piece;
    if(!Number.isInteger(i)||!r.choices.includes(i)||!r.die)return reply(res,409,{error:'Invalid move'});
    const p=r.players[me],d=r.die;
    p.pieces[i]=p.pieces[i]===-1?0:p.pieces[i]+d;
    let extra=d===6, v=p.pieces[i];
    r.message=p.name+' moved';
    if(v<=50){
      let pos=globalPos(r.colors[me],v);
      if(!safe.has(pos))r.players.forEach((q,j)=>{if(j!==me)q.pieces.forEach((u,k)=>{
        if(u>=0&&u<=50&&globalPos(r.colors[j],u)===pos){q.pieces[k]=-1;extra=true;r.message='Capture! Extra roll'}
      })});
    }
    if(v===56){extra=true;r.message='Piece finished! Extra roll'}
    if(p.pieces.every(v=>v===56)){r.phase='finished';r.winner=me;r.message=p.name+' wins!'}
    else if(extra){r.die=0;r.choices=[]}
    else next(r);
  } else return reply(res,400,{error:'Unknown action'});
  r.version++;reply(res,200,state(r,me));
}
const server=http.createServer((req,res)=>{
  if(req.method==='GET'&&req.url==='/health')return reply(res,200,{ok:true});
  if(req.method!=='POST'||req.url!=='/api')return reply(res,404,{error:'Not found'});
  let data='';req.on('data',chunk=>{data+=chunk;if(data.length>8192)req.destroy()});
  req.on('end',()=>{try{handle(req,res,JSON.parse(data))}catch(e){reply(res,400,{error:'Invalid request'})}});
});
setInterval(()=>{for(const [c,r] of rooms)if(Date.now()-r.updated>6*3600000)rooms.delete(c)},60000).unref();
if(require.main===module)server.listen(Number(process.env.PORT||8080),'0.0.0.0',()=>console.log('Ludo server listening'));
module.exports={server,path,legal,globalPos};

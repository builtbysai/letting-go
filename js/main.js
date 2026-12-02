// Each flight mark records position in the frame, apparent wingspan, heading and bank.
// Headings are unwrapped so a full circle carries through the interpolation.
const paths = [
 [[0,.08,.59,.23,57,-24],[4,.26,.43,.29,53,-15],[8,.49,.30,.33,78,15],[11,.60,.31,.30,139,48],[14,.57,.43,.27,218,54],[17,.43,.44,.31,289,40],[20,.40,.32,.34,357,29],[23,.49,.26,.34,421,26],[25,.53,.28,.34,460,44]],
 [[0,.83,.38,.13,273,40],[4,.69,.37,.17,253,21],[8,.50,.47,.22,238,-28],[11,.40,.48,.25,291,-46],[14,.39,.35,.29,358,-43],[17,.53,.28,.26,426,-20],[20,.63,.33,.25,509,35],[23,.60,.36,.28,592,49],[25,.53,.28,.30,642,60]]
];
const exits=[
 [[34,.58,.63,.35,92,-30],[36,.72,.68,.37,90,-39],[39,.84,.53,.30,42,-30],[44,.87,.33,.20,7,-24],[50,.94,.22,.12,61,6]],
 [[34,.54,.65,.29,262,24],[36,.41,.72,.32,260,35],[39,.25,.62,.30,308,48],[44,.17,.42,.21,342,32],[50,.09,.30,.14,294,10]]
];
const rad=Math.PI/180;
const clamp=v=>Math.min(1,Math.max(0,v));
const mix=(a,b,k)=>a+(b-a)*k;
function ramp(a,b,t){const u=clamp((t-a)/(b-a));return u*u*(3-2*u)}
function curve(knots,t){
 if(t<=knots[0][0])return knots[0].slice(1);
 if(t>=knots.at(-1)[0])return knots.at(-1).slice(1);
 const i=knots.findIndex(p=>p[0]>t)-1;
 const a=knots[Math.max(0,i-1)],b=knots[i],c=knots[i+1],d=knots[Math.min(i+2,knots.length-1)];
 const dt=c[0]-b[0],u=(t-b[0])/dt,v=1-u;
 return b.slice(1).map((p,j)=>{const k=j+1;return v*v*(1+2*u)*p+u*u*(3-2*u)*c[k]+dt*u*v*(v*(c[k]-a[k])/(c[0]-a[0])-u*(d[k]-b[k])/(d[0]-b[0]))});
}
const canvas=document.querySelector('canvas'), ctx=canvas.getContext('2d'), sea=document.querySelector('#sea');
async function plate(name){const img=new Image();img.src='art/'+name+'.webp';await img.decode();return img}
const birds=await Promise.all([plate('umber'),plate('silver'),sea.decode()]).then(a=>a.slice(0,2));
let w,h,dpr;
function resize(){w=canvas.clientWidth;h=canvas.clientHeight;dpr=Math.min(devicePixelRatio,2);canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)}
// The inner wing rotates at the shoulder. The wrist lags the shoulder on a
// downstroke and flexes the outer primaries back on the recovery stroke.
function stroke(t,id){
 const beats=id?[3.1,4.16,12.2,19.6,35.3,36.48,41.2]:[1.3,2.45,10.4,16.3,34.9,36.0,40.0];
 return beats.reduce((v,start)=>{const u=clamp((t-start)/(1.03+id*.12));return v+Math.sin(u*2*Math.PI)*Math.sin(Math.PI*u)**1.5},0);
}
function pose(t,id){
 const lock=ramp(21.9,25,t)*(1-ramp(33.7,36.2,t));
 const [x,y,size,head,bank]=curve(t<30?paths[id]:exits[id],t);
 const u=clamp((t-24.4)/10.1);
 const theta=462+id*180+35*u+292*u*u+7*Math.sin(3*u);
 const near=1-ramp(35,48,t);
 const yaw=head+Math.atan2(Math.sin((theta-head)*rad),Math.cos((theta-head)*rad))/rad*lock;
 const roll=mix(bank,(id?52:41)+20*Math.sin(u*7+id),lock)*rad;
 const span=mix(size,id?.30:.345,lock)*Math.min(w,h*1.85)*mix(1.28,1,clamp(w/h-.55));
 const gripX=(.517+.045*u+.012*Math.sin(6*u))*w;
 const gripY=(.273+.045*u+.327*u*u)*h;
 return {x:mix(x*w,gripX,lock),y:mix(y*h,gripY,lock),size:span,head:yaw*rad,bank:roll,lock,near,u};
}
function drawBird(t,id,p){
 const img=birds[id],beats=stroke(t,id),lag=stroke(t-.115,id);
 ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.head);
 // As the breast leans away from the viewer, the bent legs reach toward the
 // common pivot. Both sets of toes close on the same point in the painting.
 const reach=p.lock*.090*p.size;
 const footX=p.lock*(id?-.026:.018)*p.size;
 ctx.translate(-footX,-reach);
 const section=(u)=>{
   const a=Math.abs(u), side=Math.sign(u);
   const shoulder=.24+.52*beats+.075*Math.sin(t*1.05+id*3+side*.36);
   const wrist=.30*lag-.22*beats+.10*Math.sin(t*1.55+id+side*.55);
   const arm=Math.min(a,.27),hand=Math.max(0,a-.27);
   const b=p.bank*side;
   const x=side*(arm*Math.cos(b+shoulder)+hand*Math.cos(b+shoulder+wrist));
   const depth=arm*Math.sin(b+shoulder)+hand*Math.sin(b+shoulder+wrist);
   return [x*p.size,(depth*.53+hand*(.09+.28*p.lock))*p.size,1+.17*depth];
 };
 const n=64,step=img.width/n;
 for(let i=0;i<n;i++){
   const u=i/n-.5,A=section(u),B=section((i+1)/n-.5);
   ctx.save();
   ctx.transform((B[0]-A[0])/step,(B[1]-A[1])/step,0,p.size/img.width*A[2],A[0],A[1]);
   ctx.drawImage(img,i*step,0,step,img.height,0,-img.height*.553,step+.55,img.height);
   ctx.restore();
 }
 if(p.lock>.01){
   ctx.strokeStyle='#866a45';ctx.lineCap='round';ctx.lineWidth=Math.max(.6,p.size*.007);
   for(const side of [-1,1]){
     ctx.beginPath();ctx.moveTo(side*.021*p.size,0);
     ctx.quadraticCurveTo(side*.032*p.size,reach*.64,footX+side*p.size*.009,reach);
     ctx.stroke();
     ctx.beginPath();ctx.lineWidth=Math.max(.5,p.size*.003);ctx.moveTo(footX+side*p.size*.009,reach);ctx.quadraticCurveTo(footX,reach+p.size*.012,footX-side*.006*p.size,reach);ctx.stroke();
   }
 }
 ctx.restore();
}
function paint(t){
 ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
 const fall=ramp(24,35,t),lift=ramp(36,50,t);
 sea.style.transform='translate('+(-.55*Math.sin(t*.095))+'%,'+(-2.4*fall+1.3*lift)+'%) scale('+(1.075+.034*ramp(10,25,t)-.033*lift)+')';
 const a=pose(t,0),b=pose(t,1);
 drawBird(t,1,b);drawBird(t,0,a);
}
const mark=new URLSearchParams(location.search).get('at');
let time=mark===null?0:clamp((Number(mark)||0)/50)*50;
let paused=mark!==null||matchMedia('(prefers-reduced-motion: reduce)').matches;
let last=0,raf=0;
function tick(now){raf=0;if(last)time=Math.min(50,time+(now-last)/1000);last=now;paint(time);if(time<50&&!paused)raf=requestAnimationFrame(tick)}
function toggle(replay=false){if(replay||time>=50){time=0;paused=false}else paused=!paused;cancelAnimationFrame(raf);last=0;if(!paused)raf=requestAnimationFrame(tick)}
canvas.onclick=()=>toggle();
window.onkeydown=e=>{if(e.code==='Space'){e.preventDefault();toggle()}if(e.key.toLowerCase()==='r')toggle(true)};
document.addEventListener('visibilitychange',()=>{last=0});
window.onresize=()=>{resize();paint(time)};
resize();paint(time);if(!paused)raf=requestAnimationFrame(tick);

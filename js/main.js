import * as T from '../lib/three.module.js';
import {eagle} from './eagles.js';
import {atmosphere} from './atmosphere.js';
const canvas=document.querySelector('canvas');
const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=.96;
const scene=new T.Scene(),sky=atmosphere(scene),camera=new T.PerspectiveCamera(36,1,.40,360);
const birds=[eagle(0),eagle(1)];birds.forEach((b,i)=>{scene.add(b.root);b.root.scale.setScalar(i?.90:1)});
const vec=(x,y,z)=>new T.Vector3(x,y,z),sat=T.MathUtils.clamp;
const ramp=(a,b,t)=>T.MathUtils.smoothstep(t,a,b);
const lerp=T.MathUtils.lerp, end=46;
// Cubic Hermite flight paths retain incoming velocity at each mark.
function track(keys,t){
 let i=keys.findIndex(k=>k[0]>t)-1;if(t>=keys.at(-1)[0])i=keys.length-2;i=Math.max(0,i);
 const a=keys[Math.max(0,i-1)],b=keys[i],c=keys[i+1],d=keys[Math.min(i+2,keys.length-1)],dt=c[0]-b[0],u=sat((t-b[0])/dt,0,1),v=1-u;
 return vec(...[1,2,3].map(k=>v*v*(1+2*u)*b[k]+u*u*(3-2*u)*c[k]+dt*u*v*(v*(c[k]-a[k])/(c[0]-a[0])-u*(d[k]-b[k])/(d[0]-b[0]))));
}
const routes=[
 [[-1,-6,.0,1],[0,-5.2,.30,.75],[4,-1.5,1.5,-.8],[7,1.7,2.4,-2.4],[10,3.3,2.9,-.6],[13,2.3,3.2,1.8],[16,-.5,3.8,2.6],[19,-1.6,4.4,1],[22,-.2,4.6,-.3],[27,.5,2.8,-1],[31,.7,-1,-.5],[33,1.7,-2.4,.7],[35,3.2,-2.8,1],[38,5.2,-1.7,-.5],[42,5.9,.2,-4],[47,4.8,1.4,-9]],
 [[-1,6,1.8,-4],[0,5.4,1.85,-3.6],[4,2.6,2,-1.8],[7,.1,2.1,-.5],[10,-2.7,2.8,-1],[13,-3.1,3.3,-3.3],[16,-.9,3.8,-4.2],[19,1.4,4.2,-2.1],[22,.3,4.6,-.3],[27,.5,2.8,-1],[31,.7,-1,-.5],[33,-.5,-2.75,-1.2],[35,-2.3,-3.15,-1.5],[38,-4.8,-1.9,-3],[42,-6.3,.0,-5.9],[47,-7,1.4,-10]]
];
const look=new T.Object3D(),up=vec(0,1,0),sharedAxis=vec(.19,.42,.887).normalize();
function frames(t,id){
 const path=routes[id],at=track(path,t),before=track(path,t-.25),after=track(path,t+.25),delta=after.clone().sub(before);
 const tangent=delta.clone().normalize();
 const later=track(path,t+.72).sub(after).normalize(),bend=tangent.clone().cross(later).y;
 look.position.copy(at);look.up.copy(up);look.lookAt(at.clone().sub(tangent));
 const free=look.quaternion.clone().multiply(new T.Quaternion().setFromAxisAngle(vec(0,0,1),sat(bend*3.5,-.92,.92)));
 const link=ramp(18.4,22.2,t)*(1-ramp(31.9,34.5,t)),u=sat((t-21.5)/11.5,0,1);
 const contact=vec(.12+1.05*u,4.66-.80*u-6.38*u*u,-.45-.52*Math.sin(u*3.1));
 const spin=.45+1.2*u+6.65*u*u-.23*Math.sin(5*u);
 const turn=new T.Quaternion().setFromAxisAngle(sharedAxis,spin);
 const tucked=new T.Quaternion().setFromEuler(new T.Euler(id?.14:-.11,id?-1.15:1.12,id?2.96:-.21,'YXZ')).premultiply(turn);
 return {at,free,tucked,contact,link,u,bend};
}
// Select a continuous quaternion branch throughout each rendezvous. Independent
// shortest-arc choices can reverse the bank abruptly as relative headings pass 180°.
const signs=[[],[]];
for(let id=0;id<2;id++){
 for(const [start,finish] of [[18.4,22.2],[31.9,34.5]]){
  let previous=null;const samples=[];
  for(let i=0;i<=160;i++){
   const f=frames(lerp(start,finish,i/160),id);
   const rel=f.free.clone().invert().multiply(f.tucked);
   if(previous && rel.dot(previous)<0)rel.set(-rel.x,-rel.y,-rel.z,-rel.w);
   samples.push(rel);previous=rel;
  }
  const sign=samples[80].w<0?-1:1;
  signs[id].push({start,finish,samples,sign});
 }
}
function pose(t,id){
 const {at,free,tucked,contact,link,u,bend}=frames(t,id);
 let q=free;
 if(link>=1)q=tucked;
 else if(link>0){
  const segment=signs[id][t<25?0:1],rel=free.clone().invert().multiply(tucked);
  const i=Math.round(160*sat((t-segment.start)/(segment.finish-segment.start),0,1));
  const sign=(rel.dot(segment.samples[i])<0?-1:1)*segment.sign;
  const angle=Math.acos(sat(sign*rel.w,-1,1));
  const k=Math.sin(link*angle)/Math.max(.000001,Math.sin(angle));
  q=free.multiply(new T.Quaternion(sign*rel.x*k,sign*rel.y*k,sign*rel.z*k,Math.cos(link*angle))).normalize();
 }
 const grip=vec((id?-1:1)*.087,-.43,.16).multiplyScalar(id?.90:1).applyQuaternion(q);
 return {position:at.lerp(contact.sub(grip),link),q,link,u,bend};
}
function beats(t,id){
 const cues=id?[2.2,3.15,10.1,14.9,15.89,32.9,33.92,39]:[1.0,2.03,7.9,13.3,17.7,33.34,34.32,38.1];
 return cues.reduce((sum,start)=>{const u=sat((t-start)/(id?1.02:.96),0,1);return sum+Math.sin(Math.PI*2*u)*Math.sin(Math.PI*u)**1.3},0);
}
function animateBird(b,id,t){
 const p=pose(t,id);b.root.position.copy(p.position);b.root.quaternion.copy(p.q);
 const flap=beats(t,id),lag=beats(t-.14,id),flare=ramp(31.6,33.5,t)*(1-ramp(34,36.5,t));
 for(const {s,arm,hand} of b.wings){
 const asym=.06*Math.sin(t*.94+id*2+s*.6)+.28*p.bend*s;
 arm.rotation.z=s*(.10+.62*flap+asym+.15*p.link*Math.sin(5*p.u+id+s*.4));
 arm.rotation.y=-s*(.05+.18*p.link+.12*Math.max(0,flap));
 hand.rotation.z=s*(-.15+.31*lag-.28*flap-.09*flare);
 hand.rotation.y=-s*(.08+.23*p.link+.25*Math.max(0,lag));
 }
 b.fan.forEach((f,i)=>f.rotation.y=(i-5)*(.013+.032*flare-.011*p.link));
 b.tail.rotation.x=.07+.13*flare-.03*flap;
 b.head.rotation.y=.09*Math.sin(t*.74+id);b.head.rotation.z=-.20*p.bend;
 b.legs.forEach(l=>l.rotation.x=lerp(-1.18,0,p.link));
 return p.position;
}
function draw(t){
 const a=animateBird(birds[0],0,t),b=animateBird(birds[1],1,t),mid=a.clone().lerp(b,.46);
 const contact=ramp(16,23,t)*(1-ramp(33,40,t)),wide=a.distanceTo(b);
 const center=mid.clone();center.y-=.22+.15*ramp(30,40,t);
 const distance=Math.max(8.1+wide*.80-.6*contact,(wide+4.2)/(.64*camera.aspect));
 const az=-.16+.34*ramp(2,23,t)-.23*ramp(31,46,t);
 camera.position.copy(center).add(vec(distance*Math.sin(az),distance*(.19+.17*contact),distance*Math.cos(az)));
 camera.lookAt(center);sky.position.copy(camera.position);renderer.render(scene,camera);
}
const at=new URLSearchParams(location.search).get('at');
let time=at===null?0:sat(Number(at)||0,0,end),paused=at!==null||matchMedia('(prefers-reduced-motion: reduce)').matches,last=null;
function resize(){const w=innerWidth,h=innerHeight;renderer.setPixelRatio(Math.min(devicePixelRatio,1.7));renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();draw(time)}
function tick(now){if(!paused){if(last!==null)time=Math.min(end,time+(now-last)/1000);draw(time);if(time>=end)paused=true}last=now;requestAnimationFrame(tick)}
function toggle(replay=false){if(replay||time>=end){time=0;paused=false}else paused=!paused;last=null}
canvas.onclick=()=>toggle();onkeydown=e=>{if(e.code==='Space'){e.preventDefault();toggle()}if(e.key.toLowerCase()==='r')toggle(true)};
onresize=resize;document.addEventListener('visibilitychange',()=>{last=null});resize();requestAnimationFrame(tick);

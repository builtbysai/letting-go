import * as T from '../lib/three.module.js';
const V=(x,y,z)=>new T.Vector3(x,y,z);
const group=(p,x=0,y=0,z=0)=>{const g=new T.Group();p.add(g);g.position.set(x,y,z);return g};
const skin=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.71,metalness:.13});
function surface(parent,rows,colorAt){
 const positions=[],colors=[],indices=[];
 rows.forEach((row,i)=>row.forEach((p,j)=>{
  positions.push(...p.toArray());colors.push(...colorAt(i,j).toArray());
  if(i&&j){const k=i*row.length+j,n=row.length;indices.push(k-n-1,k-1,k,k-n-1,k,k-n)}
 }));
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setIndex(indices);g.computeVertexNormals();
 parent.add(new T.Mesh(g,skin));
}
const tint=(hex,v)=>new T.Color(hex).multiplyScalar(v);
function loft(parent,stations,color){
 const rows=stations.map(([z,y,w,h])=>Array.from({length:25},(_,i)=>V(w*Math.cos(i*Math.PI/12),y+h*Math.sin(i*Math.PI/12),z)));
 surface(parent,rows,(i,j)=>tint(color,.84+.15*Math.sin(j*Math.PI/12)+.08*Math.cos(i*.8)));
}
function feather(parent,base,tip,width,color,seed=0){
 const d=tip.clone().sub(base), transverse=V(d.z,0,-d.x).normalize();
 const rows=[];
 for(let i=0;i<=14;i++){
  const u=i/14, w=width*Math.pow(Math.sin(Math.PI*(.012+.978*u)),.57)*(1-.21*u);
  const center=base.clone().addScaledVector(d,u);center.y+=.036*Math.sin(Math.PI*u);
  rows.push([-1,-.57,-.038,0,.038,.57,1].map(q=>{
   const p=center.clone().addScaledVector(transverse,w*q*(q<0?.82:1.16));
   p.y+=.017*(1-Math.abs(q))-.024*q*q+.012*Math.sin(u*3+seed)*q;return p;
  }));
 }
 surface(parent,rows,(i,j)=>j===3?new T.Color(color).lerp(new T.Color('#d6a675'),.36):tint(color,.83+.13*Math.sin(i*.85+seed)+.13*(j/6)-.21*(i/14)**4));
}
function tube(parent,points,radii,color){
 const path=new T.CatmullRomCurve3(points),rows=[];
 for(let i=0;i<=12;i++){const u=i/12,p=path.getPoint(u),v=path.getTangent(u),a=V(1,0,0).cross(v).normalize(),b=v.clone().cross(a),r=T.MathUtils.lerp(radii[0],radii[1],u);
 rows.push(Array.from({length:9},(_,j)=>p.clone().addScaledVector(a,Math.cos(j*Math.PI/4)*r).addScaledVector(b,Math.sin(j*Math.PI/4)*r)))}
 surface(parent,rows,()=>new T.Color(color));
}
// Merge rigid pieces attached to the same joint. The plumage moves in anatomical groups.
function bake(joint){
 for(const child of [...joint.children])if(child.isGroup)bake(child);
 const meshes=joint.children.filter(o=>o.isMesh);if(meshes.length<2)return;
 const ps=[],cs=[],ns=[],ix=[];let offset=0;
 for(const m of meshes){const g=m.geometry;ps.push(...g.attributes.position.array);cs.push(...g.attributes.color.array);ns.push(...g.attributes.normal.array);for(const k of g.index.array)ix.push(offset+k);offset+=g.attributes.position.count;joint.remove(m);g.dispose()}
 const g=new T.BufferGeometry();for(const [key,data] of [['position',ps],['color',cs],['normal',ns]])g.setAttribute(key,new T.Float32BufferAttribute(data,3));g.setIndex(ix);joint.add(new T.Mesh(g,skin));
}
export function eagle(id){
 const root=new T.Group(), plum=id?['#50435f','#76617e','#a599a5','#40344c']:['#452f43','#704450','#a86d65','#342738'];
 const hood=id?'#dbbda2':'#c59172';
 loft(root,[[-.45,.03,.015,.04],[-.37,.045,.13,.13],[-.23,.015,.19,.19],[0,0,.216,.205],[.22,.005,.178,.16],[.42,.025,.105,.10],[.58,.038,.017,.026]],plum[1]);
 // Contour feathers overlap along the flanks and keel, following the body profile.
 for(let row=0;row<5;row++)for(let j=0;j<14;j++){
  const a=j*Math.PI/7+row*.12,z=-.29+row*.113,rad=.17+.027*Math.sin((z+.29)*6)-.060*Math.max(0,z);
  const pivot=group(root,rad*Math.cos(a),rad*Math.sin(a),z);
  pivot.rotation.z=a-Math.PI/2;
  feather(pivot,V(0,0,0),V(.009*Math.sin(j),-.024,.21),.051,row<2?plum[1]:plum[0],j+row);
  // Bake each local transform into its geometry so flank feathers share one draw.
  const tile=pivot.children[0];pivot.updateMatrix();tile.geometry.applyMatrix4(pivot.matrix);root.add(tile);root.remove(pivot);
 }
 const head=group(root,0,.035,-.31);
 loft(head,[[-.33,.055,.04,.055],[-.29,.066,.085,.085],[-.20,.069,.112,.11],[-.10,.044,.127,.123],[.02,.018,.135,.13],[.12,.009,.10,.092]],hood);
 loft(head,[[-.432,-.024,.004,.008],[-.426,.018,.022,.044],[-.396,.052,.035,.053],[-.325,.063,.058,.058],[-.274,.046,.063,.046]],'#cb9762');
 for(const s of [-1,1]){
  const eye=group(head,s*.093,.083,-.215);
  loft(eye,[[-.028,0,.004,.005],[0,0,.023,.022],[.029,0,.004,.006]],'#211725');
  tube(head,[V(s*.076,.118,-.272),V(s*.106,.115,-.21),V(s*.12,.108,-.146)],[.011,.003],hood);
 }
 const wings=[];
 for(const s of [-1,1]){
  const arm=group(root,s*.105,.064,-.105),hand=group(arm,s*.89,-.015,-.02);
  // Broad secondaries overlap under the mantle. The outer seven primaries separate under load.
  for(let i=0;i<12;i++){const u=i/11;feather(arm,V(s*u*.88,-.011+.009*u,-.052),V(s*(.10+u*.985),-.05+.034*u,.56-.10*u),.10,plum[i%4===0?1:0],i)}
  for(let i=0;i<8;i++){const u=i/7;feather(hand,V(s*(.015+.145*u),-.01-i*.001,-.03),V(s*(.26+1.01*Math.sin(1.40*u)),-.092+.08*u,.52-.64*u+.05*Math.sin(Math.PI*u)),.115-.028*u,plum[i<4?0:3],i+20)}
  for(const [joint,reach,outer] of [[arm,.91,false],[hand,.42,true]]){
   const rows=Array.from({length:17},(_,i)=>{const u=i/16;return Array.from({length:9},(_,j)=>{const c=j/8;return V(s*(reach*u+.11*c*u),.018+.052*Math.sin(Math.PI*c)-.026*u,-.144+.049*Math.cos(u*6)+c*(outer?.30:.48)*(1-.25*u))})});
   surface(joint,rows,(i,j)=>tint(plum[1],.86+.11*Math.cos(j*.42)));
   for(let row=0;row<2;row++)for(let i=0;i<(outer?6:12);i++){const u=i/(outer?6:12),z=-.13+row*.11;feather(joint,V(s*u*reach,.071-row*.015,z),V(s*(u*reach+.11),.04-row*.023,z+.30-.06*u),outer?.068:.084,plum[(i+row)%5===0?2:1],i)}
  }
  wings.push({s,arm,hand});
 }
 const tail=group(root,0,.026,.34),fan=[];
 for(let i=-5;i<=5;i++){const p=group(tail);feather(p,V(i*.009,-Math.abs(i)*.002,0),V(i*.044,0,.65-.055*Math.abs(i/5)),.060,id?'#b5a7ae':'#895759',i);fan.push(p)}
 const legs=[];
 for(const s of [-1,1]){
  const leg=group(root,s*.087,-.105,.11);legs.push(leg);
  tube(leg,[V(0,0,0),V(0,-.13,.044),V(s*.012,-.285,.08)],[.035,.020],'#b4805c');
  for(let j=-1;j<=1;j++){const x=s*.012+j*.032; tube(leg,[V(s*.012,-.273,.08),V(x,-.318,.046),V(x+j*.016,-.318,-.017)],[.018,.010],'#d7a674');tube(leg,[V(x+j*.016,-.318,-.017),V(x+j*.017,-.33,-.044),V(x+j*.017,-.354,-.033)],[.011,.001],'#292231')}
  tube(leg,[V(0,-.28,.08),V(0,-.32,.145),V(0,-.35,.12)],[.018,.002],'#6c4d46');
 }
 bake(root);
 return {root,head,wings,tail,fan,legs};
}

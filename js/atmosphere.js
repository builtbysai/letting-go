import * as T from '../lib/three.module.js';
const noise=`
float hash(vec3 p){p=fract(p*.3183099+vec3(.15,.32,.48));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float noise3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
float mist(vec3 p){return .57*noise3(p)+.27*noise3(p*2.03)+.12*noise3(p*4.07)+.04*noise3(p*8.2);}
`;
export function atmosphere(scene){
 const sky=new T.Mesh(new T.SphereGeometry(180,48,24),new T.ShaderMaterial({side:T.BackSide,depthWrite:false,vertexShader:`varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:`varying vec3 dir;${noise}
 void main(){vec3 d=normalize(dir);float h=d.y;vec3 sun=normalize(vec3(.39,.00,-1.));float angle=distance(d,sun);
 float veil=mist(d*vec3(5.,14.,4.)+vec3(1.1,6.,.5));
 vec3 sky=mix(vec3(.97,.53,.44),vec3(.35,.32,.62),smoothstep(-.14,.30,h+(veil-.5)*.14));
 sky=mix(sky,vec3(.12,.19,.45),smoothstep(.18,.73,h));sky=mix(sky,vec3(.35,.26,.51),smoothstep(-.17,-.68,h));
 sky=mix(sky,vec3(1.,.76,.51),.55*exp(-angle*3.6));
 sky=mix(sky,vec3(.88,.65,.73),.65*(1.-smoothstep(-.14,.015,h)));sky+=vec3(.07,.045,.063)*(veil-.38);sky=mix(sky,vec3(1.,.89,.70),1.-smoothstep(.081,.082,angle));
 float grain=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);gl_FragColor=vec4(sky+(grain-.5)*.008,1.);}`.replace('smoothstep(-.17,-.68,h)','(1.-smoothstep(-.68,-.17,h))')}));
 scene.add(sky);
 // An unbroken cloud sea, sculpted from overlapping smooth lobes at three scales.
 const cols=360,rows=250,xyz=[],rgb=[],indices=[];
 function random(i,j,n){const a=Math.sin(i*127.1+j*311.7+n*74.7)*43758.545;return a-Math.floor(a)}
 function lobes(x,z,n){
  const i=Math.floor(x),j=Math.floor(z);let height=-1.5;
  for(let a=i-1;a<=i+1;a++)for(let b=j-1;b<=j+1;b++){
   const dx=x-a-random(a,b,n)*.76-.12,dz=z-b-random(a,b,n+2)*.76-.12;
   const cap=.32+.48*random(a,b,n+4)-1.6*(dx*dx+dz*dz);
   const k=.20,h=Math.max(k-Math.abs(height-cap),0)/k;
   height=Math.max(height,cap)+h*h*k*.25;
  }
  return height;
 }
 const violet=new T.Color('#443e80'),rose=new T.Color('#cd789d'),cream=new T.Color('#ffcca7');
 for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
  const x=(i/cols-.5)*76,z=-58+j/rows*72;
  const broad=lobes(x*.14,z*.18,2),detail=lobes(x*.40,z*.47,7),fine=lobes(x*.92,z,13);
  const y=-10.2+3.0*broad+1.35*detail+.47*fine+1.4*Math.sin(x*.17+z*.12)+.87*Math.sin(z*.32-x*.11);
  xyz.push(x,y,z);const c=violet.clone().lerp(rose,Math.max(0,Math.min(.92,.32+broad*.42+detail*.24))).lerp(cream,Math.max(0,(detail+fine*.3-.15)*.55));rgb.push(...c.toArray());
  if(i&&j){const k=j*(cols+1)+i;indices.push(k-cols-2,k-1,k,k-cols-2,k,k-cols-1)}
 }
 // Light travelling across neighbouring cloud crests leaves cool, broad occlusion.
 for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
  const k=(j*(cols+1)+i)*3;let shade=0;
  for(const stride of [2,5,10,18]){
   const n=(Math.max(0,j-stride)*(cols+1)+Math.min(cols,i+stride))*3;
   shade=Math.max(shade,(xyz[n+1]-xyz[k+1])/(stride*.27)-.32);
  }
  shade=Math.min(.70,shade*.48);rgb[k]*=1-shade;rgb[k+1]*=1-shade*.80;rgb[k+2]*=1-shade*.43;
 }
 const field=new T.BufferGeometry();field.setAttribute('position',new T.Float32BufferAttribute(xyz,3));field.setAttribute('color',new T.Float32BufferAttribute(rgb,3));field.setIndex(indices);field.computeVertexNormals();
 scene.add(new T.Mesh(field,new T.MeshStandardMaterial({vertexColors:true,roughness:1})));
 scene.fog=new T.FogExp2('#e3adba',.027);
 scene.add(new T.HemisphereLight('#ffe7e4','#846caa',1.26));
 for(const [color,energy,x,y,z] of [['#ffe3be',3.4,4,7,-5],['#ef9fae',1.0,-7,2,3],['#bcd4ff',1.55,-2,5,7]]){
 const l=new T.DirectionalLight(color,energy);l.position.set(x,y,z);scene.add(l)}
 return sky;
}

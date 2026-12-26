import * as THREE from 'three';
import {seededRandom} from './shapes.js';

// Sprigs overlap clockwise. Narrow, ridged leaflets catch the existing scene lights.
export function createWreathFoliage(){
 const random=seededRandom(2512),vertices=[],colors=[];
 const greens=[0x114936,0x196447,0x227653,0x348456,0x488754].map(value=>new THREE.Color(value));
 const tau=Math.PI*2;
 function triangle(a,b,c,tint){
  vertices.push(...a,...b,...c);
  for(let i=0;i<3;i++)colors.push(tint.r,tint.g,tint.b);
 }
 for(let sprig=0;sprig<210;sprig++){
  const angle=tau*(sprig+random()*.6)/210,layer=sprig%3-1;
  const r=2.32+layer*.30+(random()-.5)*.16;
  const x=r*Math.cos(angle),y=r*Math.sin(angle);
  const z=.13-.095*Math.abs(layer)+(random()-.5)*.22;
  const dir=angle+Math.PI/2-layer*.62+(random()-.5)*.42;
  const dx=Math.cos(dir),dy=Math.sin(dir),length=.44+random()*.33;
  const tint=greens[Math.floor(random()*greens.length)];
  for(let pair=0;pair<12;pair++){
   const u=pair/12;
   for(const side of [-1,1]){
    const bx=x+dx*u*length,by=y+dy*u*length,bz=z+u*.16;
    const needle=(.10+.19*(1-u))*(.85+.3*random());
    const nx=dx*.63-side*dy*.78,ny=dy*.63+side*dx*.78;
    const midX=bx+needle*nx*.37,midY=by+needle*ny*.37;
    const width=.018+.012*(1-u);
    const left=[midX-ny*width,midY+nx*width,bz+.02];
    const right=[midX+ny*width,midY-nx*width,bz+.02];
    const ridge=[midX,midY,bz+.045],tip=[bx+nx*needle,by+ny*needle,bz+.07];
    triangle([bx,by,bz],left,ridge,tint);triangle([bx,by,bz],ridge,right,tint);
    triangle(left,tip,ridge,tint);triangle(ridge,tip,right,tint);
   }
  }
 }
 const geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
 geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
 geometry.computeVertexNormals();
 const leaves=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.76,side:THREE.DoubleSide,alphaHash:true}));
 const berries=new THREE.InstancedMesh(new THREE.SphereGeometry(1,10,8),
  new THREE.MeshStandardMaterial({color:0xaa1631,roughness:.33,metalness:.12,alphaHash:true}),36);
 const berry=new THREE.Object3D();
 for(let i=0;i<36;i++){
  const bunch=Math.floor(i/3),angle=tau*(bunch+.29)/12;
  const radius=2.4+.23*Math.sin(bunch*2.4);
  const offset=tau*(i%3)/3+bunch;
  berry.position.set(radius*Math.cos(angle)+.085*Math.cos(offset),radius*Math.sin(angle)+.085*Math.sin(offset),.42+random()*.05);
  berry.scale.setScalar(.075+.028*random());berry.updateMatrix();berries.setMatrixAt(i,berry.matrix);
 }
 const group=new THREE.Group();group.add(leaves,berries);group.visible=false;
 return group;
}

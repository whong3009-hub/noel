import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const gold=0xe3b45f, ruby=0xaa233d, pine=0x18614d;
// Height, azimuth, size and tilt. Larger accents sit on the broader branches.
const placements=[
 ['bow',.697,102,.51,-.12], ['bauble',.090,315,.49,.09], ['gift',.218,79,.63,-.10], ['bell',.130,255,.59,-.18],
 ['bauble',.490,169,.39,-.07], ['gift',.533,278,.37,.13], ['bell',.390,35,.47,.16], ['bow',.292,196,.72,.17],
 ['bow',.320,118,.72,.13], ['gift',.163,142,.61,.12], ['bell',.839,226,.275,-.07], ['bauble',.078,24,.57,-.08],
 ['gift',.349,225,.48,-.15], ['bell',.230,327,.47,-.14], ['bauble',.542,61,.33,.12], ['bow',.478,300,.47,-.18],
 ['bow',.590,171,.28,.09], ['gift',.610,50,.31,.09], ['bell',.461,113,.44,.21], ['bauble',.752,326,.26,-.07],
 ['bauble',.188,207,.40,.11],
];

function sphere(x,y,z){
 return new THREE.SphereGeometry(1,20,14).scale(x,y,z);
}
function hoop(radius,tube){
 return new THREE.TorusGeometry(radius,tube,8,32);
}

// A closed strip folds back towards the knot, leaving an opening in each loop.
function foldedLoop(side){
 const vertices=[],indices=[];
 for(let i=0;i<=32;i++){
  const t=i*Math.PI/16,reach=(1-Math.cos(t))*.5;
  const x=side*(.045+.53*reach),y=.13*reach+.12*Math.sin(t);
  const width=.045+.14*reach,z=.17*Math.sin(t);
  vertices.push(x,y-width,z-.028*reach,x,y+width,z+.028*reach);
  if(i){const j=2*i;indices.push(j-2,j-1,j,j,j-1,j+1);}
 }
 const geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
 geometry.setIndex(indices);geometry.computeVertexNormals();
 return geometry;
}
function ribbonTail(side){
 const shape=new THREE.Shape();
 shape.moveTo(0,.02);shape.quadraticCurveTo(side*.09,-.10,side*.29,-.32);
 shape.lineTo(side*.18,-.30);shape.lineTo(side*.15,-.42);
 shape.quadraticCurveTo(side*.02,-.25,-side*.055,-.025);
 shape.closePath();
 return new THREE.ShapeGeometry(shape).rotateX(side*.19).translate(0,0,-.05);
}
function makeModel(kind,color){
 const parts=[];
 function add(geometry,tint,x=0,y=0,z=0){
  const flat=geometry.index?geometry.toNonIndexed():geometry;
  if(flat!==geometry)geometry.dispose();
  flat.deleteAttribute('uv');
  flat.translate(x,y,z);
  const rgb=new THREE.Color(tint),colors=new Float32Array(flat.attributes.position.count*3);
  for(let i=0;i<colors.length;i+=3)rgb.toArray(colors,i);
  flat.setAttribute('color',new THREE.BufferAttribute(colors,3));
  parts.push(flat);
 }
 if(kind==='bow'){
  for(const side of [-1,1]){
   add(foldedLoop(side),ruby);
   add(ribbonTail(side),0x8d1b37);
  }
  add(sphere(.115,.109,.096),ruby,0,.008,.06);
 }else if(kind==='gift'){
  add(new THREE.BoxGeometry(.69,.58,.64),color,0,-.04);
  add(new THREE.BoxGeometry(.74,.13,.69),color,0,.244);
  add(new THREE.BoxGeometry(.12,.65,.70),gold);
  add(new THREE.BoxGeometry(.75,.65,.11),gold);
  for(const side of [-1,1])add(foldedLoop(side).scale(.47,.47,.55),gold,0,.36);
 }else if(kind==='bell'){
  const profile=[[.018,.35],[.13,.33],[.21,.24],[.25,.10],[.28,-.08],[.33,-.18],[.40,-.24],[.40,-.28],[.35,-.27],[.28,-.20],[.22,.04],[.14,.20],[.018,.24]];
  add(new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r,y)),32),gold);
  add(hoop(.37,.025).rotateX(Math.PI/2),0xffdc8a,0,-.25);
  add(sphere(.095,.12,.095),0xc7984b,0,-.31);
  add(hoop(.081,.023),gold,0,.405);
 }else{
  add(sphere(.34,.37,.34),color);
  add(hoop(.339,.012).rotateX(Math.PI/2),gold);
  add(new THREE.CylinderGeometry(.085,.113,.105,12),gold,0,.37);
  add(hoop(.059,.015),gold,0,.466);
 }
 const merged=mergeGeometries(parts);
 parts.forEach(part=>part.dispose());
 return merged;
}

export function createTreeDecorations(){
 const group=new THREE.Group();
 const material=new THREE.MeshStandardMaterial({vertexColors:true,metalness:.48,roughness:.32,side:THREE.DoubleSide,alphaHash:true});
 for(const [i,[kind,height,degrees,size,tilt]] of placements.entries()){
  const angle=THREE.MathUtils.degToRad(degrees);
  const radius=2.6*(1-height)*(1-.22*((height*5)%1))*1.08;
  const mesh=new THREE.Mesh(makeModel(kind,i%2?ruby:pine),material);
  mesh.name=kind;
  mesh.position.set(radius*Math.cos(angle),height*6.8-3.2,radius*Math.sin(angle));
  mesh.rotation.order='YXZ';
  mesh.rotation.set(.06,Math.PI/2-angle+(kind==='gift'?.32:0),tilt);
  mesh.scale.setScalar(size);
  const wreathAngle=Math.PI/2+(i*8%21)*Math.PI*2/21;
  const wreathRadius=i===0?2.57:2.09+.08*Math.sin(i*1.8);
  mesh.userData.treePose={position:mesh.position.clone(),rotation:mesh.quaternion.clone(),size};
  mesh.userData.wreathPose={
   position:new THREE.Vector3(wreathRadius*Math.cos(wreathAngle),wreathRadius*Math.sin(wreathAngle),i===0?.69:.53),
   rotation:new THREE.Quaternion().setFromEuler(new THREE.Euler(.04,kind==='gift'?.28:0,tilt*.8)),
   size:i===0?1.42:size*.92,
  };
  group.add(mesh);
 }
 return {group,material};
}

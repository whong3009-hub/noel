import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {createParticles,SHAPES,seededRandom,treeTintFor,cloudHorizontalScale,PALM_CLOUD_OVERSCAN} from './shapes.js';
import {cameraDive,transitionPoint} from './particle-motion.js';
import {ParticleText} from './particle-text.js';
import {DEFAULT_LIGHTING,TREE_COLOR_PRESETS,RIBBON_COLOR_PRESETS,presetColor} from './lighting-settings.js';
import {readPhotoAccent} from './photo-effects.js';
import {createTreeDecorations} from './tree-decorations.js';
import {createWreathFoliage} from './wreath.js';

const floorHeight=-3.5;
const treeLift=.56;
// Height fraction, azimuth in degrees, fraction of the local branch radius, ornament scale.
// The first seven give a complete arrangement. Later anchors fill the spaces between them.
const treeOrnaments=[
 [.310, 69,.90,1.05], [.605,138,.96,.86], [.135,351,.86,.96],
 [.445,237,.82,.82], [.790, 60,.91,.68], [.225,228,.96,.79], [.515,  3,.84,.94],
 [.355,165,.98,.70], [.085,111,.79,.81], [.655,294,.85,.72], [.398,321,.94,.80],
 [.178,282,.82,.84], [.475, 87,.89,.69], [.716,198,.97,.63], [.262, 15,.81,.72],
 [.113,177,.94,.70], [.562,207,.95,.70], [.335,258,.83,.65], [.205,108,.91,.63],
 [.418,135,.87,.69], [.155, 57,.98,.73],
].map(([height,degrees,depth,scale])=>{
 const angle=THREE.MathUtils.degToRad(degrees);
 const branchRadius=2.6*(1-height)*(1-.22*((height*5)%1));
 const radius=branchRadius*depth;
 return {position:[Math.cos(angle)*radius,height*6.8-3.2,Math.sin(angle)*radius],scale};
});
const pineBackground=new THREE.Color('#07140f');
const cloudBackground=new THREE.Color('#101e38');
const basePalette={gold:[0xd6b17c,2.4],green:[0x175541,1.2],red:[0x84263a,1.2],bright:[0xffe6b4,4]};
const treePalette={
 gold:[0xffc769,2.3],green:[0x279e50,1.42],red:[0xe75663,1.56],bright:[0xffecd0,3.3],
 jade:[0x64d481,1.65],ice:[0x87c7fa,1.77],rose:[0xf58eb7,1.51],champagne:[0xffe5b2,2.0],
};
const cloudPalette={gold:[0xffcb80,3],green:[0x5bbf9d,1.5],red:[0xd3556b,1.7],bright:[0xffe6b4,4]};
const THEMES={
 classic:{
  pineBackground,cloudBackground,basePalette,treePalette,cloudPalette,
 },
 ice:{
  pineBackground:new THREE.Color('#06101e'),
  cloudBackground:new THREE.Color('#0d1d3a'),
  basePalette:{gold:[0x9fd2ff,2.3],green:[0x1c4b75,1.25],red:[0x6e85c9,1.25],bright:[0xe6f4ff,3.9]},
  treePalette:{
   gold:[0xa8dcff,2.25],green:[0x2e78b8,1.45],red:[0x8ea4f5,1.5],bright:[0xf0f8ff,3.4],
   jade:[0x6fd8e8,1.7],ice:[0xa6e1ff,1.9],rose:[0xb8c2ff,1.5],champagne:[0xd9f0ff,2.1],
  },
  cloudPalette:{gold:[0xaee0ff,2.9],green:[0x5aa8d8,1.55],red:[0x949cf0,1.65],bright:[0xeaf6ff,4]},
 },
 rose:{
  pineBackground:new THREE.Color('#190a14'),
  cloudBackground:new THREE.Color('#1f122d'),
  basePalette:{gold:[0xf0b8a8,2.35],green:[0x6e2a4b,1.25],red:[0xb53c66,1.3],bright:[0xffe6ef,3.9]},
  treePalette:{
   gold:[0xffc7b5,2.25],green:[0xc95582,1.42],red:[0xf06d9b,1.58],bright:[0xfff0f5,3.35],
   jade:[0xe07aa4,1.65],ice:[0xd8b2ff,1.72],rose:[0xff99c2,1.75],champagne:[0xffe1cf,2.05],
  },
  cloudPalette:{gold:[0xffcbb8,2.95],green:[0xd67ca3,1.55],red:[0xe86b99,1.7],bright:[0xffe8f0,4]},
 },
 champagne:{
  pineBackground:new THREE.Color('#120e07'),
  cloudBackground:new THREE.Color('#171a2b'),
  basePalette:{gold:[0xe8c47a,2.45],green:[0x6e5326,1.25],red:[0xa86c36,1.25],bright:[0xfff0c8,4]},
  treePalette:{
   gold:[0xffd47a,2.35],green:[0xc29346,1.42],red:[0xe69553,1.52],bright:[0xfff3d4,3.45],
   jade:[0xd9b36c,1.65],ice:[0xffe3a8,1.78],rose:[0xf2b57c,1.52],champagne:[0xffebc0,2.15],
  },
  cloudPalette:{gold:[0xffd685,3.05],green:[0xcfa660,1.55],red:[0xde8e50,1.68],bright:[0xfff0cc,4]},
 },
};
const litColor=([color,intensity])=>new THREE.Color(color).multiplyScalar(intensity);
// 树体颜色只作用于枝叶类粒子（绿/翡翠/冰蓝），金色挂饰与红色装饰保持原主题色。
const BODY_TINTS=new Set(['green','jade','ice']);

export class ChristmasScene {
 constructor(container,options={}){
  this.theme=THEMES[options?.theme]||THEMES.classic;
  this.container=container;this.shape='tree';this.spread=1;this.spreadTarget=1;this.photos=[];this.hovered=-1;this.selected=-1;this.spin=0;this.low=false;
  this.reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;this.autoRotate=!this.reduced;
  this.scene=new THREE.Scene();this.scene.background=this.theme.pineBackground.clone();this.scene.fog=new THREE.FogExp2(this.theme.pineBackground,.021);
  this.renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
  this.renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.renderer.toneMappingExposure=.85;
  container.append(this.renderer.domElement);this.camera=new THREE.PerspectiveCamera(40,1,.1,100);this.camera.position.set(0,1.2,17);
  this.controls=new OrbitControls(this.camera,this.renderer.domElement);this.controls.target.set(0,.25,0);this.controls.enableDamping=true;this.controls.enablePan=false;this.controls.minDistance=3;this.controls.maxDistance=25;this.controls.maxPolarAngle=Math.PI*.75;
  const pmrem=new THREE.PMREMGenerator(this.renderer),room=new RoomEnvironment();this.env=pmrem.fromScene(room,.04);this.scene.environment=this.env.texture;room.dispose();pmrem.dispose();
  this.scene.environmentIntensity=.65;this.scene.add(new THREE.HemisphereLight(0xf8e8b5,0x163d2c,.9));
  const key=new THREE.DirectionalLight(0xffdf9e,3);key.position.set(3,6,6);this.scene.add(key);
  const rim=new THREE.PointLight(0xf5cb70,80,25);rim.position.set(-4,3,-3);this.scene.add(rim);
  this.group=new THREE.Group();this.scene.add(this.group);this.particles=createParticles();this.positions=this.particles.map(p=>new THREE.Vector3(...p.tree));
  this.dummy=new THREE.Object3D();const star=new THREE.Shape();
  for(let i=0;i<8;i++){
   const angle=i*Math.PI/4,r=i%2?.19:1.45;
   const x=Math.cos(angle)*r,y=Math.sin(angle)*r;
   if(i===0)star.moveTo(x,y);else star.lineTo(x,y);
  }
  star.closePath();this.sphere=new THREE.ShapeGeometry(star);
  this.photoTint={uPhotoCenter:{value:new THREE.Vector3()},uPhotoColor:{value:new THREE.Color()},uPhotoStrength:{value:0}};
  this.lighting=DEFAULT_LIGHTING;this.batches=[];this.rebuildParticleBatches();
  this.dive=0;this.diveOffset=0;this.treeLight=1;this.cloudLight=0;this.wreathLight=0;this.detailsFade=1;
  this.edgeHeld=false;this.drift=1;this.cloudTime=0;
  this.panTarget=new THREE.Vector2();this.panOffset=new THREE.Vector2();
  this.makeDust();this.makeSnow();this.makeGround();this.makeDistantStars();this.makeTreeGlints();
  this.makeForegroundStars();this.makeTreeDetails();
  this.particleText=new ParticleText(this.scene,this.theme);
  this.composer=new EffectComposer(this.renderer);this.composer.addPass(new RenderPass(this.scene,this.camera));
  this.bloom=new UnrealBloomPass(new THREE.Vector2(800,600),.24,.3,1.15);this.composer.addPass(this.bloom);this.composer.addPass(new OutputPass());
  this.resize=()=>{const w=innerWidth,h=innerHeight;this.camera.aspect=w/h;this.camera.updateProjectionMatrix();this.resizeDistantStars();this.renderer.setSize(w,h);this.composer.setSize(w,h);};
  addEventListener('resize',this.resize);this.resize();this.last=0;
  this.renderer.setAnimationLoop(ms=>this.animate(ms));
 }
 // 按当前主题和自定义颜色解析某个树体色调；跟随主题时保持原版配色。
 resolveTreeColor(treeTint){
  const [hex,intensity]=this.theme.treePalette[treeTint]||this.theme.treePalette.gold;
  const custom=BODY_TINTS.has(treeTint)?presetColor(TREE_COLOR_PRESETS,this.lighting?.treeColor):null;
  return new THREE.Color(custom||hex).multiplyScalar(intensity);
 }
 // 用户所选「树体颜色」的原生 hex（theme 时为空）。爱心/花环/星云共用它派生配色，
 // 保证换树色时四种形态同步变色，而不是只有树体变、其余停在旧主题色。
 customTreeHex(){
  return presetColor(TREE_COLOR_PRESETS,this.lighting?.treeColor);
 }
 // 用自定义树色派生某形态的配色，保留该形态原有的亮度系数以维持层次；
 // theme 时回落到传入的主题色，行为与旧版完全一致。
 tintForShape(themeColor,customHex){
  if(!customHex)return litColor(themeColor);
  const [hex,intensity]=themeColor;
  return new THREE.Color(customHex).multiplyScalar(intensity);
 }
 rebuildParticleBatches(){
  for(const {mesh} of this.batches){
   this.group.remove(mesh);mesh.dispose();mesh.material.dispose();
  }
  const groups=new Map();
  this.particles.forEach((particle,index)=>{
   // ribbon 单独成批，才能只给环绕树身的灯带换色，不影响同色的星点。
   const key=`${particle.color}:${particle.treeTint}:${particle.ribbon?1:0}`;
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push(index);
  });
  const customHex=this.customTreeHex();
  this.batches=[...groups.values()].map(ids=>{
   const {color,treeTint,ribbon}=this.particles[ids[0]];
   // 换树色时，爱心(base)/星云(cloud)/花环(wreath)都跟随自定义色派生，
   // 保持各形态原有的亮度系数，视觉层次不变。
   const baseColor=this.tintForShape(this.theme.basePalette[color],customHex);
   const ribbonHex=presetColor(RIBBON_COLOR_PRESETS,this.lighting?.ribbonColor);
   const treeColor=ribbon&&ribbonHex
    ?new THREE.Color(ribbonHex).multiplyScalar(this.theme.treePalette[treeTint][1])
    :this.resolveTreeColor(treeTint);
   const cloudColor=this.tintForShape(this.theme.cloudPalette[color],customHex);
   const wreathBase=color==='bright'?0xffdfa0:treeTint==='champagne'?0xe2b665:color==='red'?0x823345:color==='gold'?0x508855:0x206243;
   // 花环原色偏暗（约 0.5 亮度），用自定义色时按同样比例压暗，避免换成鲜亮色后过曝。
   const wreathColor=customHex?new THREE.Color(customHex).multiplyScalar(.5):new THREE.Color(wreathBase);
   const material=new THREE.MeshBasicMaterial({color:treeColor,side:THREE.DoubleSide});
   material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,this.photoTint);
    shader.vertexShader='varying vec3 vPhotoTreePoint;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
     #include <begin_vertex>
     vPhotoTreePoint=instanceMatrix[3].xyz;
    `);
    shader.fragmentShader=`
     varying vec3 vPhotoTreePoint;
     uniform vec3 uPhotoCenter;
     uniform vec3 uPhotoColor;
     uniform float uPhotoStrength;
    `+shader.fragmentShader.replace('#include <color_fragment>',`
     #include <color_fragment>
     if (uPhotoStrength > .001) {
      vec3 delta=vPhotoTreePoint-uPhotoCenter;
      float light=exp(-dot(delta,delta)*1.5)*uPhotoStrength;
      diffuseColor.rgb=mix(diffuseColor.rgb,uPhotoColor*1.6,light*.34)+uPhotoColor*light*.58;
     }
    `);
   };
   const mesh=new THREE.InstancedMesh(this.sphere,material,ids.length);
   mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);mesh.frustumCulled=false;this.group.add(mesh);
   return {mesh,ids,baseColor,treeColor,cloudColor,wreathColor};
  });
 }
 setLighting(settings){
  const greeneryChanged=settings.greenery!==this.lighting.greenery;
  const colorsChanged=settings.treeColor!==this.lighting.treeColor||settings.ribbonColor!==this.lighting.ribbonColor;
  if(settings.decorationCount!==this.lighting.decorationCount){
   this.decorations.group.children.forEach((mesh,index)=>{mesh.visible=index<settings.decorationCount;});
  }
  this.lighting=settings;
  this.particleText?.setStyle({color:settings.loveTextColor,size:settings.loveTextSize/100});
  if(greeneryChanged||colorsChanged){
   if(greeneryChanged)for(const particle of this.particles)particle.treeTint=treeTintFor(particle,settings.greenery);
   this.rebuildParticleBatches();this.updateReflectionColors();
  }
 }
 makeDust(){
  const random=seededRandom(1225),positions=[],colors=[];
  for(let i=0;i<5600;i++){
   const a=random()*Math.PI*2,r=1.7+random()*12;
   positions.push(Math.cos(a)*r,(random()-.5)*16,Math.sin(a)*r);
   const glow=.4+random()*1.5;colors.push(glow,glow*.72,glow*.34);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  const material=new THREE.PointsMaterial({size:.035,vertexColors:true,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending});
  material.onBeforeCompile=shader=>{
   shader.fragmentShader=shader.fragmentShader.replace('#include <alphatest_fragment>',`
    vec2 d=abs(gl_PointCoord-.5)*2.;
    diffuseColor.a*=pow(max(0.,1.-sqrt(d.x)-sqrt(d.y)),.7);
    #include <alphatest_fragment>`);
  };
  this.dust=new THREE.Points(geometry,material);this.scene.add(this.dust);
 }
 makeDistantStars(){
  const random=seededRandom(731),positions=new Float32Array(900*3),colors=new Float32Array(900*3);
  this.distantSeeds=Array.from({length:900},(_,i)=>({x:((i%36+random())/36-.5)*2.25,y:((Math.floor(i/36)+random())/25-.5)*2.25,depth:10+random()*16}));
  for(let i=0;i<900;i++){
   const glow=.5+random()*1.2;
   colors.set([glow*1.8,glow*1.3,glow*.65],i*3);
  }
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
  const material=this.dust.material.clone();material.size=.085;material.opacity=.3;material.fog=false;material.onBeforeCompile=this.dust.material.onBeforeCompile;
  this.distantStars=new THREE.Points(geometry,material);this.distantStars.frustumCulled=false;
  // A sparse distant layer keeps the edges populated while the world-space cloud turns.
  this.camera.add(this.distantStars);this.scene.add(this.camera);
  const resizeStars=()=>{
   const tan=Math.tan(THREE.MathUtils.degToRad(this.camera.fov/2));
   this.distantSeeds.forEach((p,i)=>geometry.attributes.position.setXYZ(i,p.x*p.depth*tan*this.camera.aspect,p.y*p.depth*tan,-p.depth));
   geometry.attributes.position.needsUpdate=true;
  };
  this.resizeDistantStars=resizeStars;
 }
 makeSnow(){
  const random=seededRandom(18),geo=new THREE.SphereGeometry(1,6,4),mat=new THREE.MeshBasicMaterial({color:0xbfb483,transparent:true,opacity:.42});
  this.snow=new THREE.InstancedMesh(geo,mat,500);this.snowData=[];
  for(let i=0;i<500;i++){const p={x:(random()-.5)*32,y:(random()-.5)*23,z:(random()-.5)*18-4,size:.009+random()*.019,speed:.04+random()*.12};this.snowData.push(p);}
  this.snow.frustumCulled=false;this.scene.add(this.snow);
 }
 makeGround(){
  const geometry=new THREE.TorusGeometry(2.7,.008,6,160),material=new THREE.MeshBasicMaterial({color:0x75673e,transparent:true,opacity:.35});
  this.ground=new THREE.Mesh(geometry,material);this.ground.rotation.x=Math.PI/2;this.ground.position.y=floorHeight;this.scene.add(this.ground);
 }
 makeForegroundStars(){
  const random=seededRandom(271),count=12;
  this.foregroundSeeds=Array.from({length:count},()=>({phase:random(),y:(random()-.5)*1.85,depth:2.8+random()*2.2,speed:.8+random()*.4}));
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(count*3),3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('color',new THREE.BufferAttribute(new Float32Array(count*3),3).setUsage(THREE.DynamicDrawUsage));
  const material=new THREE.PointsMaterial({size:.26,vertexColors:true,transparent:true,opacity:.2,depthWrite:false,blending:THREE.AdditiveBlending});
  material.onBeforeCompile=shader=>{
   shader.fragmentShader=shader.fragmentShader.replace('#include <alphatest_fragment>',`
    vec2 delta = gl_PointCoord - .5;
    float falloff = exp(-dot(delta,delta) * 19.) * (1. - smoothstep(.32,.5,length(delta)));
    diffuseColor.a *= falloff;
    #include <alphatest_fragment>`);
  };
  this.foregroundStars=new THREE.Points(geometry,material);this.foregroundStars.frustumCulled=false;
  this.foregroundTravel=0;this.camera.add(this.foregroundStars);
 }
 updateForegroundStars(dt){
  this.foregroundStars.visible=this.lighting.foreground;
  if(!this.foregroundStars.visible)return;
  this.foregroundTravel+=this.reduced?0:dt*(.021+this.dive*.083);
  const {position,color}=this.foregroundStars.geometry.attributes;
  const slope=Math.tan(THREE.MathUtils.degToRad(this.camera.fov/2));
  this.foregroundStars.material.opacity=.13+.29*this.dive+.08*this.cloudLight;
  this.foregroundSeeds.forEach(({phase,y,depth,speed},i)=>{
   const life=(phase+this.foregroundTravel*speed)%1;
   const x=life*2.4-1.2;
   const brightness=Math.sin(life*Math.PI)**2*(i%4===0?1:.32);
   position.setXYZ(i,x*depth*slope*this.camera.aspect,(y+Math.sin(life*5+i)*.11)*depth*slope,-depth);
   color.setXYZ(i,brightness,brightness*.76,brightness*(i%3===0?1:.43));
  });
  position.needsUpdate=true;color.needsUpdate=true;
 }
 makeTreeDetails(){
  const floorMaterial=new THREE.ShaderMaterial({
   uniforms:{opacity:{value:0}},transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
   vertexShader:`varying vec2 vFloorUv;
    void main(){vFloorUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
   fragmentShader:`uniform float opacity;varying vec2 vFloorUv;
    void main(){
     vec2 p=(vFloorUv-.5)*2.;
     float radius=length(p);
     float soft=(1.-smoothstep(.06,.98,radius))*exp(-radius*radius*2.);
     vec3 tint=mix(vec3(.36,.17,.07),vec3(.08,.14,.16),clamp(radius,0.,1.));
     gl_FragColor=vec4(tint,soft*opacity);
    }`,
  });
  this.glassFloor=new THREE.Mesh(new THREE.PlaneGeometry(9,7),floorMaterial);
  this.glassFloor.rotation.x=-Math.PI/2;this.scene.add(this.glassFloor);

  const ids=this.particles.flatMap((p,i)=>i%3===0&&p.tree[1]<1.1?[i]:[]);
  this.reflectionIds=ids;
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(ids.length*3),3));
  geometry.setAttribute('color',new THREE.BufferAttribute(new Float32Array(ids.length*3),3));
  ids.forEach((id,i)=>{
   const p=this.particles[id],depth=p.tree[1]-floorHeight;
   geometry.attributes.position.setXYZ(i,p.tree[0]*1.06,floorHeight-depth*.37,p.tree[2]);
  });
  const material=new THREE.PointsMaterial({size:.19,vertexColors:true,transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending});
  material.onBeforeCompile=shader=>{
   shader.fragmentShader=shader.fragmentShader.replace('#include <alphatest_fragment>',`
    vec2 blur = (gl_PointCoord - .5) * vec2(2.,4.);
    diffuseColor.a *= exp(-dot(blur,blur) * 3.) * (1. - smoothstep(.65,1.,length(blur)));
    #include <alphatest_fragment>`);
  };
  this.reflection=new THREE.Points(geometry,material);this.group.add(this.reflection);
  this.updateReflectionColors();

  const branches=this.particles.flatMap((p,i)=>p.ribbon?[i]:[]);
  const random=seededRandom(429);
  this.crystalIds=Array.from({length:14},(_,i)=>{
   const height=-2.75+i*.39;
   const candidates=branches.filter(id=>Math.abs(this.particles[id].tree[1]-height)<.18);
   return candidates[Math.floor(random()*candidates.length)];
  }).filter(id=>id!==undefined);
  const crystalMaterial=new THREE.MeshPhysicalMaterial({metalness:.44,roughness:.23,clearcoat:1,clearcoatRoughness:.15});
  this.crystals=new THREE.InstancedMesh(new THREE.OctahedronGeometry(1),crystalMaterial,this.crystalIds.length);
  this.crystals.instanceMatrix.setUsage(THREE.DynamicDrawUsage);this.crystals.frustumCulled=false;
  this.crystalIds.forEach((id,i)=>this.crystals.setColorAt(i,new THREE.Color(i%2===0?0xa8dcff:0xffd898)));
  this.group.add(this.crystals);
  this.decorations=createTreeDecorations();
  this.group.add(this.decorations.group);
  this.wreathFoliage=createWreathFoliage();
  this.group.add(this.wreathFoliage);
 }
 updateReflectionColors(){
  const color=this.reflection.geometry.attributes.color;
  const tint=new THREE.Color();
  this.reflectionIds.forEach((id,i)=>{
   const p=this.particles[id],depth=p.tree[1]-floorHeight;
   const weight=Math.max(0,1-depth/4.9)**2;
   tint.copy(this.resolveTreeColor(p.treeTint)).multiplyScalar(weight);
   color.setXYZ(i,tint.r,tint.g,tint.b);
  });
  color.needsUpdate=true;
 }
 movePalm(palm,now){
  if(!palm||!this.palmCloud){this.panAnchor=null;return;}
  const anchor=this.panAnchor;
  if(anchor&&now-anchor.time<300){
   const dx=anchor.x-palm.x,dy=anchor.y-palm.y;
   if(Math.hypot(dx,dy)<.006){anchor.time=now;return;}
   // The camera faces the performer. Their right and upward motions decrease input x and y.
   this.panTarget.x=THREE.MathUtils.clamp(this.panTarget.x+dx*1.15,-.38,.38);
   this.panTarget.y=THREE.MathUtils.clamp(this.panTarget.y+dy*1.15,-.38,.38);
  }
  this.panAnchor={x:palm.x,y:palm.y,time:now};
 }
 updatePalmOffset(dt){
  if(!this.palmCloud)this.panTarget.set(0,0);
  this.panOffset.lerp(this.panTarget,1-Math.exp(-12*dt));
  const height=2*this.camera.position.distanceTo(this.controls.target)*Math.tan(THREE.MathUtils.degToRad(this.camera.fov/2));
  this.group.position.set(this.panOffset.x*height*this.camera.aspect,this.panOffset.y*height,0).applyQuaternion(this.camera.quaternion);
 }
 updateTreeDetails(dt,t){
  const lift=treeLift*this.treeLight;
  this.updatePalmOffset(dt);
  this.group.position.y+=lift+.58*this.wreathLight;this.ground.position.y=floorHeight+lift;
  this.ground.material.opacity=.35*(1-this.wreathLight);
  this.glassFloor.position.y=floorHeight+lift-.025;
  const target=this.shape==='tree'&&!this.transition?1:0;
  this.detailsFade+=(target-this.detailsFade)*(1-Math.exp(-dt*4));
  const visible=this.detailsFade>.01;
  this.glassFloor.visible=this.reflection.visible=visible&&this.lighting.reflection;
  this.crystals.visible=visible&&this.lighting.crystals;
  const wreath=this.wreathLight;
  this.wreathFoliage.visible=wreath>.01;
  if(this.wreathFoliage.visible){
   for(const part of this.wreathFoliage.children)part.material.opacity=wreath;
  }
  this.decorations.group.visible=(visible||this.wreathFoliage.visible)&&this.lighting.decorations;
  this.decorations.material.opacity=Math.min(1,this.detailsFade+wreath);
  if(this.decorations.group.visible){
   for(const mesh of this.decorations.group.children){
    if(!mesh.visible)continue;
    const {treePose,wreathPose}=mesh.userData;
    mesh.position.lerpVectors(treePose.position,wreathPose.position,wreath);
    mesh.quaternion.slerpQuaternions(treePose.rotation,wreathPose.rotation,wreath);
    mesh.scale.setScalar(THREE.MathUtils.lerp(treePose.size,wreathPose.size,wreath));
   }
  }
  if(!visible)return;
  this.glassFloor.material.uniforms.opacity.value=.26*this.detailsFade;
  this.reflection.material.opacity=.54*this.detailsFade;
  if(!this.crystals.visible)return;
  const time=this.reduced?0:t;
  this.crystalIds.forEach((id,i)=>{
   const phase=this.particles[id].phase;
   this.dummy.position.fromArray(this.particles[id].tree);
   this.dummy.position.x*=1.035;this.dummy.position.z*=1.035;
   this.dummy.rotation.set(.2+phase*.25,phase+time*.15,phase*.4);
   const size=(.088+.021*(i%3))*this.detailsFade;
   this.dummy.scale.set(size,size*1.44,size);
   this.dummy.updateMatrix();this.crystals.setMatrixAt(i,this.dummy.matrix);
  });
  this.crystals.instanceMatrix.needsUpdate=true;
 }
 makeTreeGlints(){
  this.glintIds=this.particles.flatMap((particle,index)=>particle.color!=='bright'&&index%29===0?[index]:[]);
  const geometry=new THREE.BufferGeometry();
  for(const attribute of ['position','color']){
   geometry.setAttribute(attribute,new THREE.BufferAttribute(new Float32Array(this.glintIds.length*3),3).setUsage(THREE.DynamicDrawUsage));
  }
  const material=this.dust.material.clone();material.size=.56;material.opacity=1;
  material.onBeforeCompile=shader=>{
   shader.fragmentShader=shader.fragmentShader.replace('#include <alphatest_fragment>',`
    vec2 d = abs(gl_PointCoord - .5) * 2.;
    float radius = length(d);
    float rays = exp(-min(d.x,d.y) * 26. - max(d.x,d.y) * 3.5);
    float halo = exp(-radius * radius * 8.) * .32;
    diffuseColor.a *= (rays + halo) * (1. - smoothstep(.64,1.,radius));
    #include <alphatest_fragment>`);
  };
  this.treeGlints=new THREE.Points(geometry,material);this.treeGlints.frustumCulled=false;this.group.add(this.treeGlints);
 }
 updateTreeGlints(t){
  this.treeGlints.visible=this.treeLight>.01;
  if(!this.treeGlints.visible)return;
  const {position,color}=this.treeGlints.geometry.attributes;
  this.glintIds.forEach((id,index)=>{
   const {phase,treeTint}=this.particles[id],point=this.positions[id];
   const pulse=this.reduced?.2:Math.pow(.5+.5*Math.sin(t*(.65+phase*.07)+phase*3),4);
   const glow=(.025+pulse*.72*this.lighting.twinkle/100)*this.treeLight;
   const icy=treeTint==='ice'||treeTint==='jade';
   position.setXYZ(index,point.x,point.y,point.z);
   color.setXYZ(index,glow*(icy?.55:1),glow*(icy?.83:.7),glow*(icy?1:.32));
  });
  position.needsUpdate=true;color.needsUpdate=true;
 }
 photoRipple(index){
  const photo=this.photos[index];
  if(photo&&!this.reduced)this.photoPulse={center:photo.group.position.clone(),elapsed:0};
 }
 setShape(shape,interaction){
  if(!SHAPES.includes(shape))return;
  const fromPalms=interaction===true;
  this.panAnchor=null;
  this.palmCloud=shape==='cloud'&&interaction==='openPalm';
  const changed=this.shape!==shape;
  const previousSpread=this.shape==='cloud'?this.spread:0;
  if(fromPalms){
   this.transition=shape==='tree'&&!this.reduced?{kind:'gather',elapsed:0}:null;
  }else this.transition=!this.reduced&&(changed||this.palmCloud)&&(shape==='tree'||shape==='cloud')?{
   kind:shape==='tree'?'spiral':this.palmCloud?'palmScatter':'scatter',elapsed:0,starts:this.positions.map(p=>p.toArray()),origin:[0,0,0]
  }:null;
  this.treeGlow=0;this.shape=shape;this.immersive=fromPalms&&shape==='cloud';this.edgeHeld=false;
  this.spread=this.immersive?previousSpread:1;this.spreadTarget=this.spread;
  if(changed&&shape==='tree'&&this.reduced)this.onSettle?.('tree');
 }
 setQuality(low){this.low=low;this.bloom.enabled=!low;this.renderer.setPixelRatio(low?1:Math.min(devicePixelRatio,1.5));this.resize();}
 // 播放一句粒子文字（整句排版，支持中英文混排），完成后回调 onDone。
 playText(text,onDone){this.particleText.play(text,onDone);}
 // 先一颗爱心、再一句话（比心彩蛋），完成后回调 onDone。
 playHeart(text,onDone){this.particleText.playHeart(text,onDone);}
 addPhoto({url,title,texture,animated=null,video=null,mediaBlob=null}){
  const index=this.photos.length,group=new THREE.Group();
  const ball=new THREE.Mesh(new THREE.SphereGeometry(.28,24,16),new THREE.MeshStandardMaterial({color:0xdbb76d,metalness:.9,roughness:.18}));group.add(ball);
  const image=new THREE.Mesh(new THREE.CircleGeometry(.225,40),new THREE.MeshBasicMaterial({map:texture,side:THREE.DoubleSide,toneMapped:false}));image.position.z=.29;group.add(image);
  const halo=new THREE.Mesh(new THREE.TorusGeometry(.3,.014,8,48),new THREE.MeshStandardMaterial({color:0xf2cc7d,emissive:0xc68e37,emissiveIntensity:.75,metalness:.8,roughness:.2}));halo.position.z=.09;group.add(halo);
  const socketMaterial=new THREE.MeshBasicMaterial({color:0xe9c38b,transparent:true,opacity:.8,depthWrite:false,side:THREE.DoubleSide});
  const socket=new THREE.Mesh(this.sphere,socketMaterial);
  const pos=new THREE.Vector3(...this.photoTarget(index));
  group.position.copy(pos);socket.position.copy(pos);socket.scale.setScalar(.058);socket.visible=false;
  this.group.add(group,socket);
  const accent=new THREE.Color(readPhotoAccent(texture.image));
  this.photos.push({group,ball,image,halo,socket,away:false,returnGlow:0,url,title,texture,animated,video,mediaBlob,index,accent});return index;
 }
 photoTarget(index){
  const tree=treeOrnaments[index].position;
  if(this.shape==='tree')return tree;
  const a=index*2.3999+Math.PI/2;
  if(this.shape==='cloud')return [Math.cos(a)*6.4,Math.sin(a*1.7)*3.8,Math.sin(a)*4.3].map((v,k)=>tree[k]+(v-tree[k])*this.spread);
  if(this.shape==='ring'){
   // Reserve the crown of the wreath for the large ribbon bow.
   const angle=Math.PI/2+THREE.MathUtils.degToRad(25+(index*8%21)*15.5);
   return [2.82*Math.cos(angle),2.82*Math.sin(angle),.45];
  }
  return [Math.sin(a)**3*3.7,(13*Math.cos(a)-5*Math.cos(2*a)-2*Math.cos(3*a)-Math.cos(4*a))*.23+.4,.7];
 }
 get visiblePhotoCount(){return Math.min(this.photos.length,this.lighting.photoCount);}
 clearPhotos(){
  for(const p of this.photos){
   this.group.remove(p.group,p.socket);
   p.group.traverse(o=>{o.geometry?.dispose();if(o.material)o.material.dispose();});
   p.socket.material.dispose();p.texture.dispose();p.animated?.dispose();p.video?.dispose();
   if(typeof p.url==='string'&&p.url.startsWith('blob:'))URL.revokeObjectURL(p.url);
  }
  this.photos=[];this.hovered=-1;this.selected=-1;
 }
 // 只移除末尾若干张（用于追加导入前清掉尾部的示例卡片，已有用户照片保持不动）。
 trimPhotos(count){
  for(let i=0;i<count&&this.photos.length;i++){
   const p=this.photos.pop();
   this.group.remove(p.group,p.socket);
   p.group.traverse(o=>{o.geometry?.dispose();if(o.material)o.material.dispose();});
   p.socket.material.dispose();p.texture.dispose();p.animated?.dispose();p.video?.dispose();
   if(typeof p.url==='string'&&p.url.startsWith('blob:'))URL.revokeObjectURL(p.url);
  }
  if(this.hovered>=this.photos.length)this.hovered=-1;
  if(this.selected>=this.photos.length)this.selected=-1;
 }
 updatePhoto(photo,dt,t,blend){
  if(photo.index>=this.visiblePhotoCount){
   photo.group.visible=false;
   photo.socket.visible=false;
   photo.away=false;
   photo.returnGlow=0;
   return;
  }
  const hovered=photo.index===this.hovered;
  const goal=new THREE.Vector3(...this.photoTarget(photo.index));
  photo.group.position.lerp(goal,blend);
  photo.group.quaternion.copy(this.group.quaternion).invert().multiply(this.camera.quaternion);
  const crowded=THREE.MathUtils.smoothstep(this.visiblePhotoCount,7,21);
  const branchScale=treeOrnaments[photo.index].scale*(1-.26*crowded);
  const scale=(hovered?1.3:1)*THREE.MathUtils.lerp(1,branchScale,this.treeLight??1)*(1-(this.wreathLight??0)*(.12+.18*crowded));
  photo.group.scale.lerp(new THREE.Vector3(scale,scale,scale),blend);

  const away=this.selected===photo.index;
  const photoLight=this.lighting.photoLight;
  if(photo.away&&!away){
   if(photoLight&&!this.reduced)photo.returnGlow=.85;
   this.onSettle?.('photo');
  }
  photo.away=away;
  photo.returnGlow=away||!photoLight?0:Math.max(0,photo.returnGlow-dt);
  const pulse=Math.sin(Math.PI*photo.returnGlow/.85)**2;
  photo.group.visible=!away;
  photo.socket.visible=away&&photoLight;
  if(photo.socket.visible){
   photo.socket.position.copy(photo.group.position);
   photo.socket.quaternion.copy(photo.group.quaternion);
  }
  photo.halo.material.emissiveIntensity=.75+pulse*.85;
 }
 updatePhotoTint(dt){
  const {uPhotoCenter:center,uPhotoColor:color,uPhotoStrength:strength}=this.photoTint;
  const photo=this.lighting.photoLight&&this.shape==='tree'?this.photos[this.selected]:null;
  const fade=1-Math.exp(-dt*3.4);
  if(photo&&strength.value<.01){
   center.value.copy(photo.group.position);
   color.value.copy(photo.accent);
  }else if(photo){
   center.value.lerp(photo.group.position,fade);
   color.value.lerp(photo.accent,fade);
  }
  strength.value+=((photo?1:0)-strength.value)*fade;
 }
 screenPhoto(index){
  const p=this.photos[index];if(!p)return null;
  const v=new THREE.Vector3();p.group.getWorldPosition(v);v.project(this.camera);return {x:(v.x*.5+.5)*innerWidth,y:(-.5*v.y+.5)*innerHeight,z:v.z};
 }
 pick(x,y){
  let closest=-1,best=58;
  this.group.updateMatrixWorld(true);
  for(let i=0;i<this.visiblePhotoCount;i++){
   const p=this.photos[i];
   if(!p.group.visible)continue;
   const v=this.screenPhoto(p.index);
   if(!v||v.z<0||v.z>1)continue;
   const d=Math.hypot(v.x-x,v.y-y);
   if(d<best&&d<=(v.radius??best)){best=d;closest=p.index;}
  }
  this.hovered=closest;return closest;
 }
 animate(ms){
  const elapsed=(ms-(this.last||ms))/1000,dt=Math.min(.05,elapsed);this.last=ms;const t=ms/1000,blend=1-Math.exp(-dt*3.2);
  const driftTarget=this.edgeHeld?.32:1;
  this.drift+=(driftTarget-this.drift)*(1-Math.exp(-dt*3));
  if(Math.abs(driftTarget-this.drift)<.001)this.drift=driftTarget;
  const driftDt=dt*this.drift;
  if(!this.reduced)this.cloudTime+=driftDt;
  const faceCamera=this.shape==='heart'||this.shape==='ring';
  if(faceCamera){
   const facing=Math.atan2(this.camera.position.x-this.controls.target.x,this.camera.position.z-this.controls.target.z);
   const angle=facing-this.group.rotation.y;
   this.group.rotation.y+=Math.atan2(Math.sin(angle),Math.cos(angle))*(1-Math.exp(-dt*3));
  }else{
   this.group.rotation.y+=this.spin*driftDt;
  }
  this.spin*=Math.exp(-dt*(this.edgeHeld?2:1.15));
  if(this.autoRotate&&!faceCamera)this.group.rotation.y+=driftDt*(this.selected>=0?.024:.075);
  this.spread+=(this.spreadTarget-this.spread)*(1-Math.exp(-dt*9));
  const depth=this.immersive&&this.shape==='cloud'&&!this.reduced?this.spread:0;
  const nextDive=this.dive+(depth-this.dive)*(1-Math.exp(-dt*1.8));
  const distance=this.camera.position.distanceTo(this.controls.target);
  const camera=cameraDive(distance,this.diveOffset,nextDive,this.controls.minDistance,this.controls.maxDistance);
  this.camera.position.sub(this.controls.target).setLength(camera.distance).add(this.controls.target);
  this.diveOffset=camera.offset;
  this.dive=nextDive;
  this.dust.rotation.y+=driftDt*(.012+this.spin*.18);
  this.controls.update();
  if(this.transition){
   this.transition.elapsed+=dt;
   const gathering=this.transition.kind==='gather';
   if(this.transition.elapsed>(gathering?1:this.transition.kind==='palmScatter'?1.9:2.5)){
    if(gathering||this.transition.kind==='spiral'){
     this.treeGlow=2.3;
     this.onSettle?.('tree');
    }
    this.transition=null;
   }
  }
  this.treeGlow=Math.max(0,(this.treeGlow||0)-dt);
  if(this.photoPulse){this.photoPulse.elapsed+=dt;if(this.photoPulse.elapsed>1.2)this.photoPulse=null;}
  const treeTarget=this.shape==='tree'?1:this.immersive?1-this.spread:0;
  this.treeLight+=(treeTarget-this.treeLight)*(1-Math.exp(-dt*4));
  this.wreathLight+=((this.shape==='ring'?1:0)-this.wreathLight)*(1-Math.exp(-dt*3.2));
  const scatterProgress=this.transition?.kind==='scatter'?THREE.MathUtils.smoothstep(this.transition.elapsed,.12,2.3):1;
  const cloudTarget=this.shape==='cloud'?this.spread*scatterProgress:0;
  this.cloudLight+=(cloudTarget-this.cloudLight)*(1-Math.exp(-dt*4));
  this.scene.background.copy(this.theme.pineBackground).lerp(this.theme.cloudBackground,this.cloudLight);
  this.scene.fog.color.copy(this.scene.background);
  const cloudIntensity=this.cloudLight*this.lighting.cloudBrightness/100;
  this.dust.material.opacity=Math.min(1,.28+.48*this.dive+.32*cloudIntensity);
  this.dust.material.size=.035+.014*cloudIntensity;
  this.distantStars.material.opacity=Math.min(1,.3+.56*cloudIntensity);
  this.distantStars.material.size=.085+.015*cloudIntensity;
  this.bloom.strength=(.24-.06*this.treeLight+.065*cloudIntensity)*this.lighting.glow/100;
  const tintBrightness=1+(this.lighting.treeBrightness/100-1)*this.treeLight+(this.lighting.cloudBrightness/100-1)*this.cloudLight;
  const cloudSize=this.shape==='cloud'?1-this.spread*.3+.34*cloudIntensity:1;
  const subtleTwinkle=Math.max(this.treeLight,this.cloudLight*.9),flashStrength=this.lighting.twinkle/100;
  this.updateTreeDetails(dt,t);
  const ribbonHeight=-4.6+(t%7.8)*2.15;
  const returnProgress=1-this.treeGlow/2.3;
  const scan=4.9-returnProgress*9.2;
  const gathering=this.transition?.kind==='gather';
  const particleBlend=gathering||this.immersive?1-Math.exp(-dt*8):blend;
  const turn=gathering?dt*1.6*Math.exp(-4*this.transition.elapsed):0;
  const cosTurn=Math.cos(turn),sinTurn=Math.sin(turn);
  const cloudGoal=[0,0,0];
  const flow=(this.immersive||this.palmCloud)&&!this.reduced?this.spread*.28:0;
  const overscan=this.palmCloud?PALM_CLOUD_OVERSCAN:1;
  const extraWidth=cloudHorizontalScale(this.camera.aspect)*overscan-1;
  const viewInGroup=this.group.quaternion.clone().invert().multiply(this.camera.quaternion);
  const screenRight=new THREE.Vector3(1,0,0).applyQuaternion(viewInGroup).toArray();
  const screenUp=new THREE.Vector3(0,1,0).applyQuaternion(viewInGroup).toArray();
  for(const {mesh,ids,baseColor,treeColor,cloudColor,wreathColor} of this.batches){
   mesh.material.color.copy(baseColor).lerp(treeColor,this.treeLight).lerp(cloudColor,this.cloudLight).lerp(wreathColor,this.wreathLight).multiplyScalar(tintBrightness);
   ids.forEach((id,i)=>{const p=this.particles[id],v=this.positions[id];
    let goal=p[this.shape];
    if(this.shape==='cloud'){
     const [x,y,z]=p.cloud;
     const stretch=extraWidth*(x*screenRight[0]+y*screenRight[1]+z*screenRight[2]);
     const vertical=(overscan-1)*(x*screenUp[0]+y*screenUp[1]+z*screenUp[2]);
     for(let k=0;k<3;k++){
      const target=p.cloud[k]+screenRight[k]*stretch+screenUp[k]*vertical;
      cloudGoal[k]=p.tree[k]+(target-p.tree[k])*this.spread;
     }
     if(flow){
      const phase=this.cloudTime*.65+p.phase;
      cloudGoal[0]+=flow*Math.sin(phase+y*.12);
      cloudGoal[1]+=flow*.65*Math.cos(phase+x*.09);
      cloudGoal[2]+=flow*Math.sin(phase+z*.13);
     }
     goal=cloudGoal;
    }
    if(gathering){
     const x=v.x-goal[0],z=v.z-goal[2];
     v.x=goal[0]+(x*cosTurn-z*sinTurn)*(1-particleBlend);
     v.z=goal[2]+(x*sinTurn+z*cosTurn)*(1-particleBlend);
     v.y+=(goal[1]-v.y)*particleBlend;
    }else if(this.transition){
     v.fromArray(transitionPoint(this.transition.starts[id],goal,this.transition.elapsed,this.transition.kind,this.transition.origin));
    }else{v.x+=(goal[0]-v.x)*particleBlend;v.y+=(goal[1]-v.y)*particleBlend;v.z+=(goal[2]-v.z)*particleBlend;}
    const shimmer=this.treeGlow?Math.exp(-(((v.y-scan)/.68)**2))*.64:0;
    const ribbonGlow=!this.reduced&&p.ribbon?this.treeLight*.26*flashStrength*Math.exp(-(((v.y-ribbonHeight)/.66)**2)):0;
    let ripple=0;
    if(this.photoPulse){const distance=v.distanceTo(this.photoPulse.center);ripple=Math.sin(distance*5-this.photoPulse.elapsed*10)*Math.exp(-distance*1.5)*(1-this.photoPulse.elapsed/1.2)*.12;}
    const sway=this.reduced?0:Math.sin(t*.8+p.phase)*.018*(1-this.treeLight*.75)*this.drift;
    let twinkle=1;
    if(!this.reduced&&flashStrength>0){
     const fast=.85+.85*Math.pow(Math.max(0,Math.sin(t*1.9+p.phase)),8);
     const slow=1+.045*Math.sin(t*.68+p.phase);
     twinkle=1+(THREE.MathUtils.lerp(fast,slow,subtleTwinkle)-1)*flashStrength;
    }
    this.dummy.quaternion.copy(this.group.quaternion).invert().multiply(this.camera.quaternion);this.dummy.rotateZ(p.phase);this.dummy.position.set(v.x+sway+ripple,v.y+sway,v.z+ripple);this.dummy.scale.setScalar(p.size*(1+shimmer+ribbonGlow)*cloudSize*twinkle);this.dummy.updateMatrix();mesh.setMatrixAt(i,this.dummy.matrix);});mesh.instanceMatrix.needsUpdate=true;
  }
  for(const p of this.photos)this.updatePhoto(p,dt,t,blend);
  this.updatePhotoTint(dt);
  this.snowData.forEach((p,i)=>{if(!this.reduced){p.y-=p.speed*driftDt;if(p.y< -11)p.y=12;}this.dummy.position.set(p.x,p.y,p.z);this.dummy.scale.setScalar(p.size);this.dummy.updateMatrix();this.snow.setMatrixAt(i,this.dummy.matrix);});this.snow.instanceMatrix.needsUpdate=true;
  this.updateTreeGlints(t);
  this.updateForegroundStars(driftDt);
  this.particleText.update(dt);
  this.composer.render();
 }
 dispose(){this.renderer.setAnimationLoop(null);removeEventListener('resize',this.resize);this.controls.dispose();this.clearPhotos();this.particleText.dispose();this.scene.traverse(o=>{o.geometry?.dispose();if(o.material)o.material.dispose();});this.env.dispose();this.composer.dispose();this.renderer.dispose();}
}

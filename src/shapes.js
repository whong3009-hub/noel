export const SHAPES = ['tree','cloud','ring','heart'];
export const cloudHorizontalScale=aspect=>Math.max(1,aspect/1.5);
// Extra stars outside the frame keep the moving palm cloud populated at the ends of a swipe.
export const PALM_CLOUD_OVERSCAN=1.45;
export function seededRandom(seed=2026){return ()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};}
export function treeTintFor({color,ribbon,accent},greenery='balanced'){
 if(color==='gold'&&!ribbon){
  const greenCutoff=greenery==='lush'?.8:greenery==='balanced'?.56:0;
  if(accent<greenCutoff)return accent<greenCutoff*.68?'green':'jade';
  if(accent<greenCutoff+(1-greenCutoff)*.3)return 'champagne';
 }
 if(color==='green'){
  const iceCutoff=greenery==='lush'?.08:greenery==='balanced'?.14:.22;
  if(accent<iceCutoff)return 'ice';
  if(accent<.55)return 'jade';
 }
 if(color==='red'&&accent<.4)return 'rose';
 return color;
}
export function createParticles(count=4800){
 const random=seededRandom(), particles=[];
 const accentRandom=seededRandom(1219);
 for(let i=0;i<count;i++){
  const t=random(),theta=random()*Math.PI*2,layer=Math.min(4,Math.floor(t*5));
  const height=t*6.8-3.2,radius=(1-t)*2.6*(.78+.22*(1-(t*5-layer)));
  const ribbon=i%5===0,angle=ribbon?t*Math.PI*2*6:theta,r=radius*(ribbon?1.025:Math.sqrt(random()));
  let tree=[Math.cos(angle)*r,height,Math.sin(angle)*r];
  let color=ribbon?'gold':random()<.17?'red':random()<.46?'gold':'green';
  if(i>count-140){const k=i-(count-140),edge=k%10,u=random(),a=edge*Math.PI/5+Math.PI/2,b=(edge+1)*Math.PI/5+Math.PI/2,r1=edge%2===0?.44:.2,r2=edge%2===0?.2:.44;tree=[Math.cos(a)*r1*(1-u)+Math.cos(b)*r2*u,3.95+Math.sin(a)*r1*(1-u)+Math.sin(b)*r2*u,(random()-.5)*.08];color='bright';}
  // A disk with uniform area density has no flat side rotating into view.
  const radiusInCloud=19.6*Math.sqrt(random());
  const cloudY=(random()-.5)*22;
  const cloudAngle=random()*Math.PI*2;
  const cloudX=radiusInCloud*Math.cos(cloudAngle),cloudZ=radiusInCloud*Math.sin(cloudAngle);
  const cloud=[cloudX,cloudY+.5*Math.sin(cloudX*.55),cloudZ];

  const crossRadius=Math.sqrt(random()),crossAngle=random()*Math.PI*2,ra=theta+t*5;
  const rr=2.35+.57*crossRadius*Math.cos(crossAngle)+.07*Math.sin(ra*15);
  const ringDepth=color==='bright'?.46+.07*Math.cos(crossAngle):.37*crossRadius*Math.sin(crossAngle);
  const ring=[Math.cos(ra)*rr,Math.sin(ra)*rr,ringDepth];
  const a=theta,fill=Math.sqrt(random()),heart=[16*Math.sin(a)**3*.23*fill,(13*Math.cos(a)-5*Math.cos(2*a)-2*Math.cos(3*a)-Math.cos(4*a))*.23*fill+.4,(random()-.5)*1.15];
  const particle={tree,cloud,ring,heart,color,accent:accentRandom(),ribbon:ribbon&&color==='gold',size:(.022+random()*.035)*(color==='red'?1.4:1),phase:random()*Math.PI*2};
  particle.treeTint=treeTintFor(particle);
  particles.push(particle);
 }
 return particles;
}
export function nextPhotoIndex(count,previous){
 if(count===0)return -1;
 return previous>=0&&previous<count?(previous+1)%count:0;
}
export function movePhotoInOrder(order,photo,target){
 const from=order.indexOf(photo),to=order.indexOf(target);
 if(from<0||to<0||from===to)return;
 order.splice(from,1);
 order.splice(to,0,photo);
}
export function pinchEdge(previous,current){return current==='pinch'&&previous!=='pinch';}

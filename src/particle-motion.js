const clamp=value=>Math.max(0,Math.min(1,value));
export function palmLength(points,heightOverWidth){
 const wrist=points[0],knuckle=points[9];
 return Math.hypot(wrist.x-knuckle.x,(wrist.y-knuckle.y)*heightOverWidth);
}

export class SpreadMotion {
 constructor(){this.reset();}
 reset(){this.gap=null;this.time=null;}
 update(gap,now,palmSize,startGap){
  const elapsed=(now-this.time)/1000;
  const tracked=this.gap!==null&&elapsed>0&&elapsed<.25;
  const gapTolerance=Math.max(.005,Math.min(.014,(palmSize||.09)*.09));
  const minGap=startGap+gapTolerance;
  const gapRange=Math.max(.08,.76-startGap)-2*gapTolerance;
  const spreadForGap=value=>{
   const u=clamp((value-minGap)/gapRange);
   return u*u*(3-2*u);
  };
  const previous=this.gap;
  // Ignore small reversals in the measured hand distance while holding a pose.
  this.gap=tracked?Math.max(gap-gapTolerance,Math.min(gap+gapTolerance,previous)):gap;
  this.time=now;
  const spread=spreadForGap(this.gap);
  const movement=tracked?(spread-spreadForGap(previous))*gapRange:0;
  return {spread,speed:Math.max(0,movement/Math.max(.025,elapsed)-.12)};
 }
}

export function cameraDive(distance,offset,progress,min,max){
 const baseDistance=distance+offset;
 const nextOffset=Math.min(12,Math.max(0,baseDistance-min))*progress;
 return {distance:Math.min(max,baseDistance-nextOffset),offset:nextOffset};
}

export function transitionPoint(start,target,elapsed,kind,origin=[0,0,0]){
 const distance=Math.hypot(target[0]-origin[0],target[1]-origin[1],target[2]-origin[2]);
 if(kind==='palmScatter'){
  const delay=Math.min(.32,distance*.014);
  const u=clamp((elapsed-delay)/1.55);
  const ease=u*u*(3-2*u);
  return start.map((value,axis)=>value+(target[axis]-value)*ease);
 }
 const progress=clamp(kind==='scatter'?(elapsed-distance*.045)/1.35:elapsed/2.35);
 const ease=progress*progress*(3-2*progress);
 if(kind==='spiral'){
  const a=Math.atan2(start[2],start[0]),b=Math.atan2(target[2],target[0]);
  const turn=Math.atan2(Math.sin(b-a),Math.cos(b-a));
  const angle=a+(turn+Math.PI*4)*ease;
  const radius=Math.hypot(start[0],start[2])*(1-ease)+Math.hypot(target[0],target[2])*ease+Math.sin(progress*Math.PI)*.8;
  return [Math.cos(angle)*radius,start[1]+(target[1]-start[1])*ease+Math.sin(progress*Math.PI)*.6,Math.sin(angle)*radius];
 }
 return start.map((value,axis)=>value+(target[axis]-value)*ease);
}

const warmGold=0xe5b779;

// Pick a representative hue without letting shadows or white highlights wash it out.
export function photoAccent(pixels){
 const hues=Array.from({length:12},()=>({weight:0,r:0,g:0,b:0}));
 for(let i=0;i+3<pixels.length;i+=4){
  const [r,g,b,a]=[pixels[i],pixels[i+1],pixels[i+2],pixels[i+3]];
  const peak=Math.max(r,g,b),chroma=peak-Math.min(r,g,b);
  if(a<128||peak<36||chroma<20)continue;
  let hue=peak===r?(g-b)/chroma:peak===g?2+(b-r)/chroma:4+(r-g)/chroma;
  if(hue<0)hue+=6;
  const bin=hues[Math.floor(hue*2)%12];
  const weight=chroma*a/255;
  bin.weight+=weight;bin.r+=r*weight;bin.g+=g*weight;bin.b+=b*weight;
 }
 const chosen=hues.reduce((best,bin)=>bin.weight>best.weight?bin:best);
 if(!chosen.weight)return warmGold;
 const scale=212/Math.max(chosen.r,chosen.g,chosen.b);
 const channel=n=>Math.round(n*scale*.86+28);
 return channel(chosen.r)*65536+channel(chosen.g)*256+channel(chosen.b);
}

export function readPhotoAccent(image){
 if(!image||typeof document==='undefined')return warmGold;
 const sample=document.createElement('canvas');
 sample.width=sample.height=20;
 try{
  const ctx=sample.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(image,0,0,sample.width,sample.height);
  return photoAccent(ctx.getImageData(0,0,sample.width,sample.height).data);
 }catch{return warmGold;}
}
// Reuse a flight already on screen so a dismissal never jumps to a new starting pose.
export function returnPhotoFlight(previous,createReturn){
 if(!previous?.animation)return createReturn();
 if(previous.arriving)previous.animation.reverse();
 return previous.animation;
}


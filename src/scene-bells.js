export class SceneBells {
 enabled=false;
 lastNote=-Infinity;

 setEnabled(enabled){
  if(this.enabled===enabled)return;
  this.enabled=enabled;
  if(this.context&&this.output)this.output.gain.setTargetAtTime(enabled?.085:0,this.context.currentTime,.025);
 }

 unlock(){
  if(!this.enabled||typeof AudioContext==='undefined')return;
  if(!this.context){
   try{this.context=new AudioContext();}catch{return;}
   this.output=this.context.createGain();
   this.output.gain.value=.085;
   this.output.connect(this.context.destination);
  }
  if(this.context.state==='suspended')this.context.resume().catch(()=>{});
 }

 play(kind){
  const ctx=this.context;
  if(!this.enabled||!ctx||ctx.state!=='running'||ctx.currentTime-this.lastNote<.25)return;
  this.lastNote=ctx.currentTime;
  const notes=kind==='tree'?[[659.25,0],[880,.11]]:[[783.99,0]];
  for(const [pitch,delay] of notes){
   for(const [ratio,volume,length] of [[1,.28,.7],[2.01,.105,.45],[3.76,.055,.22]]){
    const start=ctx.currentTime+.012+delay;
    const tone=ctx.createOscillator(),envelope=ctx.createGain();
    tone.frequency.value=pitch*ratio;
    envelope.gain.setValueAtTime(.0001,start);
    envelope.gain.exponentialRampToValueAtTime(volume,start+.015);
    envelope.gain.exponentialRampToValueAtTime(.0001,start+length);
    tone.connect(envelope);envelope.connect(this.output);
    tone.onended=()=>{tone.disconnect();envelope.disconnect();};
    tone.start(start);tone.stop(start+length+.02);
   }
  }
 }

 dispose(){
  if(this.context)this.context.close().catch(()=>{});
  this.context=null;this.output=null;
 }
}

import {t,onLanguageChange} from './i18n.js';
const limits={treeBrightness:[50,150],cloudBrightness:[50,170],glow:[0,150],twinkle:[0,130],loveTextSize:[60,160]};
const greenLevels=['accent','balanced','lush'];
const toggles=['reflection','foreground','crystals','decorations','photoLight','bellSound'];
const storageKey='christmas-lighting-v1';
// 比心彩蛋的默认文字。旧版默认是「我爱你」，现在改成中英双语的「你好世界，Hello World」。
export const DEFAULT_LOVE_TEXT='你好世界，Hello World';
export const LEGACY_LOVE_TEXT='我爱你';
export const MAX_LOVE_TEXT=40;   // 中英混排，40 字够长句（大约两行）
export const MAX_PHOTO_COUNT=21;
export const MAX_DECORATION_COUNT=21;
const countLimits={photoCount:MAX_PHOTO_COUNT,decorationCount:MAX_DECORATION_COUNT};
function countUnit(name,value){
 if(name==='photoCount')return t('countUnitPhoto',{n:value});
 if(name==='decorationCount')return t('countUnitDecoration',{n:value});
 return value+'%';
}

// 预设颜色：theme = 跟随原主题配色，其余为可选颜色。
export const TREE_COLOR_PRESETS=Object.freeze([
 {value:'theme',label:'跟随主题',hex:null},
 {value:'pine',label:'经典松绿',hex:'#2f9b63'},
 {value:'jade',label:'翡翠青',hex:'#26c2a0'},
 {value:'ice',label:'冰雪蓝',hex:'#6ab8ff'},
 {value:'violet',label:'星夜紫',hex:'#b08cff'},
 {value:'rose',label:'樱花粉',hex:'#ff8fb8'},
 {value:'gold',label:'鎏金黄',hex:'#e9bf6d'},
 {value:'coral',label:'珊瑚红',hex:'#ff7a6b'},
 {value:'snow',label:'月光银',hex:'#dfeaf5'},
]);
export const RIBBON_COLOR_PRESETS=Object.freeze([
 {value:'theme',label:'跟随主题',hex:null},
 {value:'gold',label:'暖金',hex:'#ffc769'},
 {value:'amber',label:'琥珀橙',hex:'#ff9a4d'},
 {value:'ice',label:'冰蓝',hex:'#8fd8ff'},
 {value:'rose',label:'蜜桃粉',hex:'#ffa7c8'},
 {value:'violet',label:'星紫',hex:'#c4a1ff'},
 {value:'mint',label:'薄荷绿',hex:'#9df5c4'},
 {value:'white',label:'雪白',hex:'#fff2d6'},
 {value:'red',label:'圣诞红',hex:'#ff5a63'},
]);
export function presetColor(presets,value,fallback=null){
 return presets.find(item=>item.value===value)?.hex??fallback;
}

export const DEFAULT_LIGHTING=Object.freeze({
 treeBrightness:100,cloudBrightness:100,glow:100,twinkle:100,greenery:'balanced',photoCount:7,
 treeColor:'theme',ribbonColor:'theme',
 loveText:DEFAULT_LOVE_TEXT,loveTextColor:'#ffe6b4',loveTextSize:100,
 reflection:true,foreground:true,crystals:true,decorations:true,decorationCount:MAX_DECORATION_COUNT,photoLight:true,bellSound:false,
});

export function normalizeLighting(values){
 const settings={...DEFAULT_LIGHTING};
 if(!values||typeof values!=='object')return settings;
 for(const [name,max] of Object.entries(countLimits)){
  if(Number.isFinite(values[name]))settings[name]=Math.min(max,Math.max(1,Math.round(values[name])));
 }
 for(const [name,[min,max]] of Object.entries(limits)){
  const value=values[name];
  if(Number.isFinite(value))settings[name]=Math.max(min,Math.min(max,value));
 }
 if(greenLevels.includes(values.greenery))settings.greenery=values.greenery;
 if(TREE_COLOR_PRESETS.some(item=>item.value===values.treeColor))settings.treeColor=values.treeColor;
 if(RIBBON_COLOR_PRESETS.some(item=>item.value===values.ribbonColor))settings.ribbonColor=values.ribbonColor;
 if(typeof values.loveText==='string'){
  // 注意：这里**不能**把空字符串当成「没设置」丢掉。用户把输入框清空，意思就是
  // 「不要默认那句话」，如果回退到默认值，就会出现「删完又自己变回你好世界」。
  // 空字符串是合法状态 → 比心时只放爱心、不放文字。
  settings.loveText=values.loveText.trim().slice(0,MAX_LOVE_TEXT);
 }
 if(typeof values.loveTextColor==='string'&&/^#[\da-f]{6}$/i.test(values.loveTextColor))settings.loveTextColor=values.loveTextColor;
 for(const name of toggles){
  if(typeof values[name]==='boolean')settings[name]=values[name];
 }
 return settings;
}

const versionKey='christmas-lighting-config-version';
// store（可选）：把设置交给 settings-store.js 统一写进 user-settings.json。
// 传了它就不再读写 localStorage；没传时保持旧行为（静态托管/开发预览兜底）。
export function connectLighting(form,apply,configDefaults=null,configVersion=null,store=null){
 const baseDefaults=configDefaults?normalizeLighting(configDefaults):{...DEFAULT_LIGHTING};
 const inputs=[...form.querySelectorAll('input[name], select[name]')];
 let settings;
 if(store){
  // JSON 里有就用 JSON 的；没有就用「包内默认值 + 旧 localStorage」的迁移结果。
  settings=normalizeLighting({...baseDefaults,...(store.lighting||{})});
 }else{
  let storedVersion=null;
  try{storedVersion=localStorage.getItem(versionKey);}catch{}
  if(configVersion&&storedVersion!==String(configVersion)){
   settings={...baseDefaults};
   try{
    localStorage.setItem(storageKey,JSON.stringify(settings));
    localStorage.setItem(versionKey,String(configVersion));
   }catch{}
  }else{
   try{
    const saved=JSON.parse(localStorage.getItem(storageKey));
    settings=saved?normalizeLighting(saved):{...baseDefaults};
   }catch{settings={...baseDefaults};}
  }
 }

 // 一次性迁移：老版本把默认文字存成了「我爱你」，直接改默认值的话，
 // 老用户本地那份旧配置会把它盖回去，看不到新默认。这里只在第一次跑新版本时换一次。
 // 只对「旧 localStorage」这条路径做；JSON 设置文件里空字符串/自定义文字一律尊重用户。
 if(!store){
  const migrateKey='christmas-love-text-v2';
  try{
   if(!localStorage.getItem(migrateKey)){
    if(settings.loveText===LEGACY_LOVE_TEXT){
     settings.loveText=DEFAULT_LOVE_TEXT;
     localStorage.setItem(storageKey,JSON.stringify(settings));
    }
    localStorage.setItem(migrateKey,'1');
   }
  }catch{}
 }

 const refresh=()=>{
  for(const input of inputs){
   const value=settings[input.name];
   if(input.type==='checkbox')input.checked=value;
   else input.value=String(value);
   // 彩蛋文字留空时，用灰色提示告诉用户「不填会显示什么」，但**不**把默认值写回去。
   if(input.name==='loveText')input.placeholder=t('loveTextPlaceholder',{default:t('defaultLoveText')});
   if(input.name==='decorationCount')input.disabled=!settings.decorations;
   if(input.type==='range')form.querySelector(`output[for="${input.id}"]`).value=countUnit(input.name,value);
  }
  for(const [name,presets] of [['treeColor',TREE_COLOR_PRESETS],['ribbonColor',RIBBON_COLOR_PRESETS]]){
   const swatch=form.querySelector(`[data-swatch="${name}"]`);
   if(!swatch)continue;
   const hex=presetColor(presets,settings[name]);
   swatch.style.background=hex||'conic-gradient(#4fbf7a,#6ab8ff,#ff8fb8,#ffc769,#4fbf7a)';
  }
  apply(settings);
 };
 const save=()=>{
  if(store){store.save(settings);return;}
  try{localStorage.setItem(storageKey,JSON.stringify(settings));}catch{}
 };

 form.addEventListener('input',event=>{
  const input=event.target;
  if(!inputs.includes(input))return;
  let value=input.value;
  if(input.type==='checkbox')value=input.checked;
  if(input.type==='range')value=input.valueAsNumber;
  settings=normalizeLighting({...settings,[input.name]:value});
  refresh();
 });
 form.addEventListener('change',save);
 form.addEventListener('reset',event=>{
  event.preventDefault();
  settings={...baseDefaults};
  refresh();save();
 });
 refresh();
 onLanguageChange(()=>{try{refresh();}catch{}});
}

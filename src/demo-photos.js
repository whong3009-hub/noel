import {t} from './i18n.js';
// 示例卡片的标题跟随界面语言；画面里的英文短句是装饰性排版，保持不变。
const DEMO_SPECS=[
 {titleKey:'demoCardTitles.0',fallback:'圣诞快乐',color:'#183e32',symbol:'✦',lines:['Merry', 'Christmas']},
 {titleKey:'demoCardTitles.1',fallback:'小小回忆',color:'#692d35',symbol:'♡',lines:['Little', 'Memories']},
 {titleKey:'demoCardTitles.2',fallback:'冬日心愿',color:'#27354c',symbol:'❄',lines:['Winter', 'Wishes']},
 {titleKey:'demoCardTitles.3',fallback:'平安夜',color:'#46334e',symbol:'☾',lines:['Silent', 'Night']},
 {titleKey:'demoCardTitles.4',fallback:'圣诞颂歌',color:'#663e28',symbol:'♫',lines:['Christmas', 'Carols']},
 {titleKey:'demoCardTitles.5',fallback:'北方星光',color:'#21464b',symbol:'✴',lines:['Northern', 'Star']},
 {titleKey:'demoCardTitles.6',fallback:'冬日来信',color:'#593641',symbol:'✉',lines:['Letters from', 'December']},
 {titleKey:'demoCardTitles.7',fallback:'雪夜灯火',color:'#674a30',symbol:'✧',lines:['Winter', 'Lights']},
 {titleKey:'demoCardTitles.8',fallback:'雪地足迹',color:'#324c56',symbol:'❅',lines:['Snowy', 'Footsteps']},
 {titleKey:'demoCardTitles.9',fallback:'金色钟声',color:'#725237',symbol:'♪',lines:['Golden', 'Bells']},
 {titleKey:'demoCardTitles.10',fallback:'林间晨光',color:'#355541',symbol:'☼',lines:['Forest', 'Dawn']},
 {titleKey:'demoCardTitles.11',fallback:'槲寄生之吻',color:'#48563c',symbol:'❦',lines:['Under the', 'Mistletoe']},
 {titleKey:'demoCardTitles.12',fallback:'莓果花环',color:'#673845',symbol:'❀',lines:['Berry', 'Wreath']},
 {titleKey:'demoCardTitles.13',fallback:'冰上圆舞曲',color:'#365164',symbol:'♬',lines:['Skating', 'Waltz']},
 {titleKey:'demoCardTitles.14',fallback:'烛光晚餐',color:'#644035',symbol:'✷',lines:['Candlelit', 'Supper']},
 {titleKey:'demoCardTitles.15',fallback:'雪绒花',color:'#4e5164',symbol:'✿',lines:['Alpine', 'Blossom']},
 {titleKey:'demoCardTitles.16',fallback:'松枝剪影',color:'#294a40',symbol:'♧',lines:['Pine', 'Boughs']},
 {titleKey:'demoCardTitles.17',fallback:'午夜心声',color:'#433a58',symbol:'♥',lines:['Midnight', 'Love']},
 {titleKey:'demoCardTitles.18',fallback:'窗边霜花',color:'#395966',symbol:'❆',lines:['Frosted', 'Windows']},
 {titleKey:'demoCardTitles.19',fallback:'星夜祝福',color:'#464363',symbol:'☆',lines:['Starlit', 'Blessings']},
 {titleKey:'demoCardTitles.20',fallback:'新年初光',color:'#62482e',symbol:'☀',lines:['New Year', 'Sunrise']},
];
export const demoCards=DEMO_SPECS.map(spec=>({
 get title(){return t(spec.titleKey)||spec.fallback;},
 color:spec.color,symbol:spec.symbol,lines:spec.lines,
}));

export function makeDemoCard(card,index){
 const canvas=document.createElement('canvas');
 canvas.width=800;
 canvas.height=1000;
 const ctx=canvas.getContext('2d');
 ctx.fillStyle=card.color;
 ctx.fillRect(0,0,canvas.width,canvas.height);
 const random=n=>((Math.sin(n*78.23+index*29)*43758.5)%1+1)%1;
 for(let i=0;i<110;i++){
  ctx.fillStyle=`rgba(250,229,174,${.15+random(i+1)*.6})`;
  ctx.beginPath();
  ctx.arc(random(i+2)*800,random(i+3)*1000,1+random(i+4)*3,0,Math.PI*2);
  ctx.fill();
 }
 ctx.strokeStyle='#ddc082';
 ctx.lineWidth=2;
 ctx.strokeRect(35,35,730,930);
 ctx.fillStyle='#ebce90';
 ctx.textAlign='center';
 ctx.font='30px Georgia';
 ctx.fillText('A LITTLE CHRISTMAS MAGIC',400,180);
 ctx.font='100px Georgia, "Segoe UI Symbol", serif';
 ctx.fillText(card.symbol,400,465);
 ctx.font='50px Georgia';
 ctx.fillText(card.lines[0],400,610);
 ctx.fillText(card.lines[1],400,680);
 ctx.font='22px Microsoft YaHei';
 ctx.fillText(t('demoFooter')||'示例卡片 · 可导入你的照片',400,875,700);
 return canvas;
}

import {strokes} from './OutlineDetect.js';
import {readNumbers} from './OutlineScale.js';
const CDN='https://cdn.jsdelivr.net/npm/';
// Blocks of small marks that can be digits. Each ink colour is looked at alone, so grey bars or
// hatching behind a black number do not touch it; long lines are taken out first.
export function textBlocks(classes,w,h){
  const all=[];for(let c=1;c<=10;c++){const ink=new Uint8Array(w*h);let n=0;for(let i=0;i<ink.length;i++)if(c===10?classes[i]&16:(classes[i]&15)===c){ink[i]=1;n++;}if(n>60)all.push(...inkBlocks(ink,w,h));}
  all.sort((a,b)=>b.marks.length-a.marks.length||b.ink-a.ink);const out=[];
  for(const b of all){const area=(b.x1-b.x0+1)*(b.y1-b.y0+1);if(out.some(o=>{const x=Math.min(o.x1,b.x1)-Math.max(o.x0,b.x0)+1,y=Math.min(o.y1,b.y1)-Math.max(o.y0,b.y0)+1;return x>0&&y>0&&x*y>area*.4&&o.turned===b.turned;}))continue;out.push(b);}
  return out.slice(0,160);
}
function inkBlocks(ink,w,h){
  const size=Math.max(w,h);
  for(const s of strokes(ink,w,h,{minLen:Math.round(size*.03),gap:1})){const c=Math.round(s.pos-.5),half=Math.floor(s.thick/2);for(let p=c-half;p<=c+half;p++)for(let t=s.a;t<s.b;t++){const x=s.vertical?p:t,y=s.vertical?t:p;if(x>=0&&y>=0&&x<w&&y<h)ink[y*w+x]=0;}}
  const seen=new Uint8Array(w*h),marks=[],stack=[],most=Math.max(26,size*.022);
  for(let s0=0;s0<ink.length;s0++){if(!ink[s0]||seen[s0])continue;seen[s0]=1;stack.push(s0);const px=[];let x0=w,x1=0,y0=h,y1=0;while(stack.length){const i=stack.pop(),x=i%w,y=(i-x)/w;px.push(i);if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const X=x+dx,Y=y+dy;if(X>=0&&Y>=0&&X<w&&Y<h){const j=Y*w+X;if(ink[j]&&!seen[j]){seen[j]=1;stack.push(j);}}}}
    const W=x1-x0+1,H=y1-y0+1,long=Math.max(W,H);if(long>=6&&long<=most&&px.length>=long*.9&&px.length<=W*H*.95+2)marks.push({x0,x1,y0,y1,px});}
  const blocks=[];for(const turned of [false,true]){
    const along=m=>turned?[m.y0,m.y1]:[m.x0,m.x1],across=m=>turned?[m.x0,m.x1]:[m.y0,m.y1],left=marks.filter(m=>{const t=across(m)[1]-across(m)[0]+1,l=along(m)[1]-along(m)[0]+1;return t>=6&&l<=t*1.25;}).sort((a,b)=>along(a)[0]-along(b)[0]),used=new Set();
    left.forEach((m,i)=>{if(used.has(i))return;const row=[m];used.add(i);let end=along(m)[1];const [c0,c1]=across(m),tall=c1-c0+1;
      for(let k=i+1;k<left.length;k++){if(used.has(k))continue;const [a0,a1]=along(left[k]),[b0,b1]=across(left[k]);if(a0-end>tall*.75)break;if(a0>end-2&&Math.abs(b0-c0)<=Math.max(1,tall*.18)&&Math.abs(b1-c1)<=Math.max(1,tall*.18)){row.push(left[k]);used.add(k);end=Math.max(end,a1);}}
      if(row.length<2||row.length>6)return;blocks.push({x0:Math.min(...row.map(t=>t.x0)),x1:Math.max(...row.map(t=>t.x1)),y0:Math.min(...row.map(t=>t.y0)),y1:Math.max(...row.map(t=>t.y1)),turned,marks:row,ink:row.reduce((n,t)=>n+t.px.length,0)});});}
  return blocks;
}
let engine=null;
const loadScript=src=>new Promise((ok,fail)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=()=>fail(Error('Không tải được bộ đọc số'));document.head.append(s);});
async function reader(){
  return engine||=(async()=>{if(!globalThis.Tesseract)await loadScript(CDN+'tesseract.js@5.1.1/dist/tesseract.min.js');
    const w=await Tesseract.createWorker('eng',1,{workerPath:CDN+'tesseract.js@5.1.1/dist/worker.min.js',corePath:CDN+'tesseract.js-core@5.1.1',langPath:CDN+'@tesseract.js-data/eng/4.0.0_best_int'});
    await w.setParameters({tessedit_char_whitelist:'0123456789',tessedit_pageseg_mode:'7'});return w;})().catch(e=>{engine=null;throw e;});
}
// Only the pixels of the marks are kept, set upright and read one number at a time.
export async function readImageNumbers(data,classes,w,h,progress=()=>{}){
  const blocks=textBlocks(classes,w,h);if(!blocks.length)return [];
  const worker=await reader(),sides=[[],[]],flat=[];let done=0;
  const cut=b=>{const m=3,W=b.x1-b.x0+1+2*m,H=b.y1-b.y0+1+2*m,c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d'),o=g.createImageData(W,H);o.data.fill(255);
    for(const k of b.marks)for(const i of k.px){const x=i%w,y=(i-x)/w;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=w||Y>=h)continue;const s=(Y*w+X)*4,v=Math.min(data[s],data[s+1],data[s+2])*.5+(.299*data[s]+.587*data[s+1]+.114*data[s+2])*.5,d=((Y-b.y0+m)*W+X-b.x0+m)*4;o.data[d]=o.data[d+1]=o.data[d+2]=v;}}
    g.putImageData(o,0,0);return c;};
  for(const b of blocks){const raw=cut(b);
    for(const turn of b.turned?[1,-1]:[0]){const tall=turn?raw.width:raw.height,wide=turn?raw.height:raw.width,k=48/tall,c=document.createElement('canvas');c.width=Math.ceil(wide*k)+40;c.height=88;const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.imageSmoothingQuality='high';
      g.translate(c.width/2,c.height/2);g.rotate(-turn*Math.PI/2);g.scale(k,k);g.drawImage(raw,-raw.width/2,-raw.height/2);
      const {data:r}=await worker.recognize(c),text=r.text.trim();if(/^\d{2,5}$/.test(text)&&r.confidence>=(text.length<3?92:55))(turn?sides[turn===1?0:1]:flat).push({text,confidence:r.confidence,turn});}
    progress(++done,blocks.length);}
  const trust=l=>l.reduce((n,t)=>n+(t.confidence-50)*t.text.length,0),side=trust(sides[0])>=trust(sides[1])?sides[0]:sides[1];
  readImageNumbers.last={flat,sides,blocks:blocks.length};
  return readNumbers([...flat,...side].map(t=>t.text));
}

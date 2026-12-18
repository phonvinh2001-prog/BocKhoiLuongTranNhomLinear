// Pure helpers for AutoCAD-style input: expressions, command names, history,
// polar tracking, object snap tracking, window/crossing selection, edge picking
// and a spatial index for snapping. Nothing here touches quantities.
import {distance,project,intersection,EPS} from './CadGeometry.js';

export {evalExpression} from './CadGeometry.js';
// True when the text is more than a plain number, so it needs evalExpression.
export const isExpression=text=>/[+*/()×÷xX]|\d\s*-/.test(String(text).trim().replace(/^[+-]/,''));

// --- Commands: one registry for aliases, the suggestion list and the error text. ---
export const COMMANDS=[
  ['PL','Biên đa giác',['PLINE','L','LINE']],['REC','Biên chữ nhật',['RECTANG']],['C','Đường tròn / Khép PL',['CIRCLE','CLOSE']],
  ['HPL','Lỗ đa giác',['HOLE']],['HREC','Lỗ chữ nhật',[]],['HC','Lỗ tròn',[]],
  ['DIM','Kích thước thẳng hàng',['DAL','DIMALIGNED']],['DLI','Kích thước ngang/dọc',['DIMLINEAR']],['DIST','Đo khoảng cách',['DI']],
  ['SELECT','Chọn vùng',['SEL']],['M','Di chuyển',['MOVE']],['CO','Chép vùng',['COPY','CP']],['E','Xóa vùng/lỗ đang chọn',['ERASE']],
  ['TRIM','Đổi loại viền',[]],['U','Hoàn tác',['UNDO']],['REDO','Làm lại',[]],
  ['Z','Vừa khung tất cả',['ZE','ZOOM']],['ZA','Vừa khung vùng đang chọn',[]],['ZW','Zoom cửa sổ',[]],['P','Kéo màn hình',['PAN']],
  ['CAL','Hiệu chuẩn tỷ lệ nền',[]],['PR','Bảng thuộc tính (Ctrl+1)',['PROPERTIES']],
  ['F3','Bật/tắt bắt điểm',['OSNAP']],['F8','Bật/tắt Ortho',['ORTHO']],['F9','Bật/tắt lưới',[]],['F10','Bật/tắt Polar',['POLAR']],['F11','Bật/tắt dóng điểm',['OTRACK']],['F12','Bật/tắt nhập động',['DYN']],
];
const ALIASES=new Map(COMMANDS.flatMap(([name,,aliases])=>[[name,name],...aliases.map(a=>[a,name])]));
export const canonicalCommand=text=>ALIASES.get(String(text).trim().toUpperCase())||null;
export function suggestCommands(prefix,limit=8){
  const p=String(prefix).trim().toUpperCase();if(!p||!/^[A-Z][A-Z0-9]*$/.test(p))return [];
  const out=[];for(const [name,label,aliases] of COMMANDS){const hit=[name,...aliases].find(a=>a.startsWith(p));if(hit)out.push({name,label,match:hit,exact:hit===p});}
  return out.sort((a,b)=>Number(b.exact)-Number(a.exact)||a.match.length-b.match.length).slice(0,limit);
}
export const commandHelp=()=>'Lệnh: '+COMMANDS.filter(c=>!/^F\d/.test(c[0])).map(c=>c[0]).join(', ')+' · F3 F8 F9 F10 F11 F12';
// Commands that start a tool and are repeated by Enter, Space or right click when idle.
export const REPEATABLE=new Set(['PL','REC','HPL','HREC','HC','DIM','DLI','DIST','M','CO','CAL','ZW','CIRCLE']);

export class CommandHistory{
  constructor(limit=50){this.items=[];this.limit=limit;this.cursor=null;}
  push(text){const t=String(text).trim();if(!t)return;if(this.items.at(-1)!==t)this.items.push(t);if(this.items.length>this.limit)this.items.shift();this.cursor=null;}
  up(){if(!this.items.length)return '';this.cursor=this.cursor===null?this.items.length-1:Math.max(0,this.cursor-1);return this.items[this.cursor];}
  down(){if(this.cursor===null)return '';this.cursor++;if(this.cursor>=this.items.length){this.cursor=null;return '';}return this.items[this.cursor];}
}

// --- Angles in CAD convention: Y up, degrees counter-clockwise from +X. ---
export const cadAngle=(a,b)=>{const d=Math.atan2(-(b.y-a.y),b.x-a.x)*180/Math.PI;return (d+360)%360;};
export const pointAt=(base,length,deg)=>{const r=deg*Math.PI/180;return {x:base.x+length*Math.cos(r),y:base.y-length*Math.sin(r)};};

// Polar tracking: when the cursor is within `radius` px of a ray from base at a
// multiple of `increment` degrees, the point is moved onto that ray.
export function polarPoint(raw,base,{increment=45,scale=50,radius=10}={}){
  if(!base)return null;const len=distance(raw,base);if(len*scale<radius*1.5)return null;
  const step=increment>0?increment:90,angle=Math.round(cadAngle(base,raw)/step)*step%360,dir=pointAt({x:0,y:0},1,angle);
  const t=(raw.x-base.x)*dir.x+(raw.y-base.y)*dir.y;if(t<=0)return null;
  const q={x:base.x+dir.x*t,y:base.y+dir.y*t};if(distance(q,raw)*scale>radius)return null;
  return {x:q.x,y:q.y,type:'POLAR',angle,length:t,base:{...base}};
}

// Object snap tracking: horizontal and vertical lines through acquired points.
// Near two lines the point is their intersection, near one it is projected on it.
export function trackPoint(raw,anchors,{scale=50,radius=8,base=null}={}){
  if(!anchors?.length)return null;const lim=radius/scale,lines=[];
  for(const a of anchors){lines.push({a,dir:'H',d:Math.abs(raw.y-a.y)});lines.push({a,dir:'V',d:Math.abs(raw.x-a.x)});}
  const near=lines.filter(l=>l.d<=lim).sort((p,q)=>p.d-q.d);if(!near.length)return null;
  const h=near.find(l=>l.dir==='H'),v=near.find(l=>l.dir==='V');
  if(h&&v&&(h.a!==v.a)){const q={x:v.a.x,y:h.a.y};if(distance(q,raw)<=lim*1.5)return {x:q.x,y:q.y,type:'TRACK',lines:[{from:h.a,to:q},{from:v.a,to:q}]};}
  const l=near[0],q=l.dir==='H'?{x:raw.x,y:l.a.y}:{x:l.a.x,y:raw.y};
  if(base&&distance(q,base)<EPS)return null;
  return {x:q.x,y:q.y,type:'TRACK',lines:[{from:l.a,to:q}]};
}

// --- Selection ---
export const normRect=(a,b)=>({minX:Math.min(a.x,b.x),minY:Math.min(a.y,b.y),maxX:Math.max(a.x,b.x),maxY:Math.max(a.y,b.y)});
const inRect=(p,r)=>p.x>=r.minX-EPS&&p.x<=r.maxX+EPS&&p.y>=r.minY-EPS&&p.y<=r.maxY+EPS;
function inPolygon(p,pts){let inside=false;for(let i=0,j=pts.length-1;i<pts.length;j=i++){const a=pts[i],b=pts[j];if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)inside=!inside;}return inside;}
// Dragging left to right (window) takes regions wholly inside; right to left (crossing) also takes regions it touches.
export function regionsInRect(start,end,zones){
  const r=normRect(start,end),crossing=end.x<start.x,corners=[{x:r.minX,y:r.minY},{x:r.maxX,y:r.minY},{x:r.maxX,y:r.maxY},{x:r.minX,y:r.maxY}],sides=corners.map((c,i)=>[c,corners[(i+1)%4]]);
  return zones.filter(z=>{const pts=z.savedState?.points||[];if(pts.length<3)return false;if(pts.every(p=>inRect(p,r)))return true;if(!crossing)return false;
    if(pts.some(p=>inRect(p,r))||corners.some(c=>inPolygon(c,pts)))return true;
    return pts.some((p,i)=>{const q=pts[(i+1)%pts.length];return sides.some(([a,b])=>intersection(p,q,a,b));});}).map(z=>z.id);
}
// Nearest edge within `radius` screen pixels; one edge only, so a click near a corner changes one side.
export function nearestEdge(p,edges,{scale=50,radius=8}={}){
  let best=-1,bestD=radius/scale;edges.forEach((e,i)=>{const d=distance(project(p,e.p1,e.p2),p);if(d<=bestD){bestD=d;best=i;}});return best;
}

// --- Grips ---
export function gripsOf(points){return points.flatMap((p,i)=>{const q=points[(i+1)%points.length];return [{kind:'vertex',index:i,x:p.x,y:p.y},{kind:'mid',index:i,x:(p.x+q.x)/2,y:(p.y+q.y)/2}];});}
export function hitGrip(p,grips,{scale=50,radius=6}={}){let best=null,bestD=radius/scale;for(const g of grips){const d=Math.max(Math.abs(g.x-p.x),Math.abs(g.y-p.y));if(d<=bestD){bestD=d;best=g;}}return best;}
// Moves a vertex to `to`, or moves edge `index` parallel to itself by the cursor offset along its normal.
export function applyGrip(points,grip,to){
  const out=points.map(p=>({...p}));
  if(grip.kind==='vertex'){out[grip.index]={x:to.x,y:to.y};return out;}
  const i=grip.index,j=(i+1)%out.length,a=points[i],b=points[j],len=distance(a,b);if(len<EPS)return out;
  const n={x:-(b.y-a.y)/len,y:(b.x-a.x)/len},off=(to.x-grip.x)*n.x+(to.y-grip.y)*n.y;
  out[i]={x:a.x+n.x*off,y:a.y+n.y*off};out[j]={x:b.x+n.x*off,y:b.y+n.y*off};return out;
}
// A typed distance for a grip: along the cursor direction for a vertex, along the normal for an edge.
export function gripByDistance(points,grip,cursor,length){
  if(grip.kind==='vertex'){const d=distance(cursor,grip);if(d<EPS)throw Error('Rê chuột theo hướng cần dời rồi nhập số');return applyGrip(points,grip,{x:grip.x+(cursor.x-grip.x)*length/d,y:grip.y+(cursor.y-grip.y)*length/d});}
  const a=points[grip.index],b=points[(grip.index+1)%points.length],len=distance(a,b),n={x:-(b.y-a.y)/len,y:(b.x-a.x)/len},side=Math.sign((cursor.x-grip.x)*n.x+(cursor.y-grip.y)*n.y)||1;
  return applyGrip(points,grip,{x:grip.x+n.x*length*side,y:grip.y+n.y*length*side});
}

// --- Spatial index: snapping looks only at segments near the cursor. ---
// A segment is listed in every cell its box touches, so a query of radius r
// returns every segment that passes within r of the point (exact for OSNAP).
export class SegmentIndex{
  constructor(segments,cell=null){
    this.segments=segments;let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
    for(const {a,b} of segments){minX=Math.min(minX,a.x,b.x);minY=Math.min(minY,a.y,b.y);maxX=Math.max(maxX,a.x,b.x);maxY=Math.max(maxY,a.y,b.y);}
    const span=Math.max(maxX-minX,maxY-minY,1e-3);this.cell=cell||Math.max(span/Math.max(8,Math.sqrt(segments.length)*2),1e-3);this.grid=new Map();this.big=[];
    for(const s of segments){const x0=Math.floor(Math.min(s.a.x,s.b.x)/this.cell),x1=Math.floor(Math.max(s.a.x,s.b.x)/this.cell),y0=Math.floor(Math.min(s.a.y,s.b.y)/this.cell),y1=Math.floor(Math.max(s.a.y,s.b.y)/this.cell);
      if((x1-x0+1)*(y1-y0+1)>400){this.big.push(s);continue;}
      for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++){const k=x+','+y;let list=this.grid.get(k);if(!list)this.grid.set(k,list=[]);list.push(s);}}
  }
  near(p,r){
    if(this.segments.length<200)return this.segments;
    const out=new Set(),x0=Math.floor((p.x-r)/this.cell),x1=Math.floor((p.x+r)/this.cell),y0=Math.floor((p.y-r)/this.cell),y1=Math.floor((p.y+r)/this.cell);
    if((x1-x0+1)*(y1-y0+1)>400)return this.segments;
    for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++)for(const s of this.grid.get(x+','+y)||[])out.add(s);
    for(const s of this.big)out.add(s);
    return [...out].filter(s=>distance(project(p,s.a,s.b),p)<=r+EPS);
  }
}

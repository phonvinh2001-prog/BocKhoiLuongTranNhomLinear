// Room outline from a DXF around a clicked point. Pure functions: no DOM, no application state.
// Lines near the click are turned square to the drawing's main direction, drawn on a grid per
// layer and handed to the same detector as PDFs; a closed polyline or hatch that traces the same
// room replaces the result, since its corners are exact.
import {layersFromSegments,detectOutline,barDirection,area} from './OutlineDetect.js';
const ROOM_LAYER=/tran|ceil|room|phong|p\.|space|khong.?gian|area|dien.?tich|hatch|san|floor/i;
// Arcs (door swings, curved walls) sit on their own layer so the detector may leave them out.
export function vectorSegments(entities,visible=()=>true){
  const out=[];
  for(const e of entities){if(!visible(e.layer))continue;
    if(e.type==='circle'){const n=24;for(let i=0;i<n;i++){const a=i/n*Math.PI*2,b=(i+1)/n*Math.PI*2;out.push({a:{x:e.center.x+e.radius*Math.cos(a),y:e.center.y+e.radius*Math.sin(a)},b:{x:e.center.x+e.radius*Math.cos(b),y:e.center.y+e.radius*Math.sin(b)},layer:e.layer+' · cung'});}continue;}
    if(!e.points)continue;const p=e.points,n=e.closed?p.length:p.length-1,arcs=e.arcs?new Set(e.arcs):null;
    for(let i=0;i<n;i++)out.push({a:p[i],b:p[(i+1)%p.length],layer:e.curve||arcs?.has(i)?e.layer+' · cung':e.layer});}
  return out;
}
// Main direction of the walls near the click, in radians within (-45°, 45°].
export function mainAngle(segments){
  const bins=new Float64Array(180);let total=0;
  for(const {a,b} of segments){const l=Math.hypot(b.x-a.x,b.y-a.y);if(l<1e-6)continue;let d=Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI;d=((d%90)+90)%90;bins[Math.floor(d*2)%180]+=l;total+=l;}
  if(!total)return 0;let best=0;for(let i=0;i<180;i++){const s=bins[i]+.5*(bins[(i+1)%180]+bins[(i+179)%180]);const t=bins[best]+.5*(bins[(best+1)%180]+bins[(best+179)%180]);if(s>t)best=i;}
  // Refine with the segments inside the winning bin.
  let sum=0,w=0;const centre=best/2+.25;for(const {a,b} of segments){const l=Math.hypot(b.x-a.x,b.y-a.y);if(l<1e-6)continue;let d=Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI;d=((d%90)+90)%90;let off=d-centre;if(off>45)off-=90;if(off<-45)off+=90;if(Math.abs(off)<=1){sum+=off*l;w+=l;}}
  let deg=centre+(w?sum/w:0);if(deg>45)deg-=90;if(Math.abs(deg)<.02)return 0;return deg*Math.PI/180;
}
const inside=(p,poly)=>{let c=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[i],b=poly[j];if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)c=!c;}return c;};
const box=p=>{const xs=p.map(q=>q.x),ys=p.map(q=>q.y);return [Math.min(...xs),Math.max(...xs),Math.min(...ys),Math.max(...ys)];};
// entities in metres; point in metres; result points in millimetres (drawing coordinates).
export function detectDXF({entities,visible=()=>true,point,limit=4}){
  const all=vectorSegments(entities,visible);let options=[],layers=[],angle=0,X0=Infinity,X1=-Infinity,Y0=Infinity,Y1=-Infinity;
  for(const {a,b} of all){X0=Math.min(X0,a.x,b.x);X1=Math.max(X1,a.x,b.x);Y0=Math.min(Y0,a.y,b.y);Y1=Math.max(Y1,a.y,b.y);}
  let last=0;for(const span of [24,60,150,400]){
    // Once the window holds the whole drawing, a wider one finds nothing new.
    if(last&&point.x-last/2<X0&&point.x+last/2>X1&&point.y-last/2<Y0&&point.y+last/2>Y1)break;last=span;
    const x0=point.x-span/2,y0=point.y-span/2,near=all.filter(t=>Math.max(t.a.x,t.b.x)>x0&&Math.min(t.a.x,t.b.x)<x0+span&&Math.max(t.a.y,t.b.y)>y0&&Math.min(t.a.y,t.b.y)<y0+span);if(near.length<3)continue;
    angle=mainAngle(near.filter(t=>!t.layer.endsWith(' · cung')));const c=Math.cos(-angle),s=Math.sin(-angle),turn=q=>({x:point.x+(q.x-point.x)*c-(q.y-point.y)*s,y:point.y+(q.x-point.x)*s+(q.y-point.y)*c});
    const N=1500,k=N/span,g=q=>{const r=turn(q);return {x:(r.x-x0)*k,y:(r.y-y0)*k};},exact=near.map(t=>({a:g(t.a),b:g(t.b),layer:t.layer}));layers=layersFromSegments(exact,N,N);
    const back=Math.cos(angle),bs=Math.sin(angle),toDrawing=q=>{const x=q.x/k+x0-point.x,y=q.y/k+y0-point.y;return {x:(point.x+x*back-y*bs)*1000,y:(point.y+x*bs+y*back)*1000};};
    const found=detectOutline({layers,w:N,h:N,seed:{x:N/2,y:N/2},exact,limit});
    options=found.map(o=>({points:o.points.map(toDrawing),layers:o.layers,direction:angle?null:barDirection(o.points,layers),score:o.score}));if(options.length)break;
  }
  // Closed outlines that contain the click: exact corners, no raster rounding.
  const rooms=entities.filter(e=>e.closed&&e.points?.length>=3&&visible(e.layer)&&inside(point,e.points)).map(e=>({e,a:area(e.points)})).filter(r=>r.a>=.5&&r.a<=1e5).sort((a,b)=>a.a-b.a);
  for(const r of rooms){const mm=r.e.points.map(q=>({x:q.x*1000,y:q.y*1000})),A=r.a*1e6,b=box(mm);
    const same=options.findIndex(o=>Math.abs(area(o.points)-A)<A*.015&&box(o.points).every((v,i)=>Math.abs(v-b[i])<Math.max(60,Math.sqrt(A)*.02)));
    if(same>=0){options[same]={...options[same],points:mm,layers:[r.e.layer],traced:true};continue;}
    const option={points:mm,layers:[r.e.layer],direction:null,traced:true};if(ROOM_LAYER.test(r.e.layer)&&!options.some(o=>o.traced))options.unshift(option);else options.push(option);}
  const seen=[];options=options.filter(o=>{const A=area(o.points),b=box(o.points);if(seen.some(([a2,b2])=>Math.abs(a2-A)<A*.002&&b2.every((v,i)=>Math.abs(v-b[i])<5)))return false;seen.push([A,b]);return true;});
  return {options:options.slice(0,limit+2),layers,angle};
}

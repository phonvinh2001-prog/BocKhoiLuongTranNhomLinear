// Turns an outline measured in drawing units into millimetres, using the numbers written on
// the drawing. A scale counts only if several different sides agree with written numbers.
const sideList=points=>points.map((a,i)=>{const b=points[(i+1)%points.length];return Math.hypot(b.x-a.x,b.y-a.y);});
export function readNumbers(texts){
  const out=new Set();for(const t of texts){const s=String(t).trim().replace(/^[±+(]+|[)]+$/g,'');
    if(/^\d{2,5}$/.test(s))out.add(Number(s));else if(/^\d{1,2}[.,]\d{3}$/.test(s))out.add(Number(s.replace(/[.,]/,'')));}
  return [...out].filter(n=>n>=20&&n<=60000);
}
export function matchScale(points,numbers,{tolerance=.0035,unitError=1.3}={}){
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y),size=Math.max(Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys));
  const spans=[...sideList(points),Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys)].filter(l=>l>size*.04).sort((a,b)=>b-a).filter((l,i,a)=>!i||a[i-1]-l>size*.003);
  const nums=numbers.filter(n=>n>=200);let best=null,second=0;const tried=[];
  for(const l of spans)for(const n of nums){const k=n/l;if(size*k<400||size*k>200000)continue;
    const used=new Set(),hits=[];for(const s of spans){let pick=null;for(const v of nums){const e=Math.abs(v-s*k)/(s*k);if(!used.has(v)&&e<=Math.max(tolerance,unitError/s)&&(!pick||e<pick.e))pick={v,e,s};}if(pick){used.add(pick.v);hits.push(pick);}}
    if(hits.length<2)continue;const weight=hits.reduce((a,h)=>a+h.s,0),mm=hits.reduce((a,h)=>a+h.v,0)/weight,cover=weight/spans.reduce((a,b)=>a+b,0);tried.push({mm,hits:hits.length,cover,values:hits.map(h=>h.v)});}
  tried.sort((a,b)=>b.hits-a.hits||b.cover-a.cover);best=tried[0];if(!best)return null;
  const rival=tried.find(t=>Math.abs(t.mm/best.mm-1)>tolerance*4);second=rival?rival.hits:0;
  // Two agreeing sides can be a coincidence; they must be most of the outline and unrivalled.
  if(best.hits<3&&(best.cover<.5||second>=best.hits))return null;if(second>=best.hits&&rival.cover>best.cover*.8)return null;
  return {mm:best.mm,matched:best.hits,total:spans.length,values:best.values.sort((a,b)=>b-a)};
}
// Outline in millimetres with written lengths applied exactly. Corners stay closed because
// lengths are applied to the x and y levels of the sides, longest first, never twice.
export function applyDimensions(points,mm,numbers=[],{unitError=1.5,round=5}={}){
  const p=points.map(q=>({x:q.x*mm,y:q.y*mm})),n=p.length,matched=new Set();
  for(const axis of ['x','y']){
    const other=axis==='x'?'y':'x',level=new Array(n).fill(-1);let count=0;
    for(let i=0;i<n;i++){const j=(i+1)%n;if(Math.abs(p[i][axis]-p[j][axis])<1e-6+mm*.3&&Math.abs(p[i][other]-p[j][other])>1e-9){const l=level[i]>=0?level[i]:level[j]>=0?level[j]:count++;if(level[i]>=0&&level[j]>=0&&level[i]!==level[j])for(let k=0;k<n;k++)if(level[k]===level[j])level[k]=level[i];level[i]=level[j]=l;}}
    for(let i=0;i<n;i++)if(level[i]<0)level[i]=count++;
    const raw=Array.from({length:count},(_,l)=>{const v=p.filter((_,i)=>level[i]===l).map(q=>q[axis]);return v.length?v.reduce((a,b)=>a+b,0)/v.length:NaN;});
    const root=raw.map((_,i)=>i),shift=raw.map(()=>0),find=i=>{let s=0;while(root[i]!==i){s+=shift[i];i=root[i];}return [i,s];};
    const links=[];for(let i=0;i<n;i++){const j=(i+1)%n;if(level[i]===level[j]||Math.abs(p[i][other]-p[j][other])>mm*.3+1e-6)continue;links.push({side:i,a:level[i],b:level[j],d:raw[level[j]]-raw[level[i]]});}
    const lo=raw.indexOf(Math.min(...raw.filter(Number.isFinite))),hi=raw.indexOf(Math.max(...raw.filter(Number.isFinite)));links.push({side:null,a:lo,b:hi,d:raw[hi]-raw[lo]});
    const limit=d=>Math.max(unitError*mm,Math.min(Math.abs(d)*.006,25)),wanted=[];
    for(const l of links){const v=numbers.filter(v=>Math.abs(v-Math.abs(l.d))<=limit(l.d)).sort((x,y)=>Math.abs(x-Math.abs(l.d))-Math.abs(y-Math.abs(l.d)))[0];if(v)wanted.push({...l,v:v*Math.sign(l.d)});}
    wanted.sort((a,b)=>Math.abs(b.v)-Math.abs(a.v));
    const join=l=>{const [ra,sa]=find(l.a),[rb,sb]=find(l.b);if(ra===rb)return Math.abs(sb-sa-l.v)<.6;root[rb]=ra;shift[rb]=sa+l.v-sb;return true;};
    for(const l of wanted)if(join(l)&&l.side!==null)matched.add(l.side);
    for(const l of links.sort((a,b)=>Math.abs(b.d)-Math.abs(a.d)))if(l.side!==null)join({...l,v:Math.round(l.d/round)*round||Math.sign(l.d)*Math.min(round,Math.abs(l.d))});
    const origin=find(lo)[0],start=raw[lo]-find(lo)[1],seen=raw.map((r,i)=>{const [k,s]=find(i);return k===origin?start+s:null;});
    raw.forEach((r,i)=>{if(seen[i]===null&&Number.isFinite(r))seen[i]=start+Math.round((r-start)/round)*round;});
    for(let i=0;i<n;i++)p[i][axis]=seen[level[i]];
  }
  return {points:p,matched:[...matched].sort((a,b)=>a-b)};
}
// Change one side to a typed length by sliding the next side along it.
export function setSideLength(points,i,length){
  const n=points.length,a=points[i],j=(i+1)%n,b=points[j],now=Math.hypot(b.x-a.x,b.y-a.y);if(!(length>0)||!(now>0))throw Error('Chiều dài cạnh phải lớn hơn 0');
  const d={x:(b.x-a.x)/now*(length-now),y:(b.y-a.y)/now*(length-now)},k=(j+1)%n,out=points.map(p=>({...p})),next={x:points[k].x-b.x,y:points[k].y-b.y};
  out[j]={x:b.x+d.x,y:b.y+d.y};if(n>4||n===4){const square=Math.abs(next.x*(b.x-a.x)+next.y*(b.y-a.y))<1e-6*Math.hypot(next.x,next.y)*now+1e-12;if(square)out[k]={x:points[k].x+d.x,y:points[k].y+d.y};}
  return out;
}
// Slide one side parallel to itself.
export function moveSide(points,i,distance){
  const n=points.length,j=(i+1)%n,a=points[i],b=points[j],l=Math.hypot(b.x-a.x,b.y-a.y),nx=-(b.y-a.y)/l*distance,ny=(b.x-a.x)/l*distance,out=points.map(p=>({...p}));
  const along=(p,q,fixed)=>{const ux=q.x-fixed.x,uy=q.y-fixed.y,k=ux*(b.y-a.y)-uy*(b.x-a.x);if(Math.abs(k)<1e-9)return {x:q.x+nx,y:q.y+ny};const t=((a.x+nx-fixed.x)*(b.y-a.y)-(a.y+ny-fixed.y)*(b.x-a.x))/k;return {x:fixed.x+t*ux,y:fixed.y+t*uy};};
  out[i]=along(null,a,points[(i+n-1)%n]);out[j]=along(null,b,points[(j+1)%n]);return out;
}
// Remove a notch or bump: slide the side level with its nearest parallel neighbour.
export function flattenSide(points,i){
  const n=points.length,a=points[i],b=points[(i+1)%n],l=Math.hypot(b.x-a.x,b.y-a.y),off=p=>(-(b.y-a.y)*(p.x-a.x)+(b.x-a.x)*(p.y-a.y))/l,prev=off(points[(i+n-1)%n]),next=off(points[(i+2)%n]);
  if(n<=4)throw Error('Phòng 4 cạnh không có khấc để bỏ');return moveSide(points,i,Math.abs(prev)<Math.abs(next)?prev:next);
}

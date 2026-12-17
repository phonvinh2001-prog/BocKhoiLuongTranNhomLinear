// Finds a room outline around a clicked point. Pure functions: no DOM, no application state.
// Drawings separate walls, dimensions and bars by colour/layer, so every combination of
// layers is tried as "wall"; the largest closed, uncluttered room wins and the rest are offered.
export const INK=['','Đen','Xám','Đỏ','Cam','Vàng','Xanh lá','Xanh dương','Xanh đậm','Tím'];
// Pixel value = colour class, plus DARK for the strongest ink whatever its hue.
const DARK=16;
export function inkClasses(data,w,h){
  const out=new Uint8Array(w*h);let dark=0,n=0;
  for(let i=0;i<w*h;i+=97){n++;if(data[i*4]+data[i*4+1]+data[i*4+2]<240)dark++;}
  const inverted=dark>n*.6;
  for(let i=0,k=0;i<w*h;i++,k+=4){
    const r=data[k],g=data[k+1],b=data[k+2],max=Math.max(r,g,b),min=Math.min(r,g,b),c=max-min,l=(r+g+b)/3;
    const luma=.299*r+.587*g+.114*b,strong=(inverted?luma>205:luma<72)?DARK:0;
    if(c<28||c<max*.28){if(inverted){if(l>150)out[i]=1|strong;else if(l>90)out[i]=2;}else if(l<110)out[i]=1|strong;else if(l<185)out[i]=2;continue;}
    if(inverted?max<90:min>205||l>225)continue;
    let hue=max===r?((g-b)/c)%6:max===g?(b-r)/c+2:(r-g)/c+4;hue=(hue*60+360)%360;
    out[i]=hue<15||hue>=345?3:hue<45?4:hue<92?5:hue<165?6:hue<225?7:hue<268?8:9;out[i]|=strong;
  }
  return out;
}
// Horizontal/vertical strokes; short breaks are joined, and so are parts of one line that
// another layer is drawn over (a door sill on a wall face, a dashed line on an edge).
export function strokes(mask,w,h,{minLen,gap,over=mask}){
  const result=[];
  for(const vertical of [false,true]){
    const lines=vertical?w:h,len=vertical?h:w,step=vertical?w:1,open=[],cover=over.V?(vertical?over.V:over.H):over;
    for(let r=0;r<lines;r++){
      const base=vertical?r:r*w,runs=[];let start=-1,last=-1,touch=-1,own=0,ink=0,atLast=0;
      const end=()=>{const n=last-start+1;if(start>=0&&n>=minLen&&own>=n*.25&&atLast>=n*.45)runs.push([start,last,own/n,own]);start=-1;};
      for(let t=0,i=base;t<len;t++,i+=step){const mine=mask[i];if(!mine&&!cover[i])continue;if(start>=0&&t-touch-1>gap)end();
        if(mine){if(start<0){start=t;own=ink=0;}own++;ink++;last=t;atLast=ink;}else if(start>=0)ink++;touch=t;}
      end();
      for(const [a,b,share] of runs){const hit=open.find(o=>o.last===r-1&&Math.min(b,o.b)-Math.max(a,o.a)>.6*Math.min(b-a,o.b-o.a));
        if(hit){hit.last=r;const l=b-a+1;hit.sum+=r*l;hit.weight+=l;hit.a=Math.min(hit.a,a);hit.b=Math.max(hit.b,b);hit.share=Math.max(hit.share,share);}else open.push({vertical,share,first:r,last:r,a,b,sum:r*(b-a+1),weight:b-a+1});}
      for(let i=open.length-1;i>=0;i--)if(open[i].last<r-1)result.push(...open.splice(i,1));
    }
    result.push(...open);
  }
  return result.map(o=>({vertical:o.vertical,pos:o.sum/o.weight+.5,a:o.a,b:o.b+1,share:o.share,thick:o.last-o.first+1}));
}
function largeParts(mask,w,h,minSpan){
  const out=new Uint8Array(w*h),seen=new Uint8Array(w*h),stack=[];
  for(let s=0;s<w*h;s++){if(!mask[s]||seen[s])continue;stack.length=0;stack.push(s);seen[s]=1;const part=[];let x0=w,x1=0,y0=h,y1=0;
    while(stack.length){const i=stack.pop(),x=i%w,y=(i-x)/w;part.push(i);if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=w||Y>=h)continue;const j=Y*w+X;if(mask[j]&&!seen[j]){seen[j]=1;stack.push(j);}}}
    if(Math.max(x1-x0,y1-y0)>=minSpan)for(const i of part)out[i]=1;}
  return out;
}
function paint(mask,w,h,s,a=s.a,b=s.b){const p=Math.round(s.pos-.5);if(p<0||p>=(s.vertical?w:h))return;for(let t=Math.max(0,a);t<Math.min(b,s.vertical?h:w);t++)mask[s.vertical?t*w+p:p*w+t]=1;}
// A door or window leaves two wall faces on one line: join them when no wall lies between.
function bridges(list,maxGap){
  const out=[];for(const s of list){let best=null;for(const t of list){if(t===s||t.vertical!==s.vertical||Math.abs(t.pos-s.pos)>2.5||t.a<s.b)continue;if(!best||t.a<best.a)best=t;}
    if(best&&best.a-s.b<=maxGap&&best.a-s.b>1)out.push({vertical:s.vertical,pos:(s.pos+best.pos)/2,a:s.b-1,b:best.a+1});}
  return out;
}
// Rows of parallel bars are not "drawn over" a wall: along the bars they never join wall parts.
function coverInk(classes,w,h,opts){
  const V=classes.slice(),H=classes.slice();
  for(let c=1;c<INK.length;c++){const mask=new Uint8Array(w*h);let n=0;for(let i=0;i<mask.length;i++)if((classes[i]&15)===c){mask[i]=1;n++;}if(n<300)continue;
    const lines=strokes(mask,w,h,opts),v=new Set(lines.filter(l=>l.vertical).map(l=>Math.round(l.pos))).size,k=new Set(lines.filter(l=>!l.vertical).map(l=>Math.round(l.pos))).size;
    const drop=v>=8&&v>=2*k?V:k>=8&&k>=2*v?H:null;if(drop)for(let i=0;i<mask.length;i++)if(mask[i])drop[i]=0;}
  return {V,H};
}
export function layersFromInk(classes,w,h){
  const size=Math.max(w,h),minLen=Math.max(14,Math.round(size*.016)),gap=Math.max(5,Math.round(size*.017)),layers=[],over=coverInk(classes,w,h,{minLen,gap});
  for(let c=1;c<=INK.length;c++){const all=c===INK.length,mask=new Uint8Array(w*h);let n=0;for(let i=0;i<mask.length;i++)if(all?classes[i]&DARK:(classes[i]&15)===c){mask[i]=1;n++;}if(n<size*.1)continue;
    layers.push(makeLayer(all?'Nét tối':INK[c],mask,w,h,{minLen,gap,over}));
    if(c===1||c===2||all){const thick=opened(mask,w,h,1);let m=0;for(const v of thick)m+=v;if(m>size*.3&&m<n*.85)layers.push(makeLayer((all?'Nét tối':INK[c])+' dày',thick,w,h,{minLen,gap,over}));}
  }
  const kept=layers.filter(l=>l.lines.length);kept.over=over;return kept;
}
function opened(mask,w,h,r){const er=new Uint8Array(w*h),out=new Uint8Array(w*h);for(let y=r;y<h-r;y++)for(let x=r;x<w-r;x++){let ok=1;for(let dy=-r;ok&&dy<=r;dy++)for(let dx=-r;dx<=r;dx++)if(!mask[(y+dy)*w+x+dx]){ok=0;break;}if(ok)er[y*w+x]=1;}
  for(let y=r;y<h-r;y++)for(let x=r;x<w-r;x++)if(er[y*w+x])for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++)out[(y+dy)*w+x+dx]=1;return out;}
// A line drawn over by others elsewhere may also be hidden up to its ends: find how far ink goes on.
function hiddenEnds(lines,over,w,h,gap){
  for(const s of lines){if(s.share>.6)continue;const ink=s.vertical?over.V:over.H,p=Math.round(s.pos-.5),n=s.vertical?h:w,at=t=>ink[s.vertical?t*w+p:p*w+t];
    const run=(t,d)=>{let last=t,seen=0,count=0;for(let k=t+d;k>=0&&k<n&&Math.abs(k-last)<=gap;k+=d){count++;if(at(k)){last=k;seen++;}}return count&&seen>=Math.abs(last-t)*.7?last:t;};
    s.reachA=run(s.a,-1);s.reachB=run(s.b-1,1)+1;}
}
function makeLayer(name,mask,w,h,{minLen,gap,over}){const lines=strokes(mask,w,h,{minLen,gap,over});hiddenEnds(lines,over,w,h,gap);const solid=largeParts(mask,w,h,minLen*2);for(const s of lines)paint(solid,w,h,s);return {name,mask:solid,lines};}
// Vector drawings (DXF, PDF from CAD): draw each layer on a grid, keep exact lines for refitting.
export function layersFromSegments(segments,w,h){
  const size=Math.max(w,h),minLen=Math.max(8,Math.round(size*.008)),groups=new Map();for(const s of segments){if(!groups.has(s.layer))groups.set(s.layer,[]);groups.get(s.layer).push(s);}
  return [...groups].map(([name,list])=>{const mask=new Uint8Array(w*h);for(const {a,b} of list){const n=Math.ceil(Math.max(Math.abs(a.x-b.x),Math.abs(a.y-b.y)))||1;for(let i=0;i<=n;i++){const x=Math.floor(a.x+(b.x-a.x)*i/n),y=Math.floor(a.y+(b.y-a.y)*i/n);if(x>=0&&y>=0&&x<w&&y<h)mask[y*w+x]=1;}}
    return {name,mask,lines:strokes(mask,w,h,{minLen,gap:2})};});
}
function shrink(mask,w,h,f){const W=Math.ceil(w/f),H=Math.ceil(h/f),out=new Uint8Array(W*H);for(let y=0;y<h;y++){const Y=Math.floor(y/f)*W;for(let x=0,i=y*w;x<w;x++,i++)if(mask[i])out[Y+Math.floor(x/f)]=1;}return out;}
function flood(wall,w,h,sx,sy){
  let seed=-1;for(let r=0;r<=14&&seed<0;r++)for(let dy=-r;dy<=r&&seed<0;dy++)for(let dx=-r;dx<=r;dx++){if(Math.max(Math.abs(dx),Math.abs(dy))!==r)continue;const x=sx+dx,y=sy+dy;if(x>=0&&y>=0&&x<w&&y<h&&!wall[y*w+x]){seed=y*w+x;break;}}
  if(seed<0)return null;const out=new Uint8Array(w*h),q=new Int32Array(w*h);let a=0,b=1,leak=false,sum=0;q[0]=seed;out[seed]=1;
  while(a<b){const i=q[a++],x=i%w,y=(i-x)/w;sum=(sum*31+i)|0;if(x===0||y===0||x===w-1||y===h-1){leak=true;break;}
    for(const j of [i-1,i+1,i-w,i+w])if(!wall[j]&&!out[j]){out[j]=1;q[b++]=j;}}
  return leak?null:{region:out,count:b,sum};
}
// Separable square closing: fills door leaves, text and thin lines standing inside the room.
function closed(mask,w,h,r){
  const pass=(src,vertical,value)=>{const out=new Uint8Array(w*h),n=vertical?h:w,m=vertical?w:h,st=vertical?w:1;for(let k=0;k<m;k++){const base=vertical?k:k*w;let until=-1;
    for(let t=-r;t<n;t++){const ahead=t+r;if(ahead<n&&ahead>=0&&src[base+ahead*st]===value)until=ahead+r;if(t>=0)out[base+t*st]=t<=until?value:1-value;}}return out;};
  let m=pass(pass(mask,false,1),true,1);m=pass(pass(m,false,0),true,0);for(let i=0;i<m.length;i++)if(mask[i])m[i]=1;return m;
}
function fillHoles(region,w,h){const out=new Uint8Array(w*h).fill(1),q=[0];if(region[0])return region;out[0]=0;while(q.length){const i=q.pop(),x=i%w,y=(i-x)/w;if(x>0&&!region[i-1]&&out[i-1]){out[i-1]=0;q.push(i-1);}if(x<w-1&&!region[i+1]&&out[i+1]){out[i+1]=0;q.push(i+1);}if(y>0&&!region[i-w]&&out[i-w]){out[i-w]=0;q.push(i-w);}if(y<h-1&&!region[i+w]&&out[i+w]){out[i+w]=0;q.push(i+w);}}return out;}
function contour(region,w,h){
  // Walk pixel edges with the room on the right-hand side; start at the topmost-leftmost pixel.
  let s=0;while(s<region.length&&!region[s])s++;const at=(x,y)=>x>=0&&y>=0&&x<w&&y<h&&region[y*w+x]===1;
  let x=s%w,y=(s-s%w)/w,d=0;const sx=x,sy=y,pts=[{x,y}],D=[[1,0],[0,1],[-1,0],[0,-1]];let guard=0;
  do{x+=D[d][0];y+=D[d][1];const right=[[at(x,y)],[at(x-1,y)],[at(x-1,y-1)],[at(x,y-1)]],left=[[at(x,y-1)],[at(x,y)],[at(x-1,y)],[at(x-1,y-1)]];let nd=d;
    if(left[d][0])nd=(d+3)%4;else if(!right[d][0])nd=(d+1)%4;if(nd!==d){pts.push({x,y});d=nd;}}while((x!==sx||y!==sy)&&guard++<w*h*2);
  if(pts.length>1&&pts.at(-1).x===sx&&pts.at(-1).y===sy)pts.pop();return pts;
}
const gapTo=(p,a,b)=>{const dx=b.x-a.x,dy=b.y-a.y,l=dx*dx+dy*dy,t=l?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/l)):0;return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);};
export function simplify(points,eps){
  if(points.length<5)return points;let i0=0,i1=0;points.forEach((p,i)=>{if(p.x+p.y<points[i0].x+points[i0].y)i0=i;if(p.x+p.y>points[i1].x+points[i1].y)i1=i;});
  const part=(a,b)=>{const list=[];for(let i=a;;i=(i+1)%points.length){list.push(points[i]);if(i===b)break;}return list;};
  const dp=list=>{let k=0,m=0;for(let i=1;i<list.length-1;i++){const d=gapTo(list[i],list[0],list.at(-1));if(d>m){m=d;k=i;}}return m>eps?[...dp(list.slice(0,k+1)).slice(0,-1),...dp(list.slice(k))]:[list[0],list.at(-1)];};
  return [...dp(part(i0,i1)).slice(0,-1),...dp(part(i1,i0)).slice(0,-1)];
}
const cross=(a,b,c,d)=>{const x=b.x-a.x,y=b.y-a.y,u=d.x-c.x,v=d.y-c.y,k=x*v-y*u;if(Math.abs(k)<1e-9)return null;const t=((c.x-a.x)*v-(c.y-a.y)*u)/k;return {x:a.x+t*x,y:a.y+t*y};};
// Move each side onto the drawn wall line next to it, then rebuild the corners.
export function refit(points,lines,exact,reach){
  const n=points.length,sides=points.map((a,i)=>{const b=points[(i+1)%n],len=Math.hypot(b.x-a.x,b.y-a.y),dx=Math.abs(b.x-a.x),dy=Math.abs(b.y-a.y),tilt=Math.min(dx,dy)/(Math.max(dx,dy)||1),axis=tilt<.035||Math.min(dx,dy)<1.6?(dx>=dy?'H':'V'):null;
    if(exact){let best=null;for(const s of exact){const l=Math.hypot(s.b.x-s.a.x,s.b.y-s.a.y);if(l<1e-9)continue;const cosine=Math.abs(((b.x-a.x)*(s.b.x-s.a.x)+(b.y-a.y)*(s.b.y-s.a.y))/(len*l));if(cosine<(len<12?.94:.995))continue;
        const ux=(s.b.x-s.a.x)/l,uy=(s.b.y-s.a.y)/l,off=p=>Math.abs((p.x-s.a.x)*uy-(p.y-s.a.y)*ux),d=Math.max(off(a),off(b));if(d>reach)continue;const ta=(a.x-s.a.x)*ux+(a.y-s.a.y)*uy,tb=(b.x-s.a.x)*ux+(b.y-s.a.y)*uy,over=Math.min(Math.max(ta,tb),l)-Math.max(Math.min(ta,tb),0);if(over<Math.min(len,l)*.3)continue;
        const score=d-over/len;if(!best||score<best.score)best={score,s};}if(best)return {a:best.s.a,b:best.s.b};}
    if(axis){const vertical=axis==='V',mean=vertical?(a.x+b.x)/2:(a.y+b.y)/2,lo=vertical?Math.min(a.y,b.y):Math.min(a.x,b.x),hi=vertical?Math.max(a.y,b.y):Math.max(a.x,b.x);let pos=mean,best=reach;
      for(const s of lines){if(s.vertical!==vertical)continue;const faces=s.thick>3?[s.pos-s.thick/2,s.pos+s.thick/2]:[s.pos],at=faces.reduce((x,y)=>Math.abs(x-mean)<Math.abs(y-mean)?x:y),d=Math.abs(at-mean);if(d<best&&Math.min(hi,s.b)-Math.max(lo,s.a)>Math.min(hi-lo,s.b-s.a)*.3){best=d;pos=at;}}
      return vertical?{a:{x:pos,y:a.y},b:{x:pos,y:b.y}}:{a:{x:a.x,y:pos},b:{x:b.x,y:pos}};}
    return {a,b};});
  const out=sides.map((s,i)=>{const p=sides[(i+n-1)%n],q=cross(p.a,p.b,s.a,s.b);return q&&Math.hypot(q.x-points[i].x,q.y-points[i].y)<reach*4?q:points[i];});
  return cleanup(out,.35);
}
export function cleanup(points,eps){
  let out=points.map(p=>({...p}));for(let again=true;again&&out.length>3;){again=false;for(let i=0;i<out.length;i++){const a=out[(i+out.length-1)%out.length],b=out[i],c=out[(i+1)%out.length];
    if(Math.hypot(b.x-a.x,b.y-a.y)<eps||gapTo(b,a,c)<eps*.5){out.splice(i,1);again=true;break;}}}
  return out;
}
export const area=p=>Math.abs(p.reduce((n,a,i)=>{const b=p[(i+1)%p.length];return n+a.x*b.y-b.x*a.y;},0)/2);
// Share of the outline that looks like a wall face: a thick stroke, or a second parallel
// line of the same layer just outside. Dimension, axis and frame lines have neither.
function wallShare(points,layers,size){
  let total=0,wall=0;const n=points.length;let signed=0;points.forEach((p,i)=>{const q=points[(i+1)%n];signed+=p.x*q.y-q.x*p.y;});
  points.forEach((p,i)=>{const q=points[(i+1)%n],len=Math.hypot(q.x-p.x,q.y-p.y);total+=len;const V=Math.abs(q.x-p.x)<1,H=Math.abs(q.y-p.y)<1;if(!V&&!H)return;
    const pos=V?p.x:p.y,lo=V?Math.min(p.y,q.y):Math.min(p.x,q.x),hi=lo+len,out=(V?Math.sign(q.y-p.y):-Math.sign(q.x-p.x))*Math.sign(signed);let best=0;
    for(const l of layers){const own=l.lines.filter(t=>t.vertical===V&&Math.abs(t.pos-pos)<3);if(!own.length)continue;
      const cover=list=>{const c=list.map(t=>[Math.max(lo,t.a),Math.min(hi,t.b)]).filter(([x,y])=>y>x).sort((x,y)=>x[0]-y[0]);let sum=0,end=lo;for(const [x,y] of c){if(y>end){sum+=y-Math.max(x,end);end=y;}}return sum;};
      if(own.some(t=>t.thick>=size*.005))best=Math.max(best,cover(own));
      const beside=l.lines.filter(t=>t.vertical===V&&Math.abs(t.pos-pos)<size*.16&&Math.min(hi,t.b)-Math.max(lo,t.a)>len*.4);
      if(beside.length<=7)best=Math.max(best,cover(l.lines.filter(t=>t.vertical===V&&(t.pos-pos)*out>size*.004&&(t.pos-pos)*out<size*.05)));}
    wall+=Math.min(best,len);});
  return wall/(total||1);
}
// Extend half-hidden lines to the wall line they run into, as CAD's EXTEND would.
function extensions(lines,others,gap){
  const out=[];for(const s of lines){if(s.reachA===undefined)continue;const stops=others.filter(t=>t.vertical!==s.vertical&&t.a-gap<=s.pos&&t.b+gap>=s.pos).map(t=>t.pos);
    const left=Math.max(...stops.filter(p=>p<s.a+1&&p>=s.reachA-gap),-1),right=Math.min(...stops.filter(p=>p>s.b-1&&p<=s.reachB+gap),Infinity);
    if(left>=0)out.push({vertical:s.vertical,pos:s.pos,a:Math.floor(left),b:s.a+1});if(right<Infinity)out.push({vertical:s.vertical,pos:s.pos,a:s.b-1,b:Math.ceil(right)});}
  return out;
}
// Short returns around columns are often hidden under dimensions or hatching: from the end of a
// wall line, follow any ink square to it as far as the next parallel wall line.
function returns(lines,over,w,h,size){
  const out=[],near=Math.max(4,Math.round(size*.0065)),most=size*.05;
  for(const s of lines)for(const end of [s.a,s.b]){let best=null;
    if(lines.some(t=>t.vertical!==s.vertical&&Math.abs(t.pos-end)<=near&&t.a<=s.pos-3&&t.b>=s.pos-2||t.vertical!==s.vertical&&Math.abs(t.pos-end)<=near&&t.b>=s.pos+3&&t.a<=s.pos+2))continue;
    for(const t of lines){if(t===s||t.vertical!==s.vertical)continue;const d=Math.abs(t.pos-s.pos);if(d<size*.006||d>most||t.a-near>end||t.b+near<end)continue;
      const from=Math.round(Math.min(s.pos,t.pos)),to=Math.round(Math.max(s.pos,t.pos));
      for(let k=-near;k<=near;k++){const r=Math.round(end)+k;if(r<0||r>=(s.vertical?h:w))continue;let ink=0,dark=0;for(let i=from;i<to;i++){const v=(s.vertical?over.H:over.V)[s.vertical?r*w+i:i*w+r];if(v)ink++;if(v&DARK)dark++;}
        if(ink<(to-from)*.9)continue;const score=dark/(to-from)*20-Math.abs(k)-d*.05;if(!best||score>best.score)best={score,r,from,to};}}
    if(best)out.push({vertical:!s.vertical,pos:best.r+.5,a:best.from,b:best.to+1},{vertical:s.vertical,pos:s.pos,a:Math.min(best.r,Math.floor(end)),b:Math.max(best.r,Math.ceil(end))+1});}
  return out;
}
export function detectOutline({layers,w,h,seed,exact=null,limit=4}){
  const size=Math.max(w,h),reach=l=>l.lines.reduce((n,s)=>n+s.b-s.a,0),use=[...layers].sort((a,b)=>reach(b)-reach(a)).slice(0,9);
  const f=Math.max(1,size/480),W=Math.ceil(w/f),H=Math.ceil(h/f),small=use.map(l=>shrink(l.mask,w,h,f));
  const doors=use.map(l=>bridges(l.lines,size*.26)),smallDoors=doors.map(d=>{const m=new Uint8Array(w*h);for(const s of d)paint(m,w,h,s);return shrink(m,w,h,f);});
  const sx=Math.max(0,Math.min(W-1,Math.floor(seed.x/f))),sy=Math.max(0,Math.min(H-1,Math.floor(seed.y/f))),slit=Math.max(2,Math.round(size*.0055/f)),found=new Map();
  const half=use.map(l=>l.lines.filter(s=>s.reachA!==undefined&&s.b-s.a>size*.1)),join=Math.max(5,size*.017);
  const over=layers.over,joined=set=>{const all=use.flatMap((l,k)=>set>>k&1?l.lines:[]),out=half.flatMap((l,k)=>set>>k&1?extensions(l,all,join):[]);return over&&all.length<200?[...out,...returns(all,over,w,h,size)]:out;};
  const paintSmall=(m,s)=>{const p=Math.floor((s.pos-.5)/f);for(let t=Math.floor(s.a/f);t<=Math.floor((s.b-1)/f);t++)if(t>=0&&t<(s.vertical?H:W)&&p>=0&&p<(s.vertical?W:H))m[s.vertical?t*W+p:p*W+t]=1;};
  for(let set=1;set<1<<use.length;set++)for(const door of [false,true]){
    if(door&&!use.some((_,k)=>set>>k&1&&doors[k].length))continue;
    const bits=set.toString(2).replaceAll('0','').length;if(bits>5)continue;
    const wall=new Uint8Array(W*H);for(let k=0;k<use.length;k++){if(!(set>>k&1))continue;const m=small[k],d=door?smallDoors[k]:null;for(let i=0;i<wall.length;i++)if(m[i]||d&&d[i])wall[i]=1;}
    for(const s of joined(set))paintSmall(wall,s);
    const hit=flood(wall,W,H,sx,sy);if(!hit||hit.count<W*H*.003)continue;
    const key=hit.count+':'+hit.sum,old=found.get(key);if(old){if(bits+door*.5<old.cost){old.set=set;old.door=door;old.cost=bits+door*.5;}continue;}
    const room=fillHoles(closed(hit.region,W,H,slit),W,H);let inside=0,x0=W,x1=0,y0=H,y1=0,edge=0;
    for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++){const i=y*W+x;if(!room[i])continue;inside++;if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;if(!room[i-1]||!room[i+1])edge++;if(!room[i-W]||!room[i+W])edge++;}
    const clutter=(inside-hit.count)/inside;found.set(key,{set,door,cost:bits+door*.5,inside,box:[x0,x1,y0,y1],base:Math.pow(inside/(W*H),.35)*(1-Math.min(.9,clutter*4))*Math.min(1,2*(x1-x0+y1-y0+2)/edge*1.15)});
  }
  const picked=[];for(const c of [...found.values()].sort((a,b)=>b.base-a.base)){if(picked.some(p=>Math.abs(p.inside-c.inside)<p.inside*.003&&p.box.every((v,i)=>Math.abs(v-c.box[i])<=1)))continue;picked.push(c);if(picked.length>=18)break;}
  const r=Math.max(3,Math.round(size*.0055)),out=[];
  for(const c of picked){
    const chosen=use.filter((_,k)=>c.set>>k&1),wall=new Uint8Array(w*h);use.forEach((l,k)=>{if(!(c.set>>k&1))return;const m=l.mask;for(let i=0;i<wall.length;i++)if(m[i])wall[i]=1;if(c.door)for(const s of doors[k])paint(wall,w,h,s);});for(const s of joined(c.set))paint(wall,w,h,s);
    const hit=flood(wall,w,h,Math.round(seed.x),Math.round(seed.y));if(!hit)continue;
    const raw=simplify(contour(fillHoles(closed(hit.region,w,h,r),w,h),w,h),1.6),names=chosen.map(l=>l.name);
    const points=refit(raw,[...chosen.flatMap(l=>l.lines),...joined(c.set)],exact?.filter(s=>names.includes(s.layer)),Math.max(5,size*.004));if(points.length<3||points.length>400)continue;
    const wallness=wallShare(points,chosen,size),score=c.base*(.32+.68*wallness)*(1-Math.min(.5,Math.max(0,points.length-12)*.012))-c.cost*.006;
    const same=out.findIndex(o=>Math.abs(area(o.points)-area(points))<area(points)*.002&&o.points.length===points.length);
    if(same>=0){if(out[same].score<score)out[same]={points,layers:names,door:c.door,score,wallness};continue;}
    out.push({points,layers:names,door:c.door,score,wallness});
  }
  // A weak best match means the drawing is too blurred or open here: offer nothing rather than a guess.
  out.sort((a,b)=>b.score-a.score);return out.length&&out[0].score>=.17?out.filter(o=>o.score>=.12).slice(0,limit):[];
}
// Bars run the way most repeated parallel lines run inside the room.
export function barDirection(points,layers){
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y),box=[Math.min(...xs),Math.max(...xs),Math.min(...ys),Math.max(...ys)],count=vertical=>{const at=[];for(const l of layers)for(const s of l.lines){if(s.vertical!==vertical)continue;const [p0,p1,t0,t1]=vertical?box:[box[2],box[3],box[0],box[1]];if(s.pos<=p0+3||s.pos>=p1-3)continue;if(Math.min(s.b,t1)-Math.max(s.a,t0)>(t1-t0)*.3)at.push(s.pos);}at.sort((a,b)=>a-b);return at.filter((v,i)=>!i||v-at[i-1]>2).length;};
  const v=count(true),h=count(false);if(Math.max(v,h)<6||Math.max(v,h)<1.8*Math.min(v,h))return null;return v>h?'90':'0';
}

import {distance,polygonError} from './CadGeometry.js';
// ASCII DXF -> plan entities in metres, Y down. Real drawings keep walls, columns and doors in
// blocks, draw curved walls with arcs/bulges and mirror blocks (extrusion 0,0,-1), so all of that
// is expanded here; only true 3D objects are left out, with a warning.
const UNITS={1:'in',2:'ft',4:'mm',5:'cm',6:'m'},SCALE={mm:.001,cm:.01,m:1,in:.0254,ft:.3048};
export const MAX_VERTICES=400000;
const OCS=new Set(['LWPOLYLINE','CIRCLE','ARC','INSERT','SOLID','TRACE','TEXT','MTEXT','HATCH']);
const mul=(m,n)=>[m[0]*n[0]+m[2]*n[1],m[1]*n[0]+m[3]*n[1],m[0]*n[2]+m[2]*n[3],m[1]*n[2]+m[3]*n[3],m[0]*n[4]+m[2]*n[5]+m[4],m[1]*n[4]+m[3]*n[5]+m[5]];
const apply=(m,x,y)=>({x:m[0]*x+m[2]*y+m[4],y:m[1]*x+m[3]*y+m[5]});
const ID=[1,0,0,1,0,0];
// Points along an arc, close enough that a chord is never more than ~3 mm off at any drawing scale.
function arcPoints(cx,cy,r,a0,a1,unit){
  let sweep=a1-a0;while(sweep<=0)sweep+=Math.PI*2;const tol=.003/unit,step=r>tol?Math.min(Math.PI/12,2*Math.acos(Math.max(-1,1-tol/r))):Math.PI/2,n=Math.max(2,Math.min(128,Math.ceil(sweep/step)));
  return Array.from({length:n+1},(_,i)=>{const t=a0+sweep*i/n;return [cx+r*Math.cos(t),cy+r*Math.sin(t)];});
}
// A bulge is tan(angle/4) of the arc from p to q, positive counter-clockwise.
function bulgePoints(p,q,b,unit){
  const d=Math.hypot(q[0]-p[0],q[1]-p[1]);if(d<1e-12)return [q];const ang=4*Math.atan(b),r=d*(1+b*b)/(4*Math.abs(b)),s=(1-b*b)/(4*b)*d;
  const cx=(p[0]+q[0])/2-s*(q[1]-p[1])/d,cy=(p[1]+q[1])/2+s*(q[0]-p[0])/d,a0=Math.atan2(p[1]-cy,p[0]-cx),a1=a0+ang;
  const pts=ang>0?arcPoints(cx,cy,r,a0,a1,unit):arcPoints(cx,cy,r,a1,a0,unit).reverse();pts[pts.length-1]=q;return pts.slice(1);
}
function pairsOf(text){
  if(text.startsWith('AutoCAD Binary DXF'))throw Error('DXF nhị phân chưa đọc được: lưu lại dạng DXF ASCII');
  const lines=text.replace(/\r/g,'').split('\n'),codes=new Int16Array(lines.length>>1),values=new Array(lines.length>>1);
  for(let i=0,k=0;i+1<lines.length;i+=2,k++){const code=Number(lines[i].trim());if(!Number.isInteger(code)){if(!lines[i].trim()&&i>=lines.length-3){codes[k]=0;values[k]='EOF';continue;}throw Error('DXF ASCII có mã nhóm không hợp lệ');}codes[k]=code;values[k]=lines[i+1].trim();}
  return {codes,values,n:lines.length>>1};
}
export function readDXF(text,fallbackUnit='mm'){
  const {codes,values,n}=pairsOf(text);let unit=null;const layerInfo=new Map(),blocks=new Map(),model=[];
  // Group the file into records: one entity (or table row) and its group codes.
  let section=null,block=null;
  for(let i=0;i<n;i++){
    if(codes[i]!==0)continue;const type=values[i];
    if(type==='SECTION'){section=values[i+1];continue;}if(type==='ENDSEC'){section=null;continue;}
    const r={type,pairs:[]};while(i+1<n&&codes[i+1]!==0){i++;r.pairs.push([codes[i],values[i]]);}
    if(section==='HEADER')continue;
    if(section==='TABLES'&&type==='LAYER'){const g=c=>r.pairs.find(p=>p[0]===c)?.[1];layerInfo.set(g(2)??'0',{off:Number(g(62)??7)<0,frozen:(Number(g(70)??0)&1)===1});}
    else if(section==='BLOCKS'){if(type==='BLOCK'){const g=c=>r.pairs.find(p=>p[0]===c)?.[1];block={name:g(2)??'',base:[Number(g(10)??0),Number(g(20)??0)],flags:Number(g(70)??0),records:[]};blocks.set(block.name,block);}else if(type==='ENDBLK')block=null;else if(block)block.records.push(r);}
    else if(section==='ENTITIES')model.push(r);
  }
  // Old-style POLYLINE + VERTEX... + SEQEND becomes one LWPOLYLINE record (3D ones are flattened onto the plan).
  const meshes=[];const normalize=list=>{const out=[];for(let k=0;k<list.length;k++){const r=list[k];if(r.type!=='POLYLINE'){if(r.type!=='VERTEX'&&r.type!=='SEQEND')out.push(r);continue;}
      const flags=Number(r.pairs.find(p=>p[0]===70)?.[1]??0),pts=[];while(list[k+1]?.type==='VERTEX'){const v=list[++k],g=c=>v.pairs.find(p=>p[0]===c)?.[1];if(Number(g(70)??0)&16)continue;pts.push([[10,g(10)??'0'],[20,g(20)??'0'],[42,g(42)??'0']]);}if(list[k+1]?.type==='SEQEND')k++;
      if(flags&(16|64)){meshes.push(1);continue;}out.push({type:'LWPOLYLINE',pairs:[...r.pairs.filter(p=>![10,20,30,70].includes(p[0])&&!(flags&8&&[210,220,230].includes(p[0]))),[70,String(flags&1)],...pts.flat()]});}return out;};
  model.splice(0,model.length,...normalize(model));for(const b of blocks.values())b.records=normalize(b.records);
  for(let i=0;i<n-1;i++)if(codes[i]===9&&values[i]==='$INSUNITS'){unit=UNITS[Number(values[i+1])]||null;break;}
  const scale=SCALE[unit||fallbackUnit];if(!scale)throw Error('Chưa có đơn vị DXF');
  if(!model.length)throw Error('Không có đối tượng trong ENTITIES của DXF');
  const entities=[],warnings=new Map(),warn=t=>warnings.set(t,(warnings.get(t)||0)+1);if(meshes.length)warnings.set('Bỏ lưới/mặt 3D (POLYLINE mesh)',meshes.length);let vertices=0,full=false;
  const W=[scale,0,0,-scale,0,0];// drawing units, Y up -> metres, Y down
  const fin=p=>{if(!Number.isFinite(p.x)||!Number.isFinite(p.y))throw Error('Tọa độ DXF không hữu hạn');p.x+=0;p.y+=0;return p;};
  const push=e=>{const k=e.points?.length||1;if(vertices+k>MAX_VERTICES){full=true;return;}vertices+=k;entities.push(e);};
  const num=v=>{const x=Number(v);if(!Number.isFinite(x))throw Error('Tọa độ DXF không hữu hạn');return x;};
  function emit(r,m,layer,id,depth,trail){
    if(full)return;const all=r.pairs,get=(c,d=0)=>{for(const p of all)if(p[0]===c)return p[1];return d;};
    if(Number(get(67))===1)return;// paper space: title block, viewports
    let own=String(get(8,'0'));if(own==='0'&&layer)own=layer;const L=layerInfo.get(own);if(L?.frozen)return;
    const t=r.type;if(OCS.has(t)){const nx=Number(get(210)),ny=Number(get(220)),nz=Number(get(230,1));if(Math.abs(nx)>1e-6||Math.abs(ny)>1e-6){warn(`Bỏ ${t} nằm nghiêng trong không gian 3D`);return;}if(nz<0)m=mul(m,[-1,0,0,1,0,0]);}
    // u: metres per drawing unit here, so curves are split finely enough at any block scale.
    const P=(x,y)=>fin(apply(m,num(x),num(y))),u=Math.max(1e-12,Math.sqrt(Math.abs(m[0]*m[3]-m[1]*m[2])));
    const poly=(pts,closed,arcs,key=id)=>{if(pts.length>closed+1){const e={type:'polyline',layer:own,id:key,points:pts.map(([x,y])=>P(x,y)),closed};if(arcs?.length)e.arcs=arcs;if(closed&&e.points.length>2&&distance(e.points[0],e.points.at(-1))<1e-9)e.points.pop();push(e);}};
    if(t==='LINE'){const a=P(get(10),get(20)),b=P(get(11),get(21));if(distance(a,b)>1e-9)push({type:'line',layer:own,id,points:[a,b],closed:false});}
    else if(t==='CIRCLE'||t==='ARC'){const cx=num(get(10)),cy=num(get(20)),r0=num(get(40));if(!(r0>0))throw Error('Bán kính DXF không hợp lệ');
      if(t==='CIRCLE'&&Math.abs(Math.abs(m[0]*m[3]-m[1]*m[2])-scale*scale)<1e-9*scale*scale&&Math.abs(m[0]*m[0]+m[1]*m[1]-scale*scale)<1e-9*scale*scale){push({type:'circle',layer:own,id,center:P(cx,cy),radius:r0*scale});return;}
      const pts=t==='CIRCLE'?arcPoints(cx,cy,r0,0,Math.PI*2,u).slice(0,-1):arcPoints(cx,cy,r0,num(get(50))*Math.PI/180,num(get(51))*Math.PI/180,u);
      const e={type:'polyline',layer:own,id,points:pts.map(([x,y])=>P(x,y)),closed:t==='CIRCLE',curve:true};push(e);}
    else if(t==='ELLIPSE'){const cx=num(get(10)),cy=num(get(20)),mx=num(get(11)),my=num(get(21)),k=num(get(40,1)),a0=num(get(41)),a1=num(get(42,Math.PI*2)),R=Math.hypot(mx,my);if(!(R>0))return;
      let sweep=a1-a0;while(sweep<=0)sweep+=Math.PI*2;const steps=Math.max(8,Math.min(128,Math.ceil(sweep/(Math.PI/24)))),pts=[];for(let i=0;i<=steps;i++){const a=a0+sweep*i/steps,c=Math.cos(a),s=Math.sin(a)*k;pts.push([cx+mx*c-my*s,cy+my*c+mx*s]);}
      const closed=sweep>=Math.PI*2-1e-9;if(closed)pts.pop();push({type:'polyline',layer:own,id,points:pts.map(([x,y])=>P(x,y)),closed,curve:true});}
    else if(t==='LWPOLYLINE'){const pts=[],bulges=[];let x=null;for(const [c,v] of all){if(c===10){x=v;bulges.push(0);}else if(c===20&&x!==null){pts.push([num(x),num(v)]);x=null;}else if(c===42&&bulges.length)bulges[bulges.length-1]=Number(v)||0;}
      bend(pts,bulges,(Number(get(70))&1)===1,id);}
    else if(t==='SOLID'||t==='TRACE'||t==='3DFACE'){const q=[[get(10),get(20)],[get(11),get(21)],t==='3DFACE'?[get(12),get(22)]:[get(13,get(12)),get(23,get(22))],t==='3DFACE'?[get(13,get(12)),get(23,get(22))]:[get(12),get(22)]].map(([x,y])=>[num(x),num(y)]);
      const pts=q.filter((p,i)=>!i||Math.hypot(p[0]-q[i-1][0],p[1]-q[i-1][1])>1e-12);if(pts.length>2&&Math.hypot(pts[0][0]-pts.at(-1)[0],pts[0][1]-pts.at(-1)[1])<1e-12)pts.pop();poly(pts,true);}
    else if(t==='TEXT'||t==='MTEXT'){const s=all.filter(p=>p[0]===1||p[0]===3).map(p=>p[1]).join('').replace(/\\P/g,' ').replace(/\\[A-Za-z][^;]*;/g,'').replace(/[{}]/g,'').slice(0,500);if(s)push({type:'text',layer:own,id,at:P(get(10),get(20)),text:s});}
    else if(t==='HATCH')hatch(all);
    else if(t==='SPLINE'){const fit=[],ctl=[];let x=null,y=null;for(const [c,v] of all){if(c===10)x=v;else if(c===20&&x!==null){ctl.push([num(x),num(v)]);x=null;}else if(c===11)y=v;else if(c===21&&y!==null){fit.push([num(y),num(v)]);y=null;}}
      const pts=fit.length>=2?fit:ctl;if(pts.length>=2){const e={type:'polyline',layer:own,id,points:pts.map(([a,b])=>P(a,b)),closed:(Number(get(70))&1)===1,curve:true};push(e);}}
    else if(t==='INSERT'){const name=get(2,''),b=blocks.get(name);if(!b){warn(`Block "${name}" không có trong file`);return;}if(b.flags&4){warn(`Block tham chiếu XREF "${name}" chưa bind vào bản vẽ`);return;}
      if(depth>=12||trail.includes(name)){warn('Block lồng nhau quá sâu');return;}
      const ix=num(get(10)),iy=num(get(20)),sx=num(get(41,1)),sy=num(get(42,get(41,1))),rot=num(get(50))*Math.PI/180,cols=Math.max(1,Math.min(200,Number(get(70,1))||1)),rows=Math.max(1,Math.min(200,Number(get(71,1))||1)),dc=num(get(44)),dr=num(get(45)),c=Math.cos(rot),s=Math.sin(rot);
      for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){const local=mul([c,s,-s,c,ix,iy],mul([1,0,0,1,col*dc,row*dr],[sx,0,0,sy,-sx*b.base[0],-sy*b.base[1]]));const mm=mul(m,local);
        for(let k=0;k<b.records.length;k++)emit(b.records[k],mm,own,id+'/'+k,depth+1,[...trail,name]);}}
    else if(!['ATTRIB','ATTDEF','DIMENSION','LEADER','MLEADER','VIEWPORT','POINT','IMAGE','WIPEOUT','OLE2FRAME','XLINE','RAY'].includes(t))warn(`Chưa nhập ${t}`);
    // Straight runs plus arcs from bulges; arcs lists the segment indices that are curved.
    function bend(pts,bulges,closed,key){if(!pts.length)return;const out=[pts[0]],arcs=[],nseg=closed?pts.length:pts.length-1;
      for(let i=0;i<nseg;i++){const p=pts[i],q=pts[(i+1)%pts.length],b=bulges[i]||0;if(Math.abs(b)<1e-9){out.push(q);continue;}for(const pt of bulgePoints(p,q,b,u)){arcs.push(out.length-1);out.push(pt);}}
      if(closed)out.pop();const keep=out.map((p,i)=>!i||Math.hypot(p[0]-out[i-1][0],p[1]-out[i-1][1])>1e-12);const index=[];let k=-1;keep.forEach((v,i)=>{if(v)k++;index[i]=k;});
      poly(out.filter((_,i)=>keep[i]),closed,arcs.map(i=>index[i+1]-1).filter(i=>i>=0),key);}
    // Hatch boundaries: a floor or ceiling hatch often traces the room exactly.
    function hatch(list){let i=list.findIndex(p=>p[0]===91);if(i<0)return;const count=Number(list[i][1]);i++;
      const next=c=>{while(i<list.length&&list[i][0]!==c)i++;return i<list.length?list[i++][1]:null;};
      for(let path=0;path<count&&i<list.length;path++){const flags=Number(next(92)),key=id+'/h'+path;
        if(flags&2){const hasB=Number(next(72));next(73);const nv=Number(next(93)),pts=[],bs=[];for(let v=0;v<nv;v++){pts.push([num(next(10)),num(next(20))]);bs.push(hasB&&list[i]?.[0]===42?Number(list[i++][1]):0);}bend(pts,bs,true,key);continue;}
        const ne=Number(next(93)),pts=[];let ok=true;
        for(let e=0;e<ne&&ok;e++){const et=Number(next(72));
          if(et===1){const a=[num(next(10)),num(next(20))],b=[num(next(11)),num(next(21))];if(!pts.length)pts.push(a);pts.push(b);}
          else if(et===2){const cx=num(next(10)),cy=num(next(20)),r=num(next(40)),a0=num(next(50))*Math.PI/180,a1=num(next(51))*Math.PI/180,ccw=Number(next(73));pts.push(...(ccw?arcPoints(cx,cy,r,a0,a1,u):arcPoints(cx,cy,r,-a1,-a0,u).reverse()));}
          else ok=false;}
        if(ok&&pts.length>2)bend(pts,[],true,key);else if(!ok)warn('Bỏ biên hatch có cạnh elip/spline');}}
  }
  for(let k=0;k<model.length;k++)emit(model[k],W,null,String(model[k].pairs.find(p=>p[0]===5)?.[1]??k+1),0,[]);
  const list=[...warnings].map(([t,c])=>c>1?`${t} (${c})`:t);
  if(full)list.unshift(`Bản vẽ quá lớn: chỉ nhập ${MAX_VERTICES.toLocaleString('vi-VN')} đỉnh đầu; hãy tách bản vẽ theo khu vực`);
  if(!unit)list.unshift(`DXF không khai báo đơn vị được hỗ trợ; đã dùng ${fallbackUnit} do người dùng chọn`);
  const pts=entities.flatMap(e=>e.points||[]);if(pts.length){let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;for(const p of pts){if(p.x<x0)x0=p.x;if(p.x>x1)x1=p.x;if(p.y<y0)y0=p.y;if(p.y>y1)y1=p.y;}const span=Math.max(x1-x0,y1-y0);
    if(span<1.5)list.push(`Cả bản vẽ chỉ rộng ${(span*1000).toFixed(0)} mm: kiểm tra đơn vị (có thể bản vẽ vẽ theo m)`);else if(span>5000)list.push(`Bản vẽ rộng ${(span/1000).toFixed(1)} km: kiểm tra đơn vị (có thể bản vẽ vẽ theo mm nhưng khai báo m)`);}
  const boundaries=[];for(const e of entities)if(e.closed&&e.points){const err=polygonError(e.points);if(!err)boundaries.push(e);}
  const layers=[...new Set(entities.map(e=>e.layer))],hidden=layers.filter(l=>layerInfo.get(l)?.off||/^defpoints$/i.test(l));
  return {entities,unit:unit||fallbackUnit,unitDetected:!!unit,layers,hidden,warnings:list,boundaries};
}

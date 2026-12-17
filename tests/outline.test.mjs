import test from 'node:test';
import assert from 'node:assert/strict';
import {inkClasses,layersFromInk,layersFromSegments,detectOutline,barDirection,area} from '../js/OutlineDetect.js';
import {matchScale,applyDimensions,readNumbers,setSideLength,moveSide,flattenSide} from '../js/OutlineScale.js';
import {pdfSegments} from '../js/PdfLines.js';
// Small synthetic plans; no customer drawing is stored in the repository.
const W=900,H=640;
function sheet(){const d=new Uint8ClampedArray(W*H*4).fill(255);const box=(x0,y0,x1,y1,[r,g,b])=>{for(let y=Math.round(y0);y<Math.round(y1);y++)for(let x=Math.round(x0);x<Math.round(x1);x++){const k=(y*W+x)*4;d[k]=r;d[k+1]=g;d[k+2]=b;}};
  return {d,box,line(x0,y0,x1,y1,c,t=2,dash=0){if(!dash)return box(Math.min(x0,x1)-t/2,Math.min(y0,y1)-t/2,Math.max(x0,x1)+t/2,Math.max(y0,y1)+t/2,c);const v=x0===x1;for(let s=v?y0:x0;s<(v?y1:x1);s+=dash*2)v?box(x0-t/2,s,x0+t/2,Math.min(y1,s+dash),c):box(s,y0-t/2,Math.min(x1,s+dash),y0+t/2,c);}};}
const K=[0,0,0],N=[0,0,120],G=[150,150,150],R=[230,120,120],C=[0,130,220];
const detect=(s,seed)=>{const ink=inkClasses(s.d,W,H),layers=layersFromInk(ink,W,H);return {layers,found:detectOutline({layers,w:W,h:H,seed})};};
const sizes=p=>p.map((a,i)=>{const b=p[(i+1)%p.length];return Math.round(Math.hypot(b.x-a.x,b.y-a.y));});
const near=(p,list,t=3)=>{assert.equal(p.length,list.length,JSON.stringify(p));const s=sizes(p);const ok=list.some((_,r)=>list.every((v,i)=>Math.abs(s[(i+r)%s.length]-v)<=t));assert.ok(ok,s.join()+' / '+list.join());};

test('tường nét đôi một màu, có cửa mở và nét trục đỏ: lấy đúng phòng',()=>{
  const s=sheet();for(const [x0,y0,x1,y1] of [[200,150,700,150],[200,450,700,450],[200,150,200,450],[700,150,700,450],[182,132,718,132],[182,468,718,468],[182,132,182,468],[718,132,718,468]])s.line(x0,y0,x1,y1,K);
  s.box(400,445,470,473,[255,255,255]);s.line(400,450,400,468,K);s.line(470,450,470,468,K);s.line(100,60,820,60,R,2,12);s.line(450,40,450,600,R,2,12);
  near(detect(s,{x:300,y:300}).found[0].points,[500,300,500,300]);
});
test('tường tô đặc, phòng chữ L có thanh trần xám: đúng biên và hướng',()=>{
  const s=sheet();const t=12;for(const [x0,y0,x1,y1] of [[150-t,120-t,650+t,120],[650,120-t,650+t,500+t],[400-t,500,650+t,500+t],[400-t,300,400,500+t],[150-t,300,400,300+t],[150-t,120-t,150,300+t]])s.box(x0,y0,x1,y1,K);
  for(let x=170;x<650;x+=20)s.line(x,121,x,x<400?299:499,G,1);
  const {found,layers}=detect(s,{x:520,y:400});near(found[0].points,[500,380,250,200,250,180],4);assert.equal(barDirection(found[0].points,layers),'90');
});
test('tường xanh đậm, cánh cửa màu khác đứng trong phòng không làm lẹm biên',()=>{
  const s=sheet();for(const [x0,y0,x1,y1] of [[200,150,700,150],[200,450,380,450],[460,450,700,450],[200,150,200,450],[700,150,700,450],[182,132,718,132],[182,468,380,468],[460,468,718,468],[182,132,182,468],[718,132,718,468]])s.line(x0,y0,x1,y1,N);
  s.line(380,372,380,450,C,2);s.line(388,372,388,450,C,2);s.line(380,372,388,372,C,2);s.line(380,450,460,450,C,2);near(detect(s,{x:550,y:300}).found[0].points,[500,300,500,300]);
});
test('bấm ngoài phòng, bản vẽ hở: không bịa ra biên',()=>{const s=sheet();s.line(200,150,700,150,K);s.line(200,150,200,450,K);assert.equal(detect(s,{x:400,y:300}).found.length,0);});
test('DXF/PDF nét rời: 4 đoạn LINE thành phòng, tọa độ đúng tuyệt đối',()=>{
  const q=[[100.37,80.21],[500.37,80.21],[500.37,380.71],[100.37,380.71]].map(([x,y])=>({x,y})),exact=q.map((a,i)=>({a,b:q[(i+1)%4],layer:'TUONG'}));for(let x=120;x<500;x+=20)exact.push({a:{x,y:80.21},b:{x,y:380.71},layer:'THANH'});
  const r=detectOutline({layers:layersFromSegments(exact,620,470),w:620,h:470,seed:{x:310,y:230},exact})[0];assert.ok(Math.abs(area(r.points)-400*300.5)<1e-6,area(r.points));
});
test('đọc số: bỏ chữ và số lạ, nhận 5.310 và 5310',()=>{assert.deepEqual(readNumbers(['5310','1.325','A12','R300','12','2,620','9999999']),[5310,1325,2620]);});
const ROOM=[[0,0],[980.5,0],[980.5,4.6],[1003.2,4.6],[1003.2,509.4],[980.5,509.4],[980.5,546.7],[495,546.7],[495,250.3],[0,250.3]].map(([x,y])=>({x,y}));
test('tỷ lệ từ nhiều số khớp nhau; cạnh về đúng số ghi và biên vẫn kín',()=>{
  const n=[5310,1325,2620,1570,2570,2670,200,310,600,160],m=matchScale(ROOM,n);assert.ok(m.matched>=5);const r=applyDimensions(ROOM,m.mm,n);assert.deepEqual(sizes(r.points),[5190,25,120,2670,120,200,2570,1570,2620,1325]);
});
test('số không liên quan thì không tự suy tỷ lệ',()=>{assert.equal(matchScale(ROOM,[600,310,160]),null);assert.equal(matchScale(ROOM,[5310]),null);assert.equal(matchScale(ROOM,[]),null);});
test('sửa cạnh: gõ chiều dài, kéo cạnh, bỏ khấc giữ biên vuông góc',()=>{
  const p=[[0,0],[4000,0],[4000,3000],[0,3000]].map(([x,y])=>({x,y}));assert.deepEqual(sizes(setSideLength(p,0,4100)),[4100,3000,4100,3000]);assert.deepEqual(sizes(moveSide(p,1,-50)),[4050,3000,4050,3000]);
  const L=[[0,0],[1000,0],[1000,500],[800,500],[800,700],[1000,700],[1000,1000],[0,1000]].map(([x,y])=>({x,y}));assert.ok(flattenSide(L,3).every(q=>q.x===0||q.x===1000));
});
test('PDF: đọc nét theo ma trận, màu và nét đứt',()=>{
  const OPS={save:1,restore:2,transform:3,setStrokeRGBColor:4,constructPath:5,moveTo:6,lineTo:7,rectangle:8,stroke:9,endPath:10,setDash:11};
  const s=pdfSegments({fnArray:[1,3,4,5,9,2,11,5,9,5,10],argsArray:[null,[2,0,0,2,10,0],[0,0,128],[[6,7],[0,0,50,0]],null,null,[[3,3],0],[[8],[0,0,10,5]],null,[[6,7],[0,0,9,9]],null]},OPS,[1,0,0,-1,0,100]);
  assert.deepEqual(s[0],{a:{x:10,y:100},b:{x:110,y:100},layer:'nét 0,0,128'});assert.equal(s.length,5);assert.ok(s[1].layer.endsWith('đứt'));
});

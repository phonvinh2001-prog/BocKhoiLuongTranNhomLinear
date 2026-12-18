import test from 'node:test';
import assert from 'node:assert/strict';
import {readDXF} from '../js/DxfInput.js';
import {detectDXF,mainAngle} from '../js/DxfDetect.js';
import {area} from '../js/OutlineDetect.js';
import {dxf,lw,line,insert,twoRooms,roundRoom} from './helpers/dxf-plan.mjs';
// Drawing mm (Y up) inside the PLAN block -> app metres (Y down).
const place=(x,y,{rot=0,at=[150000,80000],mirror=false}={})=>{const r=rot*Math.PI/180;let X=at[0]+x*Math.cos(r)-y*Math.sin(r),Y=at[1]+x*Math.sin(r)+y*Math.cos(r);if(mirror)X=-X;return {x:X/1000,y:-Y/1000};};
const sides=p=>p.map((a,i)=>{const b=p[(i+1)%p.length];return Math.hypot(b.x-a.x,b.y-a.y);});
const box=(p,want,tol=3)=>{const s=sides(p).sort((a,b)=>a-b);assert.equal(p.length,want.length,'số cạnh '+sides(p).map(Math.round).join(', '));[...want].sort((a,b)=>a-b).forEach((v,i)=>assert.ok(Math.abs(s[i]-v)<=tol,`cạnh ${s.map(Math.round).join(', ')} / ${want.join(', ')}`));};
const visible=d=>{const hide=new Set(d.hidden);return l=>!hide.has(l);};

test('DXF: block lồng nhau, mảng MINSERT, layer 0 theo layer của INSERT',()=>{
  const d=readDXF(twoRooms());const walls=d.entities.filter(e=>e.layer==='A-WALL');assert.equal(walls.length,21);
  assert.equal(d.entities.filter(e=>e.layer==='A-FURN'&&e.closed&&e.points.length===4).length,7);
  const door=d.entities.filter(e=>e.layer==='A-DOOR');assert.equal(door.length,2);assert.ok(door.some(e=>e.curve));
  const p=place(6000,4000),hit=walls.some(e=>e.points.some(q=>Math.abs(q.x-p.x)<1e-9&&Math.abs(q.y-p.y)<1e-9));assert.ok(hit,'góc tường phải đúng tọa độ tuyệt đối');
});
test('DXF: bỏ khung paper space và layer đóng băng; layer tắt được ẩn sẵn',()=>{
  const d=readDXF(twoRooms());assert.ok(!d.layers.includes('KHUNG'));assert.ok(!d.layers.includes('OLD-XREF'));assert.deepEqual(d.hidden,['A-HIDE']);
  assert.ok(!d.warnings.some(w=>/DIMENSION/.test(w)),d.warnings.join());
});
test('DXF: polyline có đoạn cong được chia nhỏ, không bỏ cả đường',()=>{
  const d=readDXF(roundRoom()),inner=d.boundaries.find(e=>Math.abs(area(e.points)-(12+Math.PI*1.5*1.5/2))<.01);assert.ok(inner,d.boundaries.map(e=>area(e.points)).join());
  assert.ok(inner.arcs.length>10);for(const q of inner.points)assert.ok(q.x<=4+1.5+1e-9);
  const tip=inner.points.reduce((a,b)=>b.x>a.x?b:a);assert.ok(tip.x>5.5-.003&&tip.x<=5.5+1e-9&&Math.abs(tip.y+1.5)<.15,JSON.stringify(tip));
});
test('DXF: block lật (extrusion -Z) và xoay vẫn đúng vị trí',()=>{
  const text=dxf({blocks:{B:{base:[100,0],entities:[line('0',100,0,1100,0)]}},entities:[insert('X','B',5000,0,{rot:90}),insert('Y','B',5000,0,{mirror:true}),insert('Z','B',0,0,{sx:2,sy:3,rot:0})]});
  const d=readDXF(text),get=l=>d.entities.find(e=>e.layer===l).points;
  assert.deepEqual(get('X').map(p=>[+p.x.toFixed(9),+p.y.toFixed(9)]),[[5,0],[5,-1]]);
  assert.deepEqual(get('Y').map(p=>[+p.x.toFixed(9),+p.y.toFixed(9)]),[[-5,0],[-6,0]]);
  assert.deepEqual(get('Z').map(p=>[+p.x.toFixed(9),+p.y.toFixed(9)]),[[0,0],[2,0]]);
});
test('DXF: POLYLINE kiểu cũ trong block và hatch đọc được biên',()=>{
  const old=['0','POLYLINE','8','0','66','1','70','1','0','VERTEX','8','0','10','0','20','0','0','VERTEX','8','0','10','3000','20','0','0','VERTEX','8','0','10','3000','20','2000','0','VERTEX','8','0','10','0','20','2000','0','SEQEND'];
  const d=readDXF(dxf({blocks:{P:{entities:[old]}},entities:[insert('TRAN','P',0,0)]}));assert.equal(d.boundaries.length,1);assert.equal(d.boundaries[0].layer,'TRAN');assert.ok(Math.abs(area(d.boundaries[0].points)-6)<1e-9);
  const h=readDXF(twoRooms()).boundaries.filter(e=>e.layer==='A-HATCH-SAN');assert.equal(h.length,1);assert.ok(Math.abs(area(h[0].points)-11.2)<1e-6);
});
test('DXF: góc chính của tường kể cả khi bản vẽ xoay 30°',()=>{
  const d=readDXF(twoRooms({rot:30})),seg=d.entities.filter(e=>e.layer==='A-WALL').map(e=>({a:e.points[0],b:e.points[1]}));const a=mainAngle(seg)*180/Math.PI;assert.ok(Math.abs(Math.abs(a)-30)<.01,String(a));
});
for(const [name,opts] of [['thẳng',{}],['xoay 30°',{rot:30}],['xoay 12.5° và lật',{rot:12.5,mirror:true}]])
  test(`Nhận biên DXF ${name}: phòng có cửa, cửa sổ, trục, bàn ngay chỗ bấm`,()=>{
    const d=readDXF(twoRooms(opts)),r=detectDXF({entities:d.entities,visible:visible(d),point:place(3000,2000,opts)});
    assert.ok(r.options.length,'phải ra phương án');box(r.options[0].points,[6000,4000,6000,4000]);assert.ok(Math.abs(area(r.options[0].points)-24e6)<24e6*.001);
    if(!opts.rot)assert.ok(r.options[0].layers.includes('A-WALL'));
  });
test('Nhận biên DXF: phòng có hatch sàn lấy đúng biên hatch',()=>{
  const d=readDXF(twoRooms({rot:30})),r=detectDXF({entities:d.entities,visible:visible(d),point:place(7600,1000,{rot:30})});
  assert.ok(r.options[0].traced);box(r.options[0].points,[2800,4000,2800,4000],1e-6);
});
test('Nhận biên DXF: phòng có tường cong',()=>{
  const d=readDXF(roundRoom()),r=detectDXF({entities:d.entities,point:{x:2,y:-1.5}}),want=(12+Math.PI*1.5*1.5/2)*1e6;
  assert.ok(r.options.length);assert.ok(Math.abs(area(r.options[0].points)-want)<want*.002,area(r.options[0].points)/1e6+' m2');
});
test('Nhận biên DXF: bấm ngoài nhà không bịa biên',()=>{
  const d=readDXF(twoRooms()),r=detectDXF({entities:d.entities,visible:visible(d),point:place(3000,-3000)});assert.equal(r.options.length,0);
});
test('DXF lớn: hơn 30.000 đỉnh vẫn nhập được',()=>{
  const many=[];for(let i=0;i<20000;i++)many.push(line('NOI-THAT',i*10,0,i*10,5));const d=readDXF(dxf({entities:[...many,lw('TRAN',[[0,0],[4000,0],[4000,3000],[0,3000]])]}));
  assert.equal(d.entities.length,20001);assert.equal(d.boundaries.length,1);
});

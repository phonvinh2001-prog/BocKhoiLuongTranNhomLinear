import test from 'node:test';
import assert from 'node:assert/strict';
import {evalExpression,suggestCommands,canonicalCommand,CommandHistory,polarPoint,trackPoint,regionsInRect,nearestEdge,SegmentIndex,cadAngle,pointAt,gripsOf,hitGrip,applyGrip,gripByDistance,REPEATABLE} from '../js/CadInput.js';
import {parseLength,parseCadInput,resolveCadPoint,snapPoint,distance,project} from '../js/CadGeometry.js';
import {fieldValue} from '../js/ParameterFields.js';
const near=(a,b,eps=1e-9)=>assert.ok(Math.abs(a-b)<eps,`${a} != ${b}`);
const zone=(id,points)=>({id,name:id,savedState:{points}});

test('biểu thức: cộng trừ nhân chia, ngoặc, dấu âm; không chạy mã',()=>{
  near(evalExpression('3000+150'),3150);near(evalExpression('6000/2'),3000);near(evalExpression('2*1200'),2400);near(evalExpression('2x1200'),2400);
  near(evalExpression('(6000-200)/2'),2900);near(evalExpression('-3+5'),2);near(evalExpression('2×3÷4'),1.5);near(evalExpression('1.5*2'),3);
  for(const bad of ['','1+','(1+2','1/0','alert(1)','2**3','1..2'])assert.throws(()=>evalExpression(bad),bad);
});
test('độ dài và ô thông số nhận biểu thức, vẫn giữ số thường và dấu phẩy thập phân',()=>{
  near(parseLength('3000+150'),3.15);near(parseLength('(6000-200)/2mm'),2.9);near(parseLength('1,5+0,5m'),2);near(parseLength('1,25m'),1.25);near(parseLength('125cm'),1.25);
  near(fieldValue('cfg_cX','0.6+0.4'),1);near(fieldValue('cfg_pW','100+18'),118);assert.throws(()=>parseLength('Infinity'));assert.throws(()=>parseLength('abc'));
  const p=resolveCadPoint(parseCadInput('@3000+150<90'),{x:0,y:0});near(p.x,0);near(p.y,-3.15);
  assert.deepEqual(parseCadInput('1000+1000,500*2'),{type:'ABS',x:2,y:-1});
  assert.equal(parseCadInput('4000,3000').type,'ABS');assert.equal(parseCadInput('PL').type,'COMMAND');
});
test('gợi ý lệnh theo chữ đầu, alias về một tên lệnh',()=>{
  assert.deepEqual(suggestCommands('H').map(s=>s.name),['HC','HPL','HREC']);assert.equal(suggestCommands('CO')[0].name,'CO');
  assert.equal(canonicalCommand('line'),'PL');assert.equal(canonicalCommand('erase'),'E');assert.equal(canonicalCommand('xyz'),null);
  assert.deepEqual(suggestCommands('12'),[]);assert.ok(REPEATABLE.has('PL'));assert.ok(!REPEATABLE.has('U'));
});
test('lịch sử lệnh: lên xuống, không lặp liên tiếp, giới hạn',()=>{
  const h=new CommandHistory(3);for(const t of ['PL','0,0','0,0','REC','DIM'])h.push(t);assert.deepEqual(h.items,['0,0','REC','DIM']);
  assert.equal(h.up(),'DIM');assert.equal(h.up(),'REC');assert.equal(h.up(),'0,0');assert.equal(h.up(),'0,0');assert.equal(h.down(),'REC');assert.equal(h.down(),'DIM');assert.equal(h.down(),'');
});
test('góc CAD Y-up và điểm theo góc',()=>{near(cadAngle({x:0,y:0},{x:0,y:-1}),90);near(cadAngle({x:0,y:0},{x:-1,y:0}),180);const p=pointAt({x:1,y:1},2,90);near(p.x,1);near(p.y,-1);});
test('Polar: kéo vào tia 45° khi gần, bỏ khi xa hoặc quá sát điểm gốc',()=>{
  const base={x:0,y:0},p=polarPoint({x:1,y:-1.01},base,{increment:45,scale:100});assert.equal(p.type,'POLAR');assert.equal(p.angle,45);near(p.x,p.y*-1);
  assert.equal(polarPoint({x:1,y:-1.3},base,{increment:45,scale:100}),null);assert.equal(polarPoint({x:.05,y:0},base,{scale:100}),null);
  const q=polarPoint({x:2,y:.02},base,{increment:90,scale:100});assert.equal(q.angle,0);near(q.y,0);
  // Direct distance along the polar ray gives exact length at that angle.
  const r=resolveCadPoint(parseCadInput('1000'),base,p);near(distance(r,base),1);near(cadAngle(base,r),45,1e-6);
});
test('dóng điểm: giao hai đường dóng từ hai điểm, hoặc chiếu lên một đường',()=>{
  const A={x:0,y:0},B={x:3,y:-2},t=trackPoint({x:3.02,y:.01},[A,B],{scale:100});assert.equal(t.type,'TRACK');near(t.x,3);near(t.y,0);assert.equal(t.lines.length,2);
  const one=trackPoint({x:1.5,y:.03},[A],{scale:100});near(one.y,0);near(one.x,1.5);assert.equal(trackPoint({x:1.5,y:.5},[A],{scale:100}),null);assert.equal(trackPoint({x:1,y:1},[],{}),null);
});
test('khung chọn: trái sang phải lấy vùng nằm trọn, phải sang trái lấy cả vùng chạm',()=>{
  const zones=[zone('a',[{x:0,y:0},{x:2,y:0},{x:2,y:2},{x:0,y:2}]),zone('b',[{x:3,y:0},{x:6,y:0},{x:6,y:2},{x:3,y:2}]),zone('c',[{x:10,y:10},{x:20,y:10},{x:20,y:20},{x:10,y:20}])];
  assert.deepEqual(regionsInRect({x:-1,y:-1},{x:4,y:3},zones),['a']);assert.deepEqual(regionsInRect({x:4,y:3},{x:-1,y:-1},zones),['a','b']);
  assert.deepEqual(regionsInRect({x:12,y:12},{x:11,y:11},zones),['c']);assert.deepEqual(regionsInRect({x:11,y:11},{x:12,y:12},zones),[]);
  assert.deepEqual(regionsInRect({x:15,y:5},{x:14,y:25},zones),['c']);
});
test('chọn cạnh viền: dung sai theo pixel và chỉ một cạnh gần nhất ở góc',()=>{
  const edges=[{p1:{x:0,y:0},p2:{x:4,y:0}},{p1:{x:4,y:0},p2:{x:4,y:3}}];
  assert.equal(nearestEdge({x:3.95,y:.02},edges,{scale:100}),0);assert.equal(nearestEdge({x:3.98,y:.05},edges,{scale:100}),1);
  assert.equal(nearestEdge({x:2,y:.15},edges,{scale:100}),-1);assert.equal(nearestEdge({x:2,y:.15},edges,{scale:10}),0);
});
test('grip: dời đỉnh, dời cạnh song song, nhập số theo hướng chuột',()=>{
  const rect=[{x:0,y:0},{x:4,y:0},{x:4,y:-3},{x:0,y:-3}],grips=gripsOf(rect);assert.equal(grips.length,8);
  const g=hitGrip({x:2.02,y:-.01},grips,{scale:100});assert.equal(g.kind,'mid');assert.equal(g.index,0);
  const moved=applyGrip(rect,g,{x:2.5,y:.5});near(moved[0].y,.5);near(moved[1].y,.5);near(moved[0].x,0);near(moved[1].x,4);
  const v=applyGrip(rect,grips[2],{x:5,y:0});assert.deepEqual(v[1],{x:5,y:0});
  const typed=gripByDistance(rect,grips[1],{x:2,y:-1},.15);near(typed[0].y,-.15);near(typed[1].y,-.15);
  const tv=gripByDistance(rect,grips[2],{x:9,y:0},1);near(tv[1].x,5);assert.throws(()=>gripByDistance(rect,grips[2],{x:4,y:0},1));
});
test('chỉ mục nét DXF cho bắt điểm trả cùng kết quả với quét toàn bộ',()=>{
  const segs=[];for(let i=0;i<60;i++)for(let j=0;j<60;j++){segs.push({a:{x:i,y:j},b:{x:i+.8,y:j}});}
  segs.push({a:{x:-100,y:-100},b:{x:200,y:200}});
  const index=new SegmentIndex(segs);
  for(const raw of [{x:10.02,y:5.01},{x:30.41,y:30.03},{x:59.79,y:59},{x:0,y:0},{x:44.5,y:44.5}]){
    const all=snapPoint(raw,segs,{scale:100}),local=snapPoint(raw,index.near(raw,9/100),{scale:100});
    assert.deepEqual(local,all);
    const brute=segs.filter(s=>distance(project(raw,s.a,s.b),raw)<=.09+1e-8).length;assert.equal(index.near(raw,.09).length,brute);
  }
});
test('Tab đổi lần lượt các điểm bắt chồng nhau',()=>{
  const refs=[{a:{x:0,y:0},b:{x:1,y:0}},{a:{x:1.03,y:0},b:{x:2,y:0}}];
  const first=snapPoint({x:1.01,y:0},refs,{scale:100,types:['END']}),second=snapPoint({x:1.01,y:0},refs,{scale:100,types:['END'],cycle:1}),third=snapPoint({x:1.01,y:0},refs,{scale:100,types:['END'],cycle:2});
  assert.equal(first.count,2);assert.notDeepEqual({x:first.x},{x:second.x});assert.equal(third.x,first.x);
});

// Hai ví dụ trong "Đặc tả logic bóc khối lượng trần nhôm Linear" (tham số chốt 26/12/2026).
// Đây là test hồi quy cho số đặt mua: sửa code mà các số này đổi thì phải đối chiếu lại với đặc tả.
import test from 'node:test';
import assert from 'node:assert/strict';
import Engine from '../js/Engine.js';
import {JointSolver} from '../js/JointSolver.js';
import {RULES,layoutStrips,splitEqual,hangersWithJoints,splitWithOverlap,rodBars,orderBars} from '../js/QuantityRules.js';

const near=(a,b,e=1e-6)=>assert.ok(Math.abs(a-b)<e,`${a} != ${b}`);

function room(points,pattern='EQUAL'){
  const values={cfg_pW:'85',cfg_gW:'15',cfg_maxL:'7',cfg_maxTrans:'12',cfg_dir:'0',cfg_minCut:'200',cfg_cX:'1',cfg_tY:'1',cfg_carrierL:'3',cfg_waste:'3',cfg_hangerL:'1',cfg_rodMode:'DIRECT',cfg_rodStock:'3',cfg_calcMode:'EXACT',cfg_joint_pattern:pattern,cfg_joint_shift:'50',projectName:'Mẫu'};
  const els={};const el=id=>els[id]||= {id,value:values[id]??'',classList:{add(){},remove(){},toggle(){}},style:{},textContent:'',innerHTML:''};Object.keys(values).forEach(el);
  globalThis.document={getElementById:el,querySelectorAll:()=>Object.values(els),createElement:()=>({click(){}})};
  globalThis.localStorage={setItem(){},getItem(){return null;}};
  const app=Object.create(Engine.prototype);
  app.state={points,inputMode:'FREE',strips:[],edges:[],projectZones:[],editingIndex:null,jointConfig:{pattern,patternShift:0.5},manualJointsMap:{}};
  app.jointSolver=new JointSolver();app.draw=()=>{};app.centerView=()=>{};app.autoSave=()=>{};app.showFeedback=()=>{};app.currentPreset={name:'C85',color:'#fff'};
  app.syncEdges();app.state.edges.forEach(e=>e.type='WALL_V');app.calculate();
  return {app,m:app.calculateBOQData('EXACT')};
}
const rect=[{x:0,y:0},{x:9,y:0},{x:9,y:4},{x:0,y:4}];
const lShape=[{x:0,y:0},{x:6,y:0},{x:6,y:3},{x:3,y:3},{x:3,y:5},{x:0,y:5}];

test('tham số đã chốt',()=>{assert.equal(RULES.edge,.1);assert.equal(RULES.kerf,.003);assert.equal(RULES.maxL,7);assert.equal(RULES.minCut,.2);assert.equal(RULES.waste,.03);assert.equal(RULES.trimOverlap,.005);});

test('rải thanh: 40 dãy, hở 7,5 mm mỗi bên, không vượt tường',()=>{const l=layoutStrips(0,4,.085,.015);assert.equal(l.n,40);near(l.r,.015);near(l.starts[0],.0075);near(l.starts.at(-1)+.085,4-.0075);});
test('chia đều 9000 với Lmax 7000',()=>assert.deepEqual(splitEqual(9,7),[4.5,4.5]));
test('ty dời về mối nối, số ty không đổi',()=>{const {positions}=hangersWithJoints(4,1,[3]);assert.deepEqual(positions.map(x=>Math.round(x*1000)),[100,1100,2100,3000,3900]);});
test('nhịp ty quá 1200 mm sau khi dời thì thêm ty giữa và cảnh báo',()=>{const r=hangersWithJoints(4,1.2,[3]);assert.ok(r.positions.every((x,i,a)=>!i||x-a[i-1]<=1.2+1e-8));});
test('V góc chồng mí 5 mm',()=>{assert.deepEqual(splitWithOverlap(9,3).map(x=>Math.round(x*1000)),[3000,3000,3000,15]);assert.deepEqual(splitWithOverlap(4,3).map(x=>Math.round(x*1000)),[3000,1005]);});
test('ty: 3 ty mỗi cây, ty cuối 994 mm',()=>{const r=rodBars(50,1,3);assert.equal(r.perBar,3);assert.equal(r.bars,17);assert.equal(r.purchase,18);near(r.shortest,.994);});
test('đặt thanh: làm tròn lên 10 mm, +1 mỗi nhóm',()=>{assert.deepEqual(orderBars([4.5,4.5]),[{length:4.5,installed:2,order:3}]);assert.equal(orderBars([4.5011])[0].length,4.51);});

test('Ví dụ 1: phòng 9000 × 4000',()=>{
  const {app,m}=room(rect);
  assert.equal(app.state.strips.length,40);
  assert.ok(app.state.strips.every(s=>s.pieces.length===2&&s.pieces.every(p=>Math.abs(p.len-4.5)<1e-6)));
  assert.deepEqual(m.panels.order,[{length:4.5,installed:80,order:81}]);
  assert.equal(app.state.carriers.length,10);near(Number(m.carriers.totalLen),40);assert.equal(m.carriers.bars,16);
  assert.equal(m.hangers.total,50);assert.equal(m.hangers.tyRenBars,18);
  near(Number(m.trims.totalLen),26);assert.equal(m.trims.bars,10);
});
test('Ví dụ 1 so le: 21 × 7000, 2000, 3500, 5500',()=>{
  const {m}=room(rect,'BRICK');
  const o=Object.fromEntries(m.panels.order.map(g=>[Math.round(g.length*1000),g.order]));
  assert.deepEqual(o,{7000:21,5500:21,3500:21,2000:21});
});
test('Ví dụ 2: phòng chữ L',()=>{
  const {app,m}=room(lShape);
  assert.equal(app.state.strips.length,50);
  assert.deepEqual(m.panels.order,[{length:6,installed:30,order:31},{length:3,installed:20,order:21}]);
  // 28/12/2026: thêm xương cục bộ cách cạnh lõm x = 3 m (y 3–5 m) 100 mm, vì xương gần nhất cách 900 mm > 300 mm.
  // Đặc tả 26/12 ghi 27 m / 11 cây / 34 ty / 13 cây ty là thiếu xương ở cánh trên.
  near(Number(m.carriers.totalLen),29);assert.equal(m.carriers.bars,12);assert.ok(app.state.carriers.some(c=>Math.abs(c.x1-2.9)<1e-6&&Math.abs(c.y1-3)<1e-6));
  assert.equal(m.hangers.total,37);assert.equal(m.hangers.tyRenBars,14);
  assert.equal(m.trims.bars,9);
});

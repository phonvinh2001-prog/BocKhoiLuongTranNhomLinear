import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,rect} from './helpers/quantity-fixture.mjs';
import {bandIntervals} from '../js/PlanGeometry.js';
import PlanController from '../js/PlanController.js';
import DrawingInput from '../js/DrawingInput.js';
const near=(a,b,t=1e-6)=>assert.ok(Math.abs(a-b)<t,`actual=${a}; expected=${b}`);
const pts=a=>a.map(([x,y])=>({x,y}));
export const P118_ROOM=pts([[0,0],[5.19,0],[5.19,.025],[5.31,.025],[5.31,2.695],[5.19,2.695],[5.19,2.895],[2.62,2.895],[2.62,1.325],[0,1.325]]);
const p118={cfg_pW:'118',cfg_gW:'0',cfg_cX:'0.6',cfg_hangerL:'0.5'};
const withV=inputs=>{const f=fixture({points:P118_ROOM,inputs:{...p118,...inputs}});f.app.state.edges.forEach(e=>e.type='WALL_V');return f;};
const cut=(rows,name)=>rows.filter(r=>r[1].startsWith(name)&&r[2]==='Đoạn lắp').map(r=>[r[3],r[4]]);

test('P118: bảng kê có đủ chiều dài nhôm, xương, ty, V-góc',()=>{
  const {app}=withV(),m=app.calculateBOQData(),rows=app.boqRows(m,'P');
  assert.deepEqual(cut(rows,'Thanh ').sort((a,b)=>b[0]-a[0]),[[2895,22],[2670,1],[1325,22]]);
  near(m.panels.orderArea,95.51*.118);near(m.ceilingArea,11.23205);
  assert.deepEqual(cut(rows,'Xương'),[[5310,3],[2690,2],[2570,1]]);
  assert.deepEqual(cut(rows,'V-góc'),[[5190,1],[2670,1],[2620,1],[2570,1],[1570,1],[1325,1],[200,1],[120,2],[25,1]]);
  assert.equal(m.trims.bars,6);assert.equal(m.carriers.bars,9);assert.equal(m.hangers.total,30);
  assert.deepEqual(rows.find(r=>r[1]==='Ty treo').slice(3,5),[500,30]);
  assert.ok(!m.warnings.some(w=>w.includes('xẻ dọc')));
});
test('tổng các đoạn trong bảng kê bằng tổng mét lắp',()=>{const {app}=withV(),m=app.calculateBOQData(),rows=app.boqRows(m,'P');for(const n of ['Xương','V-góc'])near(cut(rows,n).reduce((s,[l,q])=>s+l*q/1000,0),Number(rows.find(r=>r[1]===n&&r[2]==='Mét lắp')[4]),1e-3);});
test('thanh đè qua góc lõm lấy chiều dài phía dài hơn',()=>{
  const {app}=withV({cfg_gW:'41'});const s=app.state.strips.find(s=>s.pos<2.62-1e-6&&s.pos+s.width>2.62+1e-3);assert.ok(s);near(s.totalLen,2.895);
});
test('cạnh xiên 45°: thanh 85 mm đủ đến mép xa, không còn hụt 42,5 mm',()=>{
  const {app}=fixture({points:pts([[0,0],[4,0],[7,3],[0,3]]),inputs:{cfg_pW:'85',cfg_gW:'15',cfg_dir:'0'}});
  for(const s of app.state.strips)near(s.totalLen,4+Math.min(3,s.pos+.085));
});
test('lấn dưới 1 mm không làm thanh dài ra; lấn 2 mm thì có',()=>{
  const L=pts([[0,0],[2,0],[2,2],[1,2],[1,1],[0,1]]);
  assert.deepEqual(bandIntervals(L,[],.9,1.0005,true).map(s=>s.end),[1]);assert.deepEqual(bandIntervals(L,[],.9,1.002,true).map(s=>s.end),[2]);
});
test('lỗ chỉ cắt một phần bề rộng giữ thanh liền; lỗ phủ hết bề rộng thì chia đoạn',()=>{
  const hole=w=>[{id:'h',scope:'VOID',type:'polygon',points:rect(1,1,w,1)}];
  assert.equal(bandIntervals(rect(0,0,4,4),hole(.05),1,1.1,true).length,1);
  assert.deepEqual(bandIntervals(rect(0,0,4,4),hole(.5),1,1.1,true),[{start:0,end:1},{start:2,end:4}]);
  const c=bandIntervals(rect(0,0,4,4),[{id:'c',scope:'VOID',type:'circle',center:{x:2,y:2},radius:.5}],1.95,2.05,true),h=Math.sqrt(.25-.0025);
  near(c[0].end,2-h);near(c[1].start,2+h);
});
test('mặt bằng xoay 90° cho cùng bảng kê',()=>{
  const turned=P118_ROOM.map(p=>({x:p.y,y:p.x})),a=withV().app.calculateBOQData(),f=fixture({points:turned,inputs:{...p118,cfg_dir:'0'}}),b=f.app.calculateBOQData();
  assert.deepEqual(b.panels.groups,a.panels.groups);assert.equal(b.carriers.totalLen,a.carriers.totalLen);assert.equal(b.hangers.total,a.hangers.total);
});
test('dài ty sơ bộ được đánh dấu, xác nhận thì hết',()=>{
  const draft=withV({cfg_rodStatus:'DRAFT'}),m=draft.app.calculateBOQData(),rows=draft.app.boqRows(m,'P');
  assert.ok(m.warnings.some(w=>w.includes('SƠ BỘ')));assert.equal(rows.find(r=>r[1]==='Ty ren')[7],'SƠ BỘ');assert.equal(draft.app.purchaseSummary(rows).find(r=>r[0]==='Ty ren')[5],'SƠ BỘ');
  const ok=withV({cfg_rodStatus:'CONFIRMED'}).app,n=ok.calculateBOQData();assert.ok(!n.warnings.some(w=>w.includes('SƠ BỘ')));assert.equal(ok.boqRows(n,'P').find(r=>r[1]==='Ty ren')[7],'EXACT');
});
test('hở biên lớn hơn khe thanh thì cảnh báo V góc phải che (không tự thêm thanh xẻ)',()=>{
  const f=fixture({points:rect(0,0,3.02,3),inputs:{cfg_pW:'118',cfg_gW:'0'}}),m=f.app.calculateBOQData();assert.equal(f.app.state.strips.length,25);assert.ok(m.warnings.some(w=>w.includes('Phần hở biên mỗi bên 35 mm')),m.warnings.join('|'));
});
test('thư viện cũ nhận mẫu P118 một lần, không ghi đè và không thêm lại khi đã xóa',()=>{
  const {app}=fixture(),store={USER_PRESETS:JSON.stringify([{name:'C85',pW:85,gW:15,maxL:6}])};
  globalThis.localStorage={getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=v;}};app.updatePresetDropdown=()=>{};
  app.loadPresets();assert.deepEqual(app.userPresets.map(p=>[p.name,p.pW,p.gW,p.maxL]),[['C85',85,15,7],['P118',118,0,7]]);
  store.USER_PRESETS=JSON.stringify(app.userPresets.slice(0,1));app.loadPresets();assert.equal(app.userPresets.length,1);
});
test('chưa chỉnh tỷ lệ ảnh/PDF thì không cho vẽ; chỉnh xong hoặc tắt nền thì vẽ được',()=>{
  let shown=true,started=0,msg='';globalThis.document={getElementById:()=>({checked:shown})};
  const input=Object.create(DrawingInput.prototype);input.background={calibrated:false};
  const plan=Object.create(PlanController.prototype);plan.cad={input,message:t=>{msg=t;}};plan.prepareTool=()=>{started++;return false;};
  plan.start('PL');assert.equal(started,0);assert.match(msg,/CAL/);plan.start('CAL');assert.equal(started,1);
  shown=false;plan.start('PL');assert.equal(started,2);shown=true;input.background.calibrated=true;plan.start('REC');assert.equal(started,3);
});

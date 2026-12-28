import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,rect} from './helpers/quantity-fixture.mjs';
import {orderPlan,orderRows} from '../js/OrderPlan.js';
import {packCuts,reserveBars,splitRun} from '../js/QuantityRules.js';
import {JointSolver} from '../js/JointSolver.js';
import {P118_ROOM} from './sample-p118.test.mjs';
const room=(points,inputs={},trim='WALL_V')=>{const f=fixture({points,inputs:{cfg_pW:'118',cfg_gW:'0',...inputs}});f.app.state.edges.forEach(e=>e.type=trim);f.app.currentPreset={name:'P118',color:'#fff'};return f.app.calculateBOQData();};
const line=(p,label,length)=>p.lines.find(l=>l.label===label&&(length===undefined||l.length===length));

test('ty 1 m cắt được 3 thanh từ cây 3 m',()=>{const p=orderPlan([{name:'A',metrics:room(P118_ROOM,{cfg_hangerL:'1'})}]);const m=room(P118_ROOM,{cfg_hangerL:'1'});assert.equal(line(p,'Ty ren').quantity,Math.ceil(m.hangers.total/3));assert.equal(line(p,'Ty ren').quantity,m.hangers.tyRenBars);});
test('khấc cột hẹp không sinh xương 120 mm, có cảnh báo',()=>{const m=room(P118_ROOM);assert.ok(m.carriers.segments.every(l=>l>=.3));assert.ok(m.warnings.some(w=>w.includes('khấc/cột hẹp')));});
test('10 phòng giống nhau: xương gộp cắt, không cộng 10 lần làm tròn',()=>{
  const m=room(rect(0,0,3.2,2.4),{cfg_waste:'3'}),one=orderPlan([{name:'A',metrics:m}]),ten=orderPlan(Array.from({length:10},(_,i)=>({name:'P'+i,metrics:m})));
  assert.ok(line(ten,'Xương').quantity<line(one,'Xương').quantity*10);const metres=m.carriers.segments.reduce((a,b)=>a+b,0)*10;assert.ok(line(ten,'Xương').net*3>=metres);
  assert.equal(line(ten,'Nở đạn').net,m.hangers.total*10);
});
test('xương/ty/V: dự phòng % một lần trên tổng dài; thanh nhôm: +1 mỗi nhóm chiều dài',()=>{
  assert.deepEqual([...reserveBars([{length:5795,quantity:11},{length:5315,quantity:5},{length:5330,quantity:1}],3)],[[5795,1]]);
  assert.equal(reserveBars([{length:3000,quantity:9}],0).size,0);const p=orderPlan([{name:'A',metrics:room(P118_ROOM,{cfg_waste:'3',cfg_supply:'EXACT'})}]),bars=p.lines.filter(l=>l.label==='Thanh P118');assert.ok(bars.length>1);assert.ok(bars.every(l=>l.reserve===1));
});
test('khác màu hoặc khác chiều dài phôi thì không gộp',()=>{const a=room(rect(0,0,3,3)),b={...a,finish:'vân gỗ'};const p=orderPlan([{name:'A',metrics:a},{name:'B',metrics:b}]);assert.equal(new Set(p.lines.filter(l=>l.label==='Thanh P118').map(l=>l.finish)).size,2);assert.equal(p.lines.filter(l=>l.label==='Xương').length,1);});
test('cắt đúng chiều dài lắp: phiếu bằng bảng kê cộng 1 thanh mỗi nhóm',()=>{
  const m=room(P118_ROOM,{cfg_supply:'EXACT'}),p=orderPlan([{name:'A',metrics:m}]);assert.deepEqual(p.lines.filter(l=>l.label==='Thanh P118').map(l=>[l.length,l.net,l.quantity]),[[2900,22,23],[2670,1,2],[1330,22,23]]);
  assert.equal(p.lines.reduce((n,l)=>n+(l.area||0),0).toFixed(3),((2.9*23+2.67*2+1.33*23)*.118).toFixed(3));
});
test('thanh trên 7 m đặt được nhưng phải nhắc xác nhận xe; 7 m trở xuống thì không',()=>{
  const at=(len,max)=>orderPlan([{name:'A',metrics:room(rect(0,0,3,len),{cfg_supply:'EXACT',cfg_maxL:max,cfg_dir:'90'})}]);
  const long=at(8.2,'9');assert.equal(line(long,'Thanh P118').length,8200);assert.ok(long.warnings.some(w=>w.includes('dài hơn 7 m')));
  const usual=at(7,'7');assert.equal(line(usual,'Thanh P118').length,7000);assert.ok(!usual.warnings.some(w=>w.includes('7 m')));
  const f=fixture({points:rect(0,0,3,8.2),inputs:{cfg_pW:'118',cfg_gW:'0',cfg_supply:'EXACT',cfg_maxL:'7'}});f.app.currentPreset={name:'P118',color:'#fff'};f.app.state.jointConfig={pattern:'BALANCED',patternShift:.5};f.app.calculate();const split=orderPlan([{name:'A',metrics:f.app.calculateBOQData()}]);assert.deepEqual(split.lines.filter(l=>l.label==='Thanh P118').map(l=>[l.length,l.quantity]),[[4100,51]]);
});
test('chọn "Theo bộ mã" khi sản phẩm chưa có bộ mã thì đặt đúng dài lắp',()=>{const p=orderPlan([{name:'A',metrics:room(rect(0,0,3,3),{cfg_supply:'RULES'})}]);assert.equal(line(p,'Thanh P118').length,3000);});
test('phôi không ghép được thì cảnh báo dư, không im lặng',()=>{const p=orderPlan([{name:'A',metrics:room(rect(0,0,4,3.1))}]);assert.ok(p.warnings.some(w=>w.includes('phôi đặt dư')));});
test('dài ty sơ bộ và thiếu dài ty đều hiện trên phiếu',()=>{
  const d=orderPlan([{name:'A',metrics:room(rect(0,0,4,3),{cfg_rodStatus:'DRAFT'})}]);assert.match(orderRows(d).find(r=>r[0]==='Ty ren').at(-1),/SƠ BỘ/);
  const n=orderPlan([{name:'A',metrics:room(rect(0,0,4,3),{cfg_rodMode:'ELEVATION',cfg_anchorZ:'',cfg_ceilingZ:''})}]);assert.match(orderRows(n).find(r=>r[0]==='Ty ren').at(-1),/SƠ BỘ/);
});
test('phòng chưa tính lại không lẫn vào phiếu dự án',()=>{const {app}=fixture();app.state.projectZones=[{name:'Cũ',stats:{accessories:{schemaVersion:1}},savedState:{inputs:{},points:[]}}];const p=app.currentOrder(true);assert.equal(p.lines.length,0);assert.ok(p.warnings[0].includes('CHƯA gồm'));});
test('lam 24,35 m chia 3,175 + 3×6 + 3,175; 12 m là 6 + 6',()=>{const j=new JointSolver();assert.deepEqual(j.solveStrip(24.35,6,{pattern:'BALANCED'}).map(x=>+x.toFixed(3)),[3.175,6,6,6,3.175]);assert.deepEqual(j.solveStrip(12,6,{pattern:'BALANCED'}),[6,6]);});
test('U50 a150 rộng 3020: 20 thanh nguyên khổ, không thanh nào lòi ra',()=>{const {app}=fixture({points:rect(0,0,3.02,3),inputs:{cfg_pW:'50',cfg_gW:'100'}}),s=app.state.strips;assert.equal(s.length,20);assert.ok(s.every(t=>t.pos>=-1e-9&&t.pos+.05<=3.02+1e-9));});

// Independent count on random stepped rooms, done on a 5 mm grid with no shared code.
test('đối chứng độc lập: 60 phòng bậc thang ngẫu nhiên, đủ thanh, đủ dài, bảo toàn khi cắt',()=>{
  let seed=20261218;const rnd=n=>{seed=(seed*1103515245+12345)%2147483648;return Math.floor(seed/2147483648*n);};
  for(let k=0;k<60;k++){
    const cols=2+rnd(3),xs=[0],top=[],bottom=[];for(let i=0;i<cols;i++){xs.push(xs.at(-1)+600+rnd(400)*5);top.push(rnd(60)*5);bottom.push(1500+rnd(900)*5);}
    const pts=[];for(let i=0;i<cols;i++)pts.push([xs[i],top[i]],[xs[i+1],top[i]]);for(let i=cols-1;i>=0;i--)pts.push([xs[i+1],bottom[i]],[xs[i],bottom[i]]);
    const clean=pts.filter((p,i)=>{const q=pts[(i+1)%pts.length];return p[0]!==q[0]||p[1]!==q[1];}),points=clean.filter((p,i)=>{const a=clean[(i+clean.length-1)%clean.length],b=clean[(i+1)%clean.length];return !(a[0]===p[0]&&p[0]===b[0]||a[1]===p[1]&&p[1]===b[1]);}).map(([x,y])=>({x:x/1000,y:y/1000}));
    const {app}=fixture({points,inputs:{cfg_pW:'118',cfg_gW:'0',cfg_joint_pattern:'BALANCED'}}),m=app.calculateBOQData(),width=xs.at(-1),n=Math.floor(width/118+1e-9);assert.equal(app.state.strips.length,n);
    let metres=0;const shift=(width-n*118)/2;for(let i=0;i<n;i++){const a=shift+i*118,b=a+118;let lo=Infinity,hi=-Infinity;for(let c=0;c<cols;c++)if(Math.min(b,xs[c+1])-Math.max(a,xs[c])>=1-1e-6){lo=Math.min(lo,top[c]);hi=Math.max(hi,bottom[c]);}metres+=hi-lo;assert.ok(Math.abs(app.state.strips[i].totalLen*1000-(hi-lo))<.01,`phòng ${k} thanh ${i}: ${app.state.strips[i].totalLen*1000} / ${hi-lo}`);}
    const p=orderPlan([{name:'A',metrics:m}]),cut=p.cuts.filter(c=>c.label.startsWith('Thanh')).reduce((s,c)=>s+c.count*c.cuts.split(' + ').reduce((q,t)=>{const [l,r='1']=t.split(' × ');return q+l*r;},0),0),pieces=app.state.strips.flatMap(s=>s.pieces).reduce((s,q)=>s+Math.ceil(q.len*100-1e-7)*10,0),count=app.state.strips.flatMap(s=>s.pieces).length;
    assert.equal(cut,pieces);assert.ok(Math.abs(pieces-metres)<=count*10);
    const car=m.carriers.segments;assert.ok(Math.ceil(car.reduce((a,b)=>a+b,0)/3-1e-9)<=line(p,'Xương').net);assert.equal(line(p,'Xương').net,packCuts(car.flatMap(l=>splitRun(Math.ceil(l*1000-1e-7)/1000,3)),3).count);
  }
});

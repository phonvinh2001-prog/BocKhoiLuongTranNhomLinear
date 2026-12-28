import {packCuts,splitRun,reserveBars,splitWithOverlap,RULES} from './QuantityRules.js';
import {panelPurchase} from './PanelPurchase.js';
import {DEFAULT_SUPPLY} from './ProductRules.js';
// Threaded rod is adjusted on its nuts, so a saw cut does not cost a whole extra bar:
// three 1 m rods come from a 3 m bar.
export const ROD_KERF=0;
// Longest bar normally produced and carried; longer ones need a suitable truck.
export const USUAL_MAX=7000;
export function supplyFor(metrics){return metrics.supply||metrics.productRules?.panelSupply||DEFAULT_SUPPLY;}
const unpack=list=>{const out=[];for(const [l,n] of Object.entries(list))for(let i=0;i<n;i++)out.push(Number(l));return out;};
const pattern=b=>{const c=new Map();for(const x of [...b].sort((a,b)=>b-a))c.set(x,(c.get(x)||0)+1);return [...c].map(([l,n])=>n>1?`${l} × ${n}`:String(l)).join(' + ');};
function patterns(bars){const g=new Map();for(const b of bars){const key=b.length+'|'+pattern(b.cuts)+'|'+Math.round(b.left);const e=g.get(key)||{length:b.length,cuts:pattern(b.cuts),left:Math.round(b.left),count:0};e.count++;g.set(key,e);}return [...g.values()].sort((a,b)=>b.length-a.length||b.count-a.count);}
// One order for one room or for the whole project: equal products are cut together.
export function orderPlan(zones){
  const groups=new Map(),warnings=new Set(),put=(key,make)=>{if(!groups.has(key))groups.set(key,make());return groups.get(key);};
  for(const {name,metrics:m} of zones){
    if(m.mode==='NORM'){warnings.add(`${name}: đang tính định mức, không lập được phiếu đặt theo chiều dài`);continue;}
    const rules=m.productRules,pct=m.reservePct||0,finish=m.finish||'',add=(kind,label,sku,unit,extra,lengths)=>{const key=JSON.stringify([kind,label,sku,extra,pct]);const g=put(key,()=>({kind,label,sku,unit,pct,extra,lengths:{},zones:new Set()}));for(const l of lengths){const mm=kind==='panel'?Math.ceil(l*100-1e-7)*10:Math.ceil(l*1000-1e-7);g.lengths[mm]=(g.lengths[mm]||0)+1;}if(lengths.length)g.zones.add(name);return g;};
    const panels=[];for(const [l,g] of Object.entries(m.panels.lengths||Object.fromEntries(Object.entries(m.panels.groups).map(([l,g])=>[Math.ceil(Number(l)*1000-1e-7),g.qty]))))for(let i=0;i<g;i++)panels.push(Number(l)/1000);
    add('panel','Thanh '+m.presetName,rules?.sku||'','Cây',{width:m.panelWidth,supply:supplyFor(m),finish},panels);
    add('bar','Xương',rules?.carrierSku||'','Cây',{stock:m.carriers.stock*1000,kerf:RULES.kerf*1000},m.carriers.segments||[]);
    if(m.hangers.installedLength===null)warnings.add(`${name}: chưa có dài ty, phiếu chưa gồm ty ren`);else if(m.hangers.installedLength>m.hangers.stock)warnings.add(`${name}: ty dài hơn cây ty`);
    else{const g=add('bar','Ty ren',rules?.rodSku||'','Cây',{stock:m.hangers.stock*1000,kerf:ROD_KERF*1000},Array(m.hangers.total).fill(m.hangers.installedLength));if(m.hangers.draft)g.draft=true;}
    for(const [label,part,sku] of [['V-góc',m.trims,rules?.wallSku],['Shadow',m.shadowTrims,rules?.shadowSku],['Mặt dựng',m.fascia,rules?.fasciaSku]])if(part?.segments?.length)add('bar',label,sku||'','Cây',{stock:(part.stock||3)*1000,kerf:RULES.kerf*1000,overlap:RULES.trimOverlap*1000,finish},part.segments);
    const piece=(label,sku,unit,quantity,factor=1)=>{if(!(quantity>0)||!(factor>0))return;const g=put(JSON.stringify(['piece',label,sku,unit,factor,pct]),()=>({kind:'piece',label,sku,unit,pct,factor,base:0,zones:new Set()}));g.base+=quantity;g.zones.add(name);};
    if(rules){const basis={hanger:m.hangers.total,carrierJoint:m.carriers.netCouplers,panelJoint:m.accessories.netSplicer,carrierMeter:Number(m.carriers.totalLen),panelMeter:Number(m.panels.totalLen),ceilingArea:m.ceilingArea,fasciaMeter:Number(m.fascia.totalLen)};for(const a of rules.accessories)piece(a.name,a.sku,a.unit,basis[a.basis],a.factor);}
    else{piece('Nối xương','','Cái',m.carriers.netCouplers);piece('Nối tấm','','Cái',m.accessories.netSplicer);piece('Nở đạn','','Cái',m.hangers.total);piece('Móc treo','','Cái',m.hangers.total);piece('Ecu/long đen','','Bộ',m.hangers.total,2);}
  }
  const lines=[],cuts=[];
  for(const g of groups.values()){
    if(g.kind==='piece'){const net=Math.ceil(g.base*g.factor-1e-9),q=Math.ceil(g.base*g.factor*(1+g.pct/100)-1e-9);lines.push({label:g.label,sku:g.sku,length:null,net,reserve:q-net,quantity:q,unit:g.unit});continue;}
    const list=unpack(g.lengths);if(!list.length)continue;let bought,bars;
    if(g.kind==='panel'){try{const r=panelPurchase([{pieces:list.map(l=>({len:l/1000}))}],g.extra.supply,0);bought=r.summary.filter(s=>!s.isExisting).map(s=>({length:s.length,quantity:s.quantity}));bars=r.stocks.map(s=>({length:s.length,cuts:s.cuts,left:s.remaining}));}catch(e){warnings.add(`${g.label}: không lập được phôi (${e.message})`);continue;}}
    else{const split=l=>g.extra.overlap?splitWithOverlap(l/1000,g.extra.stock/1000,g.extra.overlap/1000):splitRun(l/1000,g.extra.stock/1000);const p=packCuts(list.flatMap(split),g.extra.stock/1000,g.extra.kerf/1000);bought=[{length:g.extra.stock,quantity:p.count}];bars=p.bars.map(b=>({length:g.extra.stock,cuts:b.cuts.map(c=>Math.round(c*1000)),left:b.remaining*1000}));}
    // Thanh nhôm: +1 thanh dự phòng cho mỗi nhóm chiều dài (chốt 28/12/2026); xương, ty, V góc: hao hụt % một lần.
    const spare=g.kind==='panel'?new Map(bought.map(l=>[l.length,RULES.spare])):reserveBars(bought,g.pct),used=list.reduce((a,b)=>a+b,0),total=bought.reduce((n,l)=>n+l.length*l.quantity,0),waste=100*(1-used/total);
    for(const l of bought.sort((a,b)=>b.length-a.length)){const reserve=spare.get(l.length)||0;lines.push({label:g.label,sku:g.sku,finish:g.extra.finish||'',length:l.length,net:l.quantity,reserve,quantity:l.quantity+reserve,unit:g.unit,meters:l.length*(l.quantity+reserve)/1000,area:g.kind==='panel'?l.length*(l.quantity+reserve)*g.extra.width/1e6:null,draft:!!g.draft});}
    for(const p of patterns(bars))cuts.push({label:g.label,sku:g.sku,finish:g.extra.finish||'',...p});
    if(g.kind==='panel'){const long=bought.filter(l=>l.length>USUAL_MAX);if(long.length)warnings.add(`${g.label}: ${long.reduce((n,l)=>n+l.quantity,0)} thanh dài hơn 7 m (dài nhất ${Math.max(...long.map(l=>l.length))} mm); xác nhận xe chở với nhà máy trước khi đặt`);}
    if(g.kind==='panel'&&waste>8)warnings.add(`${g.label}: phôi đặt dư ${waste.toFixed(1)}% so với chiều dài lắp; xem lại chiều dài phôi nhỏ nhất/lớn nhất hoặc chọn "Cắt đúng chiều dài lắp"`);
  }
  return {lines,cuts,warnings:[...warnings]};
}
const name=l=>l.sku?`${l.label} [${l.sku}]`:l.label,num=(x,d)=>x===null||x===undefined?'':Number(x.toFixed(d));
export function orderRows(plan){return [['Vật tư','Màu','Chiều dài (mm)','SL tính','Dự phòng','SL ĐẶT','ĐVT','Tổng dài (m)','Diện tích (m²)','Ghi chú'],...plan.lines.map(l=>[name(l),l.finish||'',l.length??'',l.net,l.reserve,l.quantity,l.unit,num(l.meters,3),num(l.area,2),l.draft?'SƠ BỘ, hỏi khách dài ty':''])];}
export function orderCutRows(plan){return [['Vật tư','Màu','Cây (mm)','Số cây','Cách cắt (mm)','Dư mỗi cây (mm)'],...plan.cuts.map(c=>[name(c),c.finish||'',c.length,c.count,c.cuts,c.left])];}

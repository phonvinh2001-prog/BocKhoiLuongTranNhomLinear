// Pure quantity rules. Lengths in metres; no DOM or shared application state.
export const EPS = 1e-8;
// Quy tắc đã chốt với Phồn ngày 26/12/2026 (xem "Đặc tả logic bóc khối lượng trần nhôm Linear").
export const RULES = Object.freeze({
  edge: 0.1,          // e: đầu tuyến tới xương/ty đầu tiên
  threshold: 0.3,     // t: hở cuối lớn hơn mức này thì thêm 1 xương/ty
  kerf: 0.003,        // k: mạch cưa
  maxL: 7.0,          // Lmax: thanh nhôm dài nhất nhà máy làm
  minCut: 0.2,        // Lmin: đoạn thanh ngắn nhất
  roundTo: 0.01,      // làm tròn lên chiều dài đặt thanh
  spare: 1,           // +1 thanh dự phòng mỗi nhóm chiều dài
  waste: 0.03,        // hao hụt xương, ty, V góc
  hangerMaxGap: 1.2,  // hai ty liền nhau cách hơn mức này thì thêm 1 ty
  rodDefault: 1.0,    // Lty mặc định khi chưa có cao độ (số tạm)
  trimOverlap: 0.005, // a: chồng mí V góc tại mối nối
});
export function distribute(start, end, step, edge = RULES.edge, threshold = RULES.threshold) {
  if (![start,end,step,edge,threshold].every(Number.isFinite) || end <= start || step <= 0 || edge < 0) throw new Error('Khoảng rải không hợp lệ');
  const span = end - start;
  if (span < 2 * edge-EPS) throw new Error('Khoảng bố trí nhỏ hơn hai khoảng biên '+Math.round(edge*1000)+' mm');
  const out = [];
  for(let x=start+edge; x <= end-edge+EPS; x+=step) out.push(x);
  if(end-out.at(-1) > threshold+EPS) out.push(end-edge);
  return out;
}
export function splitRun(length, stock) {
  if(!Number.isFinite(length)||length<=0||!Number.isFinite(stock)||stock<=0) throw new Error('Chiều dài cây/đoạn không hợp lệ');
  const pieces=[];
  let remaining=length;
  while(remaining>stock+EPS){pieces.push(stock);remaining-=stock;}
  if(remaining>EPS) pieces.push(remaining);
  return pieces;
}
export function packCuts(lengths, stock, kerf = RULES.kerf) {
  if(!Number.isFinite(stock)||stock<=0||!Number.isFinite(kerf)||kerf<0) throw new Error('Quy cách cắt không hợp lệ');
  if(lengths.some(x=>!Number.isFinite(x)||x<=0||x>stock+EPS)) throw new Error('Đoạn cắt vượt chiều dài cây hoặc không hợp lệ');
  let bars=[];
  for(const len of [...lengths].sort((a,b)=>b-a)) {
    let target=bars.find(b=>Math.abs(b.remaining-len)<=EPS||b.remaining>=len+kerf-EPS);
    if(!target){target={cuts:[],remaining:stock,kerf:0};bars.push(target);}
    // A full-stock piece needs no saw cut. A cut exactly at the remaining end also consumes no kerf.
    const loss=Math.abs(target.remaining-len)<=EPS?0:Math.min(kerf,target.remaining-len);
    if(target.remaining < len+loss-EPS) throw new Error('Cây không đủ chiều dài cộng đường cắt');
    target.cuts.push(len);target.remaining-=len+loss;target.kerf+=loss;
  }
  let optimal=bars.length<=Math.ceil(lengths.reduce((s,x)=>s+x,0)/stock-EPS),nodes=0,exhausted=false;
  if(!optimal&&lengths.length<=22){const sorted=[...lengths].sort((a,b)=>b-a),bins=[];
    function search(i){if(++nodes>100000){exhausted=true;return;}if(i===sorted.length){bars=structuredClone(bins);return;}if(bins.length>=bars.length)return;const len=sorted[i],seen=new Set();
      for(const bin of bins){const key=bin.remaining.toFixed(9);if(seen.has(key))continue;seen.add(key);if(Math.abs(bin.remaining-len)>EPS&&bin.remaining<len+kerf-EPS)continue;const loss=Math.abs(bin.remaining-len)<=EPS?0:kerf;bin.cuts.push(len);bin.remaining-=len+loss;bin.kerf+=loss;search(i+1);bin.kerf-=loss;bin.remaining+=len+loss;bin.cuts.pop();if(exhausted)return;}
      if(bins.length+1<bars.length){const loss=Math.abs(stock-len)<=EPS?0:Math.min(kerf,stock-len);bins.push({cuts:[len],remaining:stock-len-loss,kerf:loss});search(i+1);bins.pop();}
    }search(0);optimal=!exhausted;
  }
  return {stock, bars,optimal,method:optimal?'PROVEN':'HEURISTIC', count:bars.length, used:lengths.reduce((s,x)=>s+x,0), purchased:bars.length*stock, remainder:bars.reduce((s,b)=>s+Math.max(0,b.remaining),0), kerf:bars.reduce((s,b)=>s+b.kerf,0)};
}
export function structureForRuns(runs, step, stock, edge=RULES.edge, threshold=RULES.threshold, maxGap=RULES.hangerMaxGap) {
  return runs.map(run=>{
    const pieces=splitRun(run.len,stock);
    let cursor=0;
    const joints=pieces.slice(0,-1).map(len=>(cursor+=len));
    const {positions:hangers,warnings}=hangersWithJoints(run.len,step,joints,edge,threshold,maxGap);
    return {...run,pieces,joints,hangers,warnings};
  });
}
// Bố trí dãy thanh theo trục V: n dãy, phần hở r chia đều hai bên (V góc che), trả về mép đầu mỗi dãy.
export function layoutStrips(v0, v1, pW, gW) {
  const W=v1-v0,M=pW+gW;
  if(!(W>0)||!(pW>0)||!(gW>=0))throw new Error('Kích thước rải thanh không hợp lệ');
  const n=Math.floor((W+gW)/M+EPS);
  if(n<1)return {n:0,r:W,starts:[]};
  const r=W-(n*pW+(n-1)*gW);
  return {n,r,starts:Array.from({length:n},(_,i)=>v0+r/2+i*M)};
}
// Chia đều tuyến dài hơn Lmax thành m = ceil(L/Lmax) đoạn bằng nhau.
export function splitEqual(len, maxL) {
  if(!Number.isFinite(len)||len<=0||!Number.isFinite(maxL)||maxL<=0)throw new Error('Chiều dài chia không hợp lệ');
  const m=Math.max(1,Math.ceil(len/maxL-EPS));
  return Array(m).fill(len/m);
}
// Ty thường theo quy tắc biên, rồi dời ty gần nhất (chưa bị dời) về mỗi mối nối xương.
export function hangersWithJoints(len, step, joints=[], edge=RULES.edge, threshold=RULES.threshold, maxGap=RULES.hangerMaxGap) {
  const base=distribute(0,len,step,edge,threshold).map(x=>({x,moved:false}));
  for(const j of joints){
    if(j<=EPS||j>=len-EPS)continue;
    let best=null;
    for(const h of base)if(!h.moved&&(!best||Math.abs(h.x-j)<Math.abs(best.x-j)-EPS))best=h;
    if(best){best.x=j;best.moved=true;}else base.push({x:j,moved:true});
  }
  let positions=base.map(h=>h.x).sort((a,b)=>a-b).filter((x,i,a)=>!i||Math.abs(x-a[i-1])>EPS);
  const warnings=[];const extra=[];
  for(let i=1;i<positions.length;i++)if(positions[i]-positions[i-1]>maxGap+EPS)extra.push((positions[i]+positions[i-1])/2);
  if(extra.length){warnings.push('Sau khi dời ty về mối nối xương có nhịp ty dài hơn '+Math.round(maxGap*1000)+' mm; đã thêm '+extra.length+' ty ở giữa');positions=[...positions,...extra].sort((a,b)=>a-b);}
  return {positions,warnings};
}
// Chia một cạnh V góc thành các đoạn theo cây, hai đoạn liền nhau chồng mí một đoạn overlap.
export function splitWithOverlap(len, stock, overlap=RULES.trimOverlap) {
  if(!Number.isFinite(len)||len<=0||!Number.isFinite(stock)||stock<=overlap)throw new Error('Quy cách V góc không hợp lệ');
  if(len<=stock+EPS)return [len];
  const q=Math.ceil((len-overlap)/(stock-overlap)-EPS);
  const last=len-(q-1)*(stock-overlap);
  return [...Array(q-1).fill(stock),last];
}
// Số cây ty: mỗi cây cắt p ty dài Lty; ty cuối mỗi cây được ngắn hơn đúng phần mạch cưa.
export function rodBars(count, length, stock, kerf=RULES.kerf, waste=RULES.waste) {
  if(!(length>0)||!(stock>0))throw new Error('Quy cách ty không hợp lệ');
  if(length>stock+EPS)return null;
  const perBar=Math.floor(stock/length+EPS);
  const bars=Math.ceil(count/perBar-EPS);
  return {perBar,bars,purchase:Math.ceil(bars*(1+waste)-EPS),shortest:perBar>1?length-(perBar-1)*kerf:length};
}
// Bảng đặt thanh: làm tròn lên roundTo, gom theo chiều dài, cộng dự phòng mỗi nhóm.
export function orderBars(lengths, roundTo=RULES.roundTo, spare=RULES.spare) {
  const groups=new Map();
  for(const l of lengths){const r=Math.round(Math.ceil(l/roundTo-1e-6)*roundTo*1e6)/1e6;groups.set(r,(groups.get(r)||0)+1);}
  return [...groups.entries()].sort((a,b)=>b[0]-a[0]).map(([length,installed])=>({length,installed,order:installed+spare}));
}
export function csvText(rows) {
  const cell=x=>{let s=String(x??'');if(/^[=+@-]/.test(s)&&!/^-[\d.]+$/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replaceAll('"','""')+'"':s;};
  return '\uFEFF'+rows.map(r=>r.map(cell).join(',')).join('\r\n');
}
export const escapeHTML = x => String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// Reserve is taken once on the total length and bought in the longest bar of the order,
// which can replace any shorter one. Rounding up every length separately over-orders.
export function reserveBars(lines,percent){
  if(!(percent>0)||!lines.length)return new Map();const total=lines.reduce((n,l)=>n+l.length*l.quantity,0),longest=Math.max(...lines.map(l=>l.length));
  return new Map([[longest,Math.ceil(total*percent/100/longest-1e-9)]]);
}

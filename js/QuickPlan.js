// Nhập mặt bằng nhanh trên điện thoại: đi quanh phòng, mỗi cạnh = hướng + chiều dài (mm).
// Không cần thao tác kiểu CAD. Kết quả là đa giác (mét) đưa vào cùng bộ máy tính đã chốt.
import { polygonError } from './CadGeometry.js';

// Trục Y của bản vẽ hướng xuống, nên "lên" là y âm.
export const DIRS = Object.freeze({
  R: { dx: 1, dy: 0, label: 'Phải', arrow: '→' },
  D: { dx: 0, dy: 1, label: 'Xuống', arrow: '↓' },
  L: { dx: -1, dy: 0, label: 'Trái', arrow: '←' },
  U: { dx: 0, dy: -1, label: 'Lên', arrow: '↑' },
});
const ORDER = ['R', 'D', 'L', 'U'];

// Hướng gợi ý cho cạnh tiếp theo: rẽ phải 90° so với cạnh trước (đi theo chiều kim đồng hồ).
export function nextDir(edges) {
  if (!edges.length) return 'R';
  const last = edges.at(-1).dir;
  return ORDER[(ORDER.indexOf(last) + 1) % 4];
}

// Đọc chiều dài: số thuần là mm; chấp nhận "6m", "600cm", "6000mm", dấu phẩy thập phân.
export function parseLengthMM(text) {
  const t = String(text ?? '').trim().toLowerCase().replace(',', '.').replace(/\s+/g, '');
  const m = t.match(/^(\d+(?:\.\d+)?)(mm|cm|m)?$/);
  if (!m) return null;
  const v = Number(m[1]) * ({ mm: 1, cm: 10, m: 1000 }[m[2] || 'mm']);
  return v > 0 ? v : null;
}

// Cạnh → đỉnh (mét). gap là khoảng hở (mm) giữa điểm cuối và điểm đầu.
export function traceEdges(edges) {
  let x = 0, y = 0;
  const pts = [{ x: 0, y: 0 }];
  for (const e of edges) {
    const d = DIRS[e.dir];
    if (!d || !(e.len > 0)) throw new Error('Cạnh không hợp lệ');
    x += d.dx * e.len; y += d.dy * e.len;
    pts.push({ x, y });
  }
  return { points: pts, gap: { dx: -x, dy: -y, len: Math.hypot(x, y) } };
}

// Gộp các cạnh liên tiếp cùng hướng, bỏ đỉnh thẳng hàng.
function simplify(points) {
  const out = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[(i - 1 + points.length) % points.length], b = points[i], c = points[(i + 1) % points.length];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) > 1e-9) out.push(b);
  }
  return out;
}

// Tạo đa giác kín. Khi còn hở, cạnh cuối tự khép (có thể là cạnh xiên) nếu autoClose = true.
export function buildPolygon(edges, { autoClose = true, tolerance = 1 } = {}) {
  if (edges.length < 2) return { error: 'Cần ít nhất 2 cạnh' };
  const { points, gap } = traceEdges(edges);
  const open = gap.len > tolerance;
  if (open && !autoClose) return { error: `Còn hở ${Math.round(gap.len)} mm`, gap };
  const ring = simplify(open ? points : points.slice(0, -1));
  const metres = ring.map(p => ({ x: p.x / 1000, y: p.y / 1000 }));
  const err = polygonError(metres) || selfIntersection(metres);
  if (err) return { error: err, gap };
  return { points: metres, gap, closedBy: open ? { dx: gap.dx, dy: gap.dy, len: gap.len } : null };
}

function selfIntersection(p) {
  const n = p.length, cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue;
    const a = p[i], b = p[(i + 1) % n], c = p[j], d = p[(j + 1) % n];
    const d1 = cross(c, d, a), d2 = cross(c, d, b), d3 = cross(a, b, c), d4 = cross(a, b, d);
    if (((d1 > 1e-12 && d2 < -1e-12) || (d1 < -1e-12 && d2 > 1e-12)) && ((d3 > 1e-12 && d4 < -1e-12) || (d3 < -1e-12 && d4 > 1e-12))) return 'Các cạnh cắt nhau; kiểm tra hướng hoặc chiều dài';
  }
  return null;
}

// Mặt bằng mẫu nhập theo mm, để bắt đầu nhanh rồi sửa từng cạnh.
export function templateEdges(kind, a = 6000, b = 4000) {
  if (kind === 'RECT') return [{ dir: 'R', len: a }, { dir: 'D', len: b }, { dir: 'L', len: a }, { dir: 'U', len: b }];
  if (kind === 'L') return [{ dir: 'R', len: a }, { dir: 'D', len: b / 2 }, { dir: 'L', len: a / 2 }, { dir: 'D', len: b / 2 }, { dir: 'L', len: a / 2 }, { dir: 'U', len: b }];
  return [];
}

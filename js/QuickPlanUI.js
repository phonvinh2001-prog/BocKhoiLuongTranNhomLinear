// Bảng "Nhập cạnh": vẽ mặt bằng trên điện thoại bằng hướng + chiều dài từng cạnh, không cần lệnh CAD.
import { DIRS, nextDir, parseLengthMM, traceEdges, buildPolygon, templateEdges } from './QuickPlan.js';
import { isPhone } from './MobileLayout.js';

const KEY = 'ALU_QUICK_EDGES';

export default class QuickPlanUI {
  constructor(app, cad, ui) {
    this.app = app; this.cad = cad; this.ui = ui;
    this.edges = this.load();
    this.allV = true;
    this.build();
    this.render();
    if (isPhone() && !app.state.projectZones?.length) this.show(true);
  }
  load() {
    try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); if (Array.isArray(v) && v.every(e => DIRS[e.dir])) return v; } catch {}
    return templateEdges('RECT', 6000, 4000);
  }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.edges)); } catch {} }
  build() {
    const tabs = document.querySelector('.mode-tabs');
    const free = document.getElementById('ui_free');
    if (!tabs || !free) return;
    const btn = document.createElement('button');
    btn.className = 'tab-btn'; btn.id = 'btn_tab_edges'; btn.type = 'button'; btn.textContent = 'Nhập cạnh';
    tabs.prepend(btn);
    const panel = document.createElement('div');
    panel.id = 'ui_edges'; panel.className = 'quick-plan hidden';
    panel.innerHTML = `
      <p class="qp-help">Đi quanh phòng theo chiều kim đồng hồ: mỗi cạnh chọn hướng và gõ chiều dài (mm, hoặc ghi 6m, 450cm). Cạnh cuối còn hở sẽ tự khép.</p>
      <div class="qp-templates">
        <label>Dài <input id="qp_a" inputmode="decimal" value="6000"></label>
        <label>Rộng <input id="qp_b" inputmode="decimal" value="4000"></label>
        <button type="button" data-tpl="RECT">Chữ nhật</button>
        <button type="button" data-tpl="L">Chữ L</button>
      </div>
      <svg id="qp_preview" class="qp-preview" role="img" aria-label="Xem trước mặt bằng"></svg>
      <ol id="qp_list" class="qp-list"></ol>
      <div class="qp-actions">
        <button type="button" id="qp_add">+ Thêm cạnh</button>
        <button type="button" id="qp_undo">Xóa cạnh cuối</button>
      </div>
      <label class="qp-check"><input type="checkbox" id="qp_allv" checked> Gán V góc cho mọi cạnh</label>
      <p id="qp_status" class="qp-status" role="status"></p>
      <button type="button" id="qp_apply" class="qp-apply">Dùng mặt bằng này và tính</button>`;
    free.after(panel);
    this.panel = panel;
    btn.addEventListener('click', () => this.show(true));
    for (const id of ['btn_tab_preset', 'btn_tab_free']) document.getElementById(id)?.addEventListener('click', () => this.show(false));
    panel.querySelectorAll('[data-tpl]').forEach(b => b.addEventListener('click', () => {
      const a = parseLengthMM(panel.querySelector('#qp_a').value), bb = parseLengthMM(panel.querySelector('#qp_b').value);
      if (!a || !bb) return this.status('Dài và rộng phải là số dương', true);
      this.edges = templateEdges(b.dataset.tpl, a, bb); this.changed();
    }));
    panel.querySelector('#qp_add').addEventListener('click', () => {
      this.edges.push({ dir: nextDir(this.edges), len: 0 }); this.changed();
      panel.querySelector('#qp_list li:last-child input')?.focus();
    });
    panel.querySelector('#qp_undo').addEventListener('click', () => { this.edges.pop(); this.changed(); });
    panel.querySelector('#qp_allv').addEventListener('change', e => { this.allV = e.target.checked; });
    panel.querySelector('#qp_apply').addEventListener('click', () => this.apply());
    panel.querySelector('#qp_list').addEventListener('click', e => {
      const li = e.target.closest('li'); if (!li) return; const i = Number(li.dataset.i);
      if (e.target.dataset.dir) { this.edges[i].dir = e.target.dataset.dir; this.changed(); }
      if (e.target.dataset.del !== undefined) { this.edges.splice(i, 1); this.changed(); }
    });
    panel.querySelector('#qp_list').addEventListener('change', e => {
      const li = e.target.closest('li'); if (!li || e.target.tagName !== 'INPUT') return;
      const v = parseLengthMM(e.target.value); const i = Number(li.dataset.i);
      if (!v) { e.target.classList.add('error'); return this.status('Cạnh ' + (i + 1) + ': chiều dài chưa hợp lệ', true); }
      this.edges[i].len = v; this.changed();
    });
  }
  show(on) {
    if (!this.panel) return;
    this.panel.classList.toggle('hidden', !on);
    document.body.classList.toggle('quick-plan-active', on);
    document.getElementById('btn_tab_edges')?.classList.toggle('active', on);
    if (on) {
      for (const id of ['ui_preset', 'ui_free']) { const el = document.getElementById(id); if (el) { el.classList.add('hidden'); el.style.display = 'none'; } }
      for (const id of ['btn_tab_preset', 'btn_tab_free']) document.getElementById(id)?.classList.remove('active');
    }
  }
  changed() { this.save(); this.render(); }
  status(text, error = false) { const el = this.panel?.querySelector('#qp_status'); if (el) { el.textContent = text; el.classList.toggle('error', error); } }
  render() {
    if (!this.panel) return;
    const list = this.panel.querySelector('#qp_list');
    list.innerHTML = this.edges.map((e, i) => `<li data-i="${i}"><span class="qp-n">${i + 1}</span><span class="qp-dirs">${Object.entries(DIRS).map(([k, d]) => `<button type="button" data-dir="${k}" class="${e.dir === k ? 'on' : ''}" aria-label="${d.label}" aria-pressed="${e.dir === k}">${d.arrow}</button>`).join('')}</span><input inputmode="decimal" value="${e.len ? Math.round(e.len) : ''}" placeholder="mm" aria-label="Chiều dài cạnh ${i + 1}"><button type="button" data-del class="qp-del" aria-label="Xóa cạnh ${i + 1}">✕</button></li>`).join('');
    this.preview();
    const ok = this.edges.filter(e => e.len > 0);
    if (ok.length !== this.edges.length) return this.status('Còn cạnh chưa có chiều dài');
    const r = buildPolygon(this.edges);
    if (r.error) return this.status(r.error, true);
    this.status(r.closedBy ? `Còn hở ${Math.round(r.closedBy.len)} mm: cạnh cuối sẽ tự khép về điểm đầu.` : 'Mặt bằng đã khép kín.');
  }
  preview() {
    const svg = this.panel.querySelector('#qp_preview');
    const edges = this.edges.filter(e => e.len > 0);
    if (!edges.length) { svg.innerHTML = ''; return; }
    const { points, gap } = traceEdges(edges);
    const xs = points.map(p => p.x), ys = points.map(p => p.y);
    const minX = Math.min(...xs), minY = Math.min(...ys), w = Math.max(...xs) - minX || 1, h = Math.max(...ys) - minY || 1;
    const W = 300, H = 170, pad = 22, k = Math.min((W - 2 * pad) / w, (H - 2 * pad) / h);
    const P = p => [pad + (p.x - minX) * k, pad + (p.y - minY) * k];
    const path = points.map((p, i) => (i ? 'L' : 'M') + P(p).map(v => v.toFixed(1)).join(' ')).join('');
    const close = gap.len > 1 ? `<path d="M${P(points.at(-1)).join(' ')}L${P(points[0]).join(' ')}" class="qp-close"/>` : '';
    const labels = points.slice(0, -1).map((p, i) => { const [x1, y1] = P(p), [x2, y2] = P(points[i + 1]); return `<text x="${((x1 + x2) / 2).toFixed(1)}" y="${((y1 + y2) / 2 + 4).toFixed(1)}">${i + 1}</text>`; }).join('');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = `<path d="${path}" class="qp-edge"/>${close}<circle cx="${P(points[0])[0]}" cy="${P(points[0])[1]}" r="4" class="qp-start"/>${labels}`;
  }
  apply() {
    if (this.edges.some(e => !(e.len > 0))) return this.status('Còn cạnh chưa có chiều dài', true);
    const r = buildPolygon(this.edges);
    if (r.error) return this.status(r.error, true);
    const ok = this.cad.useBoundary(r.points, 'Đã dùng mặt bằng nhập theo cạnh');
    if (!ok) return this.status(document.getElementById('cad_prompt')?.textContent || 'Mặt bằng chưa hợp lệ', true);
    if (this.allV) { this.app.state.edges.forEach(e => { e.type = 'WALL_V'; }); this.app.calculate(); }
    this.ui.refresh?.(); this.ui.fit?.();
    this.show(true);
    this.status(`Đã tính: ${this.app.state.strips.length} dãy thanh. Xem bản vẽ hoặc bảng khối lượng.`);
    document.dispatchEvent(new CustomEvent('quickplan:applied'));
  }
}

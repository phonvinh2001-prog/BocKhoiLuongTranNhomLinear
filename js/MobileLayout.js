// Bố cục điện thoại: một màn hình mỗi lúc, chuyển bằng thanh dưới cùng; kéo/chụm hai ngón để xem bản vẽ.
const VIEWS = [
  ['inspector', 'Nhập liệu'],
  ['drawing', 'Bản vẽ'],
  ['results', 'Khối lượng'],
  ['zones', 'Khu vực'],
];

export const isPhone = () => window.matchMedia?.('(max-width: 650px)').matches ?? false;

export default class MobileLayout {
  constructor(app, ui) {
    this.app = app; this.ui = ui; this.shell = document.querySelector('.workspace');
    if (!this.shell) return;
    const nav = document.createElement('nav');
    nav.className = 'mobile-nav'; nav.setAttribute('aria-label', 'Chuyển màn hình');
    nav.innerHTML = VIEWS.map(([v, label]) => `<button type="button" data-view="${v}">${label}</button>`).join('');
    document.body.append(nav);
    this.nav = nav;
    nav.addEventListener('click', e => { const v = e.target.closest('button')?.dataset.view; if (v) this.go(v); });
    document.addEventListener('quickplan:applied', () => { if (isPhone()) this.go('drawing'); });
    this.go('inspector');
    this.touch();
    this.selectOnFocus();
  }
  // Chạm vào ô số thì chọn sẵn số cũ, để gõ số mới thay thế chứ không bị dính vào (90006000).
  selectOnFocus() {
    document.addEventListener('focusin', e => {
      const el = e.target;
      if (!el || el.tagName !== 'INPUT' || el.id === 'cmd-input') return;
      const numeric = el.type === 'number' || ['decimal', 'numeric'].includes(el.inputMode) || el.closest('.quick-plan');
      if (!numeric || el.readOnly || el.disabled) return;
      const pick = () => { try { el.select(); el.setSelectionRange?.(0, el.value.length); } catch {} };
      pick(); setTimeout(pick, 0);
      // Trình duyệt điện thoại có thể bỏ vùng chọn ở lần nhả ngón đầu tiên; giữ lại một lần.
      el.addEventListener('mouseup', ev => { if (el.selectionStart === el.selectionEnd) { ev.preventDefault(); pick(); } }, { once: true });
    });
  }
  go(view) {
    for (const [v] of VIEWS) this.shell.classList.toggle('m-view-' + v, v === view);
    this.nav.querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.view === view));
    if (view === 'results' && isPhone()) this.shell.classList.remove('results-collapsed');
    if (view === 'drawing') requestAnimationFrame(() => { this.app.resize?.(); this.ui.fit?.(); });
    this.view = view;
  }
  // Một ngón kéo để dời bản vẽ, hai ngón chụm để phóng to/thu nhỏ. Chạm nhẹ vẫn là bấm (đổi viền cạnh).
  touch() {
    const el = this.app.cont, a = this.app;
    if (!el) return;
    let start = null;
    const pts = e => [...e.touches].map(t => ({ x: t.clientX, y: t.clientY }));
    el.addEventListener('touchstart', e => {
      const p = pts(e);
      start = { p, panX: a.state.panX, panY: a.state.panY, scale: a.state.scale, moved: false };
    }, { passive: true });
    el.addEventListener('touchmove', e => {
      if (!start || a.state.mode === 'DRAW') return;
      const p = pts(e);
      if (p.length === 1 && start.p.length === 1) {
        const dx = p[0].x - start.p[0].x, dy = p[0].y - start.p[0].y;
        if (!start.moved && Math.hypot(dx, dy) < 8) return;
        start.moved = true; e.preventDefault();
        a.state.panX = start.panX + dx; a.state.panY = start.panY + dy;
      } else if (p.length === 2 && start.p.length === 2) {
        e.preventDefault(); start.moved = true;
        const d0 = Math.hypot(start.p[0].x - start.p[1].x, start.p[0].y - start.p[1].y) || 1;
        const d1 = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
        const k = d1 / d0, r = el.getBoundingClientRect();
        const cx = (start.p[0].x + start.p[1].x) / 2 - r.left, cy = (start.p[0].y + start.p[1].y) / 2 - r.top;
        a.state.scale = start.scale * k;
        a.state.panX = cx - (cx - start.panX) * k; a.state.panY = cy - (cy - start.panY) * k;
      } else return;
      if (this.ui) this.ui.viewMode = 'MANUAL';
      a.draw();
    }, { passive: false });
    el.addEventListener('touchend', e => { if (!e.touches.length) start = null; else start = { p: pts(e), panX: a.state.panX, panY: a.state.panY, scale: a.state.scale, moved: true }; }, { passive: true });
  }
}

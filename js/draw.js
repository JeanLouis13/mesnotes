// Zone de dessin à main levée (souris, doigt ou stylet).
const Draw = (() => {
  const PENS = ['#202124', '#d93025', '#f29900', '#188038', '#1a73e8', '#9334e6', '#ffffff'];
  const SIZES = [3, 7, 14, 28];

  function open(existing) {
    return new Promise(async (resolve) => {
      const { h } = U;
      let color = PENS[0]; let size = SIZES[1]; let eraser = false;
      const strokes = []; let cur = null; let bg = null;
      if (existing) { try { bg = await createImageBitmap(existing); } catch (e) { bg = null; } }

      const canvas = h('canvas', { class: 'draw-canvas', 'aria-label': 'Zone de dessin' });
      const penBtns = PENS.map((c) => h('button', { class: 'pen' + (c === color ? ' on' : ''), style: { background: c }, title: 'Couleur du crayon', onclick: () => { color = c; eraser = false; refreshTools(); } }));
      const sizeBtns = SIZES.map((s) => h('button', { class: 'size' + (s === size ? ' on' : ''), title: 'Épaisseur ' + s, onclick: () => { size = s; refreshTools(); } }, h('span', { style: { width: Math.min(s, 22) + 'px', height: Math.min(s, 22) + 'px' } })));
      const eraserBtn = h('button', { class: 'tool', title: 'Gomme', onclick: () => { eraser = !eraser; refreshTools(); } }, '🧽');
      const undoBtn = h('button', { class: 'tool', title: 'Annuler le dernier trait (Ctrl+Z)', onclick: () => { strokes.pop(); redraw(); } }, '↶');
      const clearBtn = h('button', { class: 'tool', title: 'Tout effacer', onclick: () => { strokes.length = 0; bg = null; redraw(); } }, '🗑');
      const cancelBtn = h('button', { class: 'btn', onclick: () => close(null) }, 'Annuler');
      const okBtn = h('button', { class: 'btn primary', onclick: save }, 'Enregistrer');
      const ov = h('div', { class: 'draw-overlay', role: 'dialog', 'aria-label': 'Dessin' },
        h('div', { class: 'draw-bar' }, h('div', { class: 'pens' }, penBtns), h('div', { class: 'sizes' }, sizeBtns), eraserBtn, undoBtn, clearBtn,
          h('span', { class: 'grow' }), cancelBtn, okBtn),
        h('div', { class: 'draw-wrap' }, canvas));
      document.body.appendChild(ov);

      function refreshTools() {
        penBtns.forEach((b, i) => b.classList.toggle('on', !eraser && PENS[i] === color));
        sizeBtns.forEach((b, i) => b.classList.toggle('on', SIZES[i] === size));
        eraserBtn.classList.toggle('on', eraser);
      }
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      let W = 0; let H = 0;
      function fit() {
        const wrap = canvas.parentElement.getBoundingClientRect();
        W = Math.max(200, Math.floor(wrap.width)); H = Math.max(200, Math.floor(wrap.height));
        if (bg) { const r = Math.min(W / bg.width, H / bg.height, 1); }
        canvas.width = W * dpr; canvas.height = H * dpr; canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
        redraw();
      }
      function redraw() {
        const g = canvas.getContext('2d');
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
        if (bg) { const r = Math.min(W / bg.width, H / bg.height, 1); g.drawImage(bg, 0, 0, bg.width * r, bg.height * r); }
        for (const s of strokes) drawStroke(g, s);
      }
      function drawStroke(g, s) {
        g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = s.color; g.lineWidth = s.size;
        g.beginPath();
        s.pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
        if (s.pts.length === 1) g.lineTo(s.pts[0][0] + 0.1, s.pts[0][1]);
        g.stroke();
      }
      const pos = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
      canvas.addEventListener('pointerdown', (e) => {
        canvas.setPointerCapture(e.pointerId);
        cur = { color: eraser ? '#ffffff' : color, size: eraser ? size * 2 : size * (e.pointerType === 'pen' && e.pressure ? 0.5 + e.pressure : 1), pts: [pos(e)] };
        strokes.push(cur); redraw();
      });
      canvas.addEventListener('pointermove', (e) => { if (!cur) return; cur.pts.push(pos(e)); const g = canvas.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); drawStroke(g, { ...cur, pts: cur.pts.slice(-2) }); });
      const end = () => { cur = null; };
      canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
      const onKey = (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); strokes.pop(); redraw(); }
        if (e.key === 'Escape') { e.stopPropagation(); close(null); }
      };
      document.addEventListener('keydown', onKey, true);
      addEventListener('resize', fit);
      requestAnimationFrame(fit);

      function save() {
        if (!strokes.length && !bg) { close(null); return; }
        // On recadre sur la zone utilisée
        canvas.toBlob((b) => close(b), 'image/png');
      }
      function close(v) {
        document.removeEventListener('keydown', onKey, true);
        removeEventListener('resize', fit);
        ov.remove(); resolve(v);
      }
    });
  }
  return { open };
})();

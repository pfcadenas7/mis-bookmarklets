(() => {
  // Segunda pulsación del marcador: apaga el inspector.
  if (window.__inspectorFoco) { window.__inspectorFoco.off(); return; }

  const host = document.createElement('div');
  host.setAttribute('data-inspector-foco', '');
  host.style.cssText = 'all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483647';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>
    .box{position:fixed;border:3px solid #ff1f8e;box-shadow:0 0 0 2px #fff,0 0 12px #ff1f8e;border-radius:3px;pointer-events:none;display:none}
    .p{position:fixed;right:12px;bottom:12px;max-width:min(560px,calc(100vw - 24px));max-height:45vh;overflow:auto;
       background:#111;color:#eee;font:13px/1.45 Consolas,Menlo,monospace;padding:10px 12px;border-radius:8px;
       box-shadow:0 4px 18px rgba(0,0,0,.5);pointer-events:auto}
    .p.top{bottom:auto;top:12px}
    .bar{display:flex;gap:8px;align-items:center;margin-bottom:6px;font:600 12px system-ui,sans-serif;color:#aaa}
    .bar span{flex:1}
    .bar b{cursor:pointer;padding:0 6px;border:1px solid #555;border-radius:4px;color:#eee;user-select:none}
    .code{white-space:pre-wrap;word-break:break-all;background:#000;padding:6px 8px;border-radius:5px;margin-bottom:6px}
    .t{color:#7cc7ff}.a{color:#ffd479}.v{color:#a5e88a}.aria{color:#ff9de2}.miss{color:#ff6b6b;font-weight:700}
    .row{margin:1px 0}.k{color:#999}
    .w{color:#ff6b6b}.ok{color:#a5e88a}
  </style>
  <div class="box"></div>
  <div class="p" role="status" aria-live="off">
    <div class="bar"><span>Inspector de foco · Tab para navegar</span><b data-act="mv" title="Mover arriba/abajo">⇅</b><b data-act="x" title="Cerrar">✕</b></div>
    <div class="out">Enfoca un elemento con Tab…</div>
  </div>`;
  const box = root.querySelector('.box');
  const panel = root.querySelector('.p');
  const out = root.querySelector('.out');

  // Los botones del panel no deben robar el foco de la página.
  panel.addEventListener('mousedown', e => e.preventDefault());
  panel.addEventListener('click', e => {
    const act = e.target.getAttribute && e.target.getAttribute('data-act');
    if (act === 'x') off();
    if (act === 'mv') panel.classList.toggle('top');
  });

  // Atributos que definen el control (sin clases, estilos, data-*, etc.).
  const KEEP = ['href', 'role', 'tabindex', 'type', 'name', 'for', 'disabled', 'readonly', 'required',
    'checked', 'selected', 'multiple', 'contenteditable', 'popovertarget', 'alt', 'title', 'placeholder',
    'autocomplete', 'inert', 'hidden', 'id'];

  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const cut = (s, n = 80) => (s = String(s).replace(/\s+/g, ' ').trim()).length > n ? s.slice(0, n) + '…' : s;

  function implicitRole(el) {
    const t = el.localName, type = (el.getAttribute('type') || 'text').toLowerCase();
    if ((t === 'a' || t === 'area') && el.hasAttribute('href')) return 'link';
    if (t === 'button') return 'button';
    if (t === 'summary') return 'button (summary)';
    if (t === 'select') return el.multiple || el.size > 1 ? 'listbox' : 'combobox';
    if (t === 'textarea') return 'textbox';
    if (t === 'input') {
      return ({ checkbox: 'checkbox', radio: 'radio', range: 'slider', number: 'spinbutton', search: 'searchbox',
        button: 'button', submit: 'button', reset: 'button', image: 'button', hidden: '—' })[type]
        || (el.hasAttribute('list') ? 'combobox' : 'textbox');
    }
    if (t === 'iframe') return 'iframe';
    if (el.isContentEditable) return 'textbox (contenteditable)';
    return '';
  }

  function byId(el, id) {
    const r = el.getRootNode();
    return (r.getElementById ? r.getElementById(id) : null) || document.getElementById(id);
  }

  function accName(el) {
    const lb = el.getAttribute('aria-labelledby');
    if (lb) {
      const txt = lb.split(/\s+/).map(id => { const n = byId(el, id); return n ? n.textContent : `[#${id} no existe]`; }).join(' ');
      if (txt.trim()) return [cut(txt), 'aria-labelledby'];
    }
    const al = el.getAttribute('aria-label');
    if (al && al.trim()) return [cut(al), 'aria-label'];
    if (el.labels && el.labels.length) return [cut([...el.labels].map(l => l.textContent).join(' ')), '<label>'];
    if (el.localName === 'input' && /^(submit|reset|button)$/i.test(el.type) && el.value) return [cut(el.value), 'value'];
    if (el.localName === 'input' && el.type === 'image' && el.alt) return [cut(el.alt), 'alt'];
    if (!/^(input|select|textarea)$/.test(el.localName)) {
      let txt = el.textContent || '';
      if (!txt.trim()) txt = [...el.querySelectorAll('img[alt],svg[aria-label],[aria-label]')]
        .map(n => n.getAttribute('alt') || n.getAttribute('aria-label')).join(' ');
      if (txt.trim()) return [cut(txt), 'contenido'];
    }
    if (el.title) return [cut(el.title), 'title'];
    if (el.placeholder) return [cut(el.placeholder), 'placeholder (débil)'];
    return ['', ''];
  }

  function attrs(el) {
    const list = [];
    for (const a of el.attributes) {
      const n = a.name.toLowerCase();
      if (n.startsWith('aria-') || KEEP.includes(n)) list.push([n, a.value]);
    }
    return list;
  }

  function snippet(el, list) {
    let s = `<span class="t">&lt;${el.localName}</span>`;
    for (const [n, v] of list) {
      const cls = n.startsWith('aria-') ? 'aria' : 'a';
      s += ` <span class="${cls}">${esc(n)}</span>` + (v === '' ? '' : `=<span class="v">"${esc(cut(v, 60))}"</span>`);
    }
    if (el.localName === 'a' && !el.hasAttribute('href')) s += ` <span class="miss">⚠ sin href</span>`;
    return s + '<span class="t">&gt;</span>';
  }

  function warnings(el, role, name) {
    const w = [], t = el.localName, ti = el.getAttribute('tabindex');
    const native = /^(a|button|input|select|textarea|summary|area|iframe)$/.test(t);
    if (t === 'a' && !el.hasAttribute('href')) w.push('&lt;a&gt; sin href: no es un link nativo' + (ti !== null ? ' (enfocable solo por tabindex)' : ''));
    if (t === 'a' && /^\s*(#\s*$|javascript:)/i.test(el.getAttribute('href') || '')) w.push(`href="${esc(el.getAttribute('href'))}": actúa como botón, no como link`);
    if (!native && !el.getAttribute('role') && !el.isContentEditable) w.push(`&lt;${t}&gt; enfocable sin role`);
    if (ti !== null && +ti > 0) w.push(`tabindex="${esc(ti)}" positivo: altera el orden de foco`);
    if (el.closest('[aria-hidden="true"]')) w.push('Está dentro de aria-hidden="true"');
    if (!name) w.push('Sin nombre accesible');
    if (el.hasAttribute('aria-expanded') && !el.hasAttribute('aria-controls')) w.push('aria-expanded sin aria-controls (informativo)');
    for (const n of ['aria-controls', 'aria-describedby', 'aria-owns', 'aria-activedescendant']) {
      const v = el.getAttribute(n);
      if (v) for (const id of v.split(/\s+/)) if (!byId(el, id)) w.push(`${n} apunta a #${esc(id)} que no existe`);
    }
    return w;
  }

  let current = null;
  function render(el) {
    current = el;
    const list = attrs(el);
    const exp = el.getAttribute('role');
    const imp = implicitRole(el);
    const role = exp || imp || '(ninguno)';
    const [name, src] = accName(el);
    const w = warnings(el, role, name);
    const rows = [
      ['Rol', exp ? `<span class="aria">${esc(exp)}</span> (explícito${imp ? `, nativo: ${esc(imp)}` : ''})` : esc(role) + (imp ? ' (nativo)' : '')],
      ['Nombre', name ? `"${esc(name)}" <span class="k">← ${esc(src)}</span>` : '<span class="miss">(vacío)</span>'],
    ];
    if (el.localName === 'a' || el.localName === 'area') rows.push(['href', el.hasAttribute('href') ? '<span class="ok">sí</span>' : '<span class="miss">NO</span>']);
    if (el.hasAttribute('tabindex')) rows.push(['tabindex', esc(el.getAttribute('tabindex'))]);
    const ariaList = list.filter(([n]) => n.startsWith('aria-'));
    rows.push(['ARIA', ariaList.length ? ariaList.map(([n, v]) => `<span class="aria">${esc(n)}</span>="${esc(cut(v, 50))}"`).join(', ') : '<span class="k">ninguno</span>']);
    out.innerHTML = `<div class="code">${snippet(el, list)}</div>`
      + rows.map(([k, v]) => `<div class="row"><span class="k">${k}:</span> ${v}</div>`).join('')
      + (w.length ? w.map(x => `<div class="row w">⚠ ${x}</div>`).join('') : '');
    place();
    avoidOverlap();
    console.log('%c[Inspector de foco]', 'color:#ff1f8e;font-weight:bold', el.cloneNode(false).outerHTML, el);
  }

  function place() {
    if (!current || !current.isConnected) { box.style.display = 'none'; return; }
    const r = current.getBoundingClientRect();
    Object.assign(box.style, { display: 'block', left: r.left - 4 + 'px', top: r.top - 4 + 'px', width: r.width + 2 + 'px', height: r.height + 2 + 'px' });
  }
  function avoidOverlap() {
    // Si el panel tapa el elemento enfocado, pásalo al otro extremo (una sola vez por foco).
    const r = current.getBoundingClientRect(), p = panel.getBoundingClientRect();
    if (r.bottom > p.top && r.top < p.bottom && r.right > p.left && r.left < p.right) panel.classList.toggle('top');
  }

  function onFocus(e) {
    const el = e.composedPath ? e.composedPath()[0] : e.target; // atraviesa Shadow DOM
    if (!el || el === host || !(el instanceof Element) || el === document.body) return;
    render(el);
  }
  let raf = 0;
  const onMove = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(place); };

  document.addEventListener('focusin', onFocus, true);
  window.addEventListener('scroll', onMove, true);
  window.addEventListener('resize', onMove);
  const tick = setInterval(place, 500); // sigue elementos que se mueven por animaciones

  function off() {
    document.removeEventListener('focusin', onFocus, true);
    window.removeEventListener('scroll', onMove, true);
    window.removeEventListener('resize', onMove);
    clearInterval(tick);
    host.remove();
    delete window.__inspectorFoco;
  }
  window.__inspectorFoco = { off };

  document.documentElement.appendChild(host);
  let a = document.activeElement;
  while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement;
  if (a && a !== document.body) render(a);
})();

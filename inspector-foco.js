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
    .w{color:#ff6b6b}.n{color:#ffb454;font-weight:700}.ok{color:#a5e88a}
    .p a{color:#7cc7ff}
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
    return (r.getElementById ? r.getElementById(id) : null) || el.ownerDocument.getElementById(id);
  }

  // Por qué un nodo no llega al árbol de accesibilidad ('' si sí llega).
  function hiddenReason(n) {
    if (n.getAttribute('aria-hidden') === 'true') return 'tiene aria-hidden="true"';
    const cs = n.ownerDocument.defaultView.getComputedStyle(n);
    if (cs.display === 'none') return n.hasAttribute('hidden') ? 'está oculto con el atributo hidden' : 'está con display:none';
    if (cs.contentVisibility === 'hidden') return 'está con content-visibility:hidden';
    return '';
  }
  const invisible = n => /^(hidden|collapse)$/.test(n.ownerDocument.defaultView.getComputedStyle(n).visibility);

  function childNodesOf(n) {
    if (n.localName === 'slot') { const as = n.assignedNodes(); if (as.length) return as; }
    return [...(n.shadowRoot || n).childNodes];
  }

  function pseudo(n, which) {
    const c = n.ownerDocument.defaultView.getComputedStyle(n, which).content;
    const m = /^"((?:[^"\\]|\\.)*)"(?:\s*\/\s*"((?:[^"\\]|\\.)*)")?$/.exec(c || '');
    if (!m) return '';
    const txt = m[2] !== undefined ? m[2] : m[1];
    return /^[\uE000-\uF8FF\s]*$/.test(txt) ? '' : txt; // glifos de icon fonts
  }

  // Lo que un nodo oculto "habría" aportado, para avisarlo.
  function potential(n) {
    const out = [], tag = x => `&lt;${x.localName}&gt;`;
    for (const x of [n, ...n.querySelectorAll('*')]) {
      for (const at of ['aria-label', 'alt', 'title']) {
        const v = x.getAttribute(at);
        if (v && v.trim()) out.push(`${tag(x)} tiene ${at}="${esc(cut(v, 50))}"`);
      }
    }
    const t = (n.textContent || '').trim();
    if (t) out.push(`${tag(n)} tiene el texto "${esc(cut(t, 50))}"`);
    return out;
  }

  // Texto que aporta un elemento descendiente al nombre "por contenido".
  function fromNode(n, lost) {
    if (n.nodeType === 3) return n.nodeValue;
    if (n.nodeType !== 1 || /^(script|style|noscript|template)$/.test(n.localName)) return '';
    const why = hiddenReason(n);
    if (why) {
      for (const what of potential(n)) lost.push(`${what}, pero ${n.hasAttribute('aria-hidden') && why.includes('aria-hidden') ? why : `&lt;${n.localName}&gt; ${why}`}`);
      return '';
    }
    const unseen = invisible(n);
    let txt = '';
    const lb = n.getAttribute('aria-labelledby'), al = n.getAttribute('aria-label');
    if (!unseen && lb) txt = lb.split(/\s+/).map(id => { const r = byId(n, id); return r ? r.textContent : ''; }).join(' ');
    if (!unseen && !txt.trim() && al) txt = al;
    if (!txt.trim()) {
      if (n.localName === 'img' || n.localName === 'area') {
        if (!unseen) txt = n.getAttribute('alt') || '';
        if (n.getAttribute('alt') === '') lost.push('&lt;img&gt; tiene alt="" (se trata como decorativa)');
        else if (!n.hasAttribute('alt')) lost.push('&lt;img&gt; sin atributo alt');
      } else if (n.localName === 'svg') {
        const t = n.querySelector(':scope > title');
        if (t && !unseen) txt = t.textContent;
      } else if (n.localName === 'input' && /^(submit|reset|button)$/.test(n.type)) {
        if (!unseen) txt = n.value;
      } else {
        txt = fromContent(n, lost, unseen);
      }
    }
    if (!txt.trim() && !unseen && n.title) txt = n.title;
    if (unseen && !txt.trim() && (n.textContent || '').trim()) lost.push(`&lt;${n.localName}&gt; tiene el texto "${esc(cut(n.textContent, 50))}", pero está con visibility:hidden`);
    const display = n.ownerDocument.defaultView.getComputedStyle(n).display;
    return display === 'inline' || display === 'contents' ? txt : ` ${txt} `;
  }

  function fromContent(n, lost, unseen) {
    let txt = unseen ? '' : pseudo(n, '::before');
    for (const c of childNodesOf(n)) if (!(unseen && c.nodeType === 3)) txt += fromNode(c, lost);
    return unseen ? txt : txt + pseudo(n, '::after');
  }

  // Devuelve [nombre, origen, notas de lo que se perdió].
  function accName(el) {
    const lost = [];
    if (el.getAttribute('aria-hidden') === 'true') {
      for (const what of potential(el)) lost.push(`${what}, pero tiene aria-hidden="true"`);
      return ['', '', lost];
    }
    const hiddenRef = (n, what) => {
      for (let x = n; x && x.nodeType === 1; x = x.parentElement) {
        const why = hiddenReason(x) || (invisible(x) ? 'está con visibility:hidden' : '');
        if (why) return `${what} (oculto, aunque el árbol igual lo usa)`;
      }
      return what;
    };
    const lb = el.getAttribute('aria-labelledby');
    if (lb) {
      const refs = lb.split(/\s+/).filter(Boolean).map(id => byId(el, id));
      const txt = refs.map(n => n ? (n.getAttribute('aria-label') || n.textContent || n.getAttribute('alt') || '') : '').join(' ');
      if (txt.trim()) return [cut(txt), refs.reduce((s, n) => n && s === 'aria-labelledby' ? hiddenRef(n, s) : s, 'aria-labelledby'), lost];
    }
    const al = el.getAttribute('aria-label');
    if (al && al.trim()) return [cut(al), 'aria-label', lost];
    if (el.labels && el.labels.length) {
      const txt = [...el.labels].map(l => l.textContent).join(' ');
      if (txt.trim()) return [cut(txt), hiddenRef(el.labels[0], '<label>'), lost];
    }
    const t = el.localName;
    if (t === 'input' && /^(submit|reset|button)$/i.test(el.type) && el.value) return [cut(el.value), 'value', lost];
    if ((t === 'img' || t === 'area' || (t === 'input' && el.type === 'image')) && el.getAttribute('alt')?.trim()) return [cut(el.getAttribute('alt')), 'alt', lost];
    if (!/^(input|select|textarea|img|iframe)$/.test(t)) {
      const txt = fromContent(el, lost, false);
      if (txt.trim()) return [cut(txt), 'contenido', lost];
    }
    if (el.title) return [cut(el.title), 'title', lost];
    if (el.getAttribute('placeholder')) return [cut(el.getAttribute('placeholder')), 'placeholder (débil)', lost];
    return ['', '', lost];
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
    const [name, src, lost] = accName(el);
    const notes = name ? [] : [...new Set(lost)];
    const frames = framesOf(el);
    const w = warnings(el, role, name);
    const rows = [
      ['Rol', exp ? `<span class="aria">${esc(exp)}</span> (explícito${imp ? `, nativo: ${esc(imp)}` : ''})` : esc(role) + (imp ? ' (nativo)' : '')],
      ['Nombre', name ? `"${esc(name)}" <span class="k">← ${esc(src)}</span>` : '<span class="miss">(vacío)</span>'],
    ];
    if (el.localName === 'a' || el.localName === 'area') rows.push(['href', el.hasAttribute('href') ? '<span class="ok">sí</span>' : '<span class="miss">NO</span>']);
    if (frames.length) rows.push(['iframe', esc(cut(frames.map(f => f.title || f.name || f.id || f.getAttribute('src') || '(sin título)').join(' › '), 100))]);
    if (el.hasAttribute('tabindex')) rows.push(['tabindex', esc(el.getAttribute('tabindex'))]);
    const ariaList = list.filter(([n]) => n.startsWith('aria-'));
    rows.push(['ARIA', ariaList.length ? ariaList.map(([n, v]) => `<span class="aria">${esc(n)}</span>="${esc(cut(v, 50))}"`).join(', ') : '<span class="k">ninguno</span>']);
    out.innerHTML = `<div class="code">${snippet(el, list)}</div>`
      + rows.map(([k, v]) => `<div class="row"><span class="k">${k}:</span> ${v}</div>`).join('')
      + notes.map(x => `<div class="row n">Note: ${x}</div>`).join('')
      + (w.length ? w.map(x => `<div class="row w">⚠ ${x}</div>`).join('') : '');
    place();
    avoidOverlap();
    console.log('%c[Inspector de foco]', 'color:#ff1f8e;font-weight:bold', el.cloneNode(false).outerHTML, el);
  }

  // iframes que contienen al elemento, del más externo al más interno.
  function framesOf(el) {
    const list = [];
    try {
      for (let f = el.ownerDocument.defaultView.frameElement; f; f = f.ownerDocument.defaultView.frameElement) list.unshift(f);
    } catch (e) { /* sin acceso */ }
    return list;
  }

  // Rectángulo en coordenadas de la ventana principal.
  function rectOf(el) {
    const r = el.getBoundingClientRect();
    let left = r.left, top = r.top;
    for (const f of framesOf(el)) {
      const fr = f.getBoundingClientRect(), cs = f.ownerDocument.defaultView.getComputedStyle(f);
      left += fr.left + f.clientLeft + parseFloat(cs.paddingLeft);
      top += fr.top + f.clientTop + parseFloat(cs.paddingTop);
    }
    return { left, top, width: r.width, height: r.height, right: left + r.width, bottom: top + r.height };
  }

  function place() {
    if (!current || !current.isConnected) { box.style.display = 'none'; return; }
    const r = rectOf(current);
    Object.assign(box.style, { display: 'block', left: r.left - 4 + 'px', top: r.top - 4 + 'px', width: r.width + 2 + 'px', height: r.height + 2 + 'px' });
  }
  function avoidOverlap() {
    // Si el panel tapa el elemento enfocado, pásalo al otro extremo (una sola vez por foco).
    const r = rectOf(current), p = panel.getBoundingClientRect();
    if (r.bottom > p.top && r.top < p.bottom && r.right > p.left && r.left < p.right) panel.classList.toggle('top');
  }

  // Elemento realmente enfocado, atravesando Shadow DOM e iframes del mismo origen.
  function deepActive() {
    let a = document.activeElement;
    for (;;) {
      if (!a) return null;
      if (a.shadowRoot && a.shadowRoot.activeElement) { a = a.shadowRoot.activeElement; continue; }
      if (a.localName === 'iframe' || a.localName === 'frame') {
        let d = null;
        try { d = a.contentDocument; } catch (e) { /* otro origen */ }
        if (d && d.activeElement && d.activeElement !== d.body && d.activeElement !== d.documentElement) { a = d.activeElement; continue; }
      }
      return a;
    }
  }

  function blockedFrame(el) {
    if (!/^i?frame$/.test(el.localName)) return false;
    try { return !el.contentDocument; } catch (e) { return true; }
  }

  let last = null;
  function check() {
    const el = deepActive();
    if (!el || el === host || el === el.ownerDocument.body || el === el.ownerDocument.documentElement) return;
    if (el === last) return;
    last = el;
    render(el);
    if (blockedFrame(el)) {
      const url = /^https?:/i.test(el.src) ? `<br><a href="${esc(el.src)}" target="_blank" rel="noopener">Abrir el iframe en otra pestaña</a> y activar ahí el inspector.` : '';
      out.insertAdjacentHTML('afterbegin', `<div class="row n">Note: iframe de otro origen; el navegador no deja inspeccionar sus controles desde aquí.${url}</div>`);
    }
  }
  const onMove = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(place); };
  let raf = 0;

  // El sondeo cubre los focos dentro de iframes, que no emiten eventos en la página principal.
  const poll = setInterval(check, 120);
  document.addEventListener('focusin', check, true);
  window.addEventListener('scroll', onMove, true);
  window.addEventListener('resize', onMove);
  const tick = setInterval(place, 250); // sigue elementos que se mueven (animaciones, scroll en iframes)

  function off() {
    document.removeEventListener('focusin', check, true);
    clearInterval(poll);
    window.removeEventListener('scroll', onMove, true);
    window.removeEventListener('resize', onMove);
    clearInterval(tick);
    host.remove();
    delete window.__inspectorFoco;
  }
  window.__inspectorFoco = { off };

  document.documentElement.appendChild(host);
  check();
})();

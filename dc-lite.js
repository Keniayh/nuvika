/* dc-lite: motor mínimo que dibuja los diseños del prototipo (formato .dc) en cualquier navegador.
   Soporta {{ruta}}, <sc-for list as>, <sc-if value>, onClick/onInput y setState con nuevo render.
   Después de cada render cambia las ilustraciones por fotos reales cuando hay una en FOTOS. */
(function () {
  'use strict';
  class DCLogic {
    constructor(props) { this.props = props || {}; this.state = {}; }
    setState(patch) {
      this.state = Object.assign({}, this.state, typeof patch === 'function' ? patch(this.state) : patch);
      if (this.__render) this.__render();
    }
  }
  window.DCLogic = DCLogic;

  const HOLE = /\{\{\s*([^}]+?)\s*\}\}/g;
  const ONLY = /^\{\{\s*([^}]+?)\s*\}\}$/;

  function get(scope, path) {
    path = path.trim();
    if (path === 'true') return true;
    if (path === 'false') return false;
    let v = scope;
    for (const k of path.split('.')) { if (v == null) return undefined; v = v[k]; }
    return v;
  }
  const str = (v) => (v == null || v === false ? '' : String(v));
  const interp = (text, scope) => text.replace(HOLE, (_, p) => str(get(scope, p)));

  const SVGNS = 'http://www.w3.org/2000/svg';
  function render(node, scope, out, ns) {
    if (node.nodeType === 3) { out.appendChild(document.createTextNode(interp(node.nodeValue, scope))); return; }
    if (node.nodeType !== 1) return;
    const tag = node.tagName.toLowerCase();
    if (tag === 'sc-for') {
      const m = (node.getAttribute('list') || '').match(ONLY);
      const list = m ? get(scope, m[1]) : null;
      const as = node.getAttribute('as') || 'item';
      (Array.isArray(list) ? list : []).forEach((item, i) => {
        const s = Object.create(scope); s[as] = item; s.$index = i;
        node.childNodes.forEach((c) => render(c, s, out, ns));
      });
      return;
    }
    if (tag === 'sc-if') {
      const m = (node.getAttribute('value') || '').match(ONLY);
      if (m && get(scope, m[1])) node.childNodes.forEach((c) => render(c, scope, out, ns));
      return;
    }
    const inSvg = ns || tag === 'svg';
    const el = inSvg ? document.createElementNS(SVGNS, node.tagName) : document.createElement(tag);
    for (const a of node.attributes) {
      const name = a.name;
      if (/^hint-/.test(name)) continue;
      if (/^on[a-z]+$/i.test(name)) {
        const m = a.value.match(ONLY);
        const fn = m ? get(scope, m[1]) : null;
        if (typeof fn === 'function') (el.__h = el.__h || {})[name.slice(2).toLowerCase()] = fn;
        continue;
      }
      el.setAttribute(name, interp(a.value, scope));
    }
    const src = tag === 'template' ? node.content : node;
    src.childNodes.forEach((c) => render(c, scope, el, inSvg && tag !== 'foreignobject'));
    bind(el, el.__h);
    out.appendChild(el);
  }

  // Un solo listener real por tipo de evento; el manejador se cambia en cada render.
  function bind(el, h) {
    el.__h = h || {};
    el.__hl = el.__hl || {};
    Object.keys(el.__h).forEach((k) => {
      if (el.__hl[k]) return;
      el.__hl[k] = true;
      el.addEventListener(k, (e) => { const f = el.__h && el.__h[k]; if (f) return f(e); });
    });
  }

  // Actualiza el DOM existente en lugar de reemplazarlo: las animaciones no se repiten,
  // el foco y lo escrito se conservan y las fotos ya cargadas no parpadean.
  const KEEP = { srcset: 1, sizes: 1, 'data-foto': 1 };
  function morph(a, b) {
    const ac = [...a.childNodes], bc = [...b.childNodes];
    bc.forEach((y, i) => {
      const x = ac[i];
      if (!x) { a.appendChild(y); return; }
      if (x.nodeType !== y.nodeType || x.nodeName !== y.nodeName) { a.replaceChild(y, x); return; }
      if (x.nodeType === 3) { if (x.nodeValue !== y.nodeValue) x.nodeValue = y.nodeValue; return; }
      if (x.nodeType !== 1) return;
      const foto = x.tagName === 'IMG' && x.dataset.foto && x.getAttribute('data-label') === y.getAttribute('data-label');
      for (const at of [...x.attributes]) {
        if (y.hasAttribute(at.name) || KEEP[at.name] || (at.name === 'open' && x.tagName === 'DETAILS')) continue;
        x.removeAttribute(at.name);
      }
      for (const at of y.attributes) {
        if (foto && at.name === 'src') continue;
        if (x.getAttribute(at.name) !== at.value) x.setAttribute(at.name, at.value);
      }
      if ((x.tagName === 'INPUT' || x.tagName === 'TEXTAREA') && x !== document.activeElement && y.hasAttribute('value') && x.value !== y.getAttribute('value')) x.value = y.getAttribute('value');
      bind(x, y.__h);
      morph(x, y);
    });
    for (let i = ac.length - 1; i >= bc.length; i--) a.removeChild(ac[i]);
  }

  // Fotos reales (Unsplash; antes Pexels) con respaldo a la ilustración si no cargan.
  const FOTOS = window.FOTOS || {};
  const url = (id, w) => typeof id === 'string'
    ? `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=72`
    : `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=${w}`;
  function fotos(root) {
    root.querySelectorAll('img[data-label]').forEach((img) => {
      const id = FOTOS[(img.dataset.label || '').toLowerCase().trim()];
      if (!id || img.dataset.foto === String(id)) return;
      const ilus = img.getAttribute('src');
      img.dataset.foto = String(id);
      img.addEventListener('error', () => { img.src = ilus; img.removeAttribute('srcset'); }, { once: true });
      const ancho = img.closest('[data-banner]') ? [1200, 2000] : [500, 900];
      img.src = url(id, ancho[1]);
      img.srcset = `${url(id, ancho[0])} ${ancho[0]}w, ${url(id, ancho[1])} ${ancho[1]}w`;
      img.sizes = img.closest('[data-banner]') ? '100vw' : '(min-width: 900px) 30vw, 50vw';
    });
  }

  window.mountDC = function (tplId, mountId, Component, props) {
    const tpl = document.getElementById(tplId);
    const mount = document.getElementById(mountId);
    const comp = new Component(props || {});
    comp.__render = () => {
      // conservar foco y texto de campos durante el nuevo render
      const act = document.activeElement;
      const key = act && act.closest && act.closest('#' + mountId) && (act.getAttribute('aria-label') || act.getAttribute('placeholder') || act.type);
      const vals = {};
      mount.querySelectorAll('input, select, textarea').forEach((f, i) => { vals[i + '|' + (f.getAttribute('aria-label') || f.type)] = f.value; });
      const sel = act && 'selectionStart' in act ? [act.selectionStart, act.selectionEnd] : null;
      const frag = document.createDocumentFragment();
      const scope = comp.renderVals();
      tpl.content.childNodes.forEach((c) => render(c, scope, frag));
      if (mount.__dc) morph(mount, frag); else { mount.replaceChildren(frag); mount.__dc = true; }
      mount.querySelectorAll('input, select, textarea').forEach((f, i) => { const v = vals[i + '|' + (f.getAttribute('aria-label') || f.type)]; if (v != null && f.type !== 'checkbox') f.value = v; });
      if (key) {
        const again = [...mount.querySelectorAll('input, select, textarea, button')].find((f) => (f.getAttribute('aria-label') || f.getAttribute('placeholder') || f.type) === key);
        if (again) { again.focus({ preventScroll: true }); if (sel && 'setSelectionRange' in again) try { again.setSelectionRange(sel[0], sel[1]); } catch (e) {} }
      }
      fotos(mount);
    };
    comp.__render();
    return comp;
  };
})();

// Shared helpers for every page. No inline scripts/styles anywhere (the server's security policy forbids them),
// and page content is always built as TEXT, never as raw HTML, so user-supplied data cannot inject code.
(function () {
  'use strict';
  const HOME = { SUPER_ADMIN: '/owner.html', INSTITUTION_ADMIN: '/institution.html', LECTURER: '/lecturer.html', STUDENT: '/student.html' };

  // h('div', { class: 'card', onclick: fn }, 'text', childElement, ...)
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === false || v === null || v === undefined) continue;
      if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'class') el.className = v;
      else if (k === 'value') el.value = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    const add = (kid) => {
      if (kid === null || kid === undefined || kid === false) return;
      if (Array.isArray(kid)) kid.forEach(add);
      else el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    };
    kids.forEach(add);
    return el;
  }
  const clear = (el) => { while (el.firstChild) el.removeChild(el.firstChild); return el; };
  const mount = (el, ...kids) => { clear(el).append(...kids.flat().filter(Boolean)); };

  function toast(message, type) {
    const box = document.getElementById('toasts');
    if (!box) return;
    const t = h('div', { class: 'toast ' + (type || ''), role: 'status' }, message);
    box.append(t);
    setTimeout(() => t.remove(), type === 'err' ? 6000 : 3500);
  }

  async function api(method, path, body) {
    const token = await window.IAMSAuth.getToken();
    if (!token) {
      // On an app page: go to the login page and stop (the promise never settles, so nothing else runs).
      if (location.pathname !== '/' && location.pathname !== '/index.html') { location.href = '/'; return new Promise(() => {}); }
      const err = new Error('Not signed in'); err.status = 401; throw err;
    }
    const res = await fetch('/api/v1' + path, {
      method,
      headers: { Authorization: 'Bearer ' + token, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401) {
      await window.IAMSAuth.signOut();
      if (location.pathname !== '/' && location.pathname !== '/index.html') { location.href = '/?expired=1'; return new Promise(() => {}); }
      const err = new Error('Please sign in again.'); err.status = 401; throw err;
    }
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      const err = new Error((json && json.message) || 'Request failed');
      err.code = json && json.error; err.status = res.status;
      throw err;
    }
    return json.data;
  }

  // Downloads a CSV (needs the sign-in header, so a plain link would not work).
  async function downloadCsv(path, filename) {
    const token = await window.IAMSAuth.getToken();
    const res = await fetch('/api/v1' + path, { headers: { Authorization: 'Bearer ' + token } });
    if (!res.ok) throw new Error('Could not download the file.');
    const url = URL.createObjectURL(await res.blob());
    const a = h('a', { href: url, download: filename });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  // Runs an action, shows success/error as a toast, and keeps the button from being double-clicked.
  function action(btn, fn, okMessage) {
    return async (ev) => {
      if (ev && ev.preventDefault) ev.preventDefault();
      if (btn && btn.disabled) return;
      if (btn) btn.disabled = true;
      try {
        const r = await fn();
        if (okMessage) toast(okMessage, 'ok');
        return r;
      } catch (e) {
        toast(e.message || 'Something went wrong.', 'err');
      } finally {
        if (btn) btn.disabled = false;
      }
    };
  }

  function field(label, input, hint) {
    const id = 'f' + Math.random().toString(36).slice(2, 8);
    input.id = id;
    return h('div', null, h('label', { for: id }, label), input, hint ? h('div', { class: 'muted small' }, hint) : null);
  }

  function table(headers, rows) {
    return h('div', { class: 'table-wrap' }, h('table', null,
      h('thead', null, h('tr', null, headers.map((x) => h('th', null, x)))),
      h('tbody', null, rows.length ? rows.map((r) => h('tr', null, r.map((c) => h('td', null, c)))) : h('tr', null, h('td', { colspan: headers.length, class: 'muted' }, 'Nothing here yet.')))));
  }

  const badge = (text, kind) => h('span', { class: 'badge badge-' + (kind || 'neutral') }, text);
  const fmtTime = (iso) => (iso ? new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '-');

  function tabs(container, defs, initial) {
    const nav = h('div', { class: 'tabs', role: 'tablist' });
    const body = h('div');
    let current = null;
    const buttons = {};
    async function open(name) {
      current = name;
      for (const [n, b] of Object.entries(buttons)) b.setAttribute('aria-selected', String(n === name));
      if (buttons[name].scrollIntoView) buttons[name].scrollIntoView({ inline: 'center', block: 'nearest' });
      mount(body, h('p', { class: 'muted' }, 'Loading...'));
      try { await defs[name](body); } catch (e) { mount(body, h('div', { class: 'notice bad' }, e.message)); }
    }
    for (const name of Object.keys(defs)) {
      buttons[name] = h('button', { class: 'tab', role: 'tab', 'aria-selected': 'false', onclick: () => open(name) }, name);
      nav.append(buttons[name]);
    }
    mount(container, nav, body);
    open(initial || Object.keys(defs)[0]);
    return { open, current: () => current };
  }

  // Every page calls this first: starts sign-in, loads "who am I", redirects wrong-role visitors.
  async function boot(expectedRole) {
    const cfg = await (await fetch('/api/v1/config')).json();
    window.IAMSAuth.init(cfg.data.firebase);
    window.IAMS.config = cfg.data;
    let me;
    try { me = await api('GET', '/me'); } catch (e) {
      if (e.status === 403) { await window.IAMSAuth.signOut(); location.href = '/?denied=' + encodeURIComponent(e.message); }
      throw e;
    }
    if (me.user.role !== expectedRole) { location.href = HOME[me.user.role] || '/'; return new Promise(() => {}); }
    const bar = document.getElementById('who');
    if (bar) mount(bar, h('strong', null, me.user.name), h('span', { class: 'muted small' }, me.institution ? me.institution.name : 'Platform owner'));
    const out = document.getElementById('logout');
    if (out) out.addEventListener('click', async () => { await window.IAMSAuth.signOut(); location.href = '/'; });
    return me;
  }

  window.IAMS = { h, clear, mount, toast, api, downloadCsv, action, field, table, badge, fmtTime, tabs, boot, HOME };
})();

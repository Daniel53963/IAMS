(function () {
  'use strict';
  const { h, mount, toast, api, HOME } = window.IAMS;
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const box = $('msg');
  if (params.get('expired')) mount(box, h('div', { class: 'notice warn' }, 'Your session ended. Please sign in again.'));
  if (params.get('denied')) mount(box, h('div', { class: 'notice bad' }, params.get('denied')));

  const friendly = (e) => {
    const c = e && e.code;
    if (c === 'auth/invalid-credential' || c === 'auth/wrong-password' || c === 'auth/user-not-found' || c === 'auth/invalid-email') return 'Wrong email or password.';
    if (c === 'auth/too-many-requests') return 'Too many attempts. Wait a few minutes or reset your password.';
    if (c === 'auth/user-disabled') return 'This account has been suspended. Contact your institution admin.';
    if (c === 'auth/network-request-failed') return 'No internet connection.';
    return 'Could not sign in. Please try again.';
  };

  (async () => {
    const cfg = await (await fetch('/api/v1/config')).json();
    if (!cfg.data.firebase.apiKey) { mount(box, h('div', { class: 'notice bad' }, 'This server is not connected to Firebase yet. Fill in the .env file (see README).')); return; }
    window.IAMSAuth.init(cfg.data.firebase);

    // Already signed in on this tab? Go straight to the right page.
    if (await window.IAMSAuth.getToken()) {
      try { const me = await api('GET', '/me'); location.replace(HOME[me.user.role] || '/'); return; } catch (e) { /* token no longer valid: stay on the login page */ }
    }

    $('form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const btn = $('go'); btn.disabled = true;
      try {
        await window.IAMSAuth.signIn($('email').value.trim(), $('password').value);
        const me = await api('GET', '/me');
        location.replace(HOME[me.user.role] || '/');
      } catch (e) {
        await window.IAMSAuth.signOut().catch(() => {});
        mount(box, h('div', { class: 'notice bad' }, e.status === 403 ? e.message : friendly(e)));
        btn.disabled = false;
      }
    });

    $('forgot').addEventListener('click', async (ev) => {
      ev.preventDefault();
      const email = $('email').value.trim();
      if (!email) { toast('Type your email above first.', 'err'); return; }
      try { await window.IAMSAuth.resetPassword(email); } catch (e) { /* never reveal whether the email exists */ }
      mount(box, h('div', { class: 'notice' }, 'If that email is registered, a link to set your password has been sent. Check your inbox and spam folder.'));
    });
  })();
})();

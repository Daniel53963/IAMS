(async function () {
  'use strict';
  const { h, mount, api, action, field, table, badge, boot, toast, fmtTime } = window.IAMS;
  await boot('SUPER_ADMIN');
  const app = document.getElementById('app');

  async function render() {
    const list = await api('GET', '/superadmin/institutions');

    const name = h('input', { required: true, maxlength: 120, placeholder: 'e.g. University of Lagos' });
    const short = h('input', { maxlength: 20, placeholder: 'e.g. UNILAG' });
    const type = h('select', null, ['UNIVERSITY', 'POLYTECHNIC', 'COLLEGE_OF_EDUCATION', 'OTHER'].map((t) => h('option', { value: t }, t.replace(/_/g, ' '))));
    const addBtn = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Create institution');
    const form = h('form', { class: 'stack', onsubmit: action(addBtn, async () => {
      await api('POST', '/superadmin/institutions', { name: name.value, shortName: short.value || undefined, type: type.value });
      await render();
    }, 'Institution created.') }, field('Institution name', name), field('Short name (optional)', short), field('Type', type), addBtn);

    const sel = h('select', null, list.map((i) => h('option', { value: i.id }, i.name)));
    const aName = h('input', { required: true, maxlength: 100 });
    const aEmail = h('input', { type: 'email', required: true, maxlength: 254 });
    const aBtn = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Create admin');
    const adminForm = h('form', { class: 'stack', onsubmit: action(aBtn, async () => {
      await api('POST', `/superadmin/institutions/${sel.value}/admins`, { name: aName.value, email: aEmail.value });
      aName.value = ''; aEmail.value = '';
      toast('Done. Tell them to open the site and use "Forgot password" to set a password.');
    }, 'Admin created.') }, field('Institution', sel), field('Admin full name', aName), field('Admin email', aEmail), aBtn);

    const rows = list.map((i) => {
      const toggle = h('button', { class: 'btn btn-small ' + (i.status === 'ACTIVE' ? 'btn-danger' : '') }, i.status === 'ACTIVE' ? 'Suspend' : 'Activate');
      toggle.addEventListener('click', action(toggle, async () => {
        if (i.status === 'ACTIVE' && !confirm(`Suspend ${i.name}? Nobody there will be able to use IAMS until you activate it again.`)) return;
        await api('PATCH', `/superadmin/institutions/${i.id}/status`, { status: i.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE' });
        await render();
      }));
      return [i.name, i.type.replace(/_/g, ' '), badge(i.status, i.status === 'ACTIVE' ? 'ok' : 'bad'), fmtTime(i.createdAt), toggle];
    });

    mount(app,
      h('h1', null, 'Platform owner'),
      h('div', { class: 'grid two' },
        h('section', { class: 'card' }, h('h2', null, 'Add an institution'), form),
        h('section', { class: 'card' }, h('h2', null, 'Add an institution admin'), list.length ? adminForm : h('p', { class: 'muted' }, 'Create an institution first.'))),
      h('section', { class: 'card' }, h('h2', null, `Institutions (${list.length})`), table(['Name', 'Type', 'Status', 'Created', ''], rows)));
  }
  await render();
})();

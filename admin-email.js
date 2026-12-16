// admin-email.js — the "Email Users" tab: write one invitation or news email and send it
// to all travelers and/or artisans. Sending happens on the server (routes/emailUsers.js).
// Needs api-client.js (apiFetch, esc) and ui-kit.js (toast, $).

function initEmailPanel() {
  const root = $('emailPanel');
  if (!root) return;
  let pollTimer = null;

  root.innerHTML = `
    <div id="emWarnings"></div>
    <section class="ab-card"><h3>Write your email</h3>
      <div class="form-field"><label for="emAudience">Send to</label>
        <select id="emAudience">
          <option value="all">Everyone (travelers and artisans)</option>
          <option value="traveler">Travelers only</option>
          <option value="merchant">Artisans only</option>
        </select>
        <p class="hint" id="emCountHint"></p>
      </div>
      <div class="form-field"><label for="emSubject">Subject</label>
        <input type="text" id="emSubject" maxlength="150" placeholder="e.g. You're invited: new tours to Lalibela this January"></div>
      <div class="form-field"><label for="emPoster">Poster (optional)</label>
        <input type="file" id="emPoster" accept="image/jpeg,image/png,image/gif">
        <p class="hint">A JPG, PNG or GIF up to 3 MB. It appears at the top of the email, full width; about 1200 pixels wide looks sharp on phones.
          If you add a button link, tapping the poster opens it too.</p>
        <div id="emPosterPreview" style="display:none;margin-top:8px">
          <img id="emPosterImg" alt="" style="max-width:280px;width:100%;border-radius:8px;display:block">
          <button type="button" class="btn btn-ghost" id="emPosterRemove" style="padding:4px 12px;margin-top:6px">Remove poster</button>
        </div></div>
      <div class="form-field"><label for="emMessage">Message</label>
        <textarea id="emMessage" rows="9" maxlength="5000" placeholder="Write your invitation here. Leave an empty line between paragraphs."></textarea></div>
      <div class="form-field"><label style="display:flex;gap:8px;align-items:center;font-weight:normal">
        <input type="checkbox" id="emGreet" checked style="width:auto"> Start with "Hello" and each person's first name</label></div>
      <div class="form-field"><label for="emBtnText">Button (optional)</label>
        <input type="text" id="emBtnText" maxlength="60" placeholder="Button words, e.g. See the tours" style="margin-bottom:8px">
        <input type="text" id="emBtnUrl" maxlength="500" placeholder="Link, e.g. tours.html or https://ethiopiatravelers.com/shop.html">
        <p class="hint">A page name like <code>tours.html</code> becomes a link to that page on your website.</p></div>
      <p class="hint">An <strong>Unsubscribe</strong> link is added at the bottom of every email automatically.</p>
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:6px">
        <button type="button" class="btn btn-ghost" id="emTest">Send a test to me</button>
        <button type="button" class="btn btn-primary" id="emSend">Send to everyone</button>
      </div>
    </section>
    <section class="ab-card"><h3>Sent emails</h3><div id="emHistory"></div></section>`;

  let summary = null;
  // Sent as a form (not JSON) so the poster image can go with it.
  const formData = (f) => {
    const fd = new FormData();
    Object.entries(f).forEach(([k, v]) => fd.append(k, String(v)));
    const file = $('emPoster').files[0];
    if (file) fd.append('poster', file, file.name);
    return fd;
  };
  const form = () => ({
    audience: $('emAudience').value,
    subject: $('emSubject').value.trim(),
    message: $('emMessage').value.trim(),
    greet: $('emGreet').checked,
    button_text: $('emBtnText').value.trim(),
    button_url: $('emBtnUrl').value.trim()
  });
  const audienceName = { all: 'everyone', traveler: 'travelers', merchant: 'artisans' };

  function renderCount() {
    if (!summary) return;
    const a = $('emAudience').value, n = summary.counts[a];
    $('emCountHint').textContent = `${n} ${n === 1 ? 'person' : 'people'} will get it` +
      (summary.unsubscribed ? ` (${summary.unsubscribed} unsubscribed and accounts with unconfirmed emails are left out).` : ' (accounts with unconfirmed emails are left out).') +
      ` Today you can still send ${summary.left_today} of ${summary.daily_limit}.`;
    $('emSend').textContent = `Send to ${audienceName[a]} (${n})`;
  }

  function renderWarnings() {
    const w = [];
    if (!summary.mail_configured) w.push('Email is not set up on this server yet (<code>SMTP_PASS</code> is empty in <code>.env</code>), so nothing really goes out. Emails are printed in the server window instead.');
    if (/localhost|127\.0\.0\.1|192\.168\./.test(summary.site_url)) w.push(`This copy of the site runs on your computer, so links in emails point to <code>${esc(summary.site_url)}</code> and will not work for your users. Send real invitations from the live site (ethiopiatravelers.com).`);
    $('emWarnings').innerHTML = w.map(t => `<p class="panel-note" style="border-left:4px solid #d8b24a;padding:10px 14px;margin:0 0 12px">⚠️ ${t}</p>`).join('');
  }

  function renderHistory() {
    const list = summary.campaigns;
    if (!list.length) { $('emHistory').innerHTML = '<p class="sub-note">No group emails sent yet.</p>'; return; }
    $('emHistory').innerHTML = list.map(c => {
      const done = c.sent + c.failed + c.skipped;
      let state;
      if (c.running) state = `<strong>Sending…</strong> ${done} of ${c.total}`;
      else if (!c.waiting) state = `✓ Finished: ${c.sent} sent` + (c.failed ? `, ${c.failed} failed` : '') + (c.skipped ? `, ${c.skipped} unsubscribed` : '');
      else state = `Paused: ${c.sent} sent, ${c.waiting} waiting` +
        (c.stopped === 'limit' ? ' (daily limit reached)' : c.stopped === 'errors' ? ' (Gmail refused several emails, check the server window)' : '') +
        ` <button type="button" class="btn btn-ghost" data-continue="${c.id}" style="padding:4px 12px;margin-left:6px">Continue</button>`;
      return `<div style="padding:10px 0;border-bottom:1px solid rgba(128,128,128,.25)">
        <div><strong>${esc(c.subject)}</strong>${c.has_poster ? ' 🖼️' : ''} <span class="sub-note">to ${audienceName[c.audience] || c.audience} · ${esc(c.created_at)}</span></div>
        <div class="sub-note">${state}</div></div>`;
    }).join('');
  }

  async function load() {
    try {
      summary = await apiFetch('/admin/email/summary');
      renderWarnings(); renderCount(); renderHistory();
      clearTimeout(pollTimer);
      if (summary.busy) pollTimer = setTimeout(load, 3000);     // keep the progress moving
    } catch (err) { toast(err.message, 'error'); }
  }

  function check(f) {
    if (!f.subject) { toast('Write a subject first.', 'error'); return false; }
    const file = $('emPoster').files[0];
    if (!f.message && !file) { toast('Write a message or add a poster first.', 'error'); return false; }
    if (file && file.size > 3 * 1024 * 1024) { toast('The poster is too big. Use an image under 3 MB.', 'error'); return false; }
    if (file && !/^image\/(jpeg|png|gif)$/.test(file.type)) { toast('The poster must be a JPG, PNG or GIF image.', 'error'); return false; }
    return true;
  }

  function clearPoster() {
    $('emPoster').value = '';
    $('emPosterPreview').style.display = 'none';
    if ($('emPosterImg').src) URL.revokeObjectURL($('emPosterImg').src);
    $('emPosterImg').removeAttribute('src');
  }
  $('emPoster').addEventListener('change', () => {
    const file = $('emPoster').files[0];
    if (!file) { clearPoster(); return; }
    $('emPosterImg').src = URL.createObjectURL(file);
    $('emPosterPreview').style.display = 'block';
  });
  $('emPosterRemove').addEventListener('click', clearPoster);

  $('emAudience').addEventListener('change', renderCount);

  $('emTest').addEventListener('click', async () => {
    const f = form(); if (!check(f)) return;
    $('emTest').disabled = true;
    try { toast((await apiFetch('/admin/email/test', { method: 'POST', body: formData(f) })).message); }
    catch (err) { toast(err.message, 'error'); }
    $('emTest').disabled = false;
  });

  $('emSend').addEventListener('click', async () => {
    const f = form(); if (!check(f)) return;
    const n = summary ? summary.counts[f.audience] : '?';
    if (!confirm(`Send "${f.subject}" to ${n} ${audienceName[f.audience]}? This cannot be undone.\n\nTip: send a test to yourself first.`)) return;
    $('emSend').disabled = true;
    try {
      const r = await apiFetch('/admin/email/send', { method: 'POST', body: formData(f) });
      toast(r.message);
      $('emSubject').value = ''; $('emMessage').value = ''; $('emBtnText').value = ''; $('emBtnUrl').value = ''; clearPoster();
    } catch (err) { toast(err.message, 'error'); }
    $('emSend').disabled = false;
    load();
  });

  $('emHistory').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-continue]'); if (!b) return;
    try { toast((await apiFetch(`/admin/email/${b.dataset.continue}/continue`, { method: 'POST' })).message); }
    catch (err) { toast(err.message, 'error'); }
    load();
  });

  // Load when the tab is opened (and once now).
  $('adminTabs').addEventListener('click', (e) => {
    const t = e.target.closest('.admin-tab');
    if (t && t.dataset.panel === 'panel-email') load();
  });
  load();
}

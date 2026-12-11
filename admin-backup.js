// admin-backup.js — the "Backup" tab: download a copy of the database, and move data
// from another copy of the site (e.g. your PC) onto this one: database first, then photos.
// Needs api-client.js (apiFetch, Auth, API_BASE_URL) and ui-kit.js (toast, $).

function initBackupPanel() {
  const root = $('backupPanel');
  if (!root) return;
  root.innerHTML = `
    <section class="ab-card"><h3>Download a backup</h3>
      <p class="ab-note" style="margin-top:0;">One file with everything in the database: accounts, tours, shop, articles, orders, bookings and settings. Photos are not included. Keep it somewhere safe.</p>
      <button type="button" class="btn btn-primary" id="bkDownload">Download backup</button>
    </section>

    <section class="ab-card"><h3>Move data to this site</h3>
      <p class="ab-note" style="margin-top:0;"><strong>Step 1 — database.</strong> Choose a backup <code>.db</code> file. It <strong>replaces everything</strong> on this site,
        including the accounts, so afterwards you log in with an admin account from that backup.</p>
      <div class="form-field"><input type="file" id="bkDbFile" accept=".db"></div>
      <button type="button" class="btn btn-primary" id="bkRestore">Replace the database</button>
      <p class="ab-note"><strong>Step 2 — photos.</strong> Choose the photos from the other copy's <code>server/uploads</code> folder (you can select them all at once).
        Photos already here are kept.</p>
      <div class="form-field"><input type="file" id="bkPhotos" accept="image/*,video/*" multiple></div>
      <button type="button" class="btn btn-primary" id="bkPhotosBtn">Add photos</button>
      <p class="gallery-status" id="bkStatus"></p>
    </section>`;

  const status = (t) => { $('bkStatus').textContent = t; };

  $('bkDownload').addEventListener('click', async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/admin/backup/database`, { headers: { Authorization: 'Bearer ' + Auth.getToken() } });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Download failed.');
      const blob = await res.blob();
      const name = (res.headers.get('Content-Disposition') || '').match(/filename="?([^"]+)"?/);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = name ? name[1] : 'ethiopiatravelers-backup.db';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch (err) { toast(err.message, 'error'); }
  });

  $('bkRestore').addEventListener('click', async () => {
    const f = $('bkDbFile').files[0];
    if (!f) { toast('Choose a .db backup file first.', 'error'); return; }
    if (!confirm('Replace EVERYTHING on this site with this backup? This cannot be undone.')) return;
    const fd = new FormData(); fd.append('database', f, f.name);
    status('Uploading the backup…');
    try {
      const r = await apiFetch('/admin/backup/database', { method: 'POST', body: fd });
      status(r.message);
      setTimeout(() => { Auth.logout(); location.href = 'login.html'; }, 60000);
    } catch (err) { status(''); toast(err.message, 'error'); }
  });

  $('bkPhotosBtn').addEventListener('click', async () => {
    const files = Array.from($('bkPhotos').files);
    if (!files.length) { toast('Choose the photos first.', 'error'); return; }
    let saved = 0;
    for (let i = 0; i < files.length; i += 10) {           // a few at a time, so big folders work too
      status(`Uploading photos ${i + 1}–${Math.min(i + 10, files.length)} of ${files.length}…`);
      const fd = new FormData(); files.slice(i, i + 10).forEach(f => fd.append('photos', f, f.name));
      try { saved += (await apiFetch('/admin/backup/photos', { method: 'POST', body: fd })).saved; }
      catch (err) { status(''); toast(err.message, 'error'); return; }
    }
    status(`${saved} photo${saved === 1 ? '' : 's'} added. (Photos already here, or not from this site, were skipped.)`);
  });
}

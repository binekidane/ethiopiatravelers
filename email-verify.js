// email-verify.js — the "type the 6-digit code we emailed you" step.
// Used by signup.html (right after creating an account) and login.html (for anyone who
// never confirmed their email). Needs api-client.js to be loaded first.
//
// showEmailCodeStep({ card, email, wait, onVerified })
//   card        the .auth-card element; its normal content is hidden while the code step shows
//   email       the address the code was sent to
//   wait        seconds before "Send a new code" can be pressed again
//   onVerified  called with { token, user } once the code is correct
function showEmailCodeStep({ card, email, wait = 60, onVerified, note = '' }) {
  Array.from(card.children).forEach(el => { if (!el.classList.contains('email-step')) el.style.display = 'none'; });
  card.classList.add('code-step-on'); // the photo layout (signup/login on computers) steps aside for the code step
  let step = card.querySelector('.email-step');
  if (step) step.remove();
  step = document.createElement('div');
  step.className = 'email-step';
  step.innerHTML = `
    <h1>${esc(t('ev_title'))}</h1>
    <p class="auth-sub">${esc(t('ev_sent')).replace('{email}', `<strong>${esc(email)}</strong>`)}</p>
    ${note ? `<p class="auth-error visible">${esc(note)}</p>` : ''}
    <form class="phone-form email-code-form" autocomplete="off">
      <input type="text" inputmode="numeric" pattern="[0-9]*" maxlength="6" placeholder="${esc(t('ev_placeholder'))}" aria-label="${esc(t('ev_placeholder'))}" autocomplete="one-time-code" required>
      <button type="submit" class="btn btn-primary">${esc(t('ev_confirm'))}</button>
    </form>
    <p class="phone-msg"></p>
    <div class="email-check" style="margin:18px 0 6px;padding:14px 16px;border:1px solid var(--line-strong);border-left:4px solid var(--clay);border-radius:8px;background:var(--tint);text-align:left;">
      <strong style="display:block;margin-bottom:4px;">${esc(t('ev_check_title'))}</strong>
      <span style="color:var(--stone-dim);">${esc(t('ev_check_body'))}</span>
      <span style="display:block;margin:6px 0 10px;font-weight:600;word-break:break-all;">${esc(email)}</span>
      <a href="signup.html?email=${encodeURIComponent(email)}" class="email-fix" style="font-weight:600;">${esc(t('ev_fix_email'))} →</a>
    </div>
    <p class="field-hint">${esc(t('ev_spam'))}</p>
    <p class="auth-switch"><button type="button" class="btn-ghost email-resend">${esc(t('ev_resend'))}</button></p>`;
  card.appendChild(step);

  const input = step.querySelector('input');
  const msg = step.querySelector('.phone-msg');
  const resend = step.querySelector('.email-resend');
  const setMsg = (text, kind) => { msg.textContent = text || ''; msg.className = 'phone-msg' + (kind ? ' ' + kind : ''); };

  let timer = null;
  function cooldown(seconds) {
    clearInterval(timer);
    let left = Math.max(0, Math.round(seconds || 0));
    const tick = () => {
      resend.disabled = left > 0;
      resend.textContent = left > 0 ? t('ev_resend_in', { s: left }) : t('ev_resend');
      if (left-- <= 0) clearInterval(timer);
    };
    tick();
    timer = setInterval(tick, 1000);
  }
  cooldown(wait);

  input.addEventListener('input', () => { input.value = input.value.replace(/\D/g, '').slice(0, 6); });

  // The sign-up form is long, so the page is usually scrolled far down when this step appears.
  // Jump back up so the "Check your email" heading and the code box are on screen.
  const head = document.querySelector('header');
  const top = step.getBoundingClientRect().top + window.scrollY - (head ? head.offsetHeight : 0) - 16;
  window.scrollTo({ top: Math.max(0, top), behavior: 'auto' });
  input.focus({ preventScroll: true });

  step.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    setMsg('');
    const code = input.value.trim();
    if (!/^\d{6}$/.test(code)) { setMsg(t('ev_enter6'), 'bad'); return; }
    try {
      const data = await apiFetch('/auth/verify-email', { method: 'POST', body: JSON.stringify({ email, code }) });
      setMsg(t('ev_ok'), 'ok');
      onVerified(data);
    } catch (err) {
      setMsg(tServer(err.message), 'bad');
      input.select();
    }
  });

  resend.addEventListener('click', async () => {
    setMsg('');
    try {
      const r = await apiFetch('/auth/resend-email-code', { method: 'POST', body: JSON.stringify({ email }) });
      if (r.already_verified) { setMsg(t('ev_already'), 'ok'); return; }
      setMsg(t('ev_new_sent'), 'ok');
      cooldown(r.wait || 60);
    } catch (err) {
      setMsg(tServer(err.message), 'bad');
      if (err.data && err.data.wait) cooldown(err.data.wait);
    }
  });
}

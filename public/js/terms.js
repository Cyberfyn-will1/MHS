/*
 * MHS terms acceptance.
 *
 * Author : Newton Paul
 * Project: Mengo Hub School (MHS)
 * Created: 2026-12-09
 * Purpose: Show the acceptance box to a signed-in user who has not agreed yet,
 *          record the agreement on the server, then continue to the page the
 *          user asked for.
 */
(function () {
  'use strict';

  var box = document.getElementById('acceptBox');
  var guest = document.getElementById('guestBox');
  var agree = document.getElementById('agreeBox');
  var btn = document.getElementById('acceptBtn');
  var state = document.getElementById('acceptState');
  var alertBox = document.getElementById('alert');
  var next = new URLSearchParams(window.location.search).get('next') || '/dashboard';
  // Only allow a local path to avoid an open redirect.
  if (next.charAt(0) !== '/' || next.charAt(1) === '/') next = '/dashboard';

  function show(message, tone) {
    alertBox.textContent = message;
    alertBox.className = 'banner ' + (tone || 'info');
    alertBox.hidden = false;
  }

  document.getElementById('year').textContent = new Date().getFullYear();

  agree.addEventListener('change', function () {
    btn.disabled = !agree.checked;
  });

  btn.addEventListener('click', async function () {
    if (!agree.checked) return;
    btn.disabled = true;
    btn.textContent = 'Recording…';
    try {
      await MHS.api('/api/terms/accept', { method: 'POST', body: { agree: true } });
      state.textContent = 'Accepted. Opening your page…';
      show('Thank you. Your agreement is recorded.', 'info');
      window.location.href = next;
    } catch (error) {
      MHSApp.handleAuthError(error);
      show(error.message || 'Could not record your agreement. Try again.', 'warn');
      btn.disabled = false;
      btn.textContent = 'Accept and continue';
    }
  });

  (async function start() {
    try {
      var data = await MHS.api('/api/terms');
      if (!data.authenticated) {
        guest.hidden = false;
        document.getElementById('guestSignin').href =
          '/login?next=' + encodeURIComponent('/terms?next=' + encodeURIComponent(next));
        document.getElementById('backLink').href = '/';
        return;
      }
      box.hidden = false;
      if (data.accepted) {
        state.textContent = 'You accepted version ' + data.version + '. You can continue.';
        agree.checked = true;
        btn.disabled = false;
        btn.textContent = 'Continue';
        btn.addEventListener('click', function () { window.location.href = next; }, { once: true });
      }
    } catch (error) {
      // Anonymous visitors receive a normal JSON answer; anything else is a
      // real problem worth telling them about.
      if (error.status !== 401) show(error.message || 'Could not read the terms status.', 'warn');
      guest.hidden = false;
    }
  })();
})();

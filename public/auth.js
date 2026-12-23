/*
 * MHS sign-in script
 * Author : Newton Paul
 * Project: Mengo Hub School (MHS)
 * Created: 2026-12-05
 * Purpose: Handle the sign-in form, the per-tab session and password recovery.
 *
 * Security notes:
 *  - the password is sent once over HTTPS (or localhost) and never stored;
 *  - the returned session token lives in sessionStorage, which is per tab;
 *  - nothing secret is printed to the browser console.
 */
(function () {
  'use strict';

  var alertBox = document.getElementById('alert');

  function show(message, type) {
    if (!alertBox) return;
    alertBox.textContent = message;
    alertBox.className = 'mhs-alert show ' + (type || 'info');
  }

  function hide() {
    if (alertBox) alertBox.className = 'mhs-alert';
  }

  // ---- account group tabs --------------------------------------------
  // Three groups share one form: student, teacher, staff. The server reads the
  // real role from the account, so a tab never grants anything.
  var roleInput = document.getElementById('role');
  var roleHint = document.getElementById('roleHint');
  var HINTS = {
    student: 'Student: summaries, practice, results and messages.',
    teacher: 'Teacher: class lists, marking, practice sets and messages.',
    staff: 'Staff: bursar, library, health, ICT, office and school leadership.'
  };
  document.querySelectorAll('.mhs-role-tab').forEach(function (tab) {
    tab.addEventListener('click', function () {
      document.querySelectorAll('.mhs-role-tab').forEach(function (item) {
        item.classList.remove('active');
      });
      tab.classList.add('active');
      if (roleInput) roleInput.value = tab.dataset.role;
      if (roleHint) roleHint.textContent = HINTS[tab.dataset.role] || HINTS.student;
    });
  });

  // Pre-select the role passed in the URL (?role=teacher from the home page).
  (function preselect() {
    var requested = new URLSearchParams(window.location.search).get('role');
    if (!requested) return;
    var tab = document.querySelector('.mhs-role-tab[data-role="' + requested + '"]');
    if (tab) tab.click();
  })();

  // ---- sign in -------------------------------------------------------
  var form = document.getElementById('loginForm');
  if (form) {
    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      hide();

      var username = document.getElementById('username').value.trim();
      var password = document.getElementById('password').value;
      var role = roleInput ? roleInput.value : 'student';

      if (!username || !password) {
        show('Enter your username and password.', 'error');
        return;
      }

      var button = document.getElementById('submitBtn');
      var label = document.getElementById('btnText');
      button.disabled = true;
      if (label) label.textContent = 'Signing in...';

      try {
        var data = await MHS.api('/api/login', {
          method: 'POST',
          body: { username: username, password: password, role: role }
        });

        MHS.saveSession(data.session);
        sessionStorage.setItem('mhs_user', JSON.stringify(data.user));
        if (data.trial_active) sessionStorage.setItem('mhs_trial', JSON.stringify({active: true, days: data.trial_days_remaining || 0}));
        else sessionStorage.removeItem('mhs_trial');

        if (data.onboarding_required) {
          show('Welcome! Let us finish setting up your account.', 'success');
          window.location.href = '/onboarding';
          return;
        }

        // A local return path only: never redirect to another site.
        var next = new URLSearchParams(window.location.search).get('next') || '';
        if (next.charAt(0) !== '/' || next.charAt(1) === '/') {
          next = data.is_admin ? '/admin' : '/dashboard';
        }

        if (data.terms_required) {
          show('Signed in. Please read and accept the terms of use.', 'success');
          window.location.href = '/terms?next=' + encodeURIComponent(next);
          return;
        }

        show('Signed in. Opening your page...', 'success');
        window.location.href = next;
      } catch (error) {
        var message = (error && error.message) || 'Could not sign in. Try again.';
        if (error && error.data && error.data.locked) {
          message = error.data.message;
        }
        show(message, 'error');
        document.getElementById('password').value = '';
      } finally {
        button.disabled = false;
        if (label) label.textContent = 'Sign in';
      }
    });
  }

  // ---- recovery ------------------------------------------------------
  var toggle = document.getElementById('showRecovery');
  var panel = document.getElementById('recoveryPanel');
  if (toggle && panel) {
    toggle.addEventListener('click', function (event) {
      event.preventDefault();
      panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
    });
  }

  var recoverBtn = document.getElementById('recoverBtn');
  if (recoverBtn) {
    recoverBtn.addEventListener('click', async function () {
      hide();
      var username = document.getElementById('recoverUsername').value.trim();
      var original = document.getElementById('issuedPassword').value;
      var next = document.getElementById('recoverNewPassword').value;

      if (!username || !original) {
        show('Enter your username and the password you were issued.', 'error');
        return;
      }

      try {
        var data = await MHS.api('/api/auth/recover', {
          method: 'POST',
          body: { username: username, original_password: original, new_password: next || null }
        });

        if (data.verified && !next) {
          // Identity confirmed: show the password suggestions the server made.
          var list = (data.suggestions || []).join('  |  ');
          show('Identity verified. Suggested passwords: ' + list, 'success');
          return;
        }

        show(data.message || 'Password reset. You can sign in now.', 'success');
        panel.style.display = 'none';
      } catch (error) {
        show((error && error.message) || 'Recovery failed.', 'error');
      }
    });
  }

  // ---- signing out from any page that includes this script -----------
  window.mhsLogout = function () {
    MHS.logout();
  };
})();

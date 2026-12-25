/*
 * Mengo Hub app shell helpers.
 *
 * Author : Newton Paul
 * Project: Mengo Hub School (MHS)
 * Created: 2026-12-09
 * Purpose: Theme switching, safe HTML, session start-up and the shared sign-out
 *          used by every signed-in page.
 *
 * Nothing secret is logged here. The session token stays in sessionStorage and
 * is only sent as a request header by mhs-client.js.
 */
(function (global) {
  'use strict';

  var THEME_KEY = 'mhs.theme';

  function storedTheme() {
    try { return localStorage.getItem(THEME_KEY) || 'auto'; } catch (e) { return 'auto'; }
  }

  function applyTheme(choice) {
    var systemDark = global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches;
    var dark = choice === 'dark' || (choice === 'auto' && systemDark);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    document.querySelectorAll('[data-theme-toggle]').forEach(function (btn) {
      btn.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
      btn.setAttribute('title', dark ? 'Light theme' : 'Dark theme');
      var sun = btn.querySelector('[data-icon="sun"]');
      var moon = btn.querySelector('[data-icon="moon"]');
      if (sun) sun.style.display = dark ? 'block' : 'none';
      if (moon) moon.style.display = dark ? 'none' : 'block';
    });
    var saved = storedTheme();
    document.querySelectorAll('[data-theme-set]').forEach(function (btn) {
      btn.setAttribute('aria-pressed', String(saved === btn.dataset.themeSet));
    });
  }

  function toggleTheme() {
    var systemDark = global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches;
    var nowDark = document.documentElement.getAttribute('data-theme') === 'dark';
    var next = nowDark ? 'light' : 'dark';
    try { localStorage.setItem(THEME_KEY, next); } catch (e) { /* private mode */ }
    applyTheme(next === 'auto' ? (systemDark ? 'dark' : 'light') : next);
    return next;
  }

  function esc(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function initials(name) {
    var parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return 'MH';
    return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
  }

  function params() {
    return new URLSearchParams(global.location.search);
  }

  /** Load the current user; redirect to sign-in when there is none. */
  async function requireUser() {
    var user = null;
    try {
      var data = await MHS.api('/api/auth/me');
      if (data && data.authenticated) {
        user = data.user;
        sessionStorage.setItem('mhs_user', JSON.stringify(user));
        if (data.csrf_token) sessionStorage.setItem('mhs_csrf_token', data.csrf_token);
      }
    } catch (err) { user = null; }

    if (!user) {
      var here = global.location.pathname + global.location.search;
      global.location.href = '/login?next=' + encodeURIComponent(here);
      return null;
    }
    return user;
  }

  /** A blocked request can mean "accept the terms" or "sign in again". */
  function handleAuthError(error) {
    if (!error) return;
    if (error.status === 403 && error.data && error.data.code === 'terms_required') {
      global.location.href = '/terms?next=' + encodeURIComponent(global.location.pathname);
      return;
    }
    if (error.status === 401) {
      global.location.href = '/login?next=' + encodeURIComponent(global.location.pathname);
    }
  }

  function avatarPath(user) {
    var samples = [
      '/images/profile-samples/learner-01.svg',
      '/images/profile-samples/learner-02.svg',
      '/images/profile-samples/learner-03.svg',
      '/images/profile-samples/learner-04.svg',
      '/images/profile-samples/learner-05.svg',
      '/images/profile-samples/learner-06.svg'
    ];
    var saved = String(user.photo || '');
    if (/^\/(images|uploads)\/[a-zA-Z0-9_./-]+$/.test(saved) && saved.indexOf('..') < 0) return saved;
    var seed = String(user.id || user.username || user.fullname || 'mhs')
      .split('').reduce(function (sum, char) { return sum + char.charCodeAt(0); }, 0);
    return samples[seed % samples.length];
  }

  function renderAvatar(el, user) {
    var img = document.createElement('img');
    img.src = avatarPath(user);
    img.alt = '';
    img.width = 36;
    img.height = 36;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.style.cssText = 'width:100%;height:100%;object-fit:cover;border-radius:inherit;display:block';
    img.onerror = function () { el.textContent = initials(user.fullname); };
    el.textContent = '';
    el.appendChild(img);
  }

  function showUser(user) {
    document.querySelectorAll('[data-user-name]').forEach(function (el) { el.textContent = user.fullname; });
    document.querySelectorAll('[data-user-role]').forEach(function (el) { el.textContent = user.role_title; });
    document.querySelectorAll('[data-user-initials]').forEach(function (el) { renderAvatar(el, user); });
    document.querySelectorAll('[data-user-username]').forEach(function (el) { el.textContent = user.username || '—'; });
    document.querySelectorAll('[data-user-group]').forEach(function (el) { el.textContent = user.group || '—'; });
    document.querySelectorAll('[data-user-class]').forEach(function (el) {
      var value = user.class || '';
      // "All" is the administrator's placeholder, not a real class.
      var show = value && value.toLowerCase() !== 'all';
      el.textContent = show ? value : 'Not set';
      el.parentElement.hidden = false;
    });
    // The console shortcut only appears for an account that may open it.
    document.querySelectorAll('[data-admin-link]').forEach(function (el) {
      el.hidden = user.role !== 'system_admin';
    });
  }

  /* Small popovers: the gear and the profile in the top bar. */
  function closePops() {
    document.querySelectorAll('.pop').forEach(function (pop) { pop.hidden = true; });
    document.querySelectorAll('[data-pop-btn]').forEach(function (btn) {
      btn.setAttribute('aria-expanded', 'false');
    });
  }

  function wirePops() {
    document.querySelectorAll('[data-pop-btn]').forEach(function (btn) {
      btn.addEventListener('click', function (event) {
        event.stopPropagation();
        var pop = document.getElementById(btn.dataset.popBtn);
        if (!pop) return;
        var open = pop.hidden;
        closePops();
        pop.hidden = !open;
        btn.setAttribute('aria-expanded', String(open));
      });
    });
    document.addEventListener('click', function (event) {
      if (!event.target.closest('.pop-wrap')) closePops();
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') closePops();
    });
    document.querySelectorAll('[data-theme-set]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var choice = btn.dataset.themeSet;
        try { localStorage.setItem(THEME_KEY, choice); } catch (e) { /* private mode */ }
        applyTheme(choice);
      });
    });
  }

  function wire() {
    applyTheme(storedTheme());
    if (global.matchMedia) {
      global.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () {
        if (storedTheme() === 'auto') applyTheme('auto');
      });
    }
    document.querySelectorAll('[data-theme-toggle]').forEach(function (btn) {
      btn.addEventListener('click', toggleTheme);
    });
    document.querySelectorAll('[data-signout]').forEach(function (btn) {
      btn.addEventListener('click', function (event) {
        event.preventDefault();
        MHS.logout();
      });
    });
    wirePops();
    document.querySelectorAll('[data-theme-set]').forEach(function (btn) {
      btn.setAttribute('aria-pressed', String(storedTheme() === btn.dataset.themeSet));
    });
    var here = global.location.pathname.replace(/\/$/, '') || '/';
    document.querySelectorAll('.side-link').forEach(function (link) {
      var path = (link.getAttribute('href') || '').split('?')[0].replace(/\/$/, '') || '/';
      if (path === here) link.setAttribute('aria-current', 'page');
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();

  global.MHSApp = {
    esc: esc,
    initials: initials,
    params: params,
    requireUser: requireUser,
    showUser: showUser,
    handleAuthError: handleAuthError,
    applyTheme: applyTheme,
    toggleTheme: toggleTheme,
    closePops: closePops
  };
})(window);

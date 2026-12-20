/*
 * MHS browser client
 * Author : Newton Paul
 * Project: Mengo Hub School (MHS)
 * Created: 2026-12-05
 * Purpose: One tiny helper every page uses to call the API safely.
 *
 * - keeps the session token in sessionStorage, so each tab has its own
 *   session (logging in on one tab never signs out another);
 * - sends the CSRF token on every state-changing request;
 * - never stores passwords, and never logs tokens to the console.
 */
(function (global) {
  'use strict';

  var TOKEN_KEY = 'mhs_session_token';
  var CSRF_KEY = 'mhs_csrf_token';

  function token() {
    return sessionStorage.getItem(TOKEN_KEY) || '';
  }

  function csrf() {
    return sessionStorage.getItem(CSRF_KEY) || '';
  }

  function saveSession(session) {
    if (!session) return;
    if (session.session_token) sessionStorage.setItem(TOKEN_KEY, session.session_token);
    if (session.csrf_token) sessionStorage.setItem(CSRF_KEY, session.csrf_token);
  }

  function clearSession() {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(CSRF_KEY);
    sessionStorage.removeItem('mhs_user');
  }

  function headers(extra) {
    var out = Object.assign({ Accept: 'application/json' }, extra || {});
    if (token()) out['X-Session-Token'] = token();
    if (csrf()) out['X-CSRF-Token'] = csrf();
    return out;
  }

  async function api(path, options) {
    var opts = Object.assign({ method: 'GET', credentials: 'same-origin' }, options || {});
    opts.headers = headers(opts.headers);

    if (opts.body && typeof opts.body !== 'string') {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(opts.body);
    }

    var response = await fetch(path, opts);
    var data = null;
    try {
      data = await response.json();
    } catch (err) {
      data = null;
    }

    if (response.status === 401) {
      clearSession();
    }

    if (!response.ok) {
      var error = new Error((data && data.message) || 'Request failed (' + response.status + ')');
      error.status = response.status;
      error.data = data;
      throw error;
    }
    return data;
  }

  async function me() {
    try {
      var data = await api('/api/auth/me');
      if (data && data.authenticated) {
        sessionStorage.setItem('mhs_user', JSON.stringify(data.user));
        if (data.csrf_token) sessionStorage.setItem(CSRF_KEY, data.csrf_token);
        return data.user;
      }
    } catch (err) {
      return null;
    }
    return null;
  }

  async function requireSession(redirect) {
    var user = await me();
    if (!user) {
      global.location.href = redirect || '/login';
      return null;
    }
    return user;
  }

  async function logout() {
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } catch (err) {
      /* signing out locally still matters */
    }
    clearSession();
    global.location.href = '/';
  }

  function currentUser() {
    try {
      return JSON.parse(sessionStorage.getItem('mhs_user') || 'null');
    } catch (err) {
      return null;
    }
  }

  global.MHS = {
    api: api,
    headers: headers,
    saveSession: saveSession,
    clearSession: clearSession,
    token: token,
    csrf: csrf,
    me: me,
    requireSession: requireSession,
    currentUser: currentUser,
    logout: logout
  };
})(window);

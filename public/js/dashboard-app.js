/*
 * MHS dashboard renderer.
 *
 * Author : Newton Paul
 * Project: Mengo Hub School (MHS)
 * Created: 2026-12-09
 * Updated: 2026-12-09 - the page always shows a result (never a stuck
 *          "Loading"), role navigation is trimmed, and the 10:30 PM sleep
 *          reminder is drawn here.
 * Purpose: Draw the panels the server sends for this role. The browser never
 *          decides which panels exist, and every value is escaped.
 */
(function () {
  'use strict';

  var esc = MHSApp.esc;
  var cardsEl = document.getElementById('cards');
  var alertBox = document.getElementById('alert');

  if (!cardsEl) return;

  var trialBadge = document.querySelector('[data-trial-badge]');
  try {
    var trialState = JSON.parse(sessionStorage.getItem('mhs_trial') || 'null');
    if (trialBadge && trialState && trialState.active) {
      trialBadge.textContent = 'Trial · ' + trialState.days + ' day' + (trialState.days === 1 ? '' : 's') + ' left';
      trialBadge.hidden = false;
    }
  } catch (error) { /* Invalid session-only UI state is ignored. */ }

  function show(message, tone) {
    if (!alertBox) return;
    alertBox.textContent = message;
    alertBox.className = 'banner ' + (tone || 'info');
    alertBox.hidden = false;
  }

  function greeting() {
    var hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  }

  /* One small icon per panel. The icon carries the meaning, so the label can
     stay short. Paths are shared where two panels mean the same thing. */
  var PATHS = {
    school: '<path d="M3 10.5 12 4l9 6.5"/><path d="M5 10v9h14v-9"/><path d="M10 19v-5h4v5"/>',
    money: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M6.5 9.5v5M17.5 9.5v5"/>',
    chart: '<path d="M4 19V5"/><path d="M4 19h16"/><path d="M8 15v-4M12 15V8M16 15v-6"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    people: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20a6 6 0 0 1 12 0"/><path d="M16 5.2a3.2 3.2 0 0 1 0 5.6M17 14.4A6 6 0 0 1 21 20"/>',
    alert: '<path d="M12 4 3 20h18L12 4Z"/><path d="M12 10v4M12 17h.01"/>',
    book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5V5.5Z"/><path d="M8 7h8M8 10.5h5"/>',
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.4"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/>',
    bell: '<path d="M18 9a6 6 0 1 0-12 0c0 5-2 6-2 6h16s-2-1-2-6"/><path d="M10.5 20a2 2 0 0 0 3 0"/>',
    inbox: '<path d="M4 13h4l1.5 3h5L16 13h4"/><path d="M5.5 5h13l1.5 8v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-5L5.5 5Z"/>',
    library: '<path d="M4 4h5v16H4zM11 4h4v16h-4z"/><path d="M17.5 5.2 21 6l-2.6 13.6-3.4-.7"/>',
    heart: '<path d="M12 20s-7-4.4-7-9.3A4 4 0 0 1 12 8a4 4 0 0 1 7 2.7C19 15.6 12 20 12 20Z"/>',
    chip: '<rect x="7" y="7" width="10" height="10" rx="2"/><path d="M10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4"/>',
    shield: '<path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6l-7-3Z"/><path d="M9 12l2 2 4-4"/>',
    flask: '<path d="M9 3h6M10 3v5.2L5.2 17A2.4 2.4 0 0 0 7.3 20.6h9.4A2.4 2.4 0 0 0 18.8 17L14 8.2V3"/><path d="M7.5 14h9"/>',
    compass: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5 13.5 13.5 8.5 15.5 10.5 10.5 15.5 8.5Z"/>',
    clipboard: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="M9 11h6M9 15h4"/>',
    desk: '<path d="M3 9h18"/><path d="M5 9v11M19 9v11"/><path d="M8 5h8v4H8z"/>'
  };

  var CARD_ICON = {
    school_overview: 'school', fees_summary: 'money', results_summary: 'chart',
    attendance_today: 'check', staff_overview: 'people', at_risk: 'alert',
    my_class: 'people', my_subjects: 'book', study_progress: 'target',
    my_results: 'chart', due_work: 'calendar', announcements: 'bell',
    top_performers: 'chart',
    admissions_pending: 'inbox', library_desk: 'library', health_visits: 'heart',
    ict_tickets: 'chip', system_health: 'shield', audit_events: 'shield',
    accounts: 'people', cache: 'chip', simulation_lab: 'flask',
    careers_pathways: 'compass', quality_checks: 'clipboard', department: 'people',
    my_class_results: 'chart', my_classes_taught: 'book', my_marking: 'clipboard',
    library_loans: 'library', front_desk: 'desk',
    teaching_learning: 'book', student_progress: 'chart',
    staff_development: 'people', key_actions: 'check',
    payments_today: 'money', exams_overview: 'clipboard',
    missing_marks: 'alert', discipline: 'shield', house_summary: 'people',
    my_children: 'people', child_progress: 'chart', child_fees: 'money',
    audio_library: 'library'
  };

  function cardIcon(key) {
    var path = PATHS[CARD_ICON[key] || 'chart'];
    return '<span class="ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" ' +
      'stroke="currentColor" stroke-width="1.7" stroke-linecap="round" ' +
      'stroke-linejoin="round">' + path + '</svg></span>';
  }

  function renderStats(stats) {
    if (!stats || !stats.length) return '';
    return '<div class="stats">' + stats.map(function (s) {
      return '<div><div class="stat-value">' + esc(s.value) + '</div>' +
        '<div class="stat-label">' + esc(s.label) + '</div></div>';
    }).join('') + '</div>';
  }

  function renderItems(items) {
    if (!items || !items.length) return '';
    return '<ul class="items">' + items.map(function (it) {
      return '<li><span class="t">' + esc(it.title) + '</span>' +
        (it.meta ? '<span class="m">' + esc(it.meta) + '</span>' : '') +
        (it.badge ? '<span class="b">' + esc(it.badge) + '</span>' : '') +
        '</li>';
    }).join('') + '</ul>';
  }

  /* A short bar for each subject: green when the score is strong. */
  function renderBars(bars) {
    if (!bars || !bars.length) return '';
    return '<div class="bars">' + bars.map(function (bar) {
      var pct = Math.max(0, Math.min(100, Number(bar.percent) || 0));
      var tone = pct >= 75 ? 'ok' : (pct >= 50 ? 'warn' : 'bad');
      return '<div class="bar-row">' +
        '<div class="bar-head"><span class="t">' + esc(bar.title) + '</span>' +
        '<span class="m">' + esc(bar.meta || (pct + '%')) + '</span></div>' +
        '<div class="bar-track"><span class="bar-fill ' + tone + '" style="width:' + pct + '%"></span></div>' +
        '</div>';
    }).join('') + '</div>';
  }

  /* One ring shows the share of a whole (for example attendance). */
  function renderRing(card) {
    if (!card.ring) return '';
    var pct = Math.max(0, Math.min(100, Number(card.ring.value) || 0));
    var tone = pct >= 75 ? 'var(--ok)' : (pct >= 50 ? 'var(--warn)' : 'var(--bad)');
    return '<div class="ring-wrap">' +
      '<div class="ring" style="--p:' + pct + ';--ring-c:' + tone + '"><span>' + pct + '%</span></div>' +
      '<div><div class="bar-head"><span class="t">' + esc(card.ring.label || '') + '</span></div>' +
      '<div class="ring-cap">' + esc(card.ring.cap || '') + '</div></div>' +
      '</div>';
  }

  function renderCard(card) {
    var body = card.kind === 'ring'
      ? renderRing(card) + renderItems(card.items)
      : renderStats(card.stats) + renderBars(card.bars) + renderItems(card.items);
    if (!body && !card.note) {
      body = '<p class="empty">' + esc(card.empty || 'Nothing recorded yet.') + '</p>';
    }

    var link = card.link
      ? '<a class="card-link" href="' + esc(card.link.href) + '">' + esc(card.link.label) + '</a>'
      : '';

    return '<article class="card">' +
      '<div class="card-head">' + cardIcon(card.key) +
      '<h2>' + esc(card.title) + '</h2><span class="spacer"></span>' + link + '</div>' +
      body +
      (card.note ? '<p class="note">' + esc(card.note) + '</p>' : '') +
      '</article>';
  }

  /** Show only the shortcuts this role can really use. */
  function trimNavigation(user) {
    // Roles that teach or learn keep the study shortcuts; office staff do not.
    var teachingRoles = [
      'student', 'teacher', 'class_teacher', 'hod', 'dean', 'assistant_dean',
      'dos', 'assistant_dos', 'skilling_dean', 'careers_dean', 'qa_dean',
      'deputy_headteacher', 'headteacher', 'system_admin'
    ];
    var isTeaching = user.group === 'student' || user.group === 'teacher' ||
      teachingRoles.indexOf(user.role) >= 0;

    var adminLink = document.querySelector('[data-nav="admin"]');
    if (adminLink) adminLink.hidden = user.role !== 'system_admin';

    document.querySelectorAll('[data-nav="study"], [data-nav="subjects"], [data-nav="simulations"]')
      .forEach(function (link) { link.hidden = !isTeaching; });

  }

  /* The banner at the top of the page: a real headline and three numbers. */
  function renderHero(hero) {
    var box = document.getElementById('hero');
    if (!box) return;
    if (!hero) { box.hidden = true; return; }
    document.getElementById('heroEyebrow').textContent = hero.eyebrow || '';
    document.getElementById('heroLine').textContent = hero.line || '';
    document.getElementById('heroStats').innerHTML = (hero.stats || []).map(function (stat) {
      return '<div class="hero-stat"><div class="v">' + esc(stat.value) + '</div>' +
        '<div class="l">' + esc(stat.label) + '</div></div>';
    }).join('');
    var cta = document.getElementById('heroCta');
    if (hero.cta) {
      cta.hidden = false;
      cta.textContent = hero.cta.label;
      cta.href = hero.cta.href;
    } else {
      cta.hidden = true;
    }
    box.hidden = false;
  }

  function showNight(state) {
    var banner = document.getElementById('nightBanner');
    var text = document.getElementById('nightText');
    if (!banner || !text || !state) return;

    if (state.phase === 'closed') {
      text.textContent = state.message;
      banner.className = 'banner warn';
      banner.hidden = false;
      return;
    }
    if (state.phase === 'wind_down') {
      text.textContent = state.message;
      banner.className = 'banner warn';
      banner.hidden = false;
      return;
    }
    banner.hidden = true;
  }

  async function load() {
    cardsEl.setAttribute('aria-busy', 'true');
    if (alertBox) alertBox.hidden = true;
    try {
      var data = await MHS.api('/api/dashboard');
      MHSApp.showUser(data.user);
      trimNavigation(data.user);
      renderHero(data.hero);

      var when = new Date();
      document.getElementById('greeting').textContent = greeting() + ', ' + data.user.fullname;
      document.getElementById('subtitle').textContent =
        data.user.role_title + ' · ' +
        when.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

      if (data.user.onboarding_required) {
        document.getElementById('onboardingBanner').hidden = false;
      }
      showNight(data.wellbeing);

      cardsEl.innerHTML = data.cards.length
        ? data.cards.map(renderCard).join('')
        : '<article class="card"><p class="empty">No panels are configured for this role yet.</p></article>';
    } catch (error) {
      MHSApp.handleAuthError(error);
      // Never leave the page on "Loading your panels…".
      document.getElementById('subtitle').textContent = 'Your dashboard could not load just now.';
      cardsEl.innerHTML = '<article class="card"><p class="empty">' +
        esc((error && error.message) || 'Could not load your dashboard.') +
        '</p></article>';
      show((error && error.message) || 'Could not load your dashboard.', 'warn');
    } finally {
      cardsEl.setAttribute('aria-busy', 'false');
    }
  }

  document.getElementById('refreshBtn').addEventListener('click', async function () {
    await load();
    show('Up to date.', 'info');
    setTimeout(function () { if (alertBox) alertBox.hidden = true; }, 1600);
  });

  var moreToggle = document.querySelector('[data-more-toggle]');
  var moreMenu = document.getElementById('moreNavigation');
  if (moreToggle && moreMenu) {
    moreToggle.addEventListener('click', function () {
      var expanded = moreToggle.getAttribute('aria-expanded') === 'true';
      moreToggle.setAttribute('aria-expanded', String(!expanded));
      moreMenu.hidden = expanded;
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && !moreMenu.hidden) {
        moreMenu.hidden = true;
        moreToggle.setAttribute('aria-expanded', 'false');
        moreToggle.focus();
      }
    });
    document.addEventListener('click', function (event) {
      if (!event.target.closest('.side-more')) {
        moreMenu.hidden = true;
        moreToggle.setAttribute('aria-expanded', 'false');
      }
    });
  }

  document.getElementById('year').textContent = new Date().getFullYear();

  (async function start() {
    var user = await MHSApp.requireUser();
    if (!user) return;
    MHSApp.showUser(user);
    trimNavigation(user);
    if (user.must_reset_password) {
      window.location.href = '/onboarding';
      return;
    }
    load();
  })();
})();

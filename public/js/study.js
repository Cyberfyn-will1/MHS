/*
 * MHS study studio.
 *
 * Author : Newton Paul
 * Project: Mengo Hub School (MHS)
 * Created: 2026-12-09
 * Purpose: Browse subjects, read a topic summary, work through two solved
 *          examples one step at a time, and take a server-marked quiz.
 *
 * The browser only receives questions. Answers and marking live on the server
 * (mhs/api/study_api.py), so a score cannot be faked from the console.
 */
(function () {
  'use strict';

  var esc = MHSApp.esc;
  var viewEl = document.getElementById('view');
  var alertBox = document.getElementById('alert');

  var state = {
    user: null,
    subjects: [],
    class: '',
    tab: 'summaries',
    slug: '',
    topic: 0,
    detail: null,
    quiz: null,
    answers: {},
    quizIndex: 0,
    result: null
  };

  var CLASSES = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6'];

  function show(message, tone) {
    if (!alertBox) return;
    alertBox.textContent = message;
    alertBox.className = 'banner ' + (tone || 'warn');
    alertBox.hidden = false;
  }

  function syncUrl() {
    var params = new URLSearchParams();
    if (state.slug) params.set('subject', state.slug);
    if (state.class) params.set('class', state.class);
    if (state.tab !== 'summaries') params.set('tab', state.tab);
    if (state.topic) params.set('topic', String(state.topic));
    var query = params.toString();
    history.replaceState(null, '', (state.slug ? '/study?' : '/study?') + query);
  }

  /* ------------------------------------------------------------- browsing */
  function subjectCard(subject) {
    return '<a class="subject-card" href="/study?subject=' + encodeURIComponent(subject.slug) +
      (state.class ? '&class=' + encodeURIComponent(state.class) : '') + '">' +
      '<div class="top"><span class="subject-mark">' + esc(subject.code) + '</span>' +
      '<div><h3>' + esc(subject.name) + '</h3>' +
      '<span class="m" style="font-size:12px;color:var(--muted)">' + esc(subject.level) + ' · ' + esc(subject.department) + '</span></div></div>' +
      '<p class="desc">' + esc(subject.description) + '</p>' +
      '<div class="meta"><span class="chip">' + subject.topicCount + ' topics</span>' +
      '<span class="chip">' + esc(subject.paper) + '</span>' +
      (state.class && subject.classes.indexOf(state.class) < 0 ? '<span class="chip warn">Not in ' + esc(state.class) + '</span>' : '') +
      '</div></a>';
  }

  function renderBrowse() {
    var list = state.subjects.filter(function (s) {
      if (state.class && s.classes.indexOf(state.class) < 0) return false;
      return true;
    });
    list.sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
    var classes = CLASSES.map(function (c) {
      return '<button class="tab" type="button" data-class="' + c + '" aria-selected="' + (state.class === c) + '">' + c + '</button>';
    }).join('');

    viewEl.innerHTML =
      '<div class="page-head"><div><h1>Summaries by subject</h1>' +
      '<p>Choose a subject to browse its topic summaries, worked examples and practice · ' + (state.class ? 'Class ' + esc(state.class) : 'All classes') + '</p></div></div>' +
      '<div class="study-top">' +
      '<label class="search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>' +
      '<span class="sr-only">Search subjects</span><input id="subjectSearch" type="search" placeholder="Search a subject or code" autocomplete="off"></label>' +
      '<div class="tabs" role="tablist" aria-label="Class">' +
      '<button class="tab" type="button" data-class="" aria-selected="' + (!state.class) + '">All</button>' + classes + '</div>' +
      '</div>' +
      '<section class="subject-grid" id="subjectGrid">' + list.map(subjectCard).join('') + '</section>';

    var search = document.getElementById('subjectSearch');
    search.addEventListener('input', function () {
      var q = this.value.trim().toLowerCase();
      var filtered = list.filter(function (s) {
        return !q || s.name.toLowerCase().indexOf(q) >= 0 || s.code.toLowerCase().indexOf(q) >= 0;
      });
      document.getElementById('subjectGrid').innerHTML = filtered.length
        ? filtered.map(subjectCard).join('')
        : '<p class="empty">No subject matches that search.</p>';
    });

    viewEl.querySelectorAll('[data-class]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.class = btn.dataset.class;
        syncUrl();
        renderBrowse();
      });
    });
  }

  /* -------------------------------------------------------------- summary */
  function topicListItem(topic, index) {
    return '<li><button type="button" data-topic="' + index + '" aria-current="' + (index === state.topic) + '">' +
      '<span class="n">' + String(index + 1).padStart(2, '0') + '</span>' +
      '<span>' + esc(topic.title) + '</span></button></li>';
  }

  function stepsBlock(id, steps, options) {
    var label = (options && options.label) || 'Worked example, step by step';
    var hint = (options && options.hint) || 'Work each step before you reveal the next one.';
    return '<div class="label">' + esc(label) + '</div>' +
      '<p class="note" style="margin-top:0">' + esc(hint) + '</p>' +
      '<ol class="steps" id="' + id + '">' + steps.map(function (step, i) {
        return '<li class="step' + (i === 0 ? ' on' : ' hidden-step') + '" data-step="' + i + '">' +
          '<span class="s-name">Step ' + (i + 1) + ' · ' + esc(step.name) + '</span>' +
          '<span class="s-text">' + esc(step.text) + '</span></li>';
      }).join('') + '</ol>' +
      '<div class="quiz-actions">' +
      '<button class="btn btn-quiet btn-sm" type="button" data-next-step="' + id + '">Next step</button>' +
      '<button class="btn btn-quiet btn-sm" type="button" data-all-steps="' + id + '">Show all</button>' +
      '<span class="spacer"></span><span class="note" id="' + id + '-count"></span>' +
      '</div>';
  }

  // Authored combined scenarios belong to a class. Show one under the topic it
  // matches; otherwise use the topic's own harder scenario built from the bank.
  function topicChallenges(topic) {
    var list = (state.detail && state.detail.challenges) || [];
    var mine = list.filter(function (c) { return c.class === topic.class; });
    var own = [topic.challenge, topic.challenge2].filter(Boolean);
    return (mine.length ? [mine[0]].concat(own.slice(0, 1)) : own).filter(Boolean).slice(0, 2);
  }

  function challengeBlock(challenge) {
    if (!challenge) return '';
    var steps = (challenge.steps || []).map(function (s) { return s; });
    return '<div class="panel"><div class="panel-body">' +
      '<div class="label" style="margin-top:0">Harder scenario · combine the ideas</div>' +
      '<h3 style="font-size:16px;margin-bottom:6px">' + esc(challenge.title) +
      (challenge.class ? ' <span class="chip">' + esc(challenge.class) + '</span>' : '') + '</h3>' +
      '<p class="summary-text">' + esc(challenge.scenario) + '</p>' +
      (challenge.focus ? '<div class="meta-row" style="margin-top:8px">' +
        challenge.focus.map(function (f) { return '<span class="chip">' + esc(f) + '</span>'; }).join('') + '</div>' : '') +
      '<div class="label">What the examiner asks</div>' +
      '<ol>' + (challenge.ask || []).map(function (a) {
        return '<li style="font-size:14px;color:var(--ink-2)">' + esc(a) + '</li>';
      }).join('') + '</ol>' +
      stepsBlock('hardSteps', steps.length ? steps : [], { label: 'Solve it in steps', hint: 'Try each part on paper first, then reveal.' }) +
      '<div class="label">Model answer</div>' +
      '<div class="tip-box" id="hardAnswer" hidden>' + esc(challenge.answer) + '</div>' +
      '<div class="quiz-actions"><button class="btn btn-quiet btn-sm" type="button" data-reveal-answer>Reveal answer</button></div>' +
      '</div></div>';
  }

  function renderTopic() {
    var d = state.detail;
    if (!d) return;
    var topics = d.topics;
    if (!topics.length) {
      viewEl.innerHTML = '<div class="page-head"><div><h1>' + esc(d.name) + '</h1>' +
        '<p>No topic is listed for this class yet.</p></div></div>' +
        '<a class="btn btn-quiet" href="/study">Back to subjects</a>';
      return;
    }
    if (state.topic >= topics.length) state.topic = 0;
    var t = topics[state.topic];
    var classOptions = '<option value=""' + (!state.class ? ' selected' : '') + '>All classes</option>' +
      d.classes.map(function (c) {
        return '<option value="' + c + '"' + (state.class === c ? ' selected' : '') + '>' + c + '</option>';
      }).join('');

    var tabs = [
      ['summaries', 'Summaries'],
      ['quiz', 'Practice'],
      ['flashcards', 'Flashcards']
    ].map(function (pair) {
      return '<button class="tab" type="button" role="tab" data-tab="' + pair[0] + '" aria-selected="' +
        (state.tab === pair[0]) + '">' + pair[1] + '</button>';
    }).join('');

    var main = '';

    if (state.tab === 'summaries') {
      main =
        '<div class="panel"><div class="panel-body">' +
        '<div class="scenario"><div class="eyebrow">Real-life scenario</div><p>' + esc(t.scenario) + '</p>' +
        '<div class="meta-row" style="margin-top:10px">' +
        '<span class="chip">📍 ' + esc(t.location) + '</span>' +
        '<span class="chip">' + esc(t.metric || 'Term ' + t.term) + '</span>' +
        '<span class="chip">' + esc(t.verb) + '</span></div></div>' +
        '<div class="label">Summary</div>' +
        '<p class="summary-text">' + esc(t.summary) + '</p>' +
        '<div class="label">Key terms to remember</div>' +
        '<ul class="keypoints">' + t.keyPoints.map(function (k, i) {
          return '<li>' + esc(k) + '</li>';
        }).join('') + '</ul>' +
        '<div class="label">The rule</div>' +
        '<div class="rule-box"><strong>' + esc(t.rule.label) + '</strong><code>' + esc(t.rule.expr) + '</code></div>' +
        stepsBlock('easySteps', t.steps, { label: 'Worked example', hint: 'Read the situation, then reveal the solution one step at a time.' }) +
        '</div></div>' +
        topicChallenges(t).map(challengeBlock).join('') +
        '<div class="panel"><div class="panel-body">' +
        '<div class="label" style="margin-top:0">Exam tip</div>' +
        '<div class="tip-box">' + esc(t.pitfall) + '</div>' +
        '<div class="note">Competency reference: ' + esc(t.competency) + '</div>' +
        '</div></div>';
    } else if (state.tab === 'quiz') {
      main = '<div id="quizArea"></div>';
    } else {
      main = '<div class="panel"><div class="panel-body">' +
        '<div class="label" style="margin-top:0">Flashcards · ' + esc(t.title) + '</div>' +
        '<div class="cards-flip">' + buildFlashcards(t).map(function (card) {
          return '<button class="flash" type="button" aria-label="' + esc(card.term) + '">' +
            '<span class="flash-inner">' +
            '<span class="flash-face"><span class="tag">' + esc(card.tag) + '</span>' +
            '<span class="term">' + esc(card.term) + '</span>' +
            '<span class="def">' + esc(card.hint) + '</span></span>' +
            '<span class="flash-face flash-back"><span class="tag">Answer</span>' +
            '<span class="def">' + esc(card.back) + '</span></span>' +
            '</span></button>';
        }).join('') + '</div></div></div>';
    }

    viewEl.innerHTML =
      '<div class="study-top">' +
      '<a class="btn btn-quiet btn-sm" href="/study">← Subjects</a>' +
      '<div class="spacer"></div>' +
      '<label class="sr-only" for="classSelect">Class</label>' +
      '<select id="classSelect" class="chip" style="padding:7px 10px">' + classOptions + '</select>' +
      '<div class="tabs" role="tablist" aria-label="Study view">' + tabs + '</div>' +
      '</div>' +
      '<div class="study-layout">' +
      '<div class="study-main">' +
      '<div class="panel"><div class="topic-hero">' +
      '<div class="meta-row"><span class="chip brand">' + esc(d.name) + '</span>' +
      '<span class="chip">' + esc(t.class) + ' · Term ' + t.term + '</span>' +
      '<span class="chip">' + esc(t.competency) + '</span></div>' +
      '<h1>' + esc(t.title) + '</h1></div></div>' +
      main +
      '</div>' +
      '<aside class="side-panel"><div class="panel"><div class="side-title">Topics · ' + topics.length + '</div>' +
      '<ul class="topic-list">' + topics.map(topicListItem).join('') + '</ul></div></aside>' +
      '</div>';

    wireTopicControls(t);
  }

  function buildFlashcards(topic) {
    var cards = topic.keyPoints.map(function (term) {
      return { tag: 'Key term', term: term, hint: 'Tap to see the explanation', back: topic.summary };
    });
    cards.push({ tag: 'Rule', term: topic.rule.label, hint: 'Tap to see the formula', back: topic.rule.expr });
    cards.push({ tag: 'Common mistake', term: 'What should you avoid?', hint: 'Tap to reveal', back: topic.pitfall });
    return cards;
  }

  function wireTopicControls(topic) {
    viewEl.querySelectorAll('[data-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.tab = btn.dataset.tab;
        syncUrl();
        renderTopic();
      });
    });
    var select = document.getElementById('classSelect');
    if (select) {
      select.addEventListener('change', function () {
        state.class = select.value;
        state.topic = 0;
        syncUrl();
        loadSubject();
      });
    }
    viewEl.querySelectorAll('[data-topic]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.topic = parseInt(btn.dataset.topic, 10) || 0;
        state.result = null;
        syncUrl();
        renderTopic();
      });
    });

    // step-by-step reveal
    viewEl.querySelectorAll('[data-next-step]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var list = document.getElementById(btn.dataset.nextStep);
        var hidden = list.querySelector('.hidden-step');
        if (hidden) {
          hidden.classList.remove('hidden-step');
          hidden.classList.add('on');
        }
        if (!list.querySelector('.hidden-step')) btn.disabled = true;
      });
    });
    viewEl.querySelectorAll('[data-all-steps]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var list = document.getElementById(btn.dataset.allSteps);
        list.querySelectorAll('.step').forEach(function (step) {
          step.classList.remove('hidden-step');
          step.classList.add('on');
        });
      });
    });
    var answerBtn = viewEl.querySelector('[data-reveal-answer]');
    if (answerBtn) {
      answerBtn.addEventListener('click', function () {
        var box = document.getElementById('hardAnswer');
        box.hidden = !box.hidden;
        answerBtn.textContent = box.hidden ? 'Reveal answer' : 'Hide answer';
      });
    }

    viewEl.querySelectorAll('.flash').forEach(function (card) {
      card.addEventListener('click', function () { card.classList.toggle('flipped'); });
      card.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          card.classList.toggle('flipped');
        }
      });
    });

    if (state.tab === 'quiz') {
      if (state.quiz && state.quiz.slug === state.detail.slug) renderQuiz();
      else renderQuizStart(topic);
    }
  }

  /* ----------------------------------------------------------------- quiz */
  function renderQuizStart(topic) {
    var area = document.getElementById('quizArea');
    if (!area) return;
    area.innerHTML = '<div class="panel quiz-wrap"><div class="panel-body">' +
      '<h2 style="font-size:17px">Practice · ' + esc(state.detail.name) + '</h2>' +
      '<p class="note">Questions from the class on screen, marked on the school server. Each answer comes with an explanation.</p>' +
      '<div class="quiz-actions"><button class="btn btn-primary" type="button" id="startQuiz">Start practice</button>' +
      '<span class="spacer"></span><span class="chip">' + esc(topic.class) + '</span></div>' +
      '</div></div>';
    document.getElementById('startQuiz').addEventListener('click', startQuiz);
  }

  async function startQuiz() {
    try {
      var data = await MHS.api('/api/study/quiz', {
        method: 'POST',
        body: {
          subject: state.detail.slug,
          // Practise the class on screen, so an S1 learner never meets S4 items.
          class: state.class || (state.topic && state.topic.class) || null,
          limit: 6
        }
      });
      state.quiz = data.quiz;
      state.quiz.slug = state.detail.slug;
      state.answers = {};
      state.quizIndex = 0;
      state.result = null;
      renderQuiz();
    } catch (error) {
      MHSApp.handleAuthError(error);
      show(error.message || 'Could not start practice.', 'warn');
    }
  }

  function renderQuiz() {
    var area = document.getElementById('quizArea');
    if (!area || !state.quiz) return;

    if (state.result) {
      renderResult(area);
      return;
    }

    var quiz = state.quiz;
    var i = state.quizIndex;
    var q = quiz.questions[i];
    var chosen = state.answers[q.id];
    var pct = Math.round((i / quiz.questions.length) * 100);

    area.innerHTML = '<div class="panel quiz-wrap"><div class="panel-body">' +
      '<div class="quiz-meta"><span>Question ' + (i + 1) + ' of ' + quiz.questions.length + '</span>' +
      '<span class="progress"><i style="width:' + pct + '%"></i></span>' +
      '<span class="chip">' + esc(q.kind) + '</span></div>' +
      '<p class="q-prompt">' + esc(q.prompt) + '</p>' +
      '<div class="options" role="group" aria-label="Answers">' +
      q.options.map(function (option, index) {
        return '<button class="option" type="button" data-choice="' + index + '" aria-pressed="' + (chosen === index) + '">' +
          '<span class="k">' + String.fromCharCode(65 + index) + '</span><span>' + esc(option) + '</span></button>';
      }).join('') + '</div>' +
      '<div class="quiz-actions"><button class="btn btn-quiet btn-sm" type="button" id="prevQ"' +
      (i === 0 ? ' disabled' : '') + '>Back</button>' +
      '<span class="spacer"></span>' +
      '<button class="btn btn-primary" type="button" id="nextQ">' +
      (i === quiz.questions.length - 1 ? 'Submit answers' : 'Next') + '</button></div>' +
      '</div></div>';

    area.querySelectorAll('[data-choice]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.answers[q.id] = parseInt(btn.dataset.choice, 10);
        area.querySelectorAll('[data-choice]').forEach(function (other) {
          other.setAttribute('aria-pressed', String(other === btn));
        });
      });
    });
    document.getElementById('prevQ').addEventListener('click', function () {
      if (state.quizIndex > 0) { state.quizIndex -= 1; renderQuiz(); }
    });
    document.getElementById('nextQ').addEventListener('click', function () {
      if (state.answers[q.id] === undefined) {
        show('Choose an answer before you continue.', 'warn');
        return;
      }
      alertBox.hidden = true;
      if (state.quizIndex < quiz.questions.length - 1) {
        state.quizIndex += 1;
        renderQuiz();
      } else {
        submitQuiz();
      }
    });
  }

  async function submitQuiz() {
    var answers = Object.keys(state.answers).map(function (id) {
      return { id: id, choice: state.answers[id] };
    });
    try {
      var data = await MHS.api('/api/study/quiz/submit', {
        method: 'POST',
        body: { quizId: state.quiz.quizId, subject: state.detail.name, answers: answers }
      });
      state.result = data;
      renderQuiz();
    } catch (error) {
      MHSApp.handleAuthError(error);
      show(error.message || 'Could not mark your answers.', 'warn');
    }
  }

  function renderResult(area) {
    var r = state.result;
    var tone = r.score >= 70 ? 'var(--ok)' : r.score >= 50 ? 'var(--warn)' : 'var(--bad)';
    area.innerHTML = '<div class="panel quiz-wrap"><div class="panel-body">' +
      '<div style="display:flex;gap:18px;align-items:center;flex-wrap:wrap">' +
      '<div class="score-ring" style="--p:' + r.score + '"><span>' + r.score + '%</span></div>' +
      '<div><h2 style="font-size:18px">' + (r.score >= 70 ? 'Well done' : r.score >= 50 ? 'Almost there' : 'Keep going') + '</h2>' +
      '<p class="note">' + r.correct + ' of ' + r.total + ' correct. Your result is saved to your dashboard.</p>' +
      '<div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap">' +
      '<button class="btn btn-primary btn-sm" type="button" id="againBtn">Try again</button>' +
      '<a class="btn btn-quiet btn-sm" href="/dashboard">Dashboard</a></div></div></div>' +
      '<div class="label">Review</div>' +
      r.results.map(function (row, index) {
        var q = state.quiz.questions[index];
        return '<div class="result-row"><div class="result-q">' +
          '<span style="color:' + (row.correct ? 'var(--ok)' : 'var(--bad)') + '">' +
          (row.correct ? '✓' : '✕') + '</span> ' + esc(q ? q.prompt : row.topic) + '</div>' +
          '<div class="result-a"><b>Answer:</b> ' + esc(q ? q.options[row.correctIndex] : '') +
          '<br><b>Why:</b> ' + esc(row.explanation) + '</div></div>';
      }).join('') +
      '</div></div>';

    document.getElementById('againBtn').addEventListener('click', function () {
      state.result = null;
      state.quiz = null;
      renderTopic();
    });
  }

  /* --------------------------------------------------------------- loading */
  async function loadSubjects() {
    var url = '/api/study/subjects' + (state.class ? '?class=' + encodeURIComponent(state.class) : '');
    var data = await MHS.api(url);
    state.subjects = data.subjects;
  }

  async function loadSubject() {
    viewEl.setAttribute('aria-busy', 'true');
    try {
      var url = '/api/study/subject/' + encodeURIComponent(state.slug) +
        (state.class ? '?class=' + encodeURIComponent(state.class) : '');
      var data = await MHS.api(url);
      state.detail = data.subject;
      if (!state.detail.topics.length && state.class) {
        state.class = '';
        return loadSubject();
      }
      renderTopic();
    } catch (error) {
      MHSApp.handleAuthError(error);
      show(error.message || 'Could not open that subject.', 'warn');
    } finally {
      viewEl.setAttribute('aria-busy', 'false');
    }
  }

  async function boot() {
    state.user = await MHSApp.requireUser();
    if (!state.user) return;
    MHSApp.showUser(state.user);

    var params = MHSApp.params();
    state.slug = params.get('subject') || '';
    // Default to the learner's assigned class; an explicit URL filter can override it.
    state.class = (params.get('class') || state.user.class || '').toUpperCase();
    if (CLASSES.indexOf(state.class) < 0) state.class = '';
    state.tab = ['summaries', 'quiz', 'flashcards'].indexOf(params.get('tab')) >= 0 ? params.get('tab') : 'summaries';
    state.topic = parseInt(params.get('topic') || '0', 10) || 0;

    try {
      if (!state.slug) {
        await loadSubjects();
        renderBrowse();
      } else {
        await loadSubject();
      }
    } catch (error) {
      MHSApp.handleAuthError(error);
      show(error.message || 'Your summaries could not load.', 'warn');
    }
    document.getElementById('year').textContent = new Date().getFullYear();
  }

  boot();
})();

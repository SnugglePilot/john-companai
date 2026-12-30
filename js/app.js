/*
 * The page: listens, asks state.js for the next state, asks render.js for HTML, puts it on screen.
 * All of the logic lives in state.js and engine.js, so it can be checked without a browser.
 *
 * For scripts and tests:  window.CrownGuide.dispatch({ type: 'climate', id: 'bear' })
 *                         window.CrownGuide.getState()
 *                         window.CrownGuide.setRng(fn)     dice for the climate shift
 */
(function () {
  'use strict';

  var S = window.CrownState, V = window.CrownRender;
  var KEY = 'crown-guide:v1';
  var root = document.documentElement;
  var elClimate = document.getElementById('climate');
  var elRibbon = document.getElementById('ribbon');
  var elMain = document.getElementById('main');
  var elMenu = document.querySelector('.menu');
  var elTop = document.querySelector('.top');

  var state = null;
  var ui = { nav: false, confirmReset: false };
  var rng = Math.random;
  var sigs = {};          // nid -> fingerprint of the card as last drawn
  var sigStop = null;

  function load() {
    try { return JSON.parse(window.localStorage.getItem(KEY) || 'null') || {}; } catch (e) { return {}; }
  }
  function save() {
    try { window.localStorage.setItem(KEY, JSON.stringify(S.persistable(state))); } catch (e) { /* private mode: nothing to keep */ }
  }

  function each(list, fn) { Array.prototype.forEach.call(list, fn); }

  function render(opts) {
    opts = opts || {};
    var m = S.model(state);
    var active = document.activeElement;
    var fid = active && active.getAttribute ? active.getAttribute('data-fid') : null;
    var open = {};
    each(elMain.querySelectorAll('details[open] > summary[data-fid]'), function (el) { open[el.getAttribute('data-fid')] = true; });

    root.setAttribute('data-climate', state.climate);
    elClimate.innerHTML = V.climateBarHTML(state.climate);
    elRibbon.innerHTML = V.ribbonHTML(m.ribbon, m.view.id, m.sequence) +
      V.panelHTML(m.settings, { confirmReset: ui.confirmReset, answered: m.answered });
    elMain.innerHTML = V.stopHTML(m.view, m.tools);

    document.body.classList.toggle('nav-open', ui.nav);
    elMenu.setAttribute('aria-expanded', String(ui.nav));

    each(elMain.querySelectorAll('details > summary[data-fid]'), function (el) {
      if (open[el.getAttribute('data-fid')]) el.parentNode.open = true;
    });

    // Flag the cards the new climate has rewritten.
    if (sigStop !== m.view.id) { sigs = {}; sigStop = m.view.id; }
    var next = {};
    each(elMain.querySelectorAll('[data-sig]'), function (el) {
      var nid = el.getAttribute('data-nid'), sig = el.getAttribute('data-sig');
      if (opts.climateChanged && sigs[nid] !== undefined && sigs[nid] !== sig) el.classList.add('is-changed');
      next[nid] = sig;
    });
    sigs = next;

    if (opts.navigated) {
      window.scrollTo(0, 0);
      try { elMain.focus({ preventScroll: true }); } catch (e) { elMain.focus(); }
    } else if (fid) {
      var again = document.querySelector('[data-fid="' + fid.replace(/"/g, '\\"') + '"]');
      if (again && again !== document.activeElement) {
        try { again.focus({ preventScroll: true }); } catch (e) { again.focus(); }
      }
    }
  }

  function syncHash() {
    if (window.location.hash.replace(/^#/, '') !== state.stop) {
      try { window.location.hash = state.stop; } catch (e) { /* a host that forbids it: the page still works */ }
    }
  }

  function dispatch(action) {
    var before = state;
    state = S.reduce(state, action, rng);
    var navigated = before.stop !== state.stop;
    if (action.type === 'go') ui.nav = false;
    if (action.type !== 'reset-ask') ui.confirmReset = false;
    save();
    render({ navigated: navigated, climateChanged: before.climate !== state.climate });
    if (navigated) syncHash();
    return state;
  }

  function setNav(openNav, focus) {
    ui.nav = openNav;
    document.body.classList.toggle('nav-open', ui.nav);
    elMenu.setAttribute('aria-expanded', String(ui.nav));
    if (!focus) return;
    if (openNav) {
      var cur = elRibbon.querySelector('.is-current') || elRibbon.querySelector('a');
      if (cur) cur.focus();
    } else {
      elMenu.focus();
    }
  }

  document.addEventListener('click', function (ev) {
    var el = ev.target.closest ? ev.target.closest('[data-act]') : null;
    if (!el || el.tagName === 'SELECT') return;
    var act = el.getAttribute('data-act'), arg = el.getAttribute('data-arg'), val = el.getAttribute('data-val');
    if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    ev.preventDefault();
    switch (act) {
      case 'go': dispatch({ type: 'go', id: arg }); syncHash(); break;
      case 'skip': try { elMain.focus(); } catch (e) { /* nothing to do */ } break;
      case 'climate': dispatch({ type: 'climate', id: arg }); break;
      case 'branch': dispatch({ type: 'branch', id: arg, val: val }); break;
      case 'set': dispatch({ type: 'set', key: arg, val: val }); break;
      case 'toggle': dispatch({ type: 'toggle', key: arg }); break;
      case 'shift-standing': dispatch({ type: 'shift-standing', val: Number(val) }); break;
      case 'shift-successes': dispatch({ type: 'shift-successes', val: Number(val) }); break;
      case 'shift-roll': dispatch({ type: 'shift-roll' }); break;
      case 'shift-apply': dispatch({ type: 'shift-apply' }); break;
      case 'law': dispatch({ type: 'law', id: arg }); break;
      case 'law-answer': dispatch({ type: 'law-answer', val: val }); break;
      case 'menu': setNav(!ui.nav, true); break;
      case 'menu-close': setNav(false, true); break;
      case 'reset-ask': ui.confirmReset = true; render(); break;
      case 'reset-no': ui.confirmReset = false; render(); break;
      case 'reset-yes': dispatch({ type: 'reset' }); break;
      default: break;
    }
  });

  document.addEventListener('change', function (ev) {
    var el = ev.target;
    if (el && el.tagName === 'SELECT' && el.getAttribute('data-act') === 'set') {
      dispatch({ type: 'set', key: el.getAttribute('data-arg'), val: el.value });
    }
  });

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && ui.nav) setNav(false, true);
  });

  window.addEventListener('hashchange', function () {
    var h = window.location.hash.replace(/^#/, '');
    if (h && h !== state.stop) dispatch({ type: 'go', id: h });
  });

  // The sticky bar's real height, for the sidebar and the drawer.
  function measureTop() {
    if (elTop) root.style.setProperty('--top-h', elTop.offsetHeight + 'px');
  }
  window.addEventListener('resize', measureTop);

  function start(hot) {
    var saved = hot && typeof hot === 'object' && Object.keys(hot).length ? hot : load();
    state = S.initial(saved);
    var h = window.location.hash.replace(/^#/, '');
    if (h) state = S.reduce(state, { type: 'go', id: h });
    render();
    measureTop();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(measureTop);
  }

  window.CrownGuide = {
    dispatch: dispatch,
    getState: function () { return JSON.parse(JSON.stringify(state)); },
    setRng: function (fn) { rng = typeof fn === 'function' ? fn : Math.random; }
  };

  var hotApi = window.claude && window.claude.hot;
  if (hotApi && typeof hotApi.snapshot === 'function') hotApi.snapshot(function () { return S.persistable(state); });
  if (hotApi && typeof hotApi.ready === 'function') hotApi.ready(start);
  else start(hotApi && hotApi.data ? hotApi.data : {});
})();

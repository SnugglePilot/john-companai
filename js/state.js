/*
 * The page's state and every way it can change, as pure functions.
 *
 *   initial(saved)         -> a valid state from anything (or nothing) saved earlier
 *   reduce(state, action)  -> the next state; never mutates, never throws on bad input
 *   model(state)           -> everything the page needs to draw
 *
 * Actions
 *   { type: 'go', id }                     open a stop
 *   { type: 'climate', id }                set the Crown's climate
 *   { type: 'branch', id, val }            answer a question; an empty val takes the answer back
 *   { type: 'set', key, val }              change a table setting
 *   { type: 'toggle', key }                flip a yes/no table setting
 *   { type: 'shift-standing', val }        climate shift: Company Standing, 0 to 7
 *   { type: 'shift-successes', val }       climate shift: successes rolled, 0 to 6
 *   { type: 'shift-apply' }                climate shift: move the climate to the result (of the roll, or of the Standing alone)
 *   { type: 'law', id }                    pick the law on the table (again to clear)
 *   { type: 'law-answer', val }            'yes' or 'no' to that law's question
 *   { type: 'reset' }                      clear every saved decision and go back to Setup
 *
 * Answers come in two kinds. Who holds an office is kept until it is changed. Anything about the
 * state of the board this turn (which action the Crown can afford, how strong an Army is, the law
 * on the table) is asked afresh each turn. `far` is the furthest stop reached this turn: going past
 * it clears the answers of the stops newly reached, and going back keeps what was answered. Leaving
 * the end of the turn for its start, or Setup for the first phase, begins a new turn and clears them all.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'), require('./rules.js'));
  else root.CrownState = factory(root.CrownEngine, root.CrownRules);
})(typeof self !== 'undefined' ? self : this, function (E, R) {
  'use strict';

  function emptyShift(standing) {
    return { standing: typeof standing === 'number' ? standing : null, successes: null, applied: null };
  }
  function int(v, lo, hi) {
    var n = Math.round(Number(v));
    if (!isFinite(n)) return null;
    return Math.max(lo, Math.min(hi, n));
  }
  function cleanChoices(given) {
    var known = E.branches(), out = {};
    Object.keys(given || {}).forEach(function (k) {
      if (Object.prototype.hasOwnProperty.call(known, k) && known[k].indexOf(given[k]) >= 0) out[k] = given[k];
    });
    return out;
  }

  function initial(saved) {
    saved = saved && typeof saved === 'object' ? saved : {};
    var n = E.normalize(saved);
    var seq = E.sequence(n.settings);
    var stop = typeof saved.stop === 'string' ? E.resolveStop(saved.stop, n.settings) : 'setup';
    var lastTurn = seq.indexOf(saved.lastTurn) >= 0 ? saved.lastTurn : (seq.indexOf(stop) >= 0 ? stop : null);
    var far = seq.indexOf(saved.far) >= 0 && seq.indexOf(saved.far) >= seq.indexOf(lastTurn) ? saved.far : lastTurn;
    var standing = saved.shift ? int(saved.shift.standing, 0, 7) : null;
    return {
      climate: n.climate,
      settings: n.settings,
      choices: cleanChoices(saved.choices),
      stop: stop,
      lastTurn: lastTurn,
      far: far,
      shift: emptyShift(saved.shift && saved.shift.standing !== null && saved.shift.standing !== undefined ? standing : null)
    };
  }

  function clone(s) {
    return {
      climate: s.climate,
      settings: Object.assign({}, s.settings),
      choices: Object.assign({}, s.choices),
      stop: s.stop,
      lastTurn: s.lastTurn,
      far: s.far,
      shift: { standing: s.shift.standing, successes: s.shift.successes, applied: s.shift.applied }
    };
  }

  // Settings can hide stops; keep the current stop and the bookmark pointing somewhere real.
  function settle(n) {
    n.settings = E.normalize({ settings: n.settings }).settings;
    n.stop = E.resolveStop(n.stop, n.settings);
    var seq = E.sequence(n.settings);
    if (seq.indexOf(n.stop) >= 0) n.lastTurn = n.stop;
    else if (seq.indexOf(n.lastTurn) < 0) n.lastTurn = null;
    if (seq.indexOf(n.far) < seq.indexOf(n.lastTurn)) n.far = n.lastTurn;
    return n;
  }

  // Drop the one-turn answers asked at these stops.
  function forget(n, stopIds) {
    E.turnAnswers(stopIds).forEach(function (id) { delete n.choices[id]; });
    if (stopIds.indexOf('parliament') >= 0) n.shift = emptyShift(n.shift.standing);
  }
  // Arriving at stop `to`: whatever is reached for the first time this turn starts with no answers.
  function arrive(n, to) {
    var seq = E.sequence(n.settings);
    var ti = seq.indexOf(to), hi = seq.indexOf(n.far), last = seq.length - 1;
    if (ti < 0 || to === n.stop) return;
    // A new turn: the first stop ever, Setup's "Begin" (or any stop up to the Family phase straight from Setup),
    // or the start of the turn once its end has been reached. One step back from the end is only a step back.
    var begin = n.stop === 'setup' && ti <= seq.indexOf('family');
    if (hi < 0 || begin || (hi === last && ti < last - 1)) { forget(n, seq); n.far = to; }
    else if (ti > hi) { forget(n, seq.slice(hi + 1, ti + 1)); n.far = to; }
  }

  function answer(n, id, val) {
    var meta = E.branchMeta()[id];
    if (!meta) return;
    if (val === '' || val === null || val === undefined) delete n.choices[id];
    else if (meta.options.indexOf(val) >= 0) n.choices[id] = val;
    else return;
    meta.clears.forEach(function (c) { delete n.choices[c]; });
  }

  function reduce(state, action) {
    var n = clone(state);
    var a = action || {};
    switch (a.type) {
      case 'go': {
        var to = E.resolveStop(String(a.id || ''), n.settings);
        arrive(n, to);
        n.stop = to;
        return settle(n);
      }
      case 'climate':
        if (E.CLIMATE_IDS.indexOf(a.id) >= 0) { n.climate = a.id; n.shift.applied = null; }
        return n;
      case 'branch':
        answer(n, a.id, a.val);
        return n;
      case 'set': {
        var def = R.SETTINGS[a.key];
        // Choosing a scenario is a setup act: it puts everything the scenario governs back to its starting state.
        if (a.key === 'scenario' && a.val !== n.settings.scenario && def.options.some(function (o) { return o[0] === a.val; })) {
          Object.keys(R.SETTINGS).forEach(function (k) { if (R.SETTINGS[k].allow) n.settings[k] = E.startValue(k, a.val); });
        }
        if (def && def.type === 'choice' && def.options.some(function (o) { return o[0] === a.val; })) n.settings[a.key] = a.val;
        if (def && def.type === 'switch' && typeof a.val === 'boolean') n.settings[a.key] = a.val;
        return settle(n);
      }
      case 'toggle':
        if (R.SETTINGS[a.key] && R.SETTINGS[a.key].type === 'switch') n.settings[a.key] = !n.settings[a.key];
        return settle(n);
      case 'shift-standing':
        n.shift.standing = int(a.val, 0, 7);
        n.shift.applied = null;
        return n;
      case 'shift-successes':
        n.shift.successes = int(a.val, 0, 6);
        n.shift.applied = null;
        return n;
      case 'shift-apply': {
        // The roll typed in, or the Standing alone where it settles the climate whatever is rolled.
        var sm = E.shiftModel(n.shift, n.climate), out = sm.fixed || sm.result;
        if (out && out.changed) {
          n.climate = out.end;
          n.shift = emptyShift(n.shift.standing);
          n.shift.applied = out.end;
        }
        return n;
      }
      case 'law': {
        var law = E.findLaw(a.id);
        answer(n, 'law', !law || law.id === n.choices.law ? '' : law.id);
        return n;
      }
      case 'law-answer':
        answer(n, 'law-answer', a.val === 'yes' || a.val === 'no' ? a.val : '');
        return n;
      case 'reset':
        return initial(null);
      default:
        return n;
    }
  }

  function model(s) {
    var ctx = { climate: s.climate, settings: s.settings, choices: s.choices, shift: s.shift };
    return {
      climate: s.climate,
      crown: E.crownPlays(s.settings),
      sequence: E.sequence(s.settings),
      ribbon: E.ribbon(ctx),
      view: E.view(s.stop, ctx),
      tools: {
        back: s.lastTurn ? { id: s.lastTurn, title: E.stopTitle(s.lastTurn, s.settings) } : null
      }
    };
  }

  // What is worth keeping between visits. The roll for the climate shift is not.
  function persistable(s) {
    return {
      climate: s.climate, settings: s.settings, choices: s.choices, stop: s.stop, lastTurn: s.lastTurn, far: s.far,
      shift: { standing: s.shift.standing }
    };
  }

  return { initial: initial, reduce: reduce, model: model, persistable: persistable };
});

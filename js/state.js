/*
 * The page's state and every way it can change, as pure functions.
 *
 *   initial(saved)              -> a valid state from anything (or nothing) saved earlier
 *   reduce(state, action, rng)  -> the next state; never mutates, never throws on bad input
 *   model(state)                -> everything the page needs to draw
 *
 * Actions
 *   { type: 'go', id }                     open a stop
 *   { type: 'climate', id }                set the Crown's climate
 *   { type: 'branch', id, val }            answer a question (who holds an office, ...)
 *   { type: 'set', key, val }              change a table setting
 *   { type: 'toggle', key }                flip a yes/no table setting
 *   { type: 'shift-standing', val }        climate shift: Company Standing, 0 to 7
 *   { type: 'shift-successes', val }       climate shift: successes rolled, 0 to 6
 *   { type: 'shift-roll' }                 climate shift: roll six dice with rng
 *   { type: 'shift-apply' }                climate shift: move the climate to the result
 *   { type: 'law', id }                    pick the law on the table (again to clear)
 *   { type: 'law-answer', val }            'yes' or 'no' to that law's question
 *   { type: 'reset' }                      forget every answer
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'), require('./rules.js'));
  else root.CrownState = factory(root.CrownEngine, root.CrownRules);
})(typeof self !== 'undefined' ? self : this, function (E, R) {
  'use strict';

  function emptyShift(standing) {
    return { standing: typeof standing === 'number' ? standing : null, successes: null, dice: null, applied: null };
  }
  function int(v, lo, hi) {
    var n = Math.round(Number(v));
    if (!isFinite(n)) return null;
    return Math.max(lo, Math.min(hi, n));
  }
  function cleanChoices(given) {
    var known = E.branches(), out = {};
    Object.keys(given || {}).forEach(function (k) {
      if (known[k] && known[k].indexOf(given[k]) >= 0) out[k] = given[k];
    });
    return out;
  }

  function initial(saved) {
    saved = saved && typeof saved === 'object' ? saved : {};
    var n = E.normalize(saved);
    var seq = E.sequence(n.settings);
    var stop = typeof saved.stop === 'string' ? E.resolveStop(saved.stop, n.settings) : 'turn';
    var lastTurn = seq.indexOf(saved.lastTurn) >= 0 ? saved.lastTurn : (seq.indexOf(stop) >= 0 ? stop : null);
    var standing = saved.shift ? int(saved.shift.standing, 0, 7) : null;
    return {
      climate: n.climate,
      settings: n.settings,
      choices: cleanChoices(saved.choices),
      stop: stop,
      lastTurn: lastTurn,
      shift: emptyShift(saved.shift && saved.shift.standing !== null && saved.shift.standing !== undefined ? standing : null),
      law: { id: null, answer: null }
    };
  }

  function clone(s) {
    return {
      climate: s.climate,
      settings: Object.assign({}, s.settings),
      choices: Object.assign({}, s.choices),
      stop: s.stop,
      lastTurn: s.lastTurn,
      shift: { standing: s.shift.standing, successes: s.shift.successes, dice: s.shift.dice ? s.shift.dice.slice() : null, applied: s.shift.applied },
      law: { id: s.law.id, answer: s.law.answer }
    };
  }

  // Settings can hide stops; keep the current stop and the bookmark pointing somewhere real.
  function settle(n) {
    n.settings = E.normalize({ settings: n.settings }).settings;
    n.stop = E.resolveStop(n.stop, n.settings);
    var seq = E.sequence(n.settings);
    if (seq.indexOf(n.stop) >= 0) n.lastTurn = n.stop;
    else if (seq.indexOf(n.lastTurn) < 0) n.lastTurn = null;
    return n;
  }

  function reduce(state, action, rng) {
    var n = clone(state);
    var a = action || {};
    switch (a.type) {
      case 'go':
        n.stop = E.resolveStop(String(a.id || ''), n.settings);
        return settle(n);
      case 'climate':
        if (E.CLIMATE_IDS.indexOf(a.id) >= 0) { n.climate = a.id; n.shift.applied = null; }
        return n;
      case 'branch': {
        var opts = E.branches()[a.id];
        if (opts && opts.indexOf(a.val) >= 0) n.choices[a.id] = a.val;
        return n;
      }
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
        n.shift.dice = null;
        n.shift.applied = null;
        return n;
      case 'shift-roll': {
        var roll = typeof rng === 'function' ? rng : Math.random;
        var dice = [];
        for (var i = 0; i < 6; i++) dice.push(1 + Math.min(5, Math.floor(roll() * 6)));
        n.shift.dice = dice;
        n.shift.successes = E.countSuccesses(dice);
        n.shift.applied = null;
        return n;
      }
      case 'shift-apply':
        if (n.shift.standing !== null && n.shift.successes !== null) {
          var end = E.climateShift(n.climate, n.shift.standing, n.shift.successes).end;
          n.climate = end;
          n.shift = emptyShift(n.shift.standing);
          n.shift.applied = end;
        }
        return n;
      case 'law': {
        var law = E.findLaw(a.id);
        n.law = !law || law.id === n.law.id ? { id: null, answer: null } : { id: law.id, answer: null };
        return n;
      }
      case 'law-answer':
        n.law.answer = a.val === 'yes' ? true : a.val === 'no' ? false : null;
        return n;
      case 'reset':
        n.choices = {};
        n.law = { id: null, answer: null };
        n.shift = emptyShift(null);
        return n;
      default:
        return n;
    }
  }

  function model(s) {
    var ctx = { climate: s.climate, settings: s.settings, choices: s.choices };
    return {
      climate: s.climate,
      sequence: E.sequence(s.settings),
      ribbon: E.ribbon(ctx),
      view: E.view(s.stop, ctx),
      settings: E.settingsModel(ctx),
      answered: Object.keys(s.choices).length,
      tools: {
        turn: E.turnMap(ctx),
        shift: E.shiftModel(s.shift, s.climate),
        laws: E.lawsModel(s.law, s.climate),
        back: s.lastTurn ? { id: s.lastTurn, title: E.stopTitle(s.lastTurn, s.settings) } : null
      }
    };
  }

  // What is worth keeping between visits. The dice and the law on the table are not.
  function persistable(s) {
    return {
      climate: s.climate, settings: s.settings, choices: s.choices, stop: s.stop, lastTurn: s.lastTurn,
      shift: { standing: s.shift.standing }
    };
  }

  return { initial: initial, reduce: reduce, model: model, persistable: persistable };
});

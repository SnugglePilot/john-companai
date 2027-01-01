/*
 * Headless engine: turns the rule data into a plain "view" for one stop of the turn,
 * resolved for the Crown's climate, the table settings and the answers given so far.
 * No DOM here, so the page, the command line and the checks all read the same thing.
 *
 *   ctx = { climate: 'lion', settings: {players, scenario, difficulty, dereg, gg, china},
 *           choices: {branchId: optionId}, shift: {standing, successes, applied} }
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./rules.js'));
  else root.CrownEngine = factory(root.CrownRules);
})(typeof self !== 'undefined' ? self : this, function (R) {
  'use strict';

  var CLIMATES = R.CLIMATES;
  var CLIMATE_IDS = CLIMATES.map(function (c) { return c.id; });

  function climateName(id) {
    var c = CLIMATES[CLIMATE_IDS.indexOf(id)];
    return c ? c.name : id;
  }

  // The values a setting may take in the chosen scenario, or null when the scenario leaves it alone.
  function allowed(key, settings) {
    var def = R.SETTINGS[key];
    return (def && def.allow && def.allow[settings.scenario]) || null;
  }
  // Where a scenario starts a setting: its only or first allowed value, else the default.
  function startValue(key, scenario) {
    var allow = allowed(key, { scenario: scenario });
    return allow ? allow[0] : R.SETTINGS[key].def;
  }

  function defaultSettings() {
    var s = {};
    Object.keys(R.SETTINGS).forEach(function (k) { s[k] = R.SETTINGS[k].def; });
    return s;
  }

  // Fill in anything missing or invalid, so callers can pass partial or stale state.
  function normalize(ctx) {
    ctx = ctx || {};
    var settings = defaultSettings();
    var known = {};
    Object.keys(R.SETTINGS).forEach(function (k) {
      var def = R.SETTINGS[k], given = ctx.settings ? ctx.settings[k] : undefined;
      if (def.type === 'switch') { if (typeof given === 'boolean') { settings[k] = given; known[k] = true; } }
      else if (def.options.some(function (o) { return o[0] === given; })) { settings[k] = given; known[k] = true; }
    });
    // State saved before scenarios existed: a game that had Deregulation in sight was not the plain 1710 one.
    if (!known.scenario && known.dereg && settings.dereg !== 'off') settings.scenario = 'long';
    // The scenario fixes some settings and narrows others.
    Object.keys(R.SETTINGS).forEach(function (k) {
      var allow = allowed(k, settings);
      if (allow && allow.indexOf(settings[k]) < 0) settings[k] = allow[0];
    });
    return {
      climate: CLIMATE_IDS.indexOf(ctx.climate) >= 0 ? ctx.climate : 'lion',
      settings: settings,
      choices: ctx.choices || {},
      shift: ctx.shift || {}
    };
  }

  function isBy(v) { return !!(v && typeof v === 'object' && v.byClimate); }
  function pick(v, climate) { return isBy(v) ? v.byClimate[climate] : v; }
  // A short fingerprint, so the page can tell whether a card's content changed.
  function hash(s) {
    var h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }

  // Rules that depend on the kind of game are written as { byPlayers: { two, solo } } or
  // { bySetting: key, cases: {...} }. specialize() picks one side everywhere, so the rest of the
  // engine never sees the difference.
  function playersOf(settings) {
    var p = settings && settings.players;
    return p === 'solo' || p === 'multi' ? p : 'two';
  }
  // The Crown plays only where there are one or two humans. With three or more it is not in the game,
  // and a stop shows the nodes written for that game (its `multi`) or, having none, is left out.
  function crownPlays(settings) { return playersOf(settings) !== 'multi'; }
  // The facts a rule may turn on: scenario, and whether Deregulation, the Governor General and China are in play.
  function facts(settings) {
    settings = settings || {};
    return {
      players: playersOf(settings),
      crown: crownPlays(settings),
      scenario: R.SETTINGS.scenario.options.some(function (o) { return o[0] === settings.scenario; }) ? settings.scenario : R.SETTINGS.scenario.def,
      dereg: settings.dereg === 'on',
      gg: !!settings.gg,
      china: !!settings.china
    };
  }
  function specialize(v, f) {
    if (Array.isArray(v)) return v.map(function (x) { return specialize(x, f); });
    if (v && typeof v === 'object') {
      if (v.byPlayers) return specialize(v.byPlayers[f.players], f);
      if (v.bySetting) return specialize(v.cases[String(f[v.bySetting])], f);
      var o = {};
      Object.keys(v).forEach(function (k) { o[k] = specialize(v[k], f); });
      return o;
    }
    return v;
  }
  var SPECIAL = {};
  function without(o, key) {
    var out = {};
    Object.keys(o).forEach(function (k) { if (k !== key) out[k] = o[k]; });
    return out;
  }
  function rulesFor(settings) {
    var f = facts(settings), key = [f.players, f.scenario, f.dereg, f.gg, f.china].join('|');
    if (!SPECIAL[key]) {
      var source = f.crown ? R.STOPS.map(function (s) { return without(s, 'multi'); })
        : R.STOPS.filter(function (s) { return !!s.multi; }).map(function (s) { return Object.assign(without(s, 'multi'), s.multi); });
      SPECIAL[key] = { stops: specialize(source, f), ties: specialize(R.TIES, f), settings: specialize(R.SETTINGS, f) };
    }
    return SPECIAL[key];
  }

  // Whether the table settings allow something.
  function shown(only, s) {
    if (!only) return true;
    if (only.players && [].concat(only.players).indexOf(playersOf(s)) < 0) return false;
    if ('crown' in only && crownPlays(s) !== only.crown) return false;
    if ('dereg' in only && (s.dereg === 'on') !== only.dereg) return false;
    if ('deregPossible' in only && (s.dereg === 'possible') !== only.deregPossible) return false;
    if ('gg' in only && !!s.gg !== only.gg) return false;
    if ('china' in only && !!s.china !== only.china) return false;
    if (only.difficulty && only.difficulty.indexOf(s.difficulty) < 0) return false;
    if (only.scenario && only.scenario.indexOf(facts(s).scenario) < 0) return false;
    return true;
  }
  // The answer given to a question. An office left in the Crown's hands by an earlier game counts as
  // unanswered where the Crown does not play.
  function given(ctx, id) {
    var a = ctx.choices[id];
    return a === 'crown' && !crownPlays(ctx.settings) ? undefined : a;
  }
  // The same, and the climate and the answers given so far.
  function visible(only, ctx) {
    if (!only) return true;
    if (!shown(only, ctx.settings)) return false;
    if (only.climate && only.climate.indexOf(ctx.climate) < 0) return false;
    if (only.ans) {
      for (var k in only.ans) {
        if (Object.prototype.hasOwnProperty.call(only.ans, k) && only.ans[k].indexOf(given(ctx, k)) < 0) return false;
      }
    }
    // held: { by: ['crown'], of: ['pres-bombay'] }: one of these offices must be in such hands.
    // An office nobody has answered for yet may be, so it rules nothing out.
    if (only.held) {
      var could = only.held.of.some(function (id) {
        var a = given(ctx, id);
        return a === undefined || a === null || a === '' || only.held.by.indexOf(a) >= 0;
      });
      if (!could) return false;
    }
    return true;
  }
  // Something shown because of the difficulty is flagged with it.
  function diffOf(only, ctx) {
    return only && only.difficulty ? ctx.settings.difficulty : '';
  }

  // ------------------------------------------------------------ stops and the ribbon

  function stops(settings) {
    return rulesFor(settings).stops.filter(function (s) { return shown(s.only, settings); });
  }
  function findStop(id, settings) {
    var all = rulesFor(settings).stops;
    for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
    return null;
  }
  // The stops of one game turn, in order.
  function sequence(settings) {
    return stops(settings).filter(function (s) { return s.group === 'turn' || s.group === 'ops'; })
      .map(function (s) { return s.id; });
  }
  // A stop that the current settings hide falls back to the nearest sensible one.
  function resolveStop(id, settings) {
    var all = stops(settings);
    if (all.some(function (s) { return s.id === id; })) return id;
    if (id === 'trade') return 'governor-general';
    if (id === 'governor-general') return 'trade';
    if (id === 'china') return 'bengal';
    if (id === 'firms') return 'family';
    if (id === 'deregulate') return 'london';
    return 'setup';
  }

  function stopTitle(id, settings) {
    var s = findStop(id, settings);
    return s ? (s.short || s.title) : '';
  }

  // Every question in the guide: { id: { options, turn, clears, stops } }
  //   turn    the answer lasts one game turn
  //   clears  answers that depend on this one and are dropped whenever it is answered
  //   stops   where it is asked
  var META = null;
  function planPicks(n) {
    var own = n.own && n.own.byPlayers ? Math.max(n.own.byPlayers.two, n.own.byPlayers.solo) : n.own;
    var ids = [];
    for (var i = 1; i <= own + (n.law ? 1 : 0); i++) ids.push(n.id + '-' + i);
    return ids;
  }
  function branchMeta() {
    if (META) return META;
    META = {};
    var plans = [];
    function add(id, options, turn, stopId) {
      var m = META[id] || (META[id] = { options: [], turn: false, clears: [], stops: [] });
      // The same question may be asked with fewer answers where the Crown does not play.
      options.forEach(function (o) { if (m.options.indexOf(o) < 0) m.options.push(o); });
      if (turn) m.turn = true;
      if (m.stops.indexOf(stopId) < 0) m.stops.push(stopId);
      return m;
    }
    // Every question asked under any answer of this one.
    function beneath(n, out) {
      n.options.forEach(function (o) {
        (function down(nodes) {
          nodes.forEach(function (x) {
            if (x.t !== 'branch') return;
            if (out.indexOf(x.id) < 0 && x.id !== n.id) out.push(x.id);
            x.options.forEach(function (xo) { down(xo.nodes); });
          });
        })(o.nodes);
      });
      return out;
    }
    R.STOPS.forEach(function (st) {
      (function walkAll(nodes) {
        nodes.forEach(function (n) {
          if (n.t === 'branch') {
            var m = add(n.id, n.options.map(function (o) { return o.id; }), !!n.turn, st.id);
            // Asked afresh each time (one event tile after another, one Deploy after another):
            // answering it, even with the same answer, starts everything under it again.
            if (n.fresh) beneath(n, m.clears);
            n.options.forEach(function (o) { walkAll(o.nodes); });
          } else if (n.t === 'plan') {
            var ids = planPicks(n), acts = Object.keys(n.actions).concat(['none']);
            ids.forEach(function (id, i) { add(id, acts, true, st.id).clears = ids.slice(i + 1); });
            plans.push({ law: n.law, ids: ids });
          } else if (n.t === 'tool' && n.tool === 'lawpick') {
            add('law', R.LAWS.map(function (l) { return l.id; }), true, st.id).clears = ['law-answer'];
          } else if (n.t === 'tool' && n.tool === 'vote') {
            add('law-answer', ['yes', 'no'], true, st.id);
          }
        });
      })(st.nodes.concat(st.multi && st.multi.nodes ? st.multi.nodes : []));
    });
    plans.forEach(function (p) {
      if (p.law && META[p.law]) META[p.law].clears = META[p.law].clears.concat(p.ids);
    });
    return META;
  }
  // { branchId: [optionId, ...] }
  function branches() {
    var meta = branchMeta(), out = {};
    Object.keys(meta).forEach(function (id) { out[id] = meta[id].options; });
    return out;
  }
  // The one-turn answers asked at any of these stops.
  function turnAnswers(stopIds) {
    var meta = branchMeta();
    return Object.keys(meta).filter(function (id) {
      return meta[id].turn && meta[id].stops.some(function (s) { return stopIds.indexOf(s) >= 0; });
    });
  }

  function stopItem(s, ctx) {
    var held = s.holder ? (ctx.choices[s.holder] || null) : null;
    if (!crownPlays(ctx.settings) && held !== 'vacant') held = null;
    return {
      id: s.id, title: s.title, short: s.short || s.title, numeral: s.numeral || '', mark: s.mark || '',
      group: s.group, holder: held
    };
  }

  function ribbon(ctx) {
    ctx = normalize(ctx);
    var all = stops(ctx.settings);
    return R.GROUPS.map(function (g) {
      var items = [];
      all.forEach(function (s) {
        var owner = s.group === 'ops' ? 'turn' : s.group;
        if (owner === g.id) items.push(stopItem(s, ctx));
      });
      return { id: g.id, title: g.title, items: items };
    });
  }

  function neighbours(id, ctx) {
    ctx = normalize(ctx);
    var seq = sequence(ctx.settings);
    function ref(sid, label) {
      var s = findStop(sid, ctx.settings);
      return { id: sid, title: s.short || s.title, label: label || '' };
    }
    // The London Season is skipped on the first turn, so the game opens on the Family phase.
    if (id === 'setup') return { prev: null, next: ref('family', 'Begin The Game') };
    if (id === 'scoring') return { prev: ref(seq[seq.length - 1], ''), next: null };
    var i = seq.indexOf(id);
    if (i < 0) return { prev: null, next: null };
    var last = i === seq.length - 1;
    return {
      prev: i > 0 ? ref(seq[i - 1], '') : null,
      next: !last ? ref(seq[i + 1], 'Next')
        : ctx.choices['last-turn'] === 'yes' ? ref('scoring', 'The game is over') : ref(seq[0], 'Next turn')
    };
  }

  // Every way the questions on one page can be answered, depth first: visit(view, choices) is called once
  // for each complete set of answers. Returns how many there were. `limit` stops a runaway walk.
  function everyPath(stopId, ctx, visit, limit) {
    ctx = normalize(ctx);
    var count = 0, max = limit || 20000;
    (function go(choices) {
      if (count >= max) return;
      var c = { climate: ctx.climate, settings: ctx.settings, choices: choices, shift: ctx.shift };
      var v = view(stopId, c), open = null;
      (function find(nodes) {
        for (var i = 0; i < nodes.length && !open; i++) {
          var n = nodes[i];
          if (n.kind !== 'branch') continue;
          if (!n.selected && !n.again) open = n; else find(n.nodes);
        }
      })(v.nodes);
      if (!open) { count++; if (visit) visit(v, choices); return; }
      open.options.forEach(function (o) {
        var next = {};
        Object.keys(choices).forEach(function (k) { next[k] = choices[k]; });
        next[open.id] = o.id;
        go(next);
      });
    })(ctx.choices || {});
    return count;
  }

  // ------------------------------------------------------------ favors

  function costLabel(cost) {
    if (cost === null || cost === undefined) return 'not on offer';
    if (typeof cost === 'string') return (cost.charAt(0) === '+' ? 'Gain ' : 'Pay ') + 'X';
    if (cost === 0) return 'Free';
    return (cost > 0 ? 'Gain ' : 'Pay ') + Math.abs(cost);
  }

  function favorView(f, ctx) {
    if (!visible(f.only, ctx)) return null;
    var dereg = ctx.settings.dereg === 'on' && f.costDereg !== undefined;
    var cost = dereg ? f.costDereg : pick(f.cost, ctx.climate);
    if (cost === null || cost === undefined) return null;
    // What the climate decides about this favor: its price, or only whether it is on offer.
    var clim = '';
    if (!dereg && isBy(f.cost)) {
      var labels = {}, offered = 0;
      CLIMATE_IDS.forEach(function (c) {
        var x = f.cost.byClimate[c];
        if (x === null || x === undefined) return;
        offered++;
        labels[costLabel(x)] = true;
      });
      clim = Object.keys(labels).length > 1 ? 'price' : offered < CLIMATE_IDS.length ? 'offer' : '';
    }
    var v = {
      text: pick(f.text, ctx.climate),
      label: costLabel(cost),
      kind: typeof cost === 'string' ? (cost.charAt(0) === '+' ? 'gain' : 'pay') : cost === 0 ? 'free' : cost > 0 ? 'gain' : 'pay',
      amount: typeof cost === 'string' ? 'X' : Math.abs(cost),
      must: !!f.must,
      note: f.note || '',
      x: f.x || '',
      dereg: dereg,
      clim: clim,
      diff: diffOf(f.only, ctx)
    };
    if (f.costDereg !== undefined && !dereg && ctx.settings.dereg === 'possible') v.note = (v.note ? v.note + ' ' : '') + 'Under Deregulation this becomes ' + costLabel(f.costDereg).toLowerCase() + '.';
    return v;
  }

  // ------------------------------------------------------------ nodes

  // Lines of a step: [{ text, diff }], diff naming the difficulty a line is there for.
  function items(list, ctx) {
    return (list || []).filter(function (it) {
      return typeof it === 'string' || visible(it.only, ctx);
    }).map(function (it) {
      return typeof it === 'string' ? { text: it, diff: '' } : { text: it.text, diff: diffOf(it.only, ctx) };
    });
  }

  function stepView(n, ctx, nid) {
    var c = ctx.climate;
    var v = {
      kind: 'step', nid: nid, who: n.who, title: n.title,
      diff: diffOf(n.only, ctx),
      text: pick(n.text, c) || '',
      callout: n.callout || '',
      steps: items(pick(n.steps, c), ctx),
      list: items(pick(n.list, c), ctx),
      ladder: n.ladder ? { lead: n.ladder.lead || '', rungs: pick(n.ladder.rungs, c).slice(), end: n.ladder.end || '' } : null,
      table: n.table || null,
      ties: (n.ties || []).map(function (t) { return { id: t, text: rulesFor(ctx.settings).ties[t] }; })
        .filter(function (t) { return !!t.text; }),
      notes: items(n.notes, ctx),
      silent: n.silent || '',
      link: n.link ? { to: n.link.to, label: n.link.label } : null,
      // Favors are bought from the Crown with its promise cubes, and its tie-breaks are its own.
      favors: crownPlays(ctx.settings) ? (n.favors || []).map(function (f) { return favorView(f, ctx); }).filter(Boolean) : []
    };
    if (!crownPlays(ctx.settings)) v.ties = [];
    // One thing to do is a sentence, not a list.
    if (!v.text && v.steps.length + v.list.length === 1 && !(v.steps[0] || v.list[0]).diff) {
      v.text = (v.steps[0] || v.list[0]).text;
      v.steps = [];
      v.list = [];
    }
    v.varies = isBy(n.text) || isBy(n.steps) || isBy(n.list) || !!(n.ladder && isBy(n.ladder.rungs));
    // What the climate decides on this card. The page uses it to flag cards that just changed.
    var favVaries = (n.favors || []).some(function (f) { return isBy(f.cost) || isBy(f.text); });
    v.sig = (v.varies || favVaries)
      ? hash(JSON.stringify([v.text, v.steps, v.list, v.ladder ? v.ladder.rungs : [], v.favors.map(function (f) { return f.label + '|' + f.text; })]))
      : '';
    return v;
  }

  // A setting the scenario fixes outright is not shown at all; one it narrows offers only what is left.
  //   lead  how to choose, shown before the control      help  about what is chosen, shown after it
  function settingView(n, ctx, nid) {
    var def = rulesFor(ctx.settings).settings[n.key], value = ctx.settings[n.key], allow = allowed(n.key, ctx.settings);
    if (allow && allow.length < 2) return null;
    if (def.crown && !crownPlays(ctx.settings)) return null;
    return {
      kind: 'setting', nid: nid, key: n.key, label: def.label, type: def.type,
      lead: n.lead || def.lead || '', help: def.help || '', value: value,
      options: def.type === 'choice'
        ? def.options.filter(function (o) { return !allow || allow.indexOf(o[0]) >= 0; })
          .map(function (o) { return { value: o[0], label: o[1], selected: o[0] === value, diff: n.key === 'difficulty' ? o[0] : '' }; })
        : []
    };
  }

  // Every setting the scenario leaves open, in order.
  function settingsModel(ctx) {
    ctx = normalize(ctx);
    return Object.keys(R.SETTINGS).map(function (k) { return settingView({ key: k }, ctx, 'set.' + k); }).filter(Boolean);
  }

  // The Crown's family actions. It walks down its climate's list and never back: each pick offers what
  // is left below the last one. A pick that matches the law's extra action is that extra action, and the
  // Crown carries on for its own; an extra action still unused at the end is attempted then.
  function planNodes(n, ctx, nid, counter) {
    var out = [];
    var rungs = pick(n.rungs, ctx.climate);
    var chart = rungs.map(function (a) { return n.actions[a].label; });
    var lawAct = n.law ? ctx.choices[n.law] : null;
    if (!lawAct || !n.actions[lawAct]) lawAct = null;
    var lawUsed = false, lawRuledOut = false, own = 0, pos = 0, taken = 0, open = false, stopped = false;

    function numbered(def, snid) {
      var v = stepView(def, ctx, snid);
      v.num = ++counter.n;
      return v;
    }
    function actionStep(a, note, snid) {
      var def = n.actions[a];
      var s = { t: 'step', who: 'crown', title: 'Action #' + (taken + 1) + ': ' + def.name };
      ['text', 'steps', 'list', 'ladder', 'ties'].forEach(function (k) { if (def[k]) s[k] = def[k]; });
      if (note) s.notes = [note];
      return numbered(s, snid);
    }
    function info(def, snid) {
      return numbered({ t: 'step', who: 'table', title: def.title, text: def.text }, snid);
    }

    while (own < n.own && pos < rungs.length) {
      var rest = rungs.slice(pos), options = [];
      rest.forEach(function (a) { if (options.indexOf(a) < 0) options.push(a); });
      var id = n.id + '-' + (taken + 1), chosen = ctx.choices[id];
      if (chosen !== 'none' && options.indexOf(chosen) < 0) chosen = null;
      var b = {
        kind: 'branch', nid: nid + '.' + (taken + 1), id: id, q: 'Action #' + (taken + 1) + ': ' + n.q,
        lead: n.lead || '', hint: '', echo: false, turn: true, plain: false, selected: chosen || null, chart: chart,
        options: options.map(function (a) { return { id: a, label: n.actions[a].label, selected: a === chosen }; })
          .concat([{ id: 'none', label: n.none, selected: chosen === 'none' }]),
        nodes: []
      };
      out.push(b);
      if (!chosen) { open = true; break; }
      if (chosen === 'none') {
        b.nodes.push(info(n.stopped, b.nid + '.x'));
        // Ruling out everything left on the list rules the law's action out too, if it was among them.
        lawRuledOut = options.indexOf(lawAct) >= 0;
        stopped = true;
        break;
      }
      var isLaw = !!lawAct && !lawUsed && chosen === lawAct;
      b.nodes.push(actionStep(chosen, isLaw ? n.lawTaken : '', b.nid + '.a'));
      if (isLaw) lawUsed = true; else own++;
      taken++;
      pos += rest.indexOf(chosen) + 1;
    }
    if (!open) {
      if (!stopped && own < n.own) out.push(info(n.spent, nid + '.end'));
      if (lawAct && !lawUsed && !lawRuledOut) out.push(actionStep(lawAct, n.lawLast, nid + '.law'));
    }
    return out;
  }

  function walk(nodes, ctx, prefix, counter) {
    var out = [];
    nodes.forEach(function (n, i) {
      if (!visible(n.only, ctx)) return;
      var nid = prefix + '.' + i;
      if (n.t === 'step') {
        if (n.who === 'crown' && !crownPlays(ctx.settings)) return;
        var s = stepView(n, ctx, nid);
        s.num = ++counter.n;
        out.push(s);
      } else if (n.t === 'branch') {
        var chosen = ctx.choices[n.id];
        if (!n.options.some(function (o) { return o.id === chosen; })) chosen = null;
        // A question may come answered: an office is taken to be filled until it is said to be vacant.
        if (!chosen && n.def && n.options.some(function (o) { return o.id === n.def; })) chosen = n.def;
        var b = {
          kind: 'branch', nid: nid, id: n.id, q: n.q, lead: n.lead || '', hint: n.hint || '', echo: !!n.echo, turn: !!n.turn,
          // Asked already, further up this page: it is not asked again here, and only its steps are shown.
          again: !!(counter.asked && counter.asked[n.id]), wait: n.wait || '',
          // A plain question has nothing under any of its answers: other steps read the answer instead.
          plain: n.options.every(function (o) { return !o.nodes.length; }),
          selected: chosen,
          options: n.options.map(function (o) { return { id: o.id, label: o.label, selected: o.id === chosen }; }),
          nodes: []
        };
        (counter.asked = counter.asked || {})[n.id] = true;
        n.options.forEach(function (o, oi) {
          if (o.id === chosen) b.nodes = walk(o.nodes, ctx, nid + '.' + oi, counter);
        });
        out.push(b);
      } else if (n.t === 'plan') {
        out = out.concat(planNodes(n, ctx, nid, counter));
      } else if (n.t === 'setting') {
        var sv = settingView(n, ctx, nid);
        if (sv) out.push(sv);
      } else if (n.t === 'tool') {
        var t = { kind: 'tool', nid: nid, tool: n.tool, title: n.title || '' };
        if (t.title) t.num = ++counter.n;
        if (n.tool === 'shift') t.shift = shiftModel(ctx.shift, ctx.climate);
        if (n.tool === 'lawpick') t.laws = lawsModel(ctx);
        if (n.tool === 'vote') t.vote = voteModel(n, ctx);
        out.push(t);
      }
    });
    return out;
  }

  function view(stopId, ctx) {
    ctx = normalize(ctx);
    var id = resolveStop(stopId, ctx.settings);
    var s = findStop(id, ctx.settings);
    var seq = sequence(ctx.settings);
    var ops = stops(ctx.settings).filter(function (x) { return x.group === 'ops'; }).map(function (x) { return x.id; });
    var eyebrow = '';
    if (s.group === 'ops') eyebrow = 'IV \u00b7 Company Operation \u00b7 office ' + (ops.indexOf(id) + 1) + ' of ' + ops.length;
    else if (s.group === 'turn') eyebrow = s.numeral ? 'Phase ' + s.numeral : s.id === 'firms' ? 'Between Family and Hiring' : 'Before the London Season';
    else if (s.group === 'ref') eyebrow = 'Reference';
    else if (s.group === 'end') eyebrow = 'After the last turn';
    else eyebrow = 'Before play';
    var nb = neighbours(id, ctx);
    return {
      id: id, title: s.title, numeral: s.numeral || '', group: s.group, eyebrow: eyebrow, intro: s.intro || '',
      notice: (s.notice || []).slice(),
      figure: s.figure || null,
      climate: ctx.climate, climateName: climateName(ctx.climate),
      crown: crownPlays(ctx.settings),
      position: seq.indexOf(id), count: seq.length,
      prev: nb.prev, next: nb.next,
      nodes: walk(s.nodes, ctx, id, { n: 0 })
    };
  }

  // ------------------------------------------------------------ climate shift (Parliament)
  // Six dice are rolled. A 1 or 2 is a success; everything else counts as a failure.
  // standing: the Company Standing space counted from the left, Company Failure being 0 (0 to 7).

  function climateShift(climate, standing, successes) {
    var i = CLIMATE_IDS.indexOf(climate);
    if (i < 0) throw new Error('Unknown climate: ' + climate);
    standing = Math.max(0, Math.min(7, Math.round(standing)));
    successes = Math.max(0, Math.min(6, Math.round(successes)));
    var failures = 6 - successes;
    var tests = [
      { dir: 1, on: successes >= standing, test: 'Successes at least Standing (' + successes + ' against ' + standing + ')' },
      { dir: 1, on: successes > standing, test: 'Successes above Standing (' + successes + ' against ' + standing + ')' },
      { dir: -1, on: failures <= standing, test: 'Failures no more than Standing (' + failures + ' against ' + standing + ')' },
      { dir: -1, on: failures < standing, test: 'Failures below Standing (' + failures + ' against ' + standing + ')' }
    ];
    var moves = tests.map(function (t) {
      var from = i, moved = false;
      if (t.on) {
        var to = Math.max(0, Math.min(CLIMATE_IDS.length - 1, i + t.dir));
        moved = to !== i;
        i = to;
      }
      return {
        dir: t.dir > 0 ? 'right' : 'left', test: t.test, met: t.on, moved: moved,
        from: CLIMATE_IDS[from], to: CLIMATE_IDS[i]
      };
    });
    return {
      start: climate, end: CLIMATE_IDS[i], changed: CLIMATE_IDS[i] !== climate,
      standing: standing, successes: successes, failures: failures, moves: moves
    };
  }

  // At some Standings the dice cannot matter: every count of successes leaves the climate in the same place.
  // (A Bull climate at Standing 4 stays a Bull; any climate at Standing 7 goes two to the left.)
  function shiftFixed(climate, standing) {
    var end = null;
    for (var s = 0; s <= 6; s++) {
      var e = climateShift(climate, standing, s).end;
      if (end !== null && e !== end) return null;
      end = e;
    }
    return { start: climate, end: end, changed: end !== climate, standing: Math.max(0, Math.min(7, Math.round(standing))) };
  }

  // fixed: where the climate ends whatever is rolled, when the Standing alone settles it; then no roll is asked for.
  // result: where it ends for the roll typed in. Once a shift has been applied, neither is offered again.
  function shiftModel(shiftState, climate) {
    shiftState = shiftState || {};
    var standing = typeof shiftState.standing === 'number' ? shiftState.standing : null;
    var successes = typeof shiftState.successes === 'number' ? shiftState.successes : null;
    var applied = shiftState.applied || null;
    var fixed = standing !== null && !applied ? shiftFixed(climate, standing) : null;
    return {
      climate: climate, climateName: climateName(climate),
      standing: standing, successes: successes,
      applied: applied,
      fixed: fixed,
      result: !fixed && standing !== null && successes !== null ? climateShift(climate, standing, successes) : null
    };
  }

  // ------------------------------------------------------------ the voting plan

  function findLaw(key) {
    var k = String(key || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    for (var i = 0; i < R.LAWS.length; i++) if (R.LAWS[i].id === k) return R.LAWS[i];
    return null;
  }
  function other(vote) { return vote === 'for' ? 'against' : 'for'; }

  // answer: true / false for laws that ask a question, otherwise ignored.
  // choices: the answers given so far. A law that asks who holds an office reads the answer from there.
  function lawVerdict(law, climate, answer, choices) {
    if (law.special) return { kind: 'special', vote: null, text: law.special };
    if (law.for) {
      var forNames = law.for.map(climateName);
      var againstNames = CLIMATE_IDS.filter(function (c) { return law.for.indexOf(c) < 0; }).map(climateName);
      return {
        kind: 'climate', vote: law.for.indexOf(climate) >= 0 ? 'for' : 'against',
        forIn: forNames, againstIn: againstNames
      };
    }
    var v = { kind: 'ask', vote: null, question: law.ask, ifYes: law.yes, ifNo: other(law.yes), answer: null, known: '' };
    var held = law.holder && choices ? choices[law.holder] : null;
    if (held) {
      answer = held === 'crown';
      v.known = law.ask.replace(/^Is the Crown (.*)\?$/, answer ? 'The Crown is $1.' : 'The Crown is not $1.');
    }
    if (answer === true || answer === false) {
      v.answer = answer;
      v.vote = answer ? law.yes : other(law.yes);
    }
    return v;
  }

  // The laws to choose from, each with the Crown's vote at a glance, and the one chosen.
  function lawsModel(ctx) {
    var chosen = findLaw(ctx.choices.law);
    return {
      climate: ctx.climate, climateName: climateName(ctx.climate),
      laws: R.LAWS.map(function (l) {
        var q = lawVerdict(l, ctx.climate, null);
        return {
          id: l.id, name: l.name, dilemma: !!l.dilemma, selected: !!chosen && chosen.id === l.id,
          quick: q.kind === 'climate' ? q.vote : q.kind === 'ask' ? 'ask' : 'special'
        };
      }),
      selected: chosen ? { id: chosen.id, name: chosen.name, dilemma: !!chosen.dilemma } : null
    };
  }

  // How the Crown votes on the chosen law, and the extra votes its treasury buys.
  function voteModel(n, ctx) {
    var law = findLaw(ctx.choices.law);
    var said = ctx.choices['law-answer'];
    var money = n.money ? ctx.choices[n.money] : null;
    var known = !!n.votes && money !== null && money !== undefined && n.votes[money] !== undefined;
    return {
      law: law ? { id: law.id, name: law.name, dilemma: !!law.dilemma, note: law.note || '', most: /\bmost\b/.test(law.ask || '') ? R.MOST_NOTE : '' } : null,
      verdict: law ? lawVerdict(law, ctx.climate, said === 'yes' ? true : said === 'no' ? false : null, ctx.choices) : null,
      asked: known, extra: known ? n.votes[money] : 0,
      list: items(n.list, ctx)
    };
  }

  // ------------------------------------------------------------ plain text (command line, checks)

  function plain(s) {
    return String(s).replace(/\*/g, '').replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, function (all, words, url) {
      return url.replace(/^https?:\/\//, '').replace(/\/$/, '') === words ? url : words + ' <' + url + '>';
    }).replace(/\{(1-2|3-4|5-6|5\+)\}/g, '[$1]');
  }
  function tag(d) { return d ? '[' + d.toUpperCase() + '] ' : ''; }

  function toText(v) {
    var out = [];
    out.push(v.title.toUpperCase() + '   [' + v.eyebrow + (v.crown === false ? '' : ' | climate: ' + v.climateName) + ']');
    if (v.intro) out.push(plain(v.intro));
    (v.notice || []).forEach(function (s) { out.push('  (' + plain(s) + ')'); });
    function favLine(f, pad) {
      out.push(pad + '  ' + tag(f.diff) + (f.must ? '[MUST] ' : '') + '[' + f.label + '] ' + plain(f.text) +
        (f.x ? ' ' + f.x : '') + (f.note ? ' ' + f.note : '') +
        (f.clim === 'price' ? ' (price dictated by climate)' : f.clim === 'offer' ? ' (availability dictated by climate)' : ''));
    }
    function nodes(list, depth) {
      var pad = new Array(depth + 1).join('    ');
      list.forEach(function (n) {
        if (n.kind === 'step') {
          var who = n.who === 'crown' ? 'CROWN' : n.who === 'you' ? 'YOU' : 'TABLE';
          out.push('');
          // Without the Crown there is nobody to tell the steps apart by.
          out.push(pad + n.num + '. ' + tag(n.diff) + (v.crown === false ? '' : who + ': ') + n.title);
          if (n.text) out.push(pad + '   ' + plain(n.text));
          if (n.callout) out.push(pad + '   ! ' + plain(n.callout));
          n.steps.forEach(function (s, i) { out.push(pad + '   ' + (i + 1) + ') ' + tag(s.diff) + plain(s.text)); });
          n.list.forEach(function (s) { out.push(pad + '   - ' + tag(s.diff) + plain(s.text)); });
          if (n.ladder) {
            if (n.ladder.lead) out.push(pad + '   ' + n.ladder.lead + ':');
            n.ladder.rungs.forEach(function (r, i) { out.push(pad + '   ' + (i + 1) + '> ' + plain(r)); });
            if (n.ladder.end) out.push(pad + '   else: ' + n.ladder.end);
          }
          if (n.table) n.table.rows.forEach(function (r) { out.push(pad + '   | ' + r.join(' | ')); });
          n.ties.forEach(function (t) { out.push(pad + '   tie: ' + t.text); });
          n.notes.forEach(function (s) { out.push(pad + '   note: ' + tag(s.diff) + plain(s.text)); });
          if (n.silent) out.push(pad + '   not in the Handbook: ' + n.silent);
          if (n.link) out.push(pad + '   -> ' + n.link.label);
          if (n.favors.length) {
            out.push(pad + '   favors:');
            n.favors.forEach(function (f) { favLine(f, pad + ' '); });
          }
        } else if (n.kind === 'branch' && n.again) {
          // Answered further up the page: here only the steps that follow are shown.
          if (n.selected) nodes(n.nodes, depth);
          else { out.push(''); out.push(pad + n.q + ': ' + plain(n.wait)); }
        } else if (n.kind === 'branch') {
          out.push('');
          if (n.lead) out.push(pad + '  (' + plain(n.lead) + ')');
          out.push(pad + '? ' + n.q + '  ' + n.options.map(function (o) {
            return o.selected ? '[' + plain(o.label) + ']' : plain(o.label);
          }).join(' / '));
          nodes(n.nodes, depth + 1);
        } else if (n.kind === 'setting') {
          out.push('');
          if (n.lead) out.push(pad + '  (' + plain(n.lead) + ')');
          out.push(pad + '* ' + n.label + ': ' + (n.type === 'switch' ? (n.value ? 'yes' : 'no')
            : n.options.filter(function (o) { return o.selected; })[0].label));
          if (n.help) out.push(pad + '  ' + plain(n.help));
        } else if (n.kind === 'tool') {
          out.push('');
          if (n.tool === 'lawpick') {
            out.push(pad + '? Which law is on the table?  ' + (n.laws.selected ? '[' + n.laws.selected.name + ']' : '(none chosen)'));
          } else if (n.tool === 'vote') {
            var m = n.vote, vd = m.verdict;
            out.push(pad + n.num + '. CROWN: ' + n.title);
            if (!m.law) out.push(pad + '   Choose the law to see how the Crown votes.');
            else if (vd.kind === 'special') out.push(pad + '   ' + m.law.name + ': ' + plain(vd.text));
            else if (vd.vote) out.push(pad + '   ' + m.law.name + ': ' + (vd.known ? vd.known + ' The' : 'the') + ' Crown votes ' + vd.vote.toUpperCase() + '.');
            else out.push(pad + '   ' + m.law.name + ': ' + vd.question + '  Yes -> ' + vd.ifYes.toUpperCase() + ', No -> ' + vd.ifNo.toUpperCase() + '.');
            if (m.law && m.law.note) out.push(pad + '   note: ' + plain(m.law.note));
            m.list.forEach(function (s) { out.push(pad + '   - ' + plain(s.text)); });
            out.push(pad + '   - ' + (m.asked ? 'Extra votes for its treasury: ' + m.extra + '.' : 'Extra votes for its treasury: answer the question above.'));
          } else if (n.tool === 'shift') {
            out.push(pad + n.num + '. EVERYONE: ' + n.title);
            if (n.shift.fixed) {
              out.push(pad + '   The climate ' + (n.shift.fixed.changed ? 'becomes ' : 'stays at ') + climateName(n.shift.fixed.end) + ' in this instance. No roll is needed.');
            } else {
              out.push(pad + '   Roll six dice. Each [1-2] is a success.');
              if (n.shift.result) out.push(pad + '   The climate ' + (n.shift.result.changed ? 'becomes ' : 'stays at ') + climateName(n.shift.result.end) + '.');
            }
          } else {
            out.push(pad + (n.num ? n.num + '. ' : '') + 'FIGURE: ' + (n.title || n.tool));
          }
        }
      });
    }
    nodes(v.nodes, 0);
    return out.join('\n');
  }

  return {
    CLIMATES: CLIMATES,
    CLIMATE_IDS: CLIMATE_IDS,
    climateName: climateName,
    defaultSettings: defaultSettings,
    normalize: normalize,
    stops: stops,
    rulesFor: rulesFor,
    allowed: allowed,
    startValue: startValue,
    stopTitle: stopTitle,
    branches: branches,
    branchMeta: branchMeta,
    turnAnswers: turnAnswers,
    settingsModel: settingsModel,
    sequence: sequence,
    resolveStop: resolveStop,
    ribbon: ribbon,
    neighbours: neighbours,
    view: view,
    crownPlays: crownPlays,
    playersOf: playersOf,
    everyPath: everyPath,
    climateShift: climateShift,
    findLaw: findLaw,
    lawVerdict: lawVerdict,
    lawsModel: lawsModel,
    shiftModel: shiftModel,
    shiftFixed: shiftFixed,
    costLabel: costLabel,
    toText: toText
  };
});

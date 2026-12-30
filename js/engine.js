/*
 * Headless engine: turns the rule data into a plain "view" for one stop of the turn,
 * resolved for the Crown's climate, the table settings and the answers given so far.
 * No DOM here, so the page, the command line and the checks all read the same thing.
 *
 *   ctx = { climate: 'lion', settings: {difficulty, dereg, gg, china}, choices: {branchId: optionId} }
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
      choices: ctx.choices || {}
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
  function playersOf(settings) { return settings && settings.players === 'solo' ? 'solo' : 'two'; }
  // The facts a rule may turn on: scenario, and whether Deregulation, the Governor General and China are in play.
  function facts(settings) {
    settings = settings || {};
    return {
      players: playersOf(settings),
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
  function rulesFor(settings) {
    var f = facts(settings), key = [f.players, f.scenario, f.dereg, f.gg, f.china].join('|');
    if (!SPECIAL[key]) SPECIAL[key] = { stops: specialize(R.STOPS, f), ties: specialize(R.TIES, f) };
    return SPECIAL[key];
  }

  function visible(only, s) {
    if (!only) return true;
    if (only.players && only.players !== playersOf(s)) return false;
    if ('dereg' in only && (s.dereg === 'on') !== only.dereg) return false;
    if ('deregPossible' in only && (s.dereg === 'possible') !== only.deregPossible) return false;
    if ('gg' in only && !!s.gg !== only.gg) return false;
    if ('china' in only && !!s.china !== only.china) return false;
    if (only.difficulty && only.difficulty.indexOf(s.difficulty) < 0) return false;
    return true;
  }

  // ------------------------------------------------------------ stops and the ribbon

  function stops(settings) {
    return rulesFor(settings).stops.filter(function (s) { return visible(s.only, settings); });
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
    return 'turn';
  }

  function stopTitle(id, settings) {
    var s = findStop(id, settings);
    return s ? (s.short || s.title) : '';
  }
  // Every question in the guide and the answers it accepts: { branchId: [optionId, ...] }
  var BRANCHES = null;
  function branches() {
    if (BRANCHES) return BRANCHES;
    BRANCHES = {};
    (function walkAll(nodes) {
      nodes.forEach(function (n) {
        if (n.t !== 'branch') return;
        BRANCHES[n.id] = n.options.map(function (o) { return o.id; });
        n.options.forEach(function (o) { walkAll(o.nodes); });
      });
    })(R.STOPS.reduce(function (all, st) { return all.concat(st.nodes); }, []));
    return BRANCHES;
  }

  function stopItem(s, ctx) {
    var held = s.holder ? (ctx.choices[s.holder] || null) : null;
    return {
      id: s.id, title: s.title, short: s.short || s.title, numeral: s.numeral || '', mark: s.mark || '',
      gist: s.gist || '', group: s.group, holder: held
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

  // The turn as phases, with the Company Operation offices gathered under one heading.
  function turnMap(ctx) {
    ctx = normalize(ctx);
    var out = [], ops = null;
    stops(ctx.settings).forEach(function (s) {
      if (s.group === 'ops') {
        if (!ops) {
          ops = { kind: 'ops', numeral: 'IV', title: 'Company Operation', gist: 'Each office acts in turn, left to right along the ribbon.', items: [] };
          out.push(ops);
        }
        ops.items.push(stopItem(s, ctx));
      } else if (s.group === 'turn') {
        var item = stopItem(s, ctx);
        item.kind = 'phase';
        out.push(item);
      }
    });
    return out;
  }

  function neighbours(id, ctx) {
    ctx = normalize(ctx);
    var seq = sequence(ctx.settings);
    function ref(sid, label) {
      var s = findStop(sid, ctx.settings);
      return { id: sid, title: s.short || s.title, label: label || '' };
    }
    if (id === 'turn') return { prev: null, next: ref('setup', 'Start') };
    if (id === 'setup') return { prev: ref('turn', ''), next: ref(seq[0], 'Begin the turn') };
    var i = seq.indexOf(id);
    if (i < 0) return { prev: null, next: null };
    return {
      prev: i > 0 ? ref(seq[i - 1], '') : null,
      next: i < seq.length - 1 ? ref(seq[i + 1], 'Next') : ref(seq[0], 'Next turn')
    };
  }

  // ------------------------------------------------------------ favors

  function costLabel(cost) {
    if (cost === null || cost === undefined) return 'not on offer';
    if (typeof cost === 'string') return (cost.charAt(0) === '+' ? 'Gain ' : 'Pay ') + 'X';
    if (cost === 0) return 'Free';
    return (cost > 0 ? 'Gain ' : 'Pay ') + Math.abs(cost);
  }

  function favorView(f, ctx) {
    if (!visible(f.only, ctx.settings)) return null;
    var dereg = ctx.settings.dereg === 'on' && f.costDereg !== undefined;
    var cost = dereg ? f.costDereg : pick(f.cost, ctx.climate);
    if (cost === null || cost === undefined) return null;
    var v = {
      text: pick(f.text, ctx.climate),
      label: costLabel(cost),
      kind: typeof cost === 'string' ? (cost.charAt(0) === '+' ? 'gain' : 'pay') : cost === 0 ? 'free' : cost > 0 ? 'gain' : 'pay',
      amount: typeof cost === 'string' ? 'X' : Math.abs(cost),
      must: !!f.must,
      note: f.note || '',
      x: f.x || '',
      dereg: dereg,
      varies: !dereg && (isBy(f.cost) || isBy(f.text)),
      alts: []
    };
    if (f.costDereg !== undefined && !dereg && ctx.settings.dereg === 'possible') v.note = (v.note ? v.note + ' ' : '') + 'Under Deregulation this becomes ' + costLabel(f.costDereg).toLowerCase() + '.';
    if (v.varies) {
      v.alts = CLIMATES.map(function (c) {
        return {
          id: c.id, name: c.name, current: c.id === ctx.climate,
          label: costLabel(pick(f.cost, c.id)),
          text: isBy(f.text) ? (pick(f.text, c.id) || '') : ''
        };
      });
    }
    return v;
  }

  // ------------------------------------------------------------ nodes

  function items(list, ctx) {
    return (list || []).filter(function (it) {
      return typeof it === 'string' || visible(it.only, ctx.settings);
    }).map(function (it) { return typeof it === 'string' ? it : it.text; });
  }

  function stepView(n, ctx, nid) {
    var c = ctx.climate;
    var v = {
      kind: 'step', nid: nid, who: n.who, title: n.title,
      text: pick(n.text, c) || '',
      steps: items(pick(n.steps, c), ctx),
      list: items(pick(n.list, c), ctx),
      ladder: n.ladder ? { lead: n.ladder.lead || '', rungs: pick(n.ladder.rungs, c).slice(), end: n.ladder.end || '' } : null,
      table: n.table || null,
      ties: (n.ties || []).map(function (t) { return { id: t, text: rulesFor(ctx.settings).ties[t] }; })
        .filter(function (t) { return !!t.text; }),
      notes: items(n.notes, ctx),
      silent: n.silent || '',
      favors: (n.favors || []).map(function (f) { return favorView(f, ctx); }).filter(Boolean)
    };
    var parts = [];
    if (isBy(n.text)) parts.push('text');
    if (isBy(n.steps)) parts.push('steps');
    if (isBy(n.list)) parts.push('list');
    if (n.ladder && isBy(n.ladder.rungs)) parts.push('rungs');
    v.varies = parts.length > 0;
    v.alts = !v.varies ? [] : CLIMATES.map(function (cl) {
      var lines = [];
      if (isBy(n.text)) lines.push(pick(n.text, cl.id));
      if (isBy(n.steps)) lines = lines.concat(items(pick(n.steps, cl.id), ctx));
      if (isBy(n.list)) lines = lines.concat(items(pick(n.list, cl.id), ctx));
      if (n.ladder && isBy(n.ladder.rungs)) lines = lines.concat(pick(n.ladder.rungs, cl.id));
      return { id: cl.id, name: cl.name, current: cl.id === c, lines: lines };
    });
    // What the climate decides on this card. The page uses it to flag cards that just changed.
    var favVaries = (n.favors || []).some(function (f) { return isBy(f.cost) || isBy(f.text); });
    v.sig = (v.varies || favVaries)
      ? hash(JSON.stringify([v.text, v.steps, v.list, v.ladder ? v.ladder.rungs : [], v.favors.map(function (f) { return f.label + '|' + f.text; })]))
      : '';
    return v;
  }

  // A setting the scenario fixes outright is not shown at all; one it narrows offers only what is left.
  function settingView(n, ctx, nid) {
    var def = R.SETTINGS[n.key], value = ctx.settings[n.key], allow = allowed(n.key, ctx.settings);
    if (allow && allow.length < 2) return null;
    return {
      kind: 'setting', nid: nid, key: n.key, label: def.label, type: def.type, help: def.help || '', value: value,
      options: def.type === 'choice'
        ? def.options.filter(function (o) { return !allow || allow.indexOf(o[0]) >= 0; })
          .map(function (o) { return { value: o[0], label: o[1], selected: o[0] === value }; })
        : []
    };
  }

  function settingsModel(ctx) {
    ctx = normalize(ctx);
    return Object.keys(R.SETTINGS).map(function (k) { return settingView({ key: k }, ctx, 'panel.' + k); }).filter(Boolean);
  }

  function walk(nodes, ctx, prefix, counter) {
    var out = [];
    nodes.forEach(function (n, i) {
      if (!visible(n.only, ctx.settings)) return;
      var nid = prefix + '.' + i;
      if (n.t === 'step') {
        var s = stepView(n, ctx, nid);
        s.num = ++counter.n;
        out.push(s);
      } else if (n.t === 'branch') {
        var chosen = ctx.choices[n.id];
        if (!n.options.some(function (o) { return o.id === chosen; })) chosen = null;
        var b = {
          kind: 'branch', nid: nid, id: n.id, q: n.q, hint: n.hint || '', echo: !!n.echo, selected: chosen,
          options: n.options.map(function (o) { return { id: o.id, label: o.label, selected: o.id === chosen }; }),
          nodes: []
        };
        n.options.forEach(function (o, oi) {
          if (o.id === chosen) b.nodes = walk(o.nodes, ctx, nid + '.' + oi, counter);
        });
        out.push(b);
      } else if (n.t === 'setting') {
        var sv = settingView(n, ctx, nid);
        if (sv) out.push(sv);
      } else if (n.t === 'tool') {
        var t = { kind: 'tool', nid: nid, tool: n.tool, title: n.title || '' };
        if (t.title) t.num = ++counter.n;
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
    else eyebrow = 'Before play';
    var nb = neighbours(id, ctx);
    return {
      id: id, title: s.title, numeral: s.numeral || '', group: s.group, eyebrow: eyebrow, intro: s.intro || '',
      climate: ctx.climate, climateName: climateName(ctx.climate),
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
  function countSuccesses(dice) {
    return dice.filter(function (d) { return d <= 2; }).length;
  }

  // ------------------------------------------------------------ the voting plan

  function findLaw(key) {
    var k = String(key || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    for (var i = 0; i < R.LAWS.length; i++) if (R.LAWS[i].id === k) return R.LAWS[i];
    return null;
  }
  function other(vote) { return vote === 'for' ? 'against' : 'for'; }

  // answer: true / false for laws that ask a question, otherwise ignored.
  function lawVerdict(law, climate, answer) {
    if (law.special) return { kind: 'special', vote: null, text: law.special };
    if (law.for) {
      var forNames = law.for.map(climateName);
      var againstNames = CLIMATE_IDS.filter(function (c) { return law.for.indexOf(c) < 0; }).map(climateName);
      return {
        kind: 'climate', vote: law.for.indexOf(climate) >= 0 ? 'for' : 'against',
        forIn: forNames, againstIn: againstNames
      };
    }
    var v = { kind: 'ask', vote: null, question: law.ask, ifYes: law.yes, ifNo: other(law.yes), answer: null };
    if (answer === true || answer === false) {
      v.answer = answer;
      v.vote = answer ? law.yes : other(law.yes);
    }
    return v;
  }

  function lawsModel(lawState, climate) {
    lawState = lawState || {};
    var chosen = findLaw(lawState.id);
    return {
      climate: climate, climateName: climateName(climate),
      laws: R.LAWS.map(function (l) {
        var q = lawVerdict(l, climate, null);
        return {
          id: l.id, name: l.name, dilemma: !!l.dilemma, selected: !!chosen && chosen.id === l.id,
          quick: q.kind === 'climate' ? q.vote : q.kind === 'ask' ? 'ask' : 'special'
        };
      }),
      selected: chosen ? {
        id: chosen.id, name: chosen.name, dilemma: !!chosen.dilemma, note: chosen.note || '',
        verdict: lawVerdict(chosen, climate, lawState.answer)
      } : null
    };
  }

  function shiftModel(shiftState, climate) {
    shiftState = shiftState || {};
    var standing = typeof shiftState.standing === 'number' ? shiftState.standing : null;
    var successes = typeof shiftState.successes === 'number' ? shiftState.successes : null;
    return {
      climate: climate, climateName: climateName(climate),
      standing: standing, successes: successes, dice: shiftState.dice || null,
      applied: shiftState.applied || null,
      result: standing !== null && successes !== null ? climateShift(climate, standing, successes) : null
    };
  }

  // ------------------------------------------------------------ plain text (command line, checks)

  function plain(s) { return String(s).replace(/\*/g, ''); }

  function toText(v) {
    var out = [];
    out.push(v.title.toUpperCase() + '   [' + v.eyebrow + ' | climate: ' + v.climateName + ']');
    if (v.intro) out.push(plain(v.intro));
    function favLine(f, pad) {
      out.push(pad + '  ' + (f.must ? '[MUST] ' : '') + '[' + f.label + '] ' + plain(f.text) +
        (f.x ? ' ' + f.x : '') + (f.note ? ' ' + f.note : ''));
    }
    function nodes(list, depth) {
      var pad = new Array(depth + 1).join('    ');
      list.forEach(function (n) {
        if (n.kind === 'step') {
          var who = n.who === 'crown' ? 'CROWN' : n.who === 'you' ? 'YOU' : 'TABLE';
          out.push('');
          out.push(pad + n.num + '. ' + who + ': ' + n.title);
          if (n.text) out.push(pad + '   ' + plain(n.text));
          n.steps.forEach(function (s, i) { out.push(pad + '   ' + (i + 1) + ') ' + plain(s)); });
          if (n.ladder) {
            if (n.ladder.lead) out.push(pad + '   ' + n.ladder.lead + ':');
            n.ladder.rungs.forEach(function (r, i) { out.push(pad + '   ' + (i + 1) + '> ' + plain(r)); });
            if (n.ladder.end) out.push(pad + '   else: ' + n.ladder.end);
          }
          n.list.forEach(function (s) { out.push(pad + '   - ' + plain(s)); });
          if (n.table) n.table.rows.forEach(function (r) { out.push(pad + '   | ' + r.join(' | ')); });
          n.ties.forEach(function (t) { out.push(pad + '   tie: ' + t.text); });
          n.notes.forEach(function (s) { out.push(pad + '   note: ' + plain(s)); });
          if (n.silent) out.push(pad + '   not in the Handbook: ' + n.silent);
          if (n.favors.length) {
            out.push(pad + '   favors:');
            n.favors.forEach(function (f) { favLine(f, pad + ' '); });
          }
        } else if (n.kind === 'branch') {
          out.push('');
          out.push(pad + '? ' + n.q + '  ' + n.options.map(function (o) {
            return o.selected ? '[' + o.label + ']' : o.label;
          }).join(' / '));
          nodes(n.nodes, depth + 1);
        } else if (n.kind === 'setting') {
          out.push('');
          out.push(pad + '* ' + n.label + ': ' + (n.type === 'switch' ? (n.value ? 'yes' : 'no')
            : n.options.filter(function (o) { return o.selected; })[0].label));
        } else if (n.kind === 'tool') {
          out.push('');
          out.push(pad + (n.num ? n.num + '. ' : '') + 'TOOL: ' + (n.title || n.tool));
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
    settingsModel: settingsModel,
    sequence: sequence,
    resolveStop: resolveStop,
    ribbon: ribbon,
    turnMap: turnMap,
    neighbours: neighbours,
    view: view,
    climateShift: climateShift,
    countSuccesses: countSuccesses,
    findLaw: findLaw,
    lawVerdict: lawVerdict,
    lawsModel: lawsModel,
    shiftModel: shiftModel,
    costLabel: costLabel,
    toText: toText
  };
});

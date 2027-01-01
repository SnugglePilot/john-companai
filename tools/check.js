#!/usr/bin/env node
/*
 * One command that runs every check and reports by exit code:  npm run check
 *
 *  1. Structure   the rule data is well formed (every climate covered, ids unique, ...)
 *  2. Handbook    spot values re-typed here from the Crown Handbook, compared with the data
 *  3. Engine      climate shift, voting plan, navigation, one-turn answers, the page and its shell
 *  4. Sweep       every stop is built for every climate, setting and answer, and rendered
 *
 * The sweeps are shared out between four processes (--jobs N to change that, --jobs 1 for a single one).
 * Each process runs all the other checks as well; they take little time and are counted once.
 */
'use strict';

function arg(name) { var i = process.argv.indexOf(name); return i < 0 ? '' : process.argv[i + 1] || ''; }
var QUIET = process.argv.indexOf('--quiet') >= 0;
var PART = arg('--part') ? arg('--part').split('/').map(Number) : null; // "0/4": set by the launcher below
var JOBS = PART ? 1 : arg('--jobs') ? Number(arg('--jobs')) : 4;
if (!(JOBS >= 1 && JOBS % 1 === 0)) { console.error('--jobs needs a whole number, 1 or more'); process.exit(2); }

function report(r) {
  if (r.failures.length) {
    console.error('FAIL  ' + r.failures.length + ' failed, ' + r.passed + ' passed');
    r.failures.forEach(function (f) { console.error('  x ' + f); });
    return 1;
  }
  if (!QUIET) {
    console.log('ok    ' + r.passed + ' checks passed');
    console.log('      ' + (r.views - r.multiViews) + ' views built: ' + r.about);
    r.more.forEach(function (l) { console.log('      ' + l); });
    console.log('      ' + r.multiViews + ' views and ' + r.multiPaths + ' paths of games for three or more players, where the Crown does not play');
  }
  return 0;
}

if (JOBS > 1) {
  var results = [], left = JOBS;
  var launch = function (i) {
    require('child_process').execFile(process.execPath, [__filename, '--part', i + '/' + JOBS], { maxBuffer: 1 << 26 }, function (err, out, errText) {
      try { results[i] = JSON.parse(out); } catch (e) {
        results[i] = { failures: ['part ' + i + ' of ' + JOBS + ' did not finish: ' + (errText || err || 'no result')], passed: 0, views: 0, multiViews: 0, swept: { passed: 0, views: 0, multiViews: 0 }, more: [] };
      }
      if (--left) return;
      var all = results[0];
      results.slice(1).forEach(function (r) {
        ['passed', 'views', 'multiViews'].forEach(function (k) { all[k] += r.swept[k]; });
        r.failures.forEach(function (f) { if (all.failures.indexOf(f) < 0) all.failures.push(f); });
      });
      process.exit(report(all));
    });
  };
  for (var job = 0; job < JOBS; job++) launch(job);
  return;
}

var path = require('path');
var R = require(path.join('..', 'js', 'rules.js'));
var E = require(path.join('..', 'js', 'engine.js'));
var S = require(path.join('..', 'js', 'state.js'));
var V = null;
try { V = require(path.join('..', 'js', 'render.js')); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }

var CL = ['bull', 'stag', 'lion', 'bear', 'peacock'];
var failures = [];
var passed = 0, views = 0, multiViews = 0;

function ok(cond, msg) { if (cond) passed++; else failures.push(msg); }
function eq(actual, expected, msg) {
  var a = JSON.stringify(actual), b = JSON.stringify(expected);
  ok(a === b, msg + '\n      expected ' + b + '\n      got      ' + a);
}

// Go through a long list: all of it, or in a parallel run this process's share. What the share adds to the
// counts is kept apart, so that the launcher can add the shares up.
var swept = { passed: 0, views: 0, multiViews: 0 };
function sweep(list, fn) {
  var before = [passed, views, multiViews];
  list.forEach(function (x, i) { if (!PART || i % PART[1] === PART[0]) fn(x); });
  swept.passed += passed - before[0];
  swept.views += views - before[1];
  swept.multiViews += multiViews - before[2];
}

// ---------------------------------------------------------------- 1. structure

function isBy(v) { return !!(v && typeof v === 'object' && v.byClimate); }
function checkBy(v, where) {
  if (!isBy(v)) return;
  eq(Object.keys(v.byClimate).sort(), CL.slice().sort(), where + ': by() must cover exactly the five climates');
}

var stopIds = {};
var branchOptions = {};
var DIFFS = ['easy', 'normal', 'hard', 'expert'];
var ROLL = /\{[^}]*\}/g, ROLL_OK = /^\{(1-2|3-4|5-6|5\+)\}$/;

var heldOffices = [];
function checkOnly(only, where) {
  if (!only) return;
  Object.keys(only).forEach(function (k) {
    ok(['players', 'crown', 'scenario', 'dereg', 'deregPossible', 'gg', 'china', 'difficulty', 'climate', 'ans', 'held'].indexOf(k) >= 0, where + ': unknown condition "' + k + '"');
  });
  if (only.held) {
    ok(Array.isArray(only.held.by) && only.held.by.length > 0 && Array.isArray(only.held.of) && only.held.of.length > 0, where + ': "held" names who and which offices');
    (only.held.of || []).forEach(function (id) { heldOffices.push([id, only.held.by, where]); });
  }
  (only.difficulty || []).forEach(function (d) { ok(DIFFS.indexOf(d) >= 0, where + ': unknown difficulty ' + d); });
  (only.scenario || []).forEach(function (sc) { ok(['1710', 'long', '1758', '1813'].indexOf(sc) >= 0, where + ': unknown scenario ' + sc); });
  (only.climate || []).forEach(function (c) { ok(CL.indexOf(c) >= 0, where + ': unknown climate ' + c); });
}
// Every piece of text a rule shows: dice marks must be ones the page can draw.
function checkText(v, where) {
  if (typeof v === 'string') {
    (v.match(ROLL) || []).forEach(function (m) { ok(ROLL_OK.test(m), where + ': unknown roll mark ' + m); });
  } else if (Array.isArray(v)) {
    v.forEach(function (x) { checkText(x, where); });
  } else if (v && typeof v === 'object') {
    Object.keys(v).forEach(function (k) { checkText(v[k], where); });
  }
}

function checkFavor(f, where) {
  checkOnly(f.only, where);
  checkBy(f.cost, where + ' favor cost');
  checkBy(f.text, where + ' favor text');
  var costs = isBy(f.cost) ? CL.map(function (c) { return f.cost.byClimate[c]; }) : [f.cost];
  costs.forEach(function (c) {
    ok(c === null || typeof c === 'number' || c === '-X' || c === '+X', where + ': bad favor cost ' + JSON.stringify(c));
  });
  if (typeof f.cost === 'string') ok(!!f.x, where + ': an X favor needs an explanation of X');
  if (isBy(f.text) && isBy(f.cost)) {
    CL.forEach(function (c) {
      if (f.cost.byClimate[c] !== null) ok(!!f.text.byClimate[c], where + ': favor on offer in ' + c + ' has no text');
    });
  } else {
    ok(isBy(f.text) || (typeof f.text === 'string' && f.text.length > 0), where + ': favor without text');
  }
}
function checkLines(v, where) {
  var lists = isBy(v) ? CL.map(function (c) { return v.byClimate[c]; }) : [v];
  lists.forEach(function (list) {
    ok(Array.isArray(list) && list.length > 0, where + ': needs at least one line');
    (list || []).forEach(function (it) {
      ok(typeof it === 'string' ? it.length > 0 : !!(it && typeof it.text === 'string' && it.text), where + ': a line needs text');
      if (it && typeof it === 'object') checkOnly(it.only, where);
    });
  });
}

function checkStep(n, at) {
  ok(['crown', 'you', 'table'].indexOf(n.who) >= 0, at + ': unknown who "' + n.who + '"');
  ok(!!n.title, at + ': step without a title');
  ['text', 'steps', 'list'].forEach(function (k) { checkBy(n[k], at + ' ' + k); });
  ok(n.text === undefined || isBy(n.text) || typeof n.text === 'string', at + ': text must be one piece of text');
  ok(n.callout === undefined || (typeof n.callout === 'string' && !!n.callout), at + ': a callout must be one piece of text');
  ['steps', 'list', 'notes'].forEach(function (k) { if (n[k] !== undefined) checkLines(n[k], at + ' ' + k); });
  if (n.ladder) {
    checkBy(n.ladder.rungs, at + ' ladder');
    ok(isBy(n.ladder.rungs) || Array.isArray(n.ladder.rungs), at + ': ladder needs rungs');
  }
  (n.ties || []).forEach(function (t) { ok(!!R.TIES[t], at + ': unknown tie "' + t + '"'); });
  (n.favors || []).forEach(function (f, fi) { checkFavor(f, at + ' favor ' + fi); });
  if (n.link) ok(!!n.link.label && R.STOPS.some(function (s) { return s.id === n.link.to; }), at + ': a link needs a label and a real stop');
  ok(!!(n.text || n.steps || n.list || n.ladder || n.favors || n.table), at + ': empty step "' + n.title + '"');
}

function checkNodes(nodes, where, allowEmpty) {
  ok(Array.isArray(nodes) && (allowEmpty || nodes.length > 0), where + ': no nodes');
  (nodes || []).forEach(function (n, i) {
    var at = where + '[' + i + ']';
    checkOnly(n.only, at);
    if (n.t === 'step') {
      checkStep(n, at);
    } else if (n.t === 'branch') {
      ok(!!n.id && !!n.q, at + ': branch needs an id and a question');
      var ids = n.options.map(function (o) { return o.id; });
      ok(ids.length >= 2, at + ': a branch needs at least two options');
      ok(new Set(ids).size === ids.length, at + ': duplicate option ids');
      n.options.forEach(function (o) { ok(!!o.label, at + ': option ' + o.id + ' needs a label'); });
      // A branch id reused elsewhere must offer the same answers, because the answer is shared.
      if (branchOptions[n.id]) eq(ids.slice().sort(), branchOptions[n.id], at + ': branch "' + n.id + '" reused with different options');
      else branchOptions[n.id] = ids.slice().sort();
      // An option may be empty: then the answer is read by other steps, or simply means "nothing to do".
      n.options.forEach(function (o) { checkNodes(o.nodes, at + '>' + o.id, true); });
    } else if (n.t === 'plan') {
      ok(!!n.id && !!n.q && !!n.none, at + ': a plan needs an id, a question and a "none" label');
      checkBy(n.rungs, at + ' rungs');
      CL.forEach(function (c) {
        n.rungs.byClimate[c].forEach(function (a) { ok(!!n.actions[a], at + ': ' + c + ' lists an unknown action "' + a + '"'); });
      });
      Object.keys(n.actions).forEach(function (a) {
        var def = n.actions[a];
        ok(!!def.name && !!def.label, at + ': action ' + a + ' needs a name and a label');
        ok(!!(def.text || def.list || def.steps || def.ladder), at + ': action ' + a + ' says nothing about how it is taken');
      });
      ['stopped', 'spent'].forEach(function (k) { ok(!!(n[k] && n[k].title && n[k].text), at + ': a plan needs "' + k + '"'); });
      ok(!n.law || (!!n.lawTaken && !!n.lawLast), at + ': a plan with a law needs its two notes');
    } else if (n.t === 'setting') {
      ok(!!R.SETTINGS[n.key], at + ': unknown setting "' + n.key + '"');
    } else if (n.t === 'tool') {
      ok(['shift', 'lawpick', 'vote', 'aicard'].indexOf(n.tool) >= 0, at + ': unknown tool "' + n.tool + '"');
    } else {
      ok(false, at + ': unknown node type "' + n.t + '"');
    }
  });
}

// mode(two, solo, multi) values: each must offer exactly those three sides, and none may survive specialising.
// MODES are the games the Crown plays in. With three or more players ('multi') it does not.
var MODES = ['two', 'solo'], PLAYERS = ['two', 'solo', 'multi'];
(function walkModes(v, where) {
  if (Array.isArray(v)) return v.forEach(function (x, i) { walkModes(x, where + '[' + i + ']'); });
  if (!v || typeof v !== 'object') return;
  if (v.byPlayers) eq(Object.keys(v.byPlayers).sort(), ['multi', 'solo', 'two'], where + ': mode() must give a two-player, a solo and a three-or-more side');
  if (v.bySetting) {
    ok(['scenario', 'dereg', 'gg', 'china'].indexOf(v.bySetting) >= 0, where + ': unknown fact "' + v.bySetting + '"');
    eq(Object.keys(v.cases).sort(), v.bySetting === 'scenario' ? ['1710', '1758', '1813', 'long'] : ['false', 'true'], where + ': a case for every value of ' + v.bySetting);
  }
  if (v.only && v.only.players) [].concat(v.only.players).forEach(function (p) { ok(PLAYERS.indexOf(p) >= 0, where + ': only.players must be solo, two or multi'); });
  Object.keys(v).forEach(function (k) { if (k !== 'allow') walkModes(v[k], where + '.' + k); });
})({ stops: R.STOPS, ties: R.TIES, settings: R.SETTINGS }, 'rules');
checkText({ stops: R.STOPS, laws: R.LAWS, settings: R.SETTINGS }, 'rules');

// Every kind of game the rules can be specialised for: each scenario, with what it allows switched both ways.
var VARIANTS = [];
MODES.forEach(function (p) {
  [{ scenario: '1710' }, { scenario: '1710', gg: true, china: true }, { scenario: 'long', dereg: 'possible' }, { scenario: 'long', dereg: 'on', gg: true },
    { scenario: '1758', dereg: 'possible', china: true }, { scenario: '1758', dereg: 'on' }, { scenario: '1813', dereg: 'on', gg: true, china: true }
  ].forEach(function (v) { VARIANTS.push(Object.assign({ players: p }, v)); });
});
VARIANTS.forEach(function (v) {
  var served = E.rulesFor(v), name = JSON.stringify(v);
  ok(!/byPlayers|bySetting/.test(JSON.stringify(served)), name + ': a mode(), flag() or scen() value was not resolved');
  eq(served.stops.map(function (x) { return x.id; }), R.STOPS.map(function (x) { return x.id; }), name + ': same stops in the same order');
  eq(E.normalize({ settings: v }).settings.scenario, v.scenario, name + ': a valid game keeps its scenario');
});
ok(E.rulesFor({ players: 'solo' }) === E.rulesFor({ players: 'solo' }), 'specialised rules are built once');

VARIANTS.forEach(function (variant) {
  stopIds = {};
  E.rulesFor(variant).stops.forEach(function (s) {
    ok(!stopIds[s.id], 'duplicate stop id ' + s.id);
    stopIds[s.id] = true;
    ok(/^[a-z][a-z0-9-]*$/.test(s.id), 'stop id must be a plain hash name: ' + s.id);
    ok(['settings', 'sidebar', 'customize', 'upgrade', 'downloads'].indexOf(s.id) < 0 && s.id.indexOf('comment-') !== 0,
      'stop id is reserved by the host: ' + s.id);
    ok(['start', 'turn', 'ops', 'end', 'ref'].indexOf(s.group) >= 0, s.id + ': unknown group');
    ok(R.GROUPS.some(function (g) { return g.id === (s.group === 'ops' ? 'turn' : s.group); }), s.id + ': its group is not on the ribbon');
    ok(!!s.title, s.id + ': no title');
    ok(typeof s.title === 'string' && (!s.intro || typeof s.intro === 'string'), s.id + ': title and intro must be text');
    checkNodes(s.nodes, s.id);
  });
});
R.STOPS.forEach(function (s) {
  if (s.holder) ok(!!branchOptions[s.holder], s.id + ': holder "' + s.holder + '" is not a branch');
});
ok(R.STOPS.every(function (s) { return s.id !== 'turn'; }), 'the turn-at-a-glance page is gone');

// Questions: what the engine knows about each matches the data, and a one-turn answer belongs to one stop.
(function () {
  var meta = E.branchMeta(), known = E.branches();
  Object.keys(branchOptions).forEach(function (id) {
    ok(!!meta[id], 'the engine knows the question "' + id + '"');
    if (meta[id]) eq(meta[id].options.slice().sort(), branchOptions[id], 'question "' + id + '" offers the same answers in the engine');
  });
  Object.keys(meta).forEach(function (id) {
    eq(known[id], meta[id].options, 'branches() and branchMeta() agree on "' + id + '"');
    if (meta[id].turn) eq(meta[id].stops.length, 1, 'the one-turn answer "' + id + '" is asked at one stop only');
    meta[id].clears.forEach(function (c) { ok(!!meta[c], '"' + id + '" clears a real question: ' + c); });
    ok(!R.STOPS.some(function (s) { return s.id === id; }) || true, 'ok');
  });
  // Who holds an office is remembered; the state of the board this turn is not.
  ['pm', 'court', 'hirer', 'chairman', 'trade', 'gg', 'shipping', 'military', 'pres-bombay', 'gov-bombay', 'cmd-bombay', 'china', 'fam-law', 'fate']
    .forEach(function (id) { ok(!!meta[id] && !meta[id].turn, '"' + id + '" is remembered from turn to turn'); });
  ['fam-vacant', 'fam-gap', 'fam-1', 'fam-2', 'fam-3', 'army-bombay', 'army-madras', 'army-bengal', 'loans', 'expect', 'law', 'law-answer', 'crown-money', 'law-result', 'last-turn', 'dereg-vote']
    .forEach(function (id) { ok(!!meta[id] && meta[id].turn, '"' + id + '" is asked afresh each turn'); });
  eq(meta['fam-1'].clears, ['fam-2', 'fam-3'], 'changing the first family action drops the later ones');
  eq(meta['fam-law'].clears, ['fam-1', 'fam-2', 'fam-3'], 'changing the law drops the family actions');
  eq(meta.law.clears, ['law-answer'], 'a new law forgets the answer to the old one');
  eq(E.turnAnswers(['revenue']).sort(), ['expect', 'loans', 'm-firm-pay'], 'the one-turn answers of a stop');
})();

eq(R.LAWS.length, 25, 'the voting plan lists 25 laws');
R.LAWS.forEach(function (l) {
  var kinds = (l.for ? 1 : 0) + (l.ask ? 1 : 0) + (l.special ? 1 : 0);
  eq(kinds, 1, 'law ' + l.id + ' must be exactly one of: for, ask, special');
  if (l.for) l.for.forEach(function (c) { ok(CL.indexOf(c) >= 0, 'law ' + l.id + ': unknown climate ' + c); });
  if (l.ask) ok(l.yes === 'for' || l.yes === 'against', 'law ' + l.id + ': yes must be for or against');
  if (l.holder) ok(!!branchOptions[l.holder] && branchOptions[l.holder].indexOf('crown') >= 0 && /^Is the Crown .*\?$/.test(l.ask), 'law ' + l.id + ': its holder must be an office question');
  ok(E.findLaw(l.name) === l, 'law ' + l.id + ': its name does not resolve to its id');
});
eq(R.LAWS.filter(function (l) { return l.dilemma; }).length, 5, 'five of the laws are dilemmas');

// ---------------------------------------------------------------- 2. handbook spot values
// Typed in a second time from the Handbook pages, independently of rules.js.

function ctx(climate, choices, settings) {
  return { climate: climate, choices: choices || {}, settings: settings || {} };
}
function flat(nodes, out) {
  out = out || [];
  nodes.forEach(function (n) { out.push(n); if (n.kind === 'branch') flat(n.nodes, out); });
  return out;
}
function stepOf(stop, title, c) {
  var hit = flat(E.view(stop, c).nodes).filter(function (n) { return n.kind === 'step' && n.title === title; })[0];
  if (!hit) failures.push('no step "' + title + '" in ' + stop + ' for ' + JSON.stringify(c));
  return hit || { text: '', steps: [], list: [], notes: [], favors: [], ladder: { rungs: [] } };
}
function nodeOf(stop, test, c) {
  return flat(E.view(stop, c).nodes).filter(test)[0] || null;
}
function branchOf(stop, id, c) {
  return nodeOf(stop, function (n) { return n.kind === 'branch' && n.id === id; }, c);
}
function texts(lines) { return lines.map(function (l) { return l.text; }); }
// Everything a step says, as one string.
function body(s) {
  return [s.text].concat(s.callout || [], texts(s.steps), texts(s.list), texts(s.notes)).join(' ').replace(/\*/g, '');
}
function favorCosts(stop, title, startsWith, choices, settings) {
  return CL.map(function (cl) {
    var f = stepOf(stop, title, ctx(cl, choices, settings)).favors.filter(function (x) { return x.text.indexOf(startsWith) === 0; })[0];
    if (!f) return null;
    return f.kind === 'free' ? 0 : f.kind === 'gain' ? f.amount : -f.amount;
  });
}
function numberIn(stop, title, pattern, choices, settings) {
  return CL.map(function (cl) {
    var m = body(stepOf(stop, title, ctx(cl, choices, settings))).match(pattern);
    return m ? Number(m[1]) : null;
  });
}
var DEREG = { dereg: 'on' }, POSSIBLE = { dereg: 'possible' };
// Every office in the Crown's hands, or in yours, with a strong Army so that the alliance card shows.
var crownAll = { 'army-bombay': '3' }, youAll = {};
Object.keys(E.branches()).forEach(function (id) {
  if (E.branches()[id].indexOf('crown') >= 0) crownAll[id] = 'crown';
  if (E.branches()[id].indexOf('you') >= 0) youAll[id] = 'you';
});

// p.2 Vote to Deregulate, Family
eq(numberIn('deregulate', 'How the Crown votes', /up to £(\d+)/, {}, POSSIBLE), [6, 5, 4, 3, 2], 'deregulation: what the Crown may spend');
eq(CL.map(function (c) { return branchOf('family', 'fam-1', ctx(c)).chart.map(function (r) { return r.split(',')[0]; }); }), [
  ['Seek Share', 'Purchase Shipyard', 'Enlist Writer', 'Enlist Writer', 'Enlist Officer'],
  ['Seek Share', 'Enlist Writer', 'Purchase Shipyard', 'Enlist Writer', 'Enlist Officer'],
  ['Purchase Shipyard', 'Enlist Officer', 'Enlist Writer', 'Enlist Officer'],
  ['Enlist Officer', 'Purchase Luxury', 'Purchase Workshop', 'Enlist Officer', 'Enlist Writer'],
  ['Purchase Workshop', 'Purchase Luxury', 'Enlist Officer', 'Enlist Officer', 'Enlist Writer']
], 'family: the action chart');
eq(branchOf('family', 'fam-1', ctx('bear')).chart.filter(function (r) { return /£/.test(r); }), ['Purchase Luxury, £4', 'Purchase Workshop, £5'], 'family: what the purchases cost');
eq(branchOf('family', 'fam-1', ctx('bull')).chart[1], 'Purchase Shipyard, £2', 'family: what a shipyard costs');
eq(favorCosts('london', 'Before anyone retires', 'Take £1'), [-2, -2, -2, -2, -2], 'london: take £1 before retirements');
eq(favorCosts('london', 'Once the Crown has retired', 'Take £1'), [-1, -1, -1, -1, -1], 'london: take £1 after retirements');
eq(favorCosts('london', "The Crown's Prestige Card", 'Take an enterprise'), [-5, -5, -5, -5, -5], 'london: enterprise card');
eq(favorCosts('london', "The Crown's Prestige Card", 'Take a blackmail'), [-4, -4, -4, -4, -4], 'london: blackmail card');

// p.3 Firms, Hiring
eq(favorCosts('firms', 'If you form a firm', 'Form a private firm', {}, DEREG), [-3, -3, -3, -3, -3], 'firms: forming a firm');
eq(favorCosts('firms', 'Crown investment', 'The Crown makes one investment', {}, DEREG), [-2, -2, null, null, null], 'firms: buy an investment');
eq(favorCosts('hiring', 'Trade company shares', 'Take a Company share'), [-6, -4, -4, -3, -3], 'hiring: take a share');
eq(favorCosts('hiring', 'Trade company shares', 'Give a Company share'), [2, -3, -3, -4, -4], 'hiring: give a share');
eq(favorCosts('hiring', 'Trade company shares', 'Give £1'), [1, 1, 1, 1, 1], 'hiring: give £1');
eq(favorCosts('hiring', 'The Crown elects itself', 'Bribe', { court: 'crown' }), [-3, -3, -3, -3, -3], 'hiring: bribe');
eq(favorCosts('hiring', 'The Crown elects itself', 'Bribe', { court: 'crown' }, DEREG), [-12, -12, -12, -12, -12], 'hiring: bribe under deregulation');
eq(favorCosts('hiring', 'Yours to decide', 'Elect the Crown', { court: 'you' }), [3, 3, 3, 3, 3], 'hiring: elect the Crown');
eq(favorCosts('hiring', 'Yours to decide', 'Elect the Crown', { court: 'you' }, DEREG), [6, 6, 6, 6, 6], 'hiring: elect the Crown under deregulation');
eq(favorCosts('hiring', 'You hire', 'The Crown consents', { hirer: 'you' }), [-2, -2, -2, -2, -2], 'hiring: nepotism consent');
eq(favorCosts('hiring', 'The Crown hires', 'Make a hiring decision', { hirer: 'crown' }), [-3, -3, -3, -3, -3], 'hiring: decide for the Crown');

// p.4-5 Chairman
function alloc(c, settings) { return texts(stepOf('chairman', 'Allocate the Company Balance', ctx(c, crownAll, settings)).steps); }
eq(favorCosts('chairman', "The Chairman's due", 'Owed', youAll), [-1, -1, -1, -1, -1], 'chairman: the due');
eq(favorCosts('chairman', 'Seek debt', "The Crown's shares consent", youAll), [-1, -2, -3, -4, -6], 'chairman: consent beyond three');
eq(CL.map(function (c) { return stepOf('chairman', 'Allocate the Company Balance', ctx(c, youAll)).favors[0].text.match(/£(\d)/)[1]; }), ['3', '4', '4', '4', '5'], 'chairman: allocate to a Crown office');
eq(favorCosts('chairman', 'Seek debt', 'The Crown makes one more', crownAll), [-1, -1, -2, -2, -3], 'crown chairman: one more advance');
eq(favorCosts('chairman', 'Seek debt', 'The Crown makes one fewer', crownAll), [-2, -2, -2, -1, null], 'crown chairman: one fewer advance');
// The Handbook's lists are 2, 3, 4, 4 and 3 lines long. A Governor line and a Governor General line never apply together.
eq(CL.map(function (c) { return alloc(c).length; }), [2, 3, 4, 3, 2], 'crown chairman: allocation list lengths, Director of Trade');
eq(CL.map(function (c) { return alloc(c, { gg: true }).length; }), [2, 3, 4, 3, 2], 'crown chairman: allocation list lengths, Governor General');
eq(alloc('bear').concat(alloc('bear', { gg: true })).filter(function (x, i, a) { return a.indexOf(x) === i; }).length, 4, 'crown chairman: the Bear list has four lines in all');
eq(alloc('peacock').concat(alloc('peacock', { gg: true })).filter(function (x, i, a) { return a.indexOf(x) === i; }).length, 3, 'crown chairman: the Peacock list has three lines in all');
eq([alloc('bull')[1], alloc('bull', { gg: true })[1]], ['£5 to the Director of Trade.', '£5 to the Governor General.'], 'crown chairman: the trade office is named for what is in play');
eq(CL.map(function (c) { return alloc(c)[0].slice(0, 2); }), ['£4', '£4', '£5', '£4', '£5'], 'crown chairman: first allocation');
ok(/Manager of Shipping/.test(body(stepOf('chairman', 'Allocate the Company Balance', ctx('bull', crownAll)))), 'crown chairman: the remainder goes to the Manager of Shipping');

// p.6-7 Director of Trade, Governor General
eq(favorCosts('trade', 'Special Envoy', 'Set what the Crown spends', crownAll), [-2, -2, -1, -1, -1], 'trade: force the spend');
eq(favorCosts('trade', 'Special Envoy', 'The Crown opens trade with China', crownAll), [-3, -3, -3, -3, -3], 'trade: open China');
eq([false, true].map(function (open) { return texts(stepOf('trade', 'Special Envoy', ctx('lion', youAll, { scenario: 'long', china: open })).list); }), [
  ['Open trade with China.', 'Open one closed order in a region the Company does not control.'],
  ['Spend £1 a die.', '{1-2} Open one closed order in a region the Company does not control.']
], 'trade: your envoy has two choices, one to a line, until China is open');
eq(favorCosts('trade', 'Special Envoy', 'Open an order', youAll), [1, 1, 1, null, null], 'trade: open an order for the Crown');
eq(favorCosts('trade', 'Two transfers', 'When this office', youAll), [1, 1, 1, null, null], 'trade: leave things level');
eq(CL.map(function (c) { return stepOf('trade', 'Two transfers', ctx(c, crownAll, { china: true })).steps.length; }), [3, 3, 4, 3, 4], 'trade: transfer list lengths');
eq(CL.map(function (c) { return stepOf('trade', 'Two transfers', ctx(c, crownAll)).steps.length; }), [3, 3, 3, 3, 4], 'trade: no transfer to China while it is closed');
eq(favorCosts('trade', 'Special Envoy', 'The Crown opens trade with China', crownAll, { china: true }), [null, null, null, null, null], 'trade: China cannot be opened twice');
eq(favorCosts('trade', 'Two transfers', 'Have 1 writer', crownAll), [-2, -2, -2, -2, -2], 'trade: direct a transfer');
ok(/exactly £3 on each attempt, for 3 dice/.test(body(stepOf('trade', 'Special Envoy', ctx('lion', crownAll)))), 'trade: the Crown spends £3 for 3 dice');
var GG = { gg: true };
eq(numberIn('governor-general', 'Govern', /roll (\d) dic?e/, crownAll, GG), [5, 3, 3, 3, 2], 'governor general: dice');
eq(CL.map(function (c) { return body(stepOf('governor-general', 'If it succeeds', ctx(c, crownAll, GG))).match(/Tax|Ship|Regiment/)[0]; }), ['Tax', 'Tax', 'Ship', 'Regiment', 'Regiment'], 'governor general: result');

// p.8 Manager of Shipping
eq(CL.map(function (c) { return stepOf('shipping', 'Buy Company ships', ctx(c, crownAll)).text; }), [
  'It buys no Company ships.', 'It buys 1 Company ship, if it can.', 'It buys as many Company ships as it can.',
  'It buys 1 Company ship, if it can.', 'It buys no Company ships.'], 'shipping: buying Company ships');
eq(CL.map(function (c) { var f = stepOf('shipping', 'Buy Company ships', ctx(c, crownAll)).favors[0]; return -f.amount; }), [-1, -2, -3, -1, -2], 'shipping: change its mind');
eq(favorCosts('shipping', 'Buy Company ships', 'The Crown buys another', crownAll), [-1, -1, null, -2, -2], 'shipping: another Company ship');
eq(CL.map(function (c) { return /China/.test(stepOf('shipping', 'Place the ships', ctx(c, crownAll, { china: true })).text); }), [false, false, false, false, true], 'shipping: only the Peacock sends ships to China');
eq(CL.map(function (c) { return /China/.test(E.toText(E.view('shipping', ctx(c, crownAll)))); }), [false, false, false, false, false], 'shipping: no word of China while it is closed');

// p.9 Military Affairs
eq(CL.map(function (c) { return stepOf('military', 'Assign the Officers-in-Training', ctx(c, crownAll)).ladder.rungs[0]; }), [
  'That is a Crown Presidency.', 'That is a Crown Presidency.', 'That is a Crown Presidency.',
  'Where this creates a new Crown majority of pieces.', 'Where this creates a new Crown majority of pieces.'], 'military: first preference');
eq(CL.map(function (c) { return stepOf('military', 'Assign the Officers-in-Training', ctx(c, crownAll)).ladder.rungs.length; }), [7, 7, 7, 7, 7], 'military: seven preferences');

// p.10-13 Presidencies
eq(numberIn('bombay', 'Administer', /at least (\d) dic?e/, crownAll), [3, 2, 2, 2, 1], 'governor: dice');
eq(CL.map(function (c) { return body(stepOf('bombay', 'On each success', ctx(c, crownAll))).match(/Tax|Ship|Regiment/)[0]; }), ['Tax', 'Tax', 'Ship', 'Regiment', 'Regiment'], 'governor: result');
eq(favorCosts('bombay', 'Administer', 'The Crown takes no', crownAll), [-3, -3, -3, -3, -3], 'governor: no Administer');
eq(favorCosts('bombay', 'Local alliances', 'A Crown President consents', Object.assign({}, youAll, { 'pres-bombay': 'crown' })), [-2, -2, -1, 0, 0], 'commander: consent from a Crown President');
eq(favorCosts('bombay', 'Deploy', 'Succeed at a Deploy in a region the Company does not', youAll), [null, null, 1, 1, 1], 'commander: deploy outside');
eq(favorCosts('bombay', 'Deploy', 'Succeed at a Deploy in a Company-controlled', youAll), [1, 1, 1, null, null], 'commander: deploy inside');
eq(favorCosts('bombay', 'Local alliances', 'The Crown buys one more', crownAll), [-2, -2, -2, -1, -1], 'crown commander: extra alliance');
eq(favorCosts('bombay', 'Local alliances', 'The Crown must buy', crownAll), [null, null, -1, -1, -1], 'crown commander: dearer or cheaper');
eq(favorCosts('bombay', 'Local alliances', 'If the Crown also holds', crownAll), [null, null, -1, -2, -2], 'crown commander: no alliance');
eq(numberIn('bombay', 'Muster and roll', /does not control: (\d) dic?e/, crownAll), [6, 5, 4, 3, 2], 'deploy: dice outside the Company');
eq(numberIn('bombay', 'Muster and roll', /Company-controlled region: (\d) dic?e/, crownAll), [2, 3, 4, 5, 6], 'deploy: dice inside the Company');
eq(CL.map(function (c) { return stepOf('bombay', 'Choose a target', ctx(c, crownAll)).ladder.rungs.length; }), [4, 4, 3, 3, 3], 'deploy: target list lengths');
eq(CL.map(function (c) { return /does not/.test(stepOf('bombay', 'Deploy again?', ctx(c, crownAll)).text); }), [true, true, true, false, false], 'deploy again?');
eq(favorCosts('bombay', 'Deploy again?', 'The Crown', crownAll), [-2, -2, -1, -1, -1], 'deploy again: change its mind');
eq(numberIn('bombay', 'Trade: the roll', /to roll at least (\d) dic?e/, crownAll), [2, 3, 4, 5, 6], 'president: trade dice');
// Handbook, "If the Crown is President": "the required minimum number of dice to still trade".
['bombay', 'madras', 'bengal'].forEach(function (id) {
  var c = ctx('lion', crownAll), roll = stepOf(id, 'Trade: the roll', c).list.map(function (l) { return l.text; });
  eq(roll.slice(0, 2), ['The Crown spends whatever it takes to roll at least *4 dice*. That number is a minimum.', 'If it cannot pay for that many, it does not trade.'], id + ': the trade dice are a minimum, and a Crown that cannot pay for them does not trade');
  ok(roll.indexOf('It trades in fewer regions only if that is the only way to reach its minimum.') >= 0, id + ': fewer regions only to reach the minimum');
});
eq(numberIn('china', 'Trade in China', /at least (\d) dic?e/, crownAll, { china: true }), [1, 2, 2, 3, 3], 'china: dice');

// What a Crown Commander buys, by climate and the strength of its Army. The Handbook: Bull and Stag never;
// the Lion the cheapest once the Army is 3 strong; the Bear and Peacock the dearest once it is 2 strong.
(function () {
  function buys(c, strength) {
    var ch = Object.assign({}, crownAll);
    if (strength === null) delete ch['army-bombay']; else ch['army-bombay'] = strength;
    var s = nodeOf('bombay', function (n) { return n.kind === 'step' && n.title === 'Local alliances'; }, ctx(c, ch));
    return !s ? '?' : /cheapest/.test(s.text) ? 'cheap' : /most expensive/.test(s.text) ? 'dear' : /no local alliance/.test(s.text) ? 'none' : s.text;
  }
  eq(CL.map(function (c) { return ['0', '1', '2', '3'].map(function (n) { return buys(c, n); }); }), [
    ['none', 'none', 'none', 'none'], ['none', 'none', 'none', 'none'],
    ['none', 'none', 'none', 'cheap'],
    ['none', 'none', 'dear', 'dear'], ['none', 'none', 'dear', 'dear']
  ], 'crown commander: what it buys at each strength');
  eq(CL.map(function (c) { return buys(c, null); }), ['none', 'none', '?', '?', '?'], 'crown commander: nothing is said until the strength is known, where it matters');
  eq(CL.map(function (c) { return !!branchOf('bombay', 'army-bombay', ctx(c, crownAll)); }), [false, false, true, true, true], 'the Army is sized up only in the climates where its strength matters');
  eq(branchOf('bombay', 'army-bombay', ctx('lion', crownAll)).options.map(function (o) { return o.label; }), ['0', '1', '2', '3 or more'], 'the strengths on offer');
  ok(!/strength of [23] or more/.test(E.toText(E.view('bombay', ctx('lion', crownAll)))), 'no "if its Army is strength 3 or more" left to read');
})();

// p.14 Revenue
eq(numberIn('revenue', 'Dividends', /leaves £(\d)/, crownAll), [0, 2, 4, 6, 8], 'revenue: what the Crown leaves in the Balance');
eq(favorCosts('revenue', 'Dividends', 'The Crown pays one dividend fewer', crownAll), [-2, -2, -1, -1, -1], 'revenue: one fewer dividend');
eq(favorCosts('revenue', 'Dividends', 'The Crown pays one dividend more', crownAll), [-1, -1, -2, -2, -2], 'revenue: one more dividend');
eq(favorCosts('revenue', 'Emergency investment', 'The Crown invests', {}, DEREG), [-4, -4, -4, -4, -4], 'revenue: emergency investment');

// p.15 Parliament
eq(favorCosts('parliament', 'Choose the policy', 'The Crown moves the policy', crownAll), [-4, -4, -4, -4, -4], 'parliament: other policy');
// The Handbook's table: £0-3 none, £4-6 +1, £7-10 +2, £11-14 +3, £15 or more +4.
(function () {
  var q = branchOf('parliament', 'crown-money', ctx('lion', { pm: 'you' }));
  eq(q.options.map(function (o) { return o.label; }), ['£0 to £3', '£4 to £6', '£7 to £10', '£11 to £14', '£15 or more'], 'parliament: the treasury bands');
  eq(q.options.map(function (o) {
    return nodeOf('parliament', function (n) { return n.kind === 'tool' && n.tool === 'vote'; }, ctx('lion', { pm: 'you', 'crown-money': o.id })).vote.extra;
  }), [0, 1, 2, 3, 4], 'parliament: votes from treasury');
})();

// Crown board
eq(stepOf('favors', 'On the Crown board', ctx('lion')).favors.map(function (f) { return (f.kind === 'gain' ? '+' : '-') + f.amount; }),
  ['+2', '-4', '+3', '-5', '+4', '-6', '+1', '-3', '+5', '-7', '+4', '+2'], 'crown board favors');
eq(stepOf('favors', 'On the Crown board', ctx('lion', {}, { difficulty: 'easy' })).favors.length, 13, 'easy mode adds the promise card favor');

// p.16 the voting plan, as "for" climates per law
var PLAN = {
  'Army Spending': 'bear peacock', 'Company Aids Government': 'bear peacock', 'Debt Restructure': 'bull stag',
  'Envoy to China': 'lion bear peacock', 'Industry Subsidy': 'lion bear peacock', 'Sepoy Recruitment': 'lion bear peacock',
  'Ship Subsidy': 'bull stag lion', 'Trade Regulations': 'bear peacock', 'Treasure Reform': 'bull stag',
  'Window Tax Repeal': 'peacock', 'Writer Graft Reform': 'bull'
};
Object.keys(PLAN).forEach(function (name) {
  var law = E.findLaw(name);
  ok(!!law, 'voting plan: missing law ' + name);
  if (!law) return;
  eq(CL.filter(function (c) { return E.lawVerdict(law, c).vote === 'for'; }).join(' '), PLAN[name], 'voting plan: ' + name);
});
var ASKS = {
  'Board of Control': 'for', 'Calico Acts': 'for', 'Governor General': 'for', 'Inclosure Acts': 'for',
  'Masses Demand Franchise!': 'against', 'Military Oversight': 'for', 'Public Demands Impeachment!': 'for',
  'Relief Demanded for Indian Famine!': 'against', 'Royal Protection': 'for', 'Tenure Limits': 'against',
  'War Against France!': 'for', 'Writer Privileges': 'for', 'Zamindar Taxes': 'for'
};
Object.keys(ASKS).forEach(function (name) {
  var law = E.findLaw(name);
  ok(!!law && E.lawVerdict(law, 'lion', true).vote === ASKS[name], 'voting plan: ' + name + ' on a yes');
  ok(!!law && E.lawVerdict(law, 'lion', false).vote !== ASKS[name], 'voting plan: ' + name + ' on a no');
});
eq(Object.keys(PLAN).length + Object.keys(ASKS).length + 1, 25, 'voting plan: every law is covered by a check');
// The laws that ask who holds an office, typed again: which office each one asks about.
eq(R.LAWS.filter(function (l) { return l.holder; }).map(function (l) { return l.name + ' > ' + l.holder; }).sort(), [
  'Board of Control > pm', 'Governor General > trade', 'Military Oversight > pm', 'Public Demands Impeachment! > pm',
  'Tenure Limits > chairman', 'War Against France! > pm'
], 'voting plan: the laws that turn on an office');

// ---------------------------------------------------------------- 2b. solo and two-player differences
// Typed from the Handbook's [SOLO ONLY] and [2P ONLY] marks and the Rules of Play, "Playing with One or Two".

function titlesOf(stop, c) {
  return flat(E.view(stop, c).nodes).filter(function (n) { return n.kind === 'step'; }).map(function (n) { return n.title; });
}

(function () {
  var SOLO = { players: 'solo' }, TWO = { players: 'two' };
  var titles = titlesOf;
  function favorOf(stop, title, startsWith, c) {
    return stepOf(stop, title, c).favors.filter(function (f) { return f.text.indexOf(startsWith) === 0; })[0] || null;
  }
  function has(text, bit, msg) { ok(String(text).indexOf(bit) >= 0, msg + ': expected "' + bit + '" in "' + text + '"'); }

  eq(E.normalize({}).settings.players, 'two', 'a game is for two players unless told otherwise');
  eq(E.normalize({ settings: { players: 'nine' } }).settings.players, 'two', 'an unknown player count falls back to two');
  eq([SOLO, TWO].map(function (p) { return E.view('setup', ctx('lion', {}, p)).title; }), ['Setting up the game', 'Setting up the game'], 'setup title: the same for either player count');
  eq([SOLO, TWO].map(function (p) { return E.view('setup', ctx('lion', {}, p)).intro; }), ['', ''], 'setup has no subtitle');
  eq(E.view('setup', ctx('lion', {}, SOLO)).nodes[0].key, 'players', 'the Solo / Two players selector leads the setup stop');
  eq(E.sequence(SOLO), E.sequence(TWO), 'the turn has the same stops either way');

  // Promise cubes: 6 each solo, 4 each with two; Hard hands the Crown 4 more.
  has(body(stepOf('setup', 'Share out the promise cubes', ctx('lion', {}, SOLO))), '6 for the Crown and 6 for you', 'solo cubes');
  has(body(stepOf('setup', 'Share out the promise cubes', ctx('lion', {}, TWO))), '4 for the Crown and 4 for each of you', 'two-player cubes');
  has(body(stepOf('setup', 'Share out the promise cubes', ctx('lion', {}, { players: 'solo', difficulty: 'hard' }))), 'It holds 10 and you hold 2', 'solo cubes on Hard');
  has(body(stepOf('setup', 'Share out the promise cubes', ctx('lion', {}, { players: 'two', difficulty: 'hard' }))), 'It holds 8 and each of you holds 2', 'two-player cubes on Hard');
  // Setup cards: draw 3 keep 1 give 2, four times -> 4 and 8.
  has(body(stepOf('setup', 'Deal the setup cards', ctx('lion', {}, SOLO))), 'Draw 3, keep 1 and give 2', 'solo setup cards');
  has(body(stepOf('setup', 'Deal the setup cards', ctx('lion', {}, SOLO))), 'you hold 4 and the Crown holds 8', 'solo setup card totals');
  has(body(stepOf('setup', 'Deal the setup cards', ctx('lion', {}, TWO))), 'draws 3, keeps 2 and gives 1', 'two-player setup cards');
  // Rules of Play, setup: the extra cards come in only with five or six players. Expert gives the Crown 3 of them.
  [SOLO, TWO].forEach(function (p) {
    has(stepOf('setup', 'Deal the setup cards', ctx('lion', {}, p)).callout || '', 'Set the 6 extra cards aside', p.players + ': the extra setup cards come out');
    has(body(stepOf('setup', 'Deal the setup cards', ctx('lion', {}, Object.assign({}, p, { difficulty: 'expert' })))), '3 of the extra setup cards you set aside', p.players + ', Expert: the Crown takes 3 of them');
  });
  ok(titles('setup', ctx('lion', {}, TWO)).indexOf('The Player Button') >= 0, 'two players use the Player Button');
  ok(titles('setup', ctx('lion', {}, SOLO)).indexOf('The Player Button') < 0, 'a solo game has no Player Button');
  ok(titles('ai-card', ctx('lion', {}, SOLO)).indexOf('The Player Button') < 0, 'no Player Button among the solo tie-breaks');
  ok(titles('ai-card', ctx('lion', {}, SOLO)).indexOf('Anything left open') >= 0, 'solo: open choices are the soloist\'s');

  // Firms: denying an investment is solo only; hostile takeovers and the Button order are 2P only.
  var firmsSolo = { players: 'solo', dereg: 'on', scenario: 'long' }, firmsTwo = { players: 'two', dereg: 'on', scenario: 'long' };
  eq(CL.map(function (cl) { var f = favorOf('firms', 'Crown investment', 'Deny', ctx(cl, {}, firmsSolo)); return f ? f.label : null; }),
    [null, null, 'Pay X', 'Pay X', 'Pay X'], 'solo: deny the Crown\'s investment, lion to peacock only');
  eq(CL.map(function (cl) { return favorOf('firms', 'Crown investment', 'Deny', ctx(cl, {}, firmsTwo)); }),
    [null, null, null, null, null], 'two players cannot deny the Crown\'s investment');
  ok(titles('firms', ctx('lion', {}, firmsTwo)).indexOf('Hostile takeover') >= 0, 'two players: hostile takeover favor');
  ok(titles('firms', ctx('lion', {}, firmsSolo)).indexOf('Hostile takeover') < 0, 'solo: no hostile takeover favor');
  eq(favorCosts('firms', 'Crown investment', 'The Crown makes one investment', {}, firmsSolo), [-2, -2, null, null, null], 'solo keeps the bull/stag investment favor');

  // Hiring.
  ok(!!favorOf('hiring', 'Campaign as usual', 'Persuade', ctx('lion', { court: 'nobody' }, TWO)), 'two players: persuade the Crown\'s shares');
  ok(!favorOf('hiring', 'Campaign as usual', 'Persuade', ctx('lion', { court: 'nobody' }, SOLO)), 'solo: no persuading the Crown\'s shares');
  var nepSolo = favorOf('hiring', 'The Crown hires', 'Consent to the Crown hiring', ctx('lion', { hirer: 'crown' }, SOLO));
  var nepTwo = favorOf('hiring', 'The Crown hires', 'Consent to the Crown hiring', ctx('lion', { hirer: 'crown' }, TWO));
  eq([nepSolo && nepSolo.label, nepSolo && nepSolo.must], ['Gain 2', true], 'solo: consent to Crown nepotism gains 2 and is owed');
  eq([nepTwo && nepTwo.label, nepTwo && !!nepTwo.must], ['Gain 1', false], 'two players: unanimous consent gains 1 each');

  // Upkeep: the idle-writer favor. Final Scoring: the solo failure table.
  var idle = favorOf('upkeep', 'Writers left idle', 'You have one or more writers', ctx('lion', {}, SOLO));
  eq(idle && idle.label, 'Gain 1', 'solo: idle writers in a Crown Presidency gain 1');
  ok(titles('upkeep', ctx('lion', {}, TWO)).indexOf('Writers left idle') < 0, 'two players: no idle-writer favor');
  ok(titles('scoring', ctx('lion', { fate: 'no' }, TWO)).indexOf('Failure in a solo game') < 0, 'two players: no solo failure table');
  ok(titles('scoring', ctx('lion', { fate: 'yes' }, SOLO)).indexOf('Failure in a solo game') < 0, 'solo: no failure table when the Company survives');
  // The Handbook's table, typed again: turn -> adjustment, for each scenario row. Long 1710 uses the 1710 row.
  var printed = {
    '1710': { 1: '-5', 2: '-4', 3: '-3', 4: '-2', 5: '-1', 6: '0', 7: '0', 8: '0' },
    '1758': { 3: '-5', 4: '-4', 5: '-3', 6: '-2', 7: '-1' },
    '1813': { 5: '-4', 6: '-3', 7: '-2', 8: '-1' }
  };
  printed.long = printed['1710'];
  Object.keys(printed).forEach(function (sc) {
    var t = stepOf('scoring', 'Failure in a solo game', ctx('lion', { fate: 'no' }, { players: 'solo', scenario: sc })).table || { head: [], rows: [[]] }, got = {};
    t.head.slice(1).forEach(function (turn, i) { got[turn] = t.rows[0][i + 1]; });
    eq(got, printed[sc], 'solo: Company failure adjustment, ' + sc);
    eq(t.rows.length, 1, 'solo scoring shows only the row for ' + sc);
  });

  // The Button drops out of every tie-break list in a solo game.
  var buttonTies = 0;
  E.stops(E.normalize({ settings: firmsSolo }).settings).forEach(function (s) {
    flat(E.view(s.id, ctx('lion', { shipping: 'crown', hirer: 'crown', 'pres-bombay': 'crown' }, firmsSolo)).nodes).forEach(function (n) {
      if (n.kind === 'step') n.ties.forEach(function (t) { if (t.id === 'button' || !t.text) buttonTies++; });
    });
  });
  eq(buttonTies, 0, 'solo: no Button tie-breaks');
  ok(stepOf('shipping', 'Fit ships', ctx('lion', { shipping: 'crown' }, TWO)).ties.some(function (t) { return t.id === 'button'; }), 'two players: the Button orders ship fitting');
})();

// ---------------------------------------------------------------- 2c. scenarios
// Typed from the three scenario cards and the Rules of Play (setup, "The Vote to Deregulate", "Deregulation").

(function () {
  function set(sc, more) { return E.normalize({ settings: Object.assign({ scenario: sc }, more || {}) }).settings; }
  function ids(st) { return E.stops(st).map(function (x) { return x.id; }); }
  function keys(st) { return E.settingsModel({ settings: st }).map(function (x) { return x.key; }); }
  function text(stop, c) { return E.toText(E.view(stop, c)); }

  eq(E.normalize({}).settings.scenario, '1710', 'a game is the 1710 scenario unless told otherwise');
  eq(E.normalize({ settings: { scenario: '1900' } }).settings.scenario, '1710', 'an unknown scenario falls back to 1710');
  // Deregulation: never in 1710, on the vote in Long 1710 and 1758, always in 1813.
  eq(['1710', 'long', '1758', '1813'].map(function (sc) { return set(sc).dereg; }), ['off', 'possible', 'possible', 'on'], 'where Deregulation starts in each scenario');
  eq(['1710', 'long', '1758', '1813'].map(function (sc) { return set(sc, { dereg: 'on' }).dereg; }), ['off', 'on', 'on', 'on'], 'where Deregulation can be switched on');
  eq(['1710', 'long', '1758', '1813'].map(function (sc) { return set(sc, { dereg: 'off' }).dereg; }), ['off', 'possible', 'possible', 'on'], 'where Deregulation can be absent');
  // 1813: Governor General over the Director of Trade, China office out, both from the start.
  eq(['1710', 'long', '1758', '1813'].map(function (sc) { var st = set(sc); return [st.gg, st.china]; }),
    [[false, false], [false, false], [false, false], [true, true]], 'only 1813 starts with the Governor General and China');
  eq([set('1813', { gg: false, china: false }).gg, set('1813', { gg: false, china: false }).china], [true, true], '1813 cannot lose them');
  eq([set('1758', { gg: true, china: true }).gg, set('1758', { gg: true, china: true }).china], [true, true], 'the other scenarios can gain them');

  // The stops each scenario shows at its start.
  eq(['deregulate', 'firms', 'trade', 'governor-general', 'china'].map(function (x) { return ids(set('1710')).indexOf(x) >= 0; }), [false, false, true, false, false], '1710 stops');
  eq(['deregulate', 'firms', 'trade', 'governor-general', 'china'].map(function (x) { return ids(set('long')).indexOf(x) >= 0; }), [true, false, true, false, false], 'Long 1710 stops');
  eq(['deregulate', 'firms', 'trade', 'governor-general', 'china'].map(function (x) { return ids(set('1758', { dereg: 'on' })).indexOf(x) >= 0; }), [false, true, true, false, false], '1758 stops once deregulated');
  eq(['deregulate', 'firms', 'trade', 'governor-general', 'china'].map(function (x) { return ids(set('1813')).indexOf(x) >= 0; }), [false, true, false, true, true], '1813 stops');
  ['1710', 'long', '1758', '1813'].forEach(function (sc) { ok(ids(set(sc)).indexOf('scoring') >= 0, sc + ': Final Scoring is there'); });

  // Controls: only what the scenario leaves open is offered.
  eq(keys(set('1710')), ['players', 'scenario', 'difficulty', 'gg', 'china'], '1710 offers no Deregulation control');
  eq(keys(set('long')), ['players', 'scenario', 'difficulty', 'dereg', 'gg', 'china'], 'Long 1710 offers all of them');
  eq(keys(set('1813')), ['players', 'scenario', 'difficulty'], '1813 fixes all three');
  eq(E.settingsModel({ settings: set('1758') }).filter(function (x) { return x.key === 'dereg'; })[0].options.map(function (o) { return o.value; }), ['possible', 'on'], '1758 offers two states of Deregulation');
  eq(E.view('setup', { settings: set('1813') }).nodes.filter(function (n) { return n.kind === 'setting'; }).map(function (n) { return n.key; }), ['players', 'scenario', 'difficulty'], 'setup shows only open choices, 1813');
  eq(E.view('setup', { settings: set('1758') }).nodes.filter(function (n) { return n.kind === 'setting'; }).map(function (n) { return n.key; }), ['players', 'scenario', 'difficulty', 'dereg'], 'setup shows only open choices, 1758');

  // The words under the scenario choice describe the scenario chosen, and nothing sits under the player count.
  var help = {};
  ['1710', 'long', '1758', '1813'].forEach(function (sc) {
    var nodes = E.view('setup', { settings: set(sc) }).nodes;
    help[sc] = nodes.filter(function (n) { return n.key === 'scenario'; })[0].help;
    eq(nodes.filter(function (n) { return n.key === 'players'; })[0].help, '', sc + ': nothing is written under Solo / Two players');
  });
  ok(Object.keys(help).every(function (sc) { return help[sc].length > 40; }), 'each scenario is described under its choice');
  eq(new Set(Object.keys(help).map(function (sc) { return help[sc]; })).size, 4, 'and each description is its own');
  ok(/no Deregulation/.test(help['1710']) && /vote/.test(help.long) && /vote/.test(help['1758']) && /Governor General/.test(help['1813']), 'the descriptions say what sets each scenario apart');

  // Laws passed at setup, from the scenario cards.
  var passed = { '1710': ['Royal Protection'], long: ['Royal Protection'], '1758': ['Calico Acts'], '1813': ['Military Oversight', 'Calico Acts', 'Deregulation'] };
  Object.keys(passed).forEach(function (sc) {
    var t = body(stepOf('setup', 'Lay out the scenario', { settings: set(sc) }));
    passed[sc].forEach(function (law) { ok(t.indexOf(law) >= 0, sc + ': ' + law + ' is passed at the start'); });
    ['Royal Protection', 'Calico Acts', 'Military Oversight'].forEach(function (law) {
      if (passed[sc].indexOf(law) < 0) ok(t.indexOf(law) < 0, sc + ': ' + law + ' is not passed at the start');
    });
  });

  // The "if" wording that a scenario settles.
  var court = { court: 'crown' };
  ok(!/Under Deregulation/.test(text('hiring', { settings: set('1710'), choices: court })), '1710: no word of what Deregulation would change');
  ok(/Under Deregulation this becomes pay 12/.test(text('hiring', { settings: set('1758'), choices: court })), '1758: the bribe will cost 12 under Deregulation');
  ok(/\[Pay 12\]/.test(text('hiring', { settings: set('1813'), choices: court })) && !/Under Deregulation/.test(text('hiring', { settings: set('1813'), choices: court })), '1813: the bribe simply costs 12');
  ok(/Not in this game|Deregulation:/.test(text('setup', { settings: set('1710') })) === false, '1710: setup does not ask about Deregulation');
  ['1710', 'long', '1758'].forEach(function (sc) {
    ok(!/Governor General/.test(text('chairman', { settings: set(sc), choices: { chairman: 'crown' }, climate: 'bear' })), sc + ': no Governor General lines while there is none');
  });
  ok(!/Director of Trade|Crown Governor\./.test(text('chairman', { settings: set('1813'), choices: { chairman: 'crown' }, climate: 'bear' })), '1813: no Director of Trade or Governor lines');
  ok(/Not in the Handbook|not in the Handbook/i.test(text('favors', { settings: set('1710') })) && !/exists only under Deregulation/.test(text('favors', { settings: set('1813') })), 'the missing-Firms-phase note goes once there is a Firms phase');
})();

// ---------------------------------------------------------------- 2d. the Crown's family actions
// The Handbook: one action with two players, two solo, taken from the climate's list reading down and never back.
// An action that matches the law's extra action is that extra action; one still unused at the end is tried then.

(function () {
  var SOLO = { players: 'solo' }, TWO = { players: 'two' };
  function fam(climate, settings, choices) {
    var all = flat(E.view('family', ctx(climate, choices, settings)).nodes);
    return {
      asked: all.filter(function (n) { return n.kind === 'branch' && /^fam-\d$/.test(n.id); }).map(function (n) {
        return n.options.map(function (o) { return o.id; }).join(' ');
      }),
      acts: all.filter(function (n) { return n.kind === 'step' && /^Action #/.test(n.title); }).map(function (n) { return n.title; }),
      notes: all.filter(function (n) { return n.kind === 'step' && /^Action #/.test(n.title); }).map(function (n) { return n.notes.length; }),
      ends: all.filter(function (n) { return n.kind === 'step' && /^(No more actions|End of the list)$/.test(n.title); }).map(function (n) { return n.title; })
    };
  }
  // Nothing is offered twice, whatever the chart repeats.
  CL.forEach(function (c) {
    var first = fam(c, SOLO, {}).asked[0].split(' ');
    eq(new Set(first).size, first.length, 'family: no action is offered twice (' + c + ')');
    eq(first[first.length - 1], 'none', 'family: "none of these" closes the options (' + c + ')');
  });
  eq(fam('bull', SOLO, {}).asked, ['share shipyard writer officer none'], 'family: the Bull chart, each action once');
  eq(fam('bear', SOLO, {}).asked, ['officer luxury workshop writer none'], 'family: the Bear chart, each action once');

  // Two players: one action.
  eq(fam('bull', TWO, { 'fam-1': 'writer' }), { asked: ['share shipyard writer officer none'], acts: ['Action #1: Enlist Writer'], notes: [0], ends: [] }, 'two players: one action and no more questions');
  eq(fam('bull', TWO, { 'fam-1': 'none' }), { asked: ['share shipyard writer officer none'], acts: [], notes: [], ends: ['No more actions'] }, 'two players: nothing the Crown can do');
  // Solo: two, the second from further down the list.
  eq(fam('bull', SOLO, { 'fam-1': 'writer' }).asked, ['share shipyard writer officer none', 'writer officer none'], 'solo: the second action comes from below the first');
  eq(fam('bull', SOLO, { 'fam-1': 'share' }).asked[1], 'shipyard writer officer none', 'solo: after the top of the list');
  eq(fam('bull', SOLO, { 'fam-1': 'writer', 'fam-2': 'writer' }).acts, ['Action #1: Enlist Writer', 'Action #2: Enlist Writer'], 'solo: the Bull may enlist two writers, as its chart lists two');
  eq(fam('bull', SOLO, { 'fam-1': 'writer', 'fam-2': 'writer' }).asked.length, 2, 'solo: two actions, two questions');
  eq(fam('bull', SOLO, { 'fam-1': 'officer' }), { asked: ['share shipyard writer officer none'], acts: ['Action #1: Enlist Officer'], notes: [0], ends: ['End of the list'] }, 'solo: the last line of the list leaves nothing for a second action');
  eq(fam('bull', SOLO, { 'fam-1': 'writer', 'fam-2': 'none' }).ends, ['No more actions'], 'solo: nothing left it can do');
  eq(fam('bull', SOLO, { 'fam-1': 'writer', 'fam-2': 'share' }).asked.length, 2, 'solo: an answer from above the first action is not accepted');
  eq(fam('bull', SOLO, { 'fam-1': 'writer', 'fam-2': 'share' }).acts, ['Action #1: Enlist Writer'], 'solo: and is not acted on');

  // A law's extra action.
  var LAW = { 'fam-law': 'officer' };
  function withLaw(more) { return Object.assign({}, LAW, more); }
  eq(fam('bear', TWO, withLaw({ 'fam-1': 'officer' })).asked.length, 2, 'law: an action that matches the law is the extra one, and the Crown carries on');
  eq(fam('bear', TWO, withLaw({ 'fam-1': 'officer' })).asked[1], 'luxury workshop officer writer none', 'law: carrying on down the list');
  eq(fam('bear', TWO, withLaw({ 'fam-1': 'officer', 'fam-2': 'luxury' })), {
    asked: ['officer luxury workshop writer none', 'luxury workshop officer writer none'],
    acts: ['Action #1: Enlist Officer', 'Action #2: Purchase Luxury'], notes: [1, 0], ends: []
  }, 'law: the extra action first, then its own');
  eq(fam('bear', TWO, withLaw({ 'fam-1': 'luxury' })), {
    asked: ['officer luxury workshop writer none'],
    acts: ['Action #1: Purchase Luxury', 'Action #2: Enlist Officer'], notes: [0, 1], ends: []
  }, 'law: its own action first, then the extra one is attempted');
  eq(fam('bear', TWO, withLaw({ 'fam-1': 'none' })), { asked: ['officer luxury workshop writer none'], acts: [], notes: [], ends: ['No more actions'] },
    'law: an action already ruled out is not attempted again');
  eq(fam('bull', TWO, { 'fam-law': 'luxury', 'fam-1': 'none' }).acts, ['Action #1: Purchase Luxury'], 'law: an extra action that is not on the list is still attempted');
  eq(fam('bull', SOLO, withLaw({ 'fam-1': 'writer', 'fam-2': 'writer' })).acts, ['Action #1: Enlist Writer', 'Action #2: Enlist Writer', 'Action #3: Enlist Officer'], 'law, solo: three actions in all');
  eq(fam('bull', SOLO, withLaw({ 'fam-1': 'writer', 'fam-2': 'officer' })).asked.length, 2, 'law, solo: the extra action at the end of the list leaves nothing below it');
  eq(fam('bull', SOLO, withLaw({ 'fam-1': 'writer', 'fam-2': 'officer' })).ends, ['End of the list'], 'law, solo: and says so');
  eq(fam('lion', SOLO, withLaw({ 'fam-1': 'officer', 'fam-2': 'writer', 'fam-3': 'officer' })).acts,
    ['Action #1: Enlist Officer', 'Action #2: Enlist Writer', 'Action #3: Enlist Officer'], 'law, solo: the Lion can enlist an officer twice, once for the law');

  // The questions that feed it.
  var view = E.view('family', ctx('lion', {}, SOLO));
  var lawQ = branchOf('family', 'fam-law', ctx('lion', {}, SOLO));
  eq(lawQ.lead, 'The Crown only considers the most recently passed extra-action law.', 'family: the wording asked for');
  eq(lawQ.options.map(function (o) { return o.id; }), ['none', 'writer', 'officer', 'share', 'shipyard', 'workshop', 'luxury'], 'family: the six family actions a law could grant');
  ok(!/takes two actions|takes one action|If a law grants/.test(E.toText(view)), 'family: no "the Crown gets two actions, and an extra if..." left to read');
  eq(titlesOf('family', ctx('lion', { 'fam-vacant': 'yes' }, SOLO)).indexOf('Free action: enlist a writer') >= 0, true, 'family: the free writer shows once four offices are vacant');
  eq(titlesOf('family', ctx('lion', { 'fam-vacant': 'no' }, SOLO)).indexOf('Free action: enlist a writer') >= 0, false, 'family: and not otherwise');
})();

// ---------------------------------------------------------------- 2e. what the playtest asked for

(function () {
  function text(stop, c) { return E.toText(E.view(stop, c)); }
  var everyStop = R.STOPS.map(function (s) { return s.id; });

  // Hiring: the share trade is named for what it is, with one sentence on why it is here; the tie rule comes before the options.
  var trade = E.view('hiring', ctx('lion', {}, { players: 'two' })).nodes[0];
  eq([trade.title, trade.text, trade.steps.length + trade.list.length + trade.notes.length, trade.favors.length > 0],
    ['Trade company shares', 'Players can trade amongst themselves at any time, but this is an opportunity to interact with Crown shares.', 0, true],
    'hiring: step 1 is "Trade company shares", with one sentence and its favors');
  eq(E.view('hiring', ctx('lion', {}, { players: 'solo' })).nodes[0].text, 'This is your opportunity to interact with Crown shares.', 'hiring: alone, there is nobody else to trade with');
  eq(branchOf('hiring', 'court', ctx('lion')).lead, 'A tie for the most shares counts as a majority for the former Chairman.', 'hiring: the tie rule is read before choosing');
  var deadlock = stepOf('hiring', 'Campaign as usual', ctx('lion', { court: 'nobody' }));
  ok(/former Chairman picks itself|was the former Chairman picks itself/.test(body(deadlock)) && !deadlock.silent, 'hiring: a Crown that was Chairman breaks the deadlock for itself, and the "not in the Handbook" note is gone');

  // A favor is shown only where it can be had. Who is President is asked at the top of each Presidency page,
  // so the favors about local alliances that need the other kind of President are left out.
  ok(heldOffices.length > 0, 'conditions on who holds an office are in use');
  heldOffices.forEach(function (h) {
    var known = E.branches()[h[0]] || [];
    ok(known.length > 0 && h[1].every(function (who) { return known.indexOf(who) >= 0; }), h[2] + ': "held" names a question the guide asks, and answers it offers');
    ok(E.branchMeta()[h[0]] && E.branchMeta()[h[0]].stops.indexOf(h[2].split(/[\[ >:]/)[0]) >= 0, h[2] + ': and that question is asked on the same page');
  });
  ['bombay', 'madras', 'bengal'].forEach(function (id) {
    var pid = 'pres-' + id, cid = 'cmd-' + id;
    var favs = function (c) {
      var s = nodeOf(id, function (n) { return n.kind === 'step' && n.title === 'Local alliances'; }, ctx('lion', c));
      return s ? s.favors.map(function (f) { return f.text.split(/[.,]/)[0]; }) : null;
    };
    var words = function (c) { return body(nodeOf(id, function (n) { return n.kind === 'step' && n.title === 'Local alliances'; }, ctx('lion', c))); };
    var set = function (pres, cmd) { var c = { }; c['army-' + id] = '3'; c[cid] = cmd; if (pres) c[pid] = pres; return c; };
    // A human Commander.
    eq(favs(set('crown', 'you')), ['A Crown President consents to your buying a local alliance'], id + ', human Commander under a Crown President: its consent can be bought');
    eq(favs(set('you', 'you')), [], id + ', human Commander under a human President: no favor about consent');
    eq(favs(set(null, 'you')), ['A Crown President consents to your buying a local alliance'], id + ', human Commander, President not yet answered: the favor is still shown');
    eq([favs(set('vacant', 'you')), /nobody can approve a local alliance\. You cannot buy one/.test(words(set('vacant', 'you')))], [[], true], id + ', human Commander with no President: none can be bought');
    // A Crown Commander (Lion, Army of 3: it tries for the cheapest).
    eq(favs(set('crown', 'crown')), ['The Crown buys one more local alliance', 'The Crown must buy a more expensive local alliance', 'If the Crown also holds the Presidency'], id + ', Crown Commander under a Crown President: nothing for you to consent to');
    eq(favs(set('you', 'crown')), ['The Crown buys one more local alliance', 'The Crown must buy a more expensive local alliance', 'Consent to the Crown buying local alliances in your Presidency'], id + ', Crown Commander under a human President: the Crown does not hold the Presidency');
    eq(favs(set(null, 'crown')).length, 4, id + ', Crown Commander, President not yet answered: all four are shown');
    eq([favs(set('vacant', 'crown')), /nobody can approve a local alliance\. The Crown buys none/.test(words(set('vacant', 'crown'))), !!branchOf(id, 'army-' + id, ctx('lion', set('vacant', 'crown')))], [[], true, false], id + ', Crown Commander with no President: it buys none, and the Army is not sized up');
    eq(flat(E.view(id, ctx('lion', set('vacant', 'crown'))).nodes).filter(function (n) { return n.kind === 'step' && n.title === 'Local alliances'; }).length, 1, id + ': one Local alliances step at a time');
  });

  // Bombay, Madras, Bengal: the President is asked once, at the top. The Trade part reads that answer.
  ['bombay', 'madras', 'bengal'].forEach(function (id) {
    var name = id.charAt(0).toUpperCase() + id.slice(1), pid = 'pres-' + id;
    var asks = function (c) { return flat(E.view(id, c).nodes).filter(function (n) { return n.kind === 'branch' && n.id === pid; }); };
    eq(asks(ctx('lion')).map(function (n) { return [n.q, n.again]; }), [['Who is President of ' + name + '?', false], ['Trade in ' + name, true]], id + ': the Trade part repeats the question of the top');
    if (V) {
      var none = V.stopHTML(E.view(id, ctx('lion')), {});
      eq((none.match(new RegExp('data-arg="' + pid + '"', 'g')) || []).length, 3, id + ': the President is chosen in one place only (Crown, Human, Vacant)');
      ok(/Trade in [A-Z][a-z]+<\/p><p class="branch__hint">Choose the President, above, to see the steps\.<\/p>/.test(none) && !/Crown President|Human President/.test(none), id + ': until then the Trade part says where to choose');
      [['crown', 'Trade: the roll'], ['you', 'Trade as usual.'], ['vacant', 'this Presidency does not trade']].forEach(function (pair) {
        var c = {}; c[pid] = pair[0];
        var html = V.stopHTML(E.view(id, ctx('lion', c)), {});
        ok(html.indexOf(pair[1]) >= 0 && !/Crown President|Human President|Trade in [A-Z][a-z]+<\/p>/.test(html), id + ', President ' + pair[0] + ': its Trade steps follow with no second selector');
        eq((html.match(new RegExp('data-arg="' + pid + '"', 'g')) || []).length, 3, id + ', President ' + pair[0] + ': still one place to choose');
        var txt = E.toText(E.view(id, ctx('lion', c)));
        ok(txt.indexOf('? Trade in') < 0 && txt.indexOf(pair[1].replace('Trade: the roll', 'Trade: the roll')) >= 0, id + ', President ' + pair[0] + ': the plain text does the same');
      });
    }
  });
  // Revenue asks who is Chairman in one place only, so there it stays a question.
  eq(flat(E.view('revenue', ctx('lion')).nodes).filter(function (n) { return n.kind === 'branch' && n.id === 'chairman'; }).map(function (n) { return [n.echo, n.again]; }), [[true, false]], 'revenue: the Chairman is still asked');

  // A vacant Chairman is not a thing.
  ['chairman', 'revenue'].forEach(function (stop) {
    var card = stepOf(stop, 'There is always a Chairman', ctx('lion', { chairman: 'vacant' }));
    ok(/never left vacant/.test(body(card)) && /former Chairman/.test(body(card)) && /supply/.test(body(card)), stop + ': choosing Vacant explains that there is always a Chairman');
  });

  // Favors whose price the climate sets say so, and no list of the other climates is kept anywhere.
  var take = stepOf('hiring', 'Trade company shares', ctx('lion')).favors;
  eq(take.map(function (f) { return f.clim; }), ['', 'price', 'price'], 'favors: prices the climate sets are marked');
  var invest = stepOf('firms', 'Crown investment', ctx('bull', {}, { scenario: 'long', dereg: 'on' })).favors.filter(function (f) { return /makes one investment/.test(f.text); })[0];
  eq(invest.clim, 'offer', 'favors: one the climate only switches on or off is marked as that');
  ok(/price dictated by climate/.test(text('hiring', ctx('lion'))), 'favors: "price dictated by climate" is written out');
  everyStop.forEach(function (id) {
    flat(E.view(id, ctx('lion', crownAll, { scenario: 'long', dereg: 'on', china: true })).nodes).forEach(function (n) {
      ok(n.alts === undefined && (n.favors || []).every(function (f) { return f.alts === undefined; }), id + ': no "in other climates" list');
    });
  });

  // Bonuses and expenses are lists.
  eq(texts(stepOf('bonuses', 'Collect bonuses', ctx('lion')).list), ['£1 for each shipyard whose ship has been fitted.', '£1 for each workshop.'], 'bonuses: one to a line');
  eq(texts(stepOf('revenue', 'Company expenses', ctx('lion')).list), ['Each Company Debt.', 'Each regiment in an Army.', 'Each officer in an Army, Commanders excepted.', 'Each ship in the three sea zones.'], 'revenue: the four expenses, one to a line');

  // Revenue asks about the board instead of saying "if".
  eq(titlesOf('revenue', ctx('lion', { loans: 'yes', expect: 'yes' })).filter(function (t) { return /Emergency|Expectations/.test(t); }), ['Expectations missed'], 'revenue: below Expectations');
  eq(titlesOf('revenue', ctx('lion', { loans: 'no', expect: 'no' })).filter(function (t) { return /Emergency|Expectations/.test(t); }), ['Emergency loans', 'Expectations met'], 'revenue: loans taken, Expectations met');
  eq(titlesOf('revenue', ctx('lion')).filter(function (t) { return /Emergency|Expectations/.test(t); }), [], 'revenue: nothing is said before the answers');
  ok(/Lower Company Standing one space/.test(body(stepOf('revenue', 'Expectations missed', ctx('lion', { expect: 'yes' })))), 'revenue: missing Expectations costs a space of Standing');

  // Parliament: the law and the treasury are asked near the top, in the order asked for.
  function kinds(c) {
    var arm = branchOf('parliament', 'pm', c);
    return arm.nodes.map(function (n) { return n.kind === 'step' ? n.title : n.kind === 'branch' ? '?' + n.id : n.tool; });
  }
  eq(kinds(ctx('lion', { pm: 'crown' })), ['shift', 'Draw the law', 'lawpick', '?crown-money', 'Choose the policy', 'vote'], 'parliament, Crown Prime Minister: the law is chosen between steps 2 and 3');
  eq(kinds(ctx('lion', { pm: 'you' })), ['Draw the law and set the policy', 'lawpick', '?crown-money', 'shift', 'vote'], 'parliament, human Prime Minister: the law is chosen between steps 1 and 2');
  // Only a law that changes the board brings its switch, and only once it has passed.
  function switches(law, result) {
    return flat(E.view('parliament', ctx('lion', { pm: 'you', law: law, 'law-result': result })).nodes).filter(function (n) { return n.kind === 'setting'; }).map(function (n) { return n.key; });
  }
  eq([switches('envoy-to-china', 'pass'), switches('governor-general', 'pass'), switches('ship-subsidy', 'pass'), switches('envoy-to-china', 'fail'), switches('envoy-to-china', undefined)],
    [['china'], ['gg'], [], [], []], 'parliament: the China switch shows only when Envoy to China passes, the Governor General switch only for its law');
  // A law that asks who holds an office is answered from what the guide already knows.
  function vote(choices) {
    return nodeOf('parliament', function (n) { return n.kind === 'tool' && n.tool === 'vote'; }, ctx('lion', Object.assign({ pm: 'you' }, choices))).vote;
  }
  eq([vote({ law: 'tenure-limits', chairman: 'crown' }).verdict.vote, vote({ law: 'tenure-limits', chairman: 'you' }).verdict.vote, vote({ law: 'tenure-limits' }).verdict.vote],
    ['against', 'for', null], 'parliament: Tenure Limits follows who is Chairman, and asks when that is not known');
  eq([vote({ law: 'board-of-control', pm: 'crown' }).verdict.vote, vote({ law: 'board-of-control' }).verdict.vote], ['for', 'against'], 'parliament: Board of Control follows who is Prime Minister');
  eq(vote({ law: 'calico-acts', 'law-answer': 'yes' }).verdict.vote, 'for', 'parliament: other questions are still asked');
  eq(vote({}).law, null, 'parliament: no vote is shown before the law is chosen');
  eq([vote({ law: 'ship-subsidy' }).asked, vote({ law: 'ship-subsidy', 'crown-money': '11' }).extra], [false, 3], 'parliament: the treasury question feeds the extra votes');

  // The game ends somewhere.
  eq(E.neighbours('upkeep', ctx('lion', { 'last-turn': 'yes' })).next, { id: 'scoring', title: 'Final Scoring', label: 'The game is over' }, 'upkeep: the final turn leads to Final Scoring');
  eq(E.neighbours('upkeep', ctx('lion', { 'last-turn': 'no' })).next.id, 'london', 'upkeep: any other turn leads to the next one');
  eq(stepOf('upkeep', 'The game is over', ctx('lion', { 'last-turn': 'yes' })).link, { to: 'scoring', label: 'Final Scoring' }, 'upkeep: and offers the way there');
  ok(titlesOf('upkeep', ctx('lion', { 'last-turn': 'yes' })).indexOf('Refresh') < 0 && titlesOf('upkeep', ctx('lion', { 'last-turn': 'no' })).indexOf('Refresh') >= 0, 'upkeep: the Refresh is skipped on the final turn only');
  eq([E.neighbours('scoring', {}).prev.id, E.neighbours('scoring', {}).next], ['upkeep', null], 'Final Scoring ends the guide');
  eq(E.view('scoring', {}).eyebrow, 'After the last turn', 'Final Scoring has its own place');
  // Rules of Play, Final Scoring: 1 Power Award, 2 Court and workshops, 3 Final Retirement or the consequence of failure.
  eq(titlesOf('scoring', ctx('lion', { 'final-turn': '4-6', fate: 'yes' })), ['Count power', 'Power Award', 'The Court', 'Final Retirement', "The Crown's final retirement", 'The winner'], 'Final Scoring when the Company survives');
  eq(titlesOf('scoring', ctx('lion', { 'final-turn': '4-6', fate: 'no' })), ['Count power', 'Power Award', 'The Court and workshops', 'Consequence of failure', 'The winner'], 'Final Scoring when the Company fails');
  eq(titlesOf('scoring', ctx('lion')), ['Count power', 'The winner'], 'Final Scoring before anything is answered');

  // The Power Award: the End Game Scoring table printed on the board, read out by the owner of the game.
  // Turns 1 to 3: 3 and 1. Turns 4 to 6: 5 and 2. Turns 7 and 8: 8 and 4.
  (function () {
    var board = { '1-3': [3, 1], '4-6': [5, 2], '7-8': [8, 4] }, two = { players: 'two' }, solo = { players: 'solo' };
    var q = branchOf('scoring', 'final-turn', ctx('lion', {}, two));
    eq([q.q, q.lead, q.turn], ['Which turn did the game end on?', 'This sets the Power Award.', false], 'Power Award: the final turn is asked, and kept for the rest of the scoring');
    eq(q.options.map(function (o) { return o.id + ': ' + o.label; }), ['1-3: Turn 1, 2 or 3', '4-6: Turn 4, 5 or 6', '7-8: Turn 7 or 8'], 'Power Award: one choice for each row of the table on the board');
    eq(E.branches()['final-turn'], Object.keys(board), 'Power Award: the question is known to the guide');
    eq(stepOf('scoring', 'Count power', ctx('lion')).num + 1, stepOf('scoring', 'Power Award', ctx('lion', { 'final-turn': '1-3' })).num, 'Power Award: it is still step 2');
    Object.keys(board).forEach(function (row) {
      var first = board[row][0], second = board[row][1], pts = function (n) { return '*' + n + '* victory point' + (n === 1 ? '' : 's'); };
      var a2 = stepOf('scoring', 'Power Award', ctx('lion', { 'final-turn': row }, two));
      eq(a2.list.map(function (l) { return l.text; }), ['Most power: ' + pts(first) + '.', 'Second-most power: ' + pts(second) + '.'], 'Power Award, turns ' + row + ': first and second place, and nothing else in the list');
      eq(a2.notes.map(function (l) { return l.text || l; }), ['A tie for the most: each tied family scores ' + second + ' instead, and nobody else scores.', 'A tie for second: nobody scores for second.'], 'Power Award, turns ' + row + ': a tie pays the lower value');
      var a1 = stepOf('scoring', 'Power Award', ctx('lion', { 'final-turn': row }, solo));
      eq([a1.list.map(function (l) { return l.text; }), a1.notes.length], [['Most power: ' + pts(first) + '.', 'Second-most power: nothing. In a solo game only first place scores.'], 0], 'Power Award, turns ' + row + ', solo: only first place scores');
      // No other row's numbers show.
      var shown = E.toText(E.view('scoring', ctx('lion', { 'final-turn': row }, two)));
      Object.keys(board).forEach(function (other) {
        if (other !== row) ok(shown.indexOf('Most power: ' + board[other][0] + ' victory') < 0, 'Power Award, turns ' + row + ': the row for turns ' + other + ' is not shown');
      });
    });
    ok(!/victory points shown on the board/.test(E.toText(E.view('scoring', ctx('lion', {}, two)))), 'Power Award: nobody is sent to read the table on the board');
  })();
  eq(titlesOf('scoring', ctx('lion', {}, { scenario: '1813' })).slice(0, 2), ['Firms score first', 'Special retirement'], 'Final Scoring under Deregulation starts with the firms');
  ok(/Prime Minister: 2 power/.test(body(stepOf('scoring', 'Count power', ctx('lion')))) && /bottom two spaces are worth nothing/.test(body(stepOf('scoring', 'Count power', ctx('lion')))), 'Final Scoring: how power is counted');
  ok(/window icons/.test(body(stepOf('scoring', 'The winner', ctx('lion')))), 'Final Scoring: the tie-break');
  // Rules of Play, Final Scoring 2: workshops score 1 each only "if the Company failed".
  eq(stepOf('scoring', 'The Court', ctx('lion', { fate: 'yes' })).list.map(function (l) { return l.text; }), [
    'Each Company share scores the victory points shown on the Court.',
    'Workshops score *no* victory points here. They score only when the Company fails.'
  ], 'Final Scoring: a Company that survived scores its shares and no workshops');
  ok(/Each workshop scores 1 victory point/.test(body(stepOf('scoring', 'The Court and workshops', ctx('lion', { fate: 'no' })))), 'Final Scoring: a Company that failed scores its workshops');

  // Difficulty: whatever it changes is flagged with the difficulty in force, and nothing else is.
  function flagged(stop, c) {
    var out = [];
    flat(E.view(stop, c).nodes).forEach(function (n) {
      if (n.kind !== 'step') return;
      if (n.diff) out.push(n.diff + ' step ' + n.title);
      n.steps.concat(n.list, n.notes).forEach(function (l) { if (l.diff) out.push(l.diff + ' line in ' + n.title); });
      n.favors.forEach(function (f) { if (f.diff) out.push(f.diff + ' favor in ' + n.title); });
    });
    return out;
  }
  function diffs(stop, d, choices, more) { return flagged(stop, ctx('lion', choices, Object.assign({ difficulty: d }, more || {}))); }
  // Handbook, "Difficulty": Easy keeps the promise cards, Normal does not, Hard hands cubes over, Expert adds three setup cards.
  eq(['easy', 'normal', 'hard', 'expert'].map(function (d) { return diffs('setup', d); }), [
    ['easy line in Share out the promise cubes'], ['normal line in Share out the promise cubes'], ['hard line in Share out the promise cubes'],
    ['expert line in Share out the promise cubes', 'expert line in Deal the setup cards']
  ], 'difficulty: what it changes at setup');
  eq(['easy', 'normal', 'hard', 'expert'].map(function (d) { return diffs('favors', d).length; }), [1, 0, 0, 0], 'difficulty: the Easy favor');
  eq(['easy', 'normal', 'hard', 'expert'].map(function (d) { return diffs('scoring', d, { fate: 'yes' }).length; }), [1, 1, 1, 1], 'difficulty: the Crown\'s final retirement differs at every level');
  eq(['easy', 'normal', 'hard', 'expert'].map(function (d) { return diffs('london', d).length; }), [0, 0, 1, 1], 'difficulty: the note on the last London Season');
  everyStop.forEach(function (id) {
    eq(flagged(id, ctx('lion', crownAll, { difficulty: 'normal', scenario: 'long', dereg: 'on', china: true })).filter(function (x) { return x.indexOf('normal') !== 0; }), [], id + ': a flag always names the difficulty in force');
  });
  ok(!/\b(Easy|Hard and Expert|Hard|Expert|Normal):/.test(everyStop.map(function (id) { return text(id, ctx('lion', crownAll, { difficulty: 'hard', scenario: 'long', dereg: 'on' })); }).join('\n')), 'difficulty: the badge says it, so no line spells it out as well');
  eq(branchOf('setup', 'x', ctx('lion')), null, 'setup asks nothing but its settings');
  eq(E.view('setup', {}).nodes.filter(function (n) { return n.key === 'difficulty'; })[0].options.map(function (o) { return o.diff; }), ['easy', 'normal', 'hard', 'expert'], 'difficulty: each choice carries its own colour');

  // The disclaimer sits at the top of Setup and nowhere else.
  // Attrition: fatigue and the Chairman raise the number rolled, each in a step of its own.
  (function () {
    var att = stepOf('london', 'Attrition', ctx('lion'));
    eq(att.steps.length, 3, 'attrition: three numbered steps');
    var said = att.steps.map(function (s) { return s.text; });
    ok(/^Roll one die for each occupied office card/.test(said[0]), 'attrition 1: one die a card, and none for a vacant office');
    eq(said[1], 'For each fatigue on the card, add 1 to the number rolled.', 'attrition 2: fatigue adds to the number rolled, and says no more');
    ok(/Chairman/.test(said[2]) && /add 1 more to the number rolled/.test(said[2]) && !/fatigue/i.test(said[2]), 'attrition 3: the Chairman, on a step of its own');
    ok(/<ol class="acts acts--num">(<li[^>]*>[\s\S]*?<\/li>){3}<\/ol>/.test(V.stopHTML(E.view('london', ctx('lion')), {}).split('card__title">Attrition')[1].split('</ol>')[0] + '</ol>'), 'and the page numbers the three');
  })();
  ok(/London Season card\. \(For example, it will never retire to the £2 space if it has already retired a pensioner this turn\.\)$/.test(stepOf('london', 'The Crown retires its pensioners', ctx('lion')).steps[2].text), 'retirement 3: the £2 prize comes with its example');
  (function () {
    var card = stepOf('london', "The Crown's Prestige Card", ctx('lion'));
    eq(card.num, 6, "london: step 6 is The Crown's Prestige Card");
    eq(card.list.map(function (l) { return l.text; }).filter(function (t) { return /Blackmail/.test(t); }), ['*Blackmail:* kept facedown. The Crown will never use it, and you may not peek at it.'], 'and the Crown never uses a blackmail card');
  })();
  eq(E.view('setup', {}).notice.length, 3, 'setup carries the notice');
  ok(/unofficial player aid/.test(E.view('setup', {}).notice[0]) && /^Everything here is paraphrased from the Crown Handbook and the Rules of Play\. /.test(E.view('setup', {}).notice[1]), 'and it is the disclaimer');
  // The Rules of Play, last page: "This game is licensed under Creative Commons license BY-NC-SA 4.0."
  ok(/The game is licensed under \[Creative Commons BY-NC-SA 4\.0\]\(https:\/\/creativecommons\.org\/licenses\/by-nc-sa\/4\.0\/\)\.$/.test(E.view('setup', {}).notice[1]), "which names the game's licence and links to it");
  ok(/\[John Company \(second edition\)\]\(https:\/\/wehrlegig\.com\//.test(E.view('setup', {}).notice[0]), "and the game's name links to its publisher");
  ok(/player aid for John Company \(second edition\) <https:\/\/wehrlegig\.com\/products\/john-company-second-edition>, designed by Cole Wehrle/.test(E.toText(E.view('setup', {}))), 'in plain text a link keeps its words beside its address');
  ok(!/disagree/.test(E.view('setup', {}).notice.join(' ')), 'which no longer says who is right');
  ok(/Andy Moore/.test(E.view('setup', {}).notice[2]) && /\[andymoore\.dev\]\(https:\/\/andymoore\.dev\)/.test(E.view('setup', {}).notice[2]), 'and its third paragraph credits the page and links to the site for feedback');
  ok(/\(This page was made by Andy Moore\. Send feedback through https:\/\/andymoore\.dev\.\)/.test(E.toText(E.view('setup', {}))), 'in plain text the link is its address');
  everyStop.forEach(function (id) { if (id !== 'setup') eq(E.view(id, { settings: { scenario: 'long', dereg: 'on', china: true } }).notice, [], id + ': no notice'); });

  // Dice: wherever a roll is read, the mark is used and the old sentence is gone.
  var all = everyStop.map(function (id) { return text(id, ctx('lion', crownAll, { scenario: 'long', dereg: 'on', china: true })); }).join('\n');
  ok(/\[1-2\]/.test(all) && /\[3-4\]/.test(all) && /\[5-6\]/.test(all), 'dice: the three results are marked');
  ok(!/a 1 or 2|1 or a 2|on a 5 or 6|5 or a 6|3 or 4 fails/i.test(all), 'dice: no result is spelled out in words');
})();

// ---------------------------------------------------------------- 3. engine

function shift(c, standing, successes) { return E.climateShift(c, standing, successes).end; }
// Lion, Standing 3, 3 successes and 3 failures: right (3 >= 3), not again (3 > 3), left (3 <= 3), not again.
eq(shift('lion', 3, 3), 'lion', 'shift: 3 successes against Standing 3 goes right then back left');
eq(shift('lion', 7, 6), 'bull', 'shift: at Standing 7 the climate always moves two to the left');
eq(shift('lion', 7, 0), 'bull', 'shift: at Standing 7 even with no successes');
eq(shift('lion', 0, 0), 'bear', 'shift: Standing 0, no successes: one right (0>=0), no left');
eq(shift('lion', 0, 3), 'peacock', 'shift: Standing 0, some successes: two right');
eq(shift('lion', 0, 6), 'bear', 'shift: Standing 0, six successes: two right, then one left (0 failures <= 0)');
eq(shift('peacock', 0, 6), 'bear', 'shift: "if able" at the right end, then left');
eq(shift('bull', 7, 2), 'bull', 'shift: "if able" at the left end');
eq(shift('bull', 2, 5), 'bull', 'shift: 5 against 2: two right, 1 failure: two left');
eq(shift('stag', 4, 2), 'bull', 'shift: 2 against 4: no right; 4 failures <= 4: one left');
eq(shift('stag', 5, 2), 'bull', 'shift: clamps at the Bull');
eq(E.climateShift('lion', 2, 4).moves.map(function (m) { return m.to; }), ['bear', 'peacock', 'bear', 'bear'], 'shift: the path is reported move by move');

// Where the Standing alone settles the climate, whatever is rolled. Worked by hand from the four tests of the
// handbook: at Standing 3 the rights and lefts cancel (short of the Peacock end), from Standing 3 up a Bull
// cannot leave the left end, and at Standing 7 (6 for a Stag) the climate only ever goes left.
(function () {
  var want = {
    bull: { 3: 'bull', 4: 'bull', 5: 'bull', 6: 'bull', 7: 'bull' },
    stag: { 3: 'stag', 6: 'bull', 7: 'bull' },
    lion: { 3: 'lion', 7: 'bull' },
    bear: { 7: 'stag' },
    peacock: { 7: 'lion' }
  };
  E.CLIMATE_IDS.forEach(function (c) {
    var got = {};
    for (var st = 0; st <= 7; st++) {
      var fx = E.shiftFixed(c, st), ends = {};
      for (var su = 0; su <= 6; su++) ends[shift(c, st, su)] = true;
      eq(!!fx, Object.keys(ends).length === 1, 'shift: ' + c + ' at Standing ' + st + ' is settled exactly when every roll agrees');
      if (fx) { got[st] = fx.end; eq([fx.start, fx.changed, fx.standing], [c, fx.end !== c, st], 'shift: what a settled ' + c + ' at ' + st + ' reports'); }
    }
    eq(got, want[c], 'shift: the Standings that settle a ' + c + ' climate without a roll');
  });
  var bull4 = E.shiftModel({ standing: 4, successes: 5 }, 'bull');
  eq([bull4.fixed.end, bull4.fixed.changed, bull4.result], ['bull', false, null], 'shift: a Bull at Standing 4 stays a Bull, and a roll typed in is not looked at');
  // Lion, Standing 4. 2 successes: no right, 4 failures <= 4: one left, to the Stag. 5 successes: two right, two left, back to the Lion.
  eq([2, 5].map(function (su) { var m = E.shiftModel({ standing: 4, successes: su }, 'lion'); return [m.fixed, m.result.end]; }), [[null, 'stag'], [null, 'lion']], 'shift: a Lion at Standing 4 depends on the roll');
  eq([E.shiftModel({}, 'bull').fixed, E.shiftModel({ standing: 7, applied: 'lion' }, 'lion').fixed], [null, null], 'shift: nothing is settled before the Standing is set, or after a shift has been applied');
})();

eq(E.sequence(E.defaultSettings()), ['london', 'family', 'hiring', 'chairman', 'trade', 'shipping', 'military', 'bombay', 'madras', 'bengal', 'bonuses', 'revenue', 'events', 'parliament', 'upkeep'], 'the plain turn');
eq(E.sequence({ dereg: 'on', gg: true, china: true, difficulty: 'normal' }), ['london', 'family', 'firms', 'hiring', 'chairman', 'governor-general', 'shipping', 'military', 'bombay', 'madras', 'bengal', 'china', 'bonuses', 'revenue', 'events', 'parliament', 'upkeep'], 'the turn with everything switched on');
eq(E.sequence({ dereg: 'possible' })[0], 'deregulate', 'the deregulation vote opens the turn when it can be called');
eq(E.neighbours('upkeep', {}).next, { id: 'london', title: 'London Season', label: 'Next turn' }, 'after Upkeep the turn starts again');
// The London Season is skipped on the first turn, so Setup leads straight to the Family phase.
eq(E.neighbours('setup', {}), { prev: null, next: { id: 'family', title: 'Family', label: 'Begin The Game' } }, 'Setup: "Begin The Game" opens the Family phase');
eq(E.neighbours('setup', { settings: { scenario: 'long' } }).next.id, 'family', 'and does so in every scenario');
eq(E.neighbours('family', {}).prev.id, 'london', 'the Family phase still follows the London Season on later turns');
eq(E.resolveStop('trade', { gg: true, dereg: 'off', china: false, difficulty: 'normal' }), 'governor-general', 'a hidden stop falls back');
eq([E.view('nonsense', {}).id, E.view('turn', {}).id], ['setup', 'setup'], 'an unknown stop, and the old overview, fall back to Setup');
eq(E.view('bombay', ctx('lion', { 'gov-bombay': 'crown' }, GG)).nodes.filter(function (n) { return n.kind === 'branch' && n.id === 'gov-bombay'; }).length, 0, 'no Governors once there is a Governor General');
eq(E.normalize({ climate: 'dragon', settings: { difficulty: 'silly', gg: 'yes' } }), { climate: 'lion', settings: E.defaultSettings(), choices: {}, shift: {} }, 'bad state is replaced by defaults');
eq(E.ribbon({}).map(function (g) { return g.id + ':' + g.items.length; }), ['start:1', 'turn:15', 'end:1', 'ref:2'], 'the ribbon: Setup, the turn, Final Scoring, the reference pages');

// ---------------------------------------------------------------- 3b. state

(function () {
  function run(s, actions) { return actions.reduce(function (st, a) { return S.reduce(st, a); }, s); }
  function go(id) { return { type: 'go', id: id }; }
  function say(id, val) { return { type: 'branch', id: id, val: val }; }

  var s0 = S.initial();
  eq([s0.stop, s0.lastTurn, s0.far], ['setup', null, null], 'a fresh page opens on Setup');
  eq(s0.climate, 'lion', 'a fresh page starts as Lion');
  var s1 = S.reduce(s0, go('chairman'));
  eq([s1.stop, s1.lastTurn, s0.stop], ['chairman', 'chairman', 'setup'], 'go moves, bookmarks, and does not mutate');
  eq(S.reduce(s1, go('favors')).lastTurn, 'chairman', 'a reference page keeps the bookmark in the turn');
  eq(S.model(S.reduce(s1, go('favors'))).tools.back, { id: 'chairman', title: 'Chairman' }, 'and offers the way back');
  eq(S.reduce(s1, say('chairman', 'crown')).choices, { chairman: 'crown' }, 'an answer is kept');
  eq(S.reduce(s1, say('chairman', 'pirate')).choices, {}, 'a bad answer is ignored');
  eq(S.reduce(s1, say('nope', 'crown')).choices, {}, 'an unknown question is ignored');
  eq(run(s1, [say('chairman', 'crown'), say('chairman', '')]).choices, {}, 'an answer can be taken back');
  eq(S.reduce(s1, { type: 'climate', id: 'dragon' }).climate, 'lion', 'an unknown climate is ignored');
  var onTrade = S.reduce(s0, go('trade'));
  eq(S.reduce(onTrade, { type: 'toggle', key: 'gg' }).stop, 'governor-general', 'passing the Governor General law moves you off the Director of Trade');
  eq(run(onTrade, [{ type: 'toggle', key: 'gg' }, { type: 'toggle', key: 'gg' }]).stop, 'trade', 'and back');
  eq(S.reduce(s0, { type: 'set', key: 'difficulty', val: 'silly' }).settings.difficulty, 'normal', 'a bad setting is ignored');
  var long0 = S.reduce(s0, { type: 'set', key: 'scenario', val: 'long' });
  eq(S.reduce(long0, { type: 'set', key: 'dereg', val: 'on' }).settings.dereg, 'on', 'a setting is kept');
  eq(S.reduce(s0, { type: 'set', key: 'dereg', val: 'on' }).settings.dereg, 'off', 'the 1710 scenario never has Deregulation');
  eq(S.reduce(s0, { type: 'set', key: 'players', val: 'solo' }).settings.players, 'solo', 'solo play can be chosen');
  var s1813 = S.reduce(s0, { type: 'set', key: 'scenario', val: '1813' });
  eq([s1813.settings.dereg, s1813.settings.gg, s1813.settings.china], ['on', true, true], 'choosing 1813 brings Deregulation, the Governor General and China');
  eq(S.reduce(s1813, { type: 'toggle', key: 'gg' }).settings.gg, true, 'and the Governor General cannot be switched off there');
  var back = S.reduce(s1813, { type: 'set', key: 'scenario', val: '1710' });
  eq([back.settings.dereg, back.settings.gg, back.settings.china], ['off', false, false], 'choosing a scenario puts what it governs back to the start');
  var passed58 = run(s0, [{ type: 'set', key: 'scenario', val: '1758' }, { type: 'set', key: 'dereg', val: 'on' }, { type: 'toggle', key: 'china' }]);
  eq(S.reduce(passed58, { type: 'set', key: 'scenario', val: '1758' }).settings, passed58.settings, 'choosing the same scenario again changes nothing');
  eq(run(s0, [go('trade'), { type: 'set', key: 'scenario', val: '1813' }]).stop, 'governor-general', 'a scenario change keeps you on a real stop');
  // State saved before scenarios existed, and before the overview page went.
  eq(S.initial({ settings: { dereg: 'possible' } }).settings.scenario, 'long', 'old saved state with a vote in sight becomes Long 1710');
  eq([S.initial({ settings: { dereg: 'on', gg: false } }).settings.scenario, S.initial({ settings: { dereg: 'on', gg: false } }).settings.dereg], ['long', 'on'], 'old saved state under Deregulation keeps it');
  eq(S.initial({ settings: { dereg: 'off', china: true } }).settings, Object.assign({}, S.initial().settings, { china: true }), 'old saved state without Deregulation is 1710');
  eq(S.initial({ stop: 'turn' }).stop, 'setup', 'a page saved on the old overview opens on Setup');
  eq(S.reduce(s0, { type: 'set', key: 'players', val: 'three' }).settings.players, 'two', 'a bad player count is ignored');
  eq(['solo', 'two'].map(function (p) {
    return S.model(S.reduce(s0, { type: 'set', key: 'players', val: p })).view.nodes.some(function (n) { return n.title === 'The Player Button'; });
  }), [false, true], 'the page follows the player count');

  // Climate shift: the dice are rolled at the table and typed in.
  var applied = run(s0, [{ type: 'shift-standing', val: 2 }, { type: 'shift-successes', val: 2 }, { type: 'shift-apply' }]);
  // Lion, Standing 2, 2 successes, 4 failures: right once (2 >= 2), not twice (2 > 2), no left (4 <= 2).
  eq([applied.climate, applied.shift.applied, applied.shift.successes, applied.shift.standing], ['bear', 'bear', null, 2], 'applying 2 successes against Standing 2 moves Lion to Bear and keeps the Standing');
  var big = run(s0, [{ type: 'shift-standing', val: 1 }, { type: 'shift-successes', val: 4 }, { type: 'shift-apply' }]);
  eq([big.climate, big.shift.applied, big.shift.successes], ['peacock', 'peacock', null], 'applying a shift moves the climate and clears the roll');
  eq(E.shiftModel(big.shift, big.climate).result, null, 'so the tool does not shift a second time from the new climate');
  eq(S.reduce(s0, { type: 'shift-apply' }).climate, 'lion', 'nothing to apply without a roll');
  // A Peacock at Standing 7 becomes a Lion whatever is rolled: that is applied without a roll, and once only.
  var sure = run(s0, [{ type: 'climate', id: 'peacock' }, { type: 'shift-standing', val: 7 }, { type: 'shift-apply' }]);
  eq([sure.climate, sure.shift.applied, sure.shift.standing], ['lion', 'lion', 7], 'a shift the Standing settles is applied without a roll');
  eq(S.reduce(sure, { type: 'shift-apply' }), sure, 'and is not applied a second time from the new climate');
  var still = run(s0, [{ type: 'climate', id: 'bull' }, { type: 'shift-standing', val: 4 }]);
  eq(S.reduce(still, { type: 'shift-apply' }), still, 'a climate that stays put has nothing to apply');
  eq(S.reduce(run(s0, [{ type: 'shift-standing', val: 3 }, { type: 'shift-successes', val: 3 }]), { type: 'shift-apply' }).shift.applied, null, 'nor has a roll that leaves it where it was');
  eq(S.reduce(s0, { type: 'shift-roll' }), s0, 'the page rolls no dice of its own any more');

  var law = S.reduce(s0, { type: 'law', id: 'calico-acts' });
  eq(S.reduce(law, { type: 'law-answer', val: 'yes' }).choices, { law: 'calico-acts', 'law-answer': 'yes' }, 'a law and its answer');
  eq(S.reduce(law, { type: 'law', id: 'calico-acts' }).choices, {}, 'choosing the same law again clears it');
  eq(run(law, [{ type: 'law-answer', val: 'yes' }, { type: 'law', id: 'ship-subsidy' }]).choices, { law: 'ship-subsidy' }, 'a new law forgets the old answer');
  eq(run(law, [{ type: 'law-answer', val: 'yes' }, say('law', '')]).choices, {}, 'taking the law back forgets its answer too');

  // Answers that depend on an earlier answer go when it changes.
  var solo = S.reduce(s0, { type: 'set', key: 'players', val: 'solo' });
  var picks = run(solo, [go('family'), say('fam-law', 'officer'), say('fam-1', 'writer'), say('fam-2', 'officer')]);
  eq(picks.choices, { 'fam-law': 'officer', 'fam-1': 'writer', 'fam-2': 'officer' }, 'family: the answers so far');
  eq(S.reduce(picks, say('fam-1', 'share')).choices, { 'fam-law': 'officer', 'fam-1': 'share' }, 'family: changing the first action drops the second');
  eq(S.reduce(picks, say('fam-law', 'none')).choices, { 'fam-law': 'none' }, 'family: changing the law starts the actions again');

  // One-turn answers. Who holds an office is kept; the state of the board is asked again each turn.
  var t = run(s0, [go('family'), say('fam-law', 'officer'), say('fam-1', 'writer'), say('fam-vacant', 'yes'), say('chairman', 'crown')]);
  eq(Object.keys(run(t, [go('london'), go('family')]).choices).sort(), ['chairman', 'fam-1', 'fam-law', 'fam-vacant'], 'stepping back and forward again keeps the answers');
  eq(Object.keys(run(t, [go('favors'), go('family')]).choices).sort(), ['chairman', 'fam-1', 'fam-law', 'fam-vacant'], 'so does a look at a reference page');
  eq(Object.keys(run(t, [go('hiring'), go('chairman'), go('family')]).choices).sort(), ['chairman', 'fam-1', 'fam-law', 'fam-vacant'], 'and so does carrying on and coming back');
  var later = run(t, [go('bombay'), say('cmd-bombay', 'crown'), say('army-bombay', '3'), go('madras'), go('bombay')]);
  eq(later.choices['army-bombay'], '3', 'an Army keeps its strength while the turn lasts');
  var atEnd = run(later, [go('parliament'), { type: 'shift-standing', val: 4 }, { type: 'shift-successes', val: 2 }, say('law', 'ship-subsidy'), say('crown-money', '7'), go('upkeep'), say('last-turn', 'no')]);
  eq(run(atEnd, [go('parliament')]).choices.law, 'ship-subsidy', 'one step back from the end of the turn keeps everything');
  var next = run(atEnd, [go('london')]);
  eq(next.choices, { 'fam-law': 'officer', chairman: 'crown', 'cmd-bombay': 'crown' }, 'the next turn starts with no answers about the board, and remembers the offices and the law in force');
  eq([next.shift.standing, next.shift.successes, next.far], [4, null, 'london'], 'and with the roll forgotten but the Standing kept');
  eq(run(atEnd, [go('favors'), go('family')]).choices['fam-1'], undefined, 'a new turn may start from anywhere near its beginning');
  eq(run(atEnd, [go('setup'), go('london')]).choices['army-bombay'], undefined, 'or by way of Setup');
  // Jumping ahead clears what is passed over, since it too is reached this turn.
  var jump = run(next, [go('family'), say('fam-1', 'officer'), go('revenue'), say('loans', 'no'), go('bombay'), say('army-bombay', '1'), go('revenue')]);
  eq([jump.choices['fam-1'], jump.choices.loans, jump.choices['army-bombay'], jump.far], ['officer', 'no', '1', 'revenue'], 'going back over stops already passed keeps what is answered there');
  // "Begin The Game" starts clean; a look at Setup in the middle of a turn does not lose the turn.
  eq(run(t, [go('setup'), go('family')]).choices, { 'fam-law': 'officer', chairman: 'crown' }, 'Begin The Game starts the Family phase with no answers about the board');
  eq(run(later, [go('setup'), go('bombay')]).choices['army-bombay'], '3', 'coming back from Setup to the middle of a turn keeps it');

  var full = run(s1, [say('chairman', 'crown'), { type: 'set', key: 'scenario', val: '1758' }, { type: 'set', key: 'dereg', val: 'on' }, say('law', 'calico-acts')]);
  eq(S.initial(JSON.parse(JSON.stringify(S.persistable(full)))), full, 'what is saved comes back the same');
  eq(S.initial(JSON.parse(JSON.stringify(S.persistable(atEnd)))), Object.assign({}, atEnd, { shift: { standing: 4, successes: null, applied: null } }), 'all but the roll');
  eq(S.initial({ stop: 'firms', choices: { chairman: 'crown', x: 'y', gg: 'nobody' }, climate: 7, settings: null, shift: 'no', far: 'nowhere' }),
    Object.assign(S.initial(), { stop: 'family', lastTurn: 'family', far: 'family', choices: { chairman: 'crown' } }), 'damaged saved state is repaired');
  // "Clear all saved decisions" clears all of them.
  eq(S.reduce(run(full, [{ type: 'climate', id: 'bear' }, { type: 'shift-standing', val: 5 }]), { type: 'reset' }), S.initial(), 'reset puts everything back and opens Setup');
  eq(S.reduce(full, { type: 'nonsense' }), full, 'an unknown action changes nothing');
  eq(S.reduce(full, null), full, 'nor does no action at all');
  eq(Object.keys(S.model(full).tools), ['back'], 'the page model carries no side panel of settings');

  // A long seeded random walk through every kind of action; each state must draw cleanly.
  var seed = 20261229;
  function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
  function any(list) { return list[Math.floor(rnd() * list.length)]; }
  var stopsAll = R.STOPS.map(function (x) { return x.id; }).concat(['', 'main', 'turn', 'constructor', '__proto__']);
  var br = E.branches(), brIds = Object.keys(br), meta = E.branchMeta();
  var st = S.initial(), walkBad = 0;
  for (var k = 0; k < 6000; k++) {
    var b = any(brIds);
    var action = any([
      { type: 'go', id: any(stopsAll) }, { type: 'go', id: any(stopsAll) },
      { type: 'climate', id: any(CL) },
      { type: 'branch', id: b, val: any(br[b].concat([''])) }, { type: 'branch', id: any(brIds), val: any(['crown', 'you', 'yes', 'no', 'writer', 'officer', '3']) },
      { type: 'toggle', key: any(['gg', 'china']) },
      { type: 'set', key: 'dereg', val: any(['off', 'possible', 'on']) },
      { type: 'set', key: 'difficulty', val: any(['easy', 'normal', 'hard', 'expert']) },
      { type: 'set', key: 'players', val: any(['solo', 'two', 'both']) },
      { type: 'set', key: 'scenario', val: any(['1710', 'long', '1758', '1813', '1900']) },
      { type: 'shift-standing', val: Math.floor(rnd() * 8) },
      { type: 'shift-successes', val: Math.floor(rnd() * 7) },
      { type: 'shift-apply' },
      { type: 'law', id: any(R.LAWS).id }, { type: 'law-answer', val: any(['yes', 'no']) },
      k % 500 === 499 ? { type: 'reset' } : { type: 'nonsense' }
    ]);
    st = S.reduce(st, action);
    var m = S.model(st);
    var seq = E.sequence(st.settings);
    if (m.view.id !== st.stop) walkBad++;
    if (E.stops(st.settings).every(function (x) { return x.id !== st.stop; })) walkBad++;
    if (st.lastTurn !== null && seq.indexOf(st.lastTurn) < 0) walkBad++;
    if (seq.indexOf(st.far) < seq.indexOf(st.lastTurn)) { walkBad++; if (walkBad < 3) failures.push('walk: far behind the bookmark after ' + JSON.stringify(action)); }
    Object.keys(st.choices).forEach(function (id) { if (!meta[id] || meta[id].options.indexOf(st.choices[id]) < 0) walkBad++; });
    if (V) {
      var page = V.climateBarHTML(st.climate) + V.ribbonHTML(m.ribbon, m.view.id, m.sequence) + V.panelHTML({}) + V.stopHTML(m.view, m.tools);
      if (/undefined|null|NaN|\[object/.test(page)) { walkBad++; if (walkBad < 3) failures.push('walk: bad page after ' + JSON.stringify(action)); }
    }
  }
  ok(walkBad === 0, 'random walk: ' + walkBad + ' bad states in 6000 actions');
})();

// ---------------------------------------------------------------- 3c. the page

var fs = require('fs');
var ROOT = path.join(__dirname, '..');
function read(file) { return fs.readFileSync(path.join(ROOT, file), 'utf8'); }

if (V) (function () {
  function page(stop, c) { return V.stopHTML(E.view(stop, c), {}); }
  function before(html, a, b, msg) { ok(html.indexOf(a) >= 0 && html.indexOf(b) >= 0 && html.indexOf(a) < html.indexOf(b), msg); }

  // Dice.
  eq(['{1-2}', '{3-4}', '{5-6}', '{5+}'].map(function (k) { return V.fmt(k).match(/roll--(\w+)" role="img" aria-label="([^"]+)"/).slice(1).join(': '); }),
    ['ok: 1 or 2', 'warn: 3 or 4', 'crit: 5 or 6', 'crit: 5 or more'], 'dice: each result has its colour and its spoken name');
  eq((V.fmt('{1-2}').match(/<circle/g) || []).length, 3, 'dice: a 1 and a 2 are drawn');
  eq(V.fmt('{7-8} *b* <i>'), '{7-8} <strong>b</strong> &lt;i&gt;', 'dice: anything else is left as text');
  ok(/roll--ok/.test(page('london', {})) && /roll--crit/.test(page('london', {})), 'dice: the London Season shows them');

  // Setup.
  var setup = page('setup', {});
  ok(/class="notice"/.test(setup) && /unofficial player aid/.test(setup), 'setup: the disclaimer is on the page');
  ok(/<p class="callout"><strong>Take out the extra cards first\.<\/strong>[^<]*<\/p><ul/.test(setup), 'setup: the callout stands above the lines it is about');
  // The Crown's portrait, a print in the Georgian manner: on Setup and on no other page.
  (function () {
    var fig = E.view('setup', {}).figure || {};
    eq([fig.src, fig.width, fig.height], ['img/the-crown.svg', 400, 500], 'setup: carries the portrait of the Crown');
    ok((fig.alt || '').length > 60 && /etching/.test(fig.alt), 'the portrait: is described for those who cannot see it');
    ok(/<header class="stop__head stop__head--plate"><div class="stop__words">/.test(setup) &&
      /<\/div><figure class="plate"><img class="plate__img" src="img\/the-crown\.svg" width="400" height="500" alt="[^"]{60,}">/.test(setup) &&
      /<figcaption class="plate__cap"><strong>The Crown;<\/strong> or, an Automaton of the First Quality\.<\/figcaption><\/figure><\/header>/.test(setup), 'setup: the print and its caption sit beside the title');
    var everywhere = { scenario: 'long', dereg: 'on', china: true, gg: true };
    E.stops(E.normalize({ settings: everywhere }).settings).forEach(function (s) {
      if (s.id === 'setup') return;
      eq(E.view(s.id, { settings: everywhere }).figure, null, s.id + ': no portrait');
      ok(!/class="plate|stop__words|stop__head--plate/.test(page(s.id, { settings: everywhere })), s.id + ': and none on the page');
    });
    var svg = read(fig.src);
    ok(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 400 500" width="400" height="500" role="img"/.test(svg) &&
      /<title id="crown-t">The Crown<\/title>/.test(svg) && /<desc id="crown-d">[^<]{60,}<\/desc>/.test(svg), 'the portrait: an SVG of the stated size, titled and described');
    ok(!/<script|<image|<foreignObject|<style|href="(?!#)|url\((?!#)|on[a-z]+=/.test(svg), 'the portrait: draws itself, with nothing run and nothing fetched from elsewhere');
    ['svg', 'defs', 'g', 'filter', 'pattern', 'radialGradient', 'title', 'desc'].forEach(function (tag) {
      eq((svg.match(new RegExp('<' + tag + '[ >]', 'g')) || []).length, (svg.match(new RegExp('</' + tag + '>', 'g')) || []).length, 'the portrait: every <' + tag + '> is closed');
    });
    (svg.match(/(?:href="#|url\(#)[\w-]+/g) || []).forEach(function (ref) {
      var id = ref.replace(/^.*#/, '');
      ok(svg.indexOf(' id="' + id + '"') >= 0, 'the portrait: #' + id + ' is defined');
    });
    ok(svg.length < 40000, 'the portrait: stays small (' + svg.length + ' bytes)');
  })();
  ok(/<h1 class="stop__title">Setting up the game<\/h1>/.test(setup) && !/stop__intro/.test(setup), 'setup: a fixed title and no subtitle');
  ok(/<p>This page was made by Andy Moore\. Send feedback through <a href="https:\/\/andymoore\.dev" target="_blank" rel="noopener">andymoore\.dev<\/a>\.<\/p>/.test(setup), 'setup: the credit links to the site');
  eq((setup.match(/<a href="[^"]+" target="_blank"/g) || []).map(function (a) { return a.split('"')[1]; }), [
    'https://wehrlegig.com/products/john-company-second-edition', 'https://creativecommons.org/licenses/by-nc-sa/4.0/', 'https://andymoore.dev'
  ], 'setup: the links out of the page are the game, its licence and the site');
  ok(/licensed under <a href="https:\/\/creativecommons\.org\/licenses\/by-nc-sa\/4\.0\/" target="_blank" rel="noopener">Creative Commons BY-NC-SA 4\.0<\/a>\./.test(setup), 'setup: the licence credit is on the page');
  eq(V.fmt('[a](javascript:alert(1)) and [b](https://x.test/?q=1&r="2")'), '[a](javascript:alert(1)) and <a href="https://x.test/?q=1&amp;r=&quot;2&quot;" target="_blank" rel="noopener">b</a>', 'a link must be http(s), and its address is escaped');
  ok(!/class="notice"/.test(page('family', {})), 'and on no other');
  ok(/data-fid="pager:next"><span class="pager__dir">Begin The Game<\/span>/.test(setup) && /href="#family"/.test(setup), 'setup: the button reads "Begin The Game" and leads to Family');
  ok(!/Solo: you alone/.test(setup), 'setup: nothing under the player count');
  ok(/data-diff="hard"/.test(setup), 'setup: the difficulty choices carry their colours');
  var hard = page('setup', { settings: { difficulty: 'hard' } });
  ok(/<li class="is-diff is-diff--hard"><span class="acts__text"><span class="diff diff--hard">Hard<\/span>/.test(hard), 'difficulty: a line it changes has its badge and its ground');
  ok(/is-diff--normal/.test(page('setup', {})) && !/is-diff--(easy|hard|expert)/.test(page('setup', {})), 'difficulty: only the difficulty in force is flagged');
  ok(/favor[^"]*is-diff--easy/.test(page('favors', { settings: { difficulty: 'easy' } })), 'difficulty: the Easy favor is flagged');
  ok(/<ul class="acts">/.test(setup) && /<ol class="acts acts--num">/.test(setup), 'lists: bulleted and numbered, each line a block');

  // What tells you how to answer comes first.
  var hiring = page('hiring', {});
  before(hiring, 'A tie for the most shares', 'data-arg="court"', 'hiring: the tie rule is above the options');
  before(page('family', {}), 'The Crown only considers', 'data-arg="fam-law"', 'family: the law rule is above the options');
  ok(/<em class="favor__clim">\(price dictated by climate\)<\/em>/.test(hiring), 'favors: the climate note is small italics');
  ok(!/In other climates|<details/.test(hiring + page('chairman', { choices: { chairman: 'crown' } })), 'no "In other climates" lists');

  // Parliament.
  var parl = page('parliament', { choices: { pm: 'you' } });
  ok(!/shift-roll|Roll six dice here|class="dice"/.test(parl), 'parliament: no button rolls dice');
  ok(/data-act="shift-standing"/.test(parl) && !/data-act="shift-successes"|Roll six dice/.test(parl) && /Set the Company Standing/.test(parl), 'parliament: the Standing is asked before any roll');
  var rollPage = page('parliament', { choices: { pm: 'you' }, shift: { standing: 4 } });
  ok(/data-act="shift-successes"/.test(rollPage) && /Roll six dice/.test(rollPage), 'parliament: where the roll matters it is typed in');
  before(rollPage, 'data-act="shift-standing"', 'Roll six dice', 'parliament: the Standing comes before the roll');
  // A Bull at Standing 4 stays a Bull whatever is rolled, so nothing is rolled or asked.
  var bullPage = page('parliament', { climate: 'bull', choices: { pm: 'you' }, shift: { standing: 4 } });
  ok(/The climate stays at <strong>Bull<\/strong> in this instance\. No roll is needed\./.test(bullPage), 'parliament: a Bull at Standing 4 "stays at Bull in this instance"');
  ok(!/data-act="shift-successes"|Roll six dice|data-act="shift-apply"|shift__moves/.test(bullPage), 'parliament: and then there is no roll, no successes to enter and nothing to apply');
  var surePage = page('parliament', { climate: 'peacock', choices: { pm: 'crown' }, shift: { standing: 7 } });
  ok(/The climate becomes <strong>Lion<\/strong> in this instance\. No roll is needed\./.test(surePage) && /data-act="shift-apply"[^>]*>Set the climate to Lion</.test(surePage) && !/data-act="shift-successes"/.test(surePage), 'parliament: a shift the Standing settles is offered without a roll');
  var donePage = page('parliament', { climate: 'lion', choices: { pm: 'crown' }, shift: { standing: 7, applied: 'lion' } });
  ok(/Done\. The climate is now <strong>Lion<\/strong>/.test(donePage) && !/data-act="shift-apply"|data-act="shift-successes"|becomes <strong>Bull/.test(donePage), 'parliament: once applied, no second shift is offered');
  ok(/stays at Bull in this instance\. No roll is needed\./.test(E.toText(E.view('parliament', { climate: 'bull', choices: { pm: 'you' }, shift: { standing: 4 } }))) &&
    /Roll six dice/.test(E.toText(E.view('parliament', { climate: 'lion', choices: { pm: 'you' }, shift: { standing: 4 } }))), 'parliament: the plain text says the same');
  eq((parl.match(/data-act="law"/g) || []).length, 25, 'parliament: every law can be chosen');
  var chosen = page('parliament', { choices: { pm: 'you', law: 'ship-subsidy', 'crown-money': '4' } });
  ok(/Change the law/.test(chosen) && (chosen.match(/data-act="law"/g) || []).length === 1, 'parliament: once chosen, the list folds away');
  ok(/The Crown votes <strong>For<\/strong>/.test(chosen) && /1 extra vote</.test(chosen), 'parliament: the vote and the extra votes follow');
  ok(!/Trade with China/.test(page('parliament', { choices: { pm: 'you', law: 'ship-subsidy', 'law-result': 'pass' } })), 'parliament: no China switch for other laws');
  ok(/role="switch"/.test(page('parliament', { choices: { pm: 'you', law: 'envoy-to-china', 'law-result': 'pass' } })), 'parliament: the China switch comes with Envoy to China');

  // The side panel.
  var panel = V.panelHTML({}), ask = V.panelHTML({ confirmReset: true });
  ok(/>Clear all saved decisions<\/button>/.test(panel), 'side panel: the button is "Clear all saved decisions"');
  ok(!/This game|<select|role="switch"/.test(panel + ask), 'side panel: no "This game" settings');
  ok(/data-act="reset-yes"/.test(ask) && /data-act="reset-no"/.test(ask), 'side panel: clearing asks first');
  (function () {
    var shapes = function (s) { return (s.match(/ d="[^"]+"| c[xy]="[^"]+"| r="[^"]+"/g) || []).join(''); };
    var fav = read('favicon.svg'), brand = (read('index.html').match(/<svg class="brand__mark"[\s\S]*?<\/svg>/) || [''])[0], sheet = read(path.join('css', 'style.css'));
    ok(brand && shapes(brand) === shapes(fav), 'the mark in the top bar is drawn from the same shapes as the favicon, crown and all');
    ok(/\.brand__hept\s*\{[^}]*fill:\s*var\(--c\)/.test(sheet) && /\.brand__crown\s*\{[^}]*fill:\s*var\(--c-on\)/.test(sheet), 'and takes its colours from the climate');
  })();
  var rib = V.ribbonHTML(E.ribbon({}), 'setup', E.sequence(E.defaultSettings()));
  ok(!/#turn"|at a glance/.test(rib) && /href="#scoring"/.test(rib), 'the ribbon has no overview page and has Final Scoring');
  ok(/href="#scoring"[^>]*data-fid="link:/.test(page('upkeep', { choices: { 'last-turn': 'yes' } })), 'upkeep: a button leads to Final Scoring');

  // The shell.
  var html = read('index.html'), app = read(path.join('js', 'app.js')), css = read(path.join('css', 'style.css'));
  ok(/<link rel="icon"[^>]*href="favicon\.svg"/.test(html) && fs.existsSync(path.join(ROOT, 'favicon.svg')), 'there is a favicon');
  (html.match(/(?:href|src)="(?!https?:|#|data:)([^"]+)"/g) || []).forEach(function (ref) {
    var file = ref.replace(/^[^"]*"|"$/g, '');
    ok(fs.existsSync(path.join(ROOT, file)), 'index.html points at a file that exists: ' + file);
  });
  ok(!/colophon|#turn/.test(html) && !/colophon/.test(css), 'the disclaimer is no longer at the foot of every page');
  // Every control the pages draw is one the page script answers, and every class a page uses is styled.
  var acts = {}, classes = {};
  var sample = [panel, ask, rib, V.climateBarHTML('lion')];
  E.stops({ scenario: 'long', dereg: 'on', gg: false, china: true }).forEach(function (s) {
    [{}, crownAll, youAll, Object.assign({ law: 'calico-acts', 'crown-money': '7', 'law-result': 'pass', 'last-turn': 'yes', fate: 'yes', 'fam-1': 'writer', court: 'nobody', chairman: 'vacant' }, { pm: 'crown' })].forEach(function (ch) {
      sample.push(V.stopHTML(E.view(s.id, { climate: 'bear', settings: { scenario: 'long', dereg: 'on', china: true, difficulty: 'hard' }, choices: ch, shift: { standing: 3, successes: 2 } }), { back: { id: 'family', title: 'Family' } }));
    });
  });
  sample.join('\n').replace(/data-act="([^"]+)"/g, function (all, a) { acts[a] = true; return all; })
    .replace(/class="([^"]+)"/g, function (all, list) { list.split(/\s+/).forEach(function (c) { if (c) classes[c] = true; }); return all; });
  Object.keys(acts).forEach(function (a) { ok(app.indexOf("case '" + a + "'") >= 0, 'app.js answers the control "' + a + '"'); });
  var unstyled = Object.keys(classes).filter(function (c) {
    return css.indexOf('.' + c) < 0 && !/^(arm--|stop--|step--(crown|you|table)$|rib__group--|verdict--|favor--(pay|gain|free)$|law--|is-diff$|is-still$|node$|tool$|lawpick$|setting$|branch--echo$|is-answered$|clim__name$|pager__prev$|favor--must$|law__name$)/.test(c);
  });
  eq(unstyled, [], 'every class the pages use has a style');
})();

// ---------------------------------------------------------------- 4. sweep

var settingsGrid = [];
[['1710', ['off']], ['long', ['possible', 'on']], ['1758', ['possible', 'on']], ['1813', ['on']]].forEach(function (sc) {
  sc[1].forEach(function (dr) {
    (sc[0] === '1813' ? [[true, true]] : [[false, false], [false, true], [true, false], [true, true]]).forEach(function (f) {
      ['easy', 'normal', 'hard', 'expert'].forEach(function (d) {
        MODES.forEach(function (pl) { settingsGrid.push({ players: pl, scenario: sc[0], difficulty: d, dereg: dr, gg: f[0], china: f[1] }); });
      });
    });
  });
});
settingsGrid.forEach(function (st) { eq(E.normalize({ settings: st }).settings, st, 'the sweep only visits games a scenario allows'); });
// A smaller round of games for the answers that are swept one at a time.
var smallGrid = VARIANTS.map(function (v, i) { return E.normalize({ settings: Object.assign({ difficulty: DIFFS[i % 4] }, v) }).settings; });

// Answer sets. Every question that offers an answer gets it: all "crown", all "you", and so on. The few that
// most questions share are swept over every game; the rest sit on top of "all crown" and are swept over fewer.
var known = E.branches(), optionIds = {};
Object.keys(known).forEach(function (b) { known[b].forEach(function (o) { optionIds[o] = true; }); });
function allOf(o) {
  var set = {};
  Object.keys(known).forEach(function (b) { if (known[b].indexOf(o) >= 0) set[b] = o; });
  return set;
}
var CORE = ['crown', 'you', 'yes', 'no'];
var answerSets = [{}].concat(CORE.map(allOf), [Object.assign(allOf('crown'), allOf('yes')), Object.assign(allOf('you'), allOf('no'))]);
var extraSets = Object.keys(optionIds).filter(function (o) { return CORE.indexOf(o) < 0; })
  .map(function (o) { return Object.assign(allOf('crown'), allOf(o)); });

var bad = 0;
function badText(s) { return typeof s !== 'string' || /undefined|null|NaN|\[object|byPlayers|bySetting/.test(s); }
function trouble(msg) { bad++; if (bad < 8) failures.push('sweep: ' + msg); }
// Wording that belongs to one kind of game must never show in the other.
var TWO_ONLY = /Button|two of you|each of you|both of you|you both|other player|three famil|two-player/i;
var SOLO_ONLY = /soloist|solo game|Writers left idle|you alone/i;
var TAGS = 'div|section|ol|ul|li|p|button|h1|h2|h3|span|a|table|tr|td|th|thead|tbody|figure|figcaption|aside|svg|header|footer|strong|em';
var OPEN = new RegExp('<(' + TAGS + ')\\b', 'g'), CLOSE = new RegExp('</(' + TAGS + ')>', 'g');
function sweepOne(st, ch, cl, shiftState) {
  var c = { climate: cl, settings: st, choices: ch, shift: shiftState };
  E.stops(st).forEach(function (s) {
    inspect(E.view(s.id, c), s, st, cl, s.id + ' ' + JSON.stringify({ climate: cl, settings: st, choices: ch }));
  });
  if (V) {
    var rib = V.ribbonHTML(E.ribbon(c), 'chairman', E.sequence(st));
    if (badText(rib) || badText(V.climateBarHTML(cl))) trouble('bad ribbon or climate bar');
  }
}
// Everything that must hold of any page, however its questions were answered.
function inspect(v, s, st, cl, where) {
  {
    views++;
    var text = E.toText(v);
    if (badText(text)) trouble('bad text in ' + where);
    // The setup stop carries the choice of scenario, whose description may name either kind of game.
    var words = s.id === 'setup' ? E.toText({ title: v.title, eyebrow: '', climateName: '', intro: v.intro, nodes: v.nodes.filter(function (n) { return n.kind !== 'setting'; }) }) : text;
    var wrong = (st.players === 'solo' ? TWO_ONLY : SOLO_ONLY).exec(words);
    if (wrong) trouble((st.players === 'solo' ? 'two-player' : 'solo') + ' wording in ' + s.id + ' (' + cl + '): ' + wrong[0]);
    var nums = [];
    flat(v.nodes).forEach(function (n) {
      if (n.num) nums.push(n.num);
      if (n.kind === 'branch') {
        var ids = n.options.map(function (o) { return o.id; });
        if (new Set(ids).size !== ids.length) trouble('an answer offered twice in ' + where);
        if (n.options.filter(function (o) { return o.selected; }).length > 1) trouble('two answers selected in ' + where);
        if (!n.selected && n.nodes.length) trouble('steps under an unanswered question in ' + where);
      }
      if (n.kind !== 'step') return;
      if (!n.title) trouble('a step with no title in ' + where);
      if (!(n.text || n.steps.length || n.list.length || n.ladder || n.table || n.favors.length)) trouble('an empty step "' + n.title + '" in ' + where);
      if (n.steps.length + n.list.length === 1 && !n.text && !(n.steps[0] || n.list[0]).diff) trouble('a list of one in ' + n.title + ', ' + where);
      n.steps.concat(n.list, n.notes).forEach(function (l) {
        if (!l.text) trouble('an empty line in ' + n.title + ', ' + where);
        if (l.diff && l.diff !== st.difficulty) trouble('a line flagged for another difficulty in ' + where);
      });
      n.favors.forEach(function (f) {
        if (!f.text) trouble('favor with no text in ' + s.id + ' / ' + n.title + ' (' + cl + ')');
        if (f.diff && f.diff !== st.difficulty) trouble('a favor flagged for another difficulty in ' + where);
      });
    });
    if (nums.some(function (n, i) { return n !== i + 1; })) trouble('steps not numbered 1, 2, 3 in ' + where);
    if (V) {
      var html = V.stopHTML(v, { back: { id: 'family', title: 'Family' } });
      if (badText(html)) trouble('bad html in ' + where);
      if (/[{}]/.test(html.replace(/<svg[\s\S]*?<\/svg>/g, ''))) trouble('a stray brace in the html of ' + where);
      if ((html.match(OPEN) || []).length !== (html.match(CLOSE) || []).length) trouble('unbalanced tags in ' + where);
    }
  }
}
sweep(settingsGrid, function (st) {
  answerSets.forEach(function (ch) { CL.forEach(function (cl) { sweepOne(st, ch, cl, { standing: 3, successes: 2 }); }); });
});
sweep(smallGrid, function (st) {
  extraSets.forEach(function (ch) { CL.forEach(function (cl) { sweepOne(st, ch, cl, {}); }); });
});

// Parliament, law by law: each Prime Minister, each answer, each treasury, passed and failed.
var votes = 0;
R.LAWS.forEach(function (l) {
  ['crown', 'you'].forEach(function (pm) {
    [undefined, 'yes', 'no'].forEach(function (said) {
      [undefined, '0', '15'].forEach(function (money) {
        CL.forEach(function (cl) {
          var ch = { pm: pm, law: l.id, chairman: 'you', trade: 'crown' };
          if (said) ch['law-answer'] = said;
          if (money) ch['crown-money'] = money;
          ch['law-result'] = said === 'no' ? 'fail' : 'pass';
          var v = E.view('parliament', { climate: cl, choices: ch, settings: { scenario: 'long', dereg: 'possible' } });
          var tool = flat(v.nodes).filter(function (n) { return n.kind === 'tool' && n.tool === 'vote'; })[0];
          votes++;
          if (!tool || !tool.vote.law || tool.vote.law.id !== l.id) return trouble('no vote shown for ' + l.id);
          var vd = tool.vote.verdict;
          if (vd.kind === 'climate' && !vd.vote) trouble(l.id + ': a law the climate decides has no vote');
          if (vd.kind === 'ask' && l.holder && !vd.vote) trouble(l.id + ': an office law was not answered from the offices');
          if (vd.kind === 'ask' && !l.holder && !!vd.vote !== !!said) trouble(l.id + ': a vote without an answer, or an answer without a vote');
          if (badText(E.toText(v)) || (V && badText(V.stopHTML(v, {})))) trouble('parliament does not draw for ' + l.id);
        });
      });
    });
  });
});

// The Family phase, answer by answer: every law, every run of picks, both kinds of game.
var plans = 0;
(function () {
  var acts = known['fam-1'], laws = known['fam-law'];
  MODES.forEach(function (pl) {
    var own = pl === 'solo' ? 2 : 1;
    CL.forEach(function (cl) {
      laws.forEach(function (lw) {
        acts.forEach(function (a1) { acts.forEach(function (a2) { acts.forEach(function (a3) {
          var ch = { 'fam-law': lw, 'fam-1': a1, 'fam-2': a2, 'fam-3': a3 };
          var v = E.view('family', { climate: cl, settings: { players: pl }, choices: ch }), all = flat(v.nodes);
          plans++;
          var cards = all.filter(function (n) { return n.kind === 'step' && /^Action #/.test(n.title); });
          var asked = all.filter(function (n) { return n.kind === 'branch' && /^fam-\d$/.test(n.id); });
          var where = 'family ' + pl + ' ' + cl + ' ' + JSON.stringify(ch);
          if (cards.some(function (n, i) { return n.title.indexOf('Action #' + (i + 1) + ':') !== 0; })) trouble('actions not numbered in order: ' + where);
          var extra = cards.filter(function (n) { return n.notes.length; }).length;
          if (extra > (lw === 'none' ? 0 : 1)) trouble('more than one extra action: ' + where);
          if (cards.length - extra > own) trouble('more actions than the Crown has: ' + where);
          if (asked.length > own + 1) trouble('too many questions: ' + where);
          // An answer the question does not offer here is no answer.
          var open = asked.filter(function (n) { return !n.selected; });
          if (open.some(function (n) { return n.options.some(function (o) { return o.id === ch[n.id]; }); })) trouble('an answer on offer was not taken: ' + where);
          if (open.length > 1 || (open.length && asked[asked.length - 1] !== open[0])) trouble('a question asked beyond an open one: ' + where);
          if (open.length && cards.length - extra >= own) trouble('a question asked with no action left: ' + where);
          // The Crown reads down its list: each action taken sits below the one before.
          var chart = pick5(cl), at = -1, okOrder = true;
          asked.forEach(function (n) {
            if (!n.selected || n.selected === 'none') return;
            var i = chart.indexOf(n.selected, at + 1);
            if (i < 0) okOrder = false;
            at = i;
          });
          if (!okOrder) trouble('an action taken from above the last one: ' + where);
          if (badText(E.toText(v)) || (V && badText(V.stopHTML(v, {})))) trouble('does not draw: ' + where);
        }); }); });
      });
    });
  });
  // The chart, typed a second time, for the order check above.
  function pick5(cl) {
    return {
      bull: ['share', 'shipyard', 'writer', 'writer', 'officer'], stag: ['share', 'writer', 'shipyard', 'writer', 'officer'],
      lion: ['shipyard', 'officer', 'writer', 'officer'], bear: ['officer', 'luxury', 'workshop', 'officer', 'writer'],
      peacock: ['workshop', 'luxury', 'officer', 'officer', 'writer']
    }[cl];
  }
})();
ok(bad === 0, 'sweep found ' + bad + ' problems');
if (V) {
  E.CLIMATE_IDS.forEach(function (cl) {
    for (var st = 0; st <= 7; st++) for (var su = -1; su <= 6; su++) {
      var panel = V.shiftToolHTML(E.shiftModel({ standing: st, successes: su < 0 ? null : su }, cl)), settled = !!E.shiftFixed(cl, st);
      ok(!badText(panel), 'shift panel renders: ' + cl + ' ' + st + '/' + su);
      eq([/data-act="shift-successes"/.test(panel), /No roll is needed/.test(panel)], [!settled, settled], 'shift panel asks for a roll only where it matters: ' + cl + ' ' + st + '/' + su);
    }
  });
}

// ---------------------------------------------------------------- report

// ---------------------------------------------------------------- Events in India, and resolving a Deploy
// Rules of Play p.22-23 (Deploy) and p.28-33 (events). Every way of answering the questions is walked.
var pathsWalked = 0;
(function () {
  var META = E.branchMeta();
  function titles(v) { return flat(v.nodes).filter(function (n) { return n.kind === 'step'; }).map(function (n) { return n.title; }); }
  function said(v) { return flat(v.nodes).filter(function (n) { return n.kind === 'step'; }).map(body).join(' | '); }
  function at(stop, choices, settings, climate) { return E.view(stop, ctx(climate || 'lion', choices, settings)); }
  function ev(choices, settings) { return at('events', choices, settings); }
  function asks(v) { return flat(v.nodes).filter(function (n) { return n.kind === 'branch'; }).map(function (n) { return n.id; }); }

  // The seven tiles, as buttons, in the order the rules describe them.
  var tile = branchOf('events', 'event', ctx('lion'));
  eq(tile.options.map(function (o) { return o.label; }), ['Turmoil', 'Windfall', 'Shuffle', 'Leader', 'Peace', 'Crisis', 'Foreign Invasion'], 'events: a button for each of the seven tiles');
  eq([tile.q, tile.selected, tile.nodes.length], ['Which event tile was flipped?', null, 0], 'events: nothing is shown until a tile is chosen');
  eq(titles(ev({})), ['Storms', 'Flip the event tiles'], 'events: storms, the flip, then the question');
  ok(/happen where the Elephant stands/.test(said(ev({}))), 'events: where an event happens is said before the tiles');

  // Every answer under a tile lasts one turn, and is dropped when the tile is chosen again.
  var under = META.event.clears;
  ok(under.length >= 12 && under.every(function (id) { return /^ev-/.test(id) && META[id].turn; }), 'events: every question under a tile is a one-turn answer');
  eq(Object.keys(META).filter(function (id) { return /^ev-/.test(id); }).sort(), under.slice().sort(), 'events: choosing a tile clears every question beneath it');
  ok(META.event.turn && META['ev-def'].clears.indexOf('ev-unrest') >= 0 && META['ev-def'].clears.indexOf('ev-march') >= 0, 'events: answering a question again clears what hangs from it');
  (function () {
    var s = S.reduce(S.initial(null), { type: 'go', id: 'events' });
    [['event', 'crisis'], ['ev-crisis', 'company-invasion'], ['ev-def', 'no'], ['ev-close', 'yes'], ['ev-unrest', 'yes'], ['ev-def-more', 'no']].forEach(function (a) {
      s = S.reduce(s, { type: 'branch', id: a[0], val: a[1] });
    });
    eq(Object.keys(s.choices).filter(function (k) { return /^ev/.test(k); }).length, 6, 'events: a tile is answered step by step');
    var again = S.reduce(s, { type: 'branch', id: 'event', val: 'crisis' });
    eq(Object.keys(again.choices).filter(function (k) { return /^ev/.test(k); }), ['event'], 'events: choosing the same tile again starts it afresh');
    var other = S.reduce(s, { type: 'branch', id: 'event', val: 'peace' });
    eq(Object.keys(other.choices).filter(function (k) { return /^ev/.test(k); }), ['event'], 'events: choosing another tile starts afresh too');
    var next = S.reduce(s, { type: 'branch', id: 'ev-def-more', val: 'yes' });
    eq([next.choices['ev-def'], next.choices['ev-unrest'], next.choices['ev-close']], ['no', 'yes', 'yes'], 'events: answering for the next region keeps what was settled above it');
    var newTurn = S.reduce(S.reduce(S.reduce(s, { type: 'go', id: 'upkeep' }), { type: 'go', id: 'london' }), { type: 'go', id: 'events' });
    eq(Object.keys(newTurn.choices).filter(function (k) { return /^ev/.test(k); }), [], 'events: a new turn starts with no tile chosen');
  })();

  // Turmoil, Windfall, Shuffle.
  eq(asks(ev({ event: 'turmoil' })), ['event', 'ev-turmoil'], 'turmoil: asks whether the region has an open order');
  eq(titles(ev({ event: 'turmoil', 'ev-turmoil': 'yes' })).slice(2), ['Close an order'], 'turmoil: an open order is closed');
  ok(/Close the northernmost open order in that region\..*writer.*owner's supply.*filled-order token/.test(said(ev({ event: 'turmoil', 'ev-turmoil': 'yes' }))), 'turmoil: the northernmost order, and what becomes of a writer on it');
  eq(titles(ev({ event: 'turmoil', 'ev-turmoil': 'no' })).slice(2), ['Cascade'], 'turmoil: with every order closed it Cascades');
  ok(/connected to an order of that region.*northernmost open order of its region instead.*Cascades in turn.*only once for each event tile/.test(said(ev({ event: 'turmoil', 'ev-turmoil': 'no' }))), 'cascade: the four rules of a Cascade');
  eq([titles(ev({ event: 'windfall' })).slice(2), /shares a border.*£1 from the bank for each of its writers on an order/.test(said(ev({ event: 'windfall' })))], [['Windfall'], true], 'windfall: £1 a writer, here and next door');
  eq(titles(ev({ event: 'shuffle', 'ev-march': 'dominated' })).slice(2), ["The Elephant's March", 'Place the Elephant', 'Shuffle the tiles'], 'shuffle: the Elephant marches before the tiles are shuffled');
  ok(/If the draw stack is empty, shuffle first/.test(said(ev({ event: 'shuffle' }))), 'shuffle: an empty draw stack turns the order round');

  // The Elephant's March: three kinds of region.
  eq(['company', 'dominated', 'sovereign'].map(function (k) { return body(stepOf('events', 'Place the Elephant', ctx('lion', { event: 'shuffle', 'ev-march': k }))).trim().split('.')[0]; }), [
    'Put it in the centre of the region',
    'Put it on the border with the region that dominates it, facing that region',
    'Put it on the border of that region that matches the shape on the event tile: circle, triangle or square'
  ], "the Elephant's March: where it stands in each kind of region");
  ok(/first region clockwise.*Elephant redirect arrow.*pointing at the empire's capital/.test(said(ev({ event: 'shuffle', 'ev-march': 'sovereign' }))), "the Elephant's March: an empire's own regions are passed over");

  // Leader.
  eq(branchOf('events', 'ev-leader', ctx('lion', { event: 'leader' })).options.map(function (o) { return o.id; }), ['company', 'dominated', 'sovereign'], 'leader: asks what kind of region is on top of the stack');
  eq([titles(ev({ event: 'leader', 'ev-leader': 'sovereign' })).slice(2), said(ev({ event: 'leader', 'ev-leader': 'sovereign' })).indexOf('Add one tower level to that region.') >= 0], [['A Leader rises'], true], 'leader: a sovereign region grows');
  ['yes', 'no'].forEach(function (won) {
    var v = ev({ event: 'leader', 'ev-leader': 'dominated', 'ev-reb': won, 'ev-close': 'yes' });
    ok(titles(v).indexOf("The Elephant's March") < 0 && asks(v).indexOf('ev-march') < 0, 'leader: a Rebellion it starts does not move the Elephant (' + won + ')');
  });
  ok(/No other region of the empire counts/.test(said(ev({ event: 'leader', 'ev-leader': 'dominated' }))), 'rebellion: only the two regions are compared');
  eq(titles(ev({ event: 'leader', 'ev-leader': 'dominated', 'ev-reb': 'yes', 'ev-close': 'yes' })).slice(2), ['Compare strengths', 'The Rebellion succeeds', 'Close its orders'], 'rebellion: a region that breaks free closes its orders');
  ok(/Remove one tower level from the capital/.test(said(ev({ event: 'leader', 'ev-leader': 'dominated', 'ev-reb': 'no' }))), 'rebellion: one that fails costs the capital a tower level');

  // Peace.
  ['border', 'inside'].forEach(function (w) {
    var v = ev({ event: 'peace', 'ev-peace': w });
    eq(titles(v).slice(2), ['Peace', "The Elephant's March"], 'peace (' + w + '): its effect, then the march');
    eq(asks(v).slice(-1), ['ev-march'], 'peace (' + w + '): and the Elephant is placed');
  });
  ok(/connected through the border.*one tower level to each region touching the Elephant that the Company does not control/.test(said(ev({ event: 'peace', 'ev-peace': 'border' }))), 'peace on a border: orders open and towers rise');
  ok(/Open every order in that region.*Remove all unrest/.test(said(ev({ event: 'peace', 'ev-peace': 'inside' }))), 'peace inside a Company region: orders open and unrest goes');

  // Crisis between regions the Company does not control.
  eq(branchOf('events', 'ev-crisis', ctx('lion', { event: 'crisis' })).options.map(function (o) { return o.label; }), ['Invasion', 'Invasion of the Company', 'Rebellion', 'Rebellion against the Company'], 'crisis: asks what the Elephant shows');
  (function () {
    var won = ev({ event: 'crisis', 'ev-crisis': 'invasion', 'ev-inv': 'yes' }), lost = ev({ event: 'crisis', 'ev-crisis': 'invasion', 'ev-inv': 'no' });
    eq(titles(won).slice(2), ['Compare strengths', 'The Invasion succeeds', "The Elephant's March"], 'invasion won: flags, then the march');
    ok(/Imperial Ambitions/.test(said(won)) && asks(won).indexOf('ev-march') < 0, 'invasion won: the Elephant goes to the winner, with nothing to ask');
    ok(/Shattered Empire.*New Empire.*If none is left, no empire forms/.test(said(won)), 'invasion won: shattered and new empires');
    eq(titles(lost).slice(2), ['Compare strengths', 'The Invasion fails', "The Elephant's March"], 'invasion lost: a tower level, then the march');
    ok(/Remove one tower level from the attacker/.test(said(lost)) && asks(lost).indexOf('ev-march') >= 0 && !/Imperial/.test(said(lost)), 'invasion lost: the Elephant goes to the top of the stack');
    var reb = ev({ event: 'crisis', 'ev-crisis': 'rebellion', 'ev-reb': 'yes', 'ev-close': 'no' });
    eq(titles(reb).slice(2), ['Compare strengths', 'The Rebellion succeeds', 'Cascade', "The Elephant's March"], 'crisis rebellion: closes orders or cascades, then the march');
  })();

  // An attack on a Company-controlled region, whichever tile brought it.
  var ATTACKS = [
    { name: 'crisis invasion', base: { event: 'crisis', 'ev-crisis': 'company-invasion' }, strength: 3, word: /attacker's tower levels.*number on the tile.*each unrest in the region attacked/ },
    { name: 'crisis rebellion', base: { event: 'crisis', 'ev-crisis': 'company-rebellion' }, strength: 2, word: /number on the tile.*each unrest in the region/ },
    { name: 'leader', base: { event: 'leader', 'ev-leader': 'company' }, strength: 2, word: /number on the tile.*each unrest in the region/ },
    { name: 'foreign invasion', base: { event: 'foreign', 'ev-foreign': 'yes' }, strength: 2, word: /die rolled for this Invasion.*each unrest in the region/ }
  ];
  ATTACKS.forEach(function (a) {
    function with_(more) { return Object.assign({}, a.base, more); }
    var open = ev(a.base), crisis = /crisis/.test(a.name);
    var st = stepOf('events', 'Strength of the attack', ctx('lion', a.base));
    eq([st.list.length, a.word.test(body(st))], [a.strength, true], a.name + ' on the Company: how strong the attack is');
    eq(titles(open).slice(a.name === 'foreign invasion' ? 3 : 2), ['Strength of the attack', 'Mount a defence', 'If the Crown commands that Army'], a.name + ' on the Company: strength, defence, and the Crown as Commander');
    ok(/Military Affairs chooses the pieces\. With neither, the Chairman does/.test(said(open)) && /local alliance is worth the number printed on it/.test(said(open)), a.name + ': who defends, and with what');
    eq(stepOf('events', 'If the Crown commands that Army', ctx('lion', a.base)).who, 'crown', a.name + ': the Handbook line is a Crown card');
    eq([body(stepOf('events', 'If the Crown commands that Army', ctx('lion', a.base, { players: 'two' }))), body(stepOf('events', 'If the Crown commands that Army', ctx('lion', a.base, { players: 'solo' })))],
      ['The player holding the Button chooses which pieces of that Army are exhausted.', 'You choose which pieces of that Army are exhausted.'], a.name + ': who chooses the pieces of a Crown Commander');

    var held = ev(with_({ 'ev-def': 'yes' })), fell = ev(with_({ 'ev-def': 'no' }));
    var heldStep = stepOf('events', 'The attack fails', ctx('lion', with_({ 'ev-def': 'yes' })));
    eq(texts(heldStep.list), ['Remove all unrest from the region.', 'Its Commander takes a trophy.'].concat(a.name === 'crisis invasion' ? ['Remove one tower level from the attacking region, if it has one.'] : []), a.name + ' held: unrest goes and a trophy is won');
    var loss = stepOf('events', 'The region is lost', ctx('lion', with_({ 'ev-def': 'no' })));
    eq(loss.steps.map(function (l) { return l.text.match(/^\*([^*]+)\*/)[1]; }), ["Tarnish the Commander's name.", 'Officer rout.', 'Governor eliminated.', 'Restore local authority.', 'Company humiliation.'], a.name + ' fell: the five steps of Region Loss');
    eq(stepOf('events', 'The region is lost', ctx('lion', with_({ 'ev-def': 'no' }), { scenario: '1813', gg: true })).steps.length, 4, a.name + ' fell: no Governor to eliminate under the Governor General');
    ok(/half of its trophies, rounded up/.test(body(loss)) && /Each 6 removes the officer/.test(body(loss)) && /loot side facedown/.test(body(loss)) && /The first loss costs 1, the second 2 more/.test(body(loss)), a.name + ' fell: trophies, the rout, the token and the Standing');
    ok(a.name === 'foreign invasion' ? /half the die rolled for the Invasion, rounded down/.test(body(loss)) : /dome back in the region with one tower level/.test(body(loss)), a.name + ' fell: the dome that goes back');
    eq(titles(fell).indexOf('The empire grows') >= 0, a.name === 'crisis invasion', a.name + ' fell: only an Invasion Crisis plants a flag');
    ok(asks(fell).indexOf('ev-close') >= 0 && /Does the lost region have an open order/.test(JSON.stringify(fell.nodes)), a.name + ' fell: its orders close');
    [held, fell].forEach(function (v, i) { ok(asks(v).indexOf('ev-unrest') >= 0, a.name + (i ? ' fell' : ' held') + ': then unrest elsewhere is asked about'); });

    // Unrest in the Company's other regions.
    var more = ev(with_({ 'ev-def': 'yes', 'ev-unrest': 'yes' }));
    ok(/Bombay, then Madras, then Bengal.*number of unrest in that region/.test(said(more)), a.name + ': the other Rebellions, in order, at the strength of their unrest');
    eq(titles(ev(with_({ 'ev-def': 'yes', 'ev-unrest': 'yes', 'ev-def-more': 'no' }))).filter(function (t) { return t === 'The region is lost'; }).length, 1, a.name + ': one of them can be lost too');
    eq(titles(ev(with_({ 'ev-def': 'no', 'ev-unrest': 'yes', 'ev-def-more': 'no' }))).filter(function (t) { return t === 'The region is lost' || t === 'The empire grows'; }).length, a.name === 'crisis invasion' ? 3 : 2, a.name + ': a second loss is a Rebellion, with no flag');
    eq(titles(ev(with_({ 'ev-def': 'yes', 'ev-unrest': 'no' }))).indexOf('A Rebellion in each of them'), -1, a.name + ': no unrest elsewhere, nothing more to defend');

    // The Elephant afterwards.
    if (crisis) {
      ok(asks(held).indexOf('ev-march') >= 0 && titles(held).indexOf("The Elephant's March") >= 0, a.name + ' held: the Elephant marches');
      eq([/Imperial Ambitions/.test(said(fell)), asks(fell).indexOf('ev-march') >= 0], a.name === 'crisis invasion' ? [true, false] : [false, true], a.name + ' fell: where the Elephant goes');
    } else {
      ok(titles(held).indexOf("The Elephant's March") < 0 && asks(held).indexOf('ev-redirect') < 0, a.name + ' held: the Elephant does not move');
      ok(asks(fell).indexOf('ev-redirect') >= 0 && titles(fell).indexOf("The Elephant's March") < 0, a.name + ' fell: asks whether the Elephant stood there');
      var yes = ev(with_({ 'ev-def': 'no', 'ev-redirect': 'yes', 'ev-march': 'sovereign' })), no = ev(with_({ 'ev-def': 'no', 'ev-redirect': 'no' }));
      ok(titles(yes).indexOf("The Elephant's March") >= 0 && titles(no).indexOf('The Elephant stays') >= 0, a.name + ' fell: it marches only if it stood inside');
      eq(/marked with the circle/.test(said(yes)), a.name === 'foreign invasion', a.name + ' fell: a Foreign Invasion uses the circle');
    }
  });

  // Foreign Invasion against a region the Company does not control.
  ok(/West Indian to Bombay, South Indian to Madras, East Indian to Bengal.*no storm brings one Invasion.*roll a die\. That is its strength/.test(said(ev({ event: 'foreign' }))), 'foreign invasion: where it lands and how strong it is');
  eq(titles(ev({ event: 'foreign', 'ev-foreign': 'no', 'ev-foreign-won': 'yes', 'ev-close': 'yes' })).slice(3), ['Compare strengths', 'The region falls', 'Close its orders'], 'foreign invasion won: the region falls and its orders close');
  ok(/Set its tower to half the die rolled, rounded down/.test(said(ev({ event: 'foreign', 'ev-foreign': 'no', 'ev-foreign-won': 'yes' }))), 'foreign invasion won: half the die');
  eq(titles(ev({ event: 'foreign', 'ev-foreign': 'no', 'ev-foreign-won': 'no' })).slice(3), ['Compare strengths', 'The Invasion fails'], 'foreign invasion lost: nothing changes');

  // Resolving a Deploy, on each Presidency page, for either Commander.
  ['bombay', 'madras', 'bengal'].forEach(function (id) {
    ['crown', 'you'].forEach(function (who) {
      function c(more, settings, cl) {
        var ch = { }; ch['pres-' + id] = 'you'; ch['gov-' + id] = 'none'; ch['cmd-' + id] = who; ch['army-' + id] = '3';
        Object.keys(more || {}).forEach(function (k) { ch[k.replace('*', id)] = more[k]; });
        return at(id, ch, settings, cl);
      }
      var tag = id + ', ' + who + ' Commander: ';
      var q = flat(c().nodes).filter(function (n) { return n.kind === 'branch' && n.id === 'dep-' + id; })[0];
      eq([q.q, q.options.map(function (o) { return o.label; }), q.lead], ['Resolving a Deploy: what kind of region is the target?', ['Not Company-controlled', 'Company-controlled'], 'Choose again for each Deploy.'], tag + 'the Deploy is resolved on the page');
      eq(titles(c()).filter(function (t) { return /Deploy check|losses|loot/.test(t); }), [], tag + 'nothing of it shows until the target is named');
      var order = titles(c({ 'dep-*': 'outside' }));
      if (who === 'crown') ok(order.indexOf('Muster and roll') < order.indexOf('The Deploy check') && order.indexOf('The Deploy check') < order.indexOf('Deploy again?'), tag + 'it sits between the roll and "Deploy again?"');
      else ok(order.indexOf('Deploy') < order.indexOf('The Deploy check'), tag + 'it follows the Deploy step');
      var roll = flat(c({ 'dep-*': 'outside' }).nodes).filter(function (n) { return n.kind === 'branch' && n.id === 'dep-roll-' + id; })[0];
      eq(roll.options.map(function (o) { return o.label; }), ['{1-2} Success', '{3-4} Failure', '{5-6} Catastrophic failure'], tag + 'the three results of a check, with their dice');
      ok(/tower levels, plus those of every other region in its empire/.test(said(c({ 'dep-*': 'outside' }))), tag + 'a region outside the Company takes dice away');
      ok(/takes no dice away.*only while it has a closed order or unrest/.test(said(c({ 'dep-*': 'inside' }))), tag + 'a Company region takes none, and must need the Army');

      function after(target, result, settings) {
        var t = titles(c({ 'dep-*': target, 'dep-roll-*': result }, settings));
        return t.slice(t.indexOf('The Deploy check') + 1, who === 'crown' ? t.indexOf('Deploy again?') : t.indexOf('Trade'));
      }
      eq(after('outside', 'success'), ['Check for losses', 'Divide the loot', 'Take trophies', 'Impose order', 'Form a Governorship'], tag + 'a success outside the Company');
      eq(after('inside', 'success'), ['Check for losses', 'Divide the loot', 'Impose order'], tag + 'a success inside it: no trophies, no new Governorship');
      ['outside', 'inside'].forEach(function (t) {
        eq(after(t, 'failure'), ['Check for losses', 'The Deploy fails'], tag + 'a failure (' + t + ')');
        eq(after(t, 'catastrophe'), ['Check for losses', 'Catastrophic failure'], tag + 'a catastrophic failure (' + t + ')');
      });
      var won = c({ 'dep-*': 'outside', 'dep-roll-*': 'success' }), text = said(won);
      ok(/£4 for each tower level.*loot token if the token is faceup.*Loot minimum.*Commander's share.*Going clockwise.*£1 for each regiment and each local alliance.*go round again/.test(text), tag + 'how the loot is divided');
      ok(/one trophy for each tower level.*Remove the tower and the dome.*capital, remove every flag/.test(text), tag + 'trophies, and the tower comes down');
      ok(/loot token to the space above the President's box.*Governor overlay.*Governor card from the unused offices/.test(text) && /Elephant stood in that region facing another/.test(text), tag + 'the new Governorship, and the Elephant');
      var gg = c({ 'dep-*': 'outside', 'dep-roll-*': 'success' }, { scenario: '1813', gg: true });
      eq([stepOf(id, 'Form a Governorship', ctx('lion', (function () { var ch = {}; ch['pres-' + id] = 'you'; ch['cmd-' + id] = who; ch['army-' + id] = '3'; ch['dep-' + id] = 'outside'; ch['dep-roll-' + id] = 'success'; return ch; })(), { scenario: '1813', gg: true })).steps.length, /Governor card/.test(said(gg))], [2, false], tag + 'no Governor card under the Governor General');
      var inside = said(c({ 'dep-*': 'inside', 'dep-roll-*': 'success' }));
      ok(/the loot is the minimum: £1 for each officer used that survived, plus £1/.test(inside) && /Remove all unrest from it/.test(inside) && !/trophy/.test(inside.split('Check for losses')[1]), tag + 'inside the Company the loot is the minimum, and unrest goes');
      ok(/Each family rolls a die for each of its officers exhausted in this Deploy\. Regiments are never rolled for\..*For each 6/.test(text), tag + 'losses are checked');
      var cat = said(c({ 'dep-*': 'outside', 'dep-roll-*': 'catastrophe' }));
      ok(/half of its trophies, rounded up.*goes back to its family's supply.*no more actions this turn/.test(cat), tag + 'a catastrophic failure costs trophies and the Commander');
      eq(/You may try again/.test(said(c({ 'dep-*': 'outside', 'dep-roll-*': 'failure' }))), who === 'you', tag + 'only a human Commander is told it may try again');
    });
    // One-turn answers that start afresh with each Deploy.
    ok(META['dep-' + id].turn && META['dep-roll-' + id].turn, id + ': the Deploy answers last one turn');
    eq(META['dep-' + id].clears, ['dep-roll-' + id], id + ': naming the target again clears the result');
    var s = S.reduce(S.initial(null), { type: 'go', id: id });
    s = S.reduce(S.reduce(s, { type: 'branch', id: 'dep-' + id, val: 'outside' }), { type: 'branch', id: 'dep-roll-' + id, val: 'success' });
    eq([S.reduce(s, { type: 'branch', id: 'dep-' + id, val: 'outside' }).choices['dep-roll-' + id], S.reduce(s, { type: 'branch', id: 'cmd-' + id, val: 'crown' }).choices['dep-roll-' + id]], [undefined, 'success'], id + ': the next Deploy starts with no result; who commands does not clear it');
  });
  ok(!E.branchMeta()['cmd-bombay'].clears.length && !E.branchMeta()['pres-bombay'].clears.length && !E.branchMeta().chairman.clears.length, 'office holders clear nothing: only questions marked fresh do');

  // Every way through: each page is sound however the questions are answered.
  var seen = {};
  [{ players: 'two' }, { players: 'solo' }, { players: 'two', scenario: '1813', gg: true }].forEach(function (given) {
    var st = E.normalize({ settings: given }).settings;
    var n = E.everyPath('events', { climate: 'lion', settings: st, choices: {} }, function (v, ch) {
      inspect(v, { id: 'events' }, st, 'lion', 'events ' + JSON.stringify(ch));
      var all = flat(v.nodes);
      if (all.some(function (x) { return x.kind === 'branch' && (x.again || !x.selected); })) trouble('events: a question left open or asked twice in ' + JSON.stringify(ch));
      // Whatever is chosen, the page ends on something to do, and a Crisis or Peace always ends by moving the Elephant.
      var last = titles(v).slice(-1)[0];
      if ((ch.event === 'peace' || ch.event === 'crisis') && !/Elephant/.test(last)) trouble('events: ' + ch.event + ' did not end with the Elephant in ' + JSON.stringify(ch));
      seen[ch.event] = (seen[ch.event] || 0) + 1;
    });
    pathsWalked += n;
    // Turmoil 2, Windfall 1, Shuffle 3, Leader 40, Peace 6, Crisis 69, Foreign Invasion 39.
    eq(n, 160, 'events: every way through the page is walked (' + JSON.stringify(given) + ')');
  });
  eq(Object.keys(seen).sort(), ['crisis', 'foreign', 'leader', 'peace', 'shuffle', 'turmoil', 'windfall'], 'events: every tile was walked to its end');
  ['bombay', 'madras', 'bengal'].forEach(function (id) {
    [{ players: 'two' }, { players: 'solo' }].forEach(function (given) {
      var st = E.normalize({ settings: given }).settings;
      ['bull', 'lion', 'peacock'].forEach(function (cl) {
        pathsWalked += E.everyPath(id, { climate: cl, settings: st, choices: {} }, function (v, ch) {
          inspect(v, { id: id }, st, cl, id + ' ' + JSON.stringify(ch));
        });
      });
    });
  });
  ok(pathsWalked > 3000, 'every way through the Presidency pages is walked');
  eq(E.everyPath('events', { choices: { event: 'windfall' } }), 1, 'everyPath: a page with nothing left to ask is one path');
  eq(E.everyPath('events', {}, null, 5), 5, 'everyPath: a limit stops the walk');

  // On the page: buttons for the tiles, dice on the Deploy results.
  if (V) {
    var html = V.stopHTML(ev({ event: 'crisis' }), {});
    eq((html.split('Which event tile was flipped?')[1].split('</div>')[0].match(/<button/g) || []).length, 7, 'events page: seven tile buttons');
    ok(/data-act="branch" data-arg="event" data-val="foreign"[^>]*>Foreign Invasion<\/button>/.test(html) && /aria-pressed="true" data-act="branch" data-arg="event" data-val="crisis"/.test(html), 'events page: the chosen tile is pressed');
    var dep = V.stopHTML(at('bombay', { 'cmd-bombay': 'you', 'dep-bombay': 'inside' }), {});
    var btn = dep.match(/<button[^>]*data-arg="dep-roll-bombay" data-val="success"[^>]*>([\s\S]*?)<\/button>/);
    ok(btn && /roll--ok/.test(btn[1]) && / Success$/.test(btn[1]) && dep.indexOf('{1-2}') < 0, 'deploy: the results are buttons that carry their dice');
    ok(/roll--warn[\s\S]*Failure<\/button>/.test(dep) && /roll--crit[\s\S]*Catastrophic failure<\/button>/.test(dep), 'deploy: failure and catastrophe have theirs');
    ok(E.toText(at('bombay', { 'cmd-bombay': 'you', 'dep-bombay': 'inside', 'dep-roll-bombay': 'failure' })).indexOf('[1-2] Success / [[3-4] Failure] / [5-6] Catastrophic failure') >= 0, 'deploy: the plain text names the dice too');
  }
})();

// ---------------------------------------------------------------- Three or more players: a game without the Crown
// The figures here are typed from the Rules of Play, independently of rules.js.

var multiPaths = 0;
(function () {
  var M = { players: 'multi' };
  function st(o) { return E.normalize({ settings: Object.assign({ players: 'multi' }, o) }).settings; }
  function at(stop, choices, settings, climate) { return E.view(stop, ctx(climate || 'lion', choices, st(settings))); }
  function steps(v) { return flat(v.nodes).filter(function (n) { return n.kind === 'step'; }); }
  function titles(v) { return steps(v).map(function (n) { return n.title; }); }
  function said(v) { return steps(v).map(body).join(' | '); }
  function asks(v) { return flat(v.nodes).filter(function (n) { return n.kind === 'branch'; }).map(function (n) { return n.id; }); }
  function has(text, bit, msg) { ok(String(text).indexOf(bit) >= 0, msg + ': expected "' + bit + '" in "' + String(text).slice(0, 300) + '"'); }
  function lacks(text, bit, msg) { ok(String(text).indexOf(bit) < 0, msg + ': did not expect "' + bit + '"'); }
  function ids(settings) { return E.stops(st(settings)).map(function (s) { return s.id; }); }

  // ---- which kind of game
  eq(R.SETTINGS.players.options.map(function (o) { return o[0]; }), ['solo', 'two', 'multi'], 'setup offers solo, two players, and three or more');
  eq(R.SETTINGS.players.options[2][1], 'Three or more', 'the third choice is named for what it is');
  eq(E.normalize({ settings: M }).settings.players, 'multi', 'three or more is a game the guide knows');
  eq([E.crownPlays({ players: 'solo' }), E.crownPlays({ players: 'two' }), E.crownPlays({}), E.crownPlays(M)], [true, true, true, false], 'the Crown plays with one or two, and not with three or more');
  eq([E.playersOf(M), E.playersOf({ players: 'nine' })], ['multi', 'two'], 'playersOf knows the third kind of game');
  ok(E.rulesFor(M) === E.rulesFor({ players: 'multi' }) && E.rulesFor(M) !== E.rulesFor({ players: 'two' }), 'the rules without the Crown are built once, apart from the others');

  // ---- the stops: the turn is the same, the Crown's reference pages are gone
  var TURN = ['setup', 'london', 'family', 'hiring', 'chairman', 'trade', 'shipping', 'military', 'bombay', 'madras', 'bengal', 'bonuses', 'revenue', 'events', 'parliament', 'upkeep', 'scoring'];
  eq(ids({ scenario: '1710' }), TURN, '1710 without the Crown: every phase, and no reference pages');
  eq(ids({ scenario: '1813' }), ['setup', 'london', 'family', 'firms', 'hiring', 'chairman', 'governor-general', 'shipping', 'military', 'bombay', 'madras', 'bengal', 'china', 'bonuses', 'revenue', 'events', 'parliament', 'upkeep', 'scoring'],
    '1813 without the Crown: firms, the Governor General and China');
  eq(ids({ scenario: 'long', dereg: 'possible' })[1], 'deregulate', 'the vote to deregulate keeps its stop');
  ['two', 'solo'].forEach(function (p) {
    ['1710', 'long', '1758', '1813'].forEach(function (sc) {
      var crown = E.stops(E.normalize({ settings: { players: p, scenario: sc } }).settings).map(function (s) { return s.id; });
      eq(ids({ scenario: sc }), crown.filter(function (id) { return id !== 'favors' && id !== 'ai-card'; }), sc + ': the same stops as a ' + p + ' game, less the two Crown references');
    });
  });
  R.STOPS.forEach(function (s) {
    eq(!!s.multi, s.id !== 'favors' && s.id !== 'ai-card', s.id + ': only the Crown references have no page for three or more');
    if (!s.multi) return;
    Object.keys(s.multi).forEach(function (k) { ok(['nodes', 'intro', 'figure', 'notice', 'holder'].indexOf(k) >= 0, s.id + ': a page for three or more may replace only what it shows, not "' + k + '"'); });
  });
  var ribbon = E.ribbon(ctx('lion', {}, st({})));
  eq(ribbon.filter(function (g) { return g.id === 'ref'; }).map(function (g) { return g.items.length; }), [0], 'no reference group on the ribbon');
  eq([E.view('favors', ctx('lion', {}, st({}))).id, E.view('ai-card', ctx('lion', {}, st({}))).id], ['setup', 'setup'], 'a link to a Crown reference page lands on a page that exists');

  // ---- structure of the pages, in every scenario
  var GAMES = [{ scenario: '1710' }, { scenario: '1710', gg: true, china: true }, { scenario: 'long', dereg: 'possible' }, { scenario: 'long', dereg: 'on', gg: true },
    { scenario: '1758', dereg: 'possible', china: true }, { scenario: '1758', dereg: 'on' }, { scenario: '1813', dereg: 'on', gg: true, china: true }].map(st);
  var crownOptions = branchOptions;
  GAMES.forEach(function (g) {
    var served = E.rulesFor(g), name = 'three or more ' + JSON.stringify(g);
    ok(!/byPlayers|bySetting/.test(JSON.stringify(served)), name + ': a mode(), flag() or scen() value was not resolved');
    eq(E.normalize({ settings: g }).settings, g, name + ': a game the scenario allows');
    branchOptions = {};
    served.stops.forEach(function (s) {
      ok(!!s.title && typeof s.title === 'string' && (!s.intro || typeof s.intro === 'string'), name + ' ' + s.id + ': title and intro are text');
      checkNodes(s.nodes, 'multi ' + s.id);
      if (s.holder) ok(!!branchOptions[s.holder], name + ' ' + s.id + ': holder "' + s.holder + '" is not asked on its pages');
    });
    // A question both games ask keeps its answers, except that nothing is ever in the Crown's hands.
    Object.keys(branchOptions).forEach(function (id) {
      ok(branchOptions[id].indexOf('crown') < 0, name + ': "' + id + '" offers the Crown as an answer');
      if (!crownOptions[id]) return ok(/^m-/.test(id), name + ': a question of its own, "' + id + '", is named m-…');
      eq(branchOptions[id], crownOptions[id].filter(function (o) { return o !== 'crown'; }), name + ': "' + id + '" keeps the answers it has in the Crown\'s game');
    });
  });
  branchOptions = crownOptions;

  // ---- Setup (Rules of Play pp. 4-5)
  var setup = at('setup', {}, { scenario: 'long' });
  eq(setup.nodes.filter(function (n) { return n.kind === 'setting'; }).map(function (n) { return n.key; }), ['players', 'scenario', 'dereg'], 'setup: no difficulty to choose without the Crown');
  eq(at('setup', {}, { scenario: '1710' }).nodes.filter(function (n) { return n.kind === 'setting'; }).map(function (n) { return n.key; }), ['players', 'scenario'], 'setup, 1710: players and scenario');
  has(setup.nodes[0].help, 'the Crown is not in the game', 'setup: the choice says what it does');
  eq(E.view('setup', ctx('lion', {}, { players: 'two' })).nodes[0].help, '', 'setup: nothing under the choice in a two-player game');
  eq(titles(setup), ['Lay out the table', 'Lay out the scenario', 'Deal the setup cards', 'Finish the setup', 'Deals between players'], 'setup: the ordinary setup');
  eq([setup.figure, setup.title], [null, 'Setting up the game'], 'setup: the Crown\'s portrait stays with the Crown');
  ok(!!E.view('setup', ctx('lion', {}, { players: 'two' })).figure, 'setup: a two-player game keeps the portrait');
  eq(setup.notice.length, 3, 'setup: the credits stay');
  lacks(setup.notice.join(' '), 'Crown', 'setup: the credits do not name the Crown or its Handbook');
  has(E.view('setup', ctx('lion', {}, { players: 'two' })).notice.join(' '), 'Richard Wilkins', 'setup: a Crown game still credits its designer');
  var deal = stepOf('setup', 'Deal the setup cards', ctx('lion', {}, st({})));
  has(body(deal), 'With five players, add three', 'setup: three extra cards with five players');
  eq(deal.callout, '', 'setup: no callout to take the extra cards out with three or more');
  has(body(deal), 'With six, add six', 'setup: six extra cards with six players');
  has(body(deal), 'deal them out evenly', 'setup: the cards are dealt evenly');
  has(body(deal), 'Draft variant', 'setup: the draft variant');
  has(body(stepOf('setup', 'Lay out the table', ctx('lion', {}, st({})))), 'Mark £5 on the Company Balance track', 'setup: the Balance starts at £5');
  has(body(stepOf('setup', 'Finish the setup', ctx('lion', {}, st({})))), 'deal three', 'setup: a London Season display of three');
  lacks(said(at('setup', {}, { scenario: '1710' })), 'firm cubes', 'setup, 1710: no firm pieces');
  has(said(at('setup', {}, { scenario: '1813' })), 'firm cubes and strategy cards', 'setup, 1813: firm pieces');
  eq(setup.next.id, 'family', 'setup leads to the Family phase, as the first turn skips the London Season');

  // ---- London Season (pp. 11-12)
  var london = at('london', {}, { scenario: 'long', dereg: 'on' });
  eq(titles(london), ['Attrition', 'When an officeholder retires', 'Retirements', 'Special retirement', 'Prestige cards', 'Close the season'], 'london: the three steps, and the special retirement under Deregulation');
  ok(titles(at('london', {}, {})).indexOf('Special retirement') < 0, 'london: no special retirement without Deregulation');
  eq(texts(stepOf('london', 'Attrition', ctx('lion', {}, st({}))).list), ['{1-2} Nothing happens.', '{3-4} Add a fatigue to the office.', '{5+} The officeholder retires.'], 'london: attrition results');
  has(body(stepOf('london', 'Attrition', ctx('lion', {}, st({})))), 'For the Chairman, add 1 more', 'london: the stress of being Chairman');
  has(body(stepOf('london', 'Prestige cards', ctx('lion', {}, st({})))), 'Whoever spent the most on retirements goes first', 'london: prestige cards in order of spending');

  // ---- Family (pp. 13-14)
  var acts = body(stepOf('family', 'The six family actions', ctx('lion', {}, st({}))));
  [['Purchase Shipyard: pay £2', 'a shipyard costs £2'], ['Purchase Workshop: pay £5', 'a workshop costs £5'], ['Purchase Luxury: pay £4', 'a luxury costs £4'],
    ['score 2 victory points', 'a luxury is worth 2'], ['Enlist Writer:', 'writers'], ['Enlist Officer:', 'officers'], ['Seek Share:', 'shares']].forEach(function (x) { has(acts, x[0], 'family: ' + x[1]); });
  eq(stepOf('family', 'The six family actions', ctx('lion', {}, st({}))).list.length, 6, 'family: six actions');
  eq(asks(at('family', {}, {})), ['m-fam-vacant', 'm-fam-law'], 'family: two questions about the board, and none of the Crown\'s');
  eq(titles(at('family', { 'm-fam-vacant': 'yes', 'm-fam-law': 'yes' }, {})), ['Take turns', 'The six family actions', 'An extra writer', 'Extra action', 'Short of pieces', 'New Company shares'], 'family: yes to both');
  eq(titles(at('family', { 'm-fam-vacant': 'no', 'm-fam-law': 'no' }, {})), ['Take turns', 'The six family actions', 'Short of pieces', 'New Company shares'], 'family: no to both shows nothing more');
  has(body(stepOf('family', 'Take turns', ctx('lion', {}, st({})))), 'takes it twice', 'family: the opportunity marker doubles an action');

  // ---- Firms (pp. 37-40)
  eq(titles(at('firms', {}, { scenario: '1813' })), ['Firm investments', 'Company shares that cannot be used', 'Form a firm', 'Invest in a firm', 'Ships for a firm', 'Hostile takeover', 'Mergers', 'Firm strategy'], 'firms: the whole phase');
  var firms = said(at('firms', {}, { scenario: '1813' }));
  ['Add £5 from the bank', 'ten shares at most', '£3 from the London treasury', '£3 if it is unfatigued, £2 if it is fatigued', 'Hobnob'].forEach(function (x) { has(firms, x, 'firms'); });

  // ---- Hiring (pp. 14-16)
  var hiring = at('hiring', {}, {});
  eq(titles(hiring), ['How hiring works', 'Nepotism', 'Promotions', 'No candidates, or nobody to hire', 'Who hires whom'], 'hiring: the procedure, then who hires whom');
  eq(branchOf('hiring', 'm-court', ctx('lion', {}, st({}))).options.map(function (o) { return o.label; }), ['Yes', 'No', 'The Court is empty'], 'hiring: the three ways an election can go');
  eq(titles(at('hiring', { 'm-court': 'no' }, {})).slice(4, 6), ['The former Chairman chooses', 'The new Chairman'], 'hiring: no majority, so the former Chairman picks');
  has(said(at('hiring', { 'm-court': 'empty' }, {})), 'The former Chairman becomes Chairman again', 'hiring: an empty Court');
  var pools = texts(stepOf('hiring', 'Who hires whom', ctx('lion', {}, st({}))).list).join(' ').replace(/\*/g, '');
  ['Director of Trade: the Chairman hires any officeholder except the Chairman or a Governor', 'Manager of Shipping: the Chairman hires any writer', 'Military Affairs: the Chairman hires any Commander',
    'Presidents: the Director of Trade hires any writer or Governor', 'Governors: the President of that Presidency hires any writer or officer'].forEach(function (x) { has(pools, x, 'hiring pools'); });
  lacks(pools, 'Superintendent', 'hiring: no Superintendent until China opens');
  var poolsGG = texts(stepOf('hiring', 'Who hires whom', ctx('lion', {}, st({ scenario: '1813' }))).list).join(' ').replace(/\*/g, '');
  has(poolsGG, 'Presidents: the Governor General hires', 'hiring under a Governor General');
  has(poolsGG, 'Superintendent of Trade in China: the Chairman hires any writer', 'hiring: the Superintendent');
  lacks(poolsGG, 'Governors:', 'hiring: no Governors under a Governor General');
  lacks(poolsGG, 'Director of Trade', 'hiring: no Director of Trade under a Governor General');

  // ---- The offices: filled until said to be vacant
  [['trade', 'trade', 'Special Envoy'], ['shipping', 'shipping', 'Fit, buy and lease'], ['military', 'military', 'Two Army transfers'], ['bombay', 'pres-bombay', 'Order of business'], ['bombay', 'cmd-bombay', 'Deploy']].forEach(function (x) {
    var b = branchOf(x[0], x[1], ctx('lion', {}, st({})));
    eq([b.options.map(function (o) { return o.id; }), b.selected], [['you', 'vacant'], 'you'], x[1] + ': filled or vacant, and filled to begin with');
    ok(titles(at(x[0], {}, {})).indexOf(x[2]) >= 0, x[0] + ': its steps show without a click');
    var stale = {}; stale[x[1]] = 'crown';
    eq(titles(at(x[0], stale, {})), titles(at(x[0], {}, {})), x[1] + ': an office left with the Crown by an earlier game counts as filled');
    var vacant = {}; vacant[x[1]] = 'vacant';
    ok(titles(at(x[0], vacant, {})).indexOf(x[2]) < 0, x[1] + ': vacant, so its steps are gone');
  });
  eq(branchOf('bombay', 'cmd-bombay', ctx('lion', {}, st({}))).options.map(function (o) { return o.label; }), ['Yes', 'No Commander'], 'the Commander question is answered in its own words');
  eq(titles(at('chairman', {}, {})), ['Company Operation', 'Success checks', 'Seek debt', 'Allocate the Company Balance'], 'chairman: nothing to ask, the office is never vacant');
  eq(asks(at('chairman', { chairman: 'vacant' }, {})), [], 'chairman: an old "vacant" answer changes nothing');
  var debt = body(stepOf('chairman', 'Seek debt', ctx('lion', {}, st({}))));
  has(debt, 'up to three times', 'chairman: three advances of Debt'); has(debt, '£5', 'chairman: £5 an advance'); has(debt, 'majority of Company shares', 'chairman: more needs the Court');
  eq(texts(stepOf('chairman', 'Success checks', ctx('lion', {}, st({}))).list).map(function (l) { return l.slice(0, 5); }), ['{1-2}', '{3-4}', '{5-6}'], 'chairman: the three results of a check');
  var ship = body(stepOf('shipping', 'Fit, buy and lease', ctx('lion', {}, st({}))));
  ['£2 or less', 'Fit a ship: £3', 'Buy a Company ship: £5', 'Lease an extra ship: £2', 'consent is not needed'].forEach(function (x) { has(ship, x, 'shipping'); });
  has(body(stepOf('military', 'Appoint Commanders', ctx('lion', {}, st({})))), 'Nepotism rule does not apply', 'military: appointing is not hiring');

  // ---- Director of Trade: the Special Envoy is a check
  eq(asks(at('trade', {}, {})), ['trade', 'm-envoy'], 'trade: the envoy\'s result is asked');
  eq(titles(at('trade', { 'm-envoy': 'failure' }, {})), ['Special Envoy', 'The envoy fails', 'Two transfers'], 'trade: a failed envoy may try again');
  eq(titles(at('trade', { 'm-envoy': 'catastrophe' }, {})), ['Special Envoy', 'Catastrophic failure', 'Two transfers'], 'trade: a catastrophe');
  has(said(at('trade', { 'm-envoy': 'catastrophe' }, {})), 'Flip the office card and put it in the Vacant Offices box', 'trade: a catastrophe empties the office');
  eq(asks(at('trade', { 'm-envoy': 'success' }, {})), ['trade', 'm-envoy', 'm-envoy-pick'], 'trade: a success asks what was opened');
  var china = at('trade', { 'm-envoy': 'success', 'm-envoy-pick': 'china' }, {});
  ok(titles(china).indexOf('Trade with China opens') >= 0 && flat(china.nodes).some(function (n) { return n.kind === 'setting' && n.key === 'china'; }), 'trade: opening China shows the switch for it');
  eq(E.branchMeta()['m-envoy'].clears, ['m-envoy-pick'], 'trade: a new envoy forgets what the last one opened');

  // ---- A Presidency (pp. 20-24)
  var pres = at('bombay', {}, {});
  eq(titles(pres), ['Order of business', 'Local alliances', 'Deploy', 'Trade'], 'presidency: order, Commander, Trade');
  eq(asks(pres), ['pres-bombay', 'm-gov-bombay', 'cmd-bombay', 'dep-bombay', 'm-trade-bombay'], 'presidency: its questions');
  var noPres = at('bombay', { 'pres-bombay': 'vacant' }, {});
  eq(titles(noPres), ['No President', 'Local alliances', 'Deploy'], 'presidency: no President, so no Trade');
  has(said(noPres), 'nobody can approve a local alliance. None can be bought', 'presidency: no President, no local alliances');
  eq(asks(noPres).indexOf('m-trade-bombay'), -1, 'presidency: no Trade question without a President');
  eq(titles(at('bombay', { 'cmd-bombay': 'vacant' }, {})), ['Order of business', 'No Commander', 'Trade'], 'presidency: no Commander');
  var adm = at('bombay', { 'm-gov-bombay': 'yes', 'm-adm-bombay': 'success' }, {});
  eq(titles(adm).slice(1, 4), ['Governors: Administer', 'A successful Administer', 'After every roll'], 'governor: a successful Administer');
  var won = stepOf('bombay', 'A successful Administer', ctx('lion', { 'm-gov-bombay': 'yes', 'm-adm-bombay': 'success' }, st({})));
  eq(won.list.length, 3, 'governor: three results to choose from');
  ['Build Company Ship', 'Commission Regiment', 'Tax: add £2', '£1 more if its previous roll this turn was not a success', "after this Governor's first this turn adds one unrest"].forEach(function (x) { has(body(won), x, 'governor'); });
  eq(titles(at('bombay', { 'm-gov-bombay': 'yes', 'm-adm-bombay': 'failure' }, {})).slice(2, 4), ['A failed Administer', 'After every roll'], 'governor: a failure adds unrest and the pool shrinks');
  eq(titles(at('bombay', { 'm-gov-bombay': 'yes', 'm-adm-bombay': 'catastrophe' }, {})).slice(2, 4), ['A failed Administer', 'Catastrophic failure'], 'governor: a catastrophe adds unrest and ends the office');
  eq(titles(at('bombay', { 'm-gov-bombay': 'no' }, {}))[1], 'No Governors here', 'governor: none');
  eq(asks(at('bombay', {}, { gg: true })).indexOf('m-gov-bombay'), -1, 'governor: not asked under a Governor General');
  var trade = at('bombay', { 'm-trade-bombay': 'success' }, {});
  eq(titles(trade).slice(-3), ['Trade', 'Fill orders', 'Pay the traders'], 'trade action: a success fills orders and pays');
  var tr = said(trade);
  ['£1 each from the Presidency treasury', 'one die for each region declared beyond the home region', 'The first writer goes on the home port', 'The President takes £1 from the bank for each order filled',
    'Each player takes £1 from the bank for each of their writers placed', 'once a turn at most', 'filled-order tokens'].forEach(function (x) { has(tr, x, 'trade action'); });
  lacks(tr, 'initiative', 'trade action: no initiative without firms');
  has(said(at('bombay', { 'm-trade-bombay': 'success' }, { scenario: '1813' })), 'initiative', 'trade action: initiative once firms trade');
  eq(titles(at('bombay', {}, { scenario: '1813' }))[0], 'Firms trading here', 'presidency: firms roll first under Deregulation');
  eq(titles(at('bombay', { 'm-trade-bombay': 'failure' }, {})).slice(-1), ['The Trade fails'], 'trade action: a failure');
  has(said(at('bombay', { 'm-trade-bombay': 'catastrophe' }, {})), 'the Chairman sets the order of whatever is left to do in Bombay', 'trade action: a catastrophe leaves the Presidency to the Chairman');
  // The Deploy resolver is the one the Crown's game uses.
  var dep = at('madras', { 'dep-madras': 'outside', 'dep-roll-madras': 'failure' }, {});
  has(said(dep), 'The Commander may try again while the Army has pieces left to exhaust', 'deploy: a failure, said of the Commander');
  lacks(said(dep), 'You may try again', 'deploy: nobody is addressed as "you"');
  has(said(E.view('madras', ctx('lion', { 'cmd-madras': 'you', 'dep-madras': 'outside', 'dep-roll-madras': 'failure' }, { players: 'two' }))), 'You may try again', 'deploy: a two-player game keeps its wording');
  ok(titles(at('madras', { 'dep-madras': 'outside', 'dep-roll-madras': 'success' }, {})).indexOf('Divide the loot') >= 0, 'deploy: a success divides the loot');

  // ---- Governor General and China (pp. 25-26)
  var gg = at('governor-general', { 'm-govern': 'success' }, { scenario: '1813' });
  eq(titles(gg), ['Collect from the regions', 'Govern', 'A successful Govern'], 'governor general: collect, govern, succeed');
  ['£3 to the Company Balance for each Company-controlled region', 'Each 6 rolled puts one unrest in every Company-controlled region', 'once a turn at most', 'a different region for each Tax'].forEach(function (x) { has(said(gg), x, 'governor general'); });
  has(said(at('governor-general', { 'm-govern': 'failure' }, { scenario: '1813' })), 'Place one unrest in every Company-controlled region', 'governor general: a failure');
  eq(titles(at('governor-general', { 'm-govern': 'catastrophe' }, { scenario: '1813' })).slice(-2), ['A failed Govern', 'Catastrophic failure'], 'governor general: a catastrophe');
  var ch = at('china', { 'm-china': 'success' }, { scenario: '1813' });
  ['one die for each ship in China', 'export icon', 'Add £4 to the Company Balance for each export icon', 'takes £1 from the bank for each of those icons'].forEach(function (x) { has(said(ch), x, 'china'); });
  has(said(at('china', { 'm-china': 'failure' }, { scenario: '1813' })), 'no second attempt', 'china: one attempt');

  // ---- Bonuses and Revenue (p. 27)
  eq(texts(stepOf('bonuses', 'Collect bonuses', ctx('lion', {}, st({}))).list), ['Each shipyard whose ship has been fitted.', 'Each workshop.'], 'bonuses: £1 for each fitted shipyard and each workshop');
  eq(E.view('bonuses', ctx('lion', {}, st({}))).intro, 'Every player collects.', 'bonuses: no word of the Crown');
  eq(titles(at('revenue', {}, {})), ['Company expenses', 'Dividends', 'If Standing reaches the leftmost space'], 'revenue: expenses, then dividends');
  eq(asks(at('revenue', {}, {})), ['loans', 'expect'], 'revenue: asks about loans and expectations, and never who is Chairman');
  var loans = stepOf('revenue', 'Emergency loans', ctx('lion', { loans: 'no' }, st({})));
  has(body(loans), 'Each adds £5 to the Balance and one Company Debt', 'revenue: emergency loans');
  lacks(body(loans), 'Crown', 'revenue: the loans say nothing of the Crown');
  has(body(stepOf('revenue', 'Dividends', ctx('lion', {}, st({})))), 'The Chairman counts as a share', 'revenue: the Chairman is a share');
  eq(titles(at('revenue', { 'm-firm-pay': 'no' }, { scenario: '1813' })).slice(0, 5), ['Firms settle first', 'Firm expenses', 'A firm that cannot pay', 'Dissolving a firm', 'Firm dividends'], 'revenue: firms settle first under Deregulation');

  // ---- Events: the resolver, without the Crown's card
  var crisis = { event: 'crisis', 'ev-crisis': 'company-invasion' };
  ok(titlesOf('events', ctx('lion', crisis, { players: 'two' })).indexOf('If the Crown commands that Army') >= 0, 'events: the Crown\'s defence in a two-player game');
  ok(titles(at('events', crisis, {})).indexOf('If the Crown commands that Army') < 0 && titles(at('events', crisis, {})).indexOf('Mount a defence') >= 0, 'events: the same defence without the Crown\'s card');
  has(said(at('events', {}, { scenario: '1813' })), "A firm's ships count as being in the sea zone of its strategy", 'events: firms and storms');
  lacks(said(at('events', {}, {})), 'firm', 'events: no firms without Deregulation');

  // ---- Parliament (pp. 34-36)
  var parl = at('parliament', {}, {});
  eq(titles(parl), ['Choose the law', 'Choose the policy', 'Open the debate', 'Vote', 'The Opposition', 'After the vote'], 'parliament: the ordinary procedure');
  eq(flat(parl.nodes).filter(function (n) { return n.kind === 'tool'; }).length, 0, 'parliament: none of the Crown\'s calculators');
  eq(asks(parl), ['law-result'], 'parliament: one question');
  ['up to three', 'A dilemma ends the drawing', 'first space that matches the icon', 'Each £1 spent from the family treasury is one vote', 'Opposition Leader'].forEach(function (x) { has(said(parl), x, 'parliament'); });
  eq(branchOf('parliament', 'law-result', ctx('lion', {}, st({}))).lead, 'At -1 support or less the law fails. Otherwise it passes.', 'parliament: when a law fails');
  var passed = at('parliament', { 'law-result': 'pass', 'm-law': 'governor-general' }, {});
  ok(titles(passed).indexOf('A Governor General is appointed') >= 0 && flat(passed.nodes).some(function (n) { return n.kind === 'setting' && n.key === 'gg'; }), 'parliament: the Governor General law shows its switch');
  ok(flat(at('parliament', { 'law-result': 'pass', 'm-law': 'envoy-to-china' }, {}).nodes).some(function (n) { return n.kind === 'setting' && n.key === 'china'; }), 'parliament: the Envoy to China law shows its switch');
  eq(asks(at('parliament', { 'law-result': 'pass' }, { scenario: '1813' })), ['law-result'], 'parliament, 1813: both offices exist already, so the law is not asked about');
  has(said(at('parliament', { 'law-result': 'fail' }, {})), 'The new Prime Minister moves the policy to either adjacent space', 'parliament: a failed law');
  var dv = at('deregulate', {}, { scenario: 'long', dereg: 'possible' });
  eq([titles(dv), asks(dv)], [['Is a vote due?', 'How the vote runs'], ['dereg-vote']], 'deregulation vote: when, how, and how it went');

  // ---- Upkeep and Final Scoring (pp. 9, 36)
  eq(titles(at('upkeep', { 'last-turn': 'no' }, {})), ['Upkeep', 'Refresh'], 'upkeep: pay, then refresh');
  var score = at('scoring', { 'final-turn': '7-8', fate: 'yes' }, {});
  eq(titles(score), ['After the game ends', 'Count power', 'Power Award', 'The Court', 'Final Retirement', 'The winner'], 'scoring: the ordinary steps');
  var award = stepOf('scoring', 'Power Award', ctx('lion', { 'final-turn': '7-8' }, st({})));
  eq(texts(award.list), ['Most power: *8* victory points.', 'Second-most power: *4* victory points.'], 'scoring: first and second place score');
  eq(award.notes.length, 2, 'scoring: both tie rules apply with three or more');
  eq(titles(at('scoring', { fate: 'no' }, {})).slice(-3), ['The Court and workshops', 'Consequence of failure', 'The winner'], 'scoring: a failed Company, with no solo table');
  eq(titles(at('scoring', {}, { scenario: '1813' }))[1], 'Firms score first', 'scoring: firms first under Deregulation');

  // ---- The state: moving between the two kinds of game
  var s0 = S.initial();
  s0 = S.reduce(s0, { type: 'branch', id: 'chairman', val: 'crown' });
  s0 = S.reduce(s0, { type: 'go', id: 'ai-card' });
  var s1 = S.reduce(s0, { type: 'set', key: 'players', val: 'multi' });
  eq([s1.settings.players, S.model(s1).crown, S.model(s1).view.id], ['multi', false, 'setup'], 'state: choosing three or more leaves a Crown-only page for one that exists');
  eq(S.model(s0).crown, true, 'state: the Crown plays until then');
  eq(s1.choices.chairman, 'crown', 'state: answers are kept, in case the table goes back');
  var s2 = S.reduce(S.reduce(s1, { type: 'go', id: 'trade' }), { type: 'branch', id: 'trade', val: 'vacant' });
  eq([s2.stop, s2.choices.trade], ['trade', 'vacant'], 'state: an office can be marked vacant');
  eq(S.model(s2).ribbon.map(function (g) { return g.items.filter(function (i) { return i.holder; }).map(function (i) { return i.id + ':' + i.holder; }); }).reduce(function (a, b) { return a.concat(b); }, []), ['trade:vacant'],
    'state: the ribbon marks only a vacancy');
  var s3 = S.reduce(S.reduce(s2, { type: 'branch', id: 'm-envoy', val: 'success' }), { type: 'branch', id: 'no-such-question', val: 'x' });
  eq(S.reduce(s2, { type: 'branch', id: 'trade', val: 'crown' }).choices.trade, 'crown', 'state: the reducer still knows the Crown\'s answers');
  var s4 = S.reduce(S.reduce(S.reduce(s2, { type: 'go', id: 'parliament' }), { type: 'branch', id: 'law-result', val: 'pass' }), { type: 'branch', id: 'm-law', val: 'governor-general' });
  s4 = S.reduce(s4, { type: 'toggle', key: 'gg' });
  eq([s4.settings.gg, S.model(s4).sequence.indexOf('governor-general') >= 0, S.model(s4).sequence.indexOf('trade')], [true, true, -1], 'state: passing the Governor General law swaps the office on the ribbon');
  var back = S.reduce(s4, { type: 'set', key: 'players', val: 'two' });
  eq([S.model(back).crown, back.choices.chairman], [true, 'crown'], 'state: back to two players, the Crown and its offices return');
  eq([s3.choices['m-envoy'], s3.choices['no-such-question']], ['success', undefined], 'state: a check result is kept, and an unknown question is ignored');

  // ---- Every page, every game, every answer: nothing of the Crown shows
  var CROWN_WORDS = /Crown|AI card|AI deck|climate|favor|promise cube|Button|Handbook|soloist|solo game|human|as usual/i;
  var grid = [];
  [['1710', ['off']], ['long', ['possible', 'on']], ['1758', ['possible', 'on']], ['1813', ['on']]].forEach(function (sc) {
    sc[1].forEach(function (dr) {
      (sc[0] === '1813' ? [[true, true]] : [[false, false], [false, true], [true, false], [true, true]]).forEach(function (f) {
        grid.push(st({ scenario: sc[0], dereg: dr, gg: f[0], china: f[1] }));
      });
    });
  });
  grid.forEach(function (g) { eq(g.players, 'multi', 'the sweep visits games for three or more'); });
  var sets = [{}].concat(Object.keys(optionIds).map(allOf), [Object.assign(allOf('you'), allOf('yes'), allOf('success')), Object.assign(allOf('vacant'), allOf('no'))]);
  var mbad = 0;
  function mtrouble(msg) { mbad++; if (mbad < 8) failures.push('three or more: ' + msg); }
  sweep(grid, function (g) {
    sets.forEach(function (chs) {
      ['lion', 'peacock'].forEach(function (cl) {
        var c = { climate: cl, settings: g, choices: chs, shift: { standing: 3, successes: 2 } };
        E.stops(g).forEach(function (s) {
          var v = E.view(s.id, c), where = s.id + ' ' + JSON.stringify({ settings: g, choices: chs });
          multiViews++;
          inspect(v, s, g, cl, where);
          if (v.crown !== false) mtrouble('a page that thinks the Crown plays: ' + where);
          flat(v.nodes).forEach(function (n) {
            if (n.kind === 'tool') mtrouble('a Crown calculator in ' + where);
            if (n.kind === 'setting' && n.key === 'difficulty') mtrouble('the difficulty in ' + where);
            if (n.kind === 'branch' && n.options.some(function (o) { return o.id === 'crown' || /Crown|Human/.test(o.label); })) mtrouble('the Crown offered as an answer in ' + where);
            if (n.kind !== 'step') return;
            if (n.who === 'crown') mtrouble('a Crown step "' + n.title + '" in ' + where);
            if (n.favors.length) mtrouble('a favor under "' + n.title + '" in ' + where);
            if (n.ties.length) mtrouble('a tie-break under "' + n.title + '" in ' + where);
          });
          var words = E.toText({ title: v.title, eyebrow: v.eyebrow, crown: false, intro: v.intro, notice: v.notice, nodes: v.nodes.filter(function (n) { return n.kind !== 'setting'; }) });
          var hit = CROWN_WORDS.exec(words);
          if (hit) mtrouble('"' + hit[0] + '" on ' + where);
          if (/climate:/.test(E.toText(v).split('\n')[0])) mtrouble('the climate in the heading of ' + where);
          if (V) {
            var html = V.stopHTML(v, {});
            if (/card__who|class="hept|step--crown|arm--crown|favor/.test(html)) mtrouble('Crown markup on ' + where);
          }
        });
        if (V) {
          var rib = V.ribbonHTML(E.ribbon(c), 'chairman', E.sequence(g));
          if (badText(rib) || />Crown<|>Human<|Favors|Tie-breaks/.test(rib)) mtrouble('the ribbon names the Crown for ' + JSON.stringify(g));
        }
      });
    });
    // Answers do not depend on the climate, which a game without the Crown does not have.
    E.stops(g).forEach(function (s) {
      eq(E.toText(E.view(s.id, { climate: 'bull', settings: g, choices: sets[2] })), E.toText(E.view(s.id, { climate: 'bear', settings: g, choices: sets[2] })), s.id + ': the same page whatever climate was left behind');
    });
  });
  ok(mbad === 0, 'the sweep of games for three or more found ' + mbad + ' problems');

  // ---- Every way through every page ends, and reads cleanly
  [st({ scenario: '1710' }), st({ scenario: '1813' }), st({ scenario: 'long', dereg: 'on', gg: false, china: true })].forEach(function (g) {
    E.stops(g).forEach(function (s) {
      var n = E.everyPath(s.id, { climate: 'lion', settings: g, choices: {} }, function (v, chs) {
        if (badText(E.toText(v)) || CROWN_WORDS.test(E.toText(Object.assign({}, v, { nodes: v.nodes.filter(function (x) { return x.kind !== 'setting'; }) })))) {
          if (mbad++ < 8) failures.push('three or more: a bad path through ' + s.id + ' ' + JSON.stringify(chs));
        }
      }, 20000);
      ok(n > 0 && n < 20000, s.id + ': its paths can all be walked (' + n + ')');
      multiPaths += n;
    });
  });
  eq(E.everyPath('chairman', { settings: st({}) }), 1, 'chairman without the Crown: one way through');
  eq(E.everyPath('parliament', { settings: st({}) }), 4, 'parliament without the Crown: failed, or passed with one of three kinds of law');
  eq(E.everyPath('trade', { settings: st({}) }), 4, 'director of trade: an envoy that fails, fails badly, or opens one of two things (the office counts as filled)');
  eq(E.everyPath('trade', { settings: st({}), choices: { trade: 'vacant' } }), 1, 'director of trade: vacant, so nothing to ask');

  // ---- On the page
  if (V) {
    var page = V.stopHTML(at('bombay', { 'm-gov-bombay': 'yes' }, {}), {});
    ok(/data-arg="m-adm-bombay" data-val="success"[^>]*>[\s\S]*?roll--ok[\s\S]*? Success<\/button>/.test(page), 'the Administer results are buttons that carry their dice');
    ok(/aria-pressed="true" data-act="branch" data-arg="pres-bombay" data-val="you"/.test(page), 'an office shows as filled without a click');
    ok(!/card__who/.test(page), 'no "You" or "As usual" over the steps');
    ok(/card__who/.test(V.stopHTML(E.view('london', ctx('lion', {}, { players: 'two' })), {})), 'a two-player game keeps those labels');
    var setupHTML = V.stopHTML(at('setup', {}, {}), {});
    ok(/data-val="multi"[^>]*>Three or more<\/button>/.test(setupHTML), 'setup: a button for three or more');
    ok(!/<figure/.test(setupHTML), 'setup: no portrait');
    var app = read('js/app.js'), css = read('css/style.css');
    ok(/data-crown/.test(app) && /removeAttribute\('data-climate'\)/.test(app), 'the page drops the climate colour and bar without the Crown');
    ok(/m\.crown \? V\.climateBarHTML/.test(app), 'the climate bar is drawn only when the Crown plays');
    ok(/:root\[data-crown="off"\]/.test(css), 'the stylesheet knows a game without the Crown');
  }
})();

var result = {
  failures: failures, passed: passed, views: views, multiViews: multiViews, multiPaths: multiPaths, swept: swept,
  about: settingsGrid.length + ' games x ' + answerSets.length + ' answer sets and ' + smallGrid.length + ' games x ' + extraSets.length +
    ' more, each in 5 climates' + (V ? ' and rendered to HTML' : ' (render.js not present yet: HTML not checked)'),
  more: [
    pathsWalked + ' ways through Events in India and the Presidency pages walked to the end',
    votes + ' votes in Parliament and ' + plans + ' runs of the Family phase walked'
  ]
};
if (PART) {
  require('fs').writeFileSync(1, JSON.stringify(result));
  process.exit(0);
}
process.exit(report(result));

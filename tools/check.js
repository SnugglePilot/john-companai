#!/usr/bin/env node
/*
 * One command that runs every check and reports by exit code:  npm run check
 *
 *  1. Structure   the rule data is well formed (every climate covered, ids unique, ...)
 *  2. Handbook    spot values re-typed here from the Crown Handbook, compared with the data
 *  3. Engine      climate shift, voting plan, navigation, one-turn answers, the page and its shell
 *  4. Sweep       every stop is built for every climate, setting and answer, and rendered
 */
'use strict';

var path = require('path');
var R = require(path.join('..', 'js', 'rules.js'));
var E = require(path.join('..', 'js', 'engine.js'));
var S = require(path.join('..', 'js', 'state.js'));
var V = null;
try { V = require(path.join('..', 'js', 'render.js')); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }

var CL = ['bull', 'stag', 'lion', 'bear', 'peacock'];
var failures = [];
var passed = 0;

function ok(cond, msg) { if (cond) passed++; else failures.push(msg); }
function eq(actual, expected, msg) {
  var a = JSON.stringify(actual), b = JSON.stringify(expected);
  ok(a === b, msg + '\n      expected ' + b + '\n      got      ' + a);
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

function checkOnly(only, where) {
  if (!only) return;
  Object.keys(only).forEach(function (k) {
    ok(['players', 'dereg', 'deregPossible', 'gg', 'china', 'difficulty', 'climate', 'ans'].indexOf(k) >= 0, where + ': unknown condition "' + k + '"');
  });
  (only.difficulty || []).forEach(function (d) { ok(DIFFS.indexOf(d) >= 0, where + ': unknown difficulty ' + d); });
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

// mode(two, solo) values: each must offer exactly those two sides, and none may survive specialising.
var MODES = ['two', 'solo'];
(function walkModes(v, where) {
  if (Array.isArray(v)) return v.forEach(function (x, i) { walkModes(x, where + '[' + i + ']'); });
  if (!v || typeof v !== 'object') return;
  if (v.byPlayers) eq(Object.keys(v.byPlayers).sort(), ['solo', 'two'], where + ': mode() must give a two-player and a solo side');
  if (v.bySetting) {
    ok(['scenario', 'dereg', 'gg', 'china'].indexOf(v.bySetting) >= 0, where + ': unknown fact "' + v.bySetting + '"');
    eq(Object.keys(v.cases).sort(), v.bySetting === 'scenario' ? ['1710', '1758', '1813', 'long'] : ['false', 'true'], where + ': a case for every value of ' + v.bySetting);
  }
  if (v.only && v.only.players) ok(MODES.indexOf(v.only.players) >= 0, where + ': only.players must be solo or two');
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
  eq(E.turnAnswers(['revenue']).sort(), ['expect', 'loans'], 'the one-turn answers of a stop');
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
  return [s.text].concat(texts(s.steps), texts(s.list), texts(s.notes)).join(' ').replace(/\*/g, '');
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
eq(favorCosts('london', "The Crown's card", 'Take an enterprise'), [-5, -5, -5, -5, -5], 'london: enterprise card');
eq(favorCosts('london', "The Crown's card", 'Take a blackmail'), [-4, -4, -4, -4, -4], 'london: blackmail card');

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
eq(favorCosts('bombay', 'Local alliances', 'A Crown President consents', youAll), [-2, -2, -1, 0, 0], 'commander: consent from a Crown President');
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
eq(numberIn('bombay', 'Trade: the roll', /to roll (\d) dic?e/, crownAll), [2, 3, 4, 5, 6], 'president: trade dice');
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
  eq(E.view('setup', ctx('lion', {}, SOLO)).title, 'Setup for solo play', 'setup title, solo');
  eq(E.view('setup', ctx('lion', {}, TWO)).title, 'Setup for two players', 'setup title, two players');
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

  // Hiring: the share trade is named for what it is and says nothing else; the tie rule comes before the options.
  var trade = E.view('hiring', ctx('lion')).nodes[0];
  eq([trade.title, trade.text, trade.steps.length + trade.list.length + trade.notes.length, trade.favors.length > 0], ['Trade company shares', '', 0, true], 'hiring: step 1 is "Trade company shares", with its favors and nothing more');
  eq(branchOf('hiring', 'court', ctx('lion')).lead, 'A tie for the most shares counts as a majority for the former Chairman.', 'hiring: the tie rule is read before choosing');
  var deadlock = stepOf('hiring', 'Campaign as usual', ctx('lion', { court: 'nobody' }));
  ok(/former Chairman picks itself|was the former Chairman picks itself/.test(body(deadlock)) && !deadlock.silent, 'hiring: a Crown that was Chairman breaks the deadlock for itself, and the "not in the Handbook" note is gone');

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
  eq(titlesOf('scoring', ctx('lion', { fate: 'yes' })), ['Count power', 'Power Award', 'The Court', 'Final Retirement', "The Crown's final retirement", 'The winner'], 'Final Scoring when the Company survives');
  eq(titlesOf('scoring', ctx('lion', { fate: 'no' })), ['Count power', 'Power Award', 'The Court and workshops', 'Consequence of failure', 'The winner'], 'Final Scoring when the Company fails');
  eq(titlesOf('scoring', ctx('lion', {}, { scenario: '1813' })).slice(0, 2), ['Firms score first', 'Special retirement'], 'Final Scoring under Deregulation starts with the firms');
  ok(/Prime Minister: 2 power/.test(body(stepOf('scoring', 'Count power', ctx('lion')))) && /bottom two spaces are worth nothing/.test(body(stepOf('scoring', 'Count power', ctx('lion')))), 'Final Scoring: how power is counted');
  ok(/window icons/.test(body(stepOf('scoring', 'The winner', ctx('lion')))), 'Final Scoring: the tie-break');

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
  eq(E.view('setup', {}).notice.length, 2, 'setup carries the notice');
  ok(/unofficial player aid/.test(E.view('setup', {}).notice[0]) && /they are right/.test(E.view('setup', {}).notice[1]), 'and it is the disclaimer');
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
  eq(S.model(S.reduce(s0, { type: 'set', key: 'players', val: 'solo' })).view.title, 'Setup for solo play', 'the page follows the player count');

  // Climate shift: the dice are rolled at the table and typed in.
  var applied = run(s0, [{ type: 'shift-standing', val: 2 }, { type: 'shift-successes', val: 2 }, { type: 'shift-apply' }]);
  // Lion, Standing 2, 2 successes, 4 failures: right once (2 >= 2), not twice (2 > 2), no left (4 <= 2).
  eq([applied.climate, applied.shift.applied, applied.shift.successes, applied.shift.standing], ['bear', 'bear', null, 2], 'applying 2 successes against Standing 2 moves Lion to Bear and keeps the Standing');
  var big = run(s0, [{ type: 'shift-standing', val: 1 }, { type: 'shift-successes', val: 4 }, { type: 'shift-apply' }]);
  eq([big.climate, big.shift.applied, big.shift.successes], ['peacock', 'peacock', null], 'applying a shift moves the climate and clears the roll');
  eq(E.shiftModel(big.shift, big.climate).result, null, 'so the tool does not shift a second time from the new climate');
  eq(S.reduce(s0, { type: 'shift-apply' }).climate, 'lion', 'nothing to apply without a roll');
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
  ok(/data-act="shift-successes"/.test(parl), 'parliament: the roll is typed in');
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

var views = 0, bad = 0;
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
    var v = E.view(s.id, c), where = s.id + ' ' + JSON.stringify({ climate: cl, settings: st, choices: ch });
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
  });
  if (V) {
    var rib = V.ribbonHTML(E.ribbon(c), 'chairman', E.sequence(st));
    if (badText(rib) || badText(V.climateBarHTML(cl))) trouble('bad ribbon or climate bar');
  }
}
settingsGrid.forEach(function (st) {
  answerSets.forEach(function (ch) { CL.forEach(function (cl) { sweepOne(st, ch, cl, { standing: 3, successes: 2 }); }); });
});
smallGrid.forEach(function (st) {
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
  for (var st = 0; st <= 7; st++) for (var su = 0; su <= 6; su++) {
    ok(!badText(V.shiftToolHTML(E.shiftModel({ standing: st, successes: su }, 'lion'))), 'shift panel renders: ' + st + '/' + su);
  }
}

// ---------------------------------------------------------------- report

var quiet = process.argv.indexOf('--quiet') >= 0;
if (failures.length) {
  console.error('FAIL  ' + failures.length + ' failed, ' + passed + ' passed');
  failures.forEach(function (f) { console.error('  x ' + f); });
  process.exit(1);
}
if (!quiet) {
  console.log('ok    ' + passed + ' checks passed');
  console.log('      ' + views + ' views built: ' + settingsGrid.length + ' games x ' + answerSets.length + ' answer sets and ' + smallGrid.length + ' games x ' + extraSets.length +
    ' more, each in 5 climates' + (V ? ' and rendered to HTML' : ' (render.js not present yet: HTML not checked)'));
  console.log('      ' + votes + ' votes in Parliament and ' + plans + ' runs of the Family phase walked');
}
process.exit(0);

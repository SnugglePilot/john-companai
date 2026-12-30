#!/usr/bin/env node
/*
 * One command that runs every check and reports by exit code:  npm run check
 *
 *  1. Structure   the rule data is well formed (every climate covered, ids unique, ...)
 *  2. Handbook    spot values re-typed here from the Crown Handbook, compared with the data
 *  3. Engine      climate shift, voting plan, navigation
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

function checkFavor(f, where) {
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

function checkNodes(nodes, where) {
  ok(Array.isArray(nodes) && nodes.length > 0, where + ': no nodes');
  (nodes || []).forEach(function (n, i) {
    var at = where + '[' + i + ']';
    if (n.t === 'step') {
      ok(['crown', 'you', 'table'].indexOf(n.who) >= 0, at + ': unknown who "' + n.who + '"');
      ok(!!n.title, at + ': step without a title');
      ['text', 'steps', 'list'].forEach(function (k) { checkBy(n[k], at + ' ' + k); });
      if (n.ladder) {
        checkBy(n.ladder.rungs, at + ' ladder');
        ok(isBy(n.ladder.rungs) || Array.isArray(n.ladder.rungs), at + ': ladder needs rungs');
      }
      (n.ties || []).forEach(function (t) { ok(!!R.TIES[t], at + ': unknown tie "' + t + '"'); });
      (n.favors || []).forEach(function (f, fi) { checkFavor(f, at + ' favor ' + fi); });
      ok(!!(n.text || n.steps || n.list || n.ladder || n.favors || n.table), at + ': empty step "' + n.title + '"');
    } else if (n.t === 'branch') {
      ok(!!n.id && !!n.q, at + ': branch needs an id and a question');
      var ids = n.options.map(function (o) { return o.id; });
      ok(ids.length >= 2, at + ': a branch needs at least two options');
      ok(new Set(ids).size === ids.length, at + ': duplicate option ids');
      // A branch id reused elsewhere must offer the same answers, because the answer is shared.
      if (branchOptions[n.id]) eq(ids.slice().sort(), branchOptions[n.id], at + ': branch "' + n.id + '" reused with different options');
      else branchOptions[n.id] = ids.slice().sort();
      n.options.forEach(function (o) { checkNodes(o.nodes, at + '>' + o.id); });
    } else if (n.t === 'setting') {
      ok(!!R.SETTINGS[n.key], at + ': unknown setting "' + n.key + '"');
    } else if (n.t === 'tool') {
      ok(['turnmap', 'shift', 'laws', 'aicard'].indexOf(n.tool) >= 0, at + ': unknown tool "' + n.tool + '"');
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
  Object.keys(v).forEach(function (k) { walkModes(v[k], where + '.' + k); });
})({ stops: R.STOPS, ties: R.TIES }, 'rules');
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
  ok(['start', 'turn', 'ops', 'ref'].indexOf(s.group) >= 0, s.id + ': unknown group');
  ok(!!s.title, s.id + ': no title');
  if (s.group === 'turn' || s.group === 'ops') ok(!!s.gist, s.id + ': a turn stop needs a one-line gist');
  ok(typeof s.title === 'string' && (!s.intro || typeof s.intro === 'string'), s.id + ': title and intro must be text');
  checkNodes(s.nodes, s.id);
});
});
R.STOPS.forEach(function (s) {
  if (s.holder) ok(!!branchOptions[s.holder], s.id + ': holder "' + s.holder + '" is not a branch');
});

eq(R.LAWS.length, 25, 'the voting plan lists 25 laws');
R.LAWS.forEach(function (l) {
  var kinds = (l.for ? 1 : 0) + (l.ask ? 1 : 0) + (l.special ? 1 : 0);
  eq(kinds, 1, 'law ' + l.id + ' must be exactly one of: for, ask, special');
  if (l.for) l.for.forEach(function (c) { ok(CL.indexOf(c) >= 0, 'law ' + l.id + ': unknown climate ' + c); });
  if (l.ask) ok(l.yes === 'for' || l.yes === 'against', 'law ' + l.id + ': yes must be for or against');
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
  return hit || { text: '', steps: [], list: [], favors: [], ladder: { rungs: [] } };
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
    var s = stepOf(stop, title, ctx(cl, choices, settings));
    var m = (s.text + ' ' + s.list.join(' ')).replace(/\*/g, '').match(pattern);
    return m ? Number(m[1]) : null;
  });
}
var DEREG = { dereg: 'on' }, POSSIBLE = { dereg: 'possible' };
var crownAll = {
  pm: 'crown', court: 'crown', hirer: 'crown', chairman: 'crown', trade: 'crown', gg: 'crown', shipping: 'crown', military: 'crown',
  'pres-bombay': 'crown', 'gov-bombay': 'crown', 'cmd-bombay': 'crown', china: 'crown'
};
var youAll = {};
Object.keys(crownAll).forEach(function (k) { youAll[k] = 'you'; });

// p.2 Vote to Deregulate, Family
eq(numberIn('deregulate', 'How the Crown votes', /up to £(\d+)/, {}, POSSIBLE), [6, 5, 4, 3, 2], 'deregulation: what the Crown may spend');
eq(CL.map(function (c) { return stepOf('family', "The Crown's family action", ctx(c)).ladder.rungs.map(function (r) { return r.split(',')[0]; }); }), [
  ['Seek Share', 'Purchase Shipyard', 'Enlist Writer', 'Enlist Writer', 'Enlist Officer'],
  ['Seek Share', 'Enlist Writer', 'Purchase Shipyard', 'Enlist Writer', 'Enlist Officer'],
  ['Purchase Shipyard', 'Enlist Officer', 'Enlist Writer', 'Enlist Officer'],
  ['Enlist Officer', 'Purchase Luxury', 'Purchase Workshop', 'Enlist Officer', 'Enlist Writer'],
  ['Purchase Workshop', 'Purchase Luxury', 'Enlist Officer', 'Enlist Officer', 'Enlist Writer']
], 'family: the action chart');
eq(favorCosts('london', 'Before anyone retires', 'Take £1'), [-2, -2, -2, -2, -2], 'london: take £1 before retirements');
eq(favorCosts('london', 'Once the Crown has retired', 'Take £1'), [-1, -1, -1, -1, -1], 'london: take £1 after retirements');
eq(favorCosts('london', "The Crown's card", 'Take an enterprise'), [-5, -5, -5, -5, -5], 'london: enterprise card');
eq(favorCosts('london', "The Crown's card", 'Take a blackmail'), [-4, -4, -4, -4, -4], 'london: blackmail card');

// p.3 Firms, Hiring
eq(favorCosts('firms', 'If you form a firm', 'Form a private firm', {}, DEREG), [-3, -3, -3, -3, -3], 'firms: forming a firm');
eq(favorCosts('firms', 'Crown investment', 'The Crown makes one investment', {}, DEREG), [-2, -2, null, null, null], 'firms: buy an investment');
eq(favorCosts('hiring', 'Company share dealings', 'Take a Company share'), [-6, -4, -4, -3, -3], 'hiring: take a share');
eq(favorCosts('hiring', 'Company share dealings', 'Give a Company share'), [2, -3, -3, -4, -4], 'hiring: give a share');
eq(favorCosts('hiring', 'Company share dealings', 'Give £1'), [1, 1, 1, 1, 1], 'hiring: give £1');
eq(favorCosts('hiring', 'The Crown elects itself', 'Bribe', { court: 'crown' }), [-3, -3, -3, -3, -3], 'hiring: bribe');
eq(favorCosts('hiring', 'The Crown elects itself', 'Bribe', { court: 'crown' }, DEREG), [-12, -12, -12, -12, -12], 'hiring: bribe under deregulation');
eq(favorCosts('hiring', 'Yours to decide', 'Elect the Crown', { court: 'you' }), [3, 3, 3, 3, 3], 'hiring: elect the Crown');
eq(favorCosts('hiring', 'Yours to decide', 'Elect the Crown', { court: 'you' }, DEREG), [6, 6, 6, 6, 6], 'hiring: elect the Crown under deregulation');
eq(favorCosts('hiring', 'You hire', 'The Crown consents', { hirer: 'you' }), [-2, -2, -2, -2, -2], 'hiring: nepotism consent');
eq(favorCosts('hiring', 'The Crown hires', 'Make a hiring decision', { hirer: 'crown' }), [-3, -3, -3, -3, -3], 'hiring: decide for the Crown');

// p.4-5 Chairman
eq(favorCosts('chairman', "The Chairman's due", 'Owed', youAll), [-1, -1, -1, -1, -1], 'chairman: the due');
eq(favorCosts('chairman', 'Seek debt', "The Crown's shares consent", youAll), [-1, -2, -3, -4, -6], 'chairman: consent beyond three');
eq(CL.map(function (c) { return stepOf('chairman', 'Allocate the Company Balance', ctx(c, youAll)).favors[0].text.match(/£(\d)/)[1]; }), ['3', '4', '4', '4', '5'], 'chairman: allocate to a Crown office');
eq(favorCosts('chairman', 'Seek debt', 'The Crown makes one more', crownAll), [-1, -1, -2, -2, -3], 'crown chairman: one more advance');
eq(favorCosts('chairman', 'Seek debt', 'The Crown makes one fewer', crownAll), [-2, -2, -2, -1, null], 'crown chairman: one fewer advance');
// The Handbook's lists are 2, 3, 4, 4 and 3 lines long. A Governor line and a Governor General line never apply together.
eq(CL.map(function (c) { return stepOf('chairman', 'Allocate the Company Balance', ctx(c, crownAll)).steps.length; }), [2, 3, 4, 3, 2], 'crown chairman: allocation list lengths, Director of Trade');
eq(CL.map(function (c) { return stepOf('chairman', 'Allocate the Company Balance', ctx(c, crownAll, { gg: true })).steps.length; }), [2, 3, 4, 3, 2], 'crown chairman: allocation list lengths, Governor General');
eq(stepOf('chairman', 'Allocate the Company Balance', ctx('bear', crownAll)).steps.concat(stepOf('chairman', 'Allocate the Company Balance', ctx('bear', crownAll, { gg: true })).steps)
  .filter(function (x, i, a) { return a.indexOf(x) === i; }).length, 4, 'crown chairman: the Bear list has four lines in all');
eq(stepOf('chairman', 'Allocate the Company Balance', ctx('peacock', crownAll)).steps.concat(stepOf('chairman', 'Allocate the Company Balance', ctx('peacock', crownAll, { gg: true })).steps)
  .filter(function (x, i, a) { return a.indexOf(x) === i; }).length, 3, 'crown chairman: the Peacock list has three lines in all');
eq([stepOf('chairman', 'Allocate the Company Balance', ctx('bull', crownAll)).steps[1], stepOf('chairman', 'Allocate the Company Balance', ctx('bull', crownAll, { gg: true })).steps[1]],
  ['£5 to the Director of Trade.', '£5 to the Governor General.'], 'crown chairman: the trade office is named for what is in play');
eq(CL.map(function (c) { return stepOf('chairman', 'Allocate the Company Balance', ctx(c, crownAll)).steps[0].slice(0, 2); }), ['£4', '£4', '£5', '£4', '£5'], 'crown chairman: first allocation');

// p.6-7 Director of Trade, Governor General
eq(favorCosts('trade', 'Special Envoy', 'Set what the Crown spends', crownAll), [-2, -2, -1, -1, -1], 'trade: force the spend');
eq(favorCosts('trade', 'Special Envoy', 'The Crown opens trade with China', crownAll), [-3, -3, -3, -3, -3], 'trade: open China');
eq(favorCosts('trade', 'Special Envoy', 'Open an order', youAll), [1, 1, 1, null, null], 'trade: open an order for the Crown');
eq(favorCosts('trade', 'Two transfers', 'When this office', youAll), [1, 1, 1, null, null], 'trade: leave things level');
eq(CL.map(function (c) { return stepOf('trade', 'Two transfers', ctx(c, crownAll, { china: true })).steps.length; }), [3, 3, 4, 3, 4], 'trade: transfer list lengths');
eq(CL.map(function (c) { return stepOf('trade', 'Two transfers', ctx(c, crownAll)).steps.length; }), [3, 3, 3, 3, 4], 'trade: no transfer to China while it is closed');
eq(favorCosts('trade', 'Special Envoy', 'The Crown opens trade with China', crownAll, { china: true }), [null, null, null, null, null], 'trade: China cannot be opened twice');
eq(favorCosts('trade', 'Two transfers', 'Have 1 writer', crownAll), [-2, -2, -2, -2, -2], 'trade: direct a transfer');
var GG = { gg: true };
eq(numberIn('governor-general', 'Govern', /roll (\d) dic?e/, crownAll, GG), [5, 3, 3, 3, 2], 'governor general: dice');
eq(CL.map(function (c) { return stepOf('governor-general', 'If it succeeds', ctx(c, crownAll, GG)).text.match(/Tax|Ship|Regiment/)[0]; }), ['Tax', 'Tax', 'Ship', 'Regiment', 'Regiment'], 'governor general: result');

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
eq(CL.map(function (c) { return stepOf('bombay', 'On each success', ctx(c, crownAll)).text.match(/Tax|Ship|Regiment/)[0]; }), ['Tax', 'Tax', 'Ship', 'Regiment', 'Regiment'], 'governor: result');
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

// p.14 Revenue
eq(numberIn('revenue', 'Dividends', /leaves £(\d)/, crownAll), [0, 2, 4, 6, 8], 'revenue: what the Crown leaves in the Balance');
eq(favorCosts('revenue', 'Dividends', 'The Crown pays one dividend fewer', crownAll), [-2, -2, -1, -1, -1], 'revenue: one fewer dividend');
eq(favorCosts('revenue', 'Dividends', 'The Crown pays one dividend more', crownAll), [-1, -1, -2, -2, -2], 'revenue: one more dividend');
eq(favorCosts('revenue', 'Emergency investment', 'The Crown invests', {}, DEREG), [-4, -4, -4, -4, -4], 'revenue: emergency investment');

// p.15 Parliament
eq(favorCosts('parliament', 'Choose the policy', 'The Crown moves the policy', crownAll), [-4, -4, -4, -4, -4], 'parliament: other policy');
eq(stepOf('parliament', 'The Crown votes first', ctx('lion')).table.rows.map(function (r) { return r[1]; }), ['none', '+1', '+2', '+3', '+4'], 'parliament: votes from treasury');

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

// ---------------------------------------------------------------- 2b. solo and two-player differences
// Typed from the Handbook's [SOLO ONLY] and [2P ONLY] marks and the Rules of Play, "Playing with One or Two".

(function () {
  var SOLO = { players: 'solo' }, TWO = { players: 'two' };
  function titles(stop, c) {
    return flat(E.view(stop, c).nodes).filter(function (n) { return n.kind === 'step'; }).map(function (n) { return n.title; });
  }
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
  has(stepOf('setup', 'Share out the promise cubes', ctx('lion', {}, SOLO)).text, '6 for the Crown and 6 for you', 'solo cubes');
  has(stepOf('setup', 'Share out the promise cubes', ctx('lion', {}, TWO)).text, '4 for the Crown and 4 for each of you', 'two-player cubes');
  has(stepOf('setup', 'Share out the promise cubes', ctx('lion', {}, { players: 'solo', difficulty: 'hard' })).list.join(' '), 'It holds 10 and you hold 2', 'solo cubes on Hard');
  has(stepOf('setup', 'Share out the promise cubes', ctx('lion', {}, { players: 'two', difficulty: 'hard' })).list.join(' '), 'It holds 8 and each of you holds 2', 'two-player cubes on Hard');
  // Setup cards: draw 3 keep 1 give 2, four times -> 4 and 8.
  has(stepOf('setup', 'Deal the setup cards', ctx('lion', {}, SOLO)).text, 'Draw 3, keep 1 and give 2', 'solo setup cards');
  has(stepOf('setup', 'Deal the setup cards', ctx('lion', {}, SOLO)).text, 'you hold 4 and the Crown holds 8', 'solo setup card totals');
  has(stepOf('setup', 'Deal the setup cards', ctx('lion', {}, TWO)).text, 'draws 3, keeps 2 and gives 1', 'two-player setup cards');
  ok(titles('setup', ctx('lion', {}, TWO)).indexOf('The Player Button') >= 0, 'two players use the Player Button');
  ok(titles('setup', ctx('lion', {}, SOLO)).indexOf('The Player Button') < 0, 'a solo game has no Player Button');
  ok(titles('ai-card', ctx('lion', {}, SOLO)).indexOf('The Player Button') < 0, 'no Player Button among the solo tie-breaks');
  ok(titles('ai-card', ctx('lion', {}, SOLO)).indexOf('Anything left open') >= 0, 'solo: open choices are the soloist\'s');

  // Family: two actions solo, one with two players.
  has(stepOf('family', "The Crown's family action", ctx('stag', {}, SOLO)).text, 'takes two actions', 'solo family actions');
  has(stepOf('family', "The Crown's family action", ctx('stag', {}, TWO)).text, 'takes one action', 'two-player family actions');
  CL.forEach(function (cl) {
    eq(stepOf('family', "The Crown's family action", ctx(cl, {}, SOLO)).ladder.rungs,
      stepOf('family', "The Crown's family action", ctx(cl, {}, TWO)).ladder.rungs, 'the family action list itself is the same (' + cl + ')');
  });

  // Firms: denying an investment is solo only; hostile takeovers and the Button order are 2P only.
  var firmsSolo = { players: 'solo', dereg: 'on' }, firmsTwo = { players: 'two', dereg: 'on' };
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

  // Upkeep: the idle-writer favor and the solo scoring table.
  var idle = favorOf('upkeep', 'Writers left idle', 'You have one or more writers', ctx('lion', {}, SOLO));
  eq(idle && idle.label, 'Gain 1', 'solo: idle writers in a Crown Presidency gain 1');
  ok(titles('upkeep', ctx('lion', {}, TWO)).indexOf('Writers left idle') < 0, 'two players: no idle-writer favor');
  ok(titles('upkeep', ctx('lion', {}, TWO)).indexOf('Final Scoring, solo') < 0, 'two players: no solo scoring');
  var score = stepOf('upkeep', 'Final Scoring, solo', ctx('lion', {}, SOLO)).table;
  // The Handbook's table, typed again: turn -> adjustment, for each scenario row. Long 1710 uses the 1710 row.
  var printed = {
    '1710': { 1: '-5', 2: '-4', 3: '-3', 4: '-2', 5: '-1', 6: '0', 7: '0', 8: '0' },
    '1758': { 3: '-5', 4: '-4', 5: '-3', 6: '-2', 7: '-1' },
    '1813': { 5: '-4', 6: '-3', 7: '-2', 8: '-1' }
  };
  printed.long = printed['1710'];
  Object.keys(printed).forEach(function (sc) {
    var t = stepOf('upkeep', 'Final Scoring, solo', ctx('lion', {}, { players: 'solo', scenario: sc })).table, got = {};
    t.head.slice(1).forEach(function (turn, i) { got[turn] = t.rows[0][i + 1]; });
    eq(got, printed[sc], 'solo: Company failure adjustment, ' + sc);
    eq(t.rows.length, 1, 'solo scoring shows only the row for ' + sc);
  });
  ok(!!score, 'solo scoring table is there');

  // The Button drops out of every tie-break list in a solo game.
  var buttonTies = 0;
  E.stops(firmsSolo).forEach(function (s) {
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

  // Controls: only what the scenario leaves open is offered.
  eq(keys(set('1710')), ['players', 'scenario', 'difficulty', 'gg', 'china'], '1710 offers no Deregulation control');
  eq(keys(set('long')), ['players', 'scenario', 'difficulty', 'dereg', 'gg', 'china'], 'Long 1710 offers all of them');
  eq(keys(set('1813')), ['players', 'scenario', 'difficulty'], '1813 fixes all three');
  eq(E.settingsModel({ settings: set('1758') }).filter(function (x) { return x.key === 'dereg'; })[0].options.map(function (o) { return o.value; }), ['possible', 'on'], '1758 offers two states of Deregulation');
  eq(E.view('setup', { settings: set('1813') }).nodes.filter(function (n) { return n.kind === 'setting'; }).map(function (n) { return n.key; }), ['players', 'scenario', 'difficulty'], 'setup shows only open choices, 1813');
  eq(E.view('setup', { settings: set('1758') }).nodes.filter(function (n) { return n.kind === 'setting'; }).map(function (n) { return n.key; }), ['players', 'scenario', 'difficulty', 'dereg'], 'setup shows only open choices, 1758');

  // Laws passed at setup, from the scenario cards.
  var passed = { '1710': ['Royal Protection'], long: ['Royal Protection'], '1758': ['Calico Acts'], '1813': ['Military Oversight', 'Calico Acts', 'Deregulation'] };
  Object.keys(passed).forEach(function (sc) {
    var t = stepOf('setup', 'What this scenario sets', { settings: set(sc) }).list.join(' ');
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
eq(E.countSuccesses([1, 2, 3, 4, 5, 6]), 2, 'a 1 or 2 is a success');

eq(E.sequence(E.defaultSettings()), ['london', 'family', 'hiring', 'chairman', 'trade', 'shipping', 'military', 'bombay', 'madras', 'bengal', 'bonuses', 'revenue', 'events', 'parliament', 'upkeep'], 'the plain turn');
eq(E.sequence({ dereg: 'on', gg: true, china: true, difficulty: 'normal' }), ['london', 'family', 'firms', 'hiring', 'chairman', 'governor-general', 'shipping', 'military', 'bombay', 'madras', 'bengal', 'china', 'bonuses', 'revenue', 'events', 'parliament', 'upkeep'], 'the turn with everything switched on');
eq(E.sequence({ dereg: 'possible' })[0], 'deregulate', 'the deregulation vote opens the turn when it can be called');
eq(E.neighbours('upkeep', {}).next.id, 'london', 'after Upkeep the turn starts again');
eq(E.neighbours('setup', { settings: POSSIBLE }).next.id, 'deregulate', 'setup leads into the first stop of the turn');
eq(E.resolveStop('trade', { gg: true, dereg: 'off', china: false, difficulty: 'normal' }), 'governor-general', 'a hidden stop falls back');
eq(E.view('nonsense', {}).id, 'turn', 'an unknown stop falls back to the overview');
eq(E.view('bombay', ctx('lion', { 'gov-bombay': 'crown' }, GG)).nodes.filter(function (n) { return n.kind === 'branch' && n.id === 'gov-bombay'; }).length, 0, 'no Governors once there is a Governor General');
eq(E.normalize({ climate: 'dragon', settings: { difficulty: 'silly', gg: 'yes' } }), { climate: 'lion', settings: E.defaultSettings(), choices: {} }, 'bad state is replaced by defaults');

// ---------------------------------------------------------------- 3b. state

(function () {
  var s0 = S.initial();
  eq(s0.stop, 'turn', 'a fresh page opens on the overview');
  eq(s0.climate, 'lion', 'a fresh page starts as Lion');
  var s1 = S.reduce(s0, { type: 'go', id: 'chairman' });
  eq([s1.stop, s1.lastTurn, s0.stop], ['chairman', 'chairman', 'turn'], 'go moves, bookmarks, and does not mutate');
  eq(S.reduce(s1, { type: 'go', id: 'favors' }).lastTurn, 'chairman', 'a reference page keeps the bookmark in the turn');
  eq(S.model(S.reduce(s1, { type: 'go', id: 'favors' })).tools.back, { id: 'chairman', title: 'Chairman' }, 'and offers the way back');
  eq(S.reduce(s1, { type: 'branch', id: 'chairman', val: 'crown' }).choices, { chairman: 'crown' }, 'an answer is kept');
  eq(S.reduce(s1, { type: 'branch', id: 'chairman', val: 'pirate' }).choices, {}, 'a bad answer is ignored');
  eq(S.reduce(s1, { type: 'branch', id: 'nope', val: 'crown' }).choices, {}, 'an unknown question is ignored');
  eq(S.reduce(s1, { type: 'climate', id: 'dragon' }).climate, 'lion', 'an unknown climate is ignored');
  var onTrade = S.reduce(s0, { type: 'go', id: 'trade' });
  eq(S.reduce(onTrade, { type: 'toggle', key: 'gg' }).stop, 'governor-general', 'passing the Governor General law moves you off the Director of Trade');
  eq(S.reduce(S.reduce(onTrade, { type: 'toggle', key: 'gg' }), { type: 'toggle', key: 'gg' }).stop, 'trade', 'and back');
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
  var passed58 = S.reduce(S.reduce(S.reduce(s0, { type: 'set', key: 'scenario', val: '1758' }), { type: 'set', key: 'dereg', val: 'on' }), { type: 'toggle', key: 'china' });
  eq(S.reduce(passed58, { type: 'set', key: 'scenario', val: '1758' }).settings, passed58.settings, 'choosing the same scenario again changes nothing');
  eq(S.reduce(S.reduce(s0, { type: 'go', id: 'trade' }), { type: 'set', key: 'scenario', val: '1813' }).stop, 'governor-general', 'a scenario change keeps you on a real stop');
  // State saved before scenarios existed.
  eq(S.initial({ settings: { dereg: 'possible' } }).settings.scenario, 'long', 'old saved state with a vote in sight becomes Long 1710');
  eq([S.initial({ settings: { dereg: 'on', gg: false } }).settings.scenario, S.initial({ settings: { dereg: 'on', gg: false } }).settings.dereg], ['long', 'on'], 'old saved state under Deregulation keeps it');
  eq(S.initial({ settings: { dereg: 'off', china: true } }).settings, Object.assign({}, S.initial().settings, { china: true }), 'old saved state without Deregulation is 1710');
  eq(S.reduce(s0, { type: 'set', key: 'players', val: 'three' }).settings.players, 'two', 'a bad player count is ignored');
  eq(S.model(S.reduce(S.reduce(s0, { type: 'set', key: 'players', val: 'solo' }), { type: 'go', id: 'setup' })).view.title, 'Setup for solo play', 'the page follows the player count');

  var fixed = [0.0, 0.2, 0.4, 0.6, 0.8, 0.99], i = 0;
  var rolled = S.reduce(S.reduce(s0, { type: 'shift-standing', val: 2 }), { type: 'shift-roll' }, function () { return fixed[i++ % 6]; });
  eq(rolled.shift.dice, [1, 2, 3, 4, 5, 6], 'the dice come from the generator passed in');
  eq(rolled.shift.successes, 2, 'and are counted');
  var applied = S.reduce(rolled, { type: 'shift-apply' });
  // Lion, Standing 2, 2 successes, 4 failures: right once (2 >= 2), not twice (2 > 2), no left (4 <= 2).
  eq([applied.climate, applied.shift.applied, applied.shift.successes, applied.shift.standing], ['bear', 'bear', null, 2], 'applying 2 successes against Standing 2 moves Lion to Bear and keeps the Standing');
  var big = S.reduce(S.reduce(S.reduce(s0, { type: 'shift-standing', val: 1 }), { type: 'shift-successes', val: 4 }), { type: 'shift-apply' });
  eq([big.climate, big.shift.applied, big.shift.successes], ['peacock', 'peacock', null], 'applying a shift moves the climate and clears the roll');
  eq(S.model(big).tools.shift.result, null, 'so the tool does not shift a second time from the new climate');
  eq(S.reduce(s0, { type: 'shift-apply' }).climate, 'lion', 'nothing to apply without a roll');

  var law = S.reduce(s0, { type: 'law', id: 'calico-acts' });
  eq(S.reduce(law, { type: 'law-answer', val: 'yes' }).law, { id: 'calico-acts', answer: true }, 'a law and its answer');
  eq(S.reduce(law, { type: 'law', id: 'calico-acts' }).law.id, null, 'choosing the same law again clears it');
  eq(S.reduce(S.reduce(law, { type: 'law-answer', val: 'yes' }), { type: 'law', id: 'ship-subsidy' }).law, { id: 'ship-subsidy', answer: null }, 'a new law forgets the old answer');

  var full = S.reduce(S.reduce(S.reduce(s1, { type: 'branch', id: 'chairman', val: 'crown' }), { type: 'set', key: 'scenario', val: '1758' }), { type: 'set', key: 'dereg', val: 'on' });
  eq(S.initial(JSON.parse(JSON.stringify(S.persistable(full)))), full, 'what is saved comes back the same');
  eq(S.initial({ stop: 'firms', choices: { chairman: 'crown', x: 'y', gg: 'nobody' }, climate: 7, settings: null, shift: 'no' }),
    Object.assign(S.initial(), { stop: 'family', lastTurn: 'family', choices: { chairman: 'crown' } }), 'damaged saved state is repaired');
  eq(S.reduce(full, { type: 'reset' }).choices, {}, 'reset forgets the answers');
  eq(S.reduce(full, { type: 'reset' }).settings.dereg, 'on', 'but not the settings');
  eq(S.reduce(full, { type: 'nonsense' }), full, 'an unknown action changes nothing');
  eq(S.reduce(full, null), full, 'nor does no action at all');

  // A long seeded random walk through every kind of action; each state must draw cleanly.
  var seed = 20261229;
  function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
  function any(list) { return list[Math.floor(rnd() * list.length)]; }
  var stopsAll = R.STOPS.map(function (x) { return x.id; }).concat(['', 'main', 'constructor', '__proto__']);
  var br = E.branches(), brIds = Object.keys(br);
  var st = S.initial(), walkBad = 0;
  for (var k = 0; k < 4000; k++) {
    var b = any(brIds);
    var action = any([
      { type: 'go', id: any(stopsAll) },
      { type: 'climate', id: any(CL) },
      { type: 'branch', id: b, val: any(br[b]) },
      { type: 'toggle', key: any(['gg', 'china']) },
      { type: 'set', key: 'dereg', val: any(['off', 'possible', 'on']) },
      { type: 'set', key: 'difficulty', val: any(['easy', 'normal', 'hard', 'expert']) },
      { type: 'set', key: 'players', val: any(['solo', 'two', 'both']) },
      { type: 'set', key: 'scenario', val: any(['1710', 'long', '1758', '1813', '1900']) },
      { type: 'shift-standing', val: Math.floor(rnd() * 8) },
      { type: 'shift-successes', val: Math.floor(rnd() * 7) },
      { type: 'shift-roll' }, { type: 'shift-apply' },
      { type: 'law', id: any(R.LAWS).id }, { type: 'law-answer', val: any(['yes', 'no']) },
      { type: 'reset' }
    ]);
    st = S.reduce(st, action, rnd);
    var m = S.model(st);
    if (m.view.id !== st.stop) walkBad++;
    if (E.stops(st.settings).every(function (x) { return x.id !== st.stop; })) walkBad++;
    if (V) {
      var page = V.climateBarHTML(st.climate) + V.ribbonHTML(m.ribbon, m.view.id, m.sequence) +
        V.panelHTML(m.settings, { answered: m.answered }) + V.stopHTML(m.view, m.tools);
      if (/undefined|null|NaN|\[object/.test(page)) { walkBad++; if (walkBad < 3) failures.push('walk: bad page after ' + JSON.stringify(action)); }
    }
  }
  ok(walkBad === 0, 'random walk: ' + walkBad + ' bad states in 4000 actions');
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
var answerSets = [{}];
var optionIds = {};
Object.keys(branchOptions).forEach(function (b) { branchOptions[b].forEach(function (o) { optionIds[o] = true; }); });
Object.keys(optionIds).forEach(function (o) {
  var set = {};
  Object.keys(branchOptions).forEach(function (b) { if (branchOptions[b].indexOf(o) >= 0) set[b] = o; });
  answerSets.push(set);
});

var views = 0, bad = 0;
function badText(s) { return typeof s !== 'string' || /undefined|null|NaN|\[object|byPlayers|bySetting/.test(s); }
// Wording that belongs to one kind of game must never show in the other.
var TWO_ONLY = /Button|two of you|each of you|both of you|you both|other player|three famil|two-player/i;
var SOLO_ONLY = /soloist|solo game|Final Scoring, solo|Writers left idle|you alone/i;
function wrongMode(text, st) { return (st.players === 'solo' ? TWO_ONLY : SOLO_ONLY).test(text); }
settingsGrid.forEach(function (st) {
  answerSets.forEach(function (ch) {
    CL.forEach(function (cl) {
      var c = { climate: cl, settings: st, choices: ch };
      E.stops(st).forEach(function (s) {
        var v = E.view(s.id, c);
        views++;
        var text = E.toText(v);
        if (badText(text)) { bad++; if (bad < 4) failures.push('sweep: bad text in ' + s.id + ' ' + JSON.stringify(c)); }
        // The setup stop carries the Solo / Two players selector itself, whose help names both.
        var body = s.id === 'setup' ? E.toText({ title: v.title, eyebrow: '', intro: v.intro, nodes: v.nodes.filter(function (n) { return n.kind !== 'setting'; }) }) : text;
        if (wrongMode(body, st)) {
          bad++;
          if (bad < 6) failures.push('sweep: ' + (st.players === 'solo' ? 'two-player' : 'solo') + ' wording in ' + s.id + ' (' + cl + '): ' + body.match(st.players === 'solo' ? TWO_ONLY : SOLO_ONLY)[0]);
        }
        flat(v.nodes).forEach(function (n) {
          if (n.kind !== 'step') return;
          n.favors.forEach(function (f) {
            if (!f.text) { bad++; if (bad < 4) failures.push('sweep: favor with no text in ' + s.id + ' / ' + n.title + ' (' + cl + ')'); }
          });
          if (n.varies && n.alts.length !== 5) { bad++; failures.push('sweep: ' + s.id + ' / ' + n.title + ' lacks five climate variants'); }
        });
        if (V) {
          var html = V.stopHTML(v, {
            turn: E.turnMap(c),
            shift: E.shiftModel({ standing: 3, successes: 2, dice: [1, 2, 3, 4, 5, 6] }, cl),
            laws: E.lawsModel({ id: 'calico-acts', answer: null }, cl)
          });
          if (badText(html)) { bad++; if (bad < 4) failures.push('sweep: bad html in ' + s.id + ' ' + JSON.stringify(c)); }
          var open = (html.match(/<(div|section|ol|ul|li|p|button|details|summary|h1|h2|h3|span|a|table|tr|td|th|thead|tbody|figure|figcaption|aside|svg|g|header|footer|nav|fieldset|legend|strong|em)\b/g) || []).length;
          var close = (html.match(/<\/(div|section|ol|ul|li|p|button|details|summary|h1|h2|h3|span|a|table|tr|td|th|thead|tbody|figure|figcaption|aside|svg|g|header|footer|nav|fieldset|legend|strong|em)>/g) || []).length;
          if (open !== close) { bad++; if (bad < 4) failures.push('sweep: unbalanced tags in ' + s.id + ' (' + open + ' open, ' + close + ' close)'); }
        }
      });
      if (V) {
        var rib = V.ribbonHTML(E.ribbon(c), 'chairman', E.sequence(st));
        var bar = V.climateBarHTML(cl);
        if (badText(rib) || badText(bar)) { bad++; failures.push('sweep: bad ribbon or climate bar'); }
      }
    });
  });
});
ok(bad === 0, 'sweep found ' + bad + ' problems');
if (V) {
  R.LAWS.forEach(function (l) {
    [null, true, false].forEach(function (a) {
      CL.forEach(function (cl) {
        ok(!badText(V.lawsToolHTML(E.lawsModel({ id: l.id, answer: a }, cl))), 'law panel renders: ' + l.id);
      });
    });
  });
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
  console.log('      ' + views + ' views built across ' + settingsGrid.length + ' settings x ' + answerSets.length + ' answer sets x 5 climates' +
    (V ? ', each rendered to HTML' : ' (render.js not present yet: HTML not checked)'));
}
process.exit(0);

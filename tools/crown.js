#!/usr/bin/env node
/*
 * Command-line view of the same rules the page shows. No browser needed.
 *
 *   node tools/crown.js stops [options]
 *   node tools/crown.js show <stop> [options]      what happens at one stop
 *   node tools/crown.js turn [options]             every stop of the turn, in order
 *   node tools/crown.js questions                  every question the guide asks, and its answers
 *   node tools/crown.js paths <stop> [options]     every way the questions on one page can be answered
 *                                                  (--answer pins one; --text prints each page in full)
 *   node tools/crown.js shift <standing> [successes] [--climate lion]
 *   node tools/crown.js vote "<law name>" [--climate lion] [--yes | --no]
 *
 * Options
 *   --climate bull|stag|lion|bear|peacock   (default lion)
 *   --crown a,b,c     questions answered "the Crown"   (use "all" for every office)
 *   --you a,b,c       questions answered "human"       (use "all")
 *   --answer id=opt   any other answer, e.g. --answer court=nobody --answer fam-1=writer --answer law=calico-acts
 *   --solo            a solo game (the default is two players)
 *   --multi           a game for three or more players, which has no Crown
 *   --players <n>     solo, two or multi
 *   --scenario 1710|long|1758|1813     (the default is 1710; 1813 has Deregulation, the Governor General and China)
 *   --dereg off|possible|on    --gg    --china    --difficulty easy|normal|hard|expert
 *   --json            print the view as JSON instead of text
 */
'use strict';

var path = require('path');
var R = require(path.join('..', 'js', 'rules.js'));
var E = require(path.join('..', 'js', 'engine.js'));

var args = process.argv.slice(2);
var cmd = args.shift();
var pos = [];
var o = { climate: 'lion', choices: {}, settings: {}, json: false, answer: null };

function branchIds() { return E.branches(); }
function answerMany(list, value) {
  var ids = branchIds();
  var keys = list === 'all' ? Object.keys(ids) : list.split(',');
  keys.forEach(function (k) {
    if (!ids[k]) fail('Unknown question "' + k + '". Questions: ' + Object.keys(ids).join(', '));
    if (ids[k].indexOf(value) >= 0) o.choices[k] = value;
  });
}
function fail(msg) { console.error(msg); process.exit(2); }

while (args.length) {
  var a = args.shift();
  if (a === '--climate') o.climate = args.shift();
  else if (a === '--crown') answerMany(args.shift(), 'crown');
  else if (a === '--you') answerMany(args.shift(), 'you');
  else if (a === '--answer') {
    var kv = String(args.shift()).split('='), known = branchIds()[kv[0]];
    if (!known) fail('Unknown question "' + kv[0] + '". Try: node tools/crown.js questions');
    if (known.indexOf(kv[1]) < 0) fail('"' + kv[0] + '" takes one of: ' + known.join(', '));
    o.choices[kv[0]] = kv[1];
  }
  else if (a === '--dereg') o.settings.dereg = args.shift();
  else if (a === '--difficulty') o.settings.difficulty = args.shift();
  else if (a === '--solo') o.settings.players = 'solo';
  else if (a === '--multi') o.settings.players = 'multi';
  else if (a === '--players') {
    var p = args.shift();
    if (['solo', 'two', 'multi'].indexOf(p) < 0) fail('--players takes one of: solo, two, multi');
    o.settings.players = p;
  }
  else if (a === '--scenario') o.settings.scenario = args.shift();
  else if (a === '--text') o.text = true;
  else if (a === '--gg') o.settings.gg = true;
  else if (a === '--china') o.settings.china = true;
  else if (a === '--json') o.json = true;
  else if (a === '--yes') o.answer = true;
  else if (a === '--no') o.answer = false;
  else if (a.indexOf('--') === 0) fail('Unknown option ' + a);
  else pos.push(a);
}
if (E.CLIMATE_IDS.indexOf(o.climate) < 0) fail('Unknown climate "' + o.climate + '". Use one of: ' + E.CLIMATE_IDS.join(', '));
var ctx = E.normalize({ climate: o.climate, choices: o.choices, settings: o.settings });

function show(id) {
  var v = E.view(id, ctx);
  console.log(o.json ? JSON.stringify(v, null, 2) : E.toText(v));
}

// The ids of the questions written into the pages of one kind of game, whatever the scenario.
function askedIn(settings) {
  var ids = {};
  ['1710', '1813'].forEach(function (sc) {
    [false, true].forEach(function (gg) {
      E.rulesFor(Object.assign({}, settings, { scenario: sc, gg: gg })).stops.forEach(function (s) {
        (function walk(nodes) {
          nodes.forEach(function (n) {
            if (n.t !== 'branch') return;
            ids[n.id] = true;
            n.options.forEach(function (x) { walk(x.nodes); });
          });
        })(s.nodes);
      });
    });
  });
  return ids;
}

if (cmd === 'stops') {
  E.ribbon(ctx).forEach(function (g) {
    if (!g.items.length) return;
    console.log(g.title);
    g.items.forEach(function (s) {
      console.log('  ' + (s.id + '                    ').slice(0, 18) + (s.numeral ? (s.numeral + '    ').slice(0, 5) : '     ') + s.title);
    });
  });
} else if (cmd === 'show') {
  if (!pos[0]) fail('Which stop? Try: node tools/crown.js stops');
  if (!R.STOPS.some(function (s) { return s.id === pos[0]; })) fail('Unknown stop "' + pos[0] + '". Try: node tools/crown.js stops');
  show(pos[0]);
} else if (cmd === 'paths') {
  if (!pos[0]) fail('Which stop? Try: node tools/crown.js stops');
  if (!R.STOPS.some(function (s) { return s.id === pos[0]; })) fail('Unknown stop "' + pos[0] + '". Try: node tools/crown.js stops');
  var pinned = Object.keys(ctx.choices || {}), found = [];
  var total = E.everyPath(pos[0], ctx, function (v, ch) {
    var line = Object.keys(ch).filter(function (k) { return pinned.indexOf(k) < 0; }).map(function (k) { return k + '=' + ch[k]; }).join(' ');
    found.push(o.text ? '--- ' + (line || '(nothing to ask)') + '\n' + E.toText(v) + '\n' : line || '(nothing to ask)');
  });
  if (o.json) console.log(JSON.stringify({ stop: pos[0], paths: total }));
  else { found.forEach(function (l) { console.log(l); }); console.log(total + (total === 1 ? ' path' : ' paths') + ' through ' + pos[0]); }
} else if (cmd === 'questions') {
  // Only the questions this kind of game asks: the Crown's are not asked of three or more players, nor theirs of it.
  var all = E.branchMeta(), meta = {};
  var here = askedIn(ctx.settings), there = askedIn(Object.assign({}, ctx.settings, { players: E.crownPlays(ctx.settings) ? 'multi' : 'two' }));
  Object.keys(all).forEach(function (id) {
    if (E.crownPlays(ctx.settings) ? (there[id] && !here[id]) : !here[id]) return;
    meta[id] = E.crownPlays(ctx.settings) ? all[id] : Object.assign({}, all[id], { options: all[id].options.filter(function (x) { return x !== 'crown'; }) });
  });
  if (o.json) console.log(JSON.stringify(meta, null, 2));
  else Object.keys(meta).forEach(function (id) {
    console.log((id + '                ').slice(0, 16) + (meta[id].turn ? 'each turn   ' : 'remembered  ') + (meta[id].stops.join(',') + '                         ').slice(0, 25) + meta[id].options.join(' | '));
  });
} else if (cmd === 'turn') {
  E.sequence(ctx.settings).forEach(function (id, i) {
    if (i) console.log('\n' + new Array(72).join('-') + '\n');
    show(id);
  });
} else if (cmd === 'shift') {
  if (pos.length < 1) fail('Usage: shift <standing 0-7> [successes 0-6] [--climate lion]');
  var fx = E.shiftFixed(ctx.climate, Number(pos[0]));
  var settled = fx ? 'At Standing ' + fx.standing + ' a ' + E.climateName(fx.start) + ' climate ' + (fx.changed ? 'becomes ' : 'stays at ') + E.climateName(fx.end) + ' whatever is rolled: no roll is needed.' : '';
  if (pos.length < 2) {
    if (!fx) fail('At Standing ' + pos[0] + ' a ' + E.climateName(ctx.climate) + ' climate depends on the roll: give the successes too.');
    console.log(o.json ? JSON.stringify(fx, null, 2) : settled);
    process.exit(0);
  }
  var r = E.climateShift(ctx.climate, Number(pos[0]), Number(pos[1]));
  r.fixed = !!fx;
  if (o.json) { console.log(JSON.stringify(r, null, 2)); }
  else {
    console.log('Climate ' + E.climateName(r.start) + ', Standing ' + r.standing + ', ' + r.successes + ' successes, ' + r.failures + ' failures');
    r.moves.forEach(function (m) {
      console.log('  ' + (m.met ? (m.moved ? 'shift ' + m.dir + ' to ' + E.climateName(m.to) : 'shift ' + m.dir + ': not able') : 'no shift') + '   (' + m.test + ')');
    });
    console.log('New climate: ' + E.climateName(r.end) + (r.changed ? '' : ' (unchanged)'));
    if (fx) console.log(settled);
  }
} else if (cmd === 'vote') {
  var law = E.findLaw(pos.join(' '));
  if (!law) fail('Unknown law "' + pos.join(' ') + '". Laws: ' + R.LAWS.map(function (l) { return l.name; }).join(', '));
  var v = E.lawVerdict(law, ctx.climate, o.answer, ctx.choices);
  if (o.json) { console.log(JSON.stringify(v, null, 2)); }
  else if (v.kind === 'special') console.log(law.name + ': ' + v.text);
  else if (v.kind === 'climate') console.log(law.name + ' (' + E.climateName(ctx.climate) + '): the Crown votes ' + v.vote.toUpperCase() + '.  For in: ' + v.forIn.join(', ') + '.');
  else if (v.vote) console.log(law.name + ': ' + v.question + ' ' + (v.answer ? 'Yes' : 'No') + ' -> the Crown votes ' + v.vote.toUpperCase() + '.');
  else console.log(law.name + ': ' + v.question + '  Yes -> ' + v.ifYes.toUpperCase() + ', No -> ' + v.ifNo.toUpperCase() + '.  (pass --yes or --no' + (law.holder ? ', or --crown ' + law.holder + ' / --you ' + law.holder : '') + ')');
  if (law.note && !o.json) console.log('  ' + law.note);
} else {
  console.log(require('fs').readFileSync(__filename, 'utf8').split('*/')[0].replace(/^#!.*\n\/\*\n?/, '').replace(/^ \* ?/gm, ''));
  process.exit(cmd ? 2 : 0);
}

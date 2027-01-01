/*
 * Pure HTML builders: a view from engine.js goes in, a string comes out.
 * No DOM access, so the checks can render every stop under Node.
 *
 * Controls carry data-act / data-arg / data-val; app.js listens for them.
 * data-fid is a stable id used to put keyboard focus back after a re-render.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./rules.js'));
  else root.CrownRender = factory(root.CrownRules);
})(typeof self !== 'undefined' ? self : this, function (R) {
  'use strict';

  var CLIMATES = R.CLIMATES;

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // A roll result, drawn as the two die faces that give it: green succeeds, amber fails, red fails badly.
  var PIPS = {
    1: [[8, 8]],
    2: [[4.4, 4.4], [11.6, 11.6]],
    3: [[4.4, 4.4], [8, 8], [11.6, 11.6]],
    4: [[4.4, 4.4], [11.6, 4.4], [4.4, 11.6], [11.6, 11.6]],
    5: [[4.4, 4.4], [11.6, 4.4], [8, 8], [4.4, 11.6], [11.6, 11.6]],
    6: [[4.4, 4.4], [4.4, 8], [4.4, 11.6], [11.6, 4.4], [11.6, 8], [11.6, 11.6]]
  };
  function dieFace(n) {
    return '<svg class="roll__die" viewBox="0 0 16 16" aria-hidden="true"><rect class="roll__face" x="0.5" y="0.5" width="15" height="15" rx="3.2"/>' +
      PIPS[n].map(function (p) { return '<circle class="roll__pip" cx="' + p[0] + '" cy="' + p[1] + '" r="1.5"/>'; }).join('') + '</svg>';
  }
  var ROLLS = {
    '1-2': { cls: 'ok', faces: [1, 2], label: '1 or 2', more: '' },
    '3-4': { cls: 'warn', faces: [3, 4], label: '3 or 4', more: '' },
    '5-6': { cls: 'crit', faces: [5, 6], label: '5 or 6', more: '' },
    '5+': { cls: 'crit', faces: [5, 6], label: '5 or more', more: '<span class="roll__more" aria-hidden="true">+</span>' }
  };
  function rollHTML(key) {
    var r = ROLLS[key];
    return '<span class="roll roll--' + r.cls + '" role="img" aria-label="' + r.label + '">' + r.faces.map(dieFace).join('') + r.more + '</span>';
  }

  // Escapes, then turns *bold* into <strong> and {1-2} into dice.
  // *bold*, a roll such as {1-2}, and [words](https://...) for a link out of the page.
  function fmt(s) {
    return esc(s).replace(/\*([^*]+)\*/g, '<strong>$1</strong>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
      .replace(/\{(1-2|3-4|5-6|5\+)\}/g, function (all, key) { return rollHTML(key); });
  }
  // The words on a button. A roll such as {1-2} is drawn as dice; nothing else is interpreted.
  function labelHTML(s) {
    return esc(s).replace(/\{(1-2|3-4|5-6|5\+)\}/g, function (all, key) { return rollHTML(key); });
  }
  function climateName(id) {
    for (var i = 0; i < CLIMATES.length; i++) if (CLIMATES[i].id === id) return CLIMATES[i].name;
    return id;
  }
  function hept(climate, extra) {
    return '<span class="hept' + (extra ? ' ' + extra : '') + '"' + (climate ? ' data-c="' + esc(climate) + '"' : '') + ' aria-hidden="true"></span>';
  }
  var CUBE = '<svg class="cube" viewBox="0 0 16 16" aria-hidden="true">' +
    '<path class="cube__body" d="M8 1.2 14.6 4.6v6.8L8 14.8 1.4 11.4V4.6z"/>' +
    '<path class="cube__edge" d="M1.4 4.6 8 8l6.6-3.4M8 8v6.8"/></svg>';

  // Anything the difficulty changes wears that difficulty's badge and colour.
  var DIFF = { easy: 'Easy', normal: 'Normal', hard: 'Hard', expert: 'Expert' };
  function diffBadge(d) {
    return DIFF[d] ? '<span class="diff diff--' + d + '">' + DIFF[d] + '</span> ' : '';
  }
  function diffClass(d) {
    return DIFF[d] ? ' is-diff is-diff--' + d : '';
  }

  // ------------------------------------------------------------ climate bar

  function climateBarHTML(current) {
    var h = '<div class="climate" role="group" aria-label="Crown climate">';
    h += '<span class="climate__label">Climate</span>';
    h += '<span class="climate__opts">';
    CLIMATES.forEach(function (c) {
      var on = c.id === current;
      h += '<button type="button" class="clim' + (on ? ' is-on' : '') + '" aria-pressed="' + on + '"' +
        ' data-c="' + c.id + '" data-act="climate" data-arg="' + c.id + '" data-fid="climate:' + c.id + '">' +
        hept(c.id) + '<span class="clim__name">' + esc(c.name) + '</span></button>';
    });
    h += '</span></div>';
    return h;
  }

  // ------------------------------------------------------------ ribbon (navigation)

  var HOLDER = { crown: 'Crown', you: 'Human', vacant: 'Vacant' };

  function ribbonHTML(ribbon, currentId, sequence) {
    var at = sequence.indexOf(currentId);
    var h = '';
    ribbon.forEach(function (g) {
      if (!g.items.length) return;
      h += '<div class="rib__group rib__group--' + g.id + '"><h2 class="rib__head">' + esc(g.title) + '</h2><ol class="rib__list">';
      var opsOpen = false;
      g.items.forEach(function (s) {
        var isOps = s.group === 'ops';
        if (isOps && !opsOpen) {
          h += '<li class="rib__ops"><span class="rib__opshead"><span class="rib__mark">IV</span><span class="rib__title">Company Operation</span></span><ol class="rib__list rib__list--ops">';
          opsOpen = true;
        }
        if (!isOps && opsOpen) { h += '</ol></li>'; opsOpen = false; }
        var i = sequence.indexOf(s.id);
        var cls = 'rib__stop' + (s.id === currentId ? ' is-current' : '') + (at >= 0 && i >= 0 && i < at ? ' is-done' : '');
        h += '<li><a class="' + cls + '" href="#' + s.id + '" data-act="go" data-arg="' + s.id + '" data-fid="rib:' + s.id + '"' +
          (s.id === currentId ? ' aria-current="step"' : '') + '>' +
          '<span class="rib__mark">' + esc(isOps ? '' : (s.numeral || s.mark || '')) + '</span>' +
          '<span class="rib__title">' + esc(s.short) + '</span>' +
          (s.holder && HOLDER[s.holder] ? '<span class="rib__tag rib__tag--' + s.holder + '">' + HOLDER[s.holder] + '</span>' : '') +
          '</a></li>';
      });
      if (opsOpen) h += '</ol></li>';
      h += '</ol></div>';
    });
    return h;
  }

  // ------------------------------------------------------------ favors

  var CLIM_NOTE = { price: 'price dictated by climate', offer: 'availability dictated by climate' };

  function favorHTML(f) {
    var h = '<li class="favor favor--' + f.kind + (f.must ? ' favor--must' : '') + diffClass(f.diff) + '">';
    h += '<span class="chip chip--' + f.kind + '">' + esc(f.label) + (f.kind === 'free' ? '' : CUBE) + '</span>';
    h += '<span class="favor__text">';
    h += diffBadge(f.diff);
    if (f.must) h += '<span class="must">Must</span> ';
    h += fmt(f.text);
    if (f.x) h += ' <span class="favor__x">' + fmt(f.x) + '</span>';
    if (f.note) h += ' <span class="favor__x">' + fmt(f.note) + '</span>';
    if (CLIM_NOTE[f.clim]) h += ' <em class="favor__clim">(' + CLIM_NOTE[f.clim] + ')</em>';
    h += '</span></li>';
    return h;
  }

  // Favors sit beside the step they belong to, in a column of their own.
  function favorsHTML(list, title) {
    if (!list.length) return '';
    return '<aside class="favors" aria-label="Favors: ' + esc(title) + '"><h3 class="favors__head">Favors</h3><ul class="favors__list">' +
      list.map(favorHTML).join('') + '</ul></aside>';
  }

  // ------------------------------------------------------------ nodes

  var WHO = { crown: 'The Crown', you: 'You', table: 'As usual' };

  function mark(n, kind) {
    if (kind === 'q') return '<div class="node__mark node__mark--q" aria-hidden="true">?</div>';
    if (kind === 'dot') return '<div class="node__mark node__mark--dot" aria-hidden="true"></div>';
    return '<div class="node__mark" aria-hidden="true">' + (n.num || '') + '</div>';
  }

  function whoLine(n, view) {
    if (view.crown === false) return '';
    if (n.who === 'crown') {
      return '<p class="card__who">' + hept(view.climate, 'hept--sm') + '<span>The Crown</span>' +
        (n.sig ? '<span class="card__clim">as ' + esc(view.climateName) + '</span>' : '') + '</p>';
    }
    return '<p class="card__who">' + WHO[n.who] + '</p>';
  }

  // Things to do, one to a line: numbered when the order matters, bulleted when it does not.
  function linesHTML(lines, ordered) {
    if (!lines.length) return '';
    var tagName = ordered ? 'ol' : 'ul';
    return '<' + tagName + ' class="acts' + (ordered ? ' acts--num' : '') + '">' + lines.map(function (l) {
      return '<li' + (l.diff ? ' class="' + diffClass(l.diff).slice(1) + '"' : '') + '><span class="acts__text">' + diffBadge(l.diff) + fmt(l.text) + '</span></li>';
    }).join('') + '</' + tagName + '>';
  }

  function stepHTML(n, view) {
    var h = '<section class="node step step--' + n.who + diffClass(n.diff) + '" data-nid="' + esc(n.nid) + '"' + (n.sig ? ' data-sig="' + esc(n.sig) + '"' : '') + '>';
    h += mark(n);
    h += '<div class="card">';
    h += whoLine(n, view);
    h += '<h2 class="card__title">' + diffBadge(n.diff) + esc(n.title) + '</h2>';
    if (n.text) h += '<p class="card__text">' + fmt(n.text) + '</p>';
    if (n.callout) h += '<p class="callout">' + fmt(n.callout) + '</p>';
    h += linesHTML(n.steps, true);
    h += linesHTML(n.list, false);
    if (n.ladder) {
      h += '<div class="ladder">';
      if (n.ladder.lead) h += '<p class="ladder__lead">' + esc(n.ladder.lead) + '</p>';
      h += '<ol class="ladder__rungs">' + n.ladder.rungs.map(function (r) { return '<li>' + fmt(r) + '</li>'; }).join('') + '</ol>';
      if (n.ladder.end) h += '<p class="ladder__end">' + fmt(n.ladder.end) + '</p>';
      h += '</div>';
    }
    if (n.table) {
      h += (n.table.grid ? '<div class="mini-wrap">' : '') +
        '<table class="mini' + (n.table.grid ? ' mini--grid' : '') + '"><thead><tr>' +
        n.table.head.map(function (c) { return '<th scope="col">' + esc(c) + '</th>'; }).join('') + '</tr></thead><tbody>' +
        n.table.rows.map(function (r) {
          return '<tr>' + r.map(function (c, i) {
            if (n.table.grid && i === 0) return '<th scope="row">' + esc(c) + '</th>';
            return c === '' ? '<td class="is-void"></td>' : '<td>' + esc(c) + '</td>';
          }).join('') + '</tr>';
        }).join('') + '</tbody></table>' + (n.table.grid ? '</div>' : '');
    }
    if (n.ties.length) {
      h += '<ul class="ties">' + n.ties.map(function (t) {
        return '<li><a href="#ai-card" data-act="go" data-arg="ai-card" data-fid="tie:' + esc(n.nid) + ':' + t.id + '">' + esc(t.text) + '</a></li>';
      }).join('') + '</ul>';
    }
    n.notes.forEach(function (s) { h += '<p class="note' + diffClass(s.diff) + '">' + diffBadge(s.diff) + fmt(s.text) + '</p>'; });
    if (n.silent) h += '<p class="silent"><span class="silent__tag">Not in the Handbook</span> ' + fmt(n.silent) + '</p>';
    if (n.link) {
      h += '<p class="card__go"><a class="btn btn--primary" href="#' + esc(n.link.to) + '" data-act="go" data-arg="' + esc(n.link.to) +
        '" data-fid="link:' + esc(n.nid) + '">' + esc(n.link.label) + '</a></p>';
    }
    h += '</div>' + favorsHTML(n.favors, n.title) + '</section>';
    return h;
  }

  function segHTML(options, act, arg, labelId, fidBase) {
    var h = '<div class="seg" role="group" aria-labelledby="' + labelId + '">';
    options.forEach(function (o) {
      var val = o.id !== undefined ? o.id : o.value;
      h += '<button type="button" class="seg__opt' + (o.selected ? ' is-on' : '') + '" aria-pressed="' + !!o.selected + '"' +
        (o.diff ? ' data-diff="' + esc(o.diff) + '"' : '') +
        ' data-act="' + act + '" data-arg="' + esc(arg) + '" data-val="' + esc(val) + '" data-fid="' + esc(fidBase + ':' + val) + '">' + labelHTML(o.label) + '</button>';
    });
    h += '</div>';
    return h;
  }

  // What tells you how to answer comes before the options; what follows from the answer comes after.
  function branchHTML(n, view) {
    // A question already asked further up the page is not asked again: once answered, only the steps
    // that follow are drawn here; until then, a line says where to answer it.
    if (n.again) {
      if (n.selected) return n.nodes.length ? '<div class="arm arm--' + esc(n.selected) + '">' + nodesHTML(n.nodes, view) + '</div>' : '';
      return '<section class="node branch branch--echo" data-nid="' + esc(n.nid) + '">' + mark(n, 'dot') +
        '<div class="branch__body"><p class="branch__q">' + esc(n.q) + '</p><p class="branch__hint">' + fmt(n.wait) + '</p></div></section>';
    }
    var qid = 'q-' + n.nid.replace(/[^a-z0-9]+/gi, '-');
    var h = '<section class="node branch' + (n.echo ? ' branch--echo' : '') + (n.selected ? ' is-answered' : '') + '" data-nid="' + esc(n.nid) + '">';
    h += mark(n, 'q');
    h += '<div class="branch__body">';
    h += '<p class="branch__q" id="' + qid + '">' + esc(n.q) + '</p>';
    if (n.lead) h += '<p class="branch__lead">' + fmt(n.lead) + '</p>';
    h += segHTML(n.options, 'branch', n.id, qid, 'branch:' + n.nid);
    if (!n.selected && !n.plain) h += '<p class="branch__hint">Choose one to see the steps.</p>';
    else if (n.selected && n.hint) h += '<p class="branch__hint">' + fmt(n.hint) + '</p>';
    h += '</div></section>';
    if (n.selected && n.nodes.length) {
      h += '<div class="arm arm--' + esc(n.selected) + '">' + nodesHTML(n.nodes, view) + '</div>';
    }
    return h;
  }

  function settingHTML(n) {
    var id = 'set-' + n.key + '-' + n.nid.replace(/[^a-z0-9]+/gi, '-');
    var h = '<section class="node setting" data-nid="' + esc(n.nid) + '">' + mark(n, 'dot') + '<div class="setting__body">';
    if (n.type === 'switch') {
      if (n.lead) h += '<p class="setting__lead">' + fmt(n.lead) + '</p>';
      h += '<button type="button" class="switch' + (n.value ? ' is-on' : '') + '" role="switch" aria-checked="' + !!n.value + '"' +
        ' data-act="toggle" data-arg="' + esc(n.key) + '" data-fid="set:' + esc(n.nid) + '">' +
        '<span class="switch__track" aria-hidden="true"><span class="switch__thumb"></span></span>' +
        '<span class="switch__label">' + esc(n.label) + '</span></button>';
    } else {
      h += '<p class="setting__label" id="' + id + '">' + esc(n.label) + '</p>';
      if (n.lead) h += '<p class="setting__lead">' + fmt(n.lead) + '</p>';
      h += segHTML(n.options, 'set', n.key, id, 'set:' + n.nid);
    }
    if (n.help) h += '<p class="setting__help">' + fmt(n.help) + '</p>';
    h += '</div></section>';
    return h;
  }

  // ------------------------------------------------------------ tools

  function numSeg(from, to, selected, act, labelId, fid) {
    var h = '<div class="seg seg--num" role="group" aria-labelledby="' + labelId + '">';
    for (var i = from; i <= to; i++) {
      h += '<button type="button" class="seg__opt' + (i === selected ? ' is-on' : '') + '" aria-pressed="' + (i === selected) + '"' +
        ' data-act="' + act + '" data-val="' + i + '" data-fid="' + fid + ':' + i + '">' + i + '</button>';
    }
    h += '</div>';
    return h;
  }

  // The Standing is asked first. Where it settles the climate whatever is rolled, the roll is not asked for at all.
  function shiftToolHTML(m) {
    var apply = function (end) {
      return '<button type="button" class="btn btn--primary" data-act="shift-apply" data-fid="shift-apply">Set the climate to ' + esc(climateName(end)) + '</button>';
    };
    var h = '<div class="field"><p class="field__label" id="shift-standing">Company Standing <span class="field__hint">its space counted from the left, with Company Failure as 0</span></p>' +
      numSeg(0, 7, m.standing, 'shift-standing', 'shift-standing', 'shift-standing') + '</div>';
    if (m.applied) {
      return h + '<p class="shift__end" role="status">' + hept(m.applied, 'hept--sm') + '<span>Done. The climate is now <strong>' + esc(climateName(m.applied)) + '</strong>. Move the marker on the Crown board to match.</span></p>';
    }
    if (m.standing === null) {
      return h + '<p class="note">Set the Company Standing to see whether the climate can shift.</p>';
    }
    if (m.fixed) {
      return h + '<div class="shift"><p class="shift__end">' + hept(m.fixed.end, 'hept--sm') + '<span>The climate ' + (m.fixed.changed ? 'becomes' : 'stays at') +
        ' <strong>' + esc(climateName(m.fixed.end)) + '</strong> in this instance. No roll is needed.</span></p>' + (m.fixed.changed ? apply(m.fixed.end) : '') + '</div>';
    }
    h += '<p class="card__text">' + fmt('Roll six dice. Each {1-2} is a success. Everything else counts as a failure.') + '</p>';
    h += '<div class="field"><p class="field__label" id="shift-successes">Successes rolled</p>' +
      numSeg(0, 6, m.successes, 'shift-successes', 'shift-successes', 'shift-successes') + '</div>';
    if (m.result) {
      var r = m.result;
      h += '<div class="shift"><ol class="shift__moves">';
      r.moves.forEach(function (mv) {
        h += '<li class="' + (mv.moved ? 'is-moved' : 'is-still') + '"><span class="shift__test">' + esc(mv.test) + '</span>' +
          '<span class="shift__out">' + (mv.met ? (mv.moved ? 'one ' + mv.dir + ', to ' + esc(climateName(mv.to)) : 'one ' + mv.dir + ', but it is at the end') : 'no shift') + '</span></li>';
      });
      h += '</ol>';
      if (r.changed) {
        h += '<p class="shift__end">' + hept(r.end, 'hept--sm') + '<span>The climate becomes <strong>' + esc(climateName(r.end)) + '</strong>.</span></p>' + apply(r.end);
      } else {
        h += '<p class="shift__end">' + hept(r.end, 'hept--sm') + '<span>The climate stays at <strong>' + esc(climateName(r.end)) + '</strong>.</span></p>';
      }
      h += '</div>';
    } else {
      h += '<p class="note">Set the successes to see where the climate goes.</p>';
    }
    return h;
  }

  function voteWord(v) { return v === 'for' ? 'For' : 'Against'; }
  function dilemmaTag(on) { return on ? ' <span class="verdict__tag">Dilemma</span>' : ''; }

  // The law on the table: a question, answered from the list of laws. Once chosen, the list folds away.
  function lawPickHTML(n) {
    var m = n.laws, s = m.selected;
    var h = '<section class="node branch lawpick' + (s ? ' is-answered' : '') + '" data-nid="' + esc(n.nid) + '">' + mark(n, 'q') + '<div class="branch__body">';
    h += '<p class="branch__q" id="law-q">Which law is on the table?</p>';
    if (s) {
      h += '<div class="lawpick__chosen"><span class="lawpick__name">' + esc(s.name) + dilemmaTag(s.dilemma) + '</span>' +
        '<button type="button" class="btn" data-act="law" data-arg="' + esc(s.id) + '" data-fid="law:' + esc(s.id) + '">Change the law</button></div>';
    } else {
      h += '<div class="laws" role="group" aria-labelledby="law-q">';
      m.laws.forEach(function (l) {
        var q = l.quick === 'for' ? 'For' : l.quick === 'against' ? 'Against' : l.quick === 'ask' ? 'Depends' : 'Special';
        h += '<button type="button" class="law law--' + l.quick + '" data-act="law" data-arg="' + l.id + '" data-fid="law:' + l.id + '">' +
          '<span class="law__name">' + esc(l.name) + '</span><span class="law__q">' + q + '</span></button>';
      });
      h += '</div>';
    }
    h += '</div></section>';
    return h;
  }

  // How the Crown votes on that law, and how many votes it casts.
  function voteToolHTML(m) {
    var h = '';
    if (!m.law) {
      h += '<p class="note">Choose the law on the table, above, to see how the Crown votes.</p>';
    } else {
      var v = m.verdict;
      h += '<div class="verdict verdict--' + (v.vote || 'open') + '" aria-live="polite">';
      h += '<p class="verdict__law">' + esc(m.law.name) + dilemmaTag(m.law.dilemma) + '</p>';
      if (v.kind === 'special') {
        h += '<p class="verdict__text">' + fmt(v.text) + '</p>';
      } else if (v.kind === 'climate') {
        h += '<p class="verdict__vote">The Crown votes <strong>' + voteWord(v.vote) + '</strong>.</p>';
      } else if (v.known) {
        h += '<p class="verdict__text">' + esc(v.known) + '</p>';
        h += '<p class="verdict__vote">The Crown votes <strong>' + voteWord(v.vote) + '</strong>.</p>';
      } else {
        h += '<p class="verdict__q" id="law-ask">' + esc(v.question) + '</p>';
        if (m.law.most) h += '<p class="verdict__text verdict__lead">' + fmt(m.law.most) + '</p>';
        h += '<div class="seg" role="group" aria-labelledby="law-ask">' +
          '<button type="button" class="seg__opt' + (v.answer === true ? ' is-on' : '') + '" aria-pressed="' + (v.answer === true) + '" data-act="law-answer" data-val="yes" data-fid="law-answer:yes">Yes</button>' +
          '<button type="button" class="seg__opt' + (v.answer === false ? ' is-on' : '') + '" aria-pressed="' + (v.answer === false) + '" data-act="law-answer" data-val="no" data-fid="law-answer:no">No</button>' +
          '</div>';
        if (v.vote) h += '<p class="verdict__vote">The Crown votes <strong>' + voteWord(v.vote) + '</strong>.</p>';
      }
      if (m.law.note) h += '<p class="verdict__text">' + fmt(m.law.note) + '</p>';
      h += '</div>';
    }
    var extra = !m.asked ? 'Its treasury may add extra votes: answer the question above.'
      : m.extra === 0 ? 'Its treasury adds no extra votes.'
        : 'Its treasury adds *' + m.extra + ' extra ' + (m.extra === 1 ? 'vote' : 'votes') + '*.';
    h += linesHTML(m.list.concat([{ text: extra, diff: '' }]), false);
    return h;
  }

  // A schematic of the deck back and the faceup card, not a copy of the printed cards.
  function aiCardHTML() {
    var t = 'class="ai__t"', s = 'class="ai__s"';
    var svg = '<svg class="ai" viewBox="0 0 520 308" role="img" aria-label="The faceup AI card lies to the right of the facedown deck. Its arrows and finger point left at the back of the deck.">';
    // deck back: three Presidency names, and between them the two turning arrows
    svg += '<rect class="ai__band" x="17" y="44" width="188" height="36"/><text ' + t + ' x="32" y="67">a Presidency</text>';
    svg += '<rect class="ai__band" x="17" y="132" width="188" height="36"/><text ' + t + ' x="32" y="155">a Presidency</text>';
    svg += '<rect class="ai__band" x="17" y="220" width="188" height="36"/><text ' + t + ' x="32" y="243">a Presidency</text>';
    svg += '<rect ' + s + ' x="16" y="20" width="190" height="260" rx="8"/>';
    svg += '<text ' + t + ' x="140" y="110" text-anchor="end">clockwise</text><text ' + t + ' x="140" y="198" text-anchor="end">counter-clockwise</text>';
    svg += '<path ' + s + ' d="M152 98a9 9 0 1 1 0 16"/><path class="ai__f" d="M156 109l-9 5 9 5z"/>';
    svg += '<path ' + s + ' d="M164 186a9 9 0 1 0 0 16"/><path class="ai__f" d="M160 197l9 5-9 5z"/>';
    svg += '<text class="ai__cap" x="111" y="300" text-anchor="middle">Facedown deck</text>';
    // faceup card
    svg += '<rect ' + s + ' x="244" y="20" width="190" height="260" rx="8"/>';
    svg += '<text class="ai__cap" x="339" y="300" text-anchor="middle">Faceup card</text>';
    // the two arrows on its left edge
    svg += '<path class="ai__f" d="M212 62l18-9v18z"/><circle class="ai__f" cx="250" cy="62" r="14"/><text class="ai__inv" x="250" y="66" text-anchor="middle">1st</text>';
    svg += '<path class="ai__w" d="M212 238l18-9v18z"/><circle class="ai__w" cx="250" cy="238" r="14"/><text ' + t + ' x="250" y="242" text-anchor="middle">2nd</text>';
    // the finger
    svg += '<path class="ai__thick" d="M224 106h38"/><path class="ai__f" d="M210 106l16-8v16z"/>';
    // three places, one shaded
    svg += '<rect class="ai__f" x="320" y="34" width="26" height="38" rx="3"/><rect ' + s + ' x="353" y="34" width="26" height="38" rx="3"/><rect ' + s + ' x="386" y="34" width="26" height="38" rx="3"/>';
    // the chart
    svg += '<rect ' + s + ' x="320" y="100" width="92" height="96"/><path ' + s + ' d="M320 132h92M320 164h92M366 100v96"/>';
    svg += '<text ' + t + ' x="343" y="121" text-anchor="middle">if\u2026</text><text ' + t + ' x="389" y="121" text-anchor="middle">climate</text>';
    // the strip of regions
    svg += '<rect ' + s + ' x="286" y="236" width="126" height="22"/><path ' + s + ' d="M304 236v22M322 236v22M340 236v22M358 236v22M376 236v22M394 236v22"/>';
    // callouts
    function call(n, x, y) {
      return '<circle class="ai__call" cx="' + x + '" cy="' + y + '" r="11"/><text class="ai__calln" x="' + x + '" y="' + (y + 4) + '" text-anchor="middle">' + n + '</text>';
    }
    svg += '<path class="ai__lead" d="M264 58l18-10M266 106h14M469 53h-55M469 148h-55M469 247h-55"/>';
    svg += call(1, 292, 43) + call(2, 291, 106) + call(3, 480, 53) + call(4, 480, 148) + call(5, 480, 247);
    svg += '</svg>';
    return '<figure class="figure">' + svg + '<figcaption>The faceup card is read against the back of the deck beside it. The numbers match the list below.</figcaption></figure>';
  }

  function toolHTML(n, view) {
    if (n.tool === 'aicard') return '<section class="node tool tool--bare" data-nid="' + esc(n.nid) + '">' + aiCardHTML() + '</section>';
    if (n.tool === 'lawpick') return lawPickHTML(n);
    var body = '', who = '', crown = n.tool === 'vote', sig = '';
    if (n.tool === 'shift') { body = shiftToolHTML(n.shift); who = '<p class="card__who">Everyone</p>'; }
    if (crown) {
      body = voteToolHTML(n.vote);
      // Only a law the climate decides changes with it.
      var byClimate = !!n.vote.verdict && n.vote.verdict.kind === 'climate';
      sig = byClimate ? 'vote:' + n.vote.law.id + ':' + n.vote.verdict.vote : '';
      who = '<p class="card__who">' + hept(view.climate, 'hept--sm') + '<span>The Crown</span>' +
        (byClimate ? '<span class="card__clim">as ' + esc(view.climateName) + '</span>' : '') + '</p>';
    }
    return '<section class="node tool step step--' + (crown ? 'crown' : 'table') + '" data-nid="' + esc(n.nid) + '"' +
      (sig ? ' data-sig="' + esc(sig) + '"' : '') + '>' + mark(n) +
      '<div class="card card--tool">' + who + '<h2 class="card__title">' + esc(n.title) + '</h2>' + body + '</div></section>';
  }

  function nodesHTML(nodes, view) {
    return nodes.map(function (n) {
      if (n.kind === 'step') return stepHTML(n, view);
      if (n.kind === 'branch') return branchHTML(n, view);
      if (n.kind === 'setting') return settingHTML(n);
      if (n.kind === 'tool') return toolHTML(n, view);
      return '';
    }).join('');
  }

  // Under the ribbon: the way to start over.
  function panelHTML(opts) {
    opts = opts || {};
    var h = '<div class="panel">';
    if (opts.confirmReset) {
      h += '<p class="panel__ask">Clear every saved decision and go back to Setup?</p><div class="panel__row">' +
        '<button type="button" class="btn btn--primary" data-act="reset-yes" data-fid="panel:reset-yes">Yes, clear them</button>' +
        '<button type="button" class="btn" data-act="reset-no" data-fid="panel:reset-no">Keep them</button></div>';
    } else {
      h += '<button type="button" class="btn panel__reset" data-act="reset-ask" data-fid="panel:reset">Clear all saved decisions</button>';
    }
    h += '</div>';
    return h;
  }

  function pagerHTML(view, back) {
    var h = '<footer class="pager">';
    if (view.prev) {
      h += '<a class="pager__prev" href="#' + view.prev.id + '" data-act="go" data-arg="' + view.prev.id + '" data-fid="pager:prev">' +
        '<span class="pager__dir">Back</span><span class="pager__to">' + esc(view.prev.title) + '</span></a>';
    } else if (back && view.group === 'ref') {
      h += '<a class="pager__prev" href="#' + back.id + '" data-act="go" data-arg="' + back.id + '" data-fid="pager:prev">' +
        '<span class="pager__dir">Back to the turn</span><span class="pager__to">' + esc(back.title) + '</span></a>';
    } else {
      h += '<span></span>';
    }
    if (view.next) {
      h += '<a class="pager__next" href="#' + view.next.id + '" data-act="go" data-arg="' + view.next.id + '" data-fid="pager:next">' +
        '<span class="pager__dir">' + esc(view.next.label || 'Next') + '</span><span class="pager__to">' + esc(view.next.title) + '</span></a>';
    }
    h += '</footer>';
    return h;
  }

  // tools: { back }  back = { id, title } of the last stop visited in the turn
  function stopHTML(view, tools) {
    tools = tools || {};
    var h = '<div class="stop stop--' + view.group + '" data-stop="' + esc(view.id) + '">';
    var fig = view.figure;
    h += '<header class="stop__head' + (fig ? ' stop__head--plate' : '') + '">';
    if (fig) h += '<div class="stop__words">';
    h += '<p class="eyebrow">' + esc(view.eyebrow) + '</p>';
    h += '<h1 class="stop__title">' + esc(view.title) + '</h1>';
    if (view.intro) h += '<p class="stop__intro">' + fmt(view.intro) + '</p>';
    if (view.notice && view.notice.length) {
      h += '<div class="notice">' + view.notice.map(function (s) { return '<p>' + fmt(s) + '</p>'; }).join('') + '</div>';
    }
    if (fig) {
      // A print pinned beside the title.
      h += '</div><figure class="plate"><img class="plate__img" src="' + esc(fig.src) + '" width="' + esc(fig.width) + '" height="' + esc(fig.height) + '" alt="' + esc(fig.alt) + '">' +
        '<figcaption class="plate__cap">' + fmt(fig.caption) + '</figcaption></figure>';
    }
    h += '</header>';
    h += '<div class="flow">' + nodesHTML(view.nodes, view) + '</div>';
    h += pagerHTML(view, tools.back);
    h += '</div>';
    return h;
  }

  return {
    esc: esc,
    fmt: fmt,
    climateBarHTML: climateBarHTML,
    ribbonHTML: ribbonHTML,
    panelHTML: panelHTML,
    stopHTML: stopHTML,
    shiftToolHTML: shiftToolHTML,
    lawPickHTML: lawPickHTML,
    voteToolHTML: voteToolHTML,
    aiCardHTML: aiCardHTML
  };
});

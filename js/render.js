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
  // Escapes, then turns *bold* into <strong>.
  function fmt(s) {
    return esc(s).replace(/\*([^*]+)\*/g, '<strong>$1</strong>');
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

  function favorHTML(f) {
    var h = '<li class="favor favor--' + f.kind + (f.must ? ' favor--must' : '') + '">';
    h += '<span class="chip chip--' + f.kind + '">' + esc(f.label) + (f.kind === 'free' ? '' : CUBE) + '</span>';
    h += '<span class="favor__text">';
    if (f.must) h += '<span class="must">Must</span> ';
    h += fmt(f.text);
    if (f.x) h += ' <span class="favor__x">' + fmt(f.x) + '</span>';
    if (f.note) h += ' <span class="favor__x">' + fmt(f.note) + '</span>';
    // The per-climate list earns its place only when the cost itself changes.
    if (f.varies && f.alts.some(function (a) { return a.label !== f.alts[0].label; })) {
      h += ' <span class="favor__alts">';
      h += f.alts.map(function (a) {
        return '<span class="favor__alt' + (a.current ? ' is-current' : '') + '">' + hept(a.id, 'hept--xs') + esc(a.name) + ' ' +
          esc(a.label.toLowerCase()) + '</span>';
      }).join('');
      h += '</span>';
    }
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
    if (n.who === 'crown') {
      return '<p class="card__who">' + hept(view.climate, 'hept--sm') + '<span>The Crown</span>' +
        (n.sig ? '<span class="card__clim">as ' + esc(view.climateName) + '</span>' : '') + '</p>';
    }
    return '<p class="card__who">' + WHO[n.who] + '</p>';
  }

  function stepHTML(n, view) {
    var h = '<section class="node step step--' + n.who + '" data-nid="' + esc(n.nid) + '"' + (n.sig ? ' data-sig="' + esc(n.sig) + '"' : '') + '>';
    h += mark(n);
    h += '<div class="card">';
    h += whoLine(n, view);
    h += '<h2 class="card__title">' + esc(n.title) + '</h2>';
    if (n.text) h += '<p class="card__text">' + fmt(n.text) + '</p>';
    if (n.steps.length) h += '<ol class="steps">' + n.steps.map(function (s) { return '<li>' + fmt(s) + '</li>'; }).join('') + '</ol>';
    if (n.ladder) {
      h += '<div class="ladder">';
      if (n.ladder.lead) h += '<p class="ladder__lead">' + esc(n.ladder.lead) + '</p>';
      h += '<ol class="ladder__rungs">' + n.ladder.rungs.map(function (r) { return '<li>' + fmt(r) + '</li>'; }).join('') + '</ol>';
      if (n.ladder.end) h += '<p class="ladder__end">' + fmt(n.ladder.end) + '</p>';
      h += '</div>';
    }
    if (n.list.length) h += '<ul class="points">' + n.list.map(function (s) { return '<li>' + fmt(s) + '</li>'; }).join('') + '</ul>';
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
    n.notes.forEach(function (s) { h += '<p class="note">' + fmt(s) + '</p>'; });
    if (n.silent) h += '<p class="silent"><span class="silent__tag">Not in the Handbook</span> ' + fmt(n.silent) + '</p>';
    if (n.varies) {
      h += '<details class="alts"><summary data-fid="alts:' + esc(n.nid) + '">In the other climates</summary><ul class="alts__list">';
      n.alts.forEach(function (a) {
        h += '<li class="alts__row' + (a.current ? ' is-current' : '') + '">' +
          '<span class="alts__name">' + hept(a.id, 'hept--xs') + esc(a.name) + '</span>' +
          '<span class="alts__lines">' + a.lines.map(function (l, i) {
            return (a.lines.length > 1 ? '<span class="alts__line">' + (i + 1) + '. ' : '<span class="alts__line">') + fmt(l) + '</span>';
          }).join('') + '</span></li>';
      });
      h += '</ul></details>';
    }
    h += '</div>' + favorsHTML(n.favors, n.title) + '</section>';
    return h;
  }

  function segHTML(options, act, arg, labelId, fidBase) {
    var h = '<div class="seg" role="group" aria-labelledby="' + labelId + '">';
    options.forEach(function (o) {
      var val = o.id !== undefined ? o.id : o.value;
      h += '<button type="button" class="seg__opt' + (o.selected ? ' is-on' : '') + '" aria-pressed="' + !!o.selected + '"' +
        ' data-act="' + act + '" data-arg="' + esc(arg) + '" data-val="' + esc(val) + '" data-fid="' + esc(fidBase + ':' + val) + '">' + esc(o.label) + '</button>';
    });
    h += '</div>';
    return h;
  }

  function branchHTML(n, view, tools) {
    var qid = 'q-' + n.nid.replace(/[^a-z0-9]+/gi, '-');
    var h = '<section class="node branch' + (n.echo ? ' branch--echo' : '') + (n.selected ? ' is-answered' : '') + '" data-nid="' + esc(n.nid) + '">';
    h += mark(n, 'q');
    h += '<div class="branch__body">';
    h += '<p class="branch__q" id="' + qid + '">' + esc(n.q) + '</p>';
    h += segHTML(n.options, 'branch', n.id, qid, 'branch:' + n.nid);
    if (!n.selected) h += '<p class="branch__hint">Choose one to see the steps.</p>';
    else if (n.hint) h += '<p class="branch__hint">' + esc(n.hint) + '</p>';
    h += '</div></section>';
    if (n.selected && n.nodes.length) {
      h += '<div class="arm arm--' + esc(n.selected) + '">' + nodesHTML(n.nodes, view, tools) + '</div>';
    }
    return h;
  }

  function settingHTML(n) {
    var id = 'set-' + n.key + '-' + n.nid.replace(/[^a-z0-9]+/gi, '-');
    var h = '<section class="node setting" data-nid="' + esc(n.nid) + '">' + mark(n, 'dot') + '<div class="setting__body">';
    if (n.type === 'switch') {
      h += '<button type="button" class="switch' + (n.value ? ' is-on' : '') + '" role="switch" aria-checked="' + !!n.value + '"' +
        ' data-act="toggle" data-arg="' + esc(n.key) + '" data-fid="set:' + esc(n.nid) + '">' +
        '<span class="switch__track" aria-hidden="true"><span class="switch__thumb"></span></span>' +
        '<span class="switch__label">' + esc(n.label) + '</span></button>';
    } else {
      h += '<p class="setting__label" id="' + id + '">' + esc(n.label) + '</p>';
      h += segHTML(n.options, 'set', n.key, id, 'set:' + n.nid);
    }
    if (n.help) h += '<p class="setting__help">' + esc(n.help) + '</p>';
    h += '</div></section>';
    return h;
  }

  // ------------------------------------------------------------ tools

  function turnMapHTML(map) {
    var h = '<div class="map"><ol class="map__list">';
    map.forEach(function (p) {
      if (p.kind === 'ops') {
        h += '<li class="map__phase map__phase--ops"><div class="map__row"><span class="map__num">' + esc(p.numeral) + '</span>' +
          '<span class="map__text"><span class="map__title">' + esc(p.title) + '</span><span class="map__gist">' + esc(p.gist) + '</span></span></div>' +
          '<ol class="map__ops">';
        p.items.forEach(function (s) {
          h += '<li><a class="map__office" href="#' + s.id + '" data-act="go" data-arg="' + s.id + '" data-fid="map:' + s.id + '">' +
            '<span class="map__title">' + esc(s.short) + '</span><span class="map__gist">' + esc(s.gist) + '</span></a></li>';
        });
        h += '</ol></li>';
      } else {
        h += '<li class="map__phase"><a class="map__row" href="#' + p.id + '" data-act="go" data-arg="' + p.id + '" data-fid="map:' + p.id + '">' +
          '<span class="map__num">' + esc(p.numeral || p.mark) + '</span>' +
          '<span class="map__text"><span class="map__title">' + esc(p.title) + '</span><span class="map__gist">' + esc(p.gist) + '</span></span></a></li>';
      }
    });
    h += '</ol><p class="map__loop">Then the next turn begins again from the top.</p></div>';
    return h;
  }

  function numSeg(from, to, selected, act, labelId, fid) {
    var h = '<div class="seg seg--num" role="group" aria-labelledby="' + labelId + '">';
    for (var i = from; i <= to; i++) {
      h += '<button type="button" class="seg__opt' + (i === selected ? ' is-on' : '') + '" aria-pressed="' + (i === selected) + '"' +
        ' data-act="' + act + '" data-val="' + i + '" data-fid="' + fid + ':' + i + '">' + i + '</button>';
    }
    h += '</div>';
    return h;
  }

  function shiftToolHTML(m) {
    var h = '<p class="card__text">Roll six dice. Each 1 or 2 is a success. Everything else counts as a failure.</p>';
    h += '<div class="field"><p class="field__label" id="shift-standing">Company Standing <span class="field__hint">its space counted from the left, with Company Failure as 0</span></p>' +
      numSeg(0, 7, m.standing, 'shift-standing', 'shift-standing', 'shift-standing') + '</div>';
    h += '<div class="field"><p class="field__label" id="shift-successes">Successes rolled</p>' +
      numSeg(0, 6, m.successes, 'shift-successes', 'shift-successes', 'shift-successes') +
      '<button type="button" class="btn" data-act="shift-roll" data-fid="shift-roll">Roll six dice here</button></div>';
    if (m.dice && m.dice.length) {
      h += '<p class="dice" aria-label="Dice rolled: ' + esc(m.dice.join(', ')) + '">' + m.dice.map(function (d) {
        return '<span class="die' + (d <= 2 ? ' die--hit' : '') + '">' + d + '</span>';
      }).join('') + '</p>';
    }
    if (m.result) {
      var r = m.result;
      h += '<div class="shift"><ol class="shift__moves">';
      r.moves.forEach(function (mv) {
        h += '<li class="' + (mv.moved ? 'is-moved' : 'is-still') + '"><span class="shift__test">' + esc(mv.test) + '</span>' +
          '<span class="shift__out">' + (mv.met ? (mv.moved ? 'one ' + mv.dir + ', to ' + esc(climateName(mv.to)) : 'one ' + mv.dir + ', but it is at the end') : 'no shift') + '</span></li>';
      });
      h += '</ol>';
      if (r.changed) {
        h += '<p class="shift__end">' + hept(r.end, 'hept--sm') + '<span>The climate becomes <strong>' + esc(climateName(r.end)) + '</strong>.</span></p>' +
          '<button type="button" class="btn btn--primary" data-act="shift-apply" data-fid="shift-apply">Set the climate to ' + esc(climateName(r.end)) + '</button>';
      } else {
        h += '<p class="shift__end">' + hept(r.end, 'hept--sm') + '<span>The climate stays at <strong>' + esc(climateName(r.end)) + '</strong>.</span></p>';
      }
      h += '</div>';
    } else if (m.applied) {
      h += '<p class="shift__end" role="status">' + hept(m.applied, 'hept--sm') + '<span>Done. The climate is now <strong>' + esc(climateName(m.applied)) + '</strong>. Move the marker on the Crown board to match.</span></p>';
    } else {
      h += '<p class="note">Set the Standing and the successes to see where the climate goes.</p>';
    }
    return h;
  }

  function voteWord(v) { return v === 'for' ? 'For' : 'Against'; }

  function lawsToolHTML(m) {
    var h = '<p class="card__text">Choose the law on the table.</p>';
    var s = m.selected;
    if (s) {
      var v = s.verdict;
      h += '<div class="verdict verdict--' + (v.vote || 'open') + '" aria-live="polite">';
      h += '<p class="verdict__law">' + esc(s.name) + (s.dilemma ? ' <span class="verdict__tag">Dilemma</span>' : '') + '</p>';
      if (v.kind === 'special') {
        h += '<p class="verdict__text">' + fmt(v.text) + '</p>';
      } else if (v.kind === 'climate') {
        h += '<p class="verdict__vote">The Crown votes <strong>' + voteWord(v.vote) + '</strong>.</p>';
        h += '<p class="verdict__text">For as ' + esc(v.forIn.join(', ')) + '. Against as ' + esc(v.againstIn.join(', ')) + '.</p>';
      } else {
        h += '<p class="verdict__q" id="law-q">' + esc(v.question) + '</p>';
        h += '<div class="seg" role="group" aria-labelledby="law-q">' +
          '<button type="button" class="seg__opt' + (v.answer === true ? ' is-on' : '') + '" aria-pressed="' + (v.answer === true) + '" data-act="law-answer" data-val="yes" data-fid="law-answer:yes">Yes: ' + voteWord(v.ifYes).toLowerCase() + '</button>' +
          '<button type="button" class="seg__opt' + (v.answer === false ? ' is-on' : '') + '" aria-pressed="' + (v.answer === false) + '" data-act="law-answer" data-val="no" data-fid="law-answer:no">No: ' + voteWord(v.ifNo).toLowerCase() + '</button>' +
          '</div>';
        if (v.vote) h += '<p class="verdict__vote">The Crown votes <strong>' + voteWord(v.vote) + '</strong>.</p>';
      }
      if (s.note) h += '<p class="verdict__text">' + fmt(s.note) + '</p>';
      h += '</div>';
    }
    h += '<div class="laws">';
    m.laws.forEach(function (l) {
      var q = l.quick === 'for' ? 'For' : l.quick === 'against' ? 'Against' : l.quick === 'ask' ? 'Depends' : 'Special';
      h += '<button type="button" class="law law--' + l.quick + (l.selected ? ' is-on' : '') + '" aria-pressed="' + l.selected + '"' +
        ' data-act="law" data-arg="' + l.id + '" data-fid="law:' + l.id + '">' +
        '<span class="law__name">' + esc(l.name) + '</span><span class="law__q">' + q + '</span></button>';
    });
    h += '</div>';
    h += '<p class="note">For the Crown, <strong>most</strong> includes a tie, so long as it has at least one.</p>';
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

  function toolHTML(n, view, tools) {
    tools = tools || {};
    if (n.tool === 'turnmap') return '<section class="node tool tool--bare" data-nid="' + esc(n.nid) + '">' + turnMapHTML(tools.turn || []) + '</section>';
    if (n.tool === 'aicard') return '<section class="node tool tool--bare" data-nid="' + esc(n.nid) + '">' + aiCardHTML() + '</section>';
    var body = '', who = '';
    if (n.tool === 'shift') { body = tools.shift ? shiftToolHTML(tools.shift) : ''; who = '<p class="card__who">Everyone</p>'; }
    if (n.tool === 'laws') {
      body = tools.laws ? lawsToolHTML(tools.laws) : '';
      who = '<p class="card__who">' + hept(view.climate, 'hept--sm') + '<span>The Crown</span><span class="card__clim">as ' + esc(view.climateName) + '</span></p>';
    }
    return '<section class="node tool step step--' + (n.tool === 'laws' ? 'crown' : 'table') + '" data-nid="' + esc(n.nid) + '"' +
      (n.tool === 'laws' ? ' data-sig="laws:' + esc(view.climate) + '"' : '') + '>' + mark(n) +
      '<div class="card card--tool">' + who + '<h2 class="card__title">' + esc(n.title) + '</h2>' + body + '</div></section>';
  }

  function nodesHTML(nodes, view, tools) {
    return nodes.map(function (n) {
      if (n.kind === 'step') return stepHTML(n, view);
      if (n.kind === 'branch') return branchHTML(n, view, tools);
      if (n.kind === 'setting') return settingHTML(n);
      if (n.kind === 'tool') return toolHTML(n, view, tools);
      return '';
    }).join('');
  }

  // The table settings and the reset, shown under the ribbon.
  function panelHTML(settings, opts) {
    opts = opts || {};
    var h = '<div class="panel"><h2 class="rib__head">This game</h2>';
    settings.forEach(function (n) {
      if (n.type === 'switch') {
        h += '<button type="button" class="switch' + (n.value ? ' is-on' : '') + '" role="switch" aria-checked="' + !!n.value + '"' +
          ' data-act="toggle" data-arg="' + esc(n.key) + '" data-fid="panel:' + esc(n.key) + '">' +
          '<span class="switch__track" aria-hidden="true"><span class="switch__thumb"></span></span>' +
          '<span class="switch__label">' + esc(n.label) + '</span></button>';
      } else {
        h += '<label class="pick"><span class="pick__label">' + esc(n.label) + '</span>' +
          '<select class="pick__select" data-act="set" data-arg="' + esc(n.key) + '" data-fid="panel:' + esc(n.key) + '">' +
          n.options.map(function (o) {
            return '<option value="' + esc(o.value) + '"' + (o.selected ? ' selected' : '') + '>' + esc(o.label) + '</option>';
          }).join('') + '</select></label>';
      }
    });
    if (opts.confirmReset) {
      h += '<p class="panel__ask">Forget who holds every office?</p><div class="panel__row">' +
        '<button type="button" class="btn btn--primary" data-act="reset-yes" data-fid="panel:reset-yes">Yes, forget</button>' +
        '<button type="button" class="btn" data-act="reset-no" data-fid="panel:reset-no">Keep them</button></div>';
    } else if (opts.answered) {
      h += '<button type="button" class="btn panel__reset" data-act="reset-ask" data-fid="panel:reset">Forget who holds what</button>';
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

  // tools: { turn, shift, laws, back }  back = { id, title } of the last stop visited in the turn
  function stopHTML(view, tools) {
    tools = tools || {};
    var h = '<div class="stop stop--' + view.group + '" data-stop="' + esc(view.id) + '">';
    h += '<header class="stop__head">';
    h += '<p class="eyebrow">' + esc(view.eyebrow) + '</p>';
    h += '<h1 class="stop__title">' + esc(view.title) + '</h1>';
    if (view.intro) h += '<p class="stop__intro">' + fmt(view.intro) + '</p>';
    h += '</header>';
    h += '<div class="flow">' + nodesHTML(view.nodes, view, tools) + '</div>';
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
    lawsToolHTML: lawsToolHTML,
    turnMapHTML: turnMapHTML,
    aiCardHTML: aiCardHTML
  };
});

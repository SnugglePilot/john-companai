/*
 * Rule data for running the Crown in a solo or two-player game of John Company (second edition).
 *
 * Everything here is a paraphrase of the Crown Handbook and the Rules of Play.
 * Where the Handbook says nothing, the node carries a `silent` note instead of an invented rule.
 *
 * Shape of the data
 *   stop     one place on the turn ribbon: a phase, or one office in Company Operation
 *   step     one card in a stop's flow.  who: 'crown' | 'you' | 'table' (ordinary rules)
 *              text    one lead sentence
 *              steps   things to do in order, one per line
 *              list    things to do or to know, one per line
 *              callout something easily missed, to read before the lines: set apart above them
 *              ladder  a list of preferences: the first rung that applies wins
 *   branch   a question with options; each option holds its own steps (or none, for a plain question)
 *              lead    how to choose: shown before the options
 *              hint    about what was chosen: shown after them
 *              turn    true when the answer lasts one game turn only
 *              fresh   true when answering it again starts every question beneath it again
 *   plan     the Crown's family actions: a chain of picks down its climate's list
 *   by(...)  a value that depends on the Crown's climate
 *   mode(two, solo, multi)  a value that differs between a two-player game, a solo game and one with
 *            three or more players (which has no Crown). Left out, the third is the two-player value.
 *   stop.multi   what a stop shows with three or more players: { nodes, intro, ... } laid over the stop.
 *            A stop with no `multi` is not part of that game. Favors, tie-breaks and Crown steps never show there.
 *   branch.def   the answer a question starts with (an office is taken to be filled until said to be vacant)
 *   flag(key, on, off)  a value that turns on a yes/no fact: 'dereg' (in effect), 'gg', 'china'
 *   scen({...})  a value for each scenario: '1710', 'long', '1758', '1813'
 *   only: { players, dereg, gg, china, difficulty: [...], climate: [...], ans: { branchId: [optionId] } }
 *            shows a step, list line or favor only when all of it holds.
 *            Anything shown because of `difficulty` is flagged on the page with that difficulty's badge.
 *   fav(...) a favor: negative cost = pay cubes to the Crown, positive = gain cubes from it,
 *            null = not on offer in that climate, '-X' / '+X' = variable
 *
 * Text may mark *bold* with asterisks, and a roll result with {1-2}, {3-4}, {5-6} or {5+},
 * which the page draws as dice. Nothing else is interpreted.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CrownRules = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var CLIMATES = [
    { id: 'bull', name: 'Bull' },
    { id: 'stag', name: 'Stag' },
    { id: 'lion', name: 'Lion' },
    { id: 'bear', name: 'Bear' },
    { id: 'peacock', name: 'Peacock' }
  ];

  // by('bull stag', a, 'lion', b, 'bear peacock', c) -> a value per climate
  function by() {
    var map = {};
    for (var i = 0; i < arguments.length; i += 2) {
      var value = arguments[i + 1];
      arguments[i].split(' ').forEach(function (k) { map[k] = value; });
    }
    return { byClimate: map };
  }
  // tpl(by(...numbers), fn) -> the same climates, each value passed through fn
  function tpl(b, fn) {
    var map = {};
    Object.keys(b.byClimate).forEach(function (k) { map[k] = fn(b.byClimate[k]); });
    return { byClimate: map };
  }
  function dice(n) { return n === 1 ? '1 die' : n + ' dice'; }
  // mode(a, b) -> a in a two-player game, b in a solo game
  function mode(two, solo, multi) { return { byPlayers: { two: two, solo: solo, multi: multi === undefined ? two : multi } }; }
  // withCrown(a, b) -> a in any game the Crown plays in, b with three or more players
  function withCrown(crown, multi) { return mode(crown, crown, multi); }
  var SOLO = { players: 'solo' }, TWO = { players: 'two' }, NOT_SOLO = { players: ['two', 'multi'] };
  var EASY = { difficulty: ['easy'] }, NORMAL = { difficulty: ['normal'] }, HARDER = { difficulty: ['hard', 'expert'] }, EXPERT = { difficulty: ['expert'] };
  var GENTLER = { difficulty: ['easy', 'normal'] };
  // flag('china', a, b) -> a while trade with China is open, b while it is not. Also 'gg' and 'dereg'.
  function flag(key, on, off) { return { bySetting: key, cases: { 'true': on, 'false': off } }; }
  // scen({ '1710': a, long: b, '1758': c, '1813': d }) -> the value for the scenario being played
  function scen(cases) { return { bySetting: 'scenario', cases: cases }; }

  function step(who, title, o) {
    var n = { t: 'step', who: who, title: title };
    Object.keys(o || {}).forEach(function (k) { n[k] = o[k]; });
    return n;
  }
  function crown(title, o) { return step('crown', title, o); }
  function you(title, o) { return step('you', title, o); }
  function table(title, o) { return step('table', title, o); }
  function branch(id, q, options, o) {
    var n = { t: 'branch', id: id, q: q, options: options };
    Object.keys(o || {}).forEach(function (k) { n[k] = o[k]; });
    return n;
  }
  function opt(id, label, nodes) { return { id: id, label: label, nodes: nodes || [] }; }
  function fav(cost, text, o) {
    var f = { cost: cost, text: text };
    Object.keys(o || {}).forEach(function (k) { f[k] = o[k]; });
    return f;
  }
  function setting(key, o) {
    var n = { t: 'setting', key: key };
    Object.keys(o || {}).forEach(function (k) { n[k] = o[k]; });
    return n;
  }
  function tool(name, title, o) {
    var n = { t: 'tool', tool: name, title: title || '' };
    Object.keys(o || {}).forEach(function (k) { n[k] = o[k]; });
    return n;
  }
  function plan(id, o) {
    var n = { t: 'plan', id: id };
    Object.keys(o || {}).forEach(function (k) { n[k] = o[k]; });
    return n;
  }

  var SETTINGS = {
    players: {
      label: 'Players', type: 'choice', def: 'two',
      options: [['solo', 'Solo'], ['two', 'Two players'], ['multi', 'Three or more']],
      help: mode('', '', 'With three or more players the Crown is not in the game. The guide walks the ordinary rules of each phase instead.')
    },
    scenario: {
      label: 'Scenario', type: 'choice', def: '1710',
      options: [['1710', '1710'], ['long', 'Long 1710'], ['1758', '1758'], ['1813', '1813']],
      // Describes the scenario that is picked, so it reads after the choice.
      help: withCrown(scen({
        '1710': 'The rules recommend this one for a first game against the Crown. It has no Deregulation, so no vote and no Firms phase. The Company starts with a Director of Trade, and trade with China is closed.',
        long: 'It begins exactly as 1710 does and may run to eight turns. The Prime Minister can call a vote to deregulate. The Company starts with a Director of Trade, and trade with China is closed.',
        '1758': 'The Company still has its monopoly, but the Prime Minister can call a vote to deregulate. The Company starts with a Director of Trade, and trade with China is closed.',
        '1813': 'Deregulation is in effect from the first turn. The Governor General stands in the place of the Director of Trade, and trade with China is open.'
      }), scen({
        '1710': 'The one to play first. It has no Deregulation, so no vote and no Firms phase. The Company starts with a Director of Trade, and trade with China is closed.',
        long: 'It begins exactly as 1710 does and may run to eight turns, often twice as long. The Prime Minister can call a vote to deregulate.',
        '1758': 'For players who know 1710. The Company still has its monopoly, but the Prime Minister can call a vote to deregulate.',
        '1813': 'The most advanced, and best with five or six players. Deregulation is in effect from the first turn, the Governor General stands in the place of the Director of Trade, and trade with China is open.'
      })),
    },
    difficulty: {
      label: 'Difficulty', type: 'choice', def: 'normal', crown: true,
      options: [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard'], ['expert', 'Expert']],
      lead: 'It changes the setup, one favor, and how the Crown spends at the Final Retirement. Whatever it changes carries a badge in its colour.'
    },
    dereg: {
      label: 'Deregulation', type: 'choice', def: 'off',
      options: [['off', 'Not in this game'], ['possible', 'Not passed yet'], ['on', 'In effect']],
      // 1710 never has it, 1813 always does; in the other two it waits on the vote.
      allow: { '1710': ['off'], long: ['possible', 'on'], '1758': ['possible', 'on'], '1813': ['on'] },
      lead: 'Switch this to In effect when the vote to deregulate passes.'
    },
    gg: {
      label: 'The Governor General law has passed', type: 'switch', def: false,
      allow: { '1813': [true] },
      help: 'The Governor General replaces the Director of Trade, and every Governor is retired.'
    },
    china: {
      label: 'Trade with China is open', type: 'switch', def: false,
      allow: { '1813': [true] },
      help: 'Adds the Superintendent of Trade in China after the Bengal Presidency. The Superintendent is hired at once, under the usual hiring rules.'
    }
  };

  // Tie-breaks the Handbook sends you to. Shown as small tags on a step.
  var TIES = {
    presidency: 'Between Presidencies: black arrow, then white',
    direction: 'Between directions: the finger',
    splay: 'Which of three: the shaded card',
    region: 'Between regions: the strip, left to right',
    button: mode('Between the two of you: the Player Button, then pass it', ''),
    ships: 'Between ships: Company, then unfatigued, then Crown, then player',
    free: mode('Anything left open: the Button holder decides', 'Anything left open: you decide')
  };

  var VACANT_NOTE = 'The office is skipped this turn.';

  // The Chairman's office is the one that cannot stay empty.
  function noVacantChairman() {
    return table('There is always a Chairman', {
      list: [
        "The Chairman's office is never left vacant.",
        'If the election has no candidates, or nobody can be selected, the former Chairman takes the office again.',
        'They use a family member from their supply if necessary.'
      ],
      notes: ['Choose the Crown or Human above to carry on.']
    });
  }

  // Where a newly enlisted Crown writer goes.
  var WRITER_LADDER = {
    lead: 'It goes to the first of these that applies',
    rungs: [
      'A Presidency with no President and no Crown writers.',
      'A Crown Presidency with the fewest Crown writers.',
      'The Presidency with the fewest Crown writers.'
    ]
  };

  // ---------------------------------------------------------------- Events in India, and the Deploy action
  // Both come from the Rules of Play (pages 22-23 and 28-33). The Handbook adds one line, on a Crown Commander.

  // A question about the board as it stands right now. It is asked afresh each turn, and answering it again
  // (for the next tile, the next region, the next Deploy) starts every question beneath it again.
  function ask(id, q, options, o) {
    var n = branch(id, q, options, { turn: true, fresh: true });
    Object.keys(o || {}).forEach(function (k) { n[k] = o[k]; });
    return n;
  }

  var TOP_TILE = 'the region pictured on top of the draw stack';
  var REGION_KINDS = 'Sovereign: a large flag, or a dome with no flag. Dominated: a small flag.';
  var WRITER_LOSS = [
    "A writer on an order that closes goes back to its owner's supply.",
    'A filled-order token on an order that closes is flipped to its closed side.'
  ];
  var EMPIRE_DECLINE = 'An empire left with only its capital is no longer an empire: the capital returns its flag too.';

  function cascade() {
    return table('Cascade', {
      list: [
        'Close every open order connected to an order of that region.',
        'Where a connected order is already closed, close the northernmost open order of its region instead.',
        'Where its region has no open order left, that region Cascades in turn.',
        'A region Cascades only once for each event tile, though more than one Cascade can reach it.'
      ].concat(WRITER_LOSS)
    });
  }
  // Closing one order of a region, or all of them. With none left open, it Cascades instead.
  function closing(id, q, all) {
    return ask(id, q, [
      opt('yes', 'Yes', [table(all ? 'Close its orders' : 'Close an order', {
        list: [all ? 'Close every open order in that region.' : 'Close the northernmost open order in that region.'].concat(WRITER_LOSS)
      })]),
      opt('no', 'No, all are closed', [cascade()])
    ]);
  }

  var PLACE_SOVEREIGN = [
    'Put it on the border of that region that matches the shape on the event tile: circle, triangle or square.',
    'It faces the region across that border. An Invasion looms.',
    'If the region it faces is already dominated by the one it stands in, use the first region clockwise from that border that is not.',
    "If every neighbour is dominated, use the border matching the shape on the Elephant redirect arrow instead, with the Elephant pointing at the empire's capital."
  ];
  // The Elephant's March. o.notes: a rider on the move; o.shape: the border to use when the tile shows none.
  function march(o) {
    o = o || {};
    var move = { text: 'Move the Elephant to ' + TOP_TILE + '.' };
    if (o.notes) move.notes = o.notes;
    return [
      table("The Elephant's March", move),
      ask('ev-march', 'What kind of region did the Elephant move to?', [
        opt('company', 'Company-controlled', [
          table('Place the Elephant', { text: 'Put it in the centre of the region. A Rebellion against the Company looms.' })
        ]),
        opt('dominated', 'Dominated', [
          table('Place the Elephant', { text: 'Put it on the border with the region that dominates it, facing that region. A Rebellion looms.' })
        ]),
        opt('sovereign', 'Sovereign', [
          table('Place the Elephant', { list: o.shape ? [o.shape].concat(PLACE_SOVEREIGN.slice(1)) : PLACE_SOVEREIGN })
        ])
      ], { lead: REGION_KINDS })
    ];
  }
  // After an Invasion Crisis that succeeded, the Elephant goes to the winner. The winner is sovereign,
  // so there is nothing to ask.
  function marchImperial() {
    return [table("The Elephant's March", {
      list: ['Imperial Ambitions: move the Elephant to the region of the capital that won, whatever is on top of the draw stack.'].concat(PLACE_SOVEREIGN)
    })];
  }

  // ---- A Crisis between two regions the Company does not control.
  function invasion() {
    return [
      table('Compare strengths', {
        list: [
          'The attacker: its tower levels, plus those of every other region in its empire, plus the number on the tile.',
          'The defender: its tower levels, plus those of every other region in its empire.',
          "The Invasion succeeds only if the attacker's total is the greater."
        ]
      }),
      ask('ev-inv', 'Did the Invasion succeed?', [
        opt('yes', 'Yes', [
          table('The Invasion succeeds', {
            list: [
              "Remove any flag from the defender's dome and give it a flag matching the attacker's.",
              'Shattered Empire: if the defender was a capital, every flag of its empire returns to the supply.',
              'New Empire: an attacker with no flag takes a star flag from the supply. If none is left, no empire forms and neither region gets a flag.'
            ],
            notes: [EMPIRE_DECLINE]
          })
        ].concat(marchImperial())),
        opt('no', 'No', [
          table('The Invasion fails', { text: 'Remove one tower level from the attacker.' })
        ].concat(march()))
      ])
    ];
  }
  // A dominated region against the region that dominates it. A Leader tile does not move the Elephant.
  function rebellion(leader) {
    function then(nodes) { return leader ? nodes : nodes.concat(march()); }
    return [
      table('Compare strengths', {
        list: [
          'The rebelling region: its tower levels, plus the number on the tile.',
          'The region that dominates it: its own tower levels only. No other region of the empire counts.',
          "The Rebellion succeeds only if the rebels' total is the greater."
        ]
      }),
      ask('ev-reb', 'Did the Rebellion succeed?', [
        opt('yes', 'Yes', then([
          table('The Rebellion succeeds', {
            text: 'The rebelling region is sovereign again: return its flag to the supply.',
            notes: [EMPIRE_DECLINE]
          }),
          closing('ev-close', 'Does the rebelling region have an open order?', true)
        ])),
        opt('no', 'No', then([
          table('The Rebellion fails', { text: 'Remove one tower level from the capital.' })
        ]))
      ])
    ];
  }

  // ---- An attack on a Company-controlled region.
  //      kind: 'invasion' or 'rebellion' (a Crisis tile), 'leader' (a Leader tile), 'foreign' (a Foreign Invasion).
  function defence() {
    return [
      table('Mount a defence', {
        list: [
          "The Commander of that region's Army exhausts pieces of the Army worth that strength, or every piece left if they are worth less.",
          'An officer or a regiment is worth 1. A local alliance is worth the number printed on it.',
          'With no Commander, Military Affairs chooses the pieces. With neither, the Chairman does. A stand-in neither gains nor loses trophies.'
        ]
      }),
      crown('If the Crown commands that Army', {
        text: mode(
          'The player holding the Button chooses which pieces of that Army are exhausted.',
          'You choose which pieces of that Army are exhausted.')
      })
    ];
  }
  function attackFails(kind) {
    var list = ['Remove all unrest from the region.', 'Its Commander takes a trophy.'];
    if (kind === 'invasion') list.push('Remove one tower level from the attacking region, if it has one.');
    return table('The attack fails', { list: list });
  }
  function regionLoss(kind, closeId) {
    var dome = kind === 'foreign'
      ? 'Put a dome back in the region, with tower levels equal to half the die rolled for the Invasion, rounded down.'
      : 'Put a dome back in the region with one tower level.';
    var out = [
      table('The region is lost', {
        steps: [
          "*Tarnish the Commander's name.* The Commander's family returns half of its trophies, rounded up, to the supply. The Commander goes back to its family's supply.",
          '*Officer rout.* Roll a die for every officer in that Army. Each 6 removes the officer.',
          { only: { gg: false }, text: "*Governor eliminated.* A Governor of the region goes back to its family's supply. The office card returns to the unused offices, and any fatigue on it to the supply." },
          '*Restore local authority.* Remove the Governor overlay, any Company ship and all unrest from the region. ' + dome + " Put the region's control token back in it, loot side facedown.",
          "*Company humiliation.* Lower the Company's Standing by 1 for each region lost this turn, this one included. The first loss costs 1, the second 2 more."
        ],
        notes: ['If the Standing reaches Company Failure the game is over. Finish this phase, then go to Final Scoring.']
      })
    ];
    if (kind === 'invasion') {
      out.push(table('The empire grows', {
        list: [
          "The lost region takes a flag matching the attacker's.",
          'New Empire: an attacker with no flag takes a star flag from the supply. If none is left, no empire forms and neither region gets a flag.'
        ]
      }));
    }
    out.push(closing(closeId, 'Does the lost region have an open order?', true));
    return out;
  }
  // Once the first attack is settled, unrest anywhere else in the Company's regions rises too.
  function unrestElsewhere() {
    return ask('ev-unrest', 'Does any other Company-controlled region hold unrest?', [
      opt('no', 'No', []),
      opt('yes', 'Yes', [
        table('A Rebellion in each of them', {
          list: [
            'Every other Company-controlled region holding unrest now faces a Rebellion of its own.',
            'Take the Presidencies in order: Bombay, then Madras, then Bengal. Within a Presidency, its Commander chooses the order.',
            'The strength of each Rebellion is the number of unrest in that region.',
            'Its Commander mounts a defence in the same way.'
          ]
        }),
        ask('ev-def-more', 'Did the pieces exhausted match the unrest?', [
          opt('yes', 'Yes: the defence holds', [attackFails('rebellion')]),
          opt('no', 'No: the region falls', regionLoss('rebellion', 'ev-close-more'))
        ], { lead: 'Answer again for each of those regions.' })
      ])
    ]);
  }
  // A Leader or a Foreign Invasion moves the Elephant only when it takes the ground from under its feet.
  function redirect(kind) {
    return ask('ev-redirect', 'Was the Elephant standing wholly inside the region that fell?', [
      opt('yes', 'Yes', march(kind === 'foreign' ? { shape: 'Put it on the border of that region marked with the circle.' } : {})),
      opt('no', 'No', [table('The Elephant stays', { text: 'This event does not move it.' })])
    ]);
  }
  function companyAttack(kind) {
    var strength = kind === 'invasion' ? [
      "The attacker's tower levels, plus those of every other region in its empire.",
      'Plus the number on the tile.',
      'Plus 1 for each unrest in the region attacked.'
    ] : kind === 'foreign' ? [
      'The die rolled for this Invasion.',
      'Plus 1 for each unrest in the region.'
    ] : [
      'The number on the tile.',
      'Plus 1 for each unrest in the region.'
    ];
    var held = [attackFails(kind), unrestElsewhere()];
    var fell = regionLoss(kind, 'ev-close').concat([unrestElsewhere()]);
    if (kind === 'invasion' || kind === 'rebellion') {
      // A Crisis tile always ends with the Elephant's March.
      held = held.concat(march());
      fell = fell.concat(kind === 'invasion' ? marchImperial() : march());
    } else {
      fell.push(redirect(kind));
    }
    return [table('Strength of the attack', { list: strength })].concat(defence(), [
      ask('ev-def', 'Did the pieces exhausted match that strength?', [
        opt('yes', 'Yes: the defence holds', held),
        opt('no', 'No: the region falls', fell)
      ])
    ]);
  }

  // ---- The seven event tiles.
  function eventTiles() {
    return ask('event', 'Which event tile was flipped?', [
      opt('turmoil', 'Turmoil', [
        closing('ev-turmoil', 'Does ' + TOP_TILE + ' have an open order?', false)
      ]),
      opt('windfall', 'Windfall', [
        table('Windfall', {
          list: [
            'It falls on ' + TOP_TILE + ', and on every region that shares a border with it.',
            'Each family takes £1 from the bank for each of its writers on an order in those regions.'
          ]
        })
      ]),
      opt('shuffle', 'Shuffle', march({ notes: ["If the draw stack is empty, shuffle first and do the Elephant's March last."] }).concat([
        table('Shuffle the tiles', {
          steps: [
            'Shuffle this tile into what is left of the draw stack.',
            'Shuffle the discards and put them facedown on top of the draw stack.'
          ]
        })
      ])),
      opt('leader', 'Leader', [
        ask('ev-leader', 'What kind of region is pictured on top of the draw stack?', [
          opt('company', 'Company-controlled', companyAttack('leader')),
          opt('dominated', 'Dominated', rebellion(true)),
          opt('sovereign', 'Sovereign', [table('A Leader rises', { text: 'Add one tower level to that region.' })])
        ], { lead: REGION_KINDS })
      ]),
      opt('peace', 'Peace', [
        ask('ev-peace', 'Where does the Elephant stand?', [
          opt('border', 'On a border', [
            table('Peace', {
              list: [
                'Open every order connected through the border the Elephant stands on.',
                'Add one tower level to each region touching the Elephant that the Company does not control.'
              ]
            })
          ].concat(march())),
          opt('inside', 'Inside a Company-controlled region', [
            table('Peace', {
              list: [
                'Open every order in that region.',
                'Remove all unrest from it.'
              ]
            })
          ].concat(march()))
        ])
      ]),
      opt('crisis', 'Crisis', [
        ask('ev-crisis', 'What does the Elephant show?', [
          opt('invasion', 'Invasion', invasion()),
          opt('company-invasion', 'Invasion of the Company', companyAttack('invasion')),
          opt('rebellion', 'Rebellion', rebellion(false)),
          opt('company-rebellion', 'Rebellion against the Company', companyAttack('rebellion'))
        ], {
          lead: 'Its tail marks the attacker and its head the defender. A sovereign attacker invades. A dominated attacker rebels against the region that dominates it. An Elephant in the centre of a Company-controlled region is a Rebellion against the Company.'
        })
      ]),
      opt('foreign', 'Foreign Invasion', [
        table('Foreign Invasion', {
          steps: [
            'Roll the storm die.',
            'Each sea zone it shows brings an Invasion to the region linked to it: West Indian to Bombay, South Indian to Madras, East Indian to Bengal.',
            'A die that shows no storm brings one Invasion, to ' + TOP_TILE + '.',
            'For each Invasion, roll a die. That is its strength.'
          ]
        }),
        ask('ev-foreign', 'Is the invaded region Company-controlled?', [
          opt('no', 'No', [
            table('Compare strengths', {
              list: [
                'The Invasion: the die rolled.',
                'The defender: its tower levels, plus those of every other region in its empire.',
                'The Invasion succeeds only if the die is the greater.'
              ]
            }),
            ask('ev-foreign-won', 'Did the Invasion succeed?', [
              opt('yes', 'Yes', [
                table('The region falls', {
                  list: [
                    'Return any flag on its dome to the supply. If it was a capital, return every flag of that colour.',
                    'Set its tower to half the die rolled, rounded down.'
                  ],
                  notes: [EMPIRE_DECLINE]
                }),
                closing('ev-close', 'Does that region have an open order?', true)
              ]),
              opt('no', 'No', [table('The Invasion fails', { text: 'Nothing changes, and the Elephant does not move.' })])
            ])
          ]),
          opt('yes', 'Yes', companyAttack('foreign'))
        ], { lead: 'Answer again for each region invaded.' })
      ])
    ], { lead: 'Choose again for each tile. That clears the answers beneath it.' });
  }

  // ---- Resolving one Deploy, whoever commands: the check, then what its result brings.
  function deployFlow(id, crownCommands) {
    var DICE = 'Each officer or regiment exhausted gives 1 die. Each local alliance exhausted gives the number of dice printed on it.';
    function losses() {
      return table('Check for losses', {
        list: [
          'Each family rolls a die for each of its officers exhausted in this Deploy. Regiments are never rolled for.',
          'For each 6, that family returns one of its officers to its supply.'
        ]
      });
    }
    function result(inside) {
      var won = inside ? [
        losses(),
        table('Divide the loot', {
          list: [
            'A Company-controlled region has no tower to loot, so the loot is the minimum: £1 for each officer used that survived, plus £1, from the bank.',
            "The Commander takes £1 as the Commander's share.",
            'Each family takes £1 for each of its officers used that survived.'
          ]
        }),
        table('Impose order', { list: ['Open every order in the region.', 'Remove all unrest from it.'] })
      ] : [
        losses(),
        table('Divide the loot', {
          steps: [
            'Take from the bank £4 for each tower level of the region, plus the amount on its loot token if the token is faceup.',
            'Loot minimum: if that is less than £1 for each officer used that survived, plus £1, raise it to that.',
            "The Commander takes £1 as the Commander's share, and £1 for each of their own surviving officers.",
            'Going clockwise, each family in turn takes £1 for each of its surviving officers.',
            'If money is left, pay the bank £1 for each regiment and each local alliance used, whatever its strength.',
            "If money is still left, go round again, starting from the Commander's share."
          ],
          notes: ['Stop as soon as the money runs out.']
        }),
        table('Take trophies', {
          list: [
            'The Commander takes one trophy for each tower level of the region.',
            'Remove the tower and the dome.',
            'If the region was a capital, remove every flag that matches it.'
          ]
        }),
        table('Impose order', { text: 'Open every order in the region.' }),
        table('Form a Governorship', {
          steps: [
            "Move the region's loot token to the space above the President's box, region symbol faceup. The region now belongs to this Presidency.",
            'Place the matching Governor overlay in the region. It is now Company-controlled.',
            { only: { gg: false }, text: 'Take the matching Governor card from the unused offices and put it in the Vacant Offices box.' }
          ],
          notes: ['If the Elephant stood in that region facing another, move it to the centre of the region. It now threatens a Rebellion against the Company.']
        })
      ];
      return ask('dep-roll-' + id, 'How did the check come out?', [
        opt('success', '{1-2} Success', won),
        opt('failure', '{3-4} Failure', [
          losses(),
          table('The Deploy fails', {
            text: crownCommands ? 'Nothing else happens.' : withCrown(
              'Nothing else happens. You may try again while the Army has pieces left to exhaust.',
              'Nothing else happens. The Commander may try again while the Army has pieces left to exhaust.')
          })
        ]),
        opt('catastrophe', '{5-6} Catastrophic failure', [
          losses(),
          table('Catastrophic failure', {
            steps: [
              "The Commander's family returns half of its trophies, rounded up, to the supply.",
              "The Commander goes back to its family's supply.",
              'That Army takes no more actions this turn.'
            ]
          })
        ])
      ], { lead: 'The lowest die rolled decides.' });
    }
    return ask('dep-' + id, 'Resolving a Deploy: what kind of region is the target?', [
      opt('outside', 'Not Company-controlled', [
        table('The Deploy check', {
          list: [DICE, "Take away the region's strength: its tower levels, plus those of every other region in its empire."]
        }),
        result(false)
      ]),
      opt('inside', 'Company-controlled', [
        table('The Deploy check', {
          list: [DICE, 'A Company-controlled region takes no dice away.', 'It can be the target only while it has a closed order or unrest.']
        }),
        result(true)
      ])
    ], { lead: 'Choose again for each Deploy.' });
  }

  // ---------------------------------------------------------------- Presidencies

  var NO_ALLIANCE = 'It buys no local alliance.';
  var CHEAP_ALLIANCE = 'It tries to buy the cheapest local alliance it can afford.';
  var DEAR_ALLIANCE = 'It tries to buy the most expensive local alliance it can afford.';

  // Who is President decides which favors about local alliances can be had: it is asked at the top of the
  // same page, so a favor that needs the other kind of President is not shown.
  function presidentIs(id, who) { return { held: { by: who, of: ['pres-' + id] } }; }
  function vacantPresident(id) { var a = {}; a['pres-' + id] = ['vacant']; return a; }
  // A Crown Commander's local alliances. What it buys turns on the climate and the Army's strength.
  function alliances(id, text, o) {
    var n = crown('Local alliances', {
      text: text,
      notes: ['The President pays and must consent. A Crown President always consents to a Crown Commander.'],
      favors: [
        fav(by('bull stag lion', -2, 'bear peacock', -1),
          'The Crown buys one more local alliance, of your choice. If it is buying in your Presidency, you must consent.'),
        fav(by('bull stag', null, 'lion', -1, 'bear peacock', -1), by(
          'bull stag', '',
          'lion', 'The Crown must buy a more expensive local alliance.',
          'bear peacock', 'The Crown must buy a less expensive local alliance.')),
        fav(by('bull stag', null, 'lion', -1, 'bear peacock', -2),
          'If the Crown also holds the Presidency, it buys no local alliance.', { only: presidentIs(id, ['crown']) }),
        fav(1, 'Consent to the Crown buying local alliances in your Presidency. Not on offer if you paid cubes to make it buy.', { only: presidentIs(id, ['you']) })
      ]
    });
    Object.keys(o || {}).forEach(function (k) { n[k] = o[k]; });
    // With no President there is nobody to approve an alliance: a single step says so instead.
    n.only = Object.assign({}, n.only, presidentIs(id, ['crown', 'you']));
    return n;
  }

  function presidency(id, name) {
    return {
      id: id, group: 'ops', numeral: 'IV', title: name + ' Presidency', short: name, holder: 'pres-' + id,
      intro: 'The President decides the order in which the Governors, the Commander and the Trade action go.',
      nodes: [
        table('Firms trading here', {
          only: { dereg: true },
          text: 'Before anything else, every firm whose strategy names this Presidency reveals it and rolls for trade.'
        }),
        branch('pres-' + id, 'Who is President of ' + name + '?', [
          opt('crown', 'The Crown', [
            crown('Order of business', {
              steps: [
                'Governors act first, in the order their regions were formed.',
                'Then the Commander.',
                'Then the Crown attempts to Trade.'
              ],
              favors: [fav(-1, 'Make a single change to that order.')]
            })
          ]),
          opt('you', 'Human', [
            you('You set the order', {
              text: 'Choose when your Governors, your Commander and your Trade action go. The steps below are laid out Governors, Commander, Trade, but the order is yours.'
            })
          ]),
          opt('vacant', 'Vacant', [
            table('No President', {
              list: [
                'The Chairman decides the order of the Commander and Governors.',
                'There is no Trade action.',
                'Nobody can approve local alliances.'
              ]
            })
          ])
        ]),
        branch('gov-' + id, 'Governors in ' + name + ': who is acting?', [
          opt('crown', 'A Crown Governor', [
            crown('Administer', {
              list: tpl(by('bull', 3, 'stag lion bear', 2, 'peacock', 1), function (n) {
                return [
                  'It Administers again and again.',
                  'Its dice pool shrinks by one after every roll.',
                  'It stops once it can no longer roll at least *' + dice(n) + '*.'
                ];
              }),
              favors: [
                fav(-1, 'Raise or lower the dice the Crown needs by 1.'),
                fav(-3, 'The Crown takes no Administer actions.')
              ]
            }),
            crown('On each success', {
              list: by(
                'bull stag', [
                  'It chooses Tax.',
                  'The money goes to a Crown Presidency first.',
                  'Any remainder goes to the Company Balance.'
                ],
                'lion', ['It chooses Build Company Ship.'],
                'bear peacock', ['It chooses Commission Regiment.']),
              favors: [fav(-2, 'Choose a different result for a successful Administer.')]
            })
          ]),
          opt('you', 'A human Governor', [
            you('Administer', {
              text: 'Administer as usual with your shrinking dice pool.',
              favors: [
                fav(1, 'Add the money from a Tax result to a Crown Presidency. Once per turn for each Presidency.'),
                fav(1, 'Move a Company ship into the sea zone of a Crown Presidency.'),
                fav(1, 'Commission a regiment into the Army of a Crown Presidency. Once per turn for each Presidency.')
              ]
            })
          ]),
          opt('none', 'No Governors', [
            table('No Governors here', { text: 'Nothing to do. Move on to the Commander.' })
          ])
        ], { only: { gg: false }, lead: 'Answer again for each Governor of this Presidency.' }),
        branch('cmd-' + id, 'Who commands the Army of ' + name + '?', [
          opt('crown', 'The Crown', [
            // As Bull or Stag the Crown buys none, however strong the Army is, so there is nothing to ask.
            alliances(id, NO_ALLIANCE, { only: { climate: ['bull', 'stag'] } }),
            branch('army-' + id, 'How strong is the Army of ' + name + '?', [
              opt('0', '0', [alliances(id, NO_ALLIANCE)]),
              opt('1', '1', [alliances(id, NO_ALLIANCE)]),
              opt('2', '2', [alliances(id, by('bull stag lion', NO_ALLIANCE, 'bear peacock', DEAR_ALLIANCE))]),
              opt('3', '3 or more', [alliances(id, by('bull stag', NO_ALLIANCE, 'lion', CHEAP_ALLIANCE, 'bear peacock', DEAR_ALLIANCE))])
            ], { turn: true, only: Object.assign({ climate: ['lion', 'bear', 'peacock'] }, presidentIs(id, ['crown', 'you'])) }),
            crown('Local alliances', {
              only: { ans: vacantPresident(id) },
              text: 'With no President, nobody can approve a local alliance. The Crown buys none.'
            }),
            crown('Choose a target', {
              ladder: {
                lead: 'It Deploys in the first of these it can',
                rungs: by(
                  'bull stag', [
                    "The Presidency's home region, if it has closed orders.",
                    'A Company-controlled region of this Presidency with closed orders.',
                    'The home region, if the Company does not control it.',
                    'A region the Company does not control that borders a Company-controlled region.'
                  ],
                  'lion bear peacock', [
                    'The home region, if the Company does not control it.',
                    'A region the Company does not control that borders a Company-controlled region of this Presidency.',
                    'A Company-controlled region of this Presidency with closed orders.'
                  ]),
                end: 'None of these: it does not Deploy.'
              },
              ties: ['region'],
              favors: [fav(-2, 'Choose a valid region for the Crown to Deploy in.')]
            }),
            crown('Muster and roll', {
              list: tpl(by('bull', [6, 2], 'stag', [5, 3], 'lion', [4, 4], 'bear', [3, 5], 'peacock', [2, 6]), function (n) {
                return [
                  'In a region the Company does not control: *' + dice(n[0]) + '*.',
                  'In a Company-controlled region: *' + dice(n[1]) + '*.',
                  'It exhausts pieces to match that number exactly: local alliances first, then Crown officers, then player officers, then regiments.',
                  'If it cannot roll that many, it does not Deploy.'
                ];
              }),
              favors: [
                fav(-1, 'Raise or lower the dice the Crown needs by 1.'),
                fav('-X', 'After the pieces are exhausted and before the roll, swap exhausted pieces for ones that were not.', {
                  x: 'X is the strength you swap. A local alliance of strength X counts as X pieces.'
                })
              ]
            }),
            deployFlow(id, true),
            crown('Deploy again?', {
              text: by(
                'bull stag lion', 'It does not Deploy again.',
                'bear peacock', 'It tries to Deploy again.'),
              favors: [
                fav(by('bull stag', -2, 'lion', -1, 'bear peacock', -1), by(
                  'bull stag lion', 'The Crown Deploys again.',
                  'bear peacock', 'The Crown does not Deploy again.'))
              ]
            })
          ]),
          opt('you', 'Human', [
            you('Local alliances', {
              only: presidentIs(id, ['crown', 'you']),
              text: "Buying one needs the President's consent, and the President's treasury pays.",
              favors: [
                fav(by('bull stag', -2, 'lion', -1, 'bear peacock', 0), 'A Crown President consents to your buying a local alliance.', { only: presidentIs(id, ['crown']) })
              ]
            }),
            you('Local alliances', {
              only: { ans: vacantPresident(id) },
              text: 'With no President, nobody can approve a local alliance. You cannot buy one.'
            }),
            you('Deploy', {
              text: 'Deploy as often as you wish and can afford.',
              favors: [
                fav(by('bull stag', null, 'lion bear peacock', 1),
                  'Succeed at a Deploy in a region the Company does not control, using at least one Crown officer.'),
                fav(by('bull stag lion', 1, 'bear peacock', null),
                  'Succeed at a Deploy in a Company-controlled region of a Crown Presidency that has at least one Crown writer.')
              ]
            }),
            deployFlow(id, false)
          ]),
          opt('vacant', 'Vacant', [
            table('No Commander', { text: 'This Army takes no actions.' })
          ])
        ]),
        branch('pres-' + id, 'Trade in ' + name, [
          opt('crown', 'Crown President', [
            crown('Trade: the roll', {
              list: tpl(by('bull', 2, 'stag', 3, 'lion', 4, 'bear', 5, 'peacock', 6), function (n) {
                return [
                  'The Crown spends whatever it takes to roll at least *' + dice(n) + '*. That number is a minimum.',
                  'If it cannot pay for that many, it does not trade.',
                  'Each region it declares beyond the home region costs it a die.',
                  'It aims first for the most valuable trade route.',
                  'It trades in fewer regions only if that is the only way to reach its minimum.',
                  'If money is left in the treasury, it adds up to £3 more to the roll.'
                ];
              }),
              favors: [fav(-1, 'Raise or lower the dice the Crown needs by 1.')]
            }),
            crown('Trade: filling orders', {
              list: mode(
                [
                  'It fills the most valuable route it can.',
                  'It places its own writers first, then yours.',
                  'Between your writers the Button decides each time.'
                ],
                [
                  'It fills the most valuable route it can.',
                  'It places its own writers first, then yours.'
                ]),
              ladder: {
                lead: 'Between routes of equal value it prefers',
                rungs: [
                  'Orders in the home region.',
                  'Then the orders closest to the home region.',
                  'Then the most southerly of orders equally far away.'
                ]
              },
              ties: ['button'],
              favors: [fav(-1, 'The Crown places your writer instead of another.')]
            })
          ]),
          opt('you', 'Human President', [
            you('Trade', {
              text: 'Trade as usual.',
              favors: [
                fav('+X', 'Place Crown writers when you fill orders. This applies every time, even when you had no other choice.', {
                  must: true, x: 'X is the number of Crown writers you place.'
                })
              ]
            })
          ]),
          opt('vacant', 'Vacant', [
            table('No Trade', { text: 'With no President, this Presidency does not trade.' })
          ])
        ], { echo: true, wait: 'Choose the President, above, to see the steps.' })
      ]
    };
  }

  // The Crown's treasury buys it extra votes in Parliament: [answer id, label, extra votes].
  var TREASURY = [
    ['0', '£0 to £3', 0], ['4', '£4 to £6', 1], ['7', '£7 to £10', 2], ['11', '£11 to £14', 3], ['15', '£15 or more', 4]
  ];
  function treasuryQuestion() {
    return branch('crown-money', "How much is in the Crown's family treasury?",
      TREASURY.map(function (t) { return opt(t[0], t[1]); }),
      { turn: true, lead: 'Unlike a player, the Crown receives extra votes for the size of its treasury.' });
  }
  function treasuryVotes() {
    var votes = {};
    TREASURY.forEach(function (t) { votes[t[0]] = t[2]; });
    return votes;
  }
  // The solo adjustment when the Company fails, by the turn it failed on.
  var FAILURE_TABLE = scen({
    '1710': { grid: true, head: ['Turn', '1', '2', '3', '4', '5', '6', '7', '8'], rows: [['Points', '-5', '-4', '-3', '-2', '-1', '0', '0', '0']] },
    long: { grid: true, head: ['Turn', '1', '2', '3', '4', '5', '6', '7', '8'], rows: [['Points', '-5', '-4', '-3', '-2', '-1', '0', '0', '0']] },
    '1758': { grid: true, head: ['Turn', '3', '4', '5', '6', '7'], rows: [['Points', '-5', '-4', '-3', '-2', '-1']] },
    '1813': { grid: true, head: ['Turn', '5', '6', '7', '8'], rows: [['Points', '-4', '-3', '-2', '-1']] }
  });

  // The Power Award, from the End Game Scoring table printed on the board: the victory points for the most
  // power and for the second most, by the turn the game ended on. Asked as a question, so that only the row
  // that applies is shown.
  var POWER_AWARD = [
    { id: '1-3', label: 'Turn 1, 2 or 3', first: 3, second: 1 },
    { id: '4-6', label: 'Turn 4, 5 or 6', first: 5, second: 2 },
    { id: '7-8', label: 'Turn 7 or 8', first: 8, second: 4 }
  ];
  function points(n) { return '*' + n + '* victory point' + (n === 1 ? '' : 's'); }
  function powerAward() {
    return branch('final-turn', 'Which turn did the game end on?', POWER_AWARD.map(function (a) {
      return opt(a.id, a.label, [
        table('Power Award', {
          list: mode(
            [
              'Most power: ' + points(a.first) + '.',
              'Second-most power: ' + points(a.second) + '.'
            ],
            [
              'Most power: ' + points(a.first) + '.',
              'Second-most power: nothing. In a solo game only first place scores.'
            ]),
          notes: [
            { only: NOT_SOLO, text: 'A tie for the most: each tied family scores ' + a.second + ' instead, and nobody else scores.' },
            { only: NOT_SOLO, text: 'A tie for second: nobody scores for second.' }
          ]
        })
      ]);
    }), { lead: 'This sets the Power Award.' });
  }

  // ---------------------------------------------------------------- The stops

  // ---- What the Crown's game and the game without it share.
  var CREDIT = {
    game: 'An unofficial player aid for [John Company (second edition)](https://wehrlegig.com/products/john-company-second-edition), designed by Cole Wehrle and published by Wehrlegig Games.',
    licence: 'The game is licensed under [Creative Commons BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/).',
    page: 'This page was made by Andy Moore. Send feedback through [andymoore.dev](https://andymoore.dev).'
  };
  function scenarioLayout(more) {
    more = more || [];
    return table('Lay out the scenario', {
      list: scen({
        '1710': [
          'Follow the scenario card for Standing, Debt, treasuries, regiments, Company ships and the map.',
          'Passed at the start: Royal Protection.'
        ].concat(more),
        long: [
          'Follow the scenario card for Standing, Debt, treasuries, regiments, Company ships and the map.',
          'Passed at the start: Royal Protection.',
          "If the vote to deregulate passes later, switch Deregulation to In effect, here or on the vote's own stop."
        ].concat(more),
        '1758': [
          'Follow the scenario card for Standing, Debt, treasuries, regiments, Company ships and the map.',
          'Passed at the start: Calico Acts.',
          "If the vote to deregulate passes later, switch Deregulation to In effect, here or on the vote's own stop."
        ].concat(more),
        '1813': [
          'Follow the scenario card for Standing, Debt, treasuries, regiments, Company ships and the map.',
          'Passed at the start: Military Oversight, Calico Acts and Deregulation.',
          'The Governor General law goes back in the box.'
        ].concat(more)
      })
    });
  }

  function deregVote() {
    return branch('dereg-vote', 'How did the vote go?', [
      opt('none', 'No vote', [
        table('No vote this turn', { text: 'Move on to the London Season.' })
      ]),
      opt('pass', 'It passed', [
        table('Deregulation passes', {
          steps: [
            'Lower Company Debt one space for every two Debt.',
            'Move Standing to the space marked S.',
            'The Prime Minister takes a passed-law token.',
            'Deregulation is now in effect: switch it on below.'
          ]
        }),
        setting('dereg')
      ]),
      opt('fail', 'It failed', [
        table('Deregulation fails', {
          list: [
            'Place or flip the Company share victory point token in the Court.',
            'Shares can never be worth more than 3 either way.',
            'The Prime Minister stays in power.',
            'The law is kept for a later vote.'
          ]
        })
      ])
    ], { turn: true });
  }

  function newShares() {
    return table('New Company shares', {
      steps: [
        'For each Company Debt, move the rightmost family member on the Stock Exchange into the Court and lower Debt by one.',
        'When the Debt is gone, slide the remaining pieces as far right as they will go.'
      ]
    });
  }

  function lastTurn() {
    return branch('last-turn', 'Was this the final turn of the game?', [
      opt('no', 'No', [
        table('Refresh', {
          list: [
            'Return writers to their Presidencies.',
            'Return filled-order tokens and Presidency dividers to the supply.',
            'Return extra ships to the supply.',
            'Exhausted officers and regiments become active. Active local alliances are exhausted.',
            'Advance the turn marker.'
          ]
        })
      ]),
      opt('yes', 'Yes', [
        table('The game is over', {
          text: 'Skip the Refresh and go to Final Scoring.',
          link: { to: 'scoring', label: 'Final Scoring' }
        })
      ])
    ], { turn: true });
  }
  // ================================================================ three or more players
  // With three or more players the Crown is not in the game. MULTI holds what each stop shows then: the
  // ordinary rules of the phase, paraphrased from the Rules of Play, with a question wherever the board
  // or a roll decides what happens next. A stop that is not listed here is not part of that game.

  // A success check and its three results.
  function check(id, q, success, failure, catastrophe, o) {
    var n = ask(id, q, [
      opt('success', '{1-2} Success', success),
      opt('failure', '{3-4} Failure', failure),
      opt('catastrophe', '{5-6} Catastrophic failure', catastrophe)
    ], { lead: 'The lowest die rolled decides.' });
    Object.keys(o || {}).forEach(function (k) { n[k] = o[k]; });
    return n;
  }
  // What a catastrophic failure costs the office that rolled it.
  function dismissed(holder, more) {
    return table('Catastrophic failure', {
      steps: [
        'The ' + holder + " goes back to its family's supply.",
        'Flip the office card and put it in the Vacant Offices box.',
        'Return any fatigue that was on the card to the supply.',
        'The office takes no more actions this turn.'
      ].concat(more || [])
    });
  }
  // An office is taken to be filled until it is said to be vacant.
  function office(id, name, nodes, vacant, q, labels) {
    labels = labels || ['Filled', 'Vacant'];
    return branch(id, q || 'Is the office of ' + name + ' filled?', [
      opt('you', labels[0], nodes),
      opt('vacant', labels[1], vacant || [table('No ' + name, { text: VACANT_NOTE })])
    ], { def: 'you' });
  }
  // The new Chairman takes the chair.
  function seated(title) {
    return table(title, {
      steps: [
        'The new Chairman takes the Chairman marker.',
        'They move one of their Company shares to the Chairman slot.'
      ],
      notes: [
        'That piece still counts as a share, but it cannot be traded.',
        { only: { dereg: true }, text: 'Nor can it be used to form a firm or to invest in one.' }
      ]
    });
  }
  var CHINA_OPENS = [
    'Set the Superintendent of Trade in China overlay beside the Bengal Presidency and take its office card.',
    'The Chairman hires any writer for it at once.'
  ];
  function yesNo(id, q, yes, no, o) {
    return branch(id, q, [opt('yes', 'Yes', yes), opt('no', 'No', no)], Object.assign({ turn: true }, o));
  }

  // A Governor's Administer action, roll by roll.
  function administer(id, name) {
    var after = table('After every roll', {
      list: [
        'Lower the dice pool by one, whatever the result.',
        'The Governor may Administer again while dice remain, or stop.'
      ]
    });
    return yesNo('m-gov-' + id, 'Does ' + name + ' have a Governor?', [
      table('Governors: Administer', {
        text: 'Each Governor in turn takes as many Administer actions as it likes.',
        list: [
          "The Governor starts with a pool of dice equal to the number on its office card.",
          'Each Administer is a check rolled with every die left in the pool. There is no penalty.'
        ]
      }),
      check('m-adm-' + id, 'How did the Administer check come out?', [
        table('A successful Administer', {
          steps: [
            'The Governor takes £1 from the bank, and £1 more if its previous roll this turn was not a success.',
            'Then it chooses one of the three results below.'
          ],
          list: [
            '*Build Company Ship:* with no Company ship in the region, place one there, half built. With one already there, move it to the sea zone of this Presidency.',
            '*Commission Regiment:* place a regiment from the supply in the Army of this Presidency.',
            "*Tax:* add £2 from the bank to the Company Balance or to the President's treasury, all to one. Each Tax after this Governor's first this turn adds one unrest to the region."
          ]
        }),
        after
      ], [
        table('A failed Administer', { text: 'Add one unrest to the region.' }),
        after
      ], [
        table('A failed Administer', { text: 'Add one unrest to the region.' }),
        dismissed('Governor')
      ], { lead: 'Choose again for each Administer action. The lowest die rolled decides.' })
    ], [
      table('No Governors here', { text: 'Nothing to do. Move on to the Commander.' })
    ], { turn: false, only: { gg: false } });
  }

  // The President's Trade action.
  function tradeAction(id, name) {
    return [
      table('Trade', {
        text: 'The President may Trade at any point in the order, so long as it does not interrupt another position.',
        steps: [
          'Declare the regions to trade in. The home region must be one of them.',
          'Buy dice at £1 each from the Presidency treasury.',
          'Take away one die for each region declared beyond the home region.',
          'Roll.'
        ],
        notes: [
          'A region cannot be declared if there are not ships enough to reach it, or a closed order blocks the way.',
          "No President may fill an order in another Presidency's home region, even a vacant one."
        ]
      }),
      check('m-trade-' + id, 'How did the Trade check come out?', [
        table('Fill orders', {
          steps: [
            "Place one writer of this Presidency on an open, empty order for each ship in the Presidency's sea zone.",
            'The first writer goes on the home port, the order marked with a thick black line.',
            'Each writer after that goes next to one already placed, and only in the declared regions.',
            'Place as many as possible.',
            'Raise the Company Balance by the value of each order filled.'
          ],
          notes: [
            'Out of writers with ships to spare: mark the orders with filled-order tokens instead.',
            'A writer placed next to a writer of another Presidency: put a Presidency divider on the connection.',
            { only: { dereg: true }, text: "The President's initiative is the ships in the sea zone, less the 1s and 2s rolled. Firms that traded here and the Company fill orders from the lowest initiative to the highest, and the President settles ties." },
            { only: { dereg: true }, text: 'An order a firm has already filled this turn pays half its value, rounded down.' }
          ]
        }),
        table('Pay the traders', {
          list: [
            'The President takes £1 from the bank for each order filled.',
            'Each player takes £1 from the bank for each of their writers placed on an order.'
          ],
          notes: ['A President trades successfully once a turn at most.']
        })
      ], [
        table('The Trade fails', {
          text: "The President may try again later in this Presidency's operations, if the treasury can pay for another check."
        })
      ], [
        dismissed('President', ['With no President, the Chairman sets the order of whatever is left to do in ' + name + '.'])
      ])
    ];
  }

  function presidencyMulti(id, name) {
    var noPresident = {}; noPresident['pres-' + id] = ['vacant'];
    return {
      intro: 'The President decides the order in which the Governors, the Commander and the Trade action go.',
      nodes: [
        table('Firms trading here', {
          only: { dereg: true },
          steps: [
            'Before anything else, every firm whose strategy names this Presidency reveals it.',
            'Each rolls one die for every £1 it bid, and pays the bid to the bank.',
            'With at least one 1 or 2 rolled, the firm may trade. Its initiative is its ships less the 1s and 2s rolled.',
            'Orders are filled later, once the President has made a successful Trade roll.',
            'If the President is vacant or does not trade, the firms fill their orders once the Commander and the Governors have had the chance to act, and the Chairman settles ties in initiative.'
          ],
          notes: [
            'A firm fills up to one more order than it has ships, starting from the home port on its strategy and tracing a path back to it through orders it has filled.',
            "It marks each with a filled-order token and adds the order's value to its India treasury. An order already filled this turn pays half, rounded down.",
            'Then it advances its Value marker one space for each £6 added to the India treasury this turn.'
          ]
        }),
        office('pres-' + id, 'President of ' + name, [
          table('Order of business', {
            list: [
              'The President chooses the order in which each Governor, the Commander and the Trade action go.',
              'Every position must be given the chance to act. None is obliged to.',
              'Each finishes all of its actions before the next begins.'
            ]
          })
        ], [
          table('No President', {
            list: [
              'The Chairman decides the order of the Commander and the Governors.',
              'There is no Trade action.',
              'Nobody can approve local alliances.'
            ]
          })
        ]),
        administer(id, name),
        office('cmd-' + id, 'Commander', [
          table('Local alliances', {
            only: { held: { by: ['you'], of: ['pres-' + id] } },
            list: [
              'The Commander may ask the President for the money to buy local alliances in this Army box.',
              "Each costs the amount printed on it, paid from the President's treasury, and moves to the top half of the box.",
              'A local alliance can be used once in the turn it is bought, for a Deploy or for a defence in the Events in India, and its strength cannot be split.'
            ]
          }),
          table('Local alliances', {
            only: { ans: noPresident },
            text: 'With no President, nobody can approve a local alliance. None can be bought.'
          }),
          table('Deploy', {
            text: 'The Commander may Deploy as often as it wishes and can afford. Each Deploy needs a target.',
            list: [
              "The Presidency's home region.",
              'A region that belongs to this Presidency.',
              'A region that borders a region belonging to this Presidency.'
            ],
            notes: [
              "Never another Presidency's home region, nor a Company-controlled region that belongs to another Presidency.",
              'A Company-controlled region can be the target only while it has a closed order or unrest.'
            ]
          }),
          deployFlow(id, false)
        ], [
          table('No Commander', { text: 'This Army takes no actions.' })
        ], 'Does the Army of ' + name + ' have a Commander?', ['Yes', 'No Commander'])
      // Trade needs a President: with none, the question at the top of the page has said so already.
      ].concat(tradeAction(id, name).map(function (n) {
        n.only = Object.assign({}, n.only, { held: { by: ['you'], of: ['pres-' + id] } });
        return n;
      }))
    };
  }

  var MULTI = {
    setup: {
      figure: null,
      notice: [
        CREDIT.game,
        'Everything here is paraphrased from the Rules of Play. ' + CREDIT.licence,
        CREDIT.page
      ],
      nodes: [
        setting('players'),
        setting('scenario'),
        setting('dereg'),
        table('Lay out the table', {
          steps: [
            'Put the board and the trays in the middle of the table.',
            'Shuffle the India event tiles and set them beside the board.',
            'Put the local alliance tiles in the Army boxes that list them.',
            'Mark £5 on the Company Balance track.',
            'Put the four power tokens on their spaces of the Power track.',
            'Each player takes a family board, its pieces and their promise cards, and marks 0 on the Victory Point track.',
            { only: { scenario: ['long', '1758', '1813'] }, text: 'For Deregulation, each player also takes their firm cubes and strategy cards.' },
            'Put each loot token in its region, £ side up.',
            'Keep the towers, domes, flags and the decks of cards within reach.'
          ]
        }),
        scenarioLayout(['Mark the starting turn on the Turn track, and point the arm of the Prime Minister dial at the matching date.']),
        table('Deal the setup cards', {
          steps: [
            'Take the player setup cards that match the scenario.',
            "With five players, add three of the scenario's extra cards. With six, add six.",
            'Shuffle them and deal them out evenly.',
            'Each player takes everything shown on their cards.'
          ],
          list: [
            'An office: put a family member on its space and take the office card.',
            'A writer, an officer or an Officer-in-Training: put a family member in the matching box.',
            'A Commander: put a family member in the Commander slot of that Army. A Commander has no office card.',
            'A share: put a family member in the Court of Directors.',
            'A shipyard: take one, and put its ship in the sea zone shown, or on the shipyard if it is unfitted.',
            'A workshop: take one.',
            'A luxury: take one and score 2 victory points for it.',
            'Cash: take it from the bank.'
          ],
          notes: ['Draft variant: once the cards are dealt, each player keeps one and passes the rest to the left, until none are left.']
        }),
        table('Finish the setup', {
          steps: [
            'Set the office cards nobody holds beside the board.',
            'Shuffle the prestige and blackmail cards together and deal three as the London Season display: prestige cards faceup, blackmail cards facedown.',
            'Shuffle the law cards that are left and set the deck beside the board.'
          ]
        }),
        table('Deals between players', {
          text: 'This is a game of negotiation. Most things can change hands at any time.',
          list: [
            'Can be traded: enterprises, facedown blackmail cards, family cash, shares and promise cards.',
            'Cannot be traded: officeholders, writers, officers, pieces on prizes, spouses, passed laws, played blackmail cards, the Prime Minister dial and trophies.',
            "The Chairman's own share cannot be traded.",
            'A deal that changes hands on the spot is binding. Any other is not.',
            'Nothing that changes hands works twice in the same turn.',
            'A promise card can be called in to make its guarantor keep it, though never once the game is over.'
          ]
        })
      ]
    },

    deregulate: {
      nodes: [
        table('Is a vote due?', {
          text: 'Look at the Company Standing and Company Debt markers.',
          list: [
            'Either marker on a lined space: the Prime Minister may call the vote.',
            'Either marker on a starred space: the Prime Minister must call it.',
            'Neither: there is no vote. Move on to the London Season.'
          ]
        }),
        table('How the vote runs', {
          list: [
            'It is voted on like any other law, starting with the Prime Minister.',
            'It has no policy.',
            'The Prime Minister may vote against it.'
          ]
        }),
        deregVote()
      ]
    },

    london: {
      nodes: [
        table('Attrition', {
          text: 'Everyone rolls at the same time.',
          steps: [
            'Roll one die for each occupied office card.',
            'For each fatigue on the card, add 1 to the number rolled.',
            'For the Chairman, add 1 more to the number rolled.'
          ],
          list: [
            '{1-2} Nothing happens.',
            '{3-4} Add a fatigue to the office.',
            '{5+} The officeholder retires.'
          ]
        }),
        table('When an officeholder retires', {
          steps: [
            'Move the family member to the Pensioners box.',
            'Flip the office card to its vacant side and put it in the Vacant Offices box.',
            'Return any fatigue that was on the card to the supply.'
          ]
        }),
        table('Retirements', {
          text: 'Starting with the Chairman and going clockwise, each player may retire their pensioners. If the Chairman has just retired, start with the former Chairman.',
          steps: [
            'Choose a prize for the pensioner.',
            'Set its cost beside your play area. It is paid to the bank when the season closes.',
            'Move the pensioner onto the prize.',
            'Score the victory points it shows.'
          ],
          notes: [
            'Most prizes also carry an upkeep, paid in the Upkeep phase, and window icons, which a window tax makes you pay for.',
            "A spouse's retirement discount lowers the cost, once each London Season."
          ]
        }),
        table('Special retirement', {
          only: { dereg: true },
          list: [
            'Each player with at least one firm share may take one more retirement, using a piece from their supply in place of a pensioner.',
            'It may cost no more than the highest total dividend paid by a firm they hold a share in.',
            'A firm whose dividend cube is unplaced or on zero cannot be used.',
            'One special retirement at most, however many firms.'
          ]
        }),
        table('Prestige cards', {
          list: [
            'Each player who retired someone this turn must take or discard one card from the London Season display.',
            'Whoever spent the most on retirements goes first.',
            "Ties go to the most window icons, this turn's retirements included, then clockwise from the Prime Minister.",
            'The player choosing may peek at any blackmail card in the display.',
            'If the display runs out, the players still to choose are skipped.'
          ]
        }),
        table('Close the season', {
          list: [
            'Discard what is left in the display.',
            'Deal three new cards, blackmail facedown. Do this even if no card was taken.',
            'Return any family members still in the Pensioners box to their supplies.',
            "Pay the bank for this turn's retirements."
          ]
        })
      ]
    },

    family: {
      intro: 'Each player takes one family action. Then Company Debt may turn pieces on the Stock Exchange into shares.',
      nodes: [
        table('Take turns', {
          list: [
            'Start with the Chairman and go clockwise.',
            'Each player chooses one family action and puts their opportunity marker on it.',
            'If the marker was already on that action when the phase began, the player takes it twice.'
          ]
        }),
        table('The six family actions', {
          list: [
            '*Enlist Writer:* put a family member in one of the three Writers boxes.',
            '*Enlist Officer:* put a family member in the Officers-in-Training box.',
            '*Seek Share:* put a family member on an empty space of the Stock Exchange and pay the bank the price on that space.',
            '*Purchase Shipyard:* pay £2 and take a shipyard, with its ship on it.',
            '*Purchase Workshop:* pay £5 and take a workshop.',
            '*Purchase Luxury:* pay £4, take a luxury and score 2 victory points.'
          ]
        }),
        yesNo('m-fam-vacant', 'Are four or more offices vacant?', [
          table('An extra writer', {
            text: 'Each player who takes Enlist Writer may place one more writer, once this turn.'
          })
        ], []),
        yesNo('m-fam-law', 'Does a passed law grant an extra family action?', [
          table('Extra action', {
            list: [
              'After their own action, each player may take the action named on the law.',
              'Only the most recently passed extra action can be used.',
              'The opportunity marker never doubles it, and does not move to it.'
            ]
          })
        ], [], { turn: false }),
        table('Short of pieces', {
          list: [
            "A player who must place a family member and has none in supply takes one back from a prize, and loses that prize's victory points.",
            'A player who can take no action at all takes none, and returns the opportunity marker to their supply.'
          ]
        }),
        newShares()
      ]
    },

    firms: {
      nodes: [
        table('Firm investments', {
          list: [
            'There is no turn order. Anyone may act at any time, and the step ends when nobody wants to do more.',
            "A firm's manager settles questions of timing within the firm. The Prime Minister settles them between firms."
          ]
        }),
        table('Company shares that cannot be used', {
          list: [
            'Weak shares: while Company Standing or Company Debt is on a lined space, no Company share may be used to form a firm or to invest.',
            'Immature shares: a Company share created this turn may not be invested, whoever holds it now.'
          ]
        }),
        table('Form a firm', {
          text: 'For a player who does not manage a firm.',
          steps: [
            'Return one of your Company shares to your supply, or flip one of your workshops to its invested side.',
            'Flip your family board to its firm charter.',
            "Put a family member from your supply in the firm's Shares box.",
            'Put one cube on the leftmost space of the Value track. The other will record dividends.',
            "Add £5 from the bank to the firm's London treasury."
          ]
        }),
        table('Invest in a firm', {
          text: "This needs the consent of the firm's manager.",
          steps: [
            'Return one of your Company shares to your supply, or flip one of your workshops to its invested side.',
            "Add £5 from the bank to the firm's London treasury.",
            "Put a family member in the firm's Shares box."
          ],
          notes: [
            'An invested workshop pays no bonus, and scores nothing if the Company fails.',
            'A firm holds ten shares at most. With ten it can still take an investment, but no new share is made.',
            "Family cash can never move into or out of a firm's treasuries."
          ]
        }),
        table('Ships for a firm', {
          list: [
            "Fit a ship from a shipyard onto the firm's charter: £3 from the London treasury, with the consent of the shipyard's owner.",
            "Buy a player-owned ship out of the Company, with its owner's consent: £3 if it is unfatigued, £2 if it is fatigued. The money goes to the Manager of Shipping's treasury.",
            'A firm cannot take Company ships or extra ships.'
          ]
        }),
        table('Hostile takeover', {
          text: "For a player who manages no firm and has the consent of players holding a majority of a firm's shares.",
          steps: [
            'Flip your board to its firm charter.',
            "Put your two cubes on the same spaces as that firm's.",
            'Move its ships, treasuries and shares to your board.',
            'The former manager takes back their cubes and flips their board to its family side.'
          ]
        }),
        table('Mergers', {
          list: [
            'Any number of firms may merge, if every shareholder of every firm involved consents.',
            'The firm with the highest value remains. If they are tied, the players choose among those tied.',
            'The others hand over their treasuries, shares and ships, and flip back to their family side.',
            "Shares may change hands as part of the deal. Shares beyond ten go back to their owners' supplies, with their consent.",
            'The whole deal is one immediate transfer, so it is binding.'
          ]
        }),
        table('Firm strategy', {
          text: 'When the investing is done, every manager decides in secret and at the same time.',
          steps: [
            'Choose a sea zone and its home port by placing the matching strategy card facedown. This needs at least one ship, though the home port may be closed.',
            "Put the money to spend on trade, taken from the firm's London treasury, on the matching box of the firm board, and keep it covered.",
            'When everyone is ready, reveal the money. The cards stay facedown.'
          ],
          notes: [
            'Hobnob: the firm does not trade and pays no dividends, though it still pays expenses. No money goes on it, and the firm keeps its dividend marker where it is.',
            'A firm gets one trade attempt a turn.'
          ]
        })
      ]
    },

    hiring: {
      nodes: [
        table('How hiring works', {
          list: [
            'Offices are filled in ascending order of the number on the back of the office card.',
            'The back of the card names the office that hires and the pool of candidates.',
            'The family member hired moves to the office, and its player takes the office card.'
          ]
        }),
        table('Nepotism', {
          list: [
            'To hire your own family member you need the spoken consent of every other player with a candidate in the pool.',
            'This does not apply to electing the Chairman.'
          ]
        }),
        table('Promotions', {
          steps: [
            'When an officeholder is promoted, flip the card of the office left behind and add it to the vacant offices, in its place in the order.',
            'Move any fatigue from the old card to the new one.'
          ]
        }),
        table('No candidates, or nobody to hire', {
          text: 'An office with no eligible candidate, or whose hiring office is vacant, is skipped. It stays vacant for the turn, takes no actions and hires nobody.'
        }),
        branch('m-court', 'Chairman election: can a candidate win the support of a majority of Company shares?', [
          opt('yes', 'Yes', [
            seated('A Chairman is elected')
          ]),
          opt('no', 'No', [
            table('The former Chairman chooses', {
              list: [
                'The former Chairman picks any player with at least one Company share, themselves included.',
                'The Nepotism rule does not apply.'
              ]
            }),
            seated('The new Chairman')
          ]),
          opt('empty', 'The Court is empty', [
            table('An empty Court', {
              steps: [
                'The former Chairman becomes Chairman again.',
                'They put a family member from their supply in the Chairman slot.',
                'With none in supply, they must take one from a prize if they can.'
              ],
              notes: ['If they cannot do that either, there is no Chairman this turn.']
            })
          ])
        ], {
          turn: true,
          lead: "Only when the Chairman's office is vacant. The former Chairman announces how many shares make a majority: more than half of them. Any player with a share may stand, and the election ends the moment a candidate has that many shares behind them."
        }),
        table('Who hires whom', {
          list: [
            { only: { gg: false }, text: '*Director of Trade:* the Chairman hires any officeholder except the Chairman or a Governor. If every office is vacant, any writer.' },
            { only: { gg: true }, text: '*Governor General:* the Chairman hires any officeholder except the Chairman. If every office is vacant, any writer.' },
            '*Manager of Shipping:* the Chairman hires any writer.',
            '*Military Affairs:* the Chairman hires any Commander. With no Commanders, any officer. With no officers, anyone in the Officers-in-Training box.',
            { only: { gg: false }, text: '*Presidents:* the Director of Trade hires any writer or Governor of that Presidency.' },
            { only: { gg: true }, text: '*Presidents:* the Governor General hires any writer of that Presidency.' },
            { only: { gg: false }, text: '*Governors:* the President of that Presidency hires any writer or officer in the region.' },
            { only: { china: true }, text: '*Superintendent of Trade in China:* the Chairman hires any writer.' }
          ],
          notes: ['A Commander is neither an officeholder nor an officer.']
        })
      ]
    },

    chairman: {
      holder: null,
      intro: 'First office on the ribbon. The Chairman also keeps the phase moving, calling on each office in its turn.',
      nodes: [
        table('Company Operation', {
          list: [
            'Offices act in order along the red ribbon, left to right, starting with the Chairman.',
            'A vacant office is skipped.',
            'No dead actions: nobody may take an action that could have no effect, or no chance of success.'
          ]
        }),
        table('Success checks', {
          text: 'Most actions in India need a check.',
          steps: [
            'Decide what to spend or exhaust, and gather that many dice.',
            'Take away dice for any penalty.',
            'Roll. The lowest die decides.'
          ],
          list: [
            '{1-2} Success.',
            '{3-4} Failure. The check may be tried again if the resources are there.',
            "{5-6} Catastrophic failure. The officeholder goes back to its family's supply, the office falls vacant, and it takes no more actions."
          ],
          notes: ["Money spent on a check comes from the office's treasury and goes to the bank."]
        }),
        table('Seek debt', {
          list: [
            'The Chairman may advance Company Debt up to three times.',
            'Each advance adds £5 to the Company Balance.',
            'Each advance beyond the third needs the consent of players holding a majority of Company shares. The Chairman counts as a share.',
            'Debt cannot go past the end of its track.'
          ]
        }),
        table('Allocate the Company Balance', {
          list: [
            "The Chairman must hand out the whole Balance among the other offices' treasuries.",
            'Debt may be raised while allocating, within the same limits.'
          ]
        })
      ]
    },

    trade: {
      nodes: [
        office('trade', 'Director of Trade', [
          table('Special Envoy', {
            text: 'The Director may send a Special Envoy as often as it likes. Each is a check.',
            list: [
              "Buy dice at £1 each from the office's treasury.",
              'There is no penalty.'
            ]
          }),
          check('m-envoy', 'How did the Special Envoy check come out?', [
            ask('m-envoy-pick', 'What does the envoy open?', [
              opt('order', 'A closed order', [
                table('An order opens', { text: 'Open one closed order in any region the Company does not control.' })
              ]),
              opt('china', 'Trade with China', [
                table('Trade with China opens', { steps: CHINA_OPENS }),
                setting('china')
              ])
            ], { lead: 'The Director chooses: one closed order in a region the Company does not control, or trade with China if it is not open yet.' })
          ], [
            table('The envoy fails', { text: 'The Director may try again if the treasury can pay for another check.' })
          ], [
            dismissed('Director of Trade', ['It makes no transfers.'])
          ], { lead: 'Choose again for each Special Envoy. The lowest die rolled decides.' }),
          table('Two transfers', {
            list: [
              'Then the Director may make up to two transfers.',
              'Each moves one writer or one ship from a Presidency or sea zone to any other.',
              { only: { china: true }, text: 'Ships may be sent to China as though it were a sea zone.' }
            ]
          })
        ])
      ]
    },

    'governor-general': {
      nodes: [
        office('gg', 'Governor General', [
          table('Collect from the regions', { text: 'First add £3 to the Company Balance for each Company-controlled region.' }),
          table('Govern', {
            text: 'The Governor General may then try to Govern as often as it likes. Each is a check.',
            list: [
              "Buy dice at £1 each from the office's treasury.",
              'There is no penalty.',
              'Each 6 rolled puts one unrest in every Company-controlled region, whatever the result.'
            ]
          }),
          check('m-govern', 'How did the Govern check come out?', [
            table('A successful Govern', {
              steps: [
                'The Governor General takes £1 from the bank for each Company-controlled region.',
                'Then it makes one choice below for each Company-controlled region. It must choose every time.'
              ],
              list: [
                '*Shipbuilding:* place a Company ship in any sea zone, China included.',
                '*Commission Regiment:* place a regiment from the supply in any Army.',
                "*Tax:* add £2 to the Company Balance, or put £2 in any Company treasury but its own. Then place one unrest in a Company-controlled region, a different region for each Tax this turn."
              ],
              notes: ['The Governor General governs successfully once a turn at most.']
            })
          ], [
            table('A failed Govern', {
              list: [
                'Place one unrest in every Company-controlled region.',
                'The Governor General may try again if the treasury can pay for another check.'
              ]
            })
          ], [
            table('A failed Govern', { text: 'Place one unrest in every Company-controlled region.' }),
            dismissed('Governor General')
          ])
        ])
      ]
    },

    shipping: {
      nodes: [
        office('shipping', 'Manager of Shipping', [
          table('Fit, buy and lease', {
            text: 'The Manager must go on spending until £2 or less is left in the treasury. Each ship goes into a sea zone of its choice.',
            list: [
              "*Fit a ship:* £3 for a ship from a shipyard. The owner's consent is not needed.",
              '*Buy a Company ship:* £5 for a Company ship from the supply. Only when no ships are left on shipyards.',
              '*Lease an extra ship:* £2 for an extra ship from the supply. It goes back at the Refresh.'
            ],
            notes: [{ only: { china: true }, text: 'Ships may be placed in China as though it were a sea zone.' }]
          })
        ])
      ]
    },

    military: {
      nodes: [
        office('military', 'Military Affairs', [
          table('Two Army transfers', {
            list: [
              'Military Affairs may make up to two transfers.',
              'Each moves one officer or one regiment from an Army to any other.',
              'A piece that moves stays in the top half of the Army box.'
            ]
          }),
          table('Assign the Officers-in-Training', {
            text: 'Every piece in the Officers-in-Training box must be assigned to one of the three Armies, in the top half of its box.'
          }),
          table('Appoint Commanders', {
            text: 'For each Army, a new Commander is appointed if the slot is empty, or if another player now has more pieces in that Army than the Commander\'s player.',
            steps: [
              'Choose a player from among those with the most pieces in that Army.',
              "Move one of that player's officers to the Commander slot.",
              'A Commander who is replaced goes back to the top half of the Army box as an officer.'
            ],
            notes: ['This is not hiring, so the Nepotism rule does not apply.']
          })
        ])
      ]
    },

    bombay: presidencyMulti('bombay', 'Bombay'),
    madras: presidencyMulti('madras', 'Madras'),
    bengal: presidencyMulti('bengal', 'Bengal'),

    china: {
      nodes: [
        office('china', 'Superintendent of Trade in China', [
          table('Trade in China', {
            list: [
              'The Superintendent may try once, with one die for each ship in China.',
              'It cannot try at all unless a Company-controlled region has an export icon.'
            ]
          }),
          check('m-china', 'How did the check come out?', [
            table('The trade succeeds', {
              list: [
                'Add £4 to the Company Balance for each export icon in Company-controlled regions.',
                'The Superintendent takes £1 from the bank for each of those icons.'
              ]
            })
          ], [
            table('The trade fails', { text: 'There is no second attempt this turn.' })
          ], [
            dismissed('Superintendent')
          ])
        ])
      ]
    },

    bonuses: {
      intro: 'Every player collects.',
      nodes: [
        table('Collect bonuses', {
          text: 'Each player takes £1 from the bank for each of these they own.',
          list: [
            'Each shipyard whose ship has been fitted.',
            'Each workshop.'
          ],
          notes: [{ only: { dereg: true }, text: 'A workshop invested in a firm pays nothing.' }]
        })
      ]
    },

    revenue: {
      nodes: [
        table('Firms settle first', {
          only: { dereg: true },
          text: 'Before the Company pays anything, each firm pays its expenses and then any dividends.',
          list: [
            'Firms that traded go first, in initiative order. Then the rest.',
            "Ties go to the manager with the most window icons, then clockwise from the Prime Minister."
          ]
        }),
        table('Firm expenses', {
          only: { dereg: true },
          text: "Paid from the firm's London treasury, its India treasury, or both.",
          list: [
            "£1 for each ship on the firm's charter.",
            "£1 for each share in the firm, or the firm's value in pounds if that is more."
          ]
        }),
        yesNo('m-firm-pay', 'Can every firm pay its expenses?', [], [
          table('A firm that cannot pay', {
            text: 'It is dissolved, unless one of these saves it.',
            list: [
              '*Emergency investment:* any player may invest in it as in the Firms phase. Once the expenses are paid, whatever cash is left is lost, and the firm loses one space of value for each such investment.',
              "*Emergency merger:* it may merge with one other firm, which first pays its own expenses and then what this firm still owes."
            ]
          }),
          table('Dissolving a firm', {
            steps: [
              "Move each of its shares to Debtor's Prison. Each piece there costs its owner 1 victory point.",
              'Return its ships to their shipyards.',
              'The manager flips the charter back to its family side.'
            ],
            notes: ['Workshops invested in the firm stay on their invested side for the rest of the game.']
          })
        ], { only: { dereg: true } }),
        table('Firm dividends', {
          only: { dereg: true },
          text: "The manager may pay any number of dividends, from the India treasury only.",
          steps: [
            'Each dividend pays £1 for each share to its owner, and £1 to the manager.',
            'A shareholder may pass up payment on any of their shares, if the manager consents.',
            "Record the total paid with the firm's dividend cube on the Company Balance track.",
            'Move what is left in the India treasury to the London treasury.'
          ],
          notes: ['A firm that chose Hobnob pays no dividend and leaves its dividend cube where it is.']
        }),
        table('Company expenses', {
          text: 'Lower the Company Balance by £1 for each of these.',
          list: [
            'Each Company Debt.',
            'Each regiment in an Army.',
            'Each officer in an Army, Commanders excepted.',
            'Each ship in the three sea zones.'
          ]
        }),
        yesNo('loans', 'Can the Company pay its expenses in full?', [], [
          table('Emergency loans', {
            steps: [
              'Take emergency loans until the expenses are paid. Each adds £5 to the Balance and one Company Debt.',
              'Set the Company Balance to zero.'
            ],
            list: [
              'One or two loans: Standing drops one space.',
              'Three or more loans: Standing drops two spaces.'
            ],
            notes: [
              'With Debt already at the end of its track, the loans are still taken, but the marker does not move.',
              'Debt added by these loans costs nothing more this turn.'
            ]
          })
        ]),
        branch('expect', 'Is the Company Balance below the Expectations value under the Standing marker?', [
          opt('yes', 'Yes, below', [
            table('Expectations missed', { text: 'Lower Company Standing one space.' })
          ]),
          opt('no', 'No', [
            table('Expectations met', { text: 'Company Standing stays where it is.' })
          ])
        ], { turn: true }),
        table('Dividends', {
          text: 'The Chairman may pay any number of dividends.',
          list: [
            'Each dividend costs the Company Balance £1 for every Company share.',
            'Each player takes £1 from the bank for each of their shares. The Chairman counts as a share.',
            'If more was paid in dividends this turn than the Expectations value, raise Standing one space.'
          ]
        }),
        table('If Standing reaches the leftmost space', {
          text: 'The Company has failed. The game ends at once: go to Final Scoring.',
          link: { to: 'scoring', label: 'Final Scoring' }
        })
      ]
    },

    events: {},

    parliament: {
      intro: 'The Prime Minister chooses a law and a policy, and then everyone votes.',
      nodes: [
        table('Choose the law', {
          steps: [
            'The Prime Minister reveals law cards one at a time, up to three, and selects one. The others are discarded.',
            'A dilemma ends the drawing at once and must be selected.'
          ],
          notes: ['The table may talk over each law before the next is drawn.']
        }),
        table('Choose the policy', {
          steps: [
            'The Prime Minister turns the arm of the dial clockwise or the other way.',
            'It stops at the first space that matches the icon at the foot of the law.'
          ],
          list: [
            '*Tax:* each player pays £1 for each of the target they own. One they cannot pay for goes back to its supply, the Chairman included.',
            '*Window tax,* where the space shows a window: each player also pays £1 for each window icon on their enterprises and on the prizes their family members hold, or returns the piece.',
            '*Bonus:* each player takes £1 from the bank for each of the target they own.',
            "*Power:* swap the target's Power marker with the next one above it. If it is already highest, swap any two of the others."
          ],
          notes: ['A policy takes effect only if the law passes. If it fails, the new Prime Minister moves it first.']
        }),
        table('Open the debate', {
          list: [
            'The Prime Minister reads the law aloud.',
            'Mark its starting support, printed at the bottom right of the card, on the Votes track.',
            'Allow some time for debate.'
          ]
        }),
        table('Vote', {
          steps: [
            'Starting with the Prime Minister and going clockwise, each player may vote.',
            'After each round the Prime Minister either calls another or stops and resolves the vote.',
            'A round in which nobody voted ends the voting.'
          ],
          list: [
            'Each £1 spent from the family treasury is one vote.',
            'Each card in your play area is worth its vote icons. Turn the card to show it has been used.',
            'Every vote moves the Votes marker one space, for or against. There is no limit.'
          ]
        }),
        table('The Opposition', {
          list: [
            'A player who votes against the law joins the Opposition, and cannot vote for it afterwards.',
            'A player who voted for it may still turn against it later.',
            'Whoever has cast the most votes against is the Opposition Leader. In a tie the marker stays where it is.',
            'With their consent, votes may be cast on behalf of a player who is in the Opposition or commits to join it. They count towards that player\'s total.',
            "The Prime Minister cannot vote against the law, nor consent to their enterprises doing so, unless their promise to vote with their enterprises is called in."
          ]
        }),
        branch('law-result', 'How did the vote go?', [
          opt('pass', 'The law passed', [
            table('The law passes', {
              steps: [
                'Put the law beside the board with the other passed laws.',
                'The Prime Minister takes a passed-law token.',
                'Resolve the selected policy.',
                'Then resolve the law.'
              ]
            }),
            branch('m-law', 'Does the law change the offices of the Company?', [
              opt('none', 'No'),
              opt('governor-general', 'Governor General', [
                table('A Governor General is appointed', {
                  steps: [
                    'Every Governor becomes a pensioner.',
                    'Remove the Governor overlays from the map, and any half-built Company ships.',
                    'The holder of the Director of Trade card swaps it for the Governor General card, with any fatigue on it.',
                    'Put the Governor General overlay on the ribbon.',
                    'The Governor cards and the Director of Trade card go back in the box.'
                  ],
                  notes: ['From now on no Governors are created. The Governor General hires the Presidents and acts where the Director of Trade did.']
                }),
                setting('gg')
              ]),
              opt('envoy-to-china', 'Envoy to China', [
                table('Trade with China opens', { steps: CHINA_OPENS }),
                setting('china')
              ])
            ], { turn: true, lead: 'Two laws change which offices act each turn.', only: { scenario: ['1710', 'long', '1758'] } })
          ]),
          opt('fail', 'The law failed', [
            table('The law fails', {
              steps: [
                'Discard the law. If it is a dilemma, resolve what it says happens if it fails.',
                'The Opposition Leader hands back the marker and takes the Prime Minister dial.',
                'The new Prime Minister moves the policy to either adjacent space and resolves it.'
              ]
            })
          ])
        ], { turn: true, lead: 'At -1 support or less the law fails. Otherwise it passes.' }),
        table('After the vote', {
          list: [
            'Turn the cards used for votes back upright.',
            'If the law makes the Company fail, finish resolving the vote and go to Final Scoring.'
          ]
        })
      ]
    },

    upkeep: {
      nodes: [
        table('Upkeep', {
          list: [
            'Each player pays the upkeep printed on every prize one of their family members stands on. Each is paid for separately.',
            "A family member that cannot be paid for returns to its supply, and its owner loses that prize's victory points.",
            'Money can change hands at any time, so another player may lend what is missing.'
          ]
        }),
        lastTurn()
      ]
    },

    scoring: {
      nodes: [
        table('After the game ends', {
          text: 'Nobody may negotiate, call in a promise or play a blackmail card, unless a card says otherwise.'
        }),
        table('Firms score first', {
          only: { dereg: true },
          steps: [
            "For each firm share a player owns, they score or lose the victory points shown by that firm's value. Round any fraction down once the total is added up.",
            "Each family piece in Debtor's Prison lowers its owner's score by 1.",
            'Then each shareholder may take one special retirement, whether or not the Company survived.'
          ]
        }),
        table('Count power', {
          text: "Add up each player's power.",
          list: [
            'Each enterprise and each Company share: the power shown beside its token on the Power track. The bottom two spaces are worth nothing.',
            'Each passed-law token: 1 power.',
            'The Prime Minister: 2 power.',
            'Each trophy: 1 power.',
            'Blackmail cards and the spouse that give power count too, and blackmail counts faceup or facedown.'
          ]
        }),
        powerAward(),
        branch('fate', 'Did the Company survive?', [
          opt('yes', 'It survived', [
            table('The Court', {
              list: [
                'Each Company share scores the victory points shown on the Court.',
                'Workshops score *no* victory points here. They score only when the Company fails.'
              ]
            }),
            table('Final Retirement', {
              steps: [
                'Everyone rolls for attrition.',
                'Every player retires any pensioners they have.'
              ],
              notes: ['No prestige cards are gained.']
            })
          ]),
          opt('no', 'It failed', [
            table('The Court and workshops', {
              list: [
                "Each Company share lowers its owner's score by the victory points shown on the Court.",
                'Each workshop scores 1 victory point.'
              ]
            }),
            table('Consequence of failure', { text: 'Draw one Company failure card and resolve it. There is no Final Retirement.' })
          ])
        ]),
        table('The winner', {
          list: [
            'The player with the most victory points wins. A score may be below zero.',
            'Ties go to the most window icons, then clockwise from the Prime Minister.'
          ]
        })
      ]
    }
  };

  var STOPS = [
    // ------------------------------------------------------------ Before play
    {
      id: 'setup', group: 'start', title: 'Setting up the game', short: 'Setup',
      // The Crown, drawn for this page in the manner of a Georgian satirical print. Shown here and nowhere else.
      figure: {
        src: 'img/the-crown.svg', width: 400, height: 500,
        alt: 'A satirical etching in the Georgian manner: a stout clockwork courtier in a red coat, wound by a great brass key in his back and wearing a crown too large for his wig, holds up a single red cube and admires it.',
        caption: '*The Crown;* or, an Automaton of the First Quality.'
      },
      notice: [
        CREDIT.game + ' The Crown was designed by Richard Wilkins.',
        'Everything here is paraphrased from the Crown Handbook and the Rules of Play. ' + CREDIT.licence,
        CREDIT.page
      ],
      nodes: [
        setting('players'),
        setting('scenario'),
        setting('difficulty'),
        setting('dereg'),
        table('Seat the Crown', {
          list: mode(
            [
              'Set the scenario up as a three-player game.',
              'Give the Crown the family board titled "The Crown".',
              'Give it the family members of two unused colours, 36 pieces in all.',
              'It uses up one colour before it starts on the other.'
            ],
            [
              'For setup the Crown acts like two players.',
              'Give the Crown the family board titled "The Crown".',
              'Give it the family members of two colours, 36 pieces in all.',
              'It uses up one colour before it starts on the other.'
            ])
        }),
        scenarioLayout(),
        table('Share out the promise cubes', {
          list: [
            mode(
              'Split the 12 red promise cubes evenly: 4 for the Crown and 4 for each of you.',
              'Split the 12 red promise cubes evenly: 6 for the Crown and 6 for you.'),
            { only: EASY, text: mode(
              'Each of you also keeps your 5 promise cards. They can be traded in for cubes; see Favors at any time.',
              'You also keep your 5 promise cards. They can be traded in for cubes; see Favors at any time.') },
            { only: NORMAL, text: 'Promise cards cannot be traded for cubes.' },
            { only: HARDER, text: mode(
              'Each of you then hands 2 cubes to the Crown. It holds 8 and each of you holds 2.',
              'You then hand 4 cubes to the Crown. It holds 10 and you hold 2.') }
          ]
        }),
        table('Deal the setup cards', {
          callout: '*Take out the extra cards first.* Each scenario has 12 setup cards, plus 6 extra for games of five or six players. Set the 6 extra cards aside.',
          list: mode(
            [
              'Shuffle the 12 setup cards.',
              'Each of you draws 3, keeps 2 and gives 1 to the Crown.',
              'Do this twice, so that all three families hold 4.',
              { only: EXPERT, text: 'The Crown also receives 3 of the extra setup cards you set aside.' }
            ],
            [
              'Shuffle the 12 setup cards.',
              'Draw 3, keep 1 and give 2 to the Crown.',
              'Do this four times in all, so that you hold 4 and the Crown holds 8.',
              'Variant: deal the cards at random instead, 4 to you and 8 to the Crown.',
              { only: EXPERT, text: 'The Crown also receives 3 of the extra setup cards you set aside.' }
            ])
        }),
        table('Turn order', {
          list: mode(
            [
              'The Crown sits last in turn order, counting clockwise from whoever is Chairman at setup.',
              'If the Crown itself is Chairman, it sits just before the player who holds the next office along the ribbon.'
            ],
            [
              'The Crown sits last in turn order, counting from whoever is Chairman at setup.',
              "With only two families that comes to this: the Chairman's family acts first and the other follows."
            ])
        }),
        table('AI deck and first climate', {
          steps: [
            'Shuffle the 10 AI cards into a facedown deck.',
            'Turn the top card faceup and lay it to the right of the deck.',
            'Find the row of its chart that matches the board.',
            'Put the climate marker (a spare opportunity marker) on that climate on the Crown board.',
            'Set the same climate at the top of this page.'
          ]
        }),
        table('The Player Button', {
          only: TWO,
          steps: [
            'Pick any spare piece to be the Player Button.',
            "Give it out by the finger on the faceup AI card: pointing clockwise, to the player on the Crown's left; counter-clockwise, to the player on its right."
          ],
          list: [
            'Whenever the Crown must choose between the two of you, it chooses the Button holder.',
            'If you both want to act at the same moment, such as the same favor, the Button holder goes first.',
            'Either way, the holder then passes the Button to the other player.',
            'The Button can also change hands as part of a deal, and so can promise cubes, at any time.'
          ]
        })
      ]
    },

    // ------------------------------------------------------------ The turn
    {
      id: 'deregulate', group: 'turn', mark: '\u2605', title: 'Vote to Deregulate', short: 'Deregulation vote',
      only: { deregPossible: true },
      intro: 'A special session of Parliament at the very start of the turn, before the London Season.',
      nodes: [
        table('Is a vote due?', {
          text: 'Look at the Company Standing and Company Debt markers.',
          list: [
            'Either marker on a lined space: the Prime Minister may call the vote.',
            'Either marker on a starred space: the Prime Minister must call it.',
            'Neither: there is no vote. Move on to the London Season.'
          ]
        }),
        branch('pm', 'Who is Prime Minister?', [
          opt('crown', 'The Crown', [
            crown('The Crown stalls', { text: 'It never calls this vote unless a starred space forces it to.' })
          ]),
          opt('you', 'Human', [
            you('Your call', {
              list: [
                'Call the vote if you wish, or because a starred space forces you.',
                'Unlike other laws, the Prime Minister may vote against this one.'
              ]
            })
          ])
        ]),
        crown('How the Crown votes', {
          list: tpl(by('bull', 6, 'stag', 5, 'lion', 4, 'bear', 3, 'peacock', 2), function (n) {
            return [
              'It always votes last, and against.',
              'Once, it may spend up to *£' + n + '* from its treasury, but only if that moves the Votes marker to a failing position.'
            ];
          })
        }),
        deregVote()
      ]
    },
    {
      id: 'london', group: 'turn', numeral: 'I', title: 'The London Season', short: 'London Season',
      intro: 'Skipped on the first turn of the game. Attrition, then retirements, then prestige cards.',
      nodes: [
        you('Before anyone retires', {
          text: 'This favor is on offer at the very start of the phase only.',
          favors: [fav(-2, "Take £1 from the Crown's family treasury.")]
        }),
        table('Attrition', {
          steps: [
            "Roll one die for each occupied office card, the Crown's offices included.",
            'For each fatigue on the card, add 1 to the number rolled.',
            'For the Chairman, add 1 more to the number rolled.'
          ],
          list: [
            '{1-2} Nothing happens.',
            '{3-4} Add a fatigue to the office.',
            '{5+} The officeholder retires to the Pensioners box and the office falls vacant.'
          ]
        }),
        crown('The Crown retires its pensioners', {
          text: 'Retirements run clockwise from the Chairman. When its turn comes, the Crown retires its pensioners one at a time.',
          steps: [
            "Halve what is left in the Crown's family treasury, rounding up. That is the most it will spend on this pensioner.",
            'It retires to the prize worth the most victory points that this covers.',
            'It takes the £2 prize only when that retirement is what entitles it to a London Season card. (For example, it will never retire to the £2 space if it has already retired a pensioner this turn.)'
          ],
          notes: [
            { only: HARDER, text: 'In the Final Retirement at the end of the game, the Crown instead spends as much as it can on its pensioners.' }
          ]
        }),
        you('Once the Crown has retired', {
          favors: [fav(-1, "Take £1 from the Crown's family treasury.")]
        }),
        crown('Special retirement', {
          only: { dereg: true },
          text: 'Under Deregulation the Crown also takes the single special retirement worth the most victory points that it can afford.'
        }),
        table('Prestige cards', {
          list: [
            'Each family that retired someone this turn takes or discards one card from the London Season display.',
            'Whoever spent the most on retirements goes first.',
            'Ties go to the most window icons, then clockwise from the Prime Minister.'
          ]
        }),
        crown("The Crown's Prestige Card", {
          steps: [
            'It takes the card in the position of the shaded card at the top of the faceup AI card.',
            'If that place is empty, it takes the next card to the right, wrapping round to the leftmost.'
          ],
          ties: ['splay'],
          list: [
            "*Spouse:* the Crown ignores the card's text, but keeps its retirement discount and victory points.",
            '*Blackmail:* kept facedown. The Crown will never use it, and you may not peek at it.',
            '*Enterprise:* kept faceup, and it works for the Crown.',
            'A card that says the Crown "may" do something: it will not.',
            "A card that needs the Crown's permission or consent: it refuses."
          ],
          favors: [
            fav(-5, 'Take an enterprise prestige card from the Crown.'),
            fav(-4, 'Take a blackmail card from the Crown, unseen.')
          ]
        }),
        table('Close the season', {
          list: [
            'Discard what is left in the display.',
            'Deal three new cards, blackmail facedown.',
            'Return any family members still in the Pensioners box to their supplies.',
            "Pay the bank for this turn's retirements."
          ]
        })
      ]
    },
    {
      id: 'family', group: 'turn', numeral: 'II', title: 'Family', short: 'Family',
      intro: mode(
        'One family action each, clockwise from the Chairman. Then new Company shares are created.',
        'Family actions clockwise from the Chairman: one for you, two for the Crown. Then new Company shares are created.'),
      nodes: [
        table('Take turns', {
          text: mode(
            "Starting with the Chairman's family and going clockwise, each family takes one family action. The Crown acts when its seat comes round.",
            "Starting with the Chairman's family and going clockwise, each family acts in turn. The Crown acts when its seat comes round.")
        }),
        branch('fam-vacant', 'Are four or more offices vacant?', [
          opt('yes', 'Yes', [
            crown('Free action: enlist a writer', {
              text: 'The Crown enlists one writer. It costs no action.',
              ladder: WRITER_LADDER,
              ties: ['presidency']
            })
          ]),
          opt('no', 'No')
        ], { turn: true, lead: "The Crown's free writers come before its family action." }),
        branch('fam-gap', 'Is there now a Presidency with no President and no Crown writer?', [
          opt('yes', 'Yes', [
            crown('Free action: a writer for that Presidency', {
              text: 'The Crown enlists a writer there. It costs no action.',
              ties: ['presidency']
            })
          ]),
          opt('no', 'No')
        ], { turn: true }),
        branch('fam-law', 'Does a passed law grant an extra family action?', [
          opt('none', 'No'),
          opt('writer', 'Enlist Writer'),
          opt('officer', 'Enlist Officer'),
          opt('share', 'Seek Share'),
          opt('shipyard', 'Purchase Shipyard'),
          opt('workshop', 'Purchase Workshop'),
          opt('luxury', 'Purchase Luxury')
        ], { lead: 'The Crown only considers the most recently passed extra-action law.' }),
        // The Handbook's chart, one row per climate. A row may name an action twice: the Crown walks
        // down it and never back, so the second mention is where a second action of that kind comes from.
        plan('fam', {
          law: 'fam-law',
          own: mode(1, 2),
          q: 'what is the first of these the Crown can do and pay for?',
          lead: 'Read from the left and stop at the first that works.',
          rungs: by(
            'bull', ['share', 'shipyard', 'writer', 'writer', 'officer'],
            'stag', ['share', 'writer', 'shipyard', 'writer', 'officer'],
            'lion', ['shipyard', 'officer', 'writer', 'officer'],
            'bear', ['officer', 'luxury', 'workshop', 'officer', 'writer'],
            'peacock', ['workshop', 'luxury', 'officer', 'officer', 'writer']),
          actions: {
            share: {
              name: 'Seek Share', label: 'Seek Share',
              list: [
                'It takes the cheapest open space on the Stock Exchange.',
                'If £3 is the cheapest, it takes the rightmost £3 space.'
              ]
            },
            shipyard: { name: 'Purchase Shipyard', label: 'Purchase Shipyard, £2', text: 'It buys a shipyard for £2.' },
            luxury: { name: 'Purchase Luxury', label: 'Purchase Luxury, £4', text: 'It buys a luxury for £4.' },
            workshop: { name: 'Purchase Workshop', label: 'Purchase Workshop, £5', text: 'It buys a workshop for £5.' },
            writer: { name: 'Enlist Writer', label: 'Enlist Writer', ladder: WRITER_LADDER, ties: ['presidency'] },
            officer: { name: 'Enlist Officer', label: 'Enlist Officer', text: 'The piece goes to the Officers-in-Training box.' }
          },
          none: 'None of these',
          stopped: { title: 'No more actions', text: 'The Crown takes no more actions from its list.' },
          spent: { title: 'End of the list', text: "Nothing is left on the Crown's list, so it takes no more actions from it." },
          lawTaken: "This is the law's extra action. The Crown still takes its own action from the list.",
          lawLast: "This is the law's extra action. The Crown attempts it now, and skips it only if it cannot do it or cannot pay."
        }),
        newShares()
      ]
    },
    {
      id: 'firms', group: 'turn', mark: 'F', title: 'Firms', short: 'Firms',
      only: { dereg: true },
      intro: 'Only under Deregulation. Investments in any order, then every manager secretly sets a strategy.',
      nodes: [
        crown('The Crown and firms', {
          list: [
            'The Crown never forms a firm of its own.',
            'It always consents to a firm being dissolved or merged.'
          ]
        }),
        you('If you form a firm', {
          favors: [fav(-3, 'Form a private firm. If you hold fewer than 3 cubes, pay all you have.', { must: true })]
        }),
        you('Ships for your firm', {
          favors: [
            fav(-2, 'The Crown consents to your firm fitting a Crown ship.'),
            fav(-2, 'The Crown consents to your firm buying back a Crown-owned ship from the Company.')
          ]
        }),
        crown('Crown investment', {
          text: by(
            'bull stag', mode('Once you have both finished investing: the Crown does not invest.', 'Once you have finished investing: the Crown does not invest.'),
            'lion bear peacock', mode(
              'Once you have both finished investing: if the Crown holds the majority of Company shares, it seeks one investment in a firm.',
              'Once you have finished investing: if the Crown holds the majority of Company shares, it seeks one investment in a firm.')),
          list: [
            'It invests with a Company share, unless Company shares are weak (Standing or Debt on a lined space), and otherwise with a workshop.',
            "It never invests where that would give it the majority of the firm's shares.",
            { only: TWO, text: "It approaches the Button holder's firm first. Pass the Button after each investment." }
          ],
          favors: [
            fav(by('bull stag', -2, 'lion bear peacock', null), 'The Crown makes one investment in your firm.'),
            fav(by('bull stag', null, 'lion bear peacock', '-X'), "Deny the Crown's investment.", { only: SOLO, x: 'X is the value of the firm.' })
          ],
          silent: mode("The Handbook's favor for refusing a Crown investment is for solo play only. It offers no two-player version.", '')
        }),
        you('Hostile takeover', {
          only: TWO,
          favors: [
            fav('-X', 'The Crown consents to a hostile takeover by the player holding the Button.', {
              x: 'X is the number of shares the Crown holds in that firm.'
            })
          ]
        }),
        table('Firm strategy', {
          text: "When the investing is done, every manager secretly chooses a sea zone and a sum from the firm's London treasury to bid on trade, or chooses Hobnob."
        })
      ]
    },
    {
      id: 'hiring', group: 'turn', numeral: 'III', title: 'Hiring', short: 'Hiring',
      intro: 'Vacant offices are filled in the order printed on the backs of their cards, starting with the Chairman.',
      nodes: [
        you('Trade company shares', {
          text: mode(
            'Players can trade amongst themselves at any time, but this is an opportunity to interact with Crown shares.',
            'This is your opportunity to interact with Crown shares.'
          ),
          favors: [
            fav(1, 'Give £1 from your family treasury to the Crown, if the Crown holds the majority of Company shares.'),
            fav(by('bull', -6, 'stag lion', -4, 'bear peacock', -3), 'Take a Company share from the Crown. One of its shares becomes yours.'),
            fav(by('bull', 2, 'stag lion', -3, 'bear peacock', -4), "Give a Company share to the Crown. One of your shares becomes the Crown's.")
          ]
        }),
        branch('court', 'Chairman election: who holds the majority of Company shares?', [
          opt('crown', 'The Crown', [
            crown('The Crown elects itself', {
              text: 'It makes itself Chairman.',
              favors: [fav(-3, 'Bribe the Crown to elect you Chairman instead.', { costDereg: -12 })]
            })
          ]),
          opt('you', 'Human', [
            you('Yours to decide', {
              text: 'You choose the Chairman.',
              favors: [fav(3, 'Elect the Crown as Chairman.', { costDereg: 6 })]
            })
          ]),
          opt('nobody', 'Nobody', [
            table('Campaign as usual', {
              list: [
                'A candidate needs the support of more than half of all Company shares.',
                'Deadlock: the former Chairman picks any shareholder.',
                'A Crown that was the former Chairman picks itself.'
              ],
              favors: [
                fav('-X', 'Persuade the Crown to support your election.', { only: TWO, x: 'X is the number of Crown shares supporting you.' })
              ]
            })
          ])
        ], { lead: 'A tie for the most shares counts as a majority for the former Chairman.' }),
        table('Then fill each vacancy', {
          list: [
            'For each vacant office in card order, the hiring office chooses from its pool of candidates.',
            'Hiring your own family needs the consent of every other family in that pool.'
          ]
        }),
        branch('hirer', 'Who is hiring for this office?', [
          opt('crown', 'The Crown', [
            crown('The Crown hires', {
              list: [
                'It always hires its own family if it is able.',
                'As for anyone, that takes the consent of every other family in the pool of candidates.',
                flag('gg',
                  '*Governor General:* start at the Chairman and follow the Company Operation ribbon in the direction of the finger on the AI card. The first eligible officeholder gets the post.',
                  '*Director of Trade:* start at the Chairman and follow the Company Operation ribbon in the direction of the finger on the AI card. The first eligible officeholder gets the post.')
              ],
              ladder: {
                lead: 'Between several candidates it prefers',
                rungs: ['A writer.', 'Then an officer.', 'Then a Governor.']
              },
              ties: ['presidency', 'button'],
              favors: [
                fav(1, "Consent to the Crown hiring its own family. Only when you are both candidates and you both consent; each of you gains 1.", { only: TWO }),
                fav(2, 'Consent to the Crown hiring its own family, when it needs your consent. You *must* give it if the Crown holds 2 or more cubes. Otherwise consenting is up to you.', { only: SOLO, must: true }),
                fav(-3, 'Make a hiring decision for the Crown.')
              ]
            })
          ]),
          opt('you', 'Human', [
            you('You hire', {
              favors: [
                fav(-2, 'The Crown consents to you hiring your own family.'),
                fav(1, 'Hire a Crown family member over any non-Crown family member.')
              ]
            })
          ])
        ], { lead: 'Answer again for each vacancy.' })
      ]
    },

    // ------------------------------------------------------------ IV. Company Operation
    {
      id: 'chairman', group: 'ops', numeral: 'IV', title: 'Chairman', short: 'Chairman', holder: 'chairman',
      intro: "First office on the ribbon. The Crown's climate is reset here every turn.",
      nodes: [
        branch('chairman', 'Who is Chairman?', [
          opt('crown', 'The Crown', [
            table('Set the climate first', {
              steps: [
                'Before the Crown acts, flip a new AI card.',
                'Find the row of its chart that matches the board.',
                'Move the climate marker on the Crown board.',
                'Set the same climate at the top of this page.'
              ],
              notes: ['Nobody may change anything on the board between the flip and the new climate.']
            }),
            crown('Seek debt', {
              text: by(
                'bull stag', 'It advances Company Debt once for each Presidency whose home port is open.',
                'lion', 'It advances Company Debt once for each sea zone holding fewer than 2 ships.',
                'bear', 'It advances Company Debt once for each Presidency where the Crown is Commander, or holds the majority of all the pieces in the Army box.',
                'peacock', 'It does not advance Company Debt.'),
              notes: ['Each advance adds £5 to the Company Balance.'],
              favors: [
                fav(by('bull stag', -1, 'lion bear', -2, 'peacock', -3), 'The Crown makes one more Debt advance.'),
                fav(by('bull stag lion', -2, 'bear', -1, 'peacock', null), 'The Crown makes one fewer Debt advance.')
              ]
            }),
            crown('Allocate the Company Balance', {
              text: 'It pays out in this order.',
              steps: by(
                'bull', [
                  '£4 to each Presidency with an open home port.',
                  flag('gg', '£5 to the Governor General.', '£5 to the Director of Trade.')
                ],
                'stag', [
                  '£4 to each Crown Presidency with an open home port.',
                  '£1 to each Presidency with a Crown writer.',
                  flag('gg', '£3 to the Governor General.', '£3 to the Director of Trade.')
                ],
                'lion', [
                  '£5 to the Manager of Shipping for each Presidency whose sea zone holds fewer than 2 ships.',
                  '£4 to the Crown Presidency with the most ships.',
                  flag('gg', '£3 to the Governor General.', '£3 to the Director of Trade.'),
                  '£1 to each Presidency with a Crown writer.'
                ],
                'bear', [
                  '£4 to each Presidency where the Crown has the majority of pieces in the Army box.',
                  { only: { gg: false }, text: '£2 to each Presidency with a Crown Governor.' },
                  { only: { gg: true }, text: '£4 to a Crown Governor General.' },
                  '£2 to each Presidency with a Crown writer.'
                ],
                'peacock', [
                  '£5 to each Presidency where the Crown is Commander or has the majority of officers.',
                  { only: { gg: false }, text: '£2 to each Presidency with a Crown Governor.' },
                  { only: { gg: true }, text: '£5 to a Crown Governor General.' }
                ]),
              list: [
                'A line it cannot pay in full gets as much as possible.',
                'Whatever is left at the end goes to the Manager of Shipping.'
              ],
              favors: [fav(-1, 'At any point before a line is paid, have up to £3 sent to an office you name.')]
            })
          ]),
          opt('you', 'Human', [
            you("The Chairman's due", {
              favors: [fav(-1, 'Owed each turn by a player Chairman. Pay it if you are able.', { must: true })]
            }),
            you('Seek debt', {
              list: [
                'Advance Company Debt up to three times, for £5 each.',
                'Every further advance needs the consent of a majority of Company shares.'
              ],
              favors: [
                fav(by('bull', -1, 'stag', -2, 'lion', -3, 'bear', -4, 'peacock', -6), "The Crown's shares consent to the first advance beyond three."),
                fav(-1, 'A Crown share consents to an advance beyond that.')
              ]
            }),
            you('Allocate the Company Balance', {
              text: "Allocate the whole Balance to the other offices' treasuries.",
              favors: [
                fav(1, by(
                  'bull', 'Allocate £3 to a Crown office.',
                  'stag lion bear', 'Allocate £4 to a Crown office.',
                  'peacock', 'Allocate £5 to a Crown office.'))
              ]
            }),
            table('Then set the climate', {
              steps: [
                'After you have finished acting, flip a new AI card.',
                'Find the row of its chart that matches the board.',
                'Move the climate marker on the Crown board.',
                'Set the same climate at the top of this page.'
              ],
              notes: ['Nobody may change anything on the board between the flip and the new climate.']
            })
          ]),
          opt('vacant', 'Vacant', [noVacantChairman()])
        ])
      ]
    },
    {
      id: 'trade', group: 'ops', numeral: 'IV', title: 'Director of Trade', short: 'Director of Trade', holder: 'trade',
      only: { gg: false },
      intro: 'Special Envoy first, as often as the office likes. Then up to two transfers of writers or ships.',
      nodes: [
        branch('trade', 'Who is Director of Trade?', [
          opt('crown', 'The Crown', [
            crown('Special Envoy', {
              list: [
                'The Crown spends exactly £3 on each attempt, for 3 dice.',
                'With less than £3 it skips the action.',
                'It keeps attempting for as long as £3 or more remains.',
                "{1-2} It opens the northernmost closed order in the first region on the AI card's strip that the Company does not control."
              ],
              ties: ['region'],
              favors: [
                fav(by('bull stag', -2, 'lion bear peacock', -1),
                  'Set what the Crown spends on a Special Envoy to any amount, even nothing. You may also have it skip any further attempts.'),
                fav(-1, 'Choose which order the Crown opens.'),
                fav(-3, 'The Crown opens trade with China.', { only: { china: false } })
              ]
            }),
            crown('Two transfers', {
              text: 'It makes 2 transfers, reading this list from the top.',
              steps: by(
                'bull', [
                  'A Crown writer, from the Presidency with the shortest trade route to the one with the longest.',
                  'A ship, from the Presidency with the shortest trade route to the one with the longest.',
                  'A player writer, from the Presidency with the longest trade route to the one with the shortest.'
                ],
                'stag', [
                  'A ship, from the Presidency with the shortest trade route to the one with the longest.',
                  'A Crown writer, from the Presidency with the fewest ships to the one with the most.',
                  'A player writer, from the Presidency with the longest trade route to the one with the shortest.'
                ],
                'lion', [
                  'A ship, from the Presidency with the fewest Crown writers to the one with the most.',
                  'A Crown writer, from the Presidency with the fewest ships to the one with the most.',
                  { only: { china: true }, text: 'A ship, from the Presidency with the fewest Crown writers to China.' },
                  'A ship, from the Presidency with the most player writers to the one with the fewest.'
                ],
                'bear', [
                  'A ship, from a player Presidency to a Crown Presidency.',
                  'A Crown writer, from the Presidency with the fewest ships to the one with the most.',
                  'A Crown writer, from a player Presidency to a Crown Presidency.'
                ],
                'peacock', [
                  'A Crown writer, from a player Presidency to a Crown Presidency.',
                  'A ship, from the Presidency with the fewest Crown writers to the one with the most.',
                  'A ship, again from the Presidency with the fewest Crown writers to the one with the most.',
                  'A player writer, from a player Presidency to a Crown Presidency.'
                ]),
              list: [
                'It skips any transfer it cannot make.',
                'It stops after two, or at the end of the list.',
                'When several Presidencies qualify, settle the one it moves from first.'
              ],
              ties: ['presidency', 'ships'],
              favors: [
                fav(-1, "Prevent one transfer. It counts as one of the Crown's two."),
                fav(-2, "Have 1 writer or ship moved to a Presidency or sea zone of your choice. It counts as one of the Crown's two, and it may not undo an earlier transfer.")
              ]
            })
          ]),
          opt('you', 'Human', [
            you('Special Envoy', {
              text: flag('china', '', 'Spend £1 a die. {1-2} Choose one:'),
              list: flag('china',
                [
                  'Spend £1 a die.',
                  '{1-2} Open one closed order in a region the Company does not control.'
                ],
                [
                  'Open trade with China.',
                  'Open one closed order in a region the Company does not control.'
                ]),
              notes: [{ only: { china: false }, text: 'If you open China, the Superintendent is hired at once under the usual hiring rules, Crown favors included.' }],
              favors: [
                fav(by('bull stag lion', 1, 'bear peacock', null),
                  'Open an order in the home region of a Crown Presidency that has at least one Crown writer.')
              ]
            }),
            you('Two transfers', {
              text: 'Move up to two writers or ships between Presidencies or sea zones.',
              favors: [
                fav(by('bull stag lion', 1, 'bear peacock', null),
                  'When this office has finished acting, no Presidency has 2 or more ships or writers more than any other.')
              ]
            })
          ]),
          opt('vacant', 'Vacant', [table('No Director of Trade', { text: VACANT_NOTE })])
        ]),
        setting('china', { lead: 'Switch this on when a Special Envoy opens trade with China.' })
      ]
    },
    {
      id: 'governor-general', group: 'ops', numeral: 'IV', title: 'Governor General', short: 'Governor General', holder: 'gg',
      only: { gg: true },
      intro: 'The Governor General acts in the place of the Director of Trade.',
      nodes: [
        branch('gg', 'Who is Governor General?', [
          opt('crown', 'The Crown', [
            table('Collect from the regions', { text: 'First add £3 to the Company Balance for each Company-controlled region.' }),
            crown('Govern', {
              text: tpl(by('bull', 5, 'stag lion bear', 3, 'peacock', 2), function (n) {
                return 'The Crown Governs for as long as it can roll *' + dice(n) + '*, at £1 a die.';
              }),
              favors: [fav(-1, 'Raise or lower the dice the Crown needs by 1.')]
            }),
            crown('If it succeeds', {
              list: by(
                'bull stag', [
                  'It chooses Tax for its results.',
                  'The money is spread evenly among the Crown Presidencies.',
                  'Any remainder goes to the Company Balance.'
                ],
                'lion', ['It chooses Build Company Ship for its results.'],
                'bear peacock', ['It chooses Commission Regiment for its results.']),
              ties: ['free'],
              favors: [fav(-2, "Choose a different result for the Crown's successful Govern.")]
            })
          ]),
          opt('you', 'Human', [
            you('Govern', {
              steps: [
                'Add £3 to the Company Balance for each Company-controlled region.',
                'Then Govern as you wish.'
              ],
              favors: [
                fav(1, "Add money to a Crown office's treasury."),
                fav(1, 'Place a regiment into the Army of a Crown Presidency.'),
                fav(1, 'Place a Company ship into the sea zone of a Crown Presidency.')
              ]
            })
          ]),
          opt('vacant', 'Vacant', [table('No Governor General', { text: VACANT_NOTE })])
        ])
      ]
    },
    {
      id: 'shipping', group: 'ops', numeral: 'IV', title: 'Manager of Shipping', short: 'Manager of Shipping', holder: 'shipping',
      intro: 'The office must spend its treasury down to £2 or less.',
      nodes: [
        branch('shipping', 'Who is Manager of Shipping?', [
          opt('crown', 'The Crown', [
            crown('Fit ships', {
              steps: mode(
                [
                  'It fits as many of its own ships as it can, at £3 each.',
                  'Then it fits your ships. The Button decides whose goes first.'
                ],
                [
                  'It fits as many of its own ships as it can, at £3 each.',
                  'Then it fits yours.'
                ]),
              ties: ['button'],
              favors: [
                fav(-1, 'The Crown fits a ship you name. You *must* pay this whenever it fits one of your ships, if you are able, and before the sea zone is picked.', { must: true })
              ]
            }),
            crown('Buy Company ships', {
              text: by(
                'bull', 'It buys no Company ships.',
                'stag', 'It buys 1 Company ship, if it can.',
                'lion', 'It buys as many Company ships as it can.',
                'bear', 'It buys 1 Company ship, if it can.',
                'peacock', 'It buys no Company ships.'),
              notes: ['A Company ship costs £5, and can be bought only when no ships are left on shipyards.'],
              favors: [
                fav(by('bull', -1, 'stag', -2, 'lion', -3, 'bear', -1, 'peacock', -2), by(
                  'bull', 'The Crown buys a Company ship.',
                  'stag', 'The Crown does not buy a Company ship.',
                  'lion', 'The Crown buys as many Company ships as you wish.',
                  'bear', 'The Crown does not buy a Company ship.',
                  'peacock', 'The Crown buys a Company ship.')),
                fav(by('bull stag', -1, 'lion', null, 'bear peacock', -2), 'The Crown buys another Company ship.')
              ]
            }),
            crown('Lease extra ships', {
              text: 'With whatever is left in its treasury, it leases as many extra ships as it can, at £2 each.',
              favors: [fav(-1, 'The Crown must leave £2 unspent.')]
            }),
            crown('Place the ships', {
              text: by(
                'bull', 'Every ship it fitted, bought or leased goes to the sea zone of the Presidency with the longest open trade route. A Crown Presidency has priority.',
                'stag', 'Every ship it fitted, bought or leased goes to the sea zone of the Presidency with the longest open trade route. The Presidency with more Crown writers has priority.',
                'lion', "Every ship it fitted, bought or leased goes to a Crown Presidency's sea zone. If there is none, to the Presidency with the most writers.",
                'bear', 'Every ship it fitted, bought or leased goes to the sea zone of the Presidency with the most Crown writers.',
                'peacock', flag('china',
                  'Every ship it fitted, bought or leased goes to China if possible. Otherwise to the sea zone of the Presidency with the most Crown writers.',
                  'Every ship it fitted, bought or leased goes to the sea zone of the Presidency with the most Crown writers.')),
              notes: ['Here the most may be zero.'],
              ties: ['presidency'],
              favors: [fav(-1, flag('china', 'The Crown puts one ship into the sea zone, or China, of your choice.', 'The Crown puts one ship into the sea zone of your choice.'))]
            })
          ]),
          opt('you', 'Human', [
            you('Fit, buy and lease', {
              text: 'Spend until £2 or less is left.',
              list: [
                '£3 to fit a ship from a shipyard.',
                '£5 for a Company ship, once no ships are left on shipyards.',
                '£2 to lease an extra ship.'
              ],
              favors: [
                fav(1, 'Fit a Crown ship.'),
                fav(1, flag('china', 'Place a ship with a Crown Presidency, or with a Crown Superintendent of Trade in China.', 'Place a ship with a Crown Presidency.'))
              ]
            })
          ]),
          opt('vacant', 'Vacant', [table('No Manager of Shipping', { text: VACANT_NOTE })])
        ])
      ]
    },
    {
      id: 'military', group: 'ops', numeral: 'IV', title: 'Military Affairs', short: 'Military Affairs', holder: 'military',
      intro: 'Up to two Army transfers, then every Officer-in-Training is assigned, then Commanders are appointed.',
      nodes: [
        branch('military', 'Who holds Military Affairs?', [
          opt('crown', 'The Crown', [
            crown('Two Army transfers', {
              text: by(
                'bull stag', "It tries to make two transfers, each from a player Presidency's Army to a Crown Presidency's Army.",
                'lion', 'It tries to make two transfers, each from the Army of the Presidency with the fewest ships to the Army of the Presidency with the most ships.',
                'bear peacock', 'It tries to make two transfers, each from an Army with a player Commander to an Army with a Crown Commander.'),
              list: [
                'It moves regiments first, then Crown officers, then player officers.',
                'It skips any transfer it cannot complete, and any that would undo one it made earlier this turn.'
              ],
              ties: ['presidency'],
              favors: [
                fav(-1, "Have 1 officer or regiment moved from one Presidency to another. It counts as one of the Crown's two."),
                fav(-1, "Prevent a transfer this round. It counts as one of the Crown's two.")
              ]
            }),
            crown('Assign the Officers-in-Training', {
              list: [
                'Player officers first, then Crown officers, each one on its own.',
                'Start from the top of the list every time.',
                'Use each line in turn to narrow the Presidencies down until one is left.'
              ],
              ladder: {
                lead: 'It prefers a Presidency',
                rungs: by(
                  'bull stag lion', [
                    'That is a Crown Presidency.',
                    'With the most ships.',
                    'Where the Crown is Governor.',
                    'Where this creates a new Crown majority of pieces.',
                    'Where this brings the Crown level with a player who holds the majority of pieces.',
                    'Where the Crown has the majority of pieces and keeps it.',
                    'Where the Crown is Commander.'
                  ],
                  'bear peacock', [
                    'Where this creates a new Crown majority of pieces.',
                    'Where this brings the Crown level with a player who holds the majority of pieces.',
                    'Where the Crown has the majority of pieces and keeps it.',
                    'Where the Crown is Governor.',
                    'Where the Crown is Commander.',
                    'That is a Crown Presidency.',
                    'With the most ships.'
                  ])
              },
              ties: ['presidency'],
              favors: [fav(-1, 'Assign 1 officer to a Presidency of your choice.')]
            }),
            crown('Appoint Commanders', {
              list: [
                'Once every Officer-in-Training has been assigned, it appoints Commanders by the usual rule.',
                'Where more than one officer is eligible, it chooses its own.'
              ],
              notes: ['If the Military Oversight law has passed, a Crown Military Affairs always demotes a non-Crown Commander when a Crown officer is available in that Army.']
            })
          ]),
          opt('you', 'Human', [
            you('Transfers, officers, Commanders', {
              steps: [
                'Make up to two Army transfers.',
                'Assign every Officer-in-Training.',
                "Appoint a Commander wherever the post is vacant, or another family now has more pieces in that Army than the Commander's."
              ],
              favors: [
                fav(1, 'Assign the Crown as Commander of an Army. This applies every time you are able, even when you had no other choice.', { must: true })
              ]
            })
          ]),
          opt('vacant', 'Vacant', [table('No Military Affairs', { text: VACANT_NOTE })])
        ])
      ]
    },
    presidency('bombay', 'Bombay'),
    presidency('madras', 'Madras'),
    presidency('bengal', 'Bengal'),
    {
      id: 'china', group: 'ops', numeral: 'IV', title: 'Superintendent of Trade in China', short: 'China', holder: 'china',
      only: { china: true },
      intro: 'Acts after the Bengal Presidency. One attempt, one die for each ship in China.',
      nodes: [
        branch('china', 'Who is Superintendent?', [
          opt('crown', 'The Crown', [
            crown('Trade in China', {
              list: tpl(by('bull', 1, 'stag lion', 2, 'bear peacock', 3), function (n) {
                return [
                  'It rolls one die for every ship in China, as long as that gives it at least *' + dice(n) + '*.',
                  'With fewer, it does not trade.'
                ];
              }),
              favors: [fav(-1, 'Raise or lower the dice the Crown needs by 1.')]
            })
          ]),
          opt('you', 'Human', [
            you('Trade in China', { text: 'Act as usual. There are no Crown favors here.' })
          ]),
          opt('vacant', 'Vacant', [table('No Superintendent', { text: VACANT_NOTE })])
        ])
      ]
    },

    // ------------------------------------------------------------ V to IX
    {
      id: 'bonuses', group: 'turn', numeral: 'V', title: 'Bonuses', short: 'Bonuses',
      intro: 'Every family collects, the Crown included.',
      nodes: [
        table('Collect bonuses', {
          text: 'Each family takes:',
          list: [
            '£1 for each shipyard whose ship has been fitted.',
            '£1 for each workshop.',
            { only: { dereg: true }, text: 'Nothing for a workshop invested in a firm.' }
          ]
        })
      ]
    },
    {
      id: 'revenue', group: 'turn', numeral: 'VI', title: 'Revenue', short: 'Revenue',
      intro: 'The Company pays its expenses, faces its expectations, and may pay dividends.',
      nodes: [
        table('Firms settle first', {
          only: { dereg: true },
          text: 'Before the Company pays anything, each firm pays its expenses and then any dividends.'
        }),
        crown('Emergency investment', {
          only: { dereg: true },
          text: "The Crown does not answer a firm's call for emergency investment.",
          favors: [
            fav(-4, 'The Crown invests in your firm all the same: with a Company share unless shares are weak, otherwise with a workshop, and whatever its share of the Court.', {
              note: "Not allowed if it would leave the Crown with more of the firm's shares than its manager."
            })
          ]
        }),
        you('Firm dividends', {
          only: { dereg: true },
          favors: [
            fav('+X', "Pay the Crown at least as much in firm share dividends as every other shareholder in the firm. The manager's own dividend does not count.", {
              x: 'X is the number of firm shares the Crown holds, up to 3.'
            })
          ]
        }),
        table('Company expenses', {
          text: 'Lower the Company Balance by £1 for each of these.',
          list: [
            'Each Company Debt.',
            'Each regiment in an Army.',
            'Each officer in an Army, Commanders excepted.',
            'Each ship in the three sea zones.'
          ]
        }),
        branch('loans', 'Can the Company pay its expenses in full?', [
          opt('yes', 'Yes'),
          opt('no', 'No', [
            table('Emergency loans', {
              steps: [
                'Take emergency loans until the expenses are paid. Each adds £5 to the Balance and one Company Debt.',
                'Set the Company Balance to zero.'
              ],
              list: [
                'One or two loans: Standing drops one space.',
                'Three or more loans: Standing drops two spaces.'
              ],
              notes: ['If the Crown is Chairman and emergency loans are taken, it always discards Royal Protection, if that is available.']
            })
          ])
        ], { turn: true }),
        branch('expect', 'Is the Company Balance below the Expectations value under the Standing marker?', [
          opt('yes', 'Yes, below', [
            table('Expectations missed', { text: 'Lower Company Standing one space.' })
          ]),
          opt('no', 'No', [
            table('Expectations met', { text: 'Company Standing stays where it is.' })
          ])
        ], { turn: true }),
        branch('chairman', 'Dividends', [
          opt('crown', 'Crown Chairman', [
            crown('Dividends', {
              list: tpl(by('bull', 0, 'stag', 2, 'lion', 4, 'bear', 6, 'peacock', 8), function (n) {
                return [
                  'It tries to pay at least one dividend.',
                  'It pays more for as long as that still leaves *£' + n + '* in the Company Balance.',
                  'Standing rises one space if more is paid out in total than Expectations.'
                ];
              }),
              favors: [
                fav(by('bull stag', -2, 'lion bear peacock', -1), 'The Crown pays one dividend fewer.'),
                fav(by('bull stag', -1, 'lion bear peacock', -2), 'The Crown pays one dividend more.')
              ]
            })
          ]),
          opt('you', 'Human Chairman', [
            you('Dividends', {
              list: [
                'Pay as many dividends as you like.',
                "Each costs £1 for every Company share, the Chairman's included.",
                'Standing rises one space if more is paid out in total than Expectations.'
              ]
            })
          ]),
          opt('vacant', 'Vacant', [noVacantChairman()])
        ], { echo: true })
      ]
    },
    {
      id: 'events', group: 'turn', numeral: 'VII', title: 'Events in India', short: 'Events in India',
      intro: 'Storms at sea, then as many events as the storm die shows.',
      nodes: [
        table('Storms', {
          steps: [
            'Roll the storm die.',
            'In each sea zone it shows, roll a die for every ship except Company ships and extra ships.'
          ],
          list: [
            '{1-2} The ship is safe.',
            '{3-4} The ship is fatigued. A ship that was already fatigued sinks.',
            '{5-6} The ship sinks and returns to its shipyard.'
          ],
          notes: [
            'The face with three storms strikes every sea zone. A ship that sinks goes back unfatigued.',
            { only: { dereg: true }, text: "A firm's ships count as being in the sea zone of its strategy. A firm that chose Hobnob is spared." },
            { only: { china: true }, text: 'Ships in China count as being in the eastern sea zone.' }
          ]
        }),
        table('Flip the event tiles', {
          list: [
            'Resolve as many events as the number on the storm die.',
            'For each one, flip the top tile of the draw stack.',
            'Peace and Crisis happen where the Elephant stands. Most of the others happen in the region pictured on the tile now on top of the draw stack.'
          ]
        }),
        eventTiles()
      ]
    },
    {
      id: 'parliament', group: 'turn', numeral: 'VIII', title: 'Parliament Meets', short: 'Parliament',
      intro: 'A law is chosen, the climate may shift, and then everyone votes. The Crown votes first.',
      nodes: [
        branch('pm', 'Who is Prime Minister?', [
          opt('crown', 'The Crown', [
            tool('shift', 'Climate shift first'),
            crown('Draw the law', {
              list: [
                'It draws laws one at a time until it reaches the position of the shaded card at the top of the AI card: first, second or third.',
                'That law is its choice.',
                'A dilemma stops the draw and must be voted on.'
              ],
              ties: ['splay'],
              favors: [
                fav(-2, 'The Crown stops drawing and selects the law just drawn.'),
                fav(-2, 'The Crown skips the law just drawn and draws again. It must select the third law drawn.')
              ]
            }),
            tool('lawpick'),
            treasuryQuestion(),
            crown('Choose the policy', {
              text: 'It compares the two policy spaces the dial could turn to, one in each direction.',
              steps: [
                mode(
                  'For each space, count the things the policy would touch (workshops, shipyards, shares, luxuries, windows) that the two of you own, and the ones the Crown owns.',
                  'For each space, count the things the policy would touch (workshops, shipyards, shares, luxuries, windows) that you own, and the ones the Crown owns.'),
                "Set the Crown's count against yours to get the Crown's total for that space.",
                'If the space is a tax, multiply the total by -1.',
                'It chooses the space with the higher total: -1 beats -2.',
                'If it chooses a Power policy whose marker is already at the top, swap the two bottom Power markers instead.'
              ],
              ties: ['direction'],
              favors: [fav(-4, 'The Crown moves the policy marker to the other policy instead.')],
              silent: "The Handbook says only to compare the two counts. This guide reads the Crown's total as its own count less yours, so that a bonus it would gain more from scores higher."
            }),
            tool('vote', 'The Crown votes first', {
              money: 'crown-money', votes: treasuryVotes(),
              list: [
                'It casts its votes before anyone else.',
                'It casts every vote on its enterprises.',
                'As Prime Minister it may still vote against its own law, and it may be Prime Minister and Opposition Leader at once.'
              ]
            })
          ]),
          opt('you', 'Human', [
            you('Draw the law and set the policy', {
              steps: [
                'Reveal up to three laws, one at a time, and select one. A dilemma stops the draw and must be selected.',
                "Turn the dial either way to the first space that matches the law's icon."
              ]
            }),
            tool('lawpick'),
            treasuryQuestion(),
            tool('shift', 'Then the climate shifts'),
            tool('vote', 'The Crown votes first', {
              money: 'crown-money', votes: treasuryVotes(),
              list: [
                'It casts its votes before anyone else.',
                'It casts every vote on its enterprises.'
              ]
            })
          ])
        ]),
        branch('law-result', 'How did the vote go?', [
          opt('pass', 'The law passed', [
            table('The law passes', {
              steps: [
                'Resolve the selected policy.',
                'Then resolve the law.'
              ]
            }),
            // The two laws that change which stops the turn has.
            setting('gg', { only: { ans: { law: ['governor-general'] } } }),
            setting('china', { only: { ans: { law: ['envoy-to-china'] } } })
          ]),
          opt('fail', 'The law failed', [
            table('The law fails', {
              steps: [
                'The Opposition Leader becomes Prime Minister.',
                'The new Prime Minister moves the policy to either adjacent space and resolves it.'
              ],
              silent: 'The Handbook does not cover a Crown that becomes Prime Minister on a failed law. Comparing the two adjacent spaces the way it compares policies as Prime Minister is the natural fit.'
            })
          ])
        ], { turn: true, lead: 'At -1 support or less the law fails. Otherwise it passes.' }),
        crown('Royal Privilege', {
          list: [
            "If the Crown cannot afford a tax, it takes what it lacks from the Company's funds.",
            'The Company takes emergency loans if it must. This can make the Company fail.',
            'If the Crown is Chairman, Royal Protection is discarded if it is available.'
          ]
        })
      ]
    },
    {
      id: 'upkeep', group: 'turn', numeral: 'IX', title: 'Upkeep and Refresh', short: 'Upkeep',
      intro: 'Pay for your prizes, then reset the board for the next turn.',
      nodes: [
        table('Upkeep', {
          list: [
            'Each family pays the upkeep printed on every prize it has a family member on.',
            "A member you cannot pay for returns to your supply, and you lose that prize's victory points."
          ]
        }),
        crown("The Crown's upkeep", {
          list: [
            'The Crown pays its family expenses.',
            "If it cannot, it uses Royal Privilege: the shortfall comes out of the Company's funds, with emergency loans if the Company must take them."
          ]
        }),
        you('Writers left idle', {
          only: SOLO,
          text: 'Check each Crown Presidency before the writers go back.',
          favors: [fav(1, 'You have one or more writers in a Crown Presidency, and none of them is coming back from an order in that Presidency.')]
        }),
        lastTurn()
      ]
    },

    // ------------------------------------------------------------ End of the game
    {
      id: 'scoring', group: 'end', title: 'Final Scoring', short: 'Final Scoring',
      intro: 'After the final turn, or at once if the Company fails. A score may fall below zero.',
      nodes: [
        table('Firms score first', {
          only: { dereg: true },
          steps: [
            "For each firm share a family owns, it scores or loses the victory points shown by that firm's value.",
            "Each family piece in Debtor's Prison lowers its owner's score by 1.",
            'Then each shareholder may take one special retirement, whether or not the Company survived.'
          ]
        }),
        crown('Special retirement', {
          only: { dereg: true },
          text: 'The Crown takes the single special retirement worth the most victory points that it can afford.'
        }),
        table('Count power', {
          text: "Add up each family's power, the Crown's included.",
          list: [
            'Each enterprise and each Company share: the power shown beside its token on the Power track. The bottom two spaces are worth nothing.',
            'Each passed-law token: 1 power.',
            'The Prime Minister: 2 power.',
            'Each trophy: 1 power.',
            'Blackmail cards and the spouse that give power count too, and blackmail counts faceup or facedown.'
          ]
        }),
        powerAward(),
        branch('fate', 'Did the Company survive?', [
          opt('yes', 'It survived', [
            table('The Court', {
              list: [
                'Each Company share scores the victory points shown on the Court.',
                'Workshops score *no* victory points here. They score only when the Company fails.'
              ]
            }),
            table('Final Retirement', {
              steps: [
                "Roll for attrition, the Crown's offices included.",
                'Every family retires any pensioners it has.'
              ],
              notes: ['No prestige cards are gained.']
            }),
            crown("The Crown's final retirement", {
              text: 'It retires its pensioners one at a time.',
              steps: [
                { only: GENTLER, text: "Halve what is left in the Crown's family treasury, rounding up. That is the most it will spend on this pensioner." },
                { only: HARDER, text: 'It spends as much as it can on its pensioners.' },
                'It retires to the prize worth the most victory points that this covers.'
              ]
            })
          ]),
          opt('no', 'It failed', [
            table('The Court and workshops', {
              list: [
                "Each Company share lowers its owner's score by the victory points shown on the Court.",
                'Each workshop scores 1 victory point.'
              ]
            }),
            table('Consequence of failure', { text: 'Draw one Company failure card and resolve it. There is no Final Retirement.' }),
            you('Failure in a solo game', {
              only: SOLO,
              text: 'Adjust your own victory points, and only yours, by the turn the Company failed on.',
              table: FAILURE_TABLE
            })
          ])
        ]),
        table('The winner', {
          list: [
            'The family with the most victory points wins.',
            'Ties go to the most window icons, then clockwise from the Prime Minister.'
          ]
        })
      ]
    },

    // ------------------------------------------------------------ Reference
    {
      id: 'favors', group: 'ref', title: 'Favors at any time', short: 'Favors at any time',
      intro: 'How promise cubes work, and the favors printed on the Crown board.',
      nodes: [
        you('How favors work', {
          list: [
            'A favor can be performed only during the phase or step it is listed under.',
            'Perform a favor as often as you like, but never one you cannot pay for in full.',
            'You may perform a favor that gains cubes even when the Crown holds fewer than it owes. You take what it has.',
            'A favor marked *Must* has to be performed whenever its condition is met.',
            { only: TWO, text: 'The two of you may trade cubes with each other at any time.' },
            { only: TWO, text: 'If you both want the same favor at once, the Button holder goes first, then passes the Button.' }
          ]
        }),
        you('On the Crown board', {
          text: 'On offer at any time from the start of the Firms phase to the end of the Revenue phase.',
          favors: [
            fav(2, 'Give the Crown an unfitted shipyard.'),
            fav(-4, 'Take an unfitted shipyard from the Crown.'),
            fav(3, 'Give the Crown a fitted shipyard.'),
            fav(-5, 'Take a fitted shipyard from the Crown.'),
            fav(4, 'Give the Crown an uninvested workshop.'),
            fav(-6, 'Take an uninvested workshop from the Crown.'),
            fav(1, 'Give the Crown an invested workshop.'),
            fav(-3, 'Take an invested workshop from the Crown.'),
            fav(5, 'Give the Crown a luxury.'),
            fav(-7, 'Take a luxury from the Crown.'),
            fav(4, 'Give the Crown an enterprise from a prestige card.'),
            fav(2, 'Give the Crown £3.'),
            fav('+X', 'Remove one of your promise cards from the game.', {
              only: EASY,
              x: 'X is the turn number halved, rounded up.'
            })
          ],
          silent: flag('dereg', '', 'The Crown board names the Firms phase, which exists only under Deregulation. Without it, this guide takes the window to open where that phase would fall: after Family, before Hiring.')
        })
      ]
    },
    {
      id: 'ai-card', group: 'ref', title: 'Tie-breaks and the AI card', short: 'Tie-breaks',
      intro: "The faceup AI card, read against the back of the deck beside it, settles most of the Crown's ties.",
      nodes: [
        tool('aicard'),
        table('What each part decides', {
          list: [
            "*1. The black and white arrows* point at the back of the top card of the facedown deck. Black marks the Crown's first choice of Presidency and white its second. The third Presidency comes last.",
            '*2. The finger* points at one of the two turning arrows on the back of the deck: clockwise or counter-clockwise.',
            '*3. The shaded card* is the first, second or third place in a row of three. If that place is empty, take the next to the right, wrapping round.',
            "*4. The chart* is read when a new card is flipped at the Chairman's office, and once at setup. Find the row that matches the board and set the climate.",
            "*5. The strip of regions* is the Crown's order of preference between regions, from left to right."
          ]
        }),
        you('Anything left open', {
          only: SOLO,
          text: 'Where the rules leave the Crown more than one option and do not choose between them, the choice is yours.'
        }),
        you('The Player Button', {
          only: TWO,
          list: [
            'Whenever the Crown must choose between the two of you, it chooses the Button holder.',
            'If you both want to act at the same moment, the Button holder goes first.',
            'Either way, the holder then passes the Button to the other player.',
            'Where the rules leave the Crown more than one option and do not choose between them, the Button holder decides.'
          ]
        }),
        table('Words the Handbook leans on', {
          list: [
            '*Most* means more than or equal to anyone else, with at least one.',
            '*Fewest* means fewer than or equal to anyone else. Zero counts.',
            '*Longest* and *shortest trade route* mean the most orders a President could fill in one go, whatever the number of ships.',
            'A roll is read from its lowest die: {1-2} is a success, {3-4} a failure and {5-6} a critical failure.'
          ],
          silent: 'The Handbook never defines a "Crown Presidency". This guide reads it as a Presidency whose President is a Crown family member, and a "player Presidency" as one whose President is yours.'
        })
      ]
    }
  ];

  // Lay each stop's three-or-more pages over it.
  Object.keys(MULTI).forEach(function (id) {
    var stop = STOPS.filter(function (x) { return x.id === id; })[0];
    if (!stop) throw new Error('No such stop for three or more players: ' + id);
    stop.multi = MULTI[id];
  });

  // ---------------------------------------------------------------- The Crown's voting plan
  // for: climates in which it votes for (it votes against in the rest)
  // ask: a yes/no question; yes: the vote on a "yes" (the other vote on a "no")
  // holder: the branch whose answer settles the question without asking ('crown' means yes)

  var LAWS = [
    { id: 'army-spending', name: 'Army Spending', for: ['bear', 'peacock'] },
    { id: 'board-of-control', name: 'Board of Control', ask: 'Is the Crown Prime Minister?', yes: 'for', holder: 'pm',
      note: 'If it passes, the Crown as Prime Minister removes a player from office at the first opportunity.' },
    { id: 'calico-acts', name: 'Calico Acts', ask: 'Does the Crown have the most workshops?', yes: 'for' },
    { id: 'company-aids-government', name: 'Company Aids Government', for: ['bear', 'peacock'] },
    { id: 'debt-restructure', name: 'Debt Restructure', for: ['bull', 'stag'] },
    { id: 'envoy-to-china', name: 'Envoy to China', for: ['lion', 'bear', 'peacock'] },
    { id: 'governor-general', name: 'Governor General', ask: 'Is the Crown Director of Trade?', yes: 'for', holder: 'trade' },
    { id: 'inclosure-acts', name: 'Inclosure Acts', ask: 'Does the Crown have the most prizes?', yes: 'for' },
    { id: 'industry-subsidy', name: 'Industry Subsidy', for: ['lion', 'bear', 'peacock'] },
    { id: 'masses-demand-franchise', name: 'Masses Demand Franchise!', dilemma: true,
      ask: 'Does the Crown have the most Rotten Boroughs?', yes: 'against' },
    { id: 'military-oversight', name: 'Military Oversight', ask: 'Is the Crown Prime Minister?', yes: 'for', holder: 'pm',
      note: 'Once it has passed, a Crown Military Affairs always demotes a non-Crown Commander when a Crown officer is available in that Army.' },
    { id: 'old-ideas-made-new', name: 'Old Ideas Made New!', dilemma: true,
      special: 'The voting plan gives no vote for this dilemma. If the Crown is Prime Minister, choose the law at random.' },
    { id: 'public-demands-impeachment', name: 'Public Demands Impeachment!', dilemma: true,
      ask: 'Is the Crown Prime Minister?', yes: 'for', holder: 'pm',
      note: "As Prime Minister it selects the first player-held office from left to right along the ribbon. If every office is the Crown's, choose at random." },
    { id: 'relief-demanded-for-indian-famine', name: 'Relief Demanded for Indian Famine!', dilemma: true,
      ask: 'Does the Crown have the most of the given policy?', yes: 'against' },
    { id: 'royal-protection', name: 'Royal Protection', ask: 'Does the Crown have the most luxuries?', yes: 'for' },
    { id: 'sepoy-recruitment', name: 'Sepoy Recruitment', for: ['lion', 'bear', 'peacock'] },
    { id: 'ship-subsidy', name: 'Ship Subsidy', for: ['bull', 'stag', 'lion'] },
    { id: 'tenure-limits', name: 'Tenure Limits', ask: 'Is the Crown Chairman?', yes: 'against', holder: 'chairman' },
    { id: 'trade-regulations', name: 'Trade Regulations', for: ['bear', 'peacock'] },
    { id: 'treasure-reform', name: 'Treasure Reform', for: ['bull', 'stag'] },
    { id: 'war-against-france', name: 'War Against France!', dilemma: true,
      ask: 'Is the Crown Prime Minister?', yes: 'for', holder: 'pm',
      note: 'As Prime Minister it selects player ships and officers first, then Company ships, then Crown ships and officers.' },
    { id: 'window-tax-repeal', name: 'Window Tax Repeal', for: ['peacock'] },
    { id: 'writer-graft-reform', name: 'Writer Graft Reform', for: ['bull'] },
    { id: 'writer-privileges', name: 'Writer Privileges', ask: 'Does the Crown have the most writers currently on orders?', yes: 'for' },
    { id: 'zamindar-taxes', name: 'Zamindar Taxes', ask: 'Does the Crown have the most Governors?', yes: 'for' }
  ];
  // What the Crown means by "most" when a law asks.
  var MOST_NOTE = 'For the Crown, *most* includes a tie, so long as it has at least one.';

  var GROUPS = [
    { id: 'start', title: 'Before play' },
    { id: 'turn', title: 'The turn' },
    { id: 'end', title: 'End of the game' },
    { id: 'ref', title: 'Reference' }
  ];

  return {
    CLIMATES: CLIMATES,
    SETTINGS: SETTINGS,
    TIES: TIES,
    STOPS: STOPS,
    LAWS: LAWS,
    MOST_NOTE: MOST_NOTE,
    GROUPS: GROUPS
  };
});

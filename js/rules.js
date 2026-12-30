/*
 * Rule data for running the Crown in a two-player game of John Company (second edition).
 *
 * Everything here is a paraphrase of the Crown Handbook and the "Playing with One or Two"
 * section of the Rules of Play, for both the two-player and the solo game.
 * Where the Handbook says nothing, the node carries a `silent` note instead of an invented rule.
 *
 * Shape of the data
 *   stop     one place on the turn ribbon: a phase, or one office in Company Operation
 *   step     one card in a stop's flow.  who: 'crown' | 'you' | 'table' (ordinary rules)
 *   branch   a question with options; each option holds its own steps
 *   by(...)  a value that depends on the Crown's climate
 *   mode(two, solo)  a value that differs between a two-player game and a solo game
 *   flag(key, on, off)  a value that turns on a yes/no fact: 'dereg' (in effect), 'gg', 'china'
 *   scen({...})  a value for each scenario: '1710', 'long', '1758', '1813'
 *   only: { players: 'solo' | 'two' }  shows a step, list line or favor in one kind of game only
 *   fav(...) a favor: negative cost = pay cubes to the Crown, positive = gain cubes from it,
 *            null = not on offer in that climate, '-X' / '+X' = variable
 *
 * Text may mark *bold* with asterisks. Nothing else is interpreted.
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
  function mode(two, solo) { return { byPlayers: { two: two, solo: solo } }; }
  var SOLO = { players: 'solo' }, TWO = { players: 'two' };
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
  function opt(id, label, nodes) { return { id: id, label: label, nodes: nodes }; }
  function fav(cost, text, o) {
    var f = { cost: cost, text: text };
    Object.keys(o || {}).forEach(function (k) { f[k] = o[k]; });
    return f;
  }
  function setting(key) { return { t: 'setting', key: key }; }
  function tool(name, title, o) {
    var n = { t: 'tool', tool: name, title: title || '' };
    Object.keys(o || {}).forEach(function (k) { n[k] = o[k]; });
    return n;
  }

  var SETTINGS = {
    players: {
      label: 'Players', type: 'choice', def: 'two',
      options: [['solo', 'Solo'], ['two', 'Two players']],
      help: 'Solo: you alone against the Crown. Two players: the Crown is the third family, and the Player Button settles anything between the two of you.'
    },
    scenario: {
      label: 'Scenario', type: 'choice', def: '1710',
      options: [['1710', '1710'], ['long', 'Long 1710'], ['1758', '1758'], ['1813', '1813']],
      help: 'The rules recommend 1710 for a first game against the Crown. The scenario decides whether Deregulation can come into play, and whether the Governor General and trade with China are there from the start.'
    },
    difficulty: {
      label: 'Difficulty', type: 'choice', def: 'normal',
      options: [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard'], ['expert', 'Expert']],
      help: 'Changes the setup, one favor, and how the Crown spends at the final retirement.'
    },
    dereg: {
      label: 'Deregulation', type: 'choice', def: 'off',
      options: [['off', 'Not in this game'], ['possible', 'Not passed yet'], ['on', 'In effect']],
      // 1710 never has it, 1813 always does; in the other two it waits on the vote.
      allow: { '1710': ['off'], long: ['possible', 'on'], '1758': ['possible', 'on'], '1813': ['on'] },
      help: 'Switch this to In effect when the vote to deregulate passes.'
    },
    gg: {
      label: 'The Governor General law has passed', type: 'switch', def: false,
      allow: { '1813': [true] },
      help: 'The Governor General replaces the Director of Trade, and every Governor is retired.'
    },
    china: {
      label: 'Trade with China is open', type: 'switch', def: false,
      allow: { '1813': [true] },
      help: 'Adds the Superintendent of Trade in China after the Bengal Presidency.'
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

  // ---------------------------------------------------------------- Presidencies

  function presidency(id, name, gist) {
    return {
      id: id, group: 'ops', numeral: 'IV', title: name + ' Presidency', short: name, holder: 'pres-' + id,
      gist: gist,
      intro: 'The President decides the order in which the Governors, the Commander and the Trade action go.',
      nodes: [
        table('Firms trading here', {
          only: { dereg: true },
          text: 'Before anything else, every firm whose strategy names this Presidency reveals it and rolls for trade.'
        }),
        branch('pres-' + id, 'Who is President of ' + name + '?', [
          opt('crown', 'The Crown', [
            crown('Order of business', {
              text: 'Governors act first, in the order their regions were formed. Then the Commander. Then the Crown attempts to Trade.',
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
              text: 'The Chairman decides the order of the Commander and Governors. There is no Trade action, and nobody can approve local alliances.'
            })
          ])
        ]),
        branch('gov-' + id, 'Governors in ' + name + ': who is acting?', [
          opt('crown', 'A Crown Governor', [
            crown('Administer', {
              text: tpl(by('bull', 3, 'stag lion bear', 2, 'peacock', 1), function (n) {
                return 'It Administers again and again, the dice pool shrinking by one after every roll, for as long as it can roll at least ' + dice(n) + '.';
              }),
              favors: [
                fav(-1, 'Raise or lower the dice the Crown needs by 1.'),
                fav(-3, 'The Crown takes no Administer actions.')
              ]
            }),
            crown('On each success', {
              text: by(
                'bull stag', 'It chooses Tax. The money goes to a Crown Presidency first, and any remainder to the Company Balance.',
                'lion', 'It chooses Build Company Ship.',
                'bear peacock', 'It chooses Commission Regiment.'),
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
        ], { only: { gg: false }, hint: 'Answer again for each Governor of this Presidency.' }),
        branch('cmd-' + id, 'Who commands the Army of ' + name + '?', [
          opt('crown', 'The Crown', [
            crown('Local alliances', {
              text: by(
                'bull stag', 'It buys no local alliance.',
                'lion', 'If its Army has a strength of 3 or more, it tries to buy the cheapest local alliance it can afford.',
                'bear peacock', 'If its Army has a strength of 2 or more, it tries to buy the most expensive local alliance it can afford.'),
              notes: ['The President pays and must consent. A Crown President always consents to a Crown Commander.'],
              favors: [
                fav(by('bull stag lion', -2, 'bear peacock', -1),
                  'The Crown buys one more local alliance, of your choice. If it is buying in your Presidency, you must consent.'),
                fav(by('bull stag', null, 'lion', -1, 'bear peacock', -1), by(
                  'bull stag', '',
                  'lion', 'The Crown must buy a more expensive local alliance.',
                  'bear peacock', 'The Crown must buy a less expensive local alliance.')),
                fav(by('bull stag', null, 'lion', -1, 'bear peacock', -2),
                  'If the Crown also holds the Presidency, it buys no local alliance.'),
                fav(1, 'Consent to the Crown buying local alliances in your Presidency. Not on offer if you paid cubes to make it buy.')
              ]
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
              text: 'It exhausts local alliances first, then Crown officers, then player officers, then regiments, to match its number of dice exactly. If it cannot roll that many, it does not Deploy.',
              list: tpl(by('bull', [6, 2], 'stag', [5, 3], 'lion', [4, 4], 'bear', [3, 5], 'peacock', [2, 6]), function (n) {
                return [
                  'In a region the Company does not control: *' + dice(n[0]) + '*.',
                  'In a Company-controlled region: *' + dice(n[1]) + '*.'
                ];
              }),
              favors: [
                fav(-1, 'Raise or lower the dice the Crown needs by 1.'),
                fav('-X', 'After the pieces are exhausted and before the roll, swap exhausted pieces for ones that were not.', {
                  x: 'X is the strength you swap. A local alliance of strength X counts as X pieces.'
                })
              ]
            }),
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
              text: "Buying one needs the President's consent, and the President's treasury pays.",
              favors: [
                fav(by('bull stag', -2, 'lion', -1, 'bear peacock', 0), 'A Crown President consents to your buying a local alliance.')
              ]
            }),
            you('Deploy', {
              text: 'Deploy as often as you wish and can afford.',
              favors: [
                fav(by('bull stag', null, 'lion bear peacock', 1),
                  'Succeed at a Deploy in a region the Company does not control, using at least one Crown officer.'),
                fav(by('bull stag lion', 1, 'bear peacock', null),
                  'Succeed at a Deploy in a Company-controlled region of a Crown Presidency that has at least one Crown writer.')
              ]
            })
          ]),
          opt('vacant', 'Vacant', [
            table('No Commander', { text: 'This Army takes no actions.' })
          ])
        ]),
        branch('pres-' + id, 'Trade in ' + name, [
          opt('crown', 'Crown President', [
            crown('Trade: the roll', {
              text: tpl(by('bull', 2, 'stag', 3, 'lion', 4, 'bear', 5, 'peacock', 6), function (n) {
                return 'The Crown spends whatever it takes to roll *' + dice(n) + '*. Each region it declares beyond the home region costs it a die.';
              }),
              steps: [
                'It aims first for the most valuable trade route.',
                'It trades in fewer regions only if that is the only way to reach its number of dice.',
                'If money is left in the treasury, it adds up to £3 more to the roll.'
              ],
              favors: [fav(-1, 'Raise or lower the dice the Crown needs by 1.')]
            }),
            crown('Trade: filling orders', {
              text: mode(
                'It fills the most valuable route it can. It places its own writers first, then yours. Between your writers the Button decides each time.',
                'It fills the most valuable route it can. It places its own writers first, then yours.'),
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
        ], { echo: true })
      ]
    };
  }

  // ---------------------------------------------------------------- The stops

  var STOPS = [
    // ------------------------------------------------------------ Overview
    {
      id: 'turn', group: 'start', title: 'The turn at a glance', short: 'The turn',
      gist: '',
      intro: 'One game turn, in order. The Company Operation phase follows the red ribbon on the board from office to office.',
      nodes: [
        tool('turnmap'),
        table('Using this guide', {
          steps: [
            'Keep the climate at the top of this page matched to the marker on the Crown board.',
            'Walk the turn stop by stop. Where a stop asks who holds an office, answer it and the steps for that case appear.',
            'A card marked *The Crown* says what the Crown does right now. *Favors* list what your promise cubes can buy from it, or earn from it, at that moment.'
          ]
        })
      ]
    },
    {
      id: 'setup', group: 'start', title: mode('Setup for two players', 'Setup for solo play'), short: 'Setup',
      gist: '',
      intro: mode('Lay the game out for three families. The Crown is the third.', 'Lay the game out with the Crown standing in for two families.'),
      nodes: [
        setting('players'),
        setting('scenario'),
        setting('difficulty'),
        setting('dereg'),
        table('Seat the Crown', {
          text: mode(
            'Set the scenario up as a three-player game. The Crown takes the family board titled "The Crown" and the family members of two unused colours, 36 pieces in all. It uses up one colour before it starts on the other.',
            'For setup the Crown acts like two players. It takes the family board titled "The Crown" and the family members of two colours, 36 pieces in all. It uses up one colour before it starts on the other.')
        }),
        table('What this scenario sets', {
          text: scen({
            '1710': 'There is no Deregulation in this scenario: no vote, and no Firms phase. The Company starts with a Director of Trade, and trade with China is closed.',
            long: 'It begins exactly as 1710 does and may run to eight turns. The Prime Minister can call a vote to deregulate. The Company starts with a Director of Trade, and trade with China is closed.',
            '1758': 'The Company still has its monopoly, but the Prime Minister can call a vote to deregulate. The Company starts with a Director of Trade, and trade with China is closed.',
            '1813': 'Deregulation is in effect from the first turn. The Governor General stands in the place of the Director of Trade, and trade with China is open.'
          }),
          list: scen({
            '1710': ['Passed at the start: Royal Protection.'],
            long: ['Passed at the start: Royal Protection.', 'If the vote passes, switch Deregulation to In effect, here or on the vote\'s own stop.'],
            '1758': ['Passed at the start: Calico Acts.', 'If the vote passes, switch Deregulation to In effect, here or on the vote\'s own stop.'],
            '1813': ['Passed at the start: Military Oversight, Calico Acts and Deregulation.', 'The Governor General law goes back in the box.']
          }),
          notes: ['The scenario card has the rest: Standing, Debt, treasuries, regiments, Company ships and the map.']
        }),
        table('Share out the promise cubes', {
          text: mode(
            'Split the 12 red promise cubes evenly: 4 for the Crown and 4 for each of you.',
            'Split the 12 red promise cubes evenly: 6 for the Crown and 6 for you.'),
          list: [
            { only: { difficulty: ['easy'] }, text: mode(
              'Easy: each of you also keeps your 5 promise cards. They can be traded in for cubes; see Favors at any time.',
              'Easy: you also keep your 5 promise cards. They can be traded in for cubes; see Favors at any time.') },
            { only: { difficulty: ['normal'] }, text: 'Normal: promise cards cannot be traded for cubes.' },
            { only: { difficulty: ['hard', 'expert'] }, text: mode(
              'Hard and Expert: each of you then hands 2 cubes to the Crown. It holds 8 and each of you holds 2.',
              'Hard and Expert: you then hand 4 cubes to the Crown. It holds 10 and you hold 2.') }
          ]
        }),
        table('Deal the setup cards', {
          text: mode(
            'Shuffle the 12 setup cards. Each of you draws 3, keeps 2 and gives 1 to the Crown. Do this twice, so that all three families hold 4.',
            'Shuffle the 12 setup cards. Draw 3, keep 1 and give 2 to the Crown. Do this four times in all, so that you hold 4 and the Crown holds 8.'),
          list: [
            { only: SOLO, text: 'Variant: deal the cards at random instead, 4 to you and 8 to the Crown.' },
            { only: { difficulty: ['expert'] }, text: 'Expert: the Crown also receives 3 extra setup cards.' }
          ]
        }),
        table('Turn order', {
          text: mode(
            'The Crown sits last in turn order, counting clockwise from whoever is Chairman at setup. If the Crown itself is Chairman, it sits just before the player who holds the next office along the ribbon.',
            "The Crown sits last in turn order, counting from whoever is Chairman at setup. With only two families that comes to this: the Chairman's family acts first and the other follows.")
        }),
        table('AI deck and first climate', {
          text: 'Shuffle the 10 AI cards into a facedown deck. Turn the top card faceup and lay it to the right of the deck. Find the row of its chart that matches the board, and put the climate marker (a spare opportunity marker) on that climate on the Crown board. Then set the same climate at the top of this page.'
        }),
        table('The Player Button', {
          only: TWO,
          text: "Pick any spare piece to be the Player Button. If the finger on the faceup AI card points clockwise, give it to the player on the Crown's left. If it points counter-clockwise, to the player on its right.",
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
      gist: 'A special vote before the season. The Crown votes last, and against.',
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
            you('Your call', { text: 'Call the vote if you wish, or because a starred space forces you. Unlike other laws, the Prime Minister may vote against this one.' })
          ])
        ]),
        crown('How the Crown votes', {
          text: tpl(by('bull', 6, 'stag', 5, 'lion', 4, 'bear', 3, 'peacock', 2), function (n) {
            return 'It always votes last, and against. Once, it may spend up to *£' + n + '* from its treasury, but only if that moves the Votes marker to a failing position.';
          })
        }),
        table('The result', {
          list: [
            'Passes: lower Company Debt one space for every two Debt, move Standing to the space marked S, and the Prime Minister takes a passed-law token. Deregulation is now in effect.',
            'Fails: place or flip the Company share victory point token in the Court. Shares can never be worth more than 3 either way. The Prime Minister stays in power and the law is kept for a later vote.'
          ]
        }),
        setting('dereg')
      ]
    },
    {
      id: 'london', group: 'turn', numeral: 'I', title: 'The London Season', short: 'London Season',
      gist: 'Attrition, retirements, prestige cards.',
      intro: 'Skipped on the first turn of the game. Attrition, then retirements, then prestige cards.',
      nodes: [
        you('Before anyone retires', {
          text: 'This favor is on offer at the very start of the phase only.',
          favors: [fav(-2, "Take £1 from the Crown's family treasury.")]
        }),
        table('Attrition', {
          text: "Roll one die for each office card, the Crown's offices included. Add 1 for each fatigue on the card, and 1 more for the Chairman.",
          list: [
            '1 or 2: nothing happens.',
            '3 or 4: add a fatigue to the office.',
            '5 or more: the officeholder retires to the Pensioners box and the office falls vacant.'
          ]
        }),
        crown('The Crown retires its pensioners', {
          text: 'Retirements run clockwise from the Chairman. When its turn comes, the Crown retires its pensioners one at a time.',
          steps: [
            "Halve what is left in the Crown's family treasury, rounding up. That is the most it will spend on this pensioner.",
            'It retires to the prize worth the most victory points that this covers.',
            'It takes the £2 prize only when that retirement is what entitles it to a London Season card.'
          ],
          notes: [
            { only: { difficulty: ['hard', 'expert'] }, text: 'Hard and Expert: in the Final Retirement at the end of the game, the Crown instead spends as much as it can on its pensioners.' }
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
          text: 'Each family that retired someone this turn takes or discards one card from the London Season display. Whoever spent the most on retirements goes first. Ties go to the most window icons, then clockwise from the Prime Minister.'
        }),
        crown("The Crown's card", {
          text: 'It takes the card in the position of the shaded card at the top of the faceup AI card. If that place is empty, it takes the next card to the right, wrapping round to the leftmost.',
          ties: ['splay'],
          list: [
            "*Spouse:* the Crown ignores the card's text, but keeps its retirement discount and victory points.",
            '*Blackmail:* kept facedown. You may not peek at it.',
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
          text: "Discard what is left in the display and deal three new cards, blackmail facedown. Return any family members still in the Pensioners box to their supplies. Pay the bank for this turn's retirements."
        })
      ]
    },
    {
      id: 'family', group: 'turn', numeral: 'II', title: 'Family', short: 'Family',
      gist: mode('One action per family. The Crown reads its climate row.', 'One action for you, two for the Crown from its climate row.'),
      intro: mode(
        'One family action each, clockwise from the Chairman. Then new Company shares are created.',
        'Family actions clockwise from the Chairman: one for you, two for the Crown. Then new Company shares are created.'),
      nodes: [
        table('Take turns', {
          text: mode(
            "Starting with the Chairman's family and going clockwise, each family takes one family action. The Crown acts when its seat comes round.",
            "Starting with the Chairman's family and going clockwise, each family acts in turn. The Crown acts when its seat comes round.")
        }),
        crown('Free writers first', {
          steps: [
            'If four or more offices are vacant, the Crown enlists one writer as a free action.',
            'Then, if a Presidency has no President and no Crown writer, the Crown enlists a writer there as a free action.'
          ]
        }),
        crown("The Crown's family action", {
          text: mode(
            'In a two-player game the Crown takes one action. Read its list from the top and take the first that is possible and that it can pay for.',
            'In a solo game the Crown takes two actions. Read its list from the top: it takes the first that is possible and that it can pay for, then carries on down the list for the second.'),
          ladder: {
            lead: mode('First that it can do', 'First two that it can do'),
            rungs: by(
              'bull', ['Seek Share', 'Purchase Shipyard, £2', 'Enlist Writer', 'Enlist Writer', 'Enlist Officer'],
              'stag', ['Seek Share', 'Enlist Writer', 'Purchase Shipyard, £2', 'Enlist Writer', 'Enlist Officer'],
              'lion', ['Purchase Shipyard, £2', 'Enlist Officer', 'Enlist Writer', 'Enlist Officer'],
              'bear', ['Enlist Officer', 'Purchase Luxury, £4', 'Purchase Workshop, £5', 'Enlist Officer', 'Enlist Writer'],
              'peacock', ['Purchase Workshop, £5', 'Purchase Luxury, £4', 'Enlist Officer', 'Enlist Officer', 'Enlist Writer']),
            end: mode('Nothing possible: the Crown takes no action.', 'Fewer than two possible: the Crown takes what it can.')
          }
        }),
        crown('How it takes each action', {
          list: [
            '*Seek Share:* it takes the cheapest open space on the Stock Exchange. If £3 is the cheapest, it takes the rightmost £3 space.',
            '*Enlist Officer:* the piece goes to the Officers-in-Training box.',
            '*Enlist Writer:* see the next card for where it goes.'
          ]
        }),
        crown('Where a Crown writer goes', {
          ladder: {
            lead: 'First that applies',
            rungs: [
              'A Presidency with no President and no Crown writers.',
              'A Crown Presidency with the fewest Crown writers.',
              'The Presidency with the fewest Crown writers.'
            ]
          },
          ties: ['presidency']
        }),
        crown('If a law grants an extra action', {
          text: 'Only the most recently passed extra-action law counts.',
          steps: [
            "If the action the Crown takes from its list is the same as the law's extra action, treat it as the extra action. The Crown then carries on down the list for its own action.",
            'When the list is done, if it has not yet used the extra action, it attempts it now.'
          ],
          notes: [{ only: SOLO, text: 'In a solo game this can mean three actions from the list in one turn.' }]
        }),
        table('New Company shares', {
          text: 'For each Company Debt, move the rightmost family member on the Stock Exchange into the Court and lower Debt by one. When the Debt is gone, slide the remaining pieces as far right as they will go.'
        })
      ]
    },
    {
      id: 'firms', group: 'turn', mark: 'F', title: 'Firms', short: 'Firms',
      only: { dereg: true },
      gist: 'Investments and strategies. The Crown never founds a firm.',
      intro: 'Only under Deregulation. Investments in any order, then every manager secretly sets a strategy.',
      nodes: [
        crown('The Crown and firms', {
          text: 'The Crown never forms a firm of its own. It always consents to a firm being dissolved or merged.'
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
      gist: 'The Chairman election, then every vacancy.',
      intro: 'Vacant offices are filled in the order printed on the backs of their cards, starting with the Chairman.',
      nodes: [
        you('Company share dealings', {
          text: 'On offer once the New Company Shares step is complete, and not before.',
          notes: [
            'These are Company shares: the family members in the Court of Directors, who elect the Chairman. Every game has them, with or without Deregulation. Firm shares are a separate thing.',
            { only: TWO, text: 'Between the two of you, Company shares can change hands in any deal, at any time, for cash or anything else you may trade.' },
            'The Crown does not bargain. To move a share between you and it, use these favors.'
          ],
          silent: "The Handbook gives each of these favors a few words and no procedure. This guide reads them as an ordinary share transfer paid for in cubes alone: the new owner puts one of their own family members in the share's place, the old piece goes back to its owner's supply, and the Chairman's piece cannot be moved.",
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
              text: 'A candidate needs the support of more than half of all Company shares. If nobody gets there, the former Chairman picks any shareholder.',
              favors: [
                fav('-X', 'Persuade the Crown to support your election.', { only: TWO, x: 'X is the number of Crown shares supporting you.' })
              ],
              silent: 'The Handbook does not say whom a Crown former Chairman picks when nobody reaches a majority.'
            })
          ])
        ], { hint: 'A tie for the most shares counts as a majority for the former Chairman.' }),
        table('Then fill each vacancy', {
          text: 'For each vacant office in card order, the hiring office chooses from its pool of candidates. Hiring your own family needs the consent of every other family in that pool.'
        }),
        branch('hirer', 'Who is hiring for this office?', [
          opt('crown', 'The Crown', [
            crown('The Crown hires', {
              text: 'It always hires its own family if it is able. As for anyone, that takes the consent of every other family in the pool of candidates.',
              ladder: {
                lead: 'Between several candidates it prefers',
                rungs: ['A writer.', 'Then an officer.', 'Then a Governor.']
              },
              ties: ['presidency', 'button'],
              list: [
                flag('gg',
                  '*Governor General:* start at the Chairman and follow the Company Operation ribbon in the direction of the finger on the AI card. The first eligible officeholder gets the post.',
                  '*Director of Trade:* start at the Chairman and follow the Company Operation ribbon in the direction of the finger on the AI card. The first eligible officeholder gets the post.')
              ],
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
        ], { hint: 'Answer again for each vacancy.' })
      ]
    },

    // ------------------------------------------------------------ IV. Company Operation
    {
      id: 'chairman', group: 'ops', numeral: 'IV', title: 'Chairman', short: 'Chairman', holder: 'chairman',
      gist: 'Debt and allocation. A new AI card sets the climate.',
      intro: "First office on the ribbon. The Crown's climate is reset here every turn.",
      nodes: [
        branch('chairman', 'Who is Chairman?', [
          opt('crown', 'The Crown', [
            table('Set the climate first', {
              text: 'Before the Crown acts, flip a new AI card. Find the row of its chart that matches the board and move the climate marker on the Crown board. Then set the same climate at the top of this page.',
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
              text: 'It pays out in this order. A line it cannot pay in full gets as much as possible. Whatever is left at the end goes to the Manager of Shipping.',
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
              favors: [fav(-1, 'At any point before a line is paid, have up to £3 sent to an office you name.')]
            })
          ]),
          opt('you', 'Human', [
            you("The Chairman's due", {
              favors: [fav(-1, 'Owed each turn by a player Chairman. Pay it if you are able.', { must: true })]
            }),
            you('Seek debt', {
              text: 'Advance Company Debt up to three times, for £5 each. Every further advance needs the consent of a majority of Company shares.',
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
              text: 'After you have finished acting, flip a new AI card. Find the row of its chart that matches the board and move the climate marker on the Crown board. Then set the same climate at the top of this page.',
              notes: ['Nobody may change anything on the board between the flip and the new climate.']
            })
          ]),
          opt('vacant', 'Vacant', [
            table('No Chairman', {
              text: VACANT_NOTE,
              silent: 'The Handbook does not say when to flip the AI card in a turn with no Chairman.'
            })
          ])
        ])
      ]
    },
    {
      id: 'trade', group: 'ops', numeral: 'IV', title: 'Director of Trade', short: 'Director of Trade', holder: 'trade',
      only: { gg: false },
      gist: 'Special Envoy, then two transfers.',
      intro: 'Special Envoy first, as often as the office likes. Then up to two transfers of writers or ships.',
      nodes: [
        branch('trade', 'Who is Director of Trade?', [
          opt('crown', 'The Crown', [
            crown('Special Envoy', {
              text: 'The Crown spends exactly £3 on each attempt, for 3 dice. With less than £3 it skips the action. It keeps attempting for as long as £3 or more remains.',
              steps: [
                "On a success it opens the northernmost closed order in the first region on the AI card's strip that the Company does not control."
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
              text: 'It makes 2 transfers, reading this list from the top. It skips any it cannot make, and stops after two or at the end of the list.',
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
              notes: ['When several Presidencies qualify, settle the one it moves from first.'],
              ties: ['presidency', 'ships'],
              favors: [
                fav(-1, "Prevent one transfer. It counts as one of the Crown's two."),
                fav(-2, "Have 1 writer or ship moved to a Presidency or sea zone of your choice. It counts as one of the Crown's two, and it may not undo an earlier transfer.")
              ]
            })
          ]),
          opt('you', 'Human', [
            you('Special Envoy', {
              text: flag('china',
                'Spend £1 a die. On a success, open one closed order in a region the Company does not control.',
                'Spend £1 a die. On a success, open trade with China or open one closed order in a region the Company does not control.'),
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
        setting('china')
      ]
    },
    {
      id: 'governor-general', group: 'ops', numeral: 'IV', title: 'Governor General', short: 'Governor General', holder: 'gg',
      only: { gg: true },
      gist: 'Income from the regions, then Govern.',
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
              text: by(
                'bull stag', 'It chooses Tax for its results. The money is spread evenly among the Crown Presidencies, and any remainder goes to the Company Balance.',
                'lion', 'It chooses Build Company Ship for its results.',
                'bear peacock', 'It chooses Commission Regiment for its results.'),
              ties: ['free'],
              favors: [fav(-2, "Choose a different result for the Crown's successful Govern.")]
            })
          ]),
          opt('you', 'Human', [
            you('Govern', {
              text: 'Add £3 to the Balance for each Company-controlled region, then Govern as you wish.',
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
      gist: 'Fit, buy, lease and place ships.',
      intro: 'The office must spend its treasury down to £2 or less.',
      nodes: [
        branch('shipping', 'Who is Manager of Shipping?', [
          opt('crown', 'The Crown', [
            crown('Fit ships', {
              text: mode(
                'It fits as many of its own ships as it can, at £3 each. Then it fits your ships, and the Button decides whose goes first.',
                'It fits as many of its own ships as it can, at £3 each. Then it fits yours.'),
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
              text: 'Spend until £2 or less is left: £3 to fit a ship from a shipyard, £5 for a Company ship once no ships are left on shipyards, £2 to lease an extra ship.',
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
      gist: 'Army transfers, new officers, Commanders.',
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
              text: 'Player officers first, then Crown officers, each one on its own. Start from the top of the list every time, and use each line in turn to narrow the Presidencies down until one is left.',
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
              text: 'Once every Officer-in-Training has been assigned, it appoints Commanders by the usual rule. Where more than one officer is eligible, it chooses its own.',
              notes: ['If the Military Oversight law has passed, a Crown Military Affairs always demotes a non-Crown Commander when a Crown officer is available in that Army.']
            })
          ]),
          opt('you', 'Human', [
            you('Transfers, officers, Commanders', {
              text: "Make up to two Army transfers and assign every Officer-in-Training. Then appoint a Commander wherever the post is vacant, or another family now has more pieces in that Army than the Commander's.",
              favors: [
                fav(1, 'Assign the Crown as Commander of an Army. This applies every time you are able, even when you had no other choice.', { must: true })
              ]
            })
          ]),
          opt('vacant', 'Vacant', [table('No Military Affairs', { text: VACANT_NOTE })])
        ])
      ]
    },
    presidency('bombay', 'Bombay', 'Governors, Commander, Trade.'),
    presidency('madras', 'Madras', 'Governors, Commander, Trade.'),
    presidency('bengal', 'Bengal', 'Governors, Commander, Trade.'),
    {
      id: 'china', group: 'ops', numeral: 'IV', title: 'Superintendent of Trade in China', short: 'China', holder: 'china',
      only: { china: true },
      gist: 'One roll for the ships in China.',
      intro: 'Acts after the Bengal Presidency. One attempt, one die for each ship in China.',
      nodes: [
        branch('china', 'Who is Superintendent?', [
          opt('crown', 'The Crown', [
            crown('Trade in China', {
              text: tpl(by('bull', 1, 'stag lion', 2, 'bear peacock', 3), function (n) {
                return 'It rolls one die for every ship in China, as long as that gives it at least *' + dice(n) + '*. With fewer, it does not trade.';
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
      gist: '£1 for each fitted shipyard and each workshop.',
      intro: 'Every family collects, the Crown included.',
      nodes: [
        table('Collect bonuses', {
          text: 'Each family takes £1 for each shipyard whose ship has been fitted, and £1 for each workshop.',
          notes: [{ only: { dereg: true }, text: 'A workshop invested in a firm pays no bonus.' }]
        })
      ]
    },
    {
      id: 'revenue', group: 'turn', numeral: 'VI', title: 'Revenue', short: 'Revenue',
      gist: 'Expenses, expectations, dividends.',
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
          text: 'Lower the Balance by £1 for each Debt, each regiment and officer in an Army (not Commanders), and each ship in the three sea zones. If the Company cannot pay, it takes emergency loans: each adds £5 and one Debt. Then the Balance is set to zero.',
          list: [
            'One or two emergency loans: Standing drops one space.',
            'Three or more: Standing drops two spaces.'
          ],
          notes: ['If the Crown is Chairman and emergency loans are taken, it always discards Royal Protection, if that is available.']
        }),
        table('Expectations', {
          text: 'If the Balance is below the Expectations value under the Standing marker, Standing drops one space.'
        }),
        branch('chairman', 'Dividends', [
          opt('crown', 'Crown Chairman', [
            crown('Dividends', {
              text: tpl(by('bull', 0, 'stag', 2, 'lion', 4, 'bear', 6, 'peacock', 8), function (n) {
                return 'It tries to pay at least one dividend. It pays more for as long as that still leaves *£' + n + '* in the Company Balance.';
              }),
              notes: ['Standing rises one space if more is paid out in total than Expectations.'],
              favors: [
                fav(by('bull stag', -2, 'lion bear peacock', -1), 'The Crown pays one dividend fewer.'),
                fav(by('bull stag', -1, 'lion bear peacock', -2), 'The Crown pays one dividend more.')
              ]
            })
          ]),
          opt('you', 'Human Chairman', [
            you('Dividends', {
              text: "Pay as many dividends as you like. Each costs £1 for every Company share, the Chairman's included. Standing rises one space if more is paid out in total than Expectations."
            })
          ]),
          opt('vacant', 'Vacant', [table('No Chairman', { text: 'No dividends are paid.' })])
        ], { echo: true })
      ]
    },
    {
      id: 'events', group: 'turn', numeral: 'VII', title: 'Events in India', short: 'Events in India',
      gist: 'The storm die, then events.',
      intro: 'Storms at sea, then as many events as the storm die shows.',
      nodes: [
        table('Storms', {
          text: 'Roll the storm die. In each sea zone it shows, roll a die for every ship except Company ships and extra ships.',
          list: [
            '1 or 2: the ship is safe.',
            '3 or 4: the ship is fatigued. A ship that was already fatigued sinks.',
            '5 or 6: the ship sinks and returns to its shipyard.'
          ]
        }),
        table('Events', { text: 'Resolve as many event tiles as the storm die shows.' }),
        crown('If a Crown Commander must meet a Crisis', {
          text: mode(
            'The player holding the Button chooses which pieces of that Army are exhausted.',
            'You choose which pieces of that Army are exhausted.')
        })
      ]
    },
    {
      id: 'parliament', group: 'turn', numeral: 'VIII', title: 'Parliament Meets', short: 'Parliament',
      gist: 'A law, a climate shift, a vote.',
      intro: 'A law is chosen, the climate may shift, and then everyone votes. The Crown votes first.',
      nodes: [
        branch('pm', 'Who is Prime Minister?', [
          opt('crown', 'The Crown', [
            tool('shift', 'Climate shift first'),
            crown('Draw the law', {
              text: 'It draws laws one at a time until it reaches the position of the shaded card at the top of the AI card: first, second or third. That law is its choice. A dilemma stops the draw and must be voted on.',
              ties: ['splay'],
              favors: [
                fav(-2, 'The Crown stops drawing and selects the law just drawn.'),
                fav(-2, 'The Crown skips the law just drawn and draws again. It must select the third law drawn.')
              ]
            }),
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
            })
          ]),
          opt('you', 'Human', [
            you('Draw the law and set the policy', {
              text: "Reveal up to three laws, one at a time, and select one. A dilemma stops the draw and must be selected. Then turn the dial either way to the first space that matches the law's icon.",
              notes: ['The Handbook puts the climate shift after the law is chosen and before the voting begins.']
            }),
            tool('shift', 'Then the climate shifts')
          ])
        ]),
        crown('The Crown votes first', {
          text: 'Whoever is Prime Minister, the Crown casts its votes before anyone else, for or against as its voting plan says.',
          list: [
            'It casts every vote on its enterprises.',
            'Unlike a player, it also receives extra votes for the size of its treasury, as below.',
            'As Prime Minister it may still vote against its own law, and it may be Prime Minister and Opposition Leader at once.'
          ],
          table: {
            head: ['Crown treasury', 'Extra votes'],
            rows: [['£0 to £3', 'none'], ['£4 to £6', '+1'], ['£7 to £10', '+2'], ['£11 to £14', '+3'], ['£15 or more', '+4']]
          }
        }),
        tool('laws', 'For or against?'),
        table('Count the votes', {
          text: 'At -1 support or less, the law fails: the Opposition Leader becomes Prime Minister, moves the policy to either adjacent space and resolves it. Otherwise the law passes: resolve the selected policy, then the law.',
          silent: 'The Handbook does not cover a Crown that becomes Prime Minister on a failed law. Comparing the two adjacent spaces the way it compares policies as Prime Minister is the natural fit.'
        }),
        crown('Royal Privilege', {
          text: "If the Crown cannot afford a tax, it takes what it lacks from the Company's funds, and the Company takes emergency loans if it must. This can make the Company fail. If the Crown is Chairman, Royal Protection is discarded if it is available."
        }),
        setting('gg'),
        setting('china')
      ]
    },
    {
      id: 'upkeep', group: 'turn', numeral: 'IX', title: 'Upkeep and Refresh', short: 'Upkeep',
      gist: 'Pay for prizes, then reset the board.',
      intro: 'Pay for your prizes, then reset the board for the next turn.',
      nodes: [
        table('Upkeep', {
          text: "Each family pays the upkeep printed on every prize it has a family member on. A member you cannot pay for returns to your supply, and you lose that prize's victory points."
        }),
        crown("The Crown's upkeep", {
          text: "The Crown pays its family expenses. If it cannot, it uses Royal Privilege: the shortfall comes out of the Company's funds, with emergency loans if the Company must take them."
        }),
        you('Writers left idle', {
          only: SOLO,
          text: 'Check each Crown Presidency before the writers go back.',
          favors: [fav(1, 'You have one or more writers in a Crown Presidency, and none of them is coming back from an order in that Presidency.')]
        }),
        table('Refresh', {
          text: 'Skip this on the final turn and go to Final Scoring.',
          list: [
            'Return writers to their Presidencies.',
            'Return filled-order tokens and Presidency dividers to the supply.',
            'Return extra ships to the supply.',
            'Exhausted officers and regiments become active. Active local alliances are exhausted.',
            'Advance the turn marker.'
          ]
        }),
        table('Final Scoring, solo', {
          only: SOLO,
          list: [
            'Only first place in the Power Award scores victory points.',
            'If the Company failed, adjust your own victory points, and only yours, by the turn it failed on.'
          ],
          table: scen({
            '1710': { grid: true, head: ['Turn', '1', '2', '3', '4', '5', '6', '7', '8'], rows: [['Points', '-5', '-4', '-3', '-2', '-1', '0', '0', '0']] },
            long: { grid: true, head: ['Turn', '1', '2', '3', '4', '5', '6', '7', '8'], rows: [['Points', '-5', '-4', '-3', '-2', '-1', '0', '0', '0']] },
            '1758': { grid: true, head: ['Turn', '3', '4', '5', '6', '7'], rows: [['Points', '-5', '-4', '-3', '-2', '-1']] },
            '1813': { grid: true, head: ['Turn', '5', '6', '7', '8'], rows: [['Points', '-4', '-3', '-2', '-1']] }
          })
        })
      ]
    },

    // ------------------------------------------------------------ Reference
    {
      id: 'favors', group: 'ref', title: 'Favors at any time', short: 'Favors at any time',
      gist: '',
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
              only: { difficulty: ['easy'] },
              x: 'Easy mode only. X is the turn number halved, rounded up.'
            })
          ],
          silent: flag('dereg', '', 'The Crown board names the Firms phase, which exists only under Deregulation. Without it, this guide takes the window to open where that phase would fall: after Family, before Hiring.')
        })
      ]
    },
    {
      id: 'ai-card', group: 'ref', title: 'Tie-breaks and the AI card', short: 'Tie-breaks',
      gist: '',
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
            '*Longest* and *shortest trade route* mean the most orders a President could fill in one go, whatever the number of ships.'
          ],
          silent: 'The Handbook never defines a "Crown Presidency". This guide reads it as a Presidency whose President is a Crown family member, and a "player Presidency" as one whose President is yours.'
        })
      ]
    }
  ];

  // ---------------------------------------------------------------- The Crown's voting plan
  // for: climates in which it votes for (it votes against in the rest)
  // ask: a yes/no question; yes: the vote on a "yes" (the other vote on a "no")

  var LAWS = [
    { id: 'army-spending', name: 'Army Spending', for: ['bear', 'peacock'] },
    { id: 'board-of-control', name: 'Board of Control', ask: 'Is the Crown Prime Minister?', yes: 'for',
      note: 'If it passes, the Crown as Prime Minister removes a player from office at the first opportunity.' },
    { id: 'calico-acts', name: 'Calico Acts', ask: 'Does the Crown have the most workshops?', yes: 'for' },
    { id: 'company-aids-government', name: 'Company Aids Government', for: ['bear', 'peacock'] },
    { id: 'debt-restructure', name: 'Debt Restructure', for: ['bull', 'stag'] },
    { id: 'envoy-to-china', name: 'Envoy to China', for: ['lion', 'bear', 'peacock'] },
    { id: 'governor-general', name: 'Governor General', ask: 'Is the Crown Director of Trade?', yes: 'for' },
    { id: 'inclosure-acts', name: 'Inclosure Acts', ask: 'Does the Crown have the most prizes?', yes: 'for' },
    { id: 'industry-subsidy', name: 'Industry Subsidy', for: ['lion', 'bear', 'peacock'] },
    { id: 'masses-demand-franchise', name: 'Masses Demand Franchise!', dilemma: true,
      ask: 'Does the Crown have the most Rotten Boroughs?', yes: 'against' },
    { id: 'military-oversight', name: 'Military Oversight', ask: 'Is the Crown Prime Minister?', yes: 'for',
      note: 'Once it has passed, a Crown Military Affairs always demotes a non-Crown Commander when a Crown officer is available in that Army.' },
    { id: 'old-ideas-made-new', name: 'Old Ideas Made New!', dilemma: true,
      special: 'The voting plan gives no vote for this dilemma. If the Crown is Prime Minister, choose the law at random.' },
    { id: 'public-demands-impeachment', name: 'Public Demands Impeachment!', dilemma: true,
      ask: 'Is the Crown Prime Minister?', yes: 'for',
      note: "As Prime Minister it selects the first player-held office from left to right along the ribbon. If every office is the Crown's, choose at random." },
    { id: 'relief-demanded-for-indian-famine', name: 'Relief Demanded for Indian Famine!', dilemma: true,
      ask: 'Does the Crown have the most of the given policy?', yes: 'against' },
    { id: 'royal-protection', name: 'Royal Protection', ask: 'Does the Crown have the most luxuries?', yes: 'for' },
    { id: 'sepoy-recruitment', name: 'Sepoy Recruitment', for: ['lion', 'bear', 'peacock'] },
    { id: 'ship-subsidy', name: 'Ship Subsidy', for: ['bull', 'stag', 'lion'] },
    { id: 'tenure-limits', name: 'Tenure Limits', ask: 'Is the Crown Chairman?', yes: 'against' },
    { id: 'trade-regulations', name: 'Trade Regulations', for: ['bear', 'peacock'] },
    { id: 'treasure-reform', name: 'Treasure Reform', for: ['bull', 'stag'] },
    { id: 'war-against-france', name: 'War Against France!', dilemma: true,
      ask: 'Is the Crown Prime Minister?', yes: 'for',
      note: 'As Prime Minister it selects player ships and officers first, then Company ships, then Crown ships and officers.' },
    { id: 'window-tax-repeal', name: 'Window Tax Repeal', for: ['peacock'] },
    { id: 'writer-graft-reform', name: 'Writer Graft Reform', for: ['bull'] },
    { id: 'writer-privileges', name: 'Writer Privileges', ask: 'Does the Crown have the most writers currently on orders?', yes: 'for' },
    { id: 'zamindar-taxes', name: 'Zamindar Taxes', ask: 'Does the Crown have the most Governors?', yes: 'for' }
  ];

  var GROUPS = [
    { id: 'start', title: 'Before play' },
    { id: 'turn', title: 'The turn' },
    { id: 'ref', title: 'Reference' }
  ];

  return {
    CLIMATES: CLIMATES,
    SETTINGS: SETTINGS,
    TIES: TIES,
    STOPS: STOPS,
    LAWS: LAWS,
    GROUPS: GROUPS
  };
});

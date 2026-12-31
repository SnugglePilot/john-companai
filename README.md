# John CompanAI

**Use it here: https://snugglepilot.github.io/john-companai/**

A phase-by-phase guide for running the Crown, the automated family in a solo
or two-player game of John Company (second edition). Setup has selectors for
Solo / Two players and for the scenario, and every page follows them. You keep
the board and carry out the actions; the guide tells you what the Crown does at
each step, how it breaks ties, and what your promise cubes can buy from it.

This is an unofficial fan-made player aid. It is not affiliated with or
endorsed by Wehrlegig Games, and you need the game and its Crown Handbook to
play.

To run it yourself, open `index.html` in a browser. Nothing to install or
build.

## Using it

- **Setup** holds the player count, the scenario and the difficulty. **Begin
  The Game** opens the Family phase, since the first turn has no London Season.
- Set the **climate** at the top to match the marker on the Crown board. Every
  chart in the handbook collapses to the one column that applies.
- Walk the turn with **Next** and answer the questions as they come. Who holds
  an office is remembered for later turns. Anything about the board this turn
  (what the Crown can afford, how strong an Army is, the law on the table) is
  asked again next turn.
- Switches for Deregulation, the Governor General and trade with China sit on
  the stops where those things happen. They add or remove stops.
- Parliament has a **climate shift** calculator and works out the Crown's
  **vote** once you pick the law. Roll the dice at the table and type in the
  result: the page rolls nothing.
- After the last turn, Upkeep leads to **Final Scoring**.
- **Clear all saved decisions** (bottom of the sidebar) starts over.

## Tools

    npm run check                 every check; exit code 0 means all passed
    npm run crown -- stops        list the stops
    npm run crown -- show bombay --climate bear --crown all
    npm run crown -- turn --climate stag --you all
    npm run crown -- show family --solo            the solo rules (default: two players)
    npm run crown -- stops --scenario 1813         1710 (default), long, 1758 or 1813
    npm run crown -- shift 3 4 --climate lion      Standing 3, 4 successes
    npm run crown -- vote "Ship Subsidy" --climate bear
    npm run crown -- questions                     every question and its answers
    npm run crown -- show family --solo --answer fam-1=writer --answer fam-2=officer
    npm run serve                 http://localhost:8710
    python3 tools/make-icons.py   redraw the PNG icons after changing favicon.svg

`node tools/crown.js` with no arguments prints every option. Add `--json` to
get the same view the page draws, as data.

In the page, `window.CrownGuide.dispatch({ type: 'climate', id: 'bear' })`
drives it without clicking and `getState()` reads it back. Nothing in the page
waits on a timer or rolls a die.

## Layout

    js/rules.js    the rules as data (the only file to edit when a rule is wrong)
    js/engine.js   rules + climate + settings + answers -> a view of one stop
    js/state.js    the page's state and every action that changes it
    js/render.js   a view -> HTML
    js/app.js      wiring: events, saving, focus
    tools/         check.js (all checks), crown.js (command line), make-icons.py

`tools/check.js` re-types a spot value from every chart in the handbook and
compares it with `rules.js`, so a slip in the data fails the check.

## Sources

Paraphrased from the Crown Handbook and the "Playing with One or Two" section
of the Rules of Play, both published by Wehrlegig Games. Rules that differ
between solo and two-player games, or between scenarios, are written once in
`js/rules.js`, with `mode(two, solo)`, `scen({...})`, `flag(key, on, off)` or
`only: {...}`. A rule the difficulty changes carries `only: { difficulty }`
and is drawn with that difficulty's badge. Roll results are written `{1-2}`,
`{3-4}` and `{5-6}` and drawn as dice. Where the handbook is silent the guide
says so, in a box marked "Not in the Handbook", instead of inventing a rule.
If this guide and the printed rules disagree, the printed rules are right.

John Company was designed by Cole Wehrle; the Crown by Richard Wilkins. This
is an unofficial player aid and uses none of the game's artwork.

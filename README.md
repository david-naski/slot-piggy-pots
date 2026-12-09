# The Piggy Show

5x4, 40-line video slot client (Pixi v8 + gsap + Spine + TypeScript): coin collect, three
hold & spin bonuses, Bonus Bet and Bonus Buy. Server-authoritative against the engine in
`C:\Projects\engine` (`gameId: 3-piggy-pots`).

```
cd C:\Projects\engine && npm run dev     # engine on :3000
npm run dev                                # client on :5174
npm run verify:engine                      # wire invariants over real rounds
npm run smoke                              # headless end-to-end run with screenshots
```

Architecture, conventions and art notes: see `CLAUDE.md`.

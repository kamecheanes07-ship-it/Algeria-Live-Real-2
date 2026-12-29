# Handoff
```
node scripts/fetch-assets.mjs          # rebuild assets + ASSET_CATALOG.json
npx tsx scripts/build-regions.ts       # region data (existing files are kept)
npx tsx --test tests/physics.test.ts tests/economy.test.ts
npm run build
# browser tests, server on :3000, Playwright installed in some PW_DIR:
PW_DIR=/path node tests/e2e/probe.mjs tests/e2e/gameplay.mjs
PW_DIR=/path node tests/e2e/probe.mjs tests/e2e/stats.mjs
```
Next priorities: (1) benchmark on the GT 610 and tune Low; (2) junction priority and lane changes; (3) acquire licensed real-model cars; (4) better character animations; (5) seamless multi-tile streaming.

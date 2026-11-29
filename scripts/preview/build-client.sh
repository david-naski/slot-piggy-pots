#!/bin/bash
# Headless preview without Vite: bundles the client and the REAL 3-piggy-pots engine class with esbuild
# (for Linux sandboxes / CI where Vite's Windows binaries are missing). On Windows use `npm run dev`.
#   ESBUILD=/path/to/esbuild ENGINE=../engine scripts/preview/build-client.sh
#   node scripts/preview/server.mjs .preview/site      # http://localhost:5199/?engine=http://localhost:5199
set -e
cd "$(dirname "$0")/../.."
ESBUILD=${ESBUILD:-npx esbuild}
ENGINE=${ENGINE:-../engine}
OUT=.preview/site
rm -rf .preview && mkdir -p $OUT
cp -r public/assets $OUT/assets
sed 's#<script type="module" src="/src/main.ts"></script>#<script type="module" src="/main.js"></script>#' index.html > $OUT/index.html
$ESBUILD src/main.ts --bundle --format=esm --target=es2022 --outfile=$OUT/main.js \
  --define:import.meta.env.BASE_URL='"/"' --define:import.meta.env.DEV=true --define:import.meta.env.PROD=false --define:import.meta.env.MODE='"development"' --log-level=warning
echo "export { ThreePiggyPots } from '$(realpath $ENGINE)/src/engines/3-piggy-pots/engine';" > .preview/engine-entry.ts
$ESBUILD .preview/engine-entry.ts --bundle --platform=node --format=esm --outfile=.preview/engine.bundle.mjs --log-level=warning
echo "built .preview/"

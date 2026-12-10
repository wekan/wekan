#!/usr/bin/env bash
set -euo pipefail

cd /home/wekan/app
npm ci --no-audit
/home/wekan/.meteor/meteor build .build --directory
node releases/prepare-bundle-npm.mjs .build/bundle
cd .build/bundle/programs/server
npm install

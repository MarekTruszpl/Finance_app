#!/bin/sh
# Запуск всех проверок в песочнице или на Mac: sh dev-tests/run.sh (из корня проекта)
set -e
T=$(mktemp -d)
cp *.js dev-tests/*.js "$T"/
rm -f "$T/service-worker.js" "$T/theme-init.js"
echo '{"type":"module"}' > "$T/package.json"
cd "$T"
node tests.js
node ui-slide-test.js
node trips-flow-test.js
node daily-flow-test.js
node stats-general-flow-test.js
node history-view-test.js

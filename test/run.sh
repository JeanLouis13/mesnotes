#!/bin/sh
# Lance tous les tests automatiques de MesNotes (faux Google + Chrome).
cd "$(dirname "$0")"
export NODE_PATH=$(npm root -g)
python3 make-keep-zip.py >/dev/null
node mock-server.js .. 8765 > /tmp/mock.log 2>&1 &
MOCK=$!
sleep 1
for t in s1 s2 s3 s4 s5 s6; do echo "== $t"; node $t.js || { kill $MOCK; exit 1; }; done
kill $MOCK

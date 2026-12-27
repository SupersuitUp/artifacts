#!/bin/sh
# Stills of the opening in real iPhone Safari, from the simulator that is booted.
# ios.sh <out-prefix> <ms...>     (-1 = closed)     DEMO=http://localhost:5199/ WAIT=9
P=$1; shift
for ms in "$@"; do
  xcrun simctl openurl booted "${DEMO:-http://localhost:5199/}?at=$ms"
  sleep "${WAIT:-9}"
  xcrun simctl io booted screenshot "$P-$(printf %05d $((ms+1))).png" >/dev/null 2>&1
done

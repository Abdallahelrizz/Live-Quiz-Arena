#!/bin/bash
# Two-device session helper. Waits for the first room created on the server
# (the user's host GUI), joins 4 bot players to it, then, once that room's
# quiz starts, runs 2 more bot rooms of 5 so 3 rooms play at the same time.
set -u
cd "/Users/abdallahelrizz/Library/CloudStorage/OneDrive-LebaneseAmericanUniversity/Documents/semester 7/Networks/Project"
OUT=docs/test-results/2026-11-28/two-devices
LOG=$OUT/server-log.txt
IP=192.168.1.54

PIN="${1:-}"
until [ -n "$PIN" ]; do
  PIN=$(grep -o "created room [0-9]\{6\}" "$LOG" | head -1 | grep -o "[0-9]\{6\}")
  sleep 1
done
echo "user's room: $PIN"
python3 -u -m fatrat.client.bot --server $IP --pin "$PIN" --players 4 --prefix Bot > "$OUT/bots-in-user-room-round2.txt" 2>&1 &

until grep -q "START_QUIZ -> room $PIN" "$LOG"; do sleep 1; done
echo "room $PIN started: launching 2 bot rooms"
python3 -u -m fatrat.client.bot --server $IP --rooms 2 --players 5 --quiz quizzes/networks.json > "$OUT/bot-rooms-round2.txt" 2>&1
echo "bot rooms finished"
wait
echo "bots in user's room finished"

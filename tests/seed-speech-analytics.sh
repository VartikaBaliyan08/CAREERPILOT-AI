#!/usr/bin/env bash
# ============================================================================
# Seed voice-interview data for Speech Analytics E2E verification.
# Registers a demo user, runs two VOICE sessions through the real pipeline
# (create → generate questions → submit answers → attach recordings → complete)
# so /api/speech/overview has meaningful cross-session data.
# ============================================================================
set -euo pipefail
BASE="http://localhost:3000"
JAR=/tmp/cp_seed_cookies.txt
rm -f "$JAR"

echo "== auth =="
LOGIN=$(curl -s -c "$JAR" -X POST "$BASE/api/auth/login" -H "Content-Type: application/json" \
  -d '{"email":"speech.demo@careerpilot.ai","password":"SpeechDemo123"}' || true)
if ! echo "$LOGIN" | jq -e '.success' >/dev/null 2>&1; then
  REGISTER=$(curl -s -c "$JAR" -X POST "$BASE/api/auth/register" -H "Content-Type: application/json" \
    -d '{"name":"Speech Demo","email":"speech.demo@careerpilot.ai","password":"SpeechDemo123"}')
  echo "$REGISTER" | jq -c '{ok:.success, user:.data.user.email}' || { echo "$REGISTER"; exit 1; }
else
  echo "existing user logged in"
fi

# make_vac <sec> — tiny spoken-like wav (amplitude-modulated tone bursts)
make_vac() {
  python3 - "$1" "$2" <<'PY'
import sys, wave, struct, math
secs, path = int(sys.argv[1]), sys.argv[2]
rate = 8000
frames = []
for i in range(rate * secs):
    t = i / rate
    gate = 0.6 + 0.4 * math.sin(2 * math.pi * 3.1 * t)
    v = int(9000 * gate * math.sin(2 * math.pi * 210 * t))
    frames.append(struct.pack("<h", v))
with wave.open(path, "w") as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(rate)
    w.writeframes(b"".join(frames))
PY
}

# submit_answer <interviewId> <questionId> <durationSec> <transcript> [wavSecs]
submit_answer() {
  local iid="$1" qid="$2" dur="$3" text="$4" wav="${5:-0}"
  local RES
  RES=$(curl -s -b "$JAR" -X POST "$BASE/api/interviews/$iid/answers" -H "Content-Type: application/json" \
    -d "$(jq -n --arg q "$qid" --arg t "$text" --argjson d "$dur" '{questionId:$q,answerText:$t,durationSec:$d}')")
  local ANSWER_ID SPEECH
  ANSWER_ID=$(echo "$RES" | jq -r '.data.answer.id // empty')
  SPEECH=$(echo "$RES" | jq -c '.data.speech' 2>/dev/null)
  if [ -z "$ANSWER_ID" ]; then echo "SUBMIT FAILED: $(echo "$RES" | head -c 300)"; exit 1; fi
  echo "  answer $ANSWER_ID speech=$SPEECH"
  if [ "$wav" -gt 0 ]; then
    local TMP=/tmp/seed_$ANSWER_ID.wav
    make_vac "$wav" "$TMP"
    local UP
    UP=$(curl -s -b "$JAR" -X POST "$BASE/api/interviews/$iid/answers/$ANSWER_ID/audio" \
      -F "audio=@$TMP;type=audio/wav" -F "durationSec=$wav")
    echo "  audio: $(echo "$UP" | jq -c '.data.audioUrl // .error')"
    rm -f "$TMP"
  fi
}

# ---------------------------------------------------------------------------
# Session A — Senior Backend Engineer (5 answers, completed)
# ---------------------------------------------------------------------------
echo "== session A =="
A=$(curl -s -b "$JAR" -X POST "$BASE/api/interviews" -H "Content-Type: application/json" \
  -d '{"role":"Senior Backend Engineer","mode":"VOICE","difficulty":"MEDIUM","questionCount":5}')
A_ID=$(echo "$A" | jq -r '.data.interview.id // empty')
[ -n "$A_ID" ] || { echo "create A failed: $(echo "$A" | head -c 300)"; exit 1; }
echo "  interview $A_ID"
curl -s -b "$JAR" -X POST "$BASE/api/interviews/$A_ID/questions/generate" >/dev/null
A_QS=$(curl -s -b "$JAR" "$BASE/api/interviews/$A_ID" | jq -r '.data.interview.questions | sort_by(.orderIndex) | .[].id')

readarray -t A_Q <<<"$A_QS"

submit_answer "$A_ID" "${A_Q[0]}" 42 "In my last role I migrated a monolith to event-driven services on Kafka. I started by mapping the domain boundaries, then introduced outbox tables so writes stayed atomic, and rolled traffic over consumer group by consumer group. Latency dropped forty percent and we could deploy each service independently." 3
submit_answer "$A_ID" "${A_Q[1]}" 55 "Um, so, basically the way I like to think about it is, you know, you sort of start with indexes. Like, if a query is slow I basically check the plan first, and uh, then you know maybe add a covering index. I mean caching helps too, basically Redis, like it cut our read load by, uh, a lot honestly." 2
submit_answer "$A_ID" "${A_Q[2]}" 18 "I would profile the hot path, benchmark the candidate data structures, verify memory locality, then A B test the change against real traffic before committing. Decisions follow measurements, not taste, so the team can audit the trade-off later with numbers rather than opinions." 3
submit_answer "$A_ID" "${A_Q[3]}" 60 "Maybe I would probably start with a proof of concept, I guess. We would perhaps validate the, uh, assumption with a small cohort and hopefully measure whether it works. I suppose if it does not, then maybe we would possibly go back to the design board and try something somewhat different, hopefully quickly." 2
submit_answer "$A_ID" "${A_Q[4]}" 48 "I led our zero-downtime migration by pairing every schema change with backward-compatible code. We used expand and contract phases: first add columns and dual-write, then backfill, then switch reads, then remove the legacy path. Each phase had a rollback plan and an owner, so on-call never faced an unrecoverable state." 3

echo "== complete A =="
curl -s -b "$JAR" -X POST "$BASE/api/interviews/$A_ID/complete" | jq -c '{ok:.success, overall:.data.report.overallScore}'

# ---------------------------------------------------------------------------
# Session B — Product Manager (3 answers, still in progress)
# ---------------------------------------------------------------------------
echo "== session B =="
B=$(curl -s -b "$JAR" -X POST "$BASE/api/interviews" -H "Content-Type: application/json" \
  -d '{"role":"Product Manager","mode":"VOICE","difficulty":"HARD","questionCount":4}')
B_ID=$(echo "$B" | jq -r '.data.interview.id // empty')
[ -n "$B_ID" ] || { echo "create B failed: $(echo "$B" | head -c 300)"; exit 1; }
echo "  interview $B_ID"
curl -s -b "$JAR" -X POST "$BASE/api/interviews/$B_ID/questions/generate" >/dev/null
B_QS=$(curl -s -b "$JAR" "$BASE/api/interviews/$B_ID" | jq -r '.data.interview.questions | sort_by(.orderIndex) | .[].id')
readarray -t B_Q <<<"$B_QS"

submit_answer "$B_ID" "${B_Q[0]}" 38 "I prioritize by impact over effort, but I anchor every call to the quarterly outcome. I score candidates on reach, confidence and effort, then pressure-test the top three with engineering. That keeps the roadmap honest and gives stakeholders a transparent, repeatable rationale for every trade-off." 3
submit_answer "$B_ID" "${B_Q[1]}" 52 "Like, the launch basically had three risks, um, adoption, churn and support load. So we you know staged the rollout, like one percent first, basically watching dashboards, and uh we sort of wrote runbooks with support before, I mean before anything went wide, which basically, honestly, saved us." 2
submit_answer "$B_ID" "${B_Q[2]}" 26 "Retention told the truth. Signups looked great, but week four cohort retention stalled, so I paused acquisition, interviewed twelve churned teams, and reframed onboarding around their first success moment instead of feature tours. Two cycles later the curve bent upward." 2

echo "== verify overview =="
curl -s -b "$JAR" "$BASE/api/speech/overview" | jq -c '{ok:.success, answers:.data.totals.voiceAnswerCount, sessions:.data.totals.sessionCount, wpm:.data.totals.avgWordsPerMinute, clarity:.data.totals.avgClarityScore, fillers:.data.totals.totalFillers, trendLen:(.data.trend|length), topFiller:.data.topFillers[0]}'

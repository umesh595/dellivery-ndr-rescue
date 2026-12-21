# Eval history log

Automated runs of `server/eval/run_eval.js` against a fresh sample of the gold set and the
live TMS sandbox, appended by `.github/workflows/daily-eval-log.yml` twice a day during the
5-day build window (21-27 Dec 2026), so the pilot's correctness is continuously verified
even on days the author had no laptop access. Manual full-300-sample runs are recorded here
too when done by hand.

## 2026-12-21 (manual, full 300-sample run)
See commit history for the exact output; summary: accuracy and failure analysis drove
several NLU/dialogue fixes documented in commit messages around this date (Hinglish
false-positive language detection, off-topic vs. date-word collision, Tamil/Hindi abuse-word
coverage, refusal-phrase regex tolerance, and a timestamp-format bug that made the reminder
scheduler fire immediately instead of after its configured delay).

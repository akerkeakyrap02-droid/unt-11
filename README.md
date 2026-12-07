# unt-11 : English Test Prep

UNT (ЕНТ/ҰБТ) English grammar and vocabulary practice. HTML + JavaScript + Supabase.

## Setup
1. Fresh database only: run `schema.sql`, then `seed.sql`. Change or delete the demo accounts at once, because their passwords are public.
2. Run `migration_progress.sql` (also for an existing database).
3. Put your Supabase URL and publishable key in `config.js`.

## Progress features
- Test status for each student: Not done yet / Unfinished / Completed, plus "New", a reminder banner and a filter.
- My Progress: summary, score per test, chart over time, topics to revise, most-missed questions.
- Retry my mistakes: practice only, official scores do not change.
- Settings (60%, 80%, minimum answers, "New" days) are in `config.js`.
- A skipped question counts as wrong in accuracy.

## Sample data
See the instructions at the top of `seed_progress.sql`.

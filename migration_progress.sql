-- =====================================================================
-- English Test Prep | Progress features
-- Run in Supabase: SQL Editor -> New query -> paste all -> Run.
-- Safe to run more than once. Does not delete any data.
-- =====================================================================

-- Make sure matching questions and reading passages are supported.
alter type public.question_type add value if not exists 'matching';
alter table public.questions add column if not exists passage text;

-- Fix matching grading ONLY if your current grader does not handle it.
do $mig$
begin
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'public' and p.proname = 'grade_answer' and p.prosrc ilike '%matching%') then
    create or replace function public.grade_answer(t public.question_type, key jsonb, ans jsonb) returns boolean
    language plpgsql immutable as $fn$
    declare a text[]; k text[];
    begin
      if ans is null or jsonb_typeof(ans) = 'null' or key is null then return false; end if;
      if t::text = 'matching' then
        return ans = key;
      elsif t::text = 'single' then
        return upper(btrim(ans #>> '{}')) = upper(btrim(key #>> '{}'));
      elsif t::text = 'multiple' then
        if jsonb_typeof(ans) <> 'array' or jsonb_typeof(key) <> 'array' then return false; end if;
        select coalesce(array_agg(upper(btrim(e.x)) order by upper(btrim(e.x))), '{}')
          into a from jsonb_array_elements_text(ans) as e(x);
        select coalesce(array_agg(upper(btrim(e.x)) order by upper(btrim(e.x))), '{}')
          into k from jsonb_array_elements_text(key) as e(x);
        return a = k;
      else
        if jsonb_typeof(key) = 'array' then
          return exists (select 1 from jsonb_array_elements_text(key) as e(x)
                          where public.norm_text(e.x) = public.norm_text(ans #>> '{}'));
        end if;
        return public.norm_text(key #>> '{}') = public.norm_text(ans #>> '{}');
      end if;
    end $fn$;
  end if;
end $mig$;

-- Status of every live test for the logged-in student.
create or replace view public.my_test_status with (security_invoker = true) as
select t.id as test_id, t.topic_id, tp.title as topic, t.title, t.live_since, t.question_count,
       case when b.score is not null then 'completed'
            when o.open then 'in_progress'
            else 'not_started' end as status,
       coalesce(o.open, false) as has_open,
       b.score as best_score, b.max_score as best_max
  from public.live_tests t
  join public.topics tp on tp.id = t.topic_id and not tp.hidden
  left join lateral (
    select a.score, a.max_score from public.attempts a
     where a.test_id = t.id and a.user_id = auth.uid() and a.submitted_at is not null
     order by a.score / nullif(a.max_score, 0) desc nulls last limit 1) b on true
  left join lateral (
    select true as open from public.attempts a
     where a.test_id = t.id and a.user_id = auth.uid() and a.submitted_at is null limit 1) o on true
 where t.question_count > 0;

-- One row per completed test: latest result, best result, number of attempts.
create or replace view public.my_test_scores with (security_invoker = true) as
select x.test_id, t.title, tp.title as topic, x.submitted_at, x.score, x.max_score,
       round(100 * x.score / nullif(x.max_score, 0))::int as percent,
       x.best_percent, x.attempts
  from (
    select a.test_id, a.submitted_at, a.score, a.max_score,
           count(*) over (partition by a.test_id)::int as attempts,
           max(round(100 * a.score / nullif(a.max_score, 0))) over (partition by a.test_id)::int as best_percent,
           row_number() over (partition by a.test_id order by a.submitted_at desc) as rn
      from public.attempts a
     where a.user_id = auth.uid() and a.submitted_at is not null
  ) x
  join public.tests t on t.id = x.test_id
  join public.topics tp on tp.id = t.topic_id
 where x.rn = 1;

-- Every submitted attempt (for the progress-over-time chart).
create or replace view public.my_history with (security_invoker = true) as
select submitted_at, round(100 * score / nullif(max_score, 0))::int as percent
  from public.attempts
 where user_id = auth.uid() and submitted_at is not null;

-- Summary cards. Average uses the best result of each completed test.
create or replace view public.my_summary with (security_invoker = true) as
select (select round(avg(best_percent))::int from public.my_test_scores) as average_percent,
       (select count(*) from public.my_test_status where status = 'completed')::int as completed,
       (select count(*) from public.my_test_status)::int as available,
       count(*) filter (where aa.answer is not null and aa.answer <> 'null'::jsonb)::int as answered,
       round(100.0 * count(*) filter (where aa.is_correct) / nullif(count(*), 0))::int as accuracy
  from public.attempt_answers aa
  join public.attempts a on a.id = aa.attempt_id
 where a.user_id = auth.uid() and a.submitted_at is not null;

-- Accuracy for every topic. A skipped question counts as wrong.
create or replace view public.my_topic_accuracy with (security_invoker = true) as
select tp.id as topic_id, tp.title, tp.sort_order,
       count(g.question_id)::int as graded,
       round(100.0 * count(*) filter (where g.is_correct) / nullif(count(g.question_id), 0))::int as percent
  from public.topics tp
  left join (
    select t.topic_id, aa.question_id, aa.is_correct
      from public.attempt_answers aa
      join public.attempts a on a.id = aa.attempt_id and a.user_id = auth.uid() and a.submitted_at is not null
      join public.tests t on t.id = a.test_id
  ) g on g.topic_id = tp.id
 where not tp.hidden
 group by tp.id;

-- Most-missed questions. Answers are returned only for questions this student already submitted.
create or replace function public.my_mistakes(p_limit int default 20)
returns table (question_id uuid, type text, q_text text, options jsonb, passage text,
               topic text, times_wrong int, correct_answer jsonb, explanation text)
language sql stable security definer set search_path = public as $$
  select q.id, q.type::text, q.text, q.options, q.passage, tp.title,
         count(*)::int, k.correct_answer, k.explanation
    from public.attempt_answers aa
    join public.attempts a on a.id = aa.attempt_id and a.user_id = auth.uid() and a.submitted_at is not null
    join public.questions q on q.id = aa.question_id
    join public.question_keys k on k.question_id = q.id
    join public.tests t on t.id = q.test_id and t.status = 'published'
                       and (t.publish_at is null or t.publish_at <= now())
    join public.topics tp on tp.id = t.topic_id and not tp.hidden
   where aa.is_correct = false and public.is_active_user()
   group by q.id, tp.title, k.question_id
   order by count(*) desc, max(a.submitted_at) desc
   limit p_limit;
$$;

-- Check one retry answer. Saves nothing, so official scores never change.
create or replace function public.check_retry(p_question uuid, p_answer jsonb) returns boolean
language sql stable security definer set search_path = public as $$
  select public.grade_answer(q.type, k.correct_answer, p_answer)
    from public.questions q
    join public.question_keys k on k.question_id = q.id
   where q.id = p_question and public.is_active_user()
     and exists (select 1 from public.attempt_answers aa
                   join public.attempts a on a.id = aa.attempt_id
                  where aa.question_id = q.id and a.user_id = auth.uid() and a.submitted_at is not null);
$$;

revoke all on public.my_test_status, public.my_test_scores, public.my_history,
              public.my_summary, public.my_topic_accuracy from anon;
grant select on public.my_test_status, public.my_test_scores, public.my_history,
                public.my_summary, public.my_topic_accuracy to authenticated;
revoke execute on function public.my_mistakes(int)         from public, anon;
revoke execute on function public.check_retry(uuid, jsonb) from public, anon;
grant  execute on function public.my_mistakes(int)         to authenticated;
grant  execute on function public.check_retry(uuid, jsonb) to authenticated;

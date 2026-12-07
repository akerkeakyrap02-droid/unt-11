-- Sample attempts so you can see the red / yellow / green states.
-- 1) On the website, sign up a new student with the username:  demo.student
--    (choose your own password; do not write it in any file).
-- 2) Publish at least 3 tests.  3) Run this file once in the SQL Editor.
-- To remove the sample data, delete that user in Authentication -> Users.
do $$
declare
  u uuid; ids uuid[]; att uuid; q record; i int := 0; ok boolean;
begin
  select id into u from public.profiles where username = 'demo.student';
  if u is null then raise exception 'First sign up a student with username demo.student'; end if;
  if exists (select 1 from public.attempts where user_id = u) then
    raise exception 'demo.student already has attempts'; end if;
  select array_agg(id order by created_at) into ids from public.live_tests where question_count > 0;
  if coalesce(array_length(ids, 1), 0) < 1 then raise exception 'Publish a test first'; end if;

  -- GREEN: first test completed, every third question wrong
  insert into public.attempts (user_id, test_id, started_at, submitted_at, time_spent_seconds)
  values (u, ids[1], now() - interval '2 days', now() - interval '2 days' + interval '10 minutes', 600)
  returning id into att;
  for q in select id, points from public.questions where test_id = ids[1] order by sort_order loop
    i := i + 1; ok := i % 3 <> 0;
    insert into public.attempt_answers (attempt_id, question_id, answer, is_correct, points_awarded)
    values (att, q.id, to_jsonb('A'::text), ok, case when ok then q.points else 0 end);
  end loop;
  update public.attempts set
    score = (select coalesce(sum(points_awarded), 0) from public.attempt_answers where attempt_id = att),
    max_score = (select sum(points) from public.questions where test_id = ids[1])
   where id = att;

  -- YELLOW: second test started, not submitted. Other tests stay RED.
  if array_length(ids, 1) > 1 then
    insert into public.attempts (user_id, test_id) values (u, ids[2]);
  end if;
end $$;

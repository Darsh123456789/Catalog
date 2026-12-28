-- Catalog 008: what the Supabase Security and Performance Advisors found.
-- Safe to run more than once. It changes no posts, people or photos.
begin;

-- 1. The first version's photo bucket let anyone, signed out too, list every file name in it.
--    Photos still open by their own address; only their owner can list or remove them.
drop policy if exists "Public read access for post-images" on storage.objects;
drop policy if exists "See your own older photos" on storage.objects;
create policy "See your own older photos" on storage.objects for select to authenticated
  using (bucket_id = 'post-images'
    and (owner = (select auth.uid()) or split_part(name, '/', 1) = (select auth.uid())::text));

-- 2. Two functions that only the database itself runs. Nobody needs to call them.
alter function public.handle_new_user() set search_path = '';
revoke execute on function public.handle_new_user() from public, anon, authenticated;
do $$ begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;

-- 3. Look up who is asking once per query, not once per row. The rules themselves stay the same.
do $$
declare
  p record;
  wrapped constant text := '( SELECT auth.uid() AS uid)';
  q text;
  c text;
begin
  for p in select * from pg_policies where schemaname = 'public'
      and coalesce(qual, '') || coalesce(with_check, '') like '%auth.uid()%' loop
    q := replace(replace(p.qual, wrapped, 'auth.uid()'), 'auth.uid()', '(select auth.uid())');
    c := replace(replace(p.with_check, wrapped, 'auth.uid()'), 'auth.uid()', '(select auth.uid())');
    execute format('alter policy %I on public.%I', p.policyname, p.tablename)
      || coalesce(' using (' || q || ')', '') || coalesce(' with check (' || c || ')', '');
  end loop;
end $$;

-- 4. Indexes for links between tables, so deleting a card or an account stays quick.
create index if not exists catalogs_user_idx on public.catalogs (user_id);
create index if not exists follows_following_idx on public.follows (following_id);
create index if not exists blocks_blocked_idx on public.blocks (blocked_id);
create index if not exists poll_votes_user_idx on public.poll_votes (user_id);
create index if not exists poll_votes_option_idx on public.poll_votes (option_id, post_id);
create index if not exists likes_user_idx on public.likes (user_id);
create index if not exists comments_user_idx on public.comments (user_id);
create index if not exists reports_comment_idx on public.reports (comment_id);
create index if not exists reports_slip_idx on public.reports (slip_id);
create index if not exists reports_person_idx on public.reports (person_id);
create index if not exists reports_post_idx on public.reports (post_id);
create index if not exists notifications_actor_idx on public.notifications (actor_id);
create index if not exists notifications_post_idx on public.notifications (post_id);
create index if not exists notifications_catalog_idx on public.notifications (catalog_id);
create index if not exists passes_last_idx on public.passes (last_id);
create index if not exists post_rule_people_user_idx on public.post_rule_people (user_id);
create index if not exists predictions_answer_idx on public.predictions (answer_id);
create index if not exists keeps_post_idx on public.keeps (post_id);
create index if not exists hidden_posts_post_idx on public.hidden_posts (post_id);
create index if not exists quieted_person_idx on public.quieted (person_id);
create index if not exists slips_user_idx on public.slips (user_id);
create index if not exists slips_reply_idx on public.slips (reply_to);
create index if not exists slip_reactions_user_idx on public.slip_reactions (user_id);
create index if not exists calls_booth_idx on public.calls (booth_id);
create index if not exists calls_caller_idx on public.calls (caller_id);

commit;

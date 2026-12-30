create table if not exists public.student_progress (
    user_id uuid primary key references auth.users (id) on delete cascade,
    best_quiz_score integer not null default 0 check (best_quiz_score between 0 and 100),
    last_quiz_score integer not null default 0 check (last_quiz_score between 0 and 100),
    quiz_attempts integer not null default 0 check (quiz_attempts >= 0),
    updated_at timestamptz not null default now()
);

alter table public.student_progress enable row level security;
grant select, insert, update on public.student_progress to authenticated;

drop policy if exists "Students manage their own progress" on public.student_progress;
create policy "Students manage their own progress"
    on public.student_progress
    for all
    using ((select auth.uid()) = user_id)
    with check ((select auth.uid()) = user_id);

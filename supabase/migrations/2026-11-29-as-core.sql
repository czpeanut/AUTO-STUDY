-- AUTO-STUDY 核心資料表（與 student-app 共用 Supabase，一律 as_ 前綴，不動 student-app 的表）
-- 在 Supabase SQL Editor 整份執行；可重複執行（if not exists）。最後會列出建好的 13 張 as_ 資料表。
-- 與 student-app 的關係：沒有任何外鍵、觸發器或檢視表指向 student-app 的表；共用的只有 Supabase Auth 帳號（見 docs/DATA-SEPARATION.md）。
-- 所有表開 RLS：伺服器 API 用 service role 讀寫；學生端只開「讀自己的推薦與熟練度」給 Realtime 用。

create extension if not exists pgcrypto;

create or replace function as_touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

-- ── 學生（從社群導流進來，留聯絡方式後建立；登入後綁 auth_user_id） ──
create table if not exists as_students (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique,                       -- Supabase Auth 使用者（登入後才有）
  display_name text,
  grade smallint check (grade between 7 and 12),
  school_id text,                                 -- 「縣市|簡稱」，對應 lib/data/scopes.json
  city text,
  publishers jsonb not null default '{}',         -- 科目 → 版本
  contact_phone text,
  contact_line text,
  stage text not null default 'lead' check (stage in ('lead', 'trial', 'active', 'paused')),
  source jsonb not null default '{}',             -- 導流來源（影片、utm）
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists as_students_touch on as_students;
create trigger as_students_touch before update on as_students for each row execute function as_touch_updated_at();

-- ── 檢測（免登入也能做：anon_token 存雜湊，留資料後補 student_id） ──
create table if not exists as_placements (
  id uuid primary key default gen_random_uuid(),
  student_id uuid references as_students(id) on delete set null,
  anon_token_hash text,
  subject text not null,
  grade smallint not null,
  semester smallint not null check (semester in (1, 2)),
  exam_seq smallint not null,
  exam_date date,
  scope jsonb not null default '{}',              -- { units: [...], basis, reason }
  items jsonb not null default '[]',              -- 出過的題目（含答案，只在伺服器讀）
  result jsonb,                                   -- 各能力判定、前置缺口、分級
  status text not null default 'in_progress' check (status in ('in_progress', 'done', 'abandoned')),
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists as_placements_student on as_placements(student_id);

-- ── 學習事件流水帳（所有分析都從這裡算；dedupe_key 防重複寫入） ──
create table if not exists as_events (
  id bigint generated always as identity primary key,
  student_id uuid references as_students(id) on delete cascade,
  placement_id uuid references as_placements(id) on delete cascade,
  kind text not null check (kind in ('placement_answer', 'workbook_answer', 'workbook_step', 'online_answer', 'tutor_question', 'tutor_feedback')),
  subject text,
  skill text,                                     -- 能力 key（數學 <冊>_<單元>:<題型>，其他科 <冊>_<單元>:U）
  question_id text,                               -- OLE-QS 題目 id
  correct boolean,
  step smallint,                                  -- 分段作答的第幾步
  prereq_skill text,                              -- 判斷出的前置缺口
  payload jsonb not null default '{}',
  dedupe_key text unique,
  created_at timestamptz not null default now()
);
create index if not exists as_events_student on as_events(student_id, created_at desc);
create index if not exists as_events_skill on as_events(student_id, skill);

-- ── 能力熟練度（由 as_events 彙整） ──
create table if not exists as_skill_state (
  student_id uuid not null references as_students(id) on delete cascade,
  skill text not null,
  subject text not null,
  mastery real not null default 0,                -- 0–1
  attempts int not null default 0,
  correct int not null default 0,
  last_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (student_id, skill)
);

-- ── 前置缺口：在作答過程中發現「之前的章節就不會」 ──
create table if not exists as_prereq_gaps (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references as_students(id) on delete cascade,
  skill text not null,                            -- 缺的前置能力
  found_in_skill text,                            -- 在哪個能力的哪一步發現
  found_step smallint,
  source text not null check (source in ('placement', 'workbook', 'online', 'tutor')),
  evidence jsonb not null default '{}',
  status text not null default 'open' check (status in ('open', 'scheduled', 'resolved')),
  scheduled_workbook_id uuid,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists as_prereq_gaps_student on as_prereq_gaps(student_id, status);

-- ── 專屬教材 ──
create table if not exists as_workbooks (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references as_students(id) on delete cascade,
  round int not null default 1,
  subject text not null,
  target jsonb not null default '{}',             -- 段考與範圍
  delivery text not null default 'self_print' check (delivery in ('self_print', 'mail')),
  sections jsonb not null default '[]',           -- 小節、題目（含答案，只在伺服器讀）
  layout jsonb not null default '{}',             -- 每頁作答區、步驟格、劃記圈的 mm 座標
  pdf_path text,
  status text not null default 'draft' check (status in ('draft', 'ready', 'sent', 'grading', 'graded')),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists as_workbooks_student on as_workbooks(student_id, created_at desc);
drop trigger if exists as_workbooks_touch on as_workbooks;
create trigger as_workbooks_touch before update on as_workbooks for each row execute function as_touch_updated_at();

-- ── 拍照批改 ──
create table if not exists as_scans (
  id uuid primary key default gen_random_uuid(),
  workbook_id uuid not null references as_workbooks(id) on delete cascade,
  student_id uuid not null references as_students(id) on delete cascade,
  page int,
  image_path text,                                -- storage bucket as-scans
  status text not null default 'pending' check (status in ('pending', 'graded', 'failed')),
  result jsonb,
  created_at timestamptz not null default now()
);

-- ── 下一步推薦（Realtime 推給學生端） ──
create table if not exists as_recommendations (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references as_students(id) on delete cascade,
  kind text not null check (kind in ('workbook_section', 'online_lesson', 'prereq_review', 'retake')),
  target jsonb not null default '{}',             -- { workbook_id, section } 或 { skill }
  reason text not null default '',
  priority int not null default 0,
  status text not null default 'active' check (status in ('active', 'done', 'dismissed')),
  created_at timestamptz not null default now()
);
create index if not exists as_recommendations_student on as_recommendations(student_id, status, priority desc);

-- ── 虛擬老師：講解與發問 ──
create table if not exists as_tutor_sessions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references as_students(id) on delete cascade,
  skill text,
  question_id text,
  strategy text,                                  -- 目前教法：standard／rephrase／visual／prereq
  created_at timestamptz not null default now()
);
create table if not exists as_tutor_turns (
  id bigint generated always as identity primary key,
  session_id uuid not null references as_tutor_sessions(id) on delete cascade,
  role text not null check (role in ('student', 'teacher')),
  content text not null default '',
  board jsonb,                                    -- 板書腳本
  created_at timestamptz not null default now()
);
create table if not exists as_teaching_prefs (
  student_id uuid not null references as_students(id) on delete cascade,
  strategy text not null,
  tries int not null default 0,
  wins int not null default 0,                    -- 換這個教法後答對
  primary key (student_id, strategy)
);

-- ── 共用快取（全館共用，AI 產生一次就存） ──
create table if not exists as_solutions (
  question_id text primary key,                   -- OLE-QS 題目 id
  steps jsonb not null,                           -- 分步詳解、每步對應的前置能力
  board jsonb,                                    -- 板書腳本
  model text,
  created_at timestamptz not null default now()
);
create table if not exists as_concept_cards (
  skill text primary key,
  card jsonb not null,
  model text,
  created_at timestamptz not null default now()
);

-- ── RLS ──
alter table as_students enable row level security;
alter table as_placements enable row level security;
alter table as_events enable row level security;
alter table as_skill_state enable row level security;
alter table as_prereq_gaps enable row level security;
alter table as_workbooks enable row level security;
alter table as_scans enable row level security;
alter table as_recommendations enable row level security;
alter table as_tutor_sessions enable row level security;
alter table as_tutor_turns enable row level security;
alter table as_teaching_prefs enable row level security;
alter table as_solutions enable row level security;
alter table as_concept_cards enable row level security;

-- 學生端（登入後）只能讀自己的推薦與熟練度，給 Realtime 用
drop policy if exists as_recommendations_own on as_recommendations;
create policy as_recommendations_own on as_recommendations for select to authenticated
  using (student_id in (select id from as_students where auth_user_id = auth.uid()));
drop policy if exists as_skill_state_own on as_skill_state;
create policy as_skill_state_own on as_skill_state for select to authenticated
  using (student_id in (select id from as_students where auth_user_id = auth.uid()));

-- Realtime：推薦與熟練度變動即時推給學生端
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'as_recommendations') then
    alter publication supabase_realtime add table as_recommendations;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'as_skill_state') then
    alter publication supabase_realtime add table as_skill_state;
  end if;
end $$;

-- 拍照批改的照片（私有）
insert into storage.buckets (id, name, public) values ('as-scans', 'as-scans', false) on conflict (id) do nothing;

-- ── 標記：每個 AUTO-STUDY 物件都註明歸屬（搬遷、清點時用；見 docs/DATA-SEPARATION.md） ──
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename like 'as\_%' loop
    execute format('comment on table public.%I is %L', t, 'AUTO-STUDY（與 student-app 無關，可整組搬遷）');
  end loop;
end $$;
comment on function as_touch_updated_at() is 'AUTO-STUDY';

-- 檢查：列出所有 AUTO-STUDY 資料表（應該是 13 張）
select tablename, obj_description(('public.' || tablename)::regclass) as owner_note
from pg_tables where schemaname = 'public' and tablename like 'as\_%' order by tablename;

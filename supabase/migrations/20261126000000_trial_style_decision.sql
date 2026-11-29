alter table public.study_trials
  add column if not exists style_decision_json jsonb not null default 'null'::jsonb;


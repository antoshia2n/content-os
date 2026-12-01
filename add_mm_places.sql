-- 2026-12-02 種類と置き場の対応表（Naoki OK 08:11）：種類の鍵 → { f: 思考整理くんのフォルダ id, t: 表 id }
alter table public.accounts add column if not exists mm_places jsonb not null default '{}'::jsonb;

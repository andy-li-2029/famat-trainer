-- Pictures for questions (task 1.9). The files live in Supabase Storage, in a private
-- "bucket" (a folder with its own access rules). questions.images lists each question's files.
--
-- Every file is named <team id>/<random id>.png or .jpg, so the name says whose it is and gives
-- nothing else away. A file is never changed: a new picture gets a new name, so browsers can
-- safely keep a copy.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('question-images', 'question-images', false, 1000000, '{image/png,image/jpeg}');

-- Finds the question a picture belongs to without reading every question.
create index questions_images on public.questions using gin (images jsonb_path_ops);

-- May this person manage the pictures of the team that owns this file?
create function private.can_edit_picture(file_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_site_admin() or split_part(file_name, '/', 1) in (
    select team_id::text from private.my_coach_team_ids() as team_id);
$$;

-- Students can open a picture only if it's on a verified question of their own team. The
-- question must also belong to the team in the file's name. Otherwise a coach could list
-- another team's file on one of their own questions, and open it that way.
create function private.can_see_picture(file_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can_edit_picture(file_name) or exists (
    select 1 from public.questions q
    where q.images @> jsonb_build_array(jsonb_build_object('path', file_name))
      and q.verified
      and q.team_id::text = split_part(file_name, '/', 1)
      and q.team_id in (select private.my_team_ids()));
$$;

revoke execute on function private.can_edit_picture(text), private.can_see_picture(text)
from public, anon;
grant execute on function private.can_edit_picture(text), private.can_see_picture(text)
to authenticated;

-- Supabase has already turned RLS on for storage.objects. There's no update policy, so nobody
-- can swap what's inside a file after it's been checked.
create policy "See pictures you may see" on storage.objects for select to authenticated
  using (bucket_id = 'question-images' and private.can_see_picture(name));
create policy "Editors add pictures" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'question-images'
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(png|jpg)$'
    and private.can_edit_picture(name));
create policy "Editors delete pictures" on storage.objects for delete to authenticated
  using (bucket_id = 'question-images' and private.can_edit_picture(name));

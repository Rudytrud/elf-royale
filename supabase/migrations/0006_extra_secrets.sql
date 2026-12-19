-- Allow more than one server secret (one per deployment), so a test site can have its own.
create table if not exists mm_private.extra_secrets (
  label       text primary key,
  secret_hash text not null unique
);
create or replace function mm_private.check_secret(p_secret text) returns void
language plpgsql security definer set search_path = mm_private, public, extensions as $$
declare h text;
begin
  if p_secret is null then raise exception 'forbidden' using errcode = '42501'; end if;
  h := encode(extensions.digest(p_secret, 'sha256'), 'hex');
  if h is distinct from (select secret_hash from mm_private.config where id = 1)
     and not exists (select 1 from mm_private.extra_secrets where secret_hash = h) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end $$;
-- secret hashes are inserted out of band (never the secret itself)

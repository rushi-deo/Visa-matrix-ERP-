do $$
begin
  if exists (
    select 1
    from public.payments
    where organization_id is not null
      and provider_ref is not null
      and btrim(provider_ref) <> ''
    group by organization_id, btrim(provider_ref)
    having count(*) > 1
  ) then
    raise exception
      'Duplicate organization payment references exist; reconcile them before applying this migration.';
  end if;
end;
$$;

create unique index if not exists payments_organization_provider_ref_unique
  on public.payments (organization_id, btrim(provider_ref))
  where organization_id is not null
    and provider_ref is not null
    and btrim(provider_ref) <> '';

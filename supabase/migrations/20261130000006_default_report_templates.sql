-- Every organization needs a default report template, or its people see
-- "Template not configured" instead of the report form. New organizations
-- get one from the app (lib/organizations/create.ts); this gives one to any
-- organization that was created before that, with the same three fields.

do $$
declare
  org record;
  tmpl_id uuid;
begin
  for org in
    select o.id,
      (select p.id from public.profiles p
        where p.organization_id = o.id and p.role = 'owner'
        order by p.created_at limit 1) as owner_id
    from public.organizations o
    where not exists (
      select 1 from public.report_templates t
      where t.organization_id = o.id and t.is_default = true and t.archived_at is null
    )
  loop
    insert into public.report_templates (organization_id, name, description, is_default, created_by)
    values (org.id, 'Daily report', 'Used by everyone without a template of their own or their department''s.', true, org.owner_id)
    returning id into tmpl_id;

    insert into public.template_fields (template_id, key, label, placeholder, field_type, is_required, is_preview, field_order)
    values
      (tmpl_id, 'content', 'Accomplishments', 'What did you work on today?', 'textarea', true, true, 0),
      (tmpl_id, 'blockers', 'Blockers', 'Anything in your way?', 'textarea', false, false, 1),
      (tmpl_id, 'additional_notes', 'Tomorrow''s plan', 'What are you planning for tomorrow?', 'textarea', false, false, 2);
  end loop;
end $$;

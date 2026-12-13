-- Step 3: AI Classification metadata, Critical priority, and aligned departments

-- 1. Allow 'critical' priority alongside existing values
alter table public.grievances
    drop constraint if exists grievances_priority_check;

alter table public.grievances
    add constraint grievances_priority_check
    check (priority in ('low', 'medium', 'high', 'critical', 'urgent'));

-- 2. Add AI classification & admin override columns to grievances
alter table public.grievances
    add column if not exists ai_priority text,
    add column if not exists ai_summary text,
    add column if not exists ai_suggested_department text,
    add column if not exists ai_model text,
    add column if not exists ai_used_fallback boolean not null default false,
    add column if not exists ai_overridden_by uuid references public.profiles (id) on delete set null,
    add column if not exists ai_overridden_at timestamptz;

-- 3. Ensure all grievance departments exist
insert into public.departments (code, name, description)
values
    ('WATER', 'Water Supply', 'Drinking water pipelines, leaks, contamination, and supply schedules'),
    ('ELEC', 'Electricity', 'Power outages, street lights, transformers, and electrical hazards'),
    ('PWD', 'Public Works', 'Road damage, potholes, bridges, footpaths, and civic infrastructure'),
    ('TRANS', 'Transportation', 'Public buses, traffic signals, transit routes, and bus shelters'),
    ('SANIT', 'Sanitation', 'Garbage collection, drainage blockages, and public cleanliness'),
    ('HEALTH', 'Healthcare', 'Municipal hospitals, clinics, vector control, and health hazards'),
    ('EDU', 'Education', 'Public schools, classrooms, scholarships, and educational facilities'),
    ('SAFETY', 'Public Safety', 'Dangerous structures, open manholes, street safety, and emergency hazards'),
    ('OTHER', 'Other', 'General civic complaints and inter-departmental requests')
on conflict (code) do update
set name = excluded.name,
    description = excluded.description;

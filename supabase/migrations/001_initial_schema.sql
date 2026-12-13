-- Initial schema for AI-Powered Smart Public Grievance & Resolution Tracking System
-- Run this script in the Supabase SQL Editor or via Supabase CLI migrations.

create extension if not exists "pgcrypto";

-- 1. Departments
create table if not exists public.departments (
    id uuid primary key default gen_random_uuid(),
    code text not null unique,
    name text not null unique,
    description text,
    created_at timestamptz not null default now()
);

-- 2. User Profiles (extends auth.users)
create table if not exists public.profiles (
    id uuid primary key references auth.users (id) on delete cascade,
    full_name text not null default '',
    email text,
    phone text,
    role text not null default 'citizen' check (role in ('citizen', 'department_staff', 'admin')),
    department_id uuid references public.departments (id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

-- 3. Grievances
create table if not exists public.grievances (
    id uuid primary key default gen_random_uuid(),
    tracking_code text not null unique default ('GRV-' || to_char(now() at time zone 'UTC', 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16))),
    citizen_id uuid not null references public.profiles (id) on delete cascade,
    department_id uuid references public.departments (id) on delete set null,
    title text not null,
    description text not null,
    category text not null default 'General',
    ai_category text,
    ai_confidence numeric(4, 3),
    priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'urgent')),
    status text not null default 'submitted' check (status in ('submitted', 'under_review', 'in_progress', 'resolved', 'rejected')),
    location text,
    attachment_url text,
    assigned_to uuid references public.profiles (id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

-- 4. Grievance Status History / Updates
create table if not exists public.grievance_updates (
    id uuid primary key default gen_random_uuid(),
    grievance_id uuid not null references public.grievances (id) on delete cascade,
    updated_by uuid references public.profiles (id) on delete set null,
    status text not null check (status in ('submitted', 'under_review', 'in_progress', 'resolved', 'rejected')),
    comment text not null default '',
    created_at timestamptz not null default now()
);

-- Indexes for common queries
create index if not exists idx_grievances_citizen_id on public.grievances (citizen_id);
create index if not exists idx_grievances_department_id on public.grievances (department_id);
create index if not exists idx_grievances_status on public.grievances (status);
create index if not exists idx_grievances_tracking_code on public.grievances (tracking_code);
create index if not exists idx_grievance_updates_grievance_id on public.grievance_updates (grievance_id);

-- Automatic updated_at timestamp trigger
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

drop trigger if exists trg_grievances_updated_at on public.grievances;
create trigger trg_grievances_updated_at
before update on public.grievances
for each row execute function public.set_updated_at();

-- Automatically create a profile row when a new auth user signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    insert into public.profiles (id, full_name, email, phone)
    values (
        new.id,
        coalesce(new.raw_user_meta_data ->> 'full_name', ''),
        new.email,
        nullif(new.raw_user_meta_data ->> 'phone', '')
    )
    on conflict (id) do nothing;
    return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- Row Level Security (RLS)
alter table public.departments enable row level security;
alter table public.profiles enable row level security;
alter table public.grievances enable row level security;
alter table public.grievance_updates enable row level security;

-- Helper function to check user role without recursive RLS lookups
create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
    select role from public.profiles where id = auth.uid();
$$;

-- Departments: readable by anyone
create policy "Departments are viewable by everyone"
on public.departments for select
using (true);

-- Profiles: users view/update their own profile; admins view all
create policy "Users can view own profile"
on public.profiles for select
using (auth.uid() = id or public.current_user_role() = 'admin');

create policy "Users can update own profile"
on public.profiles for update
using (auth.uid() = id)
with check (auth.uid() = id);

-- Grievances: citizens view/create own; staff and admins view/update
create policy "Citizens view own grievances and staff view all"
on public.grievances for select
using (
    citizen_id = auth.uid()
    or public.current_user_role() in ('admin', 'department_staff')
);

create policy "Authenticated citizens can submit grievances"
on public.grievances for insert
with check (citizen_id = auth.uid());

create policy "Admins and staff can update grievances"
on public.grievances for update
using (public.current_user_role() in ('admin', 'department_staff'));

-- Grievance updates: visible to grievance owner or staff/admin
create policy "Grievance updates visible to owner and staff"
on public.grievance_updates for select
using (
    exists (
        select 1 from public.grievances g
        where g.id = grievance_id
          and (g.citizen_id = auth.uid() or public.current_user_role() in ('admin', 'department_staff'))
    )
);

create policy "Staff and admins can add grievance updates"
on public.grievance_updates for insert
with check (public.current_user_role() in ('admin', 'department_staff'));

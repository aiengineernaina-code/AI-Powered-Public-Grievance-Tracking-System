-- Phase 1 Security Hardening: Prevent citizens from escalating their own role via RLS

drop policy if exists "Users can update own profile" on public.profiles;

create policy "Users can update own profile without changing role"
on public.profiles for update
using (auth.uid() = id)
with check (
    auth.uid() = id
    and role = public.current_user_role()
);

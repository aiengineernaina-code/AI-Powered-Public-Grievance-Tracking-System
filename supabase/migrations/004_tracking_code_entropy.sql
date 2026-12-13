-- Tracking codes authorize access to the public status lookup endpoint.
-- Use a date prefix and 64 random bits for all database generated codes.
alter table public.grievances
    alter column tracking_code set default (
        'GRV-' || to_char(now() at time zone 'UTC', 'YYYYMMDD') || '-'
        || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16))
    );

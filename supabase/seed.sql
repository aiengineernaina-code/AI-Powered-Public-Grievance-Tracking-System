-- Seed default public departments aligned with the 8 grievance categories
insert into public.departments (code, name, description)
values
    ('WATER', 'Water Supply', 'Drinking water pipelines, leaks, contamination, and supply schedules'),
    ('ELEC', 'Electricity', 'Power outages, street lights, transformers, and electrical hazards'),
    ('ROADS', 'Road & Transportation', 'Potholes, traffic signals, road damage, and public transit issues'),
    ('SANIT', 'Sanitation', 'Garbage collection, drainage blockages, and public cleanliness'),
    ('HEALTH', 'Healthcare', 'Municipal hospitals, clinics, vector control, and health hazards'),
    ('EDU', 'Education', 'Public schools, classrooms, scholarships, and educational facilities'),
    ('SAFETY', 'Public Safety', 'Dangerous structures, open manholes, street safety, and emergency hazards'),
    ('OTHER', 'Other', 'General civic complaints and inter-departmental requests')
on conflict (code) do update
set name = excluded.name,
    description = excluded.description;

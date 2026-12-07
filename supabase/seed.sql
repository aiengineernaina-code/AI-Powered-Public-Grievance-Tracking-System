-- Seed default public departments
insert into public.departments (code, name, description)
values
    ('WATER', 'Water Supply', 'Drinking water pipelines, leaks, contamination, and supply schedules'),
    ('ELEC', 'Electricity & Power', 'Power outages, street lights, transformers, and electrical hazards'),
    ('ROADS', 'Roads & Transport', 'Potholes, traffic signals, road damage, and public transit issues'),
    ('SANIT', 'Sanitation & Waste', 'Garbage collection, drainage blockages, and public cleanliness'),
    ('HEALTH', 'Public Health', 'Municipal clinics, vector control, and sanitation health hazards'),
    ('SAFETY', 'Public Safety', 'Dangerous structures, open manholes, and civic safety concerns'),
    ('GEN', 'General Administration', 'Miscellaneous civic complaints and inter-departmental requests')
on conflict (code) do nothing;

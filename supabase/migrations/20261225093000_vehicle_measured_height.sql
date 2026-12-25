alter table cockpit.vehicles add column measured_height_mm integer
 check (measured_height_mm between 1000 and 5000);
notify pgrst,'reload schema';

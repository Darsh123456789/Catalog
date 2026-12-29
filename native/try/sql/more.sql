-- Made-up people and cards, so the pictures have something in them.
\set me '''00000000-0000-4000-8000-00000000000a'''
\set maya '''00000000-0000-4000-8000-00000000000b'''
\set theo '''00000000-0000-4000-8000-00000000000c'''
\set lina '''00000000-0000-4000-8000-00000000000e'''
delete from connections;
insert into account_settings(user_id,birth_date,time_zone) values(:me,'2000-01-01','America/Chicago') on conflict do nothing;
update profiles set full_name='Darsh Patel' where username='darsh';
insert into connections values(:me,:maya,'accepted'),(:maya,:theo,'accepted'),(:me,:theo,'accepted'),(:lina,:me,'pending');
insert into posts(user_id,caption,image_url) values(:maya,'Up before the sun','http://127.0.0.1:54321/storage/v1/object/public/post-images/old.jpg');
insert into posts(user_id,caption) values(:theo,'The lake was colder than anyone admitted');

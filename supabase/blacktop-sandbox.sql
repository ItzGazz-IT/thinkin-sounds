-- Run after applying beat-downloads.sql and uploading the sample ZIP at
-- beat-test-downloads/blacktop/mp3-sample.zip.
insert into public.beat_download_products (beat_slug, lease, test_mode, storage_path)
select 'blacktop', 'mp3', true, 'blacktop/mp3-sample.zip'
where exists (
  select 1 from storage.objects
  where bucket_id = 'beat-test-downloads' and name = 'blacktop/mp3-sample.zip'
)
on conflict (beat_slug, lease, test_mode) do update
set storage_path = excluded.storage_path
returning beat_slug, lease, test_mode, storage_path;

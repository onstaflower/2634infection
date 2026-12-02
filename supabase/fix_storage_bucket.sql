-- ================================================================
-- [2026-12-02] 사진·음성 업로드 실패 수정
-- 증상: 학생 사진/녹음 업로드 시 "Bucket not found" / "row-level security" 오류
--       → inf_media_uploads 0건, 교사 대시보드에 사진·녹음이 안 보임
-- 실행: Supabase 대시보드 → SQL Editor 에 붙여넣고 Run (한 번만)
-- ================================================================

-- 1) 공개 버킷 생성 (이미 있으면 공개로 전환). 10MB 제한, 이미지·오디오만 허용
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('2634infection', '2634infection', true, 10485760,
        ARRAY['image/*', 'audio/*'])
ON CONFLICT (id) DO UPDATE
  SET public = true,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 2) 학생(anon)은 infection/ 폴더에만 업로드·덮어쓰기 가능, 삭제는 불가
DROP POLICY IF EXISTS "inf_storage_insert" ON storage.objects;
CREATE POLICY "inf_storage_insert" ON storage.objects
  FOR INSERT TO anon
  WITH CHECK (bucket_id = '2634infection' AND (storage.foldername(name))[1] = 'infection');

DROP POLICY IF EXISTS "inf_storage_select" ON storage.objects;
CREATE POLICY "inf_storage_select" ON storage.objects
  FOR SELECT TO anon
  USING (bucket_id = '2634infection');

DROP POLICY IF EXISTS "inf_storage_update" ON storage.objects;
CREATE POLICY "inf_storage_update" ON storage.objects
  FOR UPDATE TO anon
  USING (bucket_id = '2634infection' AND (storage.foldername(name))[1] = 'infection')
  WITH CHECK (bucket_id = '2634infection' AND (storage.foldername(name))[1] = 'infection');

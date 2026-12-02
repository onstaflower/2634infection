-- ================================================================
-- [2026-12-02] 보안 전환: 브라우저(anon) 직접 접근 차단
-- ----------------------------------------------------------------
-- ⚠️ 실행 순서 (반드시 지킬 것)
--   1) Cloudflare에 비밀값 4개 등록 + 새 버전(worker.js 포함) 배포 완료
--   2) 새 사이트에서 학생 로그인·저장, 교사 로그인이 되는지 확인
--   3) 그 다음에 이 SQL을 Supabase SQL Editor에서 실행
--   (먼저 실행하면 예전 버전 사이트는 저장이 안 됩니다)
-- 이후 모든 읽기/쓰기는 Worker가 service_role 키로만 수행합니다.
-- ================================================================

-- 1) 교사 비밀번호 설정 테이블 (해시만 저장, anon 접근 불가)
CREATE TABLE IF NOT EXISTS inf_teacher_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  password_hash TEXT,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE inf_teacher_settings ENABLE ROW LEVEL SECURITY;

-- 2) 기존 "anon 전체 허용" 정책 제거 → 정책 없음 = anon 접근 전면 차단
DROP POLICY IF EXISTS "inf_students_all" ON inf_students;
DROP POLICY IF EXISTS "inf_submissions_all" ON inf_submissions;
DROP POLICY IF EXISTS "inf_media_all" ON inf_media_uploads;
DROP POLICY IF EXISTS "inf_progress_all" ON inf_session_progress;

ALTER TABLE inf_students ENABLE ROW LEVEL SECURITY;
ALTER TABLE inf_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE inf_media_uploads ENABLE ROW LEVEL SECURITY;
ALTER TABLE inf_session_progress ENABLE ROW LEVEL SECURITY;

-- 대시보드 뷰도 anon이 못 보게 (뷰는 RLS를 우회할 수 있으므로 권한 회수)
-- (뷰가 없는 DB도 있으므로 있을 때만 실행)
DO $$
BEGIN
  IF to_regclass('public.inf_teacher_dashboard') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON public.inf_teacher_dashboard FROM anon, authenticated';
  END IF;
END $$;

-- 3) 스토리지: 업로드는 Worker(service_role)만. 학생 브라우저 직접 업로드 정책 제거
--    (버킷은 public 유지 → 저장된 사진/녹음은 URL로 재생·표시 가능)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('2634infection', '2634infection', true, 10485760, ARRAY['image/*', 'audio/*'])
ON CONFLICT (id) DO UPDATE
  SET public = true, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "inf_storage_insert" ON storage.objects;
DROP POLICY IF EXISTS "inf_storage_select" ON storage.objects;
DROP POLICY IF EXISTS "inf_storage_update" ON storage.objects;

-- 확인용: 아래 결과가 0행이면 anon 정책이 모두 제거된 것
-- SELECT tablename, policyname FROM pg_policies WHERE tablename LIKE 'inf_%';

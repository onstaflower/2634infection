-- 교사 대시보드용 뷰 생성 (inf_teacher_dashboard)
-- 기존 뷰가 있을 경우 대체 생성

CREATE OR REPLACE VIEW inf_teacher_dashboard AS
SELECT 
  s.id,
  s.grade,
  s.class,
  s.group_num,
  s.number,
  s.name,
  COUNT(DISTINCT sub.session_number) AS sessions_submitted,
  COUNT(DISTINCT sp.session_number) AS sessions_completed,
  s.created_at
FROM inf_students s
LEFT JOIN inf_submissions sub ON sub.student_id = s.id
LEFT JOIN inf_session_progress sp ON sp.student_id = s.id
GROUP BY s.id
ORDER BY s.class, s.number;

-- 뷰 생성 확인용 쿼리 (선택)
-- SELECT * FROM inf_teacher_dashboard LIMIT 5;

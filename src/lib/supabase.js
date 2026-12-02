// ================================================================
// 클라이언트 데이터 API — 모든 요청은 같은 사이트의 Worker(/api/*)로 갑니다.
// 브라우저에는 Supabase 키·교사 비밀번호가 전혀 없습니다. (worker.js 참고)
// 함수 이름/반환 형태({ data, error })는 기존과 동일하게 유지합니다.
// ================================================================

const STUDENT_KEY = 'student'
const STUDENT_TOKEN_KEY = 'studentToken'
const TEACHER_TOKEN_KEY = 'teacherToken'

const store = {
  get: (k) => { try { return sessionStorage.getItem(k) } catch { return null } },
  set: (k, v) => { try { sessionStorage.setItem(k, v) } catch { /* 저장 불가 환경 무시 */ } },
  del: (k) => { try { sessionStorage.removeItem(k) } catch { /* 무시 */ } },
}

/** 학생 로그인 상태 복원 (토큰이 없는 예전 로그인 정보는 무효) */
export function loadStudentSession() {
  if (!store.get(STUDENT_TOKEN_KEY)) return null
  try { return JSON.parse(store.get(STUDENT_KEY)) || null } catch { return null }
}
export function saveStudentSession(student, token) {
  store.set(STUDENT_KEY, JSON.stringify(student))
  if (token) store.set(STUDENT_TOKEN_KEY, token)
}
export function clearStudentSession() {
  store.del(STUDENT_KEY); store.del(STUDENT_TOKEN_KEY)
}

async function request(path, { method = 'GET', body, token, form } = {}) {
  try {
    const headers = {}
    if (token) headers.Authorization = `Bearer ${token}`
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    const res = await fetch(path, {
      method,
      headers,
      body: form || (body !== undefined ? JSON.stringify(body) : undefined),
    })
    const data = await res.json().catch(() => null)
    if (!res.ok) {
      const error = { status: res.status, message: data?.error || `요청 실패 (${res.status})` }
      if (res.status === 401 && token === store.get(STUDENT_TOKEN_KEY)) {
        // 학생 토큰 만료 → 다시 로그인하도록
        clearStudentSession()
        window.location.assign('/')
      }
      return { data: null, error }
    }
    return { data, error: null }
  } catch (err) {
    return { data: null, error: { status: 0, message: '인터넷 연결을 확인해주세요.' } }
  }
}
const asStudent = (path, opts = {}) => request(path, { ...opts, token: store.get(STUDENT_TOKEN_KEY) })
const asTeacher = (path, opts = {}) => request(path, { ...opts, token: store.get(TEACHER_TOKEN_KEY) })

// ── 학생 ─────────────────────────────────────────────────────────
/** 학생 조회 또는 신규 등록 → { data: student, error }, 토큰은 내부 저장 */
export async function findOrCreateStudent(info) {
  const { data, error } = await request('/api/student/login', { method: 'POST', body: info })
  if (error) return { data: null, error }
  saveStudentSession(data.student, data.token)
  return { data: data.student, error: null }
}

export function saveSubmission({ sessionNumber, activityId, content }) {
  return asStudent('/api/student/submission', {
    method: 'POST', body: { session_number: Number(sessionNumber), activity_id: activityId, content },
  })
}

export const getStudentSubmissions = () => asStudent('/api/student/submissions')
export const getSessionProgress = () => asStudent('/api/student/progress')
export const getStudentMedia = () => asStudent('/api/student/media')

export function markSessionComplete(_studentId, sessionNumber) {
  return asStudent('/api/student/complete', { method: 'POST', body: { session_number: Number(sessionNumber) } })
}

/** 사진·음성 업로드 → { data: { publicUrl, ... }, error } */
export function uploadMedia(_studentId, sessionNumber, activityId, file, fileType) {
  const form = new FormData()
  const ext = fileType === 'audio' ? ((file.type || '').includes('mp4') ? 'm4a' : 'webm') : 'jpg'
  form.append('file', file, file.name || `${activityId}.${ext}`)
  form.append('session_number', String(sessionNumber))
  form.append('activity_id', activityId)
  form.append('file_type', fileType)
  return asStudent('/api/student/upload', { method: 'POST', form })
}

// ── 교사 ─────────────────────────────────────────────────────────
export const hasTeacherSession = () => Boolean(store.get(TEACHER_TOKEN_KEY))
export const clearTeacherSession = () => store.del(TEACHER_TOKEN_KEY)

export async function teacherLogin(password) {
  const { data, error } = await request('/api/teacher/login', { method: 'POST', body: { password } })
  if (data?.token) store.set(TEACHER_TOKEN_KEY, data.token)
  return { error }
}

export function changeTeacherPassword(current, next) {
  return asTeacher('/api/teacher/password', { method: 'POST', body: { current, next } })
}

/** [교사용] 전체 학생 현황 */
export const getAllStudents = () => asTeacher('/api/teacher/students')

/** [교사용] 특정 학생 전체 제출 내용 → { student, submissions, media, progress } */
export async function getStudentFullData(studentId) {
  const { data, error } = await asTeacher(`/api/teacher/students/${encodeURIComponent(studentId)}`)
  if (error) return { student: null, submissions: [], media: [], progress: [], error }
  return data
}

/** [교사용] 전체 학생 + 제출물/진행도/미디어 */
export const getAllStudentsFullData = () => asTeacher('/api/teacher/all')

// ================================================================
// 2634infection Cloudflare Worker — 서버측 API
// ----------------------------------------------------------------
// 모든 DB/스토리지 접근은 이 Worker가 service_role 키로 대신 수행합니다.
// 브라우저에는 DB 키가 전혀 내려가지 않으며, 교사 비밀번호도 서버에서만 검사합니다.
//
// 필요한 Cloudflare 비밀값(Secrets) — 대시보드 Settings → Variables and Secrets:
//   SUPABASE_URL               : https://xxxx.supabase.co
//   SUPABASE_SERVICE_ROLE_KEY  : Supabase → Project Settings → API → service_role
//   TOKEN_SECRET               : 임의의 긴 문자열 (토큰 서명용)
//   TEACHER_PASSWORD           : 최초 교사 비밀번호 (화면에서 변경하면 DB 값이 우선)
// ================================================================

const BUCKET = '2634infection'
const STUDENT_TOKEN_TTL = 60 * 60 * 24 * 30   // 30일
const TEACHER_TOKEN_TTL = 60 * 60 * 12        // 12시간
const MAX_CONTENT_BYTES = 5 * 1024 * 1024     // 활동 1개 내용 최대 5MB (그림 포함)
const MAX_FILE_BYTES = 10 * 1024 * 1024       // 사진/녹음 최대 10MB
const LOCK_AFTER_FAILS = 5                     // 비밀번호 5회 틀리면
const LOCK_SECONDS = 60                        // 1분 잠금
const PBKDF2_ITER = 20000

export default {
  async fetch(request, rawEnv) {
    const url = new URL(request.url)
    if (!url.pathname.startsWith('/api/')) return rawEnv.ASSETS.fetch(request)
    try {
      const { env, problems } = normalizeEnv(rawEnv)
      if (problems.length) {
        // 값은 절대 노출하지 않고, 문제 있는 항목 이름만 알려줌
        console.error('env problems:', problems.join(', '))
        return json({ error: `서버 설정(비밀값)을 확인해주세요: ${problems.join(', ')}` }, 500)
      }
      return await route(request, env, url)
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status)
      console.error('unhandled', err?.name, err?.message)
      return json({ error: '서버 오류가 발생했습니다.', code: err?.name || 'Error' }, 500)
    }
  },
}

// ── 라우팅 ────────────────────────────────────────────────────────
async function route(request, env, url) {
  const p = url.pathname
  const m = request.method
  const db = makeDb(env)

  // 학생
  if (p === '/api/student/login' && m === 'POST') return studentLogin(request, env, db)
  if (p.startsWith('/api/student/')) {
    const sid = (await verifyToken(env, bearer(request), 'student')).sid
    if (p === '/api/student/submissions' && m === 'GET')
      return json(await db.get('inf_submissions', `student_id=eq.${sid}&order=session_number.asc`))
    if (p === '/api/student/progress' && m === 'GET')
      return json(await db.get('inf_session_progress', `student_id=eq.${sid}`))
    if (p === '/api/student/media' && m === 'GET')
      return json(await db.get('inf_media_uploads', `student_id=eq.${sid}&order=created_at.asc`))
    if (p === '/api/student/submission' && m === 'POST') return saveSubmission(request, db, sid)
    if (p === '/api/student/complete' && m === 'POST') return completeSession(request, db, sid)
    if (p === '/api/student/upload' && m === 'POST') return uploadMedia(request, env, db, sid)
  }

  // 교사
  if (p === '/api/teacher/login' && m === 'POST') return teacherLogin(request, env, db)
  if (p.startsWith('/api/teacher/')) {
    await verifyToken(env, bearer(request), 'teacher')
    if (p === '/api/teacher/students' && m === 'GET') {
      const rows = await db.get('inf_students',
        'select=*,inf_submissions(count),inf_session_progress(session_number)&order=class.asc&order=number.asc')
      return json(rows.map(s => ({ ...s, submissions: s.inf_submissions, session_progress: s.inf_session_progress })))
    }
    const one = p.match(/^\/api\/teacher\/students\/([0-9a-f-]{36})$/)
    if (one && m === 'GET') {
      const id = one[1]
      const [student, submissions, media, progress] = await Promise.all([
        db.get('inf_students', `id=eq.${id}`),
        db.get('inf_submissions', `student_id=eq.${id}&order=session_number.asc`),
        db.get('inf_media_uploads', `student_id=eq.${id}&order=created_at.asc`),
        db.get('inf_session_progress', `student_id=eq.${id}`),
      ])
      return json({ student: student[0] || null, submissions, media, progress })
    }
    if (p === '/api/teacher/all' && m === 'GET') {
      const [students, submissions, progress, media] = await Promise.all([
        db.get('inf_students', 'order=class.asc&order=number.asc'),
        db.get('inf_submissions', 'order=session_number.asc'),
        db.get('inf_session_progress', ''),
        db.get('inf_media_uploads', 'order=created_at.asc'),
      ])
      const group = (rows) => rows.reduce((m, r) => ((m[r.student_id] ||= []).push(r), m), {})
      const sub = group(submissions), prog = group(progress), med = group(media)
      return json(students.map(s => ({ student: s, submissions: sub[s.id] || [], progress: prog[s.id] || [], media: med[s.id] || [] })))
    }
    if (p === '/api/teacher/password' && m === 'POST') return changePassword(request, env, db)
  }
  throw new HttpError(404, '요청한 기능을 찾을 수 없습니다.')
}

// ── 학생 기능 ─────────────────────────────────────────────────────
async function studentLogin(request, env, db) {
  const b = await body(request)
  const grade = int(b.grade, 1, 6), cls = int(b.class, 1, 20), number = int(b.number, 1, 50)
  const group_num = b.group_num === null || b.group_num === '' || b.group_num === undefined ? null : int(b.group_num, 1, 12)
  const name = cleanText(b.name, 20)
  if (!grade || !cls || !number || !name) throw new HttpError(400, '반, 번호, 이름을 정확히 입력해주세요.')

  const q = `grade=eq.${grade}&class=eq.${cls}&number=eq.${number}&name=eq.${encodeURIComponent(name)}`
  let student = (await db.get('inf_students', q))[0]
  if (!student) {
    try {
      student = (await db.insert('inf_students', { grade, class: cls, group_num, number, name }))[0]
    } catch (e) {
      student = (await db.get('inf_students', q))[0]   // 동시 접속으로 이미 생성된 경우
      if (!student) throw e
    }
  } else if (group_num !== null && student.group_num !== group_num) {
    student = (await db.patch('inf_students', `id=eq.${student.id}`, { group_num }))[0] || student
  }
  const token = await signToken(env, { role: 'student', sid: student.id }, STUDENT_TOKEN_TTL)
  return json({ student, token })
}

async function saveSubmission(request, db, sid) {
  const raw = await request.text()
  if (raw.length > MAX_CONTENT_BYTES) throw new HttpError(413, '내용이 너무 커요. 그림을 조금 줄여주세요.')
  const b = parseJson(raw)
  const session_number = int(b.session_number, 1, 12)
  const activity_id = typeof b.activity_id === 'string' && /^[A-Za-z0-9_]{1,40}$/.test(b.activity_id) ? b.activity_id : null
  if (!session_number || !activity_id || typeof b.content !== 'object' || b.content === null)
    throw new HttpError(400, '잘못된 요청입니다.')
  const row = await db.upsert('inf_submissions',
    { student_id: sid, session_number, activity_id, content: b.content, updated_at: new Date().toISOString() },
    'student_id,session_number,activity_id')
  return json(row[0])
}

async function completeSession(request, db, sid) {
  const session_number = int((await body(request)).session_number, 1, 12)
  if (!session_number) throw new HttpError(400, '잘못된 차시입니다.')
  const row = await db.upsert('inf_session_progress', { student_id: sid, session_number }, 'student_id,session_number')
  return json(row[0])
}

async function uploadMedia(request, env, db, sid) {
  const form = await request.formData()
  const file = form.get('file')
  const session_number = int(form.get('session_number'), 1, 12)
  const activity_id = String(form.get('activity_id') || '')
  const file_type = form.get('file_type') === 'audio' ? 'audio' : 'image'
  if (!file || typeof file === 'string' || !session_number || !/^[A-Za-z0-9_]{1,40}$/.test(activity_id))
    throw new HttpError(400, '잘못된 업로드 요청입니다.')
  if (file.size > MAX_FILE_BYTES) throw new HttpError(413, '파일이 너무 커요 (최대 10MB).')
  const mime = file.type || ''
  if (!mime.startsWith(file_type === 'audio' ? 'audio/' : 'image/')) throw new HttpError(400, '지원하지 않는 파일 형식입니다.')

  const ext = file_type === 'audio'
    ? (mime.includes('mp4') || mime.includes('aac') ? 'm4a' : 'webm')
    : ({ 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif' }[mime] || 'jpg')
  const path = `infection/${sid}/${session_number}/${activity_id}_${Date.now()}.${ext}`

  const up = await fetch(`${env.SUPABASE_URL}/storage/v1/object/${BUCKET}/${path}`, {
    method: 'POST',
    headers: { ...authHeaders(env), 'Content-Type': mime, 'x-upsert': 'true' },
    body: file,
  })
  if (!up.ok) {
    console.error('storage upload failed', up.status, await up.text())
    throw new HttpError(502, '파일 저장에 실패했어요. 잠시 후 다시 시도해주세요.')
  }
  const publicUrl = `${env.SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${path}`
  const row = await db.insert('inf_media_uploads', { student_id: sid, session_number, activity_id, file_url: publicUrl, file_type })
  return json({ ...row[0], publicUrl })
}

// ── 교사 기능 ─────────────────────────────────────────────────────
async function teacherLogin(request, env, db) {
  const { password } = await body(request)
  const settings = await getTeacherSettings(db)
  const now = Date.now()
  if (settings?.locked_until && new Date(settings.locked_until).getTime() > now) {
    throw new HttpError(429, '여러 번 틀려서 잠시 잠겼어요. 1분 뒤 다시 시도해주세요.')
  }
  const ok = await checkTeacherPassword(env, settings, String(password || ''))
  if (!ok) {
    const fails = (settings?.failed_attempts || 0) + 1
    await writeTeacherSettings(db, {
      failed_attempts: fails >= LOCK_AFTER_FAILS ? 0 : fails,
      locked_until: fails >= LOCK_AFTER_FAILS ? new Date(now + LOCK_SECONDS * 1000).toISOString() : null,
    })
    throw new HttpError(401, '비밀번호가 맞지 않아요.')
  }
  if (settings?.failed_attempts) await writeTeacherSettings(db, { failed_attempts: 0, locked_until: null })
  const token = await signToken(env, { role: 'teacher' }, TEACHER_TOKEN_TTL)
  return json({ token })
}

async function changePassword(request, env, db) {
  const { current, next } = await body(request)
  const settings = await getTeacherSettings(db)
  if (!(await checkTeacherPassword(env, settings, String(current || ''))))
    throw new HttpError(401, '현재 비밀번호가 맞지 않아요.')
  const nextPw = String(next || '')
  if (nextPw.length < 4 || nextPw.length > 64) throw new HttpError(400, '새 비밀번호는 4~64자로 정해주세요.')
  await db.upsert('inf_teacher_settings',
    { id: 1, password_hash: await hashPassword(nextPw), failed_attempts: 0, locked_until: null, updated_at: new Date().toISOString() }, 'id')
  return json({ ok: true })
}

async function getTeacherSettings(db) {
  // 설정 테이블이 아직 없으면(SQL 미실행) 환경변수 비밀번호로 동작
  try { return (await db.get('inf_teacher_settings', 'id=eq.1'))[0] || null } catch { return null }
}
async function writeTeacherSettings(db, row) {
  try { await db.upsert('inf_teacher_settings', { id: 1, ...row }, 'id') } catch { /* 테이블 없음: 잠금 기능만 비활성 */ }
}

async function checkTeacherPassword(env, settings, input) {
  if (!input) return false
  if (settings?.password_hash) return verifyPassword(input, settings.password_hash)
  return Boolean(env.TEACHER_PASSWORD) && timingSafeEqual(input, env.TEACHER_PASSWORD)
}

// ── Supabase REST (service_role) ─────────────────────────────────
function authHeaders(env) {
  const key = env.SUPABASE_SERVICE_ROLE_KEY
  // 새 방식 비밀 키(sb_secret_…)는 JWT가 아니므로 apikey 헤더만 보냄 (게이트웨이가 권한 처리)
  // 예전 방식 service_role 키(eyJ…)는 Authorization 헤더도 함께 보냄
  return key.startsWith('sb_') ? { apikey: key } : { apikey: key, Authorization: `Bearer ${key}` }
}

function makeDb(env) {
  const base = `${env.SUPABASE_URL}/rest/v1`
  const call = async (method, table, query, payload, prefer) => {
    const res = await fetch(`${base}/${table}${query ? `?${query}` : ''}`, {
      method,
      headers: { ...authHeaders(env), 'Content-Type': 'application/json', ...(prefer ? { Prefer: prefer } : {}) },
      body: payload === undefined ? undefined : JSON.stringify(payload),
    })
    if (!res.ok) {
      console.error('supabase', method, table, res.status, await res.text())
      throw new HttpError(502, '데이터베이스 처리 중 오류가 발생했습니다.')
    }
    return res.status === 204 ? [] : res.json()
  }
  return {
    get: (t, q) => call('GET', t, q),
    insert: (t, row) => call('POST', t, '', row, 'return=representation'),
    patch: (t, q, row) => call('PATCH', t, q, row, 'return=representation'),
    upsert: (t, row, conflict) => call('POST', t, `on_conflict=${conflict}`, row, 'resolution=merge-duplicates,return=representation'),
  }
}

// ── 토큰 (HMAC-SHA256 서명) ──────────────────────────────────────
const enc = new TextEncoder()
const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const fromB64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))

async function hmacKey(env) {
  return crypto.subtle.importKey('raw', enc.encode(env.TOKEN_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
}

async function signToken(env, payload, ttl) {
  const data = b64url(enc.encode(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + ttl })))
  const sig = b64url(await crypto.subtle.sign('HMAC', await hmacKey(env), enc.encode(data)))
  return `${data}.${sig}`
}

async function verifyToken(env, token, role) {
  const fail = () => { throw new HttpError(401, role === 'teacher' ? '교사 로그인이 필요합니다.' : '다시 로그인해주세요.') }
  if (!token || !token.includes('.')) fail()
  const [data, sig] = token.split('.')
  let valid = false
  try { valid = await crypto.subtle.verify('HMAC', await hmacKey(env), fromB64url(sig), enc.encode(data)) } catch { fail() }
  if (!valid) fail()
  const payload = JSON.parse(new TextDecoder().decode(fromB64url(data)))
  if (payload.role !== role || payload.exp < Date.now() / 1000) fail()
  return payload
}

// ── 비밀번호 해시 (PBKDF2-SHA256) ─────────────────────────────────
async function pbkdf2(password, salt, iter) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits'])
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, 256)
}
async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  return `pbkdf2$${PBKDF2_ITER}$${b64url(salt)}$${b64url(await pbkdf2(password, salt, PBKDF2_ITER))}`
}
async function verifyPassword(password, stored) {
  const [alg, iter, salt, hash] = stored.split('$')
  if (alg !== 'pbkdf2') return false
  return timingSafeEqual(b64url(await pbkdf2(password, fromB64url(salt), Number(iter))), hash)
}
function timingSafeEqual(a, b) {
  const x = enc.encode(a), y = enc.encode(b)
  let diff = x.length ^ y.length
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] || 0) ^ (y[i] || 0)
  return diff === 0
}

// ── 환경변수 정리 (복사·붙여넣기 실수 자동 보정) ──────────────────
function normalizeEnv(raw) {
  const clean = (v) => (typeof v === 'string' ? v.replace(/^[\s"']+|[\s"']+$/g, '') : '')
  let supaUrl = clean(raw.SUPABASE_URL)
  if (supaUrl && !/^https?:\/\//i.test(supaUrl)) supaUrl = `https://${supaUrl}`
  supaUrl = supaUrl.replace(/\/(rest|storage|auth)\/v1.*$/i, '').replace(/\/+$/, '')
  const env = {
    ...raw,
    SUPABASE_URL: supaUrl,
    SUPABASE_SERVICE_ROLE_KEY: clean(raw.SUPABASE_SERVICE_ROLE_KEY),
    TOKEN_SECRET: clean(raw.TOKEN_SECRET),
    TEACHER_PASSWORD: clean(raw.TEACHER_PASSWORD),
  }
  const problems = []
  try { if (!/\.supabase\.(co|in)$/.test(new URL(env.SUPABASE_URL).hostname)) problems.push('SUPABASE_URL(주소 형식)') }
  catch { problems.push('SUPABASE_URL(없음/형식 오류)') }
  const k = env.SUPABASE_SERVICE_ROLE_KEY
  if (!k) problems.push('SUPABASE_SERVICE_ROLE_KEY(없음)')
  else if (k.startsWith('sb_publishable_')) problems.push('SUPABASE_SERVICE_ROLE_KEY(공개키가 들어있음 → sb_secret_ 키 필요)')
  else if (/\s/.test(k)) problems.push('SUPABASE_SERVICE_ROLE_KEY(중간에 공백/줄바꿈)')
  if (!env.TOKEN_SECRET) problems.push('TOKEN_SECRET(없음)')
  else if (env.TOKEN_SECRET.length < 16) problems.push('TOKEN_SECRET(너무 짧음)')
  return { env, problems }
}

// ── 공통 유틸 ─────────────────────────────────────────────────────
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status } }
function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } })
}
function bearer(request) { return (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '') }
function parseJson(raw) { try { return JSON.parse(raw || '{}') } catch { throw new HttpError(400, '잘못된 요청입니다.') } }
async function body(request) {
  const raw = await request.text()
  if (raw.length > 64 * 1024) throw new HttpError(413, '요청이 너무 큽니다.')
  return parseJson(raw)
}
function int(v, min, max) { const n = Number(v); return Number.isInteger(n) && n >= min && n <= max ? n : null }
function cleanText(v, maxLen) {
  if (typeof v !== 'string') return ''
  return v.replace(/[<>"'`\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, maxLen)
}

import { useState, useEffect, useCallback, useRef } from 'react'
import { getAllStudents, getStudentFullData, getAllStudentsFullData, teacherLogin, changeTeacherPassword, hasTeacherSession, clearTeacherSession } from '../lib/supabase'
import { sessions, UNIT_INFO } from '../data/sessions'
import { summarizeRuns } from '../lib/epidemic'
import {
  downloadAllStudentsHTML,
  downloadAllStudentsCombinedPDF,
  downloadAllStudentsZipPDF,
  downloadSingleStudentPDF,
} from '../lib/exportPortfolio'

const POLL_MS = 5000   // 학생 제출 현황 자동 새로고침 주기

export default function Teacher() {
  const [auth, setAuth] = useState(hasTeacherSession)
  const [pwInput, setPwInput] = useState('')
  const [pwError, setPwError] = useState('')
  const [loggingIn, setLoggingIn] = useState(false)
  const [syncError, setSyncError] = useState('')
  const [pwModal, setPwModal] = useState(false)
  const [pwForm, setPwForm] = useState({ current: '', next: '', confirm: '' })
  const [pwMsg, setPwMsg] = useState(null) // { ok, text }
  const [students, setStudents] = useState([])
  const [loading, setLoading] = useState(false)
  const [selected, setSelected] = useState(null)
  const [detail, setDetail] = useState(null)
  const [detailSessionFilter, setDetailSessionFilter] = useState('all')
  const [lastSyncedAt, setLastSyncedAt] = useState(null)
  const [filter, setFilter] = useState({ class: '', session: '' })
  const [exportModal, setExportModal] = useState(false)
  const [combinedFormat, setCombinedFormat] = useState('html') // 'html' | 'pdf'
  const [targetStudentId, setTargetStudentId] = useState('')
  const [exportProgress, setExportProgress] = useState(null) // { current, total, label } | null
  const [exportError, setExportError] = useState('')
  const selectedIdRef = useRef(null)

  useEffect(() => {
    selectedIdRef.current = selected?.id || null
  }, [selected])

  const loadStudents = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true)
    const { data, error } = await getAllStudents()
    if (error?.status === 401) { clearTeacherSession(); setAuth(false); setPwError('다시 로그인해주세요.'); return }
    if (data) { setStudents(data); setLastSyncedAt(new Date()); setSyncError('') }
    else if (error) setSyncError(error.message)
    if (!silent) setLoading(false)
  }, [])

  const logout = () => { clearTeacherSession(); setAuth(false); setStudents([]); setSelected(null); setDetail(null) }

  const refreshSelectedDetail = useCallback(async (studentId) => {
    if (!studentId) return
    const data = await getStudentFullData(studentId)
    if (selectedIdRef.current === studentId) {
      setDetail(data)
    }
  }, [])

  const handleLogin = async (e) => {
    e.preventDefault()
    if (!pwInput) return
    setLoggingIn(true)
    const { error } = await teacherLogin(pwInput)
    setLoggingIn(false)
    setPwInput('')
    if (error) { setPwError(error.message || '비밀번호가 맞지 않아요.'); return }
    setPwError('')
    setAuth(true)
  }

  const handleChangePassword = async (e) => {
    e.preventDefault()
    if (pwForm.next !== pwForm.confirm) { setPwMsg({ ok:false, text:'새 비밀번호 두 칸이 서로 달라요.' }); return }
    if (pwForm.next.length < 4) { setPwMsg({ ok:false, text:'새 비밀번호는 4자 이상이어야 해요.' }); return }
    const { error } = await changeTeacherPassword(pwForm.current, pwForm.next)
    if (error) { setPwMsg({ ok:false, text:error.message }); return }
    setPwForm({ current:'', next:'', confirm:'' })
    setPwMsg({ ok:true, text:'비밀번호를 바꿨어요. 다음 로그인부터 새 비밀번호를 쓰세요.' })
  }

  // 로그인 직후 + 주기적 자동 동기화 (DB 직접 구독 대신 서버 API 폴링)
  useEffect(() => {
    if (!auth) return
    loadStudents()
    const timer = setInterval(() => {
      if (document.hidden) return
      loadStudents({ silent: true })
      if (selectedIdRef.current) refreshSelectedDetail(selectedIdRef.current)
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [auth, loadStudents, refreshSelectedDetail])

  const openDetail = async (student) => {
    setSelected(student)
    setDetailSessionFilter('all')
    const data = await getStudentFullData(student.id)
    setDetail(data)
  }

  const downloadCSV = () => {
    const rows = [
      ['학년','반','모둠','번호','이름','완료 차시','가입일'],
      ...students.map(s => [
        s.grade, s.class, s.group_num||'-', s.number, s.name,
        s.session_progress?.length || 0,
        new Date(s.created_at).toLocaleDateString('ko-KR')
      ])
    ]
    const esc = (v) => {
      let t = String(v ?? '')
      if (/^[=+\-@]/.test(t)) t = "'" + t          // 엑셀 수식 주입 방지
      return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t
    }
    const csv = rows.map(r => r.map(esc).join(',')).join('\r\n')
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `감염병_학생현황_${new Date().toISOString().slice(0,10)}.csv`
    a.click()
  }

  const openExportModal = () => {
    setExportError('')
    setExportProgress(null)
    if (!targetStudentId && students.length > 0) {
      setTargetStudentId(students[0].id)
    }
    setExportModal(true)
  }

  const handleDownloadCombined = async () => {
    setExportError('')
    setExportProgress({ current: 0, total: 1, label: '전체 학생 데이터를 불러오는 중...' })
    try {
      const { data: allData, error } = await getAllStudentsFullData()
      if (error) throw error
      if (!allData.length) {
        setExportError('등록된 학생이 없습니다.')
        setExportProgress(null)
        return
      }
      if (combinedFormat === 'html') {
        downloadAllStudentsHTML(allData)
        setExportProgress({ current: 1, total: 1, label: 'HTML 파일 다운로드 완료!' })
      } else {
        await downloadAllStudentsCombinedPDF(allData, setExportProgress)
      }
    } catch (err) {
      console.error(err)
      setExportError('결과물 생성 중 오류가 발생했습니다. 다시 시도해 주세요.')
      setExportProgress(null)
    }
  }

  const handleDownloadZipAll = async () => {
    setExportError('')
    setExportProgress({ current: 0, total: 1, label: '전체 학생 데이터를 불러오는 중...' })
    try {
      const { data: allData, error } = await getAllStudentsFullData()
      if (error) throw error
      if (!allData.length) {
        setExportError('등록된 학생이 없습니다.')
        setExportProgress(null)
        return
      }
      await downloadAllStudentsZipPDF(allData, setExportProgress)
    } catch (err) {
      console.error(err)
      setExportError('개별 PDF ZIP 생성 중 오류가 발생했습니다.')
      setExportProgress(null)
    }
  }

  const handleDownloadSingleStudent = async (stuId) => {
    const id = stuId || targetStudentId
    if (!id) return
    setExportError('')
    setExportProgress({ current: 0, total: 1, label: '학생 데이터를 불러오는 중...' })
    try {
      const data = await getStudentFullData(id)
      if (!data?.student) {
        setExportError('학생 정보를 불러오지 못했습니다.')
        setExportProgress(null)
        return
      }
      const progRes = students.find(s => s.id === id)?.session_progress || []
      await downloadSingleStudentPDF({ ...data, progress: progRes }, setExportProgress)
    } catch (err) {
      console.error(err)
      setExportError('개별 PDF 생성 중 오류가 발생했습니다.')
      setExportProgress(null)
    }
  }

  // ── 비밀번호 화면 ── (비밀번호 절대 화면 노출 금지)
  if (!auth) {
    return (
      <div style={styles.authWrap}>
        <div style={styles.authCard}>
          <div style={{fontSize:48, marginBottom:16}}>🏫</div>
          <h2 style={{fontWeight:900, fontSize:22, marginBottom:8}}>교사 대시보드</h2>
          <p style={{color:'var(--text-light)', fontSize:14, marginBottom:28}}>접속하려면 비밀번호를 입력해주세요.</p>
          <form onSubmit={handleLogin} style={{display:'flex', flexDirection:'column', gap:14}}>
            <input
              className="input"
              type="password"
              value={pwInput}
              onChange={e => { setPwInput(e.target.value); setPwError('') }}
              autoComplete="current-password"
            />
            {pwError && <p style={{color:'var(--danger)', fontSize:13, fontWeight:600}}>⚠️ {pwError}</p>}
            <button className="btn btn-primary" type="submit" disabled={loggingIn} style={{justifyContent:'center'}}>{loggingIn ? '확인 중...' : '접속'}</button>
          </form>
        </div>
      </div>
    )
  }

  // ── 학생 목록 필터 ──
  const filteredStudents = students.filter(s =>
    (!filter.class || s.class === Number(filter.class)) &&
    (!filter.session || (s.session_progress?.length || 0) >= Number(filter.session))
  )

  return (
    <div style={styles.wrap}>
      <header style={styles.header}>
        <div style={styles.headerInner}>
          <div style={{fontWeight:900, fontSize:18}}>🏫 교사 대시보드 — 감염병 단원</div>
          <div style={{display:'flex', gap:10, flexWrap:'wrap'}}>
            <button onClick={downloadCSV} className="btn btn-secondary btn-sm">📥 현황 CSV</button>
            <button onClick={openExportModal} className="btn btn-primary btn-sm">📦 결과물 다운로드 (HTML/PDF)</button>
            <a href="/sim/qr" target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">📱 시뮬레이터 QR</a>
            <button onClick={() => { setPwMsg(null); setPwModal(true) }} className="btn btn-ghost btn-sm">🔑 비밀번호 변경</button>
            <button onClick={logout} className="btn btn-ghost btn-sm">로그아웃</button>
          </div>
        </div>
      </header>

      {pwModal && (
        <div style={styles.pwOverlay} onClick={() => setPwModal(false)}>
          <form onClick={e => e.stopPropagation()} onSubmit={handleChangePassword} className="card" style={styles.pwCard}>
            <h3 style={{fontWeight:900, fontSize:18, marginBottom:4}}>🔑 교사 비밀번호 변경</h3>
            <input className="input" type="password" autoComplete="current-password" aria-label="현재 비밀번호" placeholder="현재 비밀번호"
              value={pwForm.current} onChange={e => setPwForm(p => ({...p, current:e.target.value}))} required />
            <input className="input" type="password" autoComplete="new-password" aria-label="새 비밀번호" placeholder="새 비밀번호 (4자 이상)"
              value={pwForm.next} onChange={e => setPwForm(p => ({...p, next:e.target.value}))} required />
            <input className="input" type="password" autoComplete="new-password" aria-label="새 비밀번호 확인" placeholder="새 비밀번호 한 번 더"
              value={pwForm.confirm} onChange={e => setPwForm(p => ({...p, confirm:e.target.value}))} required />
            {pwMsg && <p style={{fontSize:13, fontWeight:600, color: pwMsg.ok ? 'var(--secondary)' : 'var(--danger)'}}>{pwMsg.ok ? '✅' : '⚠️'} {pwMsg.text}</p>}
            <div style={{display:'flex', gap:8, justifyContent:'flex-end'}}>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPwModal(false)}>닫기</button>
              <button type="submit" className="btn btn-primary btn-sm">변경하기</button>
            </div>
          </form>
        </div>
      )}

      <main style={styles.main}>
        {syncError && <div className="card" style={{marginBottom:16, background:'#FFE5E5', color:'var(--danger)', fontWeight:600}}>⚠️ 최신 현황을 불러오지 못했어요: {syncError} (자동으로 다시 시도합니다)</div>}
        {/* 통계 카드 */}
        <div style={styles.statGrid}>
          {[
            { label:'전체 학생', value: students.length, emoji:'👥' },
            { label:'차시 완료율', value: `${students.length ? Math.round(students.reduce((a,s) => a + (s.session_progress?.length||0), 0) / (students.length * UNIT_INFO.totalSessions) * 100) : 0}%`, emoji:'📊' },
            { label:`${UNIT_INFO.totalSessions}차시 완료`, value: students.filter(s => (s.session_progress?.length||0) >= UNIT_INFO.totalSessions).length, emoji:'🎉' },
          ].map((stat, i) => (
            <div className="card" key={i} style={{textAlign:'center'}}>
              <div style={{fontSize:32, marginBottom:8}}>{stat.emoji}</div>
              <div style={{fontSize:28, fontWeight:900, color:'var(--primary)'}}>{stat.value}</div>
              <div style={{fontSize:14, color:'var(--text-light)'}}>{stat.label}</div>
            </div>
          ))}
        </div>

        {/* 필터 */}
        <div style={styles.filterRow}>
          <select className="input" value={filter.class} onChange={e=>setFilter(p=>({...p,class:e.target.value}))} style={{width:120}}>
            <option value="">전체 반</option>
            {[1,2,3,4,5,6].map(n=><option key={n} value={n}>{n}반</option>)}
          </select>
          <span style={{fontSize:14, color:'var(--text-light)', fontWeight:600}}>총 {filteredStudents.length}명</span>
          <button onClick={() => loadStudents()} className="btn btn-ghost btn-sm">🔄 새로고침</button>
          <span style={styles.liveBadge}>
            🟢 실시간 동기화 중{lastSyncedAt ? ` (${lastSyncedAt.toLocaleTimeString('ko-KR')})` : ''}
          </span>
        </div>

        {/* 학생 카드 그리드 */}
        {loading ? <div className="spinner" style={{margin:'40px auto'}} /> : (
          <div style={styles.studentGrid}>
            {filteredStudents.map(student => {
              const done = student.session_progress?.length || 0
              const subCount = student.submissions?.[0]?.count || 0
              const pct = Math.round((done / UNIT_INFO.totalSessions) * 100)
              return (
                <div key={student.id} className="card" style={styles.studentCard} onClick={() => openDetail(student)}>
                  <div style={styles.studentHeader}>
                    <span style={styles.studentName}>{student.number}번 {student.name}</span>
                    <span style={styles.classBadge}>{student.class}반{student.group_num ? ` ${student.group_num}모둠`:''}</span>
                  </div>
                  <div className="progress-bar" style={{margin:'10px 0 6px'}}>
                    <div className="progress-fill" style={{width:`${pct}%`}} />
                  </div>
                  <div style={{display:'flex', justifyContent:'space-between', fontSize:13}}>
                    <span style={{color:'var(--text-light)'}}>{done}/{UNIT_INFO.totalSessions} 차시 · 활동 {subCount}건</span>
                    <span style={{fontWeight:700, color: pct===100 ? 'var(--secondary)' : 'var(--primary)'}}>{pct}%</span>
                  </div>
                  <div style={{...styles.sessionDots}}>
                    {sessions.map(s => {
                      const isDone = student.session_progress?.some?.(p => p.session_number === s.id)
                      return <span key={s.id} style={{...styles.dot, background: isDone ? s.phaseColor : 'var(--border)'}} title={`${s.id}차시`} />
                    })}
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* 상세보기 모달 */}
        {selected && detail && (
          <div style={styles.modalOverlay} onClick={() => { setSelected(null); setDetail(null) }}>
            <div style={{...styles.modal, maxWidth: 780, maxHeight: '88vh'}} onClick={e => e.stopPropagation()}>
              <div style={styles.modalHeader}>
                <div>
                  <h3 style={{fontWeight:900, fontSize:18, margin:0}}>{selected.grade}학년 {selected.class}반 {selected.number}번 {selected.name}</h3>
                  <div style={{fontSize:12, color:'#2F855A', fontWeight:700, marginTop:4}}>
                    🟢 실시간 반영 중 · 제출 활동 {detail.submissions?.length || 0}건
                  </div>
                </div>
                <div style={{display:'flex', alignItems:'center', gap:8}}>
                  <button
                    onClick={() => refreshSelectedDetail(selected.id)}
                    className="btn btn-ghost btn-sm"
                  >
                    🔄 새로고침
                  </button>
                  <button
                    onClick={() => handleDownloadSingleStudent(selected.id)}
                    className="btn btn-primary btn-sm"
                    disabled={!!exportProgress && exportProgress.current < exportProgress.total}
                  >
                    📄 PDF 저장
                  </button>
                  <button onClick={() => { setSelected(null); setDetail(null) }} style={{background:'none', border:'none', fontSize:20, cursor:'pointer'}}>✕</button>
                </div>
              </div>

              {/* 차시 빠른 필터 */}
              <div style={styles.detailTabRow}>
                <button
                  onClick={() => setDetailSessionFilter('all')}
                  style={{...styles.detailTab, ...(detailSessionFilter === 'all' ? styles.detailTabActive : {})}}
                >
                  전체 차시
                </button>
                {sessions.map(s => {
                  const hasSub = detail.submissions?.some(sub => sub.session_number === s.id)
                  return (
                    <button
                      key={s.id}
                      onClick={() => setDetailSessionFilter(String(s.id))}
                      style={{
                        ...styles.detailTab,
                        ...(detailSessionFilter === String(s.id) ? styles.detailTabActive : {}),
                        opacity: hasSub ? 1 : 0.55,
                      }}
                    >
                      {s.id}차시{hasSub ? '●' : ''}
                    </button>
                  )
                })}
              </div>

              <div style={{overflowY:'auto', maxHeight:'66vh', paddingRight:4}}>
                {sessions
                  .filter(s => detailSessionFilter === 'all' || String(s.id) === detailSessionFilter)
                  .map(session => {
                  const sessSubs = detail.submissions?.filter(s => s.session_number === session.id) || []
                  const subMap = {}
                  sessSubs.forEach(s => { subMap[s.activity_id] = s.content })
                  const portText = subMap['portfolio']?.text?.trim()
                  if (detailSessionFilter === 'all' && !sessSubs.length) return null

                  return (
                    <div key={session.id} style={{...styles.detailSession, borderLeftColor: session.phaseColor || 'var(--primary)'}}>
                      <div style={styles.detailSessionTitle}>
                        {session.emoji} {session.id}차시 — {session.title}
                        <span style={{fontSize:11, fontWeight:600, color:'var(--text-light)', marginLeft:8}}>({sessSubs.length}건 제출)</span>
                      </div>

                      {(session.activities || []).map(act => {
                        const content = subMap[act.id]
                        if (!content && detailSessionFilter === 'all') return null
                        return (
                          <div key={act.id} style={styles.detailActCard}>
                            <div style={styles.detailActTitle}>{act.title}</div>
                            {renderActivityPreview(act, content)}
                          </div>
                        )
                      })}

                      {portText ? (
                        <div style={styles.detailPortfolio}>
                          <div style={{fontSize:11, fontWeight:800, color:'#B7791F', marginBottom:4}}>📝 오늘 배운 것 정리 (포트폴리오)</div>
                          <p style={{fontSize:13, lineHeight:1.6, margin:0, whiteSpace:'pre-wrap'}}>{portText}</p>
                        </div>
                      ) : (
                        detailSessionFilter !== 'all' && <div style={styles.detailEmpty}>오늘 배운 것 정리: (미작성)</div>
                      )}
                    </div>
                  )
                })}
                {detailSessionFilter === 'all' && !detail.submissions?.length && (
                  <p style={{color:'var(--text-light)', textAlign:'center', padding:24}}>아직 제출한 활동이 없어요.</p>
                )}
              </div>
            </div>
          </div>
        )}
        {/* 결과물 다운로드 센터 모달 */}
        {exportModal && (
          <div style={styles.modalOverlay} onClick={() => { if (!exportProgress || exportProgress.current >= exportProgress.total) setExportModal(false) }}>
            <div style={{...styles.modal, maxWidth: 640}} onClick={e => e.stopPropagation()}>
              <div style={styles.modalHeader}>
                <h3 style={{fontWeight:900, fontSize:18}}>📦 학생 결과물 다운로드 센터</h3>
                <button
                  onClick={() => setExportModal(false)}
                  disabled={!!exportProgress && exportProgress.current < exportProgress.total}
                  style={{background:'none', border:'none', fontSize:20, cursor:'pointer'}}
                >✕</button>
              </div>

              <div style={{overflowY:'auto', display:'flex', flexDirection:'column', gap:18}}>
                <p style={{fontSize:13, color:'var(--text-light)', margin:0, lineHeight:1.6}}>
                  등록된 <strong>모든 학생({students.length}명)</strong>의 1~{UNIT_INFO.totalSessions}차시 전체 활동(글, 퀴즈, 그림, 사진, 마인드맵, 체크리스트, 시뮬레이터, 녹음, 오늘 정리 및 미작성 양식)을 빠짐없이 저장합니다.
                </p>

                {/* 1번: 전체 학생 통합 다운로드 */}
                <div style={styles.exportSection}>
                  <div style={styles.exportTitle}>1️⃣ 전체 학생 결과물 한 번에 받기 (통합 1개 파일)</div>
                  <div style={{display:'flex', gap:10, margin:'10px 0 12px', flexWrap:'wrap'}}>
                    <label style={{...styles.formatOption, ...(combinedFormat==='html' ? styles.formatActive : {})}}>
                      <input
                        type="radio"
                        name="combinedFormat"
                        value="html"
                        checked={combinedFormat==='html'}
                        onChange={() => setCombinedFormat('html')}
                      />
                      <span>🌐 HTML 파일 (.html) — 빠름, 오디오 재생 가능</span>
                    </label>
                    <label style={{...styles.formatOption, ...(combinedFormat==='pdf' ? styles.formatActive : {})}}>
                      <input
                        type="radio"
                        name="combinedFormat"
                        value="pdf"
                        checked={combinedFormat==='pdf'}
                        onChange={() => setCombinedFormat('pdf')}
                      />
                      <span>📄 PDF 파일 (.pdf) — 인쇄/보관용</span>
                    </label>
                  </div>
                  <button
                    className="btn btn-primary"
                    style={{width:'100%', justifyContent:'center'}}
                    onClick={handleDownloadCombined}
                    disabled={!!exportProgress && exportProgress.current < exportProgress.total}
                  >
                    {combinedFormat === 'html' ? '🌐 전체 학생 통합 HTML 다운로드' : '📄 전체 학생 통합 PDF 다운로드'}
                  </button>
                </div>

                {/* 2번: 학생 개개인별 PDF 다운로드 */}
                <div style={styles.exportSection}>
                  <div style={styles.exportTitle}>2️⃣ 학생 개개인별 PDF 파일로 받기</div>

                  <div style={{marginTop:10, paddingBottom:12, borderBottom:'1px dashed var(--border)'}}>
                    <div style={{fontSize:13, fontWeight:700, marginBottom:6}}>• 전체 학생 개별 PDF 한 번에 받기 (ZIP 압축)</div>
                    <button
                      className="btn btn-secondary"
                      style={{width:'100%', justifyContent:'center'}}
                      onClick={handleDownloadZipAll}
                      disabled={!!exportProgress && exportProgress.current < exportProgress.total}
                    >
                      🗜️ 모든 학생 개별 PDF 일괄 다운로드 (.zip)
                    </button>
                  </div>

                  <div style={{marginTop:12}}>
                    <div style={{fontSize:13, fontWeight:700, marginBottom:6}}>• 개별 학생 선택하여 PDF 받기</div>
                    <div style={{display:'flex', gap:8, flexWrap:'wrap'}}>
                      <select
                        className="input"
                        style={{flex:1, minWidth:180}}
                        value={targetStudentId}
                        onChange={e => setTargetStudentId(e.target.value)}
                      >
                        {students.map(s => (
                          <option key={s.id} value={s.id}>
                            {s.class}반 {s.number}번 {s.name} ({s.session_progress?.length || 0}/{UNIT_INFO.totalSessions}차시)
                          </option>
                        ))}
                      </select>
                      <button
                        className="btn btn-primary"
                        onClick={() => handleDownloadSingleStudent(targetStudentId)}
                        disabled={!targetStudentId || (!!exportProgress && exportProgress.current < exportProgress.total)}
                      >
                        📄 선택 학생 PDF
                      </button>
                    </div>
                  </div>
                </div>

                {/* 진행률 및 에러 표시 */}
                {exportProgress && (
                  <div style={styles.progressBox}>
                    <div style={{display:'flex', justifyContent:'space-between', fontSize:12, fontWeight:700, marginBottom:6}}>
                      <span>{exportProgress.label}</span>
                      <span>{exportProgress.current} / {exportProgress.total}</span>
                    </div>
                    <div className="progress-bar">
                      <div
                        className="progress-fill"
                        style={{width:`${exportProgress.total ? Math.round((exportProgress.current / exportProgress.total) * 100) : 0}%`}}
                      />
                    </div>
                  </div>
                )}

                {exportError && (
                  <p style={{color:'var(--danger)', fontSize:13, fontWeight:700, margin:0}}>⚠️ {exportError}</p>
                )}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}

const styles = {
  pwOverlay: { position:'fixed', inset:0, background:'rgba(0,0,0,0.35)', display:'flex', alignItems:'center', justifyContent:'center', zIndex:1000, padding:16 },
  pwCard: { width:'100%', maxWidth:380, display:'flex', flexDirection:'column', gap:12 },
  authWrap: { minHeight:'100vh', display:'flex', alignItems:'center', justifyContent:'center', padding:24 },
  authCard: { background:'white', borderRadius:24, padding:'40px 36px', maxWidth:380, width:'100%', boxShadow:'0 8px 48px rgba(0,0,0,0.1)', textAlign:'center' },
  wrap: { minHeight:'100vh', display:'flex', flexDirection:'column' },
  header: { background:'white', borderBottom:'1px solid var(--border)', position:'sticky', top:0, zIndex:100 },
  headerInner: { maxWidth:1100, margin:'0 auto', padding:'14px 24px', display:'flex', justifyContent:'space-between', alignItems:'center', flexWrap:'wrap', gap:12 },
  main: { flex:1, maxWidth:1100, margin:'0 auto', padding:'28px 24px', width:'100%' },
  statGrid: { display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(160px, 1fr))', gap:16, marginBottom:28 },
  filterRow: { display:'flex', alignItems:'center', gap:12, marginBottom:20, flexWrap:'wrap' },
  liveBadge: { marginLeft:'auto', fontSize:12, fontWeight:700, color:'#276749', background:'#E6FFFA', border:'1px solid #B2F5EA', padding:'4px 10px', borderRadius:20 },
  studentGrid: { display:'grid', gridTemplateColumns:'repeat(auto-fill, minmax(240px, 1fr))', gap:16 },
  studentCard: { cursor:'pointer', transition:'all 0.2s', padding:'18px' },
  studentHeader: { display:'flex', justifyContent:'space-between', alignItems:'center' },
  studentName: { fontWeight:900, fontSize:16 },
  classBadge: { background:'var(--primary-pale)', color:'var(--primary)', borderRadius:20, padding:'2px 8px', fontSize:12, fontWeight:700 },
  sessionDots: { display:'flex', flexWrap:'wrap', gap:4, marginTop:8 },
  dot: { width:14, height:14, borderRadius:4, display:'inline-block' },
  modalOverlay: { position:'fixed', inset:0, background:'rgba(0,0,0,0.4)', zIndex:999, display:'flex', alignItems:'center', justifyContent:'center', padding:20 },
  modal: { background:'white', borderRadius:20, padding:'28px', maxWidth:600, width:'100%', maxHeight:'80vh', display:'flex', flexDirection:'column' },
  modalHeader: { display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:16, gap:12 },
  detailTabRow: { display:'flex', gap:6, flexWrap:'wrap', marginBottom:14, paddingBottom:10, borderBottom:'1px solid var(--border)' },
  detailTab: { border:'1px solid var(--border)', background:'#F8FAFC', borderRadius:16, padding:'4px 10px', fontSize:12, fontWeight:700, cursor:'pointer', color:'var(--text-light)' },
  detailTabActive: { background:'var(--primary)', borderColor:'var(--primary)', color:'white' },
  detailSession: { borderLeft:'4px solid var(--primary)', paddingLeft:14, marginBottom:20 },
  detailSessionTitle: { fontWeight:900, fontSize:15, marginBottom:10, color:'var(--text)' },
  detailActCard: { background:'#F8FAFC', border:'1px solid var(--border)', borderRadius:10, padding:'10px 12px', marginBottom:8 },
  detailActTitle: { fontWeight:800, fontSize:13, color:'#2D3748', marginBottom:6 },
  detailActText: { fontSize:13, lineHeight:1.6, color:'#2D3142', whiteSpace:'pre-wrap', wordBreak:'break-word' },
  detailEmpty: { fontSize:12, color:'#A0AEC0', fontStyle:'italic' },
  detailPortfolio: { background:'#FFF9F0', border:'1px solid #FBD38D', borderRadius:8, padding:'10px 12px', marginTop:8 },
  exportSection: { background:'#F8FAFC', border:'1px solid var(--border)', borderRadius:14, padding:16 },
  exportTitle: { fontWeight:900, fontSize:15, color:'var(--text)' },
  formatOption: { flex:1, minWidth:200, display:'flex', alignItems:'center', gap:8, padding:'10px 12px', border:'2px solid var(--border)', borderRadius:10, background:'white', cursor:'pointer', fontSize:13, fontWeight:600 },
  formatActive: { borderColor:'var(--primary)', background:'#FFF5F0', color:'var(--primary)' },
  progressBox: { background:'#EDF5FF', border:'1px solid #7EB8F7', borderRadius:10, padding:12 },
}

function renderActivityPreview(act, content) {
  if (!content) return <div style={styles.detailEmpty}>(미작성)</div>

  switch (act.type) {
    case 'text_input':
      return content.text?.trim()
        ? <div style={styles.detailActText}>{content.text}</div>
        : <div style={styles.detailEmpty}>(미작성)</div>

    case 'quiz': {
      const ans = content.answers || {}
      if (!Object.keys(ans).length) return <div style={styles.detailEmpty}>(미작성)</div>
      return (
        <div style={{display:'flex', flexDirection:'column', gap:6, fontSize:12.5}}>
          {(act.questions || []).map((q, qi) => {
            const picked = ans[qi]
            const ok = picked === q.answer
            return (
              <div key={qi} style={{background:'white', border:'1px solid #E2E8F0', borderRadius:6, padding:'6px 8px'}}>
                <div style={{fontWeight:700}}>{qi + 1}. {q.question}</div>
                <div style={{marginTop:2, color: picked === undefined ? '#A0AEC0' : ok ? '#276749' : '#C53030'}}>
                  학생 답: {picked !== undefined ? q.options?.[picked] : '(미응답)'}{' '}
                  {picked !== undefined && (ok ? '⭕ 정답' : `❌ (정답: ${q.options?.[q.answer]})`)}
                </div>
              </div>
            )
          })}
        </div>
      )
    }

    case 'sketch':
      return content.dataUrl
        ? <img src={content.dataUrl} alt={act.title} style={{maxWidth:'100%', maxHeight:240, borderRadius:8, border:'1px solid #E2E8F0', background:'white'}} />
        : <div style={styles.detailEmpty}>(미작성)</div>

    case 'photo_upload':
      return content.imageUrl
        ? <img src={content.imageUrl} alt={act.title} style={{maxWidth:'100%', maxHeight:240, borderRadius:8, border:'1px solid #E2E8F0', background:'white'}} />
        : <div style={styles.detailEmpty}>(미작성)</div>

    case 'mindmap': {
      const branches = content.branches || {}
      const keys = Object.keys(branches)
      if (!keys.length) return <div style={styles.detailEmpty}>(미작성)</div>
      return (
        <div style={{fontSize:12.5}}>
          <div style={{marginBottom:4, fontWeight:700}}>중심 주제: {act.centerTopic}</div>
          {(act.branches || keys).map(b => {
            const val = branches[b]
            const text = Array.isArray(val) ? val.filter(Boolean).join(', ') : (val || '')
            return (
              <div key={b} style={{padding:'3px 0'}}>
                <strong>• {b}:</strong> {text || <span style={styles.detailEmpty}>(미작성)</span>}
              </div>
            )
          })}
        </div>
      )
    }

    case 'checklist': {
      const checked = content.checked || {}
      return (
        <ul style={{listStyle:'none', padding:0, margin:0, fontSize:12.5}}>
          {(act.items || []).map((item, idx) => (
            <li key={idx} style={{marginBottom:3, color: checked[idx] ? '#276749' : '#718096', fontWeight: checked[idx] ? 700 : 400}}>
              {checked[idx] ? '☑' : '☐'} {item}
            </li>
          ))}
        </ul>
      )
    }

    case 'simulator': {
      const lines = summarizeRuns(content)
      return (
        <div style={{fontSize:12.5, lineHeight:1.6}}>
          <div><strong>실험 기록 ({lines.length}번):</strong></div>
          {lines.length ? <ul style={{margin:'2px 0 6px 18px'}}>{lines.map((l, i) => <li key={i}>{l}</li>)}</ul> : <div style={styles.detailEmpty}>(실험 기록 없음)</div>}
          <div><strong>관찰 일지:</strong> {content.observation?.trim() || <span style={styles.detailEmpty}>(미작성)</span>}</div>
        </div>
      )
    }

    case 'voice':
      return (
        <div style={{fontSize:12.5, lineHeight:1.6}}>
          <div><strong>음성 텍스트:</strong> {content.transcript?.trim() || <span style={styles.detailEmpty}>(텍스트 없음)</span>}</div>
          {content.audioUrl && (
            <audio controls src={content.audioUrl} style={{width:'100%', maxWidth:380, height:36, marginTop:6}} />
          )}
        </div>
      )

    default:
      return <pre style={{fontSize:12, margin:0, whiteSpace:'pre-wrap'}}>{JSON.stringify(content, null, 2)}</pre>
  }
}


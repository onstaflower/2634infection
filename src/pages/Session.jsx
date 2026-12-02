import { useState, useEffect, useCallback } from 'react'
import { useParams, Link } from 'react-router-dom'
import { sessions, UNIT_INFO } from '../data/sessions'
import { saveSubmission, getStudentSubmissions, markSessionComplete, getSessionProgress } from '../lib/supabase'
import TextInput from '../components/activities/TextInput'
import Quiz from '../components/activities/Quiz'
import SketchPad from '../components/activities/SketchPad'
import VoiceRecorder from '../components/activities/VoiceRecorder'
import MindMap from '../components/activities/MindMap'
import Checklist from '../components/activities/Checklist'
import PhotoUpload from '../components/activities/PhotoUpload'
import HerdImmunitySim from '../components/activities/HerdImmunitySim'
import MaterialViewer from '../components/materials/MaterialViewer'
import Toast from '../components/layout/Toast'

export default function Session({ student }) {
  const { id } = useParams()
  const sessionNum = Number(id)
  const session = sessions.find(s => s.id === sessionNum)

  const [answers, setAnswers] = useState({})
  const [saving, setSaving] = useState({})
  const [toast, setToast] = useState(null)
  const [completed, setCompleted] = useState(false)
  const [activeTab, setActiveTab] = useState('learn') // 'learn' | 'do' | 'reflect'
  const [selectedChoice, setSelectedChoice] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [completing, setCompleting] = useState(false)

  const showToast = (msg, type='success') => { setToast({msg, type}); setTimeout(()=>setToast(null), 3000) }

  // 기존 답변 + 완료 여부 불러오기 (불러오기 전에는 활동 칸을 그리지 않아 빈칸 덮어쓰기 방지)
  useEffect(() => {
    if (!session) return
    let alive = true
    setLoaded(false); setLoadError(false); setAnswers({}); setCompleted(false); setSelectedChoice(0)
    Promise.all([getStudentSubmissions(student.id), getSessionProgress(student.id)]).then(([subs, prog]) => {
      if (!alive) return
      if (subs.error) { setLoadError(true); return }
      const loadedAnswers = {}
      ;(subs.data || []).filter(d => d.session_number === sessionNum).forEach(d => { loadedAnswers[d.activity_id] = d.content })
      setAnswers(loadedAnswers)
      setCompleted((prog.data || []).some(p => p.session_number === sessionNum))
      setLoaded(true)
    })
    return () => { alive = false }
  }, [student.id, sessionNum, session])

  const handleSave = useCallback(async (activityId, content) => {
    setSaving(p => ({ ...p, [activityId]: true }))
    const { error } = await saveSubmission({ studentId: student.id, sessionNumber: sessionNum, activityId, content })
    setSaving(p => ({ ...p, [activityId]: false }))
    if (error) showToast('저장 실패. 다시 시도해보세요.', 'error')
    else {
      setAnswers(p => ({ ...p, [activityId]: content }))
      showToast('💾 저장되었어요!')
    }
  }, [student.id, sessionNum])

  const handleComplete = async () => {
    // 포트폴리오 답변 저장
    const portfolioAnswer = answers['portfolio'] || {}
    setCompleting(true)
    if (portfolioAnswer.text) {
      const { error } = await saveSubmission({ studentId: student.id, sessionNumber: sessionNum, activityId: 'portfolio', content: portfolioAnswer })
      if (error) { setCompleting(false); showToast('정리 내용 저장 실패. 다시 눌러주세요.', 'error'); return }
    }
    const { error } = await markSessionComplete(student.id, sessionNum)
    setCompleting(false)
    if (error) { showToast('완료 저장 실패. 인터넷 연결을 확인하고 다시 눌러주세요.', 'error'); return }
    setCompleted(true)
    showToast('🎉 차시를 완료했어요!', 'success')
  }

  if (!session) return <div style={{textAlign:'center', padding:48}}><p>차시를 찾을 수 없어요.</p><Link to="/home">홈으로</Link></div>

  const renderActivity = (act) => {
    const saved = answers[act.id]
    const isSaving = saving[act.id]
    const props = { activity: act, saved, isSaving, onSave: (content) => handleSave(act.id, content), student }

    switch (act.type) {
      case 'text_input':   return <TextInput {...props} />
      case 'quiz':         return <Quiz {...props} />
      case 'sketch':       return <SketchPad {...props} />
      case 'voice':        return <VoiceRecorder {...props} />
      case 'mindmap':      return <MindMap {...props} />
      case 'checklist':    return <Checklist {...props} />
      case 'photo_upload': return <PhotoUpload {...props} />
      case 'simulator':    return <HerdImmunitySim {...props} />
      default:             return null
    }
  }

  return (
    <div style={styles.wrap}>
      {/* 상단 네비 */}
      <header style={styles.nav}>
        <Link to="/home" className="btn btn-ghost btn-sm">← 차시 목록</Link>
        <div style={styles.navCenter}>
          <span style={{fontSize:20}}>{session.emoji}</span>
          <span style={{fontWeight:900, fontSize:16}}>{session.id}차시 — {session.title}</span>
          <span style={{...styles.phaseBadge, background:`${session.phaseColor}22`, color:session.phaseColor}}>{session.phase}</span>
        </div>
        <Link to="/portfolio" className="btn btn-secondary btn-sm">📚 포트폴리오</Link>
      </header>

      <main style={styles.main}>
        {/* 탭 */}
        <div style={styles.tabs}>
          {[['learn','📖 탐구 자료'], ['do','✏️ 활동하기'], ['reflect','📝 오늘 정리']].map(([k,label])=>(
            <button key={k} onClick={()=>setActiveTab(k)} style={{...styles.tab, ...(activeTab===k ? styles.tabActive : {})}}>
              {label}
            </button>
          ))}
        </div>

        {/* 학습 목표 & 핵심 질문 */}
        {activeTab === 'learn' && (
          <div>
            <div className="card" style={{marginBottom:20, background:'linear-gradient(135deg, #FFF3EC, #FFF9F5)'}}>
              <div style={styles.goalRow}>
                <span style={styles.goalIcon}>🎯</span>
                <div>
                  <div style={styles.goalLabel}>오늘의 학습 목표</div>
                  <div style={styles.goalText}>{session.learningGoal}</div>
                </div>
              </div>
              <div style={styles.goalRow}>
                <span style={styles.goalIcon}>🔍</span>
                <div>
                  <div style={styles.goalLabel}>탐구 질문</div>
                  <div style={styles.goalText}>{session.coreQuestion}</div>
                </div>
              </div>
            </div>

            {/* 학습 자료 (PDF, 이미지 또는 팩트 카드) */}
            {session.materials.map((mat, i) => {
              if (mat.type === 'pdf' || mat.type === 'image') {
                return <MaterialViewer key={i} material={mat} />
              }

              return (
                <div className="card" key={i} style={{marginBottom:16}}>
                  <div style={styles.matHeader}>
                    <span style={{fontSize:28}}>{mat.emoji || '💡'}</span>
                    <span style={styles.matTitle}>{mat.title}</span>
                  </div>
                  <div style={styles.matContent}>
                    {mat.content?.split('\n').map((line, li) => (
                      <p key={li} style={{marginBottom: line === '' ? 8 : 4, color: line.startsWith('•') || line.match(/^[🌟📌💡❌✅🔵🟡📏⏱️🐀😰📛🌍👶👾🧫🏰💉]/) ? 'var(--text)' : 'inherit'}}>
                        {line}
                      </p>
                    ))}
                  </div>
                </div>
              )
            })}

            <button className="btn btn-primary" style={{width:'100%', justifyContent:'center', marginTop:8}} onClick={()=>setActiveTab('do')}>
              활동 시작하기 →
            </button>
          </div>
        )}

        {/* 활동 */}
        {activeTab !== 'learn' && !loaded && (
          <div className="card" style={{textAlign:'center', padding:32, color:'var(--text-light)'}}>
            {loadError ? (
              <>⚠️ 저장된 내용을 불러오지 못했어요. <button className="btn btn-secondary btn-sm" onClick={() => window.location.reload()}>다시 불러오기</button></>
            ) : '⏳ 내가 저장한 내용을 불러오는 중...'}
          </div>
        )}

        {activeTab === 'do' && loaded && (
          <div style={{display:'flex', flexDirection:'column', gap:20}}>
            {session.choiceActivity && session.choiceOptions && (
              <div className="card" style={{background:'linear-gradient(135deg, #EDF5FF, #F5F9FF)', border:'2px solid #7EB8F7'}}>
                <div style={{fontWeight:800, fontSize:15, marginBottom:12, color:'var(--text)'}}>
                  {session.choiceLabel || '활동을 선택하세요!'}
                </div>
                <div style={{display:'flex', gap:10, flexWrap:'wrap'}}>
                  {session.choiceOptions.map((opt, idx) => (
                    <button
                      key={idx}
                      onClick={() => setSelectedChoice(idx)}
                      className={selectedChoice === idx ? 'btn btn-primary' : 'btn btn-secondary'}
                      style={{flex:1, minWidth:160, justifyContent:'center'}}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {session.activities
              .filter(act => !session.choiceActivity || act.choiceIndex === undefined || act.choiceIndex === selectedChoice)
              .map((act) => (
              <div className="card" key={act.id}>
                <div style={styles.actHeader}>
                  <h3 style={styles.actTitle}>{act.title}</h3>
                  {saving[act.id] && <span style={styles.savingBadge}>저장 중...</span>}
                  {!saving[act.id] && answers[act.id] && <span style={styles.savedBadge}>✅ 저장됨</span>}
                </div>
                <p style={styles.actInstruction}>{act.instruction}</p>
                {renderActivity(act)}
              </div>
            ))}

            <button className="btn btn-primary" style={{width:'100%', justifyContent:'center'}} onClick={()=>setActiveTab('reflect')}>
              오늘 정리하기 →
            </button>
          </div>
        )}

        {/* 성찰 / 포트폴리오 */}
        {activeTab === 'reflect' && loaded && (
          <div>
            <div className="card" style={{marginBottom:20}}>
              <h3 className="section-title">📝 오늘 배운 것 정리 (포트폴리오)</h3>
              <p style={{color:'var(--text-light)', fontSize:14, marginBottom:16}}>{session.portfolioPrompt}</p>
              <textarea
                className="input"
                rows={6}
                placeholder="오늘 탐구한 내용을 자유롭게 정리해보세요..."
                value={answers['portfolio']?.text || ''}
                onChange={e => setAnswers(p => ({...p, portfolio:{text:e.target.value}}))}
              />
              <button
                className="btn btn-secondary"
                style={{marginTop:12}}
                onClick={() => handleSave('portfolio', {text: answers['portfolio']?.text || ''})}
                disabled={saving['portfolio']}
              >
                💾 정리 저장
              </button>
            </div>

            {!completed ? (
              <button className="btn btn-primary btn-lg" style={{width:'100%', justifyContent:'center'}} onClick={handleComplete} disabled={completing}>
                {completing ? '저장 중...' : `🎉 ${session.id}차시 완료!`}
              </button>
            ) : (
              <div style={styles.completedBox}>
                <div style={{fontSize:48, marginBottom:12}}>🎉</div>
                <div style={{fontWeight:900, fontSize:20, color:'var(--secondary)', marginBottom:8}}>{session.id}차시 완료!</div>
                <div style={{color:'var(--text-light)', marginBottom:20}}>수고했어요! 다음 차시로 이동할까요?</div>
                {session.id < UNIT_INFO.totalSessions && (
                  <Link to={`/session/${session.id + 1}`} className="btn btn-primary">
                    {session.id + 1}차시 이동 →
                  </Link>
                )}
                {session.id === UNIT_INFO.totalSessions && (
                  <Link to="/portfolio" className="btn btn-secondary">
                    📚 나의 포트폴리오 보기
                  </Link>
                )}
              </div>
            )}
          </div>
        )}
      </main>

      {toast && <Toast msg={toast.msg} type={toast.type} />}
    </div>
  )
}

const styles = {
  wrap: { minHeight:'100vh', display:'flex', flexDirection:'column' },
  nav: { background:'white', borderBottom:'1px solid var(--border)', padding:'12px 24px', display:'flex', alignItems:'center', justifyContent:'space-between', gap:16, flexWrap:'wrap', position:'sticky', top:0, zIndex:100 },
  navCenter: { display:'flex', alignItems:'center', gap:8, flex:1, justifyContent:'center', flexWrap:'wrap' },
  phaseBadge: { borderRadius:20, padding:'3px 10px', fontSize:12, fontWeight:700 },
  main: { flex:1, maxWidth:800, margin:'0 auto', padding:'28px 20px', width:'100%' },
  tabs: { display:'flex', gap:8, marginBottom:24, background:'white', borderRadius:12, padding:6, boxShadow:'0 2px 12px rgba(0,0,0,0.06)' },
  tab: { flex:1, padding:'10px 8px', border:'none', borderRadius:8, background:'transparent', cursor:'pointer', fontFamily:'var(--font)', fontWeight:700, fontSize:14, color:'var(--text-light)', transition:'all 0.2s' },
  tabActive: { background:'var(--primary)', color:'white' },
  goalRow: { display:'flex', alignItems:'flex-start', gap:12, marginBottom:16 },
  goalIcon: { fontSize:20, flexShrink:0 },
  goalLabel: { fontSize:11, fontWeight:700, color:'var(--text-light)', marginBottom:4, textTransform:'uppercase', letterSpacing:0.5 },
  goalText: { fontSize:15, fontWeight:600, color:'var(--text)', lineHeight:1.6 },
  matHeader: { display:'flex', alignItems:'center', gap:12, marginBottom:12 },
  matTitle: { fontSize:17, fontWeight:900, color:'var(--text)' },
  matContent: { fontSize:14, lineHeight:1.8, color:'var(--text)', whiteSpace:'pre-wrap' },
  actHeader: { display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:8 },
  actTitle: { fontSize:16, fontWeight:900, color:'var(--text)' },
  savingBadge: { fontSize:12, color:'var(--text-light)', fontWeight:600 },
  savedBadge: { fontSize:12, color:'var(--secondary)', fontWeight:700 },
  actInstruction: { fontSize:14, color:'var(--text-light)', marginBottom:16, lineHeight:1.6 },
  completedBox: { background:'linear-gradient(135deg,#EDFAF3,#FFF9EC)', borderRadius:20, padding:'32px 24px', textAlign:'center' },
}

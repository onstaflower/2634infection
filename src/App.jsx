import { Routes, Route, Navigate } from 'react-router-dom'
import { useState, useEffect } from 'react'
import Login from './pages/Login'
import Home from './pages/Home'
import Session from './pages/Session'
import Portfolio from './pages/Portfolio'
import Teacher from './pages/Teacher'
import { isSupabaseConfigured } from './lib/supabase'

export default function App() {
  if (!isSupabaseConfigured) {
    return (
      <div style={{ minHeight:'100vh', display:'flex', alignItems:'center', justifyContent:'center', padding:24, background:'#FFF8F4', fontFamily:'sans-serif' }}>
        <div style={{ maxWidth:480, background:'white', borderRadius:20, padding:32, boxShadow:'0 8px 32px rgba(0,0,0,0.08)', textAlign:'center' }}>
          <div style={{ fontSize:42, marginBottom:12 }}>⚙️</div>
          <h2 style={{ margin:'0 0 12px', fontSize:20, fontWeight:800, color:'#2D3142' }}>환경 변수 설정이 필요합니다</h2>
          <p style={{ margin:'0 0 12px', fontSize:14, lineHeight:1.6, color:'#555' }}>
            배포 환경에 Supabase 연결 정보(<code>VITE_SUPABASE_URL</code>, <code>VITE_SUPABASE_ANON_KEY</code>)가 설정되지 않았습니다.
          </p>
          <p style={{ margin:0, fontSize:13, lineHeight:1.6, color:'#777' }}>
            Cloudflare Pages 설정(Environment variables)에 환경 변수를 추가한 뒤 다시 배포해 주세요.
          </p>
        </div>
      </div>
    )
  }
  const [student, setStudent] = useState(null)

  useEffect(() => {
    const saved = sessionStorage.getItem('student')
    if (saved) {
      try { setStudent(JSON.parse(saved)) } catch {}
    }
  }, [])

  const login = (studentData) => {
    setStudent(studentData)
    sessionStorage.setItem('student', JSON.stringify(studentData))
  }

  const logout = () => {
    setStudent(null)
    sessionStorage.removeItem('student')
  }

  return (
    <Routes>
      <Route path="/" element={
        student ? <Navigate to="/home" replace /> : <Login onLogin={login} />
      } />
      <Route path="/home" element={
        student ? <Home student={student} onLogout={logout} /> : <Navigate to="/" replace />
      } />
      <Route path="/session/:id" element={
        student ? <Session student={student} /> : <Navigate to="/" replace />
      } />
      <Route path="/portfolio" element={
        student ? <Portfolio student={student} onLogout={logout} /> : <Navigate to="/" replace />
      } />
      <Route path="/teacher" element={<Teacher />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}


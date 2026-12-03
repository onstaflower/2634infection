import { Routes, Route, Navigate } from 'react-router-dom'
import { useState } from 'react'
import Login from './pages/Login'
import Home from './pages/Home'
import Session from './pages/Session'
import Portfolio from './pages/Portfolio'
import Teacher from './pages/Teacher'
import SimPage from './pages/SimPage'
import SimQr from './pages/SimQr'
import { loadStudentSession, clearStudentSession } from './lib/supabase'

export default function App() {
  // 새로고침해도 현재 차시 페이지에 머물도록 첫 렌더에서 바로 복원
  // (로그인 토큰은 lib/supabase.js 가 함께 저장·관리)
  const [student, setStudent] = useState(loadStudentSession)

  const login = (studentData) => setStudent(studentData)

  const logout = () => {
    clearStudentSession()
    setStudent(null)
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
      {/* 로그인 없이 누구나 쓰는 공개 시뮬레이터 */}
      <Route path="/sim" element={<SimPage />} />
      <Route path="/sim/qr" element={<SimQr />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}


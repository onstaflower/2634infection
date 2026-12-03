// 공개 시뮬레이터 페이지 (/sim) — 로그인 없이 바로 실험, 결과는 저장하지 않음
import { Link } from 'react-router-dom'
import SimLab from '../components/activities/SimLab'

export default function SimPage() {
  return (
    <div style={{ minHeight: '100vh' }}>
      <header style={styles.nav}>
        <span style={{ fontWeight: 900, fontSize: 16 }}>🦠 감염병 탐구 — 방역우산 실험실</span>
        <Link to="/" className="btn btn-ghost btn-sm">탐구 바인더 로그인 →</Link>
      </header>
      <main style={styles.main}>
        <SimLab />
        <p style={styles.note}>💡 이 페이지는 로그인 없이 누구나 실험할 수 있어요. 실험 결과는 저장되지 않으니, 비교표를 보고 활동지에 기록해 주세요.</p>
      </main>
    </div>
  )
}

const styles = {
  nav: { background: 'white', borderBottom: '1px solid var(--border)', padding: '10px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', position: 'sticky', top: 0, zIndex: 100 },
  main: { maxWidth: 860, margin: '0 auto', padding: '18px 16px 40px' },
  note: { marginTop: 16, fontSize: 13, color: 'var(--text-light)', textAlign: 'center', lineHeight: 1.6 },
}

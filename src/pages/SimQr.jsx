// 시뮬레이터 QR 코드 (/sim/qr) — 교사가 칠판·TV에 띄워 학생들이 아이패드로 찍어 접속
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import QRCode from 'qrcode'

export default function SimQr() {
  const simUrl = `${window.location.origin}/sim`
  const [src, setSrc] = useState('')
  useEffect(() => {
    QRCode.toDataURL(simUrl, { width: 720, margin: 2, color: { dark: '#2D3142', light: '#FFFFFF' } })
      .then(setSrc).catch(() => setSrc(''))
  }, [simUrl])
  return (
    <div style={styles.wrap}>
      <div style={styles.card}>
        <div style={{ fontSize: 40 }}>☂️</div>
        <h1 style={styles.title}>방역우산 실험실</h1>
        <p style={styles.sub}>아이패드 카메라로 찍으면 바로 실험할 수 있어요 (로그인 없음)</p>
        {src ? <img src={src} alt="시뮬레이터 접속 QR 코드" style={styles.qr} /> : <div style={{ ...styles.qr, display: 'grid', placeItems: 'center' }}>QR 만드는 중...</div>}
        <div style={styles.url}>{simUrl.replace(/^https?:\/\//, '')}</div>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 12 }} className="no-print">
          <button className="btn btn-secondary btn-sm" onClick={() => window.print()}>🖨️ 인쇄</button>
          <Link to="/sim" className="btn btn-ghost btn-sm">시뮬레이터 열기</Link>
        </div>
      </div>
    </div>
  )
}

const styles = {
  wrap: { minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 16, background: 'var(--bg, #FFF8F4)' },
  card: { background: 'white', borderRadius: 24, padding: '28px 24px', textAlign: 'center', boxShadow: '0 8px 40px rgba(0,0,0,0.08)', width: '100%', maxWidth: 560 },
  title: { fontSize: 30, fontWeight: 900, margin: '4px 0' },
  sub: { color: 'var(--text-light)', fontSize: 15, marginBottom: 14 },
  qr: { width: '100%', maxWidth: 420, aspectRatio: '1 / 1', margin: '0 auto', display: 'block' },
  url: { fontSize: 22, fontWeight: 900, letterSpacing: 0.3, marginTop: 10, wordBreak: 'break-all', color: 'var(--primary)' },
}

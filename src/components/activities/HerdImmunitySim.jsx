import { useState, useEffect, useRef } from 'react'

const TOTAL_PEOPLE = 60
const VULNERABLE_COUNT = 10 // 약자 (아기, 기저질환자 등 백신 못 맞는 사람 고정)

export default function HerdImmunitySim({ activity, saved, onSave }) {
  const [vaccineRate, setVaccineRate] = useState(saved?.vaccineRate || 70)
  const [running, setRunning] = useState(false)
  const [people, setPeople] = useState([])
  const [simResult, setSimResult] = useState(saved?.simResult || null)
  const [observation, setObservation] = useState(saved?.observation || '')
  const timerRef = useRef(null)

  // 사람 목록 초기화
  const resetPeople = (rate) => {
    const list = []
    const normalCount = TOTAL_PEOPLE - VULNERABLE_COUNT
    const vaccinatedCount = Math.round((normalCount * rate) / 100)

    // 1. 약자 10명 (index 0~9, 백신 불가)
    for (let i = 0; i < VULNERABLE_COUNT; i++) {
      list.push({
        id: i,
        type: 'vulnerable', // 👶 약자
        status: 'healthy',
        x: (i % 6) * 16 + 10 + Math.random() * 6,
        y: Math.floor(i / 6) * 20 + 25 + Math.random() * 6,
      })
    }

    // 2. 일반인 중 백신 접종자
    for (let i = 0; i < vaccinatedCount; i++) {
      list.push({
        id: VULNERABLE_COUNT + i,
        type: 'vaccinated', // 🛡️ 백신 접종자
        status: 'healthy',
        x: Math.random() * 84 + 8,
        y: Math.random() * 70 + 15,
      })
    }

    // 3. 일반인 중 미접종자
    const unvaccinatedCount = normalCount - vaccinatedCount
    for (let i = 0; i < unvaccinatedCount; i++) {
      list.push({
        id: VULNERABLE_COUNT + vaccinatedCount + i,
        type: 'unvaccinated', // 👤 미접종
        status: 'healthy',
        x: Math.random() * 84 + 8,
        y: Math.random() * 70 + 15,
      })
    }

    setPeople(list)
    setSimResult(null)
  }

  useEffect(() => {
    resetPeople(vaccineRate)
  }, [vaccineRate])

  // 시뮬레이션 시작
  const startSimulation = () => {
    if (running) return
    setRunning(true)
    setSimResult(null)

    // 1명 감염 시작 (미접종자 중 1명 선택)
    const current = people.map(p => ({ ...p, status: 'healthy' }))
    const targetCandidate = current.find(p => p.type === 'unvaccinated') || current[0]
    targetCandidate.status = 'infected'
    setPeople([...current])

    let step = 0
    const maxSteps = 12

    timerRef.current = setInterval(() => {
      step++
      setPeople(prev => {
        const next = prev.map(p => ({ ...p }))
        const infected = next.filter(p => p.status === 'infected')

        infected.forEach(inf => {
          // 주변 사람들에게 전파 시도
          next.forEach(target => {
            if (target.status === 'healthy') {
              const dx = inf.x - target.x
              const dy = inf.y - target.y
              const dist = Math.sqrt(dx * dx + dy * dy)

              // 전파 반경 내에 있을 때
              if (dist < 18) {
                if (target.type === 'vaccinated') {
                  // 백신 접종자는 90% 확률로 바이러스 차단!
                  if (Math.random() < 0.1) {
                    target.status = 'infected'
                  } else {
                    target.status = 'blocked' // 우산으로 막아냄!
                  }
                } else if (target.type === 'vulnerable') {
                  // 약자는 85% 확률로 감염
                  if (Math.random() < 0.85) {
                    target.status = 'infected'
                  }
                } else {
                  // 미접종자는 75% 확률로 감염
                  if (Math.random() < 0.75) {
                    target.status = 'infected'
                  }
                }
              }
            }
          })
        })

        return next
      })

      if (step >= maxSteps) {
        clearInterval(timerRef.current)
        setRunning(false)

        // 결과 산출
        setTimeout(() => {
          setPeople(finalPeople => {
            const vulnerableSafe = finalPeople.filter(p => p.type === 'vulnerable' && p.status !== 'infected').length
            const totalSafe = finalPeople.filter(p => p.status !== 'infected').length
            const totalInfected = finalPeople.filter(p => p.status === 'infected').length

            const res = {
              vaccineRate,
              vulnerableSafe,
              vulnerableTotal: VULNERABLE_COUNT,
              totalSafe,
              totalInfected,
              umbrellaSuccess: vaccineRate >= 75 && vulnerableSafe >= 8,
            }
            setSimResult(res)
            onSave({ vaccineRate, simResult: res, observation })
            return finalPeople
          })
        }, 300)
      }
    }, 350)
  }

  const handleSaveNote = () => {
    onSave({ vaccineRate, simResult, observation })
  }

  // 우산 크기 계산
  const umbrellaScale = Math.max(0.2, vaccineRate / 100)

  return (
    <div style={styles.container}>
      {/* 설명 안내 */}
      <div style={styles.introBox}>
        <div style={{ fontSize: 26, marginBottom: 4 }}>☂️ 백신 방역우산 실험실</div>
        <p style={{ fontSize: 14, color: 'var(--text)', lineHeight: 1.6 }}>
          백신은 나 혼자만 지키는 주사가 아니에요. 백신을 맞은 사람이 많아질수록 마을 전체에 거대한 <b>'방역 우산'</b>이 펼쳐집니다!
          아래 슬라이더를 움직여 접종률을 바꾸고, 바이러스를 투입해보세요!
        </p>
      </div>

      {/* 조작 컨트롤러 */}
      <div style={styles.controlBox}>
        <div style={styles.sliderHeader}>
          <span style={{ fontWeight: 800, fontSize: 16 }}>우리 마을 백신 접종률</span>
          <span style={{ fontSize: 22, fontWeight: 900, color: 'var(--primary)' }}>
            {vaccineRate}%
          </span>
        </div>
        <input
          type="range"
          min="0"
          max="100"
          step="5"
          value={vaccineRate}
          disabled={running}
          onChange={(e) => setVaccineRate(Number(e.target.value))}
          style={styles.slider}
        />
        <div style={styles.sliderLabels}>
          <span>0% (위험)</span>
          <span>50% (보통)</span>
          <span>75% (권장 집단면역)</span>
          <span>100% (완벽 방역)</span>
        </div>

        <div style={{ textAlign: 'center', marginTop: 14 }}>
          <button
            className="btn btn-primary btn-lg"
            onClick={startSimulation}
            disabled={running}
            style={{ minWidth: 220, justifyContent: 'center' }}
          >
            {running ? '🦠 바이러스 퍼지는 중...' : '🚀 바이러스 침입 시뮬레이션 시작!'}
          </button>
        </div>
      </div>

      {/* 시뮬레이션 무대 (마을) */}
      <div style={styles.stage}>
        {/* 방역 우산 그래픽 오버레이 */}
        <div
          style={{
            ...styles.umbrellaGraphic,
            transform: `scale(${umbrellaScale})`,
            opacity: 0.15 + (vaccineRate / 100) * 0.35,
          }}
        >
          ☂️
        </div>

        {/* 마을 주민들 */}
        {people.map((p) => {
          let emoji = '👤'
          let color = '#7A7A7A'
          let label = '미접종'

          if (p.type === 'vulnerable') {
            emoji = '👶'
            color = '#FF8C69'
            label = '약자(아기)'
          } else if (p.type === 'vaccinated') {
            emoji = '🛡️'
            color = '#7BC8A4'
            label = '접종자'
          }

          if (p.status === 'infected') {
            emoji = '🔴'
            color = '#FF4444'
          } else if (p.status === 'blocked') {
            emoji = '✨'
          }

          return (
            <div
              key={p.id}
              style={{
                ...styles.person,
                left: `${p.x}%`,
                top: `${p.y}%`,
                borderColor: color,
                backgroundColor: p.status === 'infected' ? '#FFE5E5' : 'white',
              }}
              title={`${label} (${p.status})`}
            >
              <span style={{ fontSize: 18 }}>{emoji}</span>
            </div>
          )
        })}

        {/* 범례 */}
        <div style={styles.legend}>
          <span style={styles.legendItem}>🛡️ 백신 접종자</span>
          <span style={styles.legendItem}>👶 약자 (아기·노약자)</span>
          <span style={styles.legendItem}>👤 미접종 일반인</span>
          <span style={styles.legendItem}>🔴 감염된 사람</span>
        </div>
      </div>

      {/* 시뮬레이션 결과창 */}
      {simResult && (
        <div
          style={{
            ...styles.resultCard,
            background: simResult.umbrellaSuccess ? '#EDFAF3' : '#FFF0EB',
            border: `2px solid ${simResult.umbrellaSuccess ? '#7BC8A4' : '#FF8C69'}`,
          }}
        >
          <div style={{ fontSize: 36, marginBottom: 8 }}>
            {simResult.umbrellaSuccess ? '🎉 튼튼한 방역우산 완성!' : '⚠️ 방역우산이 뚫렸어요!'}
          </div>
          <div style={{ fontSize: 18, fontWeight: 900, marginBottom: 12 }}>
            백신 접종률 {simResult.vaccineRate}% 일 때 결과
          </div>

          <div style={styles.resultGrid}>
            <div style={styles.resultStat}>
              <div style={{ fontSize: 13, color: 'var(--text-light)' }}>보호된 약자(아기/환자)</div>
              <div style={{ fontSize: 24, fontWeight: 900, color: simResult.vulnerableSafe >= 8 ? 'var(--secondary)' : 'var(--danger)' }}>
                {simResult.vulnerableSafe} / {simResult.vulnerableTotal}명
              </div>
            </div>
            <div style={styles.resultStat}>
              <div style={{ fontSize: 13, color: 'var(--text-light)' }}>전체 건강 지킨 이웃</div>
              <div style={{ fontSize: 24, fontWeight: 900, color: 'var(--primary)' }}>
                {simResult.totalSafe} / {TOTAL_PEOPLE}명
              </div>
            </div>
            <div style={styles.resultStat}>
              <div style={{ fontSize: 13, color: 'var(--text-light)' }}>바이러스 감염자</div>
              <div style={{ fontSize: 24, fontWeight: 900, color: 'var(--danger)' }}>
                {simResult.totalInfected}명
              </div>
            </div>
          </div>

          <p style={{ marginTop: 14, fontSize: 15, fontWeight: 700, lineHeight: 1.6, color: 'var(--text)' }}>
            {simResult.umbrellaSuccess
              ? '💡 접종률이 높아 방역 우산이 튼튼하게 펼쳐졌어요! 스스로 주사를 맞을 수 없는 어린 아기들과 약한 이웃들까지 안전하게 보호받았습니다.'
              : '💡 접종률이 낮으면 바이러스가 빈틈으로 번져, 스스로를 지킬 수 없는 어린 아기들과 약한 이웃들이 가장 먼저 위험해집니다.'}
          </p>
        </div>
      )}

      {/* 탐구 관찰 기록 */}
      <div style={styles.recordBox}>
        <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 8 }}>
          📝 나의 실험 관찰 일지
        </div>
        <p style={{ fontSize: 13, color: 'var(--text-light)', marginBottom: 10 }}>
          접종률을 30%, 70%, 90%로 바꿔가며 실험해보세요. 백신을 맞은 사람이 많아질수록 '약자(아기)'들에게 어떤 일이 일어났나요?
        </p>
        <textarea
          className="input"
          rows={4}
          placeholder="예: 접종률이 90%일 때는 방역 우산이 크게 펼쳐져서 아기들이 모두 안전했어요. 백신은 나뿐만 아니라 약한 사람들을 지켜주는 우산 같아요..."
          value={observation}
          onChange={(e) => setObservation(e.target.value)}
        />
        <button
          className="btn btn-secondary btn-sm"
          onClick={handleSaveNote}
          style={{ marginTop: 8 }}
        >
          💾 관찰 결과 저장
        </button>
      </div>
    </div>
  )
}

const styles = {
  container: {
    display: 'flex',
    flexDirection: 'column',
    gap: 16,
  },
  introBox: {
    background: 'linear-gradient(135deg, #FFF0EB, #EDFAF3)',
    borderRadius: 14,
    padding: '16px 20px',
    border: '1px solid rgba(255, 140, 105, 0.2)',
  },
  controlBox: {
    background: 'white',
    borderRadius: 14,
    padding: '18px 20px',
    boxShadow: '0 2px 12px rgba(0,0,0,0.05)',
  },
  sliderHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  slider: {
    width: '100%',
    accentColor: 'var(--primary)',
    cursor: 'pointer',
    height: 8,
  },
  sliderLabels: {
    display: 'flex',
    justifyContent: 'space-between',
    fontSize: 12,
    color: 'var(--text-light)',
    marginTop: 6,
  },
  stage: {
    position: 'relative',
    height: 380,
    background: '#FAF8F5',
    borderRadius: 16,
    border: '2px solid var(--border)',
    overflow: 'hidden',
  },
  umbrellaGraphic: {
    position: 'absolute',
    top: '30%',
    left: '42%',
    fontSize: 160,
    pointerEvents: 'none',
    transition: 'all 0.4s ease',
    userSelect: 'none',
  },
  person: {
    position: 'absolute',
    width: 32,
    height: 32,
    borderRadius: '50%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    border: '2px solid',
    boxShadow: '0 2px 6px rgba(0,0,0,0.08)',
    transition: 'all 0.3s ease',
    transform: 'translate(-50%, -50%)',
    cursor: 'default',
  },
  legend: {
    position: 'absolute',
    bottom: 10,
    left: 12,
    right: 12,
    display: 'flex',
    justifyContent: 'center',
    gap: 14,
    flexWrap: 'wrap',
    background: 'rgba(255, 255, 255, 0.92)',
    padding: '6px 12px',
    borderRadius: 20,
    fontSize: 12,
    fontWeight: 700,
  },
  legendItem: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 4,
  },
  resultCard: {
    borderRadius: 14,
    padding: '20px 24px',
    textAlign: 'center',
  },
  resultGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
    gap: 12,
    marginTop: 12,
  },
  resultStat: {
    background: 'white',
    borderRadius: 10,
    padding: '12px 10px',
  },
  recordBox: {
    background: 'white',
    borderRadius: 14,
    padding: '18px 20px',
    boxShadow: '0 2px 12px rgba(0,0,0,0.05)',
  },
}

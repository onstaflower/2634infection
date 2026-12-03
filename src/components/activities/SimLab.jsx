// ================================================================
// ☂️ 방역우산 실험실 — 공개(/sim)와 5차시 활동이 함께 쓰는 시뮬레이터 화면
// onSave 가 있으면(로그인 학생) 실험 기록·관찰 일지를 저장하고,
// 없으면(공개 페이지) 화면 안에서만 실험합니다.
// ================================================================
import { useState, useEffect, useRef, useCallback } from 'react'
import {
  createSim, step, stats, contactRadius, herdThreshold,
  DISEASES, MEASURES, WORLD_W, WORLD_H, POPULATION, BABIES, TICKS_PER_DAY,
} from '../../lib/epidemic'

const MAX_RUNS = 12
const COLORS = {
  healthy: '#A9B4C2',
  vaccinated: '#6DBE96',
  baby: '#F6B38E',
  sick: '#E07A6F',
  recovered: '#B9A7DE',
  ground: '#FBF8F3',
  grid: '#EFE9E0',
}
const SPEEDS = [{ v: 0.5, label: '🐢 천천히' }, { v: 1, label: '보통' }, { v: 2, label: '🐇 빠르게' }]

export default function SimLab({ saved, onSave, isSaving }) {
  const [challenge, setChallenge] = useState(false)
  const [vaccineRate, setVaccineRate] = useState(saved?.vaccineRate ?? 30)
  const [disease, setDisease] = useState('covid')
  const [measures, setMeasures] = useState({ mask: false, wash: false, distance: false, rest: false })
  const [speed, setSpeed] = useState(1)
  const [phase, setPhase] = useState('ready') // ready | running | paused | done
  const [live, setLive] = useState(null)
  const [history, setHistory] = useState([])
  const [runs, setRuns] = useState(() => (Array.isArray(saved?.runs) ? saved.runs : []))
  const [observation, setObservation] = useState(saved?.observation || '')
  const [showHelp, setShowHelp] = useState(true)

  const canvasRef = useRef(null)
  const wrapRef = useRef(null)
  const simRef = useRef(null)
  const rafRef = useRef(0)
  const accRef = useRef(0)
  const phaseRef = useRef('ready')
  const speedRef = useRef(1)
  const runsRef = useRef(runs)
  const obsRef = useRef(observation)
  runsRef.current = runs
  obsRef.current = observation
  speedRef.current = speed

  const activeDisease = challenge ? disease : 'covid'
  const activeMeasures = challenge ? measures : { mask: false, wash: false, distance: false, rest: false }

  // ── 그리기 ──────────────────────────────────────────────────────
  const draw = useCallback(() => {
    const canvas = canvasRef.current
    const sim = simRef.current
    if (!canvas || !sim) return
    const ctx = canvas.getContext('2d')
    const dpr = window.devicePixelRatio || 1
    const cssW = canvas.clientWidth
    const cssH = canvas.clientHeight
    if (canvas.width !== Math.round(cssW * dpr)) { canvas.width = Math.round(cssW * dpr); canvas.height = Math.round(cssH * dpr) }
    const k = (cssW / WORLD_W) * dpr
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.fillStyle = COLORS.ground
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    // 바닥 격자 (마을 길)
    ctx.strokeStyle = COLORS.grid
    ctx.lineWidth = 1 * dpr
    for (let gx = 12.5; gx < WORLD_W; gx += 12.5) { ctx.beginPath(); ctx.moveTo(gx * k, 0); ctx.lineTo(gx * k, canvas.height); ctx.stroke() }
    for (let gy = 12.5; gy < WORLD_H; gy += 12.5) { ctx.beginPath(); ctx.moveTo(0, gy * k); ctx.lineTo(canvas.width, gy * k); ctx.stroke() }

    const rad = contactRadius(sim)
    // 아픈 사람 주변 '옮을 수 있는 거리' 표시
    ctx.fillStyle = 'rgba(224,122,111,0.10)'
    for (const p of sim.people) {
      if (p.status !== 'infected') continue
      ctx.beginPath(); ctx.arc(p.x * k, p.y * k, rad * k, 0, Math.PI * 2); ctx.fill()
    }
    const r = 1.45 * k
    for (const p of sim.people) {
      let fill = p.vaccinated ? COLORS.vaccinated : COLORS.healthy
      if (p.baby) fill = COLORS.baby
      if (p.status === 'infected') fill = COLORS.sick
      if (p.status === 'recovered') fill = COLORS.recovered
      ctx.beginPath(); ctx.arc(p.x * k, p.y * k, p.baby ? r * 1.35 : r, 0, Math.PI * 2)
      ctx.fillStyle = fill; ctx.fill()
      if (p.vaccinated && p.status === 'healthy') {
        ctx.lineWidth = 0.35 * k; ctx.strokeStyle = '#FFFFFF'; ctx.stroke()
      }
      if (p.baby) {
        ctx.lineWidth = 0.4 * k
        ctx.strokeStyle = p.status === 'infected' ? '#C0504A' : '#E38B5C'
        ctx.stroke()
        ctx.font = `${Math.round(2.4 * k)}px sans-serif`
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
        ctx.fillText('👶', p.x * k, p.y * k + 0.1 * k)
      }
    }
  }, [])

  // ── 준비 상태: 설정이 바뀌면 새 마을 ─────────────────────────────
  const prepare = useCallback(() => {
    cancelAnimationFrame(rafRef.current)
    simRef.current = createSim({ vaccineRate, disease: activeDisease, measures: activeMeasures })
    setLive(stats(simRef.current))
    setHistory([...simRef.current.history])
    phaseRef.current = 'ready'
    setPhase('ready')
    draw()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vaccineRate, activeDisease, JSON.stringify(activeMeasures), draw])

  useEffect(() => { if (phaseRef.current === 'ready' || phaseRef.current === 'done') prepare() }, [prepare])

  // 화면 크기 바뀌면 다시 그리기
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') { window.addEventListener('resize', draw); return () => window.removeEventListener('resize', draw) }
    const ro = new ResizeObserver(() => draw())
    if (wrapRef.current) ro.observe(wrapRef.current)
    return () => ro.disconnect()
  }, [draw])

  useEffect(() => () => cancelAnimationFrame(rafRef.current), [])

  // ── 실행 루프 ───────────────────────────────────────────────────
  const finish = useCallback(() => {
    const sim = simRef.current
    const s = stats(sim)
    const record = {
      at: Date.now(),
      disease: sim.disease,
      vaccineRate: sim.vaccineRate,
      measures: Object.keys(sim.measures).filter(k => sim.measures[k]),
      everInfected: s.everInfected,
      babiesSafe: s.babiesSafe,
      babies: s.babies,
      peak: s.peak,
      days: s.day,
      history: [...sim.history],
    }
    const nextRuns = [...runsRef.current, record].slice(-MAX_RUNS)
    setRuns(nextRuns)
    phaseRef.current = 'done'
    setPhase('done')
    if (onSave) onSave(buildSave(nextRuns, obsRef.current))
  }, [onSave])

  const loop = useCallback(() => {
    const sim = simRef.current
    if (!sim || phaseRef.current !== 'running') return
    accRef.current += speedRef.current
    let changed = false
    while (accRef.current >= 1 && !sim.done) {
      step(sim); accRef.current -= 1; changed = true
    }
    draw()
    if (changed && sim.tick % 3 === 0) { setLive(stats(sim)); setHistory([...sim.history]) }
    if (sim.done) { setLive(stats(sim)); setHistory([...sim.history]); finish(); return }
    rafRef.current = requestAnimationFrame(loop)
  }, [draw, finish])

  const start = () => {
    if (phase === 'done') prepare()
    accRef.current = 0
    phaseRef.current = 'running'
    setPhase('running')
    setShowHelp(false)
    rafRef.current = requestAnimationFrame(loop)
  }
  const pause = () => { phaseRef.current = 'paused'; setPhase('paused'); cancelAnimationFrame(rafRef.current) }
  const resume = () => { phaseRef.current = 'running'; setPhase('running'); rafRef.current = requestAnimationFrame(loop) }

  const locked = phase === 'running' || phase === 'paused'
  const threshold = herdThreshold(activeDisease)
  const immunity = live?.immunity ?? 0
  const lastRun = phase === 'done' ? runs[runs.length - 1] : null
  const prevRun = runs.length >= 2 ? runs[runs.length - 2] : null

  return (
    <div style={st.container}>
      {/* 안내 */}
      <div style={st.introBox}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ fontSize: 20, fontWeight: 900 }}>☂️ 방역우산 실험실</div>
          <button className="btn btn-ghost btn-sm" onClick={() => setShowHelp(v => !v)}>{showHelp ? '설명 접기' : '❓ 실험 방법'}</button>
        </div>
        {showHelp && (
          <ol style={st.helpList}>
            <li>마을에는 <b>100명</b>이 살아요. 그중 <b>👶 아기 {BABIES}명</b>은 아직 백신을 맞을 수 없어요.</li>
            <li><b>백신 접종률</b>을 정하고 <b>▶ 실험 시작</b>을 누르면, 밖에서 병을 가지고 온 3명이 마을을 돌아다녀요.</li>
            <li>아픈 사람 가까이 스치면 병이 옮을 수 있어요. 아픈 사람은 며칠 뒤 회복해요.</li>
            <li>접종률을 바꿔 가며 여러 번 실험하고, 아래 <b>비교표</b>로 아기들이 얼마나 안전했는지 비교해 보세요!</li>
          </ol>
        )}
      </div>

      {/* 조절판 */}
      <div style={st.panel}>
        <div style={st.rowBetween}>
          <span style={{ fontWeight: 800, fontSize: 16 }}>💉 백신 접종률</span>
          <span style={{ fontSize: 26, fontWeight: 900, color: 'var(--primary)' }}>{vaccineRate}%</span>
        </div>
        <input type="range" min="0" max="100" step="10" value={vaccineRate} disabled={locked}
          onChange={e => setVaccineRate(Number(e.target.value))} style={st.slider} aria-label="백신 접종률" />
        <div style={st.sliderLabels}><span>0%</span><span>50%</span><span>100%</span></div>

        <label style={st.challengeToggle}>
          <input type="checkbox" checked={challenge} disabled={locked} onChange={e => setChallenge(e.target.checked)} />
          <span>🚀 도전 모드 <span style={{ fontWeight: 500, color: 'var(--text-light)' }}>(병 종류·예방수칙 바꾸기)</span></span>
        </label>

        {challenge && (
          <div style={st.challengeBox}>
            <div style={st.subTitle}>🦠 어떤 병으로 실험할까요?</div>
            <div style={st.chipRow}>
              {Object.values(DISEASES).map(d => (
                <button key={d.key} disabled={locked} onClick={() => setDisease(d.key)}
                  className={disease === d.key ? 'btn btn-primary btn-sm' : 'btn btn-ghost btn-sm'} style={st.chip}>
                  {d.emoji} {d.name}
                </button>
              ))}
            </div>
            <p style={st.diseaseNote}>
              {DISEASES[disease].emoji} <b>{DISEASES[disease].name}</b>: 아픈 사람 1명이 평균 <b>{DISEASES[disease].r0Label}</b>에게 옮겨요. {DISEASES[disease].note}
            </p>

            <div style={{ ...st.subTitle, marginTop: 14 }}>🛡️ 예방수칙 켜기</div>
            <div style={st.measureGrid}>
              {Object.values(MEASURES).map(m => (
                <label key={m.key} style={{ ...st.measure, ...(measures[m.key] ? st.measureOn : {}) }}>
                  <input type="checkbox" checked={measures[m.key]} disabled={locked}
                    onChange={e => setMeasures(prev => ({ ...prev, [m.key]: e.target.checked }))} />
                  <span style={{ fontSize: 20 }}>{m.emoji}</span>
                  <span><b>{m.label}</b><br /><span style={{ fontSize: 12, color: 'var(--text-light)' }}>{m.desc}</span></span>
                </label>
              ))}
            </div>
          </div>
        )}

        {/* 방역우산 튼튼함 */}
        <div style={{ marginTop: 16 }}>
          <div style={st.rowBetween}>
            <span style={{ fontWeight: 800, fontSize: 14 }}>☂️ 방역우산 튼튼함 (면역이 생긴 사람)</span>
            <span style={{ fontWeight: 900 }}>{Math.round(immunity * 100)}명 / {POPULATION}명</span>
          </div>
          <div style={st.meter}>
            <div style={{ ...st.meterFill, width: `${immunity * 100}%`, background: immunity >= threshold ? COLORS.vaccinated : '#9CCFB5' }} />
            <div style={{ ...st.meterMark, left: `${threshold * 100}%` }} />
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-light)', marginTop: 4 }}>
            ▲ 표시: {DISEASES[activeDisease].obj} 막으려면 대략 <b>{Math.round(threshold * 100)}명</b> 이상이 면역이 있어야 해요.
            {' '}(백신을 맞아도 아주 가끔은 면역이 안 생길 수 있어요.)
          </div>
        </div>

        <div style={st.buttonRow}>
          {(phase === 'ready' || phase === 'done') && (
            <button className="btn btn-primary btn-lg" onClick={start} style={st.bigBtn}>
              {phase === 'done' ? '🔁 다시 실험하기' : '▶ 실험 시작'}
            </button>
          )}
          {phase === 'running' && <button className="btn btn-secondary btn-lg" onClick={pause} style={st.bigBtn}>⏸ 잠깐 멈춤</button>}
          {phase === 'paused' && (
            <>
              <button className="btn btn-primary btn-lg" onClick={resume} style={st.bigBtn}>▶ 계속</button>
              <button className="btn btn-ghost btn-lg" onClick={prepare}>처음으로</button>
            </>
          )}
          <div style={st.speedRow}>
            {SPEEDS.map(s => (
              <button key={s.v} onClick={() => setSpeed(s.v)} className={speed === s.v ? 'btn btn-primary btn-sm' : 'btn btn-ghost btn-sm'}>{s.label}</button>
            ))}
          </div>
        </div>
      </div>

      {/* 마을 */}
      <div ref={wrapRef} style={st.stageWrap}>
        <canvas ref={canvasRef} style={st.canvas} aria-label="마을 시뮬레이션 화면" />
        {live && (
          <div style={st.hud}>
            <span>📅 {live.day}일째</span>
            <span style={{ color: COLORS.sick }}>● 지금 아픈 사람 {live.sick}명</span>
            <span>👶 무사한 아기 {live.babiesSafe}/{BABIES}</span>
          </div>
        )}
      </div>
      <div style={st.legend}>
        <Legend color={COLORS.healthy} label="백신 안 맞음" />
        <Legend color={COLORS.vaccinated} label="백신 맞음" />
        <Legend color={COLORS.baby} label="아기 (백신 못 맞음)" />
        <Legend color={COLORS.sick} label="아픈 사람 (분홍 원 = 옮을 수 있는 거리)" />
        <Legend color={COLORS.recovered} label="회복한 사람" />
      </div>

      {/* 시간 그래프 */}
      <div style={st.panel}>
        <div style={{ fontWeight: 800, marginBottom: 6 }}>📈 날마다 아픈 사람 수</div>
        <TimeChart current={history} previous={phase === 'done' ? prevRun?.history : runs[runs.length - 1]?.history} />
        <div style={{ fontSize: 12, color: 'var(--text-light)', marginTop: 4 }}>
          <span style={{ color: COLORS.sick, fontWeight: 800 }}>━</span> 이번 실험
          {runs.length > 0 && <> &nbsp; <span style={{ color: '#B8B8B8', fontWeight: 800 }}>━</span> 바로 전 실험</>}
        </div>
      </div>

      {/* 관찰 결과 */}
      {lastRun && <Observation run={lastRun} prev={prevRun} />}

      {/* 비교표 */}
      {runs.length > 0 && (
        <div style={st.panel}>
          <div style={st.rowBetween}>
            <div style={{ fontWeight: 800 }}>📊 나의 실험 비교표 ({runs.length}번)</div>
            {!locked && <button className="btn btn-ghost btn-sm" onClick={() => {
              if (!window.confirm('비교표를 모두 지울까요?')) return
              setRuns([]); if (onSave) onSave(buildSave([], obsRef.current))
            }}>지우기</button>}
          </div>
          <RunsTable runs={runs} />
        </div>
      )}

      {/* 관찰 일지 (로그인 학생만 저장) */}
      {onSave && (
        <div style={st.panel}>
          <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 6 }}>📝 나의 실험 관찰 일지</div>
          <p style={{ fontSize: 13, color: 'var(--text-light)', marginBottom: 10 }}>
            접종률을 0%, 50%, 90%로 바꿔 가며 실험해 보세요. 백신을 맞은 사람이 많아질수록 👶 아기들에게 어떤 일이 일어났나요?
          </p>
          <textarea className="input" rows={4} value={observation} onChange={e => setObservation(e.target.value)}
            placeholder="예: 접종률이 0%일 때는 아기가 4명 중 1명만 무사했는데, 90%일 때는..." />
          <button className="btn btn-secondary btn-sm" style={{ marginTop: 8 }} disabled={isSaving}
            onClick={() => onSave(buildSave(runsRef.current, observation))}>
            {isSaving ? '저장 중...' : '💾 관찰 일지 저장'}
          </button>
        </div>
      )}

      <p style={st.disclaimer}>
        ※ 이 실험은 원리를 이해하기 위한 <b>모형</b>이에요. 실제 숫자와는 다를 수 있어요.
        병별 전파력은 연구에서 보고된 대략값입니다 (
        <a href="https://pubmed.ncbi.nlm.nih.gov/28757186/" target="_blank" rel="noreferrer">홍역</a>,{' '}
        <a href="https://plus.maths.org/r-and-herd-immunity" target="_blank" rel="noreferrer">독감·코로나19</a>).
      </p>
    </div>
  )
}

function buildSave(runs, observation) {
  const last = runs[runs.length - 1]
  return {
    runs,
    observation,
    // 예전 형식 호환 (교사 화면·내보내기)
    vaccineRate: last?.vaccineRate ?? null,
    simResult: last ? {
      vaccineRate: last.vaccineRate,
      vulnerableSafe: last.babiesSafe,
      vulnerableTotal: last.babies,
      totalSafe: POPULATION - last.everInfected,
      totalInfected: last.everInfected,
    } : null,
  }
}

function Legend({ color, label }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <span style={{ width: 12, height: 12, borderRadius: '50%', background: color, display: 'inline-block', border: '1px solid rgba(0,0,0,0.08)' }} />
      {label}
    </span>
  )
}

function TimeChart({ current = [], previous }) {
  const W = 320, H = 110, pad = 18
  const series = [previous || [], current]
  const maxDay = Math.max(20, ...series.map(s => s.length - 1))
  const maxY = Math.max(10, ...series.flat())
  const path = (s) => s.map((v, i) => `${i ? 'L' : 'M'}${(pad + (i / maxDay) * (W - pad - 6)).toFixed(1)},${(H - pad - (v / maxY) * (H - pad - 8)).toFixed(1)}`).join(' ')
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label="날마다 아픈 사람 수 그래프">
      <line x1={pad} y1={H - pad} x2={W - 4} y2={H - pad} stroke="#DDD" />
      <line x1={pad} y1={6} x2={pad} y2={H - pad} stroke="#DDD" />
      <text x={pad - 4} y={12} fontSize="9" textAnchor="end" fill="#999">{maxY}</text>
      <text x={pad - 4} y={H - pad} fontSize="9" textAnchor="end" fill="#999">0</text>
      <text x={W - 4} y={H - 4} fontSize="9" textAnchor="end" fill="#999">{maxDay}일</text>
      {previous && previous.length > 1 && <path d={path(previous)} fill="none" stroke="#C9C9C9" strokeWidth="2" />}
      {current.length > 1 && <path d={path(current)} fill="none" stroke={COLORS.sick} strokeWidth="2.5" strokeLinejoin="round" />}
    </svg>
  )
}

function Observation({ run, prev }) {
  const d = DISEASES[run.disease]
  let question
  if (run.everInfected >= 40) question = '💭 백신 접종률을 높이면 아픈 사람과 아기들은 어떻게 될까요? 바꿔서 다시 실험해 보세요!'
  else if (run.babiesSafe === run.babies && run.vaccineRate >= 70) question = '💭 접종률을 낮추면 어떻게 될까요? 아니면 도전 모드에서 더 잘 옮는 병(홍역)으로 바꿔 볼까요?'
  else question = '💭 같은 접종률로 한 번 더 실험해 보세요. 결과가 똑같이 나올까요? 왜 그럴까요?'
  if (prev && prev.disease === run.disease && prev.measures.join() === run.measures.join() && prev.vaccineRate !== run.vaccineRate) {
    const diff = prev.everInfected - run.everInfected
    question = `💭 접종률을 ${prev.vaccineRate}% → ${run.vaccineRate}%로 바꿨더니 아픈 사람이 ${Math.abs(diff)}명 ${diff >= 0 ? '줄었어요' : '늘었어요'}. 왜 그럴까요?`
  }
  return (
    <div style={st.resultCard}>
      <div style={{ fontWeight: 900, fontSize: 17, marginBottom: 10 }}>
        🔎 관찰 결과 — {d.emoji} {d.name}, 접종률 {run.vaccineRate}%{run.measures.length ? ` + ${run.measures.map(m => MEASURES[m].emoji).join('')}` : ''}
      </div>
      <div style={st.resultGrid}>
        <Stat label="무사한 아기" value={`${run.babiesSafe} / ${run.babies}명`} color={run.babiesSafe === run.babies ? '#3E9B6E' : '#C0504A'} />
        <Stat label="아팠던 사람 (모두)" value={`${run.everInfected}명`} color="#C0504A" />
        <Stat label="가장 많이 아팠던 날" value={`${run.peak}명`} color="#B07A2A" />
        <Stat label="병이 끝날 때까지" value={`${run.days}일`} color="#5A6B8C" />
      </div>
      <p style={{ marginTop: 12, fontSize: 15, fontWeight: 700, lineHeight: 1.6 }}>{question}</p>
    </div>
  )
}

function Stat({ label, value, color }) {
  return (
    <div style={st.resultStat}>
      <div style={{ fontSize: 12, color: 'var(--text-light)' }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 900, color }}>{value}</div>
    </div>
  )
}

export function RunsTable({ runs }) {
  return (
    <div style={{ overflowX: 'auto', marginTop: 8 }}>
      <table style={st.table}>
        <thead>
          <tr>
            <th style={st.th}>#</th><th style={st.th}>병</th><th style={st.th}>접종률</th><th style={st.th}>예방수칙</th>
            <th style={st.th}>무사한 아기</th><th style={{ ...st.th, minWidth: 150 }}>아팠던 사람</th>
          </tr>
        </thead>
        <tbody>
          {runs.map((r, i) => (
            <tr key={r.at || i}>
              <td style={st.td}>{i + 1}</td>
              <td style={st.td}>{DISEASES[r.disease]?.emoji} {DISEASES[r.disease]?.name}</td>
              <td style={{ ...st.td, fontWeight: 800 }}>{r.vaccineRate}%</td>
              <td style={st.td}>{r.measures?.length ? r.measures.map(m => MEASURES[m]?.emoji).join(' ') : '-'}</td>
              <td style={st.td}>{'👶'.repeat(r.babiesSafe)}<span style={{ opacity: 0.25 }}>{'👶'.repeat(Math.max(0, r.babies - r.babiesSafe))}</span></td>
              <td style={st.td}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <div style={{ height: 12, borderRadius: 6, background: COLORS.sick, width: `${Math.max(2, r.everInfected)}%`, minWidth: 3 }} />
                  <span style={{ fontWeight: 800, fontSize: 13 }}>{r.everInfected}명</span>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const st = {
  container: { display: 'flex', flexDirection: 'column', gap: 14 },
  introBox: { background: 'linear-gradient(135deg, #FFF3EC, #EEF8F2)', borderRadius: 14, padding: '14px 18px', border: '1px solid rgba(255,140,105,0.18)' },
  helpList: { margin: '10px 0 0 18px', fontSize: 14, lineHeight: 1.7, color: 'var(--text)' },
  panel: { background: 'white', borderRadius: 14, padding: '16px 18px', boxShadow: '0 2px 12px rgba(0,0,0,0.05)' },
  rowBetween: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  slider: { width: '100%', accentColor: 'var(--primary)', height: 28, cursor: 'pointer' },
  sliderLabels: { display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-light)' },
  challengeToggle: { display: 'flex', alignItems: 'center', gap: 8, marginTop: 14, fontWeight: 800, fontSize: 14, cursor: 'pointer' },
  challengeBox: { marginTop: 10, padding: 14, borderRadius: 12, background: '#F6F9FF', border: '1px solid #DCE7FA' },
  subTitle: { fontWeight: 800, fontSize: 14, marginBottom: 8 },
  chipRow: { display: 'flex', gap: 8, flexWrap: 'wrap' },
  chip: { minHeight: 40 },
  diseaseNote: { fontSize: 13, marginTop: 8, lineHeight: 1.6, color: 'var(--text)' },
  measureGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8 },
  measure: { display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', borderRadius: 10, border: '1px solid var(--border)', background: 'white', cursor: 'pointer', fontSize: 13, minHeight: 48 },
  measureOn: { borderColor: '#6DBE96', background: '#EEF8F2' },
  meter: { position: 'relative', height: 14, borderRadius: 7, background: '#EEE', marginTop: 6, overflow: 'visible' },
  meterFill: { height: '100%', borderRadius: 7, transition: 'width 0.3s ease' },
  meterMark: { position: 'absolute', top: -5, width: 0, height: 0, borderLeft: '6px solid transparent', borderRight: '6px solid transparent', borderBottom: '8px solid #5A6B8C', transform: 'translate(-50%, 16px)' },
  buttonRow: { display: 'flex', gap: 10, alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', marginTop: 18 },
  bigBtn: { minWidth: 180, justifyContent: 'center' },
  speedRow: { display: 'flex', gap: 4 },
  stageWrap: { position: 'relative', borderRadius: 16, overflow: 'hidden', border: '2px solid var(--border)', background: COLORS.ground },
  canvas: { width: '100%', aspectRatio: `${WORLD_W} / ${WORLD_H}`, display: 'block', touchAction: 'pan-y' },
  hud: { position: 'absolute', top: 8, left: 8, right: 8, display: 'flex', gap: 10, flexWrap: 'wrap', fontSize: 13, fontWeight: 800, background: 'rgba(255,255,255,0.88)', padding: '5px 10px', borderRadius: 12, width: 'fit-content' },
  legend: { display: 'flex', flexWrap: 'wrap', gap: '6px 14px', fontSize: 12, fontWeight: 700, color: 'var(--text)', padding: '0 4px' },
  resultCard: { background: '#FFF9F2', border: '2px solid #F3D3B5', borderRadius: 14, padding: '16px 18px' },
  resultGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 10 },
  resultStat: { background: 'white', borderRadius: 10, padding: '10px', textAlign: 'center' },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 13 },
  th: { textAlign: 'left', padding: '6px 8px', borderBottom: '2px solid var(--border)', color: 'var(--text-light)', fontWeight: 800, whiteSpace: 'nowrap' },
  td: { padding: '6px 8px', borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap' },
  disclaimer: { fontSize: 12, color: 'var(--text-light)', lineHeight: 1.6, margin: '2px 4px' },
}

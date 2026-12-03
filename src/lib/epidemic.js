// ================================================================
// 방역우산 시뮬레이션 엔진 (화면과 분리된 순수 계산 모듈)
// ----------------------------------------------------------------
// 사람(점)이 마을을 돌아다니다 가까이 스치면 일정 확률로 병이 옮습니다.
// 상태: healthy(건강) → infected(아픔) → recovered(회복, 다시 안 걸림)
// 백신: 접종자 중 VACCINE_EFFICACY 비율이 면역(protected)을 얻습니다.
// 아기(baby)는 백신을 맞을 수 없습니다.
//
// ⚠️ 이 숫자들은 원리 이해를 돕기 위한 모형입니다. 실제 수치와 다를 수 있습니다.
// 병별 전파력(R0)은 execution/calibrate_epidemic.mjs 로 보정한 값입니다.
// ================================================================

export const WORLD_W = 100
export const WORLD_H = 62.5
export const POPULATION = 100
export const BABIES = 4
export const VACCINE_EFFICACY = 0.95
export const TICKS_PER_DAY = 12
export const MAX_DAYS = 80
export const INITIAL_SICK = 3   // 마을 밖에서 병을 가지고 들어온 사람 수
const SPEED = 0.42

// 실제 연구에서 보고된 '한 명이 평균 몇 명에게 옮기나(R0)' — 대략값
// 출처: 홍역 12~18 (Guerra 외 2017 체계적 문헌고찰, PubMed 28757186)
//       독감 약 1~2, 코로나19 초기 약 2~3 (plus.maths.org, Wikipedia 'Basic reproduction number')
// radius: 옮는 거리(홍역은 공기로 퍼져 멀리까지), sickDays: 남에게 옮길 수 있는 기간
export const DISEASES = {
  flu:     { key: 'flu', obj: '독감을',     name: '독감',           emoji: '🤧', r0: 1.5, r0Label: '약 1~2명',   radius: 4.5, sickDays: 5, pTick: 0,
             note: '기침·재채기 침방울로 옮아요.' },
  covid:   { key: 'covid', obj: '코로나19를',   name: '코로나19 (초기)', emoji: '🦠', r0: 2.5, r0Label: '약 2~3명',   radius: 4.5, sickDays: 5, pTick: 0,
             note: '침방울과 가까운 접촉으로 옮아요.' },
  measles: { key: 'measles', obj: '홍역을', name: '홍역',           emoji: '🌡️', r0: 12,  r0Label: '약 12~18명', radius: 9,   sickDays: 8, pTick: 0,
             note: '공기로 퍼져서 멀리 있는 사람에게도 옮아요.' },
}
// 보정된 '스칠 때마다 옮을 확률' (calibrate 스크립트 결과)
const P_TICK = { flu: 0.0302, covid: 0.0602, measles: 0.0798 }
for (const k of Object.keys(DISEASES)) DISEASES[k].pTick = P_TICK[k]

/** 집단면역에 필요한 면역 비율 (1 - 1/R0) */
export const herdThreshold = (disease) => Math.max(0, 1 - 1 / DISEASES[disease].r0)

// 예방수칙 (모형용 비유 수치)
export const MEASURES = {
  mask:     { key: 'mask',     label: '마스크 쓰기',       emoji: '😷', desc: '옮을 확률이 줄어요' },
  wash:     { key: 'wash',     label: '손 씻기',           emoji: '🧼', desc: '옮을 확률이 조금 줄어요' },
  distance: { key: 'distance', label: '거리 두기',         emoji: '↔️', desc: '서로 덜 가까이 스쳐요' },
  rest:     { key: 'rest',     label: '아프면 집에서 쉬기', emoji: '🏠', desc: '아픈 사람이 돌아다니지 않아요' },
}

/** 작은 시드 난수 (테스트에서 같은 결과 재현용) */
export function makeRng(seed = Date.now()) {
  let s = (seed >>> 0) || 1
  return () => {
    s ^= s << 13; s >>>= 0
    s ^= s >>> 17
    s ^= s << 5; s >>>= 0
    return s / 4294967296
  }
}

/**
 * 새 마을 만들기
 * @param {{vaccineRate:number, disease:string, measures?:object, seed?:number}} opts
 */
export function createSim({ vaccineRate = 0, disease = 'covid', measures = {}, seed, initialSick = INITIAL_SICK } = {}) {
  const rand = makeRng(seed ?? Math.floor(Math.random() * 1e9))
  const people = []
  const adults = POPULATION - BABIES
  const vaccinatedCount = Math.round((adults * vaccineRate) / 100)
  for (let i = 0; i < POPULATION; i++) {
    const baby = i < BABIES
    const vaccinated = !baby && i - BABIES < vaccinatedCount
    const angle = rand() * Math.PI * 2
    people.push({
      id: i,
      baby,
      vaccinated,
      protected: vaccinated && rand() < VACCINE_EFFICACY,
      status: 'healthy',
      sickTicks: 0,
      x: 3 + rand() * (WORLD_W - 6),
      y: 3 + rand() * (WORLD_H - 6),
      vx: Math.cos(angle),
      vy: Math.sin(angle),
      everInfected: false,
    })
  }
  // 처음 아픈 사람: 면역 없는 어른 중 무작위 (모자라면 다른 어른으로 채움)
  const unprotected = people.filter(p => !p.baby && !p.protected)
  const others = people.filter(p => !p.baby && p.protected)
  const pick = (arr) => arr.splice(Math.floor(rand() * arr.length), 1)[0]
  for (let k = 0; k < initialSick; k++) {
    const z = unprotected.length ? pick(unprotected) : pick(others)
    if (!z) break
    z.status = 'infected'; z.everInfected = true; z.protected = false
  }

  return {
    rand,
    people,
    disease,
    vaccineRate,
    measures: { mask: false, wash: false, distance: false, rest: false, ...measures },
    tick: 0,
    history: [initialSick],   // 날마다 아픈 사람 수
    done: false,
  }
}

function transmissionParams(sim) {
  let p = DISEASES[sim.disease].pTick
  let radius = DISEASES[sim.disease].radius
  let speed = SPEED
  if (sim.measures.mask) p *= 0.5
  if (sim.measures.wash) p *= 0.8
  if (sim.measures.distance) { radius *= 0.7; speed *= 0.6 }
  return { p, radius, speed }
}
export const contactRadius = (sim) => transmissionParams(sim).radius

/** 한 틱 진행 (화면 1프레임 = 1틱) */
export function step(sim) {
  if (sim.done) return sim
  const { p, radius, speed } = transmissionParams(sim)
  const r2 = radius * radius
  const sickTicksMax = DISEASES[sim.disease].sickDays * TICKS_PER_DAY
  const restAfter = Math.round(TICKS_PER_DAY * 1.5)   // 증상 뒤 1.5일부터 집에서 쉼
  const { people, rand } = sim

  // 1) 이동
  for (const a of people) {
    const resting = sim.measures.rest && a.status === 'infected' && a.sickTicks >= restAfter
    if (resting) continue
    const turn = (rand() - 0.5) * 0.5
    const c = Math.cos(turn), s = Math.sin(turn)
    const vx = a.vx * c - a.vy * s, vy = a.vx * s + a.vy * c
    a.vx = vx; a.vy = vy
    const v = speed * (a.baby ? 0.5 : 1)
    a.x += a.vx * v; a.y += a.vy * v
    if (a.x < 1.5) { a.x = 1.5; a.vx = Math.abs(a.vx) }
    if (a.x > WORLD_W - 1.5) { a.x = WORLD_W - 1.5; a.vx = -Math.abs(a.vx) }
    if (a.y < 1.5) { a.y = 1.5; a.vy = Math.abs(a.vy) }
    if (a.y > WORLD_H - 1.5) { a.y = WORLD_H - 1.5; a.vy = -Math.abs(a.vy) }
  }

  // 2) 전파
  const newly = []
  for (const a of people) {
    if (a.status !== 'infected') continue
    const resting = sim.measures.rest && a.sickTicks >= restAfter
    const pa = resting ? p * 0.1 : p
    for (const b of people) {
      if (b.status !== 'healthy' || b.protected) continue
      const dx = a.x - b.x, dy = a.y - b.y
      if (dx * dx + dy * dy < r2 && rand() < pa) newly.push(b)
    }
  }
  for (const b of newly) { b.status = 'infected'; b.everInfected = true; b.sickTicks = 0 }

  // 3) 회복
  for (const a of people) {
    if (a.status === 'infected' && !newly.includes(a)) {
      a.sickTicks++
      if (a.sickTicks >= sickTicksMax) a.status = 'recovered'
    }
  }

  sim.tick++
  if (sim.tick % TICKS_PER_DAY === 0) sim.history.push(countSick(sim))
  if (countSick(sim) === 0 || sim.tick >= MAX_DAYS * TICKS_PER_DAY) {
    if (sim.tick % TICKS_PER_DAY !== 0) sim.history.push(countSick(sim))
    sim.done = true
  }
  return sim
}

export const countSick = (sim) => sim.people.reduce((n, p) => n + (p.status === 'infected' ? 1 : 0), 0)

/** 현재 통계 */
export function stats(sim) {
  const ps = sim.people
  const protectedCount = ps.filter(p => p.protected).length
  return {
    day: Math.floor(sim.tick / TICKS_PER_DAY),
    sick: countSick(sim),
    everInfected: ps.filter(p => p.everInfected).length,
    babiesSafe: ps.filter(p => p.baby && !p.everInfected).length,
    babies: BABIES,
    population: POPULATION,
    peak: Math.max(...sim.history),
    immunity: protectedCount / POPULATION,   // 방역우산 튼튼함 (0~1)
    done: sim.done,
  }
}

/** 화면 없이 끝까지 실행 (보정·테스트용) */
export function runToEnd(opts) {
  const sim = createSim(opts)
  while (!sim.done) step(sim)
  return { sim, ...stats(sim) }
}

/** 저장된 실험 기록 → 사람이 읽는 줄 목록 (교사 화면·내보내기 공용) */
export function summarizeRuns(content) {
  const runs = Array.isArray(content?.runs) ? content.runs : []
  if (runs.length) {
    return runs.map((r, i) => {
      const d = DISEASES[r.disease]?.name || r.disease
      const m = r.measures?.length ? ` + ${r.measures.map(k => MEASURES[k]?.label || k).join('·')}` : ''
      return `${i + 1}. ${d}, 접종률 ${r.vaccineRate}%${m} → 아팠던 사람 ${r.everInfected}명, 무사한 아기 ${r.babiesSafe}/${r.babies}`
    })
  }
  const res = content?.simResult   // 예전 형식
  if (res) return [`접종률 ${res.vaccineRate ?? content.vaccineRate ?? '-'}% → 감염 ${res.totalInfected ?? '-'}명, 보호된 약자 ${res.vulnerableSafe ?? '-'}/${res.vulnerableTotal ?? '-'}`]
  return []
}

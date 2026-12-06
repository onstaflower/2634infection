// 방역우산 시뮬레이터 보정 스크립트
// 목적: 병마다 "처음 아픈 1명이 평균 몇 명에게 옮기나(R0)"가 목표값이 되도록
//       src/lib/epidemic.js 의 P_TICK(스칠 때 옮을 확률)을 찾습니다.
// 실행: node execution/calibrate_epidemic.mjs   (2634infection 폴더에서)
import { createSim, step, DISEASES } from '../src/lib/epidemic.js'

const TRIALS = 1500

/** 첫 환자 1명이 직접 옮긴 사람 수의 평균 (다른 사람은 전파 못 하게 함) */
function measureR0(disease, pTick) {
  DISEASES[disease].pTick = pTick
  let total = 0
  for (let t = 0; t < TRIALS; t++) {
    const sim = createSim({ vaccineRate: 0, disease, seed: 1000 + t, initialSick: 1 })
    const zero = sim.people.find(p => p.status === 'infected')
    let caught = 0
    while (zero.status === 'infected') {
      step(sim)
      for (const p of sim.people) {
        if (p !== zero && p.status === 'infected') { p.status = 'recovered'; caught++ }
      }
    }
    total += caught
  }
  return total / TRIALS
}

for (const [key, d] of Object.entries(DISEASES)) {
  let lo = 0.0005, hi = 0.5
  for (let i = 0; i < 18; i++) {
    const mid = Math.sqrt(lo * hi)
    if (measureR0(key, mid) < d.r0) lo = mid; else hi = mid
  }
  const p = Number(Math.sqrt(lo * hi).toPrecision(3))
  console.log(`${key.padEnd(8)} 목표 R0 ${String(d.r0).padEnd(4)} → pTick ${p}  (측정 R0 ${measureR0(key, p).toFixed(2)})`)
}

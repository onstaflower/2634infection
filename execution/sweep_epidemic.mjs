// 접종률·병·예방수칙별 평균 결과표 (교육 목표 경향 확인용)
// 실행: node execution/sweep_epidemic.mjs
import { runToEnd, DISEASES, herdThreshold, BABIES, POPULATION } from '../src/lib/epidemic.js'
const N = 200
const avg = (opts) => {
  let ever = 0, babies = 0, peak = 0, days = 0
  for (let i = 0; i < N; i++) { const r = runToEnd({ ...opts, seed: 77 + i }); ever += r.everInfected; babies += r.babiesSafe; peak += r.peak; days += r.day }
  return { ever: ever / N, babies: babies / N, peak: peak / N, days: days / N }
}
for (const d of Object.keys(DISEASES)) {
  console.log(`\n■ ${DISEASES[d].name}  (필요 면역 약 ${Math.round(herdThreshold(d) * 100)}%)`)
  console.log('접종률  아픈사람(평균/100)  아기무사(/' + BABIES + ')  최고동시  기간(일)')
  for (const rate of [0, 30, 50, 70, 90, 100]) {
    const r = avg({ vaccineRate: rate, disease: d })
    console.log(`${String(rate).padStart(4)}%   ${r.ever.toFixed(1).padStart(8)}          ${r.babies.toFixed(2).padStart(5)}      ${r.peak.toFixed(1).padStart(5)}   ${r.days.toFixed(0).padStart(4)}`)
  }
}
console.log('\n■ 코로나19, 접종률 30% + 예방수칙')
for (const m of [{}, { mask: true }, { wash: true }, { distance: true }, { rest: true }, { mask: true, wash: true, distance: true, rest: true }]) {
  const r = avg({ vaccineRate: 30, disease: 'covid', measures: m })
  console.log(`${(Object.keys(m).join('+') || '없음').padEnd(26)} 아픈사람 ${r.ever.toFixed(1).padStart(5)}  아기무사 ${r.babies.toFixed(2)}`)
}

// 5차시 활동용 래퍼 — 로그인 학생은 실험 기록·관찰 일지가 저장됩니다.
// 실제 시뮬레이터는 SimLab.jsx (공개 /sim 페이지와 같은 화면)
import SimLab from './SimLab'

export default function HerdImmunitySim({ saved, onSave, isSaving }) {
  return <SimLab saved={saved} onSave={onSave} isSaving={isSaving} />
}

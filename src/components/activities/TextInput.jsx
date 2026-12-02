import { useState, useRef, useEffect } from 'react'

export default function TextInput({ activity, saved, isSaving, onSave }) {
  const [value, setValue] = useState(saved?.text || '')
  const timer = useRef(null)
  const pending = useRef(null)   // 아직 저장 안 된 글 (탭 이동/페이지 이동 시 즉시 저장)
  const saveRef = useRef(onSave)
  saveRef.current = onSave

  useEffect(() => () => {
    clearTimeout(timer.current)
    if (pending.current !== null) saveRef.current({ text: pending.current })
  }, [])

  const handleChange = (e) => {
    const text = e.target.value
    setValue(text)
    pending.current = text
    clearTimeout(timer.current)
    timer.current = setTimeout(() => { pending.current = null; onSave({ text }) }, 1500) // 자동 저장
  }

  const saveNow = () => {
    clearTimeout(timer.current)
    pending.current = null
    onSave({ text: value })
  }

  return (
    <div>
      <textarea
        className="input"
        rows={activity.minRows || 4}
        placeholder={activity.placeholder || '여기에 써보세요...'}
        value={value}
        onChange={handleChange}
      />
      <div style={styles.footer}>
        <span style={styles.hint}>💡 입력하면 자동으로 저장돼요</span>
        <button className="btn btn-primary btn-sm" onClick={saveNow} disabled={isSaving}>
          {isSaving ? '저장 중...' : '💾 저장'}
        </button>
      </div>
    </div>
  )
}

const styles = {
  footer: { display:'flex', justifyContent:'space-between', alignItems:'center', marginTop:10 },
  hint: { fontSize:12, color:'var(--text-light)' },
}


import jsPDF from 'jspdf'
import html2canvas from 'html2canvas'
import JSZip from 'jszip'
import { sessions, UNIT_INFO } from '../data/sessions'

/** HTML 이스케이프 (XSS 방지) */
function esc(str) {
  if (str === null || str === undefined) return ''
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** 줄바꿈을 <br>로 변환 */
function nl2br(str) {
  return esc(str).replace(/\n/g, '<br>')
}

/** 안전한 파일명 생성 */
export function makeStudentFileName(student, ext = 'pdf') {
  const cls = student.class ?? ''
  const num = String(student.number ?? '').padStart(2, '0')
  const name = (student.name || '학생').replace(/[\\/:*?"<>|]/g, '_')
  return `${student.grade}학년_${cls}반_${num}번_${name}_감염병포트폴리오.${ext}`
}

/** 활동별 제출 내용을 HTML 블록으로 렌더링 */
function renderActivityContentHtml(act, content, { isPdfMode = false } = {}) {
  if (!content) {
    return `<div class="empty-answer">(미작성)</div>`
  }

  switch (act.type) {
    case 'text_input': {
      const txt = content.text?.trim()
      return txt
        ? `<div class="answer-box">${nl2br(txt)}</div>`
        : `<div class="empty-answer">(미작성)</div>`
    }

    case 'quiz': {
      const ans = content.answers || {}
      const hasAny = Object.keys(ans).length > 0
      if (!hasAny) return `<div class="empty-answer">(미작성)</div>`
      const rows = (act.questions || []).map((q, qi) => {
        const pickedIdx = ans[qi]
        const pickedText = pickedIdx !== undefined && q.options?.[pickedIdx] !== undefined
          ? q.options[pickedIdx]
          : '(미선택)'
        const isCorrect = pickedIdx === q.answer
        const badge = pickedIdx === undefined
          ? '<span class="badge-muted">미응답</span>'
          : isCorrect
            ? '<span class="badge-ok">⭕ 정답</span>'
            : `<span class="badge-no">❌ 오답 (정답: ${esc(q.options?.[q.answer] ?? '')})</span>`
        return `
          <tr>
            <td style="width:44px;text-align:center;font-weight:700;">${qi + 1}번</td>
            <td>${esc(q.question)}</td>
            <td style="width:150px;">${esc(pickedText)}</td>
            <td style="width:140px;text-align:center;">${badge}</td>
          </tr>`
      }).join('')
      return `
        <table class="sub-table">
          <thead><tr><th>번호</th><th>문제</th><th>학생 답안</th><th>채점</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>`
    }

    case 'sketch': {
      if (!content.dataUrl) return `<div class="empty-answer">(미작성)</div>`
      return `
        <div class="media-box">
          <img src="${esc(content.dataUrl)}" alt="${esc(act.title)}" class="sketch-img" />
        </div>`
    }

    case 'photo_upload': {
      if (!content.imageUrl) return `<div class="empty-answer">(미작성)</div>`
      return `
        <div class="media-box">
          <img src="${esc(content.imageUrl)}" alt="${esc(act.title)}" crossorigin="anonymous" class="sketch-img" />
        </div>`
    }

    case 'mindmap': {
      const branches = content.branches || {}
      const keys = Object.keys(branches)
      if (!keys.length) return `<div class="empty-answer">(미작성)</div>`
      const items = (act.branches || keys).map(b => {
        const val = branches[b]
        const text = Array.isArray(val) ? val.filter(Boolean).join(', ') : (val || '')
        return `
          <tr>
            <td style="width:160px;font-weight:700;background:#F9FAFB;">${esc(b)}</td>
            <td>${text ? nl2br(text) : '<span class="muted">(미작성)</span>'}</td>
          </tr>`
      }).join('')
      return `
        <div class="mindmap-center">중심 주제: <strong>${esc(act.centerTopic || '')}</strong></div>
        <table class="sub-table"><tbody>${items}</tbody></table>`
    }

    case 'checklist': {
      const checked = content.checked || {}
      const items = (act.items || []).map((item, idx) => {
        const ok = !!checked[idx]
        return `<li class="${ok ? 'chk-on' : 'chk-off'}">${ok ? '☑' : '☐'} ${esc(item)}</li>`
      }).join('')
      return `<ul class="chk-list">${items}</ul>`
    }

    case 'simulator': {
      const rate = content.vaccineRate ?? '-'
      const res = content.simResult
      const obs = content.observation?.trim()
      const resText = res
        ? `전체 ${res.total ?? '-'}명 중 보호(안전): ${res.protected ?? res.safe ?? '-'}명 / 감염: ${res.infected ?? '-'}명`
        : '실험 기록 없음'
      return `
        <div class="answer-box">
          <div><strong>설정 백신 접종률:</strong> ${esc(rate)}%</div>
          <div><strong>시뮬레이션 결과:</strong> ${esc(resText)}</div>
          <div style="margin-top:6px;"><strong>관찰 소감:</strong><br>${obs ? nl2br(obs) : '<span class="muted">(미작성)</span>'}</div>
        </div>`
    }

    case 'voice': {
      const transcript = content.transcript?.trim()
      const audioUrl = content.audioUrl
      if (!transcript && !audioUrl) return `<div class="empty-answer">(미작성)</div>`
      const audioPart = audioUrl
        ? (isPdfMode
          ? `<div style="margin-top:6px;font-size:11px;color:#555;word-break:break-all;">🔊 녹음 파일 링크: ${esc(audioUrl)}</div>`
          : `<div style="margin-top:8px;"><audio controls src="${esc(audioUrl)}" style="width:100%;max-width:400px;height:36px;"></audio><div style="font-size:11px;margin-top:4px;"><a href="${esc(audioUrl)}" target="_blank" rel="noopener">🔊 녹음 파일 새 창에서 듣기</a></div></div>`)
        : ''
      return `
        <div class="answer-box">
          <div><strong>음성 내용(텍스트):</strong><br>${transcript ? nl2br(transcript) : '<span class="muted">(음성만 녹음됨)</span>'}</div>
          ${audioPart}
        </div>`
    }

    default:
      return `<div class="answer-box"><pre style="white-space:pre-wrap;margin:0;font-family:inherit;">${esc(JSON.stringify(content, null, 2))}</pre></div>`
  }
}

/** 학생 1명의 차시별 HTML 블록 생성 */
function renderSessionCardHtml(session, studentData, { isPdfMode = false } = {}) {
  const subs = (studentData.submissions || []).filter(s => s.session_number === session.id)
  const subMap = {}
  subs.forEach(s => { subMap[s.activity_id] = s.content })

  const isDone = (studentData.progress || []).some(p => p.session_number === session.id)
  const activitiesHtml = (session.activities || []).map(act => {
    const content = subMap[act.id]
    return `
      <div class="act-block">
        <div class="act-title">${esc(act.title)}</div>
        ${renderActivityContentHtml(act, content, { isPdfMode })}
      </div>`
  }).join('')

  const portContent = subMap['portfolio']?.text?.trim()
  const portfolioHtml = `
    <div class="portfolio-box">
      <div class="portfolio-label">📝 오늘 배운 것 정리 (포트폴리오)</div>
      ${portContent ? `<div class="portfolio-text">${nl2br(portContent)}</div>` : `<div class="empty-answer">(미작성)</div>`}
    </div>`

  return `
    <section class="session-card">
      <div class="session-header" style="border-left: 5px solid ${esc(session.phaseColor || '#FF8C69')};">
        <div>
          <span class="phase-pill" style="background:${esc(session.phaseColor || '#FF8C69')}22;color:${esc(session.phaseColor || '#FF8C69')};">${esc(session.phase)}</span>
          <strong class="session-title">${esc(session.emoji)} ${session.id}차시 — ${esc(session.title)}</strong>
        </div>
        <span class="${isDone ? 'status-done' : 'status-todo'}">${isDone ? '✅ 완료' : '진행 중/미완료'}</span>
      </div>
      <div class="session-meta">
        <div><strong>학습 목표:</strong> ${esc(session.learningGoal)}</div>
        <div><strong>핵심 질문:</strong> ${esc(session.coreQuestion)}</div>
      </div>
      <div class="activities-wrap">${activitiesHtml}</div>
      ${portfolioHtml}
    </section>`
}

/** 학생 1명 상단 프로필 배너 HTML */
function renderStudentHeaderHtml(studentData) {
  const { student, progress = [], submissions = [] } = studentData
  const doneCount = progress.length
  const pct = Math.round((doneCount / UNIT_INFO.totalSessions) * 100)
  return `
    <div class="student-banner" id="student-${esc(student.id)}">
      <div class="student-banner-top">
        <div>
          <div class="unit-tag">${esc(UNIT_INFO.grade)}학년 과학 ${esc(UNIT_INFO.unit)}단원 — ${esc(UNIT_INFO.title)}</div>
          <h2 class="student-name">${esc(student.grade)}학년 ${esc(student.class)}반 ${student.group_num ? `${esc(student.group_num)}모둠 ` : ''}${esc(student.number)}번 ${esc(student.name)}</h2>
        </div>
        <div class="student-stats">
          <div>완료 차시: <strong>${doneCount} / ${UNIT_INFO.totalSessions}차시 (${pct}%)</strong></div>
          <div>총 제출 활동: <strong>${submissions.length}건</strong></div>
        </div>
      </div>
      <div class="core-q-bar">🌟 단원 핵심질문: ${esc(UNIT_INFO.coreQuestion)}</div>
    </div>`
}

const REPORT_CSS = `
  * { box-sizing: border-box; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Noto Sans KR', 'Malgun Gothic', sans-serif;
    color: #2D3142;
    background: #F7F8FA;
    margin: 0;
    padding: 24px;
    line-height: 1.55;
    font-size: 13px;
  }
  .report-container { max-width: 900px; margin: 0 auto; }
  .cover-box {
    background: white; border-radius: 16px; padding: 28px; margin-bottom: 28px;
    box-shadow: 0 2px 12px rgba(0,0,0,0.06); border-top: 6px solid #FF8C69;
  }
  .cover-box h1 { margin: 0 0 8px 0; font-size: 22px; }
  .toc-table, .sub-table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 12px; background: white; }
  .toc-table th, .toc-table td, .sub-table th, .sub-table td { border: 1px solid #E2E8F0; padding: 7px 10px; text-align: left; vertical-align: top; }
  .toc-table th, .sub-table th { background: #FFF0EB; color: #2D3142; font-weight: 800; }
  .student-section { margin-bottom: 42px; page-break-after: always; }
  .student-banner {
    background: linear-gradient(135deg, #FFF3EC, #FFFFFF);
    border: 1px solid #FFD6C4; border-radius: 14px; padding: 18px 20px; margin-bottom: 16px;
  }
  .student-banner-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; }
  .unit-tag { font-size: 11px; font-weight: 700; color: #E06D4B; margin-bottom: 4px; }
  .student-name { margin: 0; font-size: 20px; font-weight: 900; color: #1F2430; }
  .student-stats { font-size: 12px; text-align: right; color: #4A5568; }
  .core-q-bar { margin-top: 10px; padding-top: 8px; border-top: 1px dashed #F3C2AE; font-size: 12px; font-weight: 700; color: #7C3AED; }
  .session-card {
    background: white; border: 1px solid #E2E8F0; border-radius: 12px;
    padding: 16px 18px; margin-bottom: 14px; page-break-inside: avoid;
  }
  .session-header { display: flex; justify-content: space-between; align-items: center; padding-left: 10px; margin-bottom: 10px; gap: 8px; }
  .phase-pill { display: inline-block; padding: 2px 8px; border-radius: 12px; font-size: 11px; font-weight: 800; margin-right: 6px; }
  .session-title { font-size: 15px; color: #1A202C; }
  .status-done { font-size: 11px; font-weight: 800; color: #2F855A; background: #E6FFFA; padding: 3px 8px; border-radius: 10px; white-space: nowrap; }
  .status-todo { font-size: 11px; font-weight: 700; color: #718096; background: #EDF2F7; padding: 3px 8px; border-radius: 10px; white-space: nowrap; }
  .session-meta { font-size: 12px; color: #4A5568; background: #F8FAFC; padding: 8px 12px; border-radius: 8px; margin-bottom: 12px; }
  .act-block { margin-bottom: 12px; padding-bottom: 10px; border-bottom: 1px solid #F1F5F9; }
  .act-block:last-child { border-bottom: none; margin-bottom: 6px; padding-bottom: 0; }
  .act-title { font-weight: 800; font-size: 13px; color: #2D3748; margin-bottom: 6px; }
  .answer-box { background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; padding: 10px 12px; font-size: 12.5px; word-break: break-word; }
  .empty-answer { color: #A0AEC0; font-style: italic; font-size: 12px; padding: 6px 10px; background: #FAFAFA; border: 1px dashed #E2E8F0; border-radius: 6px; }
  .muted { color: #A0AEC0; font-style: italic; }
  .media-box { background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 8px; padding: 8px; text-align: center; }
  .sketch-img { max-width: 100%; max-height: 280px; object-fit: contain; border-radius: 6px; }
  .mindmap-center { font-size: 12px; margin-bottom: 6px; color: #4A5568; }
  .chk-list { list-style: none; padding: 8px 12px; margin: 0; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; font-size: 12px; }
  .chk-list li { margin-bottom: 4px; }
  .chk-on { color: #276749; font-weight: 700; }
  .chk-off { color: #718096; }
  .badge-ok { color: #276749; font-weight: 700; }
  .badge-no { color: #C53030; font-weight: 700; }
  .badge-muted { color: #A0AEC0; }
  .portfolio-box { background: #FFF9F0; border: 1px solid #FBD38D; border-radius: 8px; padding: 10px 12px; margin-top: 8px; }
  .portfolio-label { font-size: 12px; font-weight: 800; color: #B7791F; margin-bottom: 4px; }
  .portfolio-text { font-size: 12.5px; color: #2D3742; }
  @media print {
    body { background: white; padding: 0; }
    .student-section { page-break-after: always; }
  }
`

/** 1번: 전체 학생 통합 HTML 다운로드 */
export function downloadAllStudentsHTML(allStudentsData) {
  const dateStr = new Date().toLocaleDateString('ko-KR')
  const tocRows = allStudentsData.map((d, i) => {
    const s = d.student
    const done = d.progress?.length || 0
    return `
      <tr>
        <td style="text-align:center;">${i + 1}</td>
        <td style="text-align:center;">${esc(s.grade)}학년 ${esc(s.class)}반</td>
        <td style="text-align:center;">${esc(s.group_num || '-')}</td>
        <td style="text-align:center;">${esc(s.number)}번</td>
        <td><a href="#student-${esc(s.id)}" style="color:#E06D4B;font-weight:700;text-decoration:none;">${esc(s.name)}</a></td>
        <td style="text-align:center;">${done} / ${UNIT_INFO.totalSessions}차시</td>
        <td style="text-align:center;">${d.submissions?.length || 0}건</td>
      </tr>`
  }).join('')

  const studentsBody = allStudentsData.map(d => {
    const sessionsHtml = sessions.map(sess => renderSessionCardHtml(sess, d, { isPdfMode: false })).join('')
    return `
      <div class="student-section">
        ${renderStudentHeaderHtml(d)}
        ${sessionsHtml}
      </div>`
  }).join('')

  const html = `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <title>감염병 단원 전체 학생 포트폴리오 (${dateStr})</title>
  <style>${REPORT_CSS}</style>
</head>
<body>
  <div class="report-container">
    <div class="cover-box">
      <h1>🦠 ${esc(UNIT_INFO.grade)}학년 과학 ${esc(UNIT_INFO.unit)}단원 [${esc(UNIT_INFO.title)}] 전체 학생 결과물</h1>
      <p style="margin:0 0 12px 0;color:#4A5568;font-size:13px;">출력일: ${esc(dateStr)} · 총 학생 수: ${allStudentsData.length}명 · 총 차시: ${UNIT_INFO.totalSessions}차시</p>
      <table class="toc-table">
        <thead><tr><th style="width:48px;">순번</th><th>학급</th><th>모둠</th><th>번호</th><th>이름 (클릭 이동)</th><th>완료 차시</th><th>제출 활동</th></tr></thead>
        <tbody>${tocRows}</tbody>
      </table>
    </div>
    ${studentsBody}
  </div>
</body>
</html>`

  const blob = new Blob([html], { type: 'text/html;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `감염병_전체학생_결과물_${new Date().toISOString().slice(0, 10)}.html`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** DOM 요소를 캡처해 jsPDF에 블록 단위로 안전하게 추가 (캔버스 높이 제한 및 잘림 방지) */
async function appendHtmlBlockToPdf(pdf, htmlString, isFirstPageOnPdf) {
  const sandbox = document.createElement('div')
  sandbox.style.position = 'fixed'
  sandbox.style.left = '-10000px'
  sandbox.style.top = '0'
  sandbox.style.width = '794px' // A4 96dpi 너비
  sandbox.style.background = '#FFFFFF'
  sandbox.style.padding = '16px 24px'
  sandbox.innerHTML = `<style>${REPORT_CSS} body { padding: 0; background: #fff; }</style>${htmlString}`
  document.body.appendChild(sandbox)

  try {
    // 이미지 로딩 대기
    const imgs = Array.from(sandbox.querySelectorAll('img'))
    await Promise.all(
      imgs.map(img => {
        if (img.complete) return Promise.resolve()
        return new Promise(resolve => {
          img.onload = resolve
          img.onerror = resolve
          setTimeout(resolve, 4000)
        })
      })
    )

    const canvas = await html2canvas(sandbox, {
      scale: 1.5,
      useCORS: true,
      allowTaint: false,
      backgroundColor: '#FFFFFF',
      logging: false,
    })

    const pageWidth = pdf.internal.pageSize.getWidth() // 210mm
    const pageHeight = pdf.internal.pageSize.getHeight() // 297mm
    const margin = 8
    const usableWidth = pageWidth - margin * 2
    const usableHeight = pageHeight - margin * 2

    const imgWidth = usableWidth
    const imgTotalHeight = (canvas.height * imgWidth) / canvas.width

    if (imgTotalHeight <= usableHeight) {
      if (!isFirstPageOnPdf) pdf.addPage()
      const imgData = canvas.toDataURL('image/jpeg', 0.9)
      pdf.addImage(imgData, 'JPEG', margin, margin, imgWidth, imgTotalHeight)
      return false
    }

    // 블록이 한 페이지보다 큰 경우 픽셀 단위로 슬라이싱
    const pageHeightPx = Math.floor((usableHeight * canvas.width) / imgWidth)
    let offsetPx = 0
    let firstSlice = true
    while (offsetPx < canvas.height) {
      const sliceHeightPx = Math.min(pageHeightPx, canvas.height - offsetPx)
      const sliceCanvas = document.createElement('canvas')
      sliceCanvas.width = canvas.width
      sliceCanvas.height = sliceHeightPx
      const ctx = sliceCanvas.getContext('2d')
      ctx.fillStyle = '#FFFFFF'
      ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height)
      ctx.drawImage(canvas, 0, offsetPx, canvas.width, sliceHeightPx, 0, 0, canvas.width, sliceHeightPx)

      if (!(isFirstPageOnPdf && firstSlice)) {
        pdf.addPage()
      }
      firstSlice = false

      const sliceImgHeightMm = (sliceHeightPx * imgWidth) / canvas.width
      const sliceData = sliceCanvas.toDataURL('image/jpeg', 0.9)
      pdf.addImage(sliceData, 'JPEG', margin, margin, imgWidth, sliceImgHeightMm)

      offsetPx += sliceHeightPx
    }
    return false
  } finally {
    document.body.removeChild(sandbox)
  }
}

/** 학생 1명의 jsPDF 인스턴스 생성 (개별 PDF 및 ZIP 일괄 생성 공용) */
async function buildStudentPdf(studentData) {
  const pdf = new jsPDF('p', 'mm', 'a4')
  let isFirstPage = true

  // 학생 헤더 + 1~9차시를 3차시씩 묶어 캡처 (캔버스 높이 안정화 및 페이지 넘김 자연스럽게)
  const headerHtml = renderStudentHeaderHtml(studentData)
  isFirstPage = await appendHtmlBlockToPdf(pdf, headerHtml + renderSessionCardHtml(sessions[0], studentData, { isPdfMode: true }), isFirstPage)

  for (let i = 1; i < sessions.length; i++) {
    const sessHtml = renderSessionCardHtml(sessions[i], studentData, { isPdfMode: true })
    isFirstPage = await appendHtmlBlockToPdf(pdf, sessHtml, isFirstPage)
  }

  return pdf
}

/** 2번-A: 개별 학생 1명 PDF 다운로드 */
export async function downloadSingleStudentPDF(studentData, onProgress) {
  onProgress?.({ current: 0, total: 1, label: `${studentData.student.name} 학생 PDF 생성 중...` })
  const pdf = await buildStudentPdf(studentData)
  pdf.save(makeStudentFileName(studentData.student, 'pdf'))
  onProgress?.({ current: 1, total: 1, label: '완료!' })
}

/** 2번-B: 전체 학생 개별 PDF 일괄 ZIP 다운로드 */
export async function downloadAllStudentsZipPDF(allStudentsData, onProgress) {
  const zip = new JSZip()
  const total = allStudentsData.length

  for (let i = 0; i < total; i++) {
    const d = allStudentsData[i]
    onProgress?.({
      current: i,
      total,
      label: `개별 PDF 생성 중 (${i + 1}/${total}): ${d.student.class}반 ${d.student.number}번 ${d.student.name}`,
    })
    const pdf = await buildStudentPdf(d)
    const pdfBlob = pdf.output('blob')
    zip.file(makeStudentFileName(d.student, 'pdf'), pdfBlob)
  }

  onProgress?.({ current: total, total, label: 'ZIP 파일 압축 중...' })
  const zipBlob = await zip.generateAsync({ type: 'blob' })
  const url = URL.createObjectURL(zipBlob)
  const a = document.createElement('a')
  a.href = url
  a.download = `감염병_학생별_포트폴리오_모음_${new Date().toISOString().slice(0, 10)}.zip`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  onProgress?.({ current: total, total, label: '완료!' })
}

/** 1번-B: 전체 학생 통합 PDF (모든 학생을 하나의 PDF 파일로) */
export async function downloadAllStudentsCombinedPDF(allStudentsData, onProgress) {
  const pdf = new jsPDF('p', 'mm', 'a4')
  const total = allStudentsData.length
  const dateStr = new Date().toLocaleDateString('ko-KR')

  // 표지 목차
  const tocRows = allStudentsData.map((d, i) => {
    const s = d.student
    const done = d.progress?.length || 0
    return `
      <tr>
        <td style="text-align:center;">${i + 1}</td>
        <td style="text-align:center;">${esc(s.grade)}학년 ${esc(s.class)}반</td>
        <td style="text-align:center;">${esc(s.number)}번</td>
        <td><strong>${esc(s.name)}</strong></td>
        <td style="text-align:center;">${done} / ${UNIT_INFO.totalSessions}차시</td>
        <td style="text-align:center;">${d.submissions?.length || 0}건</td>
      </tr>`
  }).join('')

  const coverHtml = `
    <div class="cover-box" style="margin-bottom:0;">
      <h1>🦠 ${esc(UNIT_INFO.grade)}학년 과학 ${esc(UNIT_INFO.unit)}단원 [${esc(UNIT_INFO.title)}] 전체 학생 결과물</h1>
      <p style="margin:0 0 12px 0;color:#4A5568;font-size:13px;">출력일: ${esc(dateStr)} · 총 학생 수: ${total}명 · 총 차시: ${UNIT_INFO.totalSessions}차시</p>
      <table class="toc-table">
        <thead><tr><th style="width:44px;">순번</th><th>학급</th><th>번호</th><th>이름</th><th>완료 차시</th><th>제출 활동</th></tr></thead>
        <tbody>${tocRows}</tbody>
      </table>
    </div>`

  let isFirstPage = await appendHtmlBlockToPdf(pdf, coverHtml, true)

  for (let i = 0; i < total; i++) {
    const d = allStudentsData[i]
    onProgress?.({
      current: i,
      total,
      label: `통합 PDF 작성 중 (${i + 1}/${total}): ${d.student.class}반 ${d.student.number}번 ${d.student.name}`,
    })
    const headerHtml = renderStudentHeaderHtml(d)
    isFirstPage = await appendHtmlBlockToPdf(pdf, headerHtml + renderSessionCardHtml(sessions[0], d, { isPdfMode: true }), isFirstPage)
    for (let si = 1; si < sessions.length; si++) {
      isFirstPage = await appendHtmlBlockToPdf(pdf, renderSessionCardHtml(sessions[si], d, { isPdfMode: true }), isFirstPage)
    }
  }

  onProgress?.({ current: total, total, label: 'PDF 저장 중...' })
  pdf.save(`감염병_전체학생_통합포트폴리오_${new Date().toISOString().slice(0, 10)}.pdf`)
  onProgress?.({ current: total, total, label: '완료!' })
}

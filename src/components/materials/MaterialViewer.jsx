import { useState } from 'react'

export default function MaterialViewer({ material }) {
  const [modalOpen, setModalOpen] = useState(false)

  if (material.type === 'pdf') {
    return (
      <div style={styles.pdfCard}>
        <div style={styles.header}>
          <div style={styles.headerLeft}>
            <span style={{ fontSize: 24 }}>📄</span>
            <div>
              <div style={styles.title}>{material.title}</div>
              {material.description && (
                <div style={styles.desc}>{material.description}</div>
              )}
            </div>
          </div>
          <div style={styles.btnGroup}>
            <a
              href={material.url}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-primary btn-sm"
              style={{ textDecoration: 'none' }}
            >
              🔍 새 창에서 크게 보기
            </a>
            <a
              href={material.url}
              download
              className="btn btn-ghost btn-sm"
              style={{ textDecoration: 'none' }}
            >
              📥 다운로드
            </a>
          </div>
        </div>

        {/* 인라인 PDF 뷰어 */}
        <div style={styles.iframeWrap}>
          <iframe
            src={`${material.url}#toolbar=1&navpanes=0`}
            title={material.title}
            style={styles.iframe}
          />
        </div>
      </div>
    )
  }

  if (material.type === 'image') {
    return (
      <div style={styles.imgCard}>
        <div style={styles.header}>
          <div style={styles.headerLeft}>
            <span style={{ fontSize: 24 }}>🖼️</span>
            <div>
              <div style={styles.title}>{material.title}</div>
              {material.description && (
                <div style={styles.desc}>{material.description}</div>
              )}
            </div>
          </div>
          <button
            onClick={() => setModalOpen(true)}
            className="btn btn-ghost btn-sm"
          >
            🔍 사진 확대하기
          </button>
        </div>

        <div style={styles.imgWrap} onClick={() => setModalOpen(true)}>
          <img
            src={material.url}
            alt={material.title}
            style={styles.img}
            loading="lazy"
          />
          <div style={styles.imgOverlay}>클릭하면 크게 볼 수 있어요 🔍</div>
        </div>

        {/* 확대 모달 */}
        {modalOpen && (
          <div style={styles.modalOverlay} onClick={() => setModalOpen(false)}>
            <div style={styles.modalContent} onClick={(e) => e.stopPropagation()}>
              <div style={styles.modalHeader}>
                <span style={{ fontWeight: 900, fontSize: 16 }}>{material.title}</span>
                <button
                  onClick={() => setModalOpen(false)}
                  style={styles.closeBtn}
                >
                  ✕
                </button>
              </div>
              <img
                src={material.url}
                alt={material.title}
                style={styles.modalImg}
              />
            </div>
          </div>
        )}
      </div>
    )
  }

  return null
}

const styles = {
  pdfCard: {
    background: 'white',
    borderRadius: 16,
    padding: 18,
    marginBottom: 16,
    border: '1px solid rgba(255, 140, 105, 0.15)',
    boxShadow: '0 4px 16px rgba(0, 0, 0, 0.05)',
  },
  imgCard: {
    background: 'white',
    borderRadius: 16,
    padding: 18,
    marginBottom: 16,
    border: '1px solid rgba(255, 140, 105, 0.15)',
    boxShadow: '0 4px 16px rgba(0, 0, 0, 0.05)',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
    flexWrap: 'wrap',
    gap: 10,
  },
  headerLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
  },
  title: {
    fontWeight: 900,
    fontSize: 16,
    color: 'var(--text)',
  },
  desc: {
    fontSize: 13,
    color: 'var(--text-light)',
    marginTop: 2,
  },
  btnGroup: {
    display: 'flex',
    gap: 8,
    flexWrap: 'wrap',
  },
  iframeWrap: {
    width: '100%',
    height: 480,
    borderRadius: 12,
    overflow: 'hidden',
    border: '1px solid var(--border)',
    background: '#f9f9f9',
  },
  iframe: {
    width: '100%',
    height: '100%',
    border: 'none',
  },
  imgWrap: {
    width: '100%',
    position: 'relative',
    borderRadius: 12,
    overflow: 'hidden',
    cursor: 'pointer',
    background: '#FFF9F5',
    border: '1px solid var(--border)',
    textAlign: 'center',
  },
  img: {
    maxWidth: '100%',
    maxHeight: 460,
    objectFit: 'contain',
    display: 'inline-block',
  },
  imgOverlay: {
    position: 'absolute',
    bottom: 8,
    right: 12,
    background: 'rgba(0, 0, 0, 0.65)',
    color: 'white',
    padding: '4px 10px',
    borderRadius: 20,
    fontSize: 12,
    fontWeight: 600,
  },
  modalOverlay: {
    position: 'fixed',
    inset: 0,
    background: 'rgba(0, 0, 0, 0.75)',
    zIndex: 9999,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  modalContent: {
    background: 'white',
    borderRadius: 16,
    maxWidth: '90vw',
    maxHeight: '90vh',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
  },
  modalHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '12px 18px',
    borderBottom: '1px solid var(--border)',
  },
  closeBtn: {
    background: 'none',
    border: 'none',
    fontSize: 22,
    cursor: 'pointer',
    color: 'var(--text-light)',
  },
  modalImg: {
    maxWidth: '100%',
    maxHeight: 'calc(90vh - 60px)',
    objectFit: 'contain',
    padding: 10,
  },
}

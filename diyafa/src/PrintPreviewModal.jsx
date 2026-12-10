import { useRef, useState } from 'react'
import { Modal } from './ui.jsx'
import { Icon } from './icons.jsx'
import { buildPrinterTestHtml } from './p1p2Features.js'

/**
 * Safe Print Preview Modal (#47):
 * - Displays an isolated iframe (srcDoc, sandbox="allow-same-origin allow-modals")
 * - Supports switching paper format (A4 vs 80mm thermal) when onFormatChange or test-page mode is active
 * - Prints the preview iframe cleanly without leaving the current screen
 */
export default function PrintPreviewModal({
  title = 'Aperçu avant impression',
  html = '',
  lang = 'fr',
  hotelNameFr = '',
  hotelNameAr = '',
  isTestPage = false,
  onClose,
}) {
  const iframeRef = useRef(null)
  const [paper, setPaper] = useState('a4')

  const effectiveHtml = isTestPage
    ? buildPrinterTestHtml({ hotelNameFr, hotelNameAr, paper })
    : html

  function doPrint() {
    const win = iframeRef.current?.contentWindow
    if (win) {
      win.focus()
      win.print()
    }
  }

  const lblA4 = lang === 'ar' ? 'A4 عادي' : lang === 'en' ? 'A4 Standard' : 'Format A4'
  const lbl80 = lang === 'ar' ? 'حراري 80 مم' : lang === 'en' ? 'Thermal 80mm' : 'Thermique 80 mm'
  const lblPrint = lang === 'ar' ? 'طباعة' : lang === 'en' ? 'Print' : 'Imprimer'
  const lblClose = lang === 'ar' ? 'إغلاق' : lang === 'en' ? 'Close' : 'Fermer'

  return (
    <Modal
      wide
      title={title}
      onClose={onClose}
      footer={(
        <>
          <button type="button" className="btn ghost" onClick={onClose}>{lblClose}</button>
          <button type="button" className="btn gold" onClick={doPrint}>
            <Icon name="print" size={16} /> {lblPrint}
          </button>
        </>
      )}
    >
      {isTestPage && (
        <div className="row" style={{ marginBottom: 12, gap: 8 }}>
          <div className="tabs">
            <button type="button" className={paper === 'a4' ? 'on' : ''} onClick={() => setPaper('a4')}>{lblA4}</button>
            <button type="button" className={paper === '80mm' ? 'on' : ''} onClick={() => setPaper('80mm')}>{lbl80}</button>
          </div>
        </div>
      )}
      <div
        style={{
          border: '1px solid var(--border)',
          borderRadius: 10,
          overflow: 'hidden',
          background: '#f8fafc',
          height: '62vh',
          minHeight: 340,
        }}
      >
        <iframe
          ref={iframeRef}
          title={title}
          srcDoc={effectiveHtml}
          sandbox="allow-same-origin allow-modals"
          style={{ width: '100%', height: '100%', border: 0, background: '#fff' }}
        />
      </div>
    </Modal>
  )
}

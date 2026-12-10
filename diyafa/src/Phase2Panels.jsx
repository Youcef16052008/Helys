import { useMemo, useState } from 'react'
import { Icon } from './icons.jsx'
import { Field, Modal } from './ui.jsx'
import { useStore } from './store.jsx'
import { can } from './roles.js'
import { downloadText, formatDate, formatTime, money, todayISO } from './utils.js'
import {
  computeInventoryAudit,
  computeRecipeCost,
  computeTpeDaySummary,
  decreeDocLabel,
  evaluateComplianceDossier,
  exportStockAuditCsv,
  exportTpeReconciliationCsv,
  STOCK_UNITS,
} from './phase2Operations.js'
import {
  printApprovedRatesNotice,
  printFireSafetyNotice,
  printHouseRulesNotice,
  printTpeReconciliation,
} from './reports.js'

const EMPTY_LIST = []

function tr(lang, fr, en, ar) {
  return lang === 'ar' ? ar : lang === 'en' ? en : fr
}

// ── 2A. Décret exécutif n° 19-158 — Dossier d'Inspection & Affichages Obligatoires ──

export function Decree19158Panel() {
  const api = useStore()
  const { state } = api
  const lang = state.lang
  const today = state.today || todayISO()
  const canEdit = can(state.user?.role, 'settingsWrite')
  const dossier = useMemo(
    () => evaluateComplianceDossier(state.complianceDocs, today),
    [state.complianceDocs, today],
  )
  const [editing, setEditing] = useState(null)

  function openEdit(doc) {
    setEditing({
      code: doc.code,
      refNumber: doc.refNumber || '',
      authority: doc.authority || '',
      issueDate: doc.issueDate || '',
      expiryDate: doc.expiryDate || '',
      notes: doc.notes || '',
    })
  }

  function saveDoc(e) {
    e.preventDefault()
    if (!editing) return
    api.upsertComplianceDoc(editing)
    setEditing(null)
    api.toast('saved')
  }

  function statusPill(doc) {
    if (doc.status === 'valid') {
      return <span className="pill good">{tr(lang, 'Conforme', 'Valid', 'مطابق')}</span>
    }
    if (doc.status === 'expiring_soon') {
      return (
        <span className="pill warn">
          {tr(lang, `Expire dans ${doc.daysLeft} j`, `Expires in ${doc.daysLeft}d`, `تنتهي خلال ${doc.daysLeft} يوم`)}
        </span>
      )
    }
    if (doc.status === 'expired') {
      return (
        <span className="pill bad">
          {tr(lang, `Expiré (${Math.abs(doc.daysLeft)} j)`, `Expired (${Math.abs(doc.daysLeft)}d)`, `منتهية الصلاحية`)}
        </span>
      )
    }
    return <span className="pill">{tr(lang, 'À renseigner', 'Missing', 'ناقص')}</span>
  }

  return (
    <div>
      <div className="kpis four">
        <div className={`kpi ${dossier.totals.readinessPct >= 85 ? 'good' : dossier.totals.readinessPct >= 50 ? 'gold' : 'warn'}`}>
          <div className="lbl">{tr(lang, 'Score inspection 19-158', 'Inspection Readiness', 'جاهزية التفتيش 19-158')}</div>
          <div className="val num">{dossier.totals.readinessPct} %</div>
          <div className="sub">{dossier.totals.readyCount} / {dossier.totals.total} {tr(lang, 'pièces prêtes', 'docs ready', 'وثيقة جاهزة')}</div>
        </div>
        <div className="kpi good">
          <div className="lbl">{tr(lang, 'Certificats conformes', 'Valid Certificates', 'شهادات صالحة')}</div>
          <div className="val num">{dossier.totals.validCount}</div>
          <div className="sub">{tr(lang, 'En cours de validité', 'Up to date', 'سارية المفعول')}</div>
        </div>
        <div className={`kpi ${dossier.totals.expiringCount > 0 ? 'warn' : ''}`}>
          <div className="lbl">{tr(lang, 'À renouveler (≤ 30 j)', 'Expiring (≤ 30d)', 'للتجديد (≤ 30 يوم)')}</div>
          <div className="val num">{dossier.totals.expiringCount}</div>
          <div className="sub">{tr(lang, 'Protection Civile / Hygiène', 'Fire / Hygiene renewals', 'الحماية المدنية / النظافة')}</div>
        </div>
        <div className={`kpi ${(dossier.totals.expiredCount + dossier.totals.missingCount) > 0 ? 'bad' : 'good'}`}>
          <div className="lbl">{tr(lang, 'Expirés / Manquants', 'Expired / Missing', 'منتهية / ناقصة')}</div>
          <div className="val num">{dossier.totals.expiredCount + dossier.totals.missingCount}</div>
          <div className="sub">
            {dossier.totals.expiredCount} {tr(lang, 'expiré(s)', 'expired', 'منتهية')} · {dossier.totals.missingCount} {tr(lang, 'manquant(s)', 'missing', 'ناقصة')}
          </div>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <div className="card-h">
          <span>{tr(lang, 'Affichages obligatoires (Décret exécutif n° 19-158)', 'Mandatory Posted Notices (Decree 19-158)', 'الإعلانات الإجبارية (المرسوم 19-158)')}</span>
          <span className="tiny muted">{tr(lang, 'Format A4 prêt à encadrer (réception & chambres)', 'Print-ready A4 notices', 'نسخة A4 جاهزة للطباعة')}</span>
        </div>
        <div className="card-b row" style={{ flexWrap: 'wrap', gap: 10 }}>
          <button type="button" className="btn gold sm" onClick={() => printApprovedRatesNotice(state, lang)}>
            <Icon name="print" size={16} /> {tr(lang, 'Tarifs homologués (A4)', 'Approved Rates (A4)', 'التعريفات المصادق عليها')}
          </button>
          <button type="button" className="btn ghost sm" onClick={() => printHouseRulesNotice(state, lang)}>
            <Icon name="print" size={16} /> {tr(lang, 'Règlement intérieur (A4)', 'House Rules (A4)', 'النظام الداخلي')}
          </button>
          <button type="button" className="btn ghost sm" onClick={() => printFireSafetyNotice(state, lang)}>
            <Icon name="print" size={16} /> {tr(lang, 'Consignes incendie & évacuation (A4)', 'Fire Safety & Evacuation (A4)', 'تعليمات السلامة والإخلاء')}
          </button>
        </div>
      </div>

      <div className="card">
        <div className="card-h">
          <span>{tr(lang, 'Dossier réglementaire d’exploitation — Commission d’inspection', 'Regulatory Inspection Dossier', 'ملف المطابقة القانونية للتفتيش')}</span>
          <span className="tiny muted">{tr(lang, '7 pièces légales obligatoires', '7 mandatory documents', '7 وثائق إلزامية')}</span>
        </div>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>{tr(lang, 'Document réglementaire', 'Regulatory Document', 'الوثيقة القانونية')}</th>
                <th>{tr(lang, 'Référence / N°', 'Ref. Number', 'المرجع / الرقم')}</th>
                <th>{tr(lang, 'Autorité', 'Issuing Authority', 'الهيئة المصدرة')}</th>
                <th>{tr(lang, 'Délivré le', 'Issue Date', 'تاريخ الإصدار')}</th>
                <th>{tr(lang, 'Expiration', 'Expiry Date', 'تاريخ الانتهاء')}</th>
                <th>{tr(lang, 'Statut', 'Status', 'الحالة')}</th>
                <th className="right"></th>
              </tr>
            </thead>
            <tbody>
              {dossier.items.map((doc) => (
                <tr key={doc.code}>
                  <td>
                    <b>{decreeDocLabel(doc.code, lang)}</b>
                    {doc.notes && <div className="tiny muted">{doc.notes}</div>}
                  </td>
                  <td style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{doc.refNumber || '—'}</td>
                  <td>{doc.authority || '—'}</td>
                  <td style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{doc.issueDate ? formatDate(doc.issueDate, lang, { short: true }) : '—'}</td>
                  <td style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{doc.expiryDate ? formatDate(doc.expiryDate, lang, { short: true }) : (doc.periodic ? '—' : tr(lang, 'Permanent', 'Permanent', 'دائم'))}</td>
                  <td>{statusPill(doc)}</td>
                  <td className="right">
                    {canEdit && (
                      <button type="button" className="btn sm ghost" onClick={() => openEdit(doc)}>
                        {tr(lang, 'Mettre à jour', 'Edit', 'تحديث')}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {editing && (
        <Modal
          title={decreeDocLabel(editing.code, lang)}
          onClose={() => setEditing(null)}
          footer={(
            <>
              <button type="button" className="btn ghost" onClick={() => setEditing(null)}>{tr(lang, 'Annuler', 'Cancel', 'إلغاء')}</button>
              <button type="button" className="btn gold" onClick={saveDoc}>{tr(lang, 'Enregistrer', 'Save', 'حفظ')}</button>
            </>
          )}
        >
          <form className="fields" onSubmit={saveDoc}>
            <div className="fields two">
              <Field label={tr(lang, 'N° arrêté / certificat', 'Certificate / Decree Ref', 'رقم القرار أو الشهادة')}>
                <input
                  className="input"
                  value={editing.refNumber}
                  onChange={(e) => setEditing((x) => ({ ...x, refNumber: e.target.value }))}
                  placeholder="Ex. ARR-16/2025-0412"
                />
              </Field>
              <Field label={tr(lang, 'Autorité émettrice', 'Issuing Authority', 'الهيئة المصدرة')}>
                <input
                  className="input"
                  value={editing.authority}
                  onChange={(e) => setEditing((x) => ({ ...x, authority: e.target.value }))}
                />
              </Field>
            </div>
            <div className="fields two">
              <Field label={tr(lang, 'Date de délivrance', 'Issue Date', 'تاريخ الإصدار')}>
                <input
                  className="input"
                  type="date"
                  value={editing.issueDate}
                  onChange={(e) => setEditing((x) => ({ ...x, issueDate: e.target.value }))}
                />
              </Field>
              <Field label={tr(lang, 'Date d’expiration (si périodique)', 'Expiry Date (if periodic)', 'تاريخ الانتهاء')}>
                <input
                  className="input"
                  type="date"
                  value={editing.expiryDate}
                  onChange={(e) => setEditing((x) => ({ ...x, expiryDate: e.target.value }))}
                />
              </Field>
            </div>
            <Field label={tr(lang, 'Observations / emplacement classeur', 'Notes / Binder Location', 'ملاحظات')}>
              <input
                className="input"
                value={editing.notes}
                onChange={(e) => setEditing((x) => ({ ...x, notes: e.target.value }))}
                placeholder="Ex. Classeur bleu réception · copie scannée"
              />
            </Field>
          </form>
        </Modal>
      )}
    </div>
  )
}

// ── 2B. Économat F&B, Fiches Techniques & Détection du Coulage ───────────

export function EconomatStockPanel() {
  const api = useStore()
  const { state } = api
  const lang = state.lang
  const items = state.stockItems || EMPTY_LIST
  const moves = state.stockMoves || EMPTY_LIST
  const canDelete = can(state.user?.role, 'settingsWrite')

  const [itemModal, setItemModal] = useState(null)
  const [moveModal, setMoveModal] = useState(null)

  const totalValue = useMemo(
    () => items.reduce((s, i) => s + Math.round((Number(i.qty) || 0) * (Number(i.unitCost) || 0)), 0),
    [items],
  )
  const lowCount = useMemo(
    () => items.filter((i) => Number(i.minQty) > 0 && Number(i.qty) <= Number(i.minQty)).length,
    [items],
  )
  const monthWaste = useMemo(
    () => moves.filter((m) => m.type === 'waste').reduce((s, m) => s + Math.abs(Number(m.valueDelta) || 0), 0),
    [moves],
  )

  function saveItem(e) {
    e.preventDefault()
    if (!itemModal || !String(itemModal.name || '').trim()) return
    api.upsertStockItem(itemModal)
    setItemModal(null)
    api.toast('saved')
  }

  function saveMove(e) {
    e.preventDefault()
    if (!moveModal || !moveModal.stockItemId || !(Number(moveModal.qty) > 0)) return
    api.recordStockMove(moveModal)
    setMoveModal(null)
    api.toast('saved')
  }

  return (
    <div>
      <div className="kpis four">
        <div className="kpi gold">
          <div className="lbl">{tr(lang, 'Valeur stock économat', 'Stock Valuation', 'قيمة المخزون')}</div>
          <div className="val num">{money(totalValue, lang)}</div>
          <div className="sub">{items.length} {tr(lang, 'articles suivis', 'tracked items', 'مادة')}</div>
        </div>
        <div className={`kpi ${lowCount > 0 ? 'warn' : 'good'}`}>
          <div className="lbl">{tr(lang, 'Alertes stock bas', 'Low Stock Alerts', 'تنبيهات نقص المخزون')}</div>
          <div className="val num">{lowCount}</div>
          <div className="sub">{tr(lang, 'Sous le seuil min.', 'Below minimum', 'تحت الحد الأدنى')}</div>
        </div>
        <div className="kpi info">
          <div className="lbl">{tr(lang, 'Mouvements tracés', 'Logged Movements', 'الحركات المسجلة')}</div>
          <div className="val num">{moves.length}</div>
          <div className="sub">{tr(lang, 'Achats, ventes POS, pertes', 'Purchases, POS, waste', 'مشتريات ومبيعات')}</div>
        </div>
        <div className={`kpi ${monthWaste > 0 ? 'bad' : 'good'}`}>
          <div className="lbl">{tr(lang, 'Pertes déclarées', 'Declared Waste', 'التلف المصرح به')}</div>
          <div className="val num">{money(monthWaste, lang)}</div>
          <div className="sub">{tr(lang, 'Casse / péremption', 'Spoilage & waste', 'تلف وانتهاء الصلاحية')}</div>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <div className="card-h">
          <span>{tr(lang, 'Articles Économat & Cuisine', 'Stockroom & Kitchen Inventory', 'مواد المخزن والمطبخ')}</span>
          <div className="row">
            <button
              type="button"
              className="btn sm gold"
              onClick={() => setItemModal({ name: '', category: 'kitchen', unit: 'kg', qty: 0, minQty: 5, unitCost: 0, supplier: '' })}
            >
              + {tr(lang, 'Nouvel article', 'New Item', 'مادة جديدة')}
            </button>
          </div>
        </div>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>{tr(lang, 'Article', 'Item', 'المادة')}</th>
                <th>{tr(lang, 'Fournisseur', 'Supplier', 'المورد')}</th>
                <th className="right">{tr(lang, 'Stock théorique', 'Theoretical Stock', 'المخزون النظري')}</th>
                <th className="right">{tr(lang, 'Seuil min.', 'Min Qty', 'الحد الأدنى')}</th>
                <th className="right">{tr(lang, 'PMP / Unité', 'Avg Cost', 'التكلفة')}</th>
                <th className="right">{tr(lang, 'Valeur', 'Value', 'القيمة')}</th>
                <th className="right"></th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 && (
                <tr><td colSpan={7} className="muted">{tr(lang, 'Aucun article en économat. Ajoutez vos matières premières (viande, café, huile, boissons…).', 'No stock items yet.', 'لا توجد مواد بعد.')}</td></tr>
              )}
              {items.map((item) => {
                const low = Number(item.minQty) > 0 && Number(item.qty) <= Number(item.minQty)
                const val = Math.round((Number(item.qty) || 0) * (Number(item.unitCost) || 0))
                return (
                  <tr key={item.id}>
                    <td>
                      <b>{item.name}</b>
                      {low && <span className="pill warn" style={{ marginInlineStart: 8 }}>{tr(lang, 'Stock bas', 'Low', 'منخفض')}</span>}
                    </td>
                    <td>{item.supplier || '—'}</td>
                    <td className="right num"><b>{item.qty}</b> {item.unit}</td>
                    <td className="right num">{item.minQty} {item.unit}</td>
                    <td className="right num">{money(item.unitCost, lang)}</td>
                    <td className="right num"><b>{money(val, lang)}</b></td>
                    <td className="right">
                      <div className="row" style={{ justifyContent: 'flex-end', gap: 6 }}>
                        <button
                          type="button"
                          className="btn sm good"
                          onClick={() => setMoveModal({ stockItemId: item.id, type: 'purchase', qty: '', unitCost: item.unitCost, ref: '', note: '' })}
                        >
                          + {tr(lang, 'Achat', 'Buy', 'شراء')}
                        </button>
                        <button
                          type="button"
                          className="btn sm ghost"
                          onClick={() => setMoveModal({ stockItemId: item.id, type: 'waste', qty: '', unitCost: item.unitCost, ref: '', note: '' })}
                        >
                          − {tr(lang, 'Perte', 'Waste', 'تلف')}
                        </button>
                        <button type="button" className="btn sm ghost" onClick={() => setItemModal({ ...item })}>
                          {tr(lang, 'Modifier', 'Edit', 'تعديل')}
                        </button>
                        {canDelete && (
                          <button type="button" className="btn sm ghost" onClick={() => api.deleteStockItem(item.id)} aria-label="Supprimer">
                            <Icon name="trash" size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <div className="card-h">
          <span>{tr(lang, 'Journal des mouvements de stock', 'Stock Movement Ledger', 'سجل حركات المخزون')}</span>
          <span className="tiny muted">{tr(lang, 'Déduction automatique dès règlement POS', 'Auto-deducted on POS settlement', 'خصم تلقائي عند مبيعات المطعم')}</span>
        </div>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>{tr(lang, 'Date', 'Date', 'التاريخ')}</th>
                <th>{tr(lang, 'Article', 'Item', 'المادة')}</th>
                <th>{tr(lang, 'Type', 'Type', 'النوع')}</th>
                <th className="right">{tr(lang, 'Variation', 'Delta', 'التغير')}</th>
                <th className="right">{tr(lang, 'Valeur', 'Value', 'القيمة')}</th>
                <th>{tr(lang, 'Réf. / Note', 'Ref / Note', 'المرجع')}</th>
              </tr>
            </thead>
            <tbody>
              {moves.length === 0 && <tr><td colSpan={6} className="muted">—</td></tr>}
              {moves.slice(0, 30).map((m) => (
                <tr key={m.id}>
                  <td style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{formatDate(m.date, lang, { short: true })}{m.at ? ` · ${formatTime(m.at, lang)}` : ''}</td>
                  <td><b>{m.itemName}</b></td>
                  <td>
                    <span className={`pill ${m.type === 'purchase' ? 'good' : m.type === 'waste' ? 'bad' : m.type === 'sale_deduct' ? 'info' : 'warn'}`}>
                      {m.type === 'purchase' ? tr(lang, 'Achat', 'Purchase', 'شراء')
                        : m.type === 'sale_deduct' ? tr(lang, 'Vente POS', 'POS Sale', 'بيع مطعم')
                          : m.type === 'waste' ? tr(lang, 'Perte', 'Waste', 'تلف')
                            : tr(lang, 'Inventaire', 'Audit', 'جرد')}
                    </span>
                  </td>
                  <td className="right num" style={{ color: m.qtyDelta < 0 ? 'var(--bad)' : 'var(--good)', fontWeight: 700 }}>
                    {m.qtyDelta > 0 ? `+${m.qtyDelta}` : m.qtyDelta}
                  </td>
                  <td className="right num">{money(m.valueDelta, lang)}</td>
                  <td className="tiny muted">{[m.ref, m.note, m.userName].filter(Boolean).join(' · ') || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {itemModal && (
        <Modal
          title={itemModal.id ? tr(lang, 'Modifier l’article', 'Edit Stock Item', 'تعديل المادة') : tr(lang, 'Nouvel article économat', 'New Stock Item', 'مادة جديدة')}
          onClose={() => setItemModal(null)}
          footer={(
            <>
              <button type="button" className="btn ghost" onClick={() => setItemModal(null)}>{tr(lang, 'Annuler', 'Cancel', 'إلغاء')}</button>
              <button type="button" className="btn gold" onClick={saveItem}>{tr(lang, 'Enregistrer', 'Save', 'حفظ')}</button>
            </>
          )}
        >
          <form className="fields" onSubmit={saveItem}>
            <div className="fields two">
              <Field label={tr(lang, 'Désignation', 'Item Name', 'الاسم')}>
                <input className="input" value={itemModal.name} onChange={(e) => setItemModal((x) => ({ ...x, name: e.target.value }))} placeholder="Ex. Filet de bœuf, Café grains..." />
              </Field>
              <Field label={tr(lang, 'Unité', 'Unit', 'الوحدة')}>
                <select className="select" value={itemModal.unit} onChange={(e) => setItemModal((x) => ({ ...x, unit: e.target.value }))}>
                  {STOCK_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
              </Field>
            </div>
            <div className="fields three">
              <Field label={tr(lang, 'Stock initial / actuel', 'Current Stock', 'الكمية الحالية')}>
                <input className="input" type="number" step="0.01" min="0" value={itemModal.qty} onChange={(e) => setItemModal((x) => ({ ...x, qty: e.target.value }))} />
              </Field>
              <Field label={tr(lang, 'Seuil d’alerte min.', 'Min Alert Qty', 'الحد الأدنى')}>
                <input className="input" type="number" step="0.01" min="0" value={itemModal.minQty} onChange={(e) => setItemModal((x) => ({ ...x, minQty: e.target.value }))} />
              </Field>
              <Field label={tr(lang, 'Coût unitaire (DA)', 'Unit Cost (DA)', 'سعر الوحدة (دج)')}>
                <input className="input" type="number" step="0.01" min="0" value={itemModal.unitCost} onChange={(e) => setItemModal((x) => ({ ...x, unitCost: e.target.value }))} />
              </Field>
            </div>
            <Field label={tr(lang, 'Fournisseur habituel', 'Default Supplier', 'المورد')}>
              <input className="input" value={itemModal.supplier} onChange={(e) => setItemModal((x) => ({ ...x, supplier: e.target.value }))} placeholder="Ex. Boucherie Centrale / Grossiste..." />
            </Field>
          </form>
        </Modal>
      )}

      {moveModal && (
        <Modal
          title={moveModal.type === 'purchase' ? tr(lang, 'Entrée achat fournisseur', 'Record Supplier Purchase', 'تسجيل شراء') : tr(lang, 'Déclarer une perte / casse', 'Record Waste / Spoilage', 'تسجيل تلف')}
          onClose={() => setMoveModal(null)}
          footer={(
            <>
              <button type="button" className="btn ghost" onClick={() => setMoveModal(null)}>{tr(lang, 'Annuler', 'Cancel', 'إلغاء')}</button>
              <button type="button" className="btn gold" onClick={saveMove}>{tr(lang, 'Valider', 'Confirm', 'تأكيد')}</button>
            </>
          )}
        >
          <form className="fields" onSubmit={saveMove}>
            <div className="fields two">
              <Field label={tr(lang, 'Quantité', 'Quantity', 'الكمية')}>
                <input className="input" type="number" step="0.01" min="0" value={moveModal.qty} onChange={(e) => setMoveModal((x) => ({ ...x, qty: e.target.value }))} />
              </Field>
              {moveModal.type === 'purchase' && (
                <Field label={tr(lang, 'Prix unitaire achat (DA)', 'Purchase Unit Cost (DA)', 'سعر الشراء للوحدة')}>
                  <input className="input" type="number" step="0.01" min="0" value={moveModal.unitCost} onChange={(e) => setMoveModal((x) => ({ ...x, unitCost: e.target.value }))} />
                </Field>
              )}
            </div>
            <div className="fields two">
              <Field label={tr(lang, 'N° Bon de livraison / Facture', 'Delivery Note / Ref', 'رقم الفاتورة / الوصل')}>
                <input className="input" value={moveModal.ref} onChange={(e) => setMoveModal((x) => ({ ...x, ref: e.target.value }))} placeholder="Ex. BL-2026-088" />
              </Field>
              <Field label={tr(lang, 'Motif / Observation', 'Note', 'ملاحظة')}>
                <input className="input" value={moveModal.note} onChange={(e) => setMoveModal((x) => ({ ...x, note: e.target.value }))} />
              </Field>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}

export function RecipesAndShrinkagePanel() {
  const api = useStore()
  const { state } = api
  const lang = state.lang
  const fbServices = (state.services || EMPTY_LIST).filter((s) => s.group === 'fb')
  const stockItems = state.stockItems || EMPTY_LIST
  const recipes = state.recipes || EMPTY_LIST

  const [selServiceId, setSelServiceId] = useState(fbServices[0]?.id || '')
  const [ingStockId, setIngStockId] = useState(stockItems[0]?.id || '')
  const [ingQty, setIngQty] = useState('')
  const [countedMap, setCountedMap] = useState({})
  const [invRef, setInvRef] = useState('')

  const activeService = fbServices.find((s) => s.id === selServiceId) || fbServices[0] || null
  const activeRecipe = recipes.find((r) => r.serviceId === activeService?.id) || null
  const activeCost = computeRecipeCost(activeRecipe, stockItems, activeService?.price || 0)
  const audit = useMemo(
    () => computeInventoryAudit(stockItems, countedMap),
    [stockItems, countedMap],
  )

  function addIngredient() {
    if (!activeService) return
    const targetId = ingStockId || stockItems[0]?.id
    const q = Number(ingQty)
    if (!targetId || !(q > 0)) return
    const current = activeRecipe?.ingredients || []
    const next = current.some((i) => i.stockItemId === targetId)
      ? current.map((i) => (i.stockItemId === targetId ? { ...i, qty: q } : i))
      : [...current, { stockItemId: targetId, qty: q }]
    api.upsertRecipe({
      serviceId: activeService.id,
      serviceName: activeService.nameFr,
      ingredients: next,
    })
    setIngQty('')
    api.toast('saved')
  }

  function removeIngredient(stockItemId) {
    if (!activeService || !activeRecipe) return
    api.upsertRecipe({
      serviceId: activeService.id,
      serviceName: activeService.nameFr,
      ingredients: (activeRecipe.ingredients || []).filter((i) => i.stockItemId !== stockItemId),
    })
  }

  function commitAudit() {
    api.commitInventoryCount(countedMap, invRef || `INV-${state.today || todayISO()}`)
    setCountedMap({})
    setInvRef('')
    api.toast('saved')
  }

  function exportAudit() {
    downloadText(`helys-coulage-${state.today || todayISO()}.csv`, exportStockAuditCsv(audit, lang), 'text/csv;charset=utf-8')
    api.toast('excelOk')
  }

  return (
    <div className="fields" style={{ gap: 16 }}>
      <div className="card">
        <div className="card-h">
          <span>{tr(lang, 'Fiches techniques cuisine & Ratio matière (Food Cost)', 'Kitchen Recipes & Food Cost Ratio', 'البطاقات التقنية ونسبة التكلفة')}</span>
          <span className="tiny muted">{tr(lang, 'Déduction automatique du stock lors des ventes POS', 'Auto-deducts stock on POS sales', 'خصم تلقائي من المخزون عند البيع')}</span>
        </div>
        <div className="card-b fields">
          <div className="fields two">
            <Field label={tr(lang, 'Plat / Prestation carte F&B', 'Menu Item (F&B)', 'الطبق / الخدمة')}>
              <select className="select" value={activeService?.id || ''} onChange={(e) => setSelServiceId(e.target.value)}>
                {fbServices.map((s) => (
                  <option key={s.id} value={s.id}>{lang === 'ar' ? s.nameAr : s.nameFr} · {money(s.price, lang)}</option>
                ))}
              </select>
            </Field>
            <div className="folio-box" style={{ margin: 0 }}>
              <div className="folio-line">
                <span>{tr(lang, 'Coût matière', 'Material Cost', 'تكلفة المواد')}</span>
                <b className="num">{money(activeCost.materialCost, lang)}</b>
              </div>
              <div className="folio-line">
                <span>{tr(lang, 'Ratio matière (Food Cost)', 'Food Cost %', 'نسبة التكلفة')}</span>
                <b className="num" style={{ color: activeCost.highFoodCost ? 'var(--bad)' : 'var(--good)' }}>
                  {activeCost.foodCostPct} %
                </b>
              </div>
              <div className="folio-line total">
                <span>{tr(lang, 'Marge brute', 'Gross Margin', 'الهامش الإجمالي')}</span>
                <b className="num">{money(activeCost.grossMargin, lang)} ({activeCost.marginPct} %)</b>
              </div>
            </div>
          </div>

          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>{tr(lang, 'Ingrédient', 'Ingredient', 'المكون')}</th>
                  <th className="right">{tr(lang, 'Quantité / portion', 'Qty / portion', 'الكمية')}</th>
                  <th className="right">{tr(lang, 'Coût unitaire', 'Unit Cost', 'التكلفة')}</th>
                  <th className="right">{tr(lang, 'Coût ligne', 'Line Cost', 'التكلفة الإجمالية')}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {activeCost.lines.length === 0 && (
                  <tr><td colSpan={5} className="muted">{tr(lang, 'Aucun ingrédient lié à ce plat.', 'No ingredients linked yet.', 'لا توجد مكونات مرتبطة.')}</td></tr>
                )}
                {activeCost.lines.map((l) => (
                  <tr key={l.stockItemId}>
                    <td><b>{l.name}</b></td>
                    <td className="right num">{l.qty} {l.unit}</td>
                    <td className="right num">{money(l.unitCost, lang)}</td>
                    <td className="right num"><b>{money(l.lineCost, lang)}</b></td>
                    <td className="right">
                      <button type="button" className="btn sm ghost" onClick={() => removeIngredient(l.stockItemId)}>×</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {stockItems.length > 0 && activeService && (
            <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
              <select className="select" style={{ flex: 1, minWidth: 180 }} value={ingStockId || stockItems[0]?.id || ''} onChange={(e) => setIngStockId(e.target.value)}>
                {stockItems.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.unit} · {money(i.unitCost, lang)})</option>)}
              </select>
              <input
                className="input"
                type="number"
                step="0.01"
                min="0"
                style={{ width: 130 }}
                placeholder={tr(lang, 'Qté / portion', 'Qty', 'الكمية')}
                value={ingQty}
                onChange={(e) => setIngQty(e.target.value)}
              />
              <button type="button" className="btn sm gold" onClick={addIngredient}>
                + {tr(lang, 'Ajouter à la fiche', 'Add to Recipe', 'إضافة للبطاقة')}
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="card">
        <div className="card-h">
          <span>{tr(lang, 'Inventaire physique & Détection du coulage', 'Physical Count & Shrinkage Detection', 'الجرد الفعلي وكشف الفاقد')}</span>
          <div className="row">
            <button type="button" className="btn sm ghost" onClick={exportAudit}>
              <Icon name="download" size={14} /> Excel
            </button>
            <button
              type="button"
              className="btn sm gold"
              disabled={audit.rows.every((r) => !r.hasCount || r.varianceQty === 0)}
              onClick={commitAudit}
            >
              {tr(lang, 'Valider l’inventaire', 'Commit Inventory Count', 'اعتماد الجرد')}
            </button>
          </div>
        </div>
        <div className="card-b">
          <div className="kpis four" style={{ marginBottom: 12 }}>
            <div className="kpi">
              <div className="lbl">{tr(lang, 'Valeur théorique', 'Theoretical Value', 'القيمة النظرية')}</div>
              <div className="val num">{money(audit.totals.totalTheoreticalValue, lang)}</div>
            </div>
            <div className="kpi info">
              <div className="lbl">{tr(lang, 'Valeur physique comptée', 'Physical Value', 'القيمة الفعلية')}</div>
              <div className="val num">{money(audit.totals.totalRealValue, lang)}</div>
            </div>
            <div className={`kpi ${audit.totals.totalShrinkageValue > 0 ? 'bad' : 'good'}`}>
              <div className="lbl">{tr(lang, 'Coulage détecté', 'Detected Shrinkage', 'الفاقد المكتشف')}</div>
              <div className="val num">{money(audit.totals.totalShrinkageValue, lang)}</div>
            </div>
            <div className={`kpi ${audit.totals.anomalyCount > 0 ? 'bad' : 'good'}`}>
              <div className="lbl">{tr(lang, 'Anomalies (> 3 %)', 'Anomalies (> 3%)', 'شذوذ (> 3%)')}</div>
              <div className="val num">{audit.totals.anomalyCount}</div>
            </div>
          </div>

          <div className="row" style={{ marginBottom: 10 }}>
            <input
              className="input"
              style={{ maxWidth: 320 }}
              placeholder={tr(lang, 'Référence inventaire (ex. INV-FIN-MOIS)', 'Inventory Ref', 'مرجع الجرد')}
              value={invRef}
              onChange={(e) => setInvRef(e.target.value)}
            />
          </div>

          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>{tr(lang, 'Article', 'Item', 'المادة')}</th>
                  <th className="right">{tr(lang, 'Théorique', 'Theoretical', 'نظري')}</th>
                  <th className="right">{tr(lang, 'Compté (Réel)', 'Counted (Real)', 'فعلي')}</th>
                  <th className="right">{tr(lang, 'Écart qté', 'Var. Qty', 'الفرق')}</th>
                  <th className="right">{tr(lang, 'Écart %', 'Var. %', 'النسبة')}</th>
                  <th className="right">{tr(lang, 'Écart valeur', 'Var. Value', 'قيمة الفرق')}</th>
                  <th>{tr(lang, 'Alerte', 'Alert', 'تنبيه')}</th>
                </tr>
              </thead>
              <tbody>
                {audit.rows.length === 0 && (
                  <tr><td colSpan={7} className="muted">{tr(lang, 'Ajoutez d’abord des articles dans l’onglet Économat & Stocks.', 'Add stock items first.', 'أضف مواد في المخزن أولاً.')}</td></tr>
                )}
                {audit.rows.map((r) => (
                  <tr key={r.stockItemId}>
                    <td><b>{r.name}</b> <span className="tiny muted">({r.unit})</span></td>
                    <td className="right num">{r.theoreticalQty}</td>
                    <td className="right">
                      <input
                        className="input"
                        type="number"
                        step="0.01"
                        min="0"
                        style={{ width: 96, textAlign: 'end' }}
                        placeholder={String(r.theoreticalQty)}
                        value={countedMap[r.stockItemId] ?? ''}
                        onChange={(e) => setCountedMap((m) => ({ ...m, [r.stockItemId]: e.target.value }))}
                      />
                    </td>
                    <td className="right num" style={{ color: r.varianceQty < 0 ? 'var(--bad)' : r.varianceQty > 0 ? 'var(--good)' : undefined }}>
                      {r.varianceQty > 0 ? `+${r.varianceQty}` : r.varianceQty}
                    </td>
                    <td className="right num">{r.variancePct} %</td>
                    <td className="right num" style={{ color: r.varianceValue < 0 ? 'var(--bad)' : undefined, fontWeight: r.varianceValue !== 0 ? 700 : 400 }}>
                      {money(r.varianceValue, lang)}
                    </td>
                    <td>
                      {r.anomaly ? (
                        <span className="pill bad">{tr(lang, 'Coulage !', 'Shrinkage!', 'فاقد !')}</span>
                      ) : r.hasCount && r.varianceQty === 0 ? (
                        <span className="pill good">OK</span>
                      ) : (
                        <span className="tiny muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  )
}

// ── 2C. Rapprochement Monétique TPE (CIB / Edahabia / SATIM) ─────────────

export function TpeReconciliationCard({ day }) {
  const api = useStore()
  const { state } = api
  const lang = state.lang
  const summary = useMemo(() => computeTpeDaySummary(state, day), [state, day])
  const history = state.tpeReconciliations || []

  const existing = summary.reconciliation
  const [terminalId, setTerminalId] = useState(existing?.terminalId || 'TPE-01')
  const [batchRef, setBatchRef] = useState(existing?.batchRef || '')
  const [cibTotal, setCibTotal] = useState(existing ? String(existing.cibTotal) : '')
  const [edahabiaTotal, setEdahabiaTotal] = useState(existing ? String(existing.edahabiaTotal) : '')
  const [txCount, setTxCount] = useState(existing ? String(existing.txCount) : String(summary.systemTxCount || ''))
  const [note, setNote] = useState(existing?.note || '')

  const liveBatch = Math.round((Number(cibTotal) || 0) + (Number(edahabiaTotal) || 0))
  const liveVariance = Math.round(liveBatch - summary.systemCardTotal)

  function submitTpe(e) {
    e.preventDefault()
    api.saveTpeReconciliation({
      date: day,
      terminalId,
      batchRef,
      cibTotal: Number(cibTotal) || 0,
      edahabiaTotal: Number(edahabiaTotal) || 0,
      txCount: Number(txCount) || 0,
      note,
    })
    api.toast('saved')
  }

  function exportCsv() {
    downloadText(`helys-tpe-${day}.csv`, exportTpeReconciliationCsv(history, lang), 'text/csv;charset=utf-8')
    api.toast('excelOk')
  }

  return (
    <div className="card" style={{ marginTop: 12 }}>
      <div className="card-h">
        <span>{tr(lang, 'Rapprochement TPE (CIB / Edahabia / SATIM)', 'Card Terminal Reconciliation (CIB / Edahabia)', 'مطابقة جهاز الدفع الإلكتروني (CIB / الذهبية)')}</span>
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="btn sm ghost" onClick={exportCsv}>
            <Icon name="download" size={14} /> Excel
          </button>
          <button type="button" className="btn sm ghost" onClick={() => printTpeReconciliation(state, summary, lang)}>
            <Icon name="print" size={14} /> {tr(lang, 'Fiche TPE', 'Print TPE', 'طباعة')}
          </button>
        </div>
      </div>
      <div className="card-b fields">
        <div className="kpis four">
          <div className="kpi info">
            <div className="lbl">{tr(lang, 'Encaissements carte HELYS', 'HELYS Card Payments', 'المدفوعات بالبطاقة')}</div>
            <div className="val num">{money(summary.systemCardTotal, lang)}</div>
            <div className="sub">
              {summary.systemTxCount} {tr(lang, 'op.', 'tx', 'عملية')} · {tr(lang, 'Ch.', 'Rooms', 'غرف')} {money(summary.breakdown.stays, lang)} · POS {money(summary.breakdown.restaurant, lang)}
            </div>
          </div>
          <div className="kpi gold">
            <div className="lbl">{tr(lang, 'Total Ticket Z TPE', 'TPE Z-Batch Total', 'إجمالي تذكرة Z')}</div>
            <div className="val num">{money(liveBatch, lang)}</div>
            <div className="sub">CIB {money(Number(cibTotal) || 0, lang)} · Edahabia {money(Number(edahabiaTotal) || 0, lang)}</div>
          </div>
          <div className={`kpi ${liveVariance === 0 ? 'good' : 'bad'}`}>
            <div className="lbl">{tr(lang, 'Écart TPE (Lot − HELYS)', 'TPE Variance', 'الفارق')}</div>
            <div className="val num">{money(liveVariance, lang)}</div>
            <div className="sub">
              {liveVariance === 0 ? tr(lang, 'Équilibré', 'Balanced', 'متطابق') : tr(lang, 'Écart à justifier', 'Needs check', 'يحتاج مراجعة')}
            </div>
          </div>
          <div className={`kpi ${summary.status === 'balanced' ? 'good' : summary.status === 'mismatch' ? 'bad' : ''}`}>
            <div className="lbl">{tr(lang, 'Statut journée TPE', 'TPE Day Status', 'حالة اليوم')}</div>
            <div className="val" style={{ fontSize: 18 }}>
              {summary.status === 'balanced' ? tr(lang, 'Rapproché OK', 'Reconciled OK', 'تمت المطابقة')
                : summary.status === 'mismatch' ? tr(lang, 'Écart signalé', 'Mismatch', 'يوجد فارق')
                  : summary.status === 'no_card_tx' ? tr(lang, 'Aucune op. carte', 'No card tx', 'لا توجد عمليات')
                    : tr(lang, 'À rapprocher', 'Pending', 'قيد الانتظار')}
            </div>
            <div className="sub">{formatDate(day, lang, { short: true })}</div>
          </div>
        </div>

        <form className="fields" onSubmit={submitTpe}>
          <div className="fields three">
            <Field label={tr(lang, 'Total CIB (Ticket Z)', 'CIB Total (DA)', 'إجمالي CIB')}>
              <input className="input" type="number" min="0" value={cibTotal} onChange={(e) => setCibTotal(e.target.value)} placeholder="0" />
            </Field>
            <Field label={tr(lang, 'Total Edahabia (Ticket Z)', 'Edahabia Total (DA)', 'إجمالي الذهبية')}>
              <input className="input" type="number" min="0" value={edahabiaTotal} onChange={(e) => setEdahabiaTotal(e.target.value)} placeholder="0" />
            </Field>
            <Field label={tr(lang, 'Nb transactions TPE', 'TPE Tx Count', 'عدد العمليات')}>
              <input className="input" type="number" min="0" value={txCount} onChange={(e) => setTxCount(e.target.value)} placeholder="0" />
            </Field>
          </div>
          <div className="fields three">
            <Field label={tr(lang, 'N° Terminal TPE', 'Terminal ID', 'رقم الجهاز')}>
              <input className="input" value={terminalId} onChange={(e) => setTerminalId(e.target.value)} placeholder="TPE-01" />
            </Field>
            <Field label={tr(lang, 'N° Lot / Remise bancaire', 'Batch / Slip Ref', 'رقم الدفعة')}>
              <input className="input" value={batchRef} onChange={(e) => setBatchRef(e.target.value)} placeholder="LOT-2026-042" />
            </Field>
            <Field label={tr(lang, 'Observation / justification écart', 'Note / Variance Reason', 'ملاحظة')}>
              <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex. Commission SATIM ou double passage" />
            </Field>
          </div>
          <div className="row">
            <button type="submit" className="btn gold sm">
              {tr(lang, 'Enregistrer le rapprochement TPE', 'Save TPE Reconciliation', 'حفظ مطابقة TPE')}
            </button>
          </div>
        </form>

        {history.length > 0 && (
          <div className="table-wrap" style={{ marginTop: 8 }}>
            <table className="data">
              <thead>
                <tr>
                  <th>{tr(lang, 'Date', 'Date', 'التاريخ')}</th>
                  <th>{tr(lang, 'Terminal / Lot', 'Terminal / Batch', 'الجهاز / الدفعة')}</th>
                  <th className="right">CIB</th>
                  <th className="right">Edahabia</th>
                  <th className="right">{tr(lang, 'Total TPE', 'TPE Total', 'إجمالي TPE')}</th>
                  <th className="right">{tr(lang, 'Total HELYS', 'HELYS Total', 'إجمالي النظام')}</th>
                  <th className="right">{tr(lang, 'Écart', 'Variance', 'الفارق')}</th>
                  <th>{tr(lang, 'Statut', 'Status', 'الحالة')}</th>
                </tr>
              </thead>
              <tbody>
                {history.slice(0, 10).map((r) => (
                  <tr key={r.id}>
                    <td style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}><b>{formatDate(r.date, lang, { short: true })}</b></td>
                    <td>{r.terminalId || '—'}{r.batchRef ? ` · ${r.batchRef}` : ''}</td>
                    <td className="right num">{money(r.cibTotal, lang)}</td>
                    <td className="right num">{money(r.edahabiaTotal, lang)}</td>
                    <td className="right num"><b>{money(r.batchTotal, lang)}</b></td>
                    <td className="right num">{money(r.systemTotal, lang)}</td>
                    <td className="right num" style={{ color: r.variance !== 0 ? 'var(--bad)' : 'var(--good)', fontWeight: 700 }}>
                      {money(r.variance, lang)}
                    </td>
                    <td>
                      <span className={`pill ${r.status === 'balanced' ? 'good' : 'bad'}`}>
                        {r.status === 'balanced' ? tr(lang, 'Équilibré', 'Balanced', 'متطابق') : tr(lang, 'Écart', 'Mismatch', 'فارق')}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

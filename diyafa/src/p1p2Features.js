/**
 * HELYS Wave B (P1/P2) — Reception, Notes, Printing, Filters, Occupancy & Onboarding Logic:
 * - #31 Guided Check-in checklist (never auto-records payment)
 * - #32 Guided Check-out checklist
 * - #41 Role-scoped notes (ops / billing / management) enforced in logic & UI
 * - #47 Safe printer test page (FR + AR RTL + A4 / 80mm thermal CSS)
 * - #53 Explicit occupancy formula breakdown (excludes OOO & staff/depot)
 * - #67 Per-user remembered filters
 * - #73 Interactive role-based onboarding checklist
 */

import { coveringTonight, isGuestRoom } from './utils.js'

// ── #31 Check-in Checklist (zero auto-payment!) ───────────────────────────
export function buildCheckInChecklist(res, guest, room, settings = {}) {
  const hasId = Boolean(guest?.idNumber && String(guest.idNumber).trim().length >= 3)
  const hasNationality = Boolean(guest?.nationality && String(guest.nationality).trim())
  const occupantsCount = Math.max(1, (Number(res?.adults) || 1) + (Number(res?.children) || 0))
  const recordedOccupants = Array.isArray(res?.occupants) && res.occupants.length > 0
    ? res.occupants.length
    : (guest?.lastName ? 1 : 0)
  const roomReady = room?.condition === 'ready' || room?.condition === 'inspected'
  const isForeign = hasNationality && !/alg[ée]r|dz|الجزائر/i.test(String(guest.nationality))
  const policeNeeded = Boolean(isForeign || settings?.requirePoliceCheck)

  return [
    {
      id: 'identity',
      labelKey: 'chkIdentity',
      done: hasId && hasNationality,
      required: false,
      tone: hasId && hasNationality ? 'good' : 'warn',
    },
    {
      id: 'occupants',
      labelKey: 'chkOccupants',
      done: recordedOccupants >= 1,
      meta: `${recordedOccupants}/${occupantsCount}`,
      required: false,
      tone: recordedOccupants >= occupantsCount ? 'good' : 'info',
    },
    {
      id: 'room_ready',
      labelKey: 'chkRoomReady',
      done: roomReady,
      required: room?.condition === 'ooo',
      tone: room?.condition === 'ooo' ? 'bad' : roomReady ? 'good' : 'warn',
    },
    {
      id: 'police_form',
      labelKey: 'chkPoliceForm',
      done: Boolean(res?.foreignDeclaredAt) || !policeNeeded,
      required: false,
      tone: !policeNeeded || res?.foreignDeclaredAt ? 'good' : 'warn',
    },
  ]
}

// ── #32 Check-out Checklist ───────────────────────────────────────────────
export function buildCheckOutChecklist(res, folio, room) {
  const due = Number(folio?.due) || 0
  const hasInvoiceOrReceipt = Boolean(res?.invoiceNo || (res?.payments || []).length > 0)
  return [
    {
      id: 'extras_checked',
      labelKey: 'chkExtrasVerified',
      done: true,
      meta: `${(res?.charges || []).length}`,
      tone: 'info',
    },
    {
      id: 'balance_settled',
      labelKey: 'chkBalanceSettled',
      done: due <= 0,
      meta: due > 0 ? due : 0,
      tone: due <= 0 ? 'good' : 'warn',
    },
    {
      id: 'document_issued',
      labelKey: 'chkDocumentIssued',
      done: hasInvoiceOrReceipt,
      tone: hasInvoiceOrReceipt ? 'good' : 'info',
    },
    {
      id: 'hk_handoff',
      labelKey: 'chkHkHandoff',
      done: Boolean(room?.id),
      tone: 'good',
    },
  ]
}

// ── #41 Role-Scoped Notes (RBAC enforced in logic!) ───────────────────────
export const NOTE_SCOPES = ['ops', 'billing', 'management']

const SCOPE_VIEW_ROLES = {
  ops: new Set(['admin', 'manager', 'reception', 'housekeeping', 'maintenance', 'restaurant']),
  billing: new Set(['admin', 'manager', 'reception', 'accountant']),
  management: new Set(['admin', 'manager']),
}

const SCOPE_EDIT_ROLES = {
  ops: new Set(['admin', 'manager', 'reception', 'housekeeping', 'maintenance']),
  billing: new Set(['admin', 'manager', 'reception', 'accountant']),
  management: new Set(['admin', 'manager']),
}

export function canViewNoteScope(role, scope) {
  const set = SCOPE_VIEW_ROLES[scope]
  return Boolean(set && set.has(role))
}

export function canEditNoteScope(role, scope) {
  const set = SCOPE_EDIT_ROLES[scope]
  return Boolean(set && set.has(role))
}

export function filterVisibleNotes(notes, role) {
  if (!Array.isArray(notes)) return []
  return notes.filter((n) => n && typeof n === 'object' && canViewNoteScope(role, n.scope || 'ops'))
}

// ── #53 Explicit Occupancy Formula Breakdown ──────────────────────────────
export function occupancyBreakdown(state, day = state?.today) {
  const rooms = Array.isArray(state?.rooms) ? state.rooms : []
  const totalRooms = rooms.length
  const guestRooms = rooms.filter(isGuestRoom)
  const staffOrDepot = totalRooms - guestRooms.length
  const oooRooms = guestRooms.filter((r) => r.condition === 'ooo').length
  const sellableRooms = Math.max(0, guestRooms.length - oooRooms)
  const occupied = coveringTonight(state?.reservations || [], day)
  const occupiedIds = new Set(occupied.map((r) => r.roomId))
  const occupiedRooms = guestRooms.filter((r) => r.condition !== 'ooo' && occupiedIds.has(r.id)).length
  const ratePct = sellableRooms > 0 ? Math.round((occupiedRooms / sellableRooms) * 100) : 0

  return {
    totalRooms,
    staffOrDepot,
    oooRooms,
    sellableRooms,
    occupiedRooms,
    ratePct,
  }
}

// ── #67 Per-User Saved Filters ────────────────────────────────────────────
const FILTER_PREFIX = 'helys_user_filters_v1'

export function loadUserFilters(userId, pageKey, defaults = {}, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  if (!storage || !userId || !pageKey) return { ...defaults }
  try {
    const raw = JSON.parse(storage.getItem(`${FILTER_PREFIX}:${userId}:${pageKey}`) || 'null')
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...defaults }
    return { ...defaults, ...raw }
  } catch {
    return { ...defaults }
  }
}

export function saveUserFilters(userId, pageKey, filters, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  if (!storage || !userId || !pageKey) return
  try {
    storage.setItem(`${FILTER_PREFIX}:${userId}:${pageKey}`, JSON.stringify(filters || {}))
  } catch { /* ignore quota */ }
}

// ── #73 Interactive Role Learning Checklists ──────────────────────────────
const LEARNING_PREFIX = 'helys_learning_v1'

const ROLE_CHECKLISTS = {
  reception: [
    { id: 'rec_new_res', fr: 'Créer une réservation et vérifier la disponibilité sur le planning', en: 'Create a reservation and verify availability on the calendar', ar: 'إنشاء حجز والتحقق من التوفر في التخطيط' },
    { id: 'rec_checkin', fr: 'Effectuer un check-in sans enregistrer de paiement automatique', en: 'Complete a check-in without auto-recording payment', ar: 'إتمام تسجيل الوصول دون تسجيل دفع تلقائي' },
    { id: 'rec_police', fr: 'Compléter et imprimer une fiche police / étranger', en: 'Complete and print a police / foreign guest form', ar: 'استكمال وطباعة ورقة الشرطة / الأجنبي' },
    { id: 'rec_pay', fr: 'Encaisser un paiement partiel (espèces / TPE / chèque) et imprimer un reçu', en: 'Record a partial payment (cash / card / cheque) and print a receipt', ar: 'تسجيل دفعة جزئية (نقداً / بطاقة / شيك) وطباعة وصل' },
    { id: 'rec_close', fr: 'Clôturer la caisse du jour et vérifier l’écart théorique / compté', en: 'Close the daily cash shift and verify expected vs counted balance', ar: 'إقفال صندوق اليوم والتحقق من الفارق النظري والفعلي' },
  ],
  admin: [
    { id: 'adm_setup', fr: 'Configurer les coordonnées légales (RC, NIF, NIS, AI), TVA et taxe de séjour', en: 'Configure legal IDs (RC, NIF, NIS, AI), VAT, and stay tax', ar: 'إعداد البيانات القانونية (RC, NIF, NIS, AI) والضرائب' },
    { id: 'adm_backup', fr: 'Télécharger une sauvegarde chiffrée et conserver la clé de récupération', en: 'Download an encrypted backup and store the recovery key safely', ar: 'تنزيل نسخة احتياطية مشفرة وحفظ مفتاح الاسترجاع' },
    { id: 'adm_hub', fr: 'Vérifier l’écran Santé locale et la connexion du Hub LAN SQLite V2', en: 'Check the Local Health screen and V2 SQLite LAN Hub status', ar: 'مراجعة شاشة الصحة المحلية وحالة خادم الشبكة المحلية V2' },
    { id: 'adm_rates', fr: 'Valider les périodes de tarifs saisonniers et week-end', en: 'Approve seasonal and weekend rate periods', ar: 'اعتماد فترات الأسعار الموسمية ونهاية الأسبوع' },
    { id: 'adm_audit', fr: 'Consulter le journal d’audit et les rapports G50 / créances échues', en: 'Review the audit log, G50 tax report, and aged receivables', ar: 'مراجعة سجل العمليات وتقارير G50 والمستحقات المتأخرة' },
  ],
  manager: [
    { id: 'mgr_rates', fr: 'Approuver les tarifs saisonniers et contrôler les remises accordées', en: 'Approve seasonal rates and review applied discounts', ar: 'اعتماد الأسعار الموسمية ومراجعة التخفيضات' },
    { id: 'mgr_hk', fr: 'Superviser le tableau ménage et valider le statut Inspectée', en: 'Supervise the housekeeping board and verify Inspected status', ar: 'الإشراف على لوحة التدبير واعتماد حالة «تم الفحص»' },
    { id: 'mgr_maint', fr: 'Suivre les pannes maintenance et chambres hors service', en: 'Track maintenance tickets and out-of-order rooms', ar: 'متابعة بلاغات الصيانة والغرف خارج الخدمة' },
    { id: 'mgr_reports', fr: 'Comparer chiffre d’affaires, encaissé et reste dû par période', en: 'Compare revenue, collected cash, and outstanding balance by period', ar: 'مقارنة رقم الأعمال والمحصّل والمتبقي حسب الفترة' },
  ],
  accountant: [
    { id: 'acc_g50', fr: 'Générer le récapitulatif mensuel G50 (TVA, taxe de séjour, timbre 2026)', en: 'Generate the monthly G50 summary (VAT, stay tax, 2026 stamp duty)', ar: 'إعداد ملخص G50 الشهري (TVA، رسم الإقامة، الطابع 2026)' },
    { id: 'acc_export', fr: 'Exporter le journal comptable équilibré (PC Compta / Sage SCF)', en: 'Export the balanced accounting journal (PC Compta / Sage SCF)', ar: 'تصدير دفتر اليومية المحاسبي المتوازن (PC Compta / Sage)' },
    { id: 'acc_reversals', fr: 'Contrôler les contre-passations, avoirs et clôtures de caisse', en: 'Audit payment reversals, credit notes, and cash closures', ar: 'مراجعة القيود العكسية وإقفالات الصندوق' },
  ],
  housekeeping: [
    { id: 'hk_prio', fr: 'Prioriser les chambres avec arrivée prévue aujourd’hui', en: 'Prioritize rooms with arrivals scheduled today', ar: 'إعطاء الأولوية للغرف ذات الوصول المبرمج اليوم' },
    { id: 'hk_flow', fr: 'Passer une chambre de À nettoyer → En cours → Prête → Inspectée', en: 'Advance a room from Dirty → Cleaning → Ready → Inspected', ar: 'نقل الغرفة من للتنظيف ← جارٍ ← جاهزة ← مفحوصة' },
    { id: 'hk_mobile', fr: 'Utiliser l’interface mobile Wi-Fi pour mettre à jour les chambres en étage', en: 'Use the Wi-Fi mobile interface to update rooms on the floor', ar: 'استخدام واجهة الهاتف عبر الواي فاي لتحديث الغرف' },
  ],
  restaurant: [
    { id: 'rst_open', fr: 'Ouvrir une table, saisir les consommations et encaisser sur caisse séparée', en: 'Open a table, add items, and collect payment on the separate POS cash', ar: 'فتح طاولة وإضافة الطلبات والتحصيل في صندوق المطعم المنفصل' },
    { id: 'rst_transfer', fr: 'Transférer une addition sur une chambre occupée avec traçabilité', en: 'Post a restaurant bill to an occupied room with full traceability', ar: 'تحويل فاتورة المطعم إلى غرفة مشغولة مع التتبع الكامل' },
  ],
}

export function roleLearningSteps(role = 'reception', lang = 'fr') {
  const list = ROLE_CHECKLISTS[role] || ROLE_CHECKLISTS.reception
  const l = lang === 'ar' ? 'ar' : lang === 'en' ? 'en' : 'fr'
  return list.map((item) => ({ id: item.id, text: item[l] || item.fr }))
}

export function loadLearningProgress(userId, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  if (!storage || !userId) return {}
  try {
    const raw = JSON.parse(storage.getItem(`${LEARNING_PREFIX}:${userId}`) || '{}')
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  } catch {
    return {}
  }
}

export function toggleLearningStep(userId, stepId, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  const prev = loadLearningProgress(userId, storage)
  const next = { ...prev, [stepId]: !prev[stepId] }
  if (storage && userId) {
    try {
      storage.setItem(`${LEARNING_PREFIX}:${userId}`, JSON.stringify(next))
    } catch { /* ignore */ }
  }
  return next
}

// ── #47 Safe Printer Test Page (FR + AR RTL + A4 / 80mm thermal) ──────────
function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function buildPrinterTestHtml({ hotelNameFr = 'Hôtel', hotelNameAr = 'فندق', paper = 'a4' } = {}) {
  const isThermal = paper === '80mm'
  const widthCss = isThermal ? '76mm' : '190mm'
  const nowStr = new Date().toLocaleString('fr-DZ')
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<title>HELYS — Page test imprimante (${isThermal ? '80mm' : 'A4'})</title>
<style>
  @page { size: ${isThermal ? '80mm auto' : 'A4 portrait'}; margin: ${isThermal ? '4mm' : '12mm'}; }
  body { font-family: system-ui, -apple-system, 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0 auto; max-width: ${widthCss}; padding: ${isThermal ? '6px' : '18px'}; font-size: ${isThermal ? '11px' : '13px'}; line-height: 1.45; }
  .box { border: 1.5px solid #0f766e; border-radius: 8px; padding: ${isThermal ? '8px' : '16px'}; }
  h1 { margin: 0 0 6px; font-size: ${isThermal ? '14px' : '18px'}; color: #0f766e; }
  .rtl { direction: rtl; text-align: right; font-family: 'Noto Sans Arabic', 'Tahoma', Arial, sans-serif; background: #f8fafc; padding: 8px; border-radius: 6px; margin-top: 10px; }
  .line { display: flex; justify-content: space-between; border-bottom: 1px dashed #cbd5e1; padding: 4px 0; }
  .ok { margin-top: 10px; font-weight: 700; color: #15803d; }
</style>
</head>
<body>
  <div class="box">
    <h1>HELYS — Test d’impression (${isThermal ? 'Thermique 80 mm' : 'A4'})</h1>
    <div class="line"><span>Établissement</span><b>${escHtml(hotelNameFr)}</b></div>
    <div class="line"><span>Accents FR</span><span>é è ê ë à â ç ù œ € — 12 500,00 DA</span></div>
    <div class="line"><span>Date / heure</span><span>${escHtml(nowStr)}</span></div>
    <div class="rtl">
      <div><strong>اختبار الطباعة بالعربية — ${escHtml(hotelNameAr)}</strong></div>
      <div>التحقق من الحروف العربية والاتجاه من اليمين إلى اليسار · ١٢٬٥٠٠ دج</div>
    </div>
    <div class="ok">✓ Alignement, accents français et police arabe vérifiés.</div>
  </div>
</body>
</html>`
}

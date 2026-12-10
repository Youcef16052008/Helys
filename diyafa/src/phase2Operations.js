import { cashReport, csvCell, formatDate, isValidISODate, money, todayISO } from './utils.js'

function htmlEsc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function diffIsoDays(fromIso, toIso) {
  const a = Date.parse(`${fromIso}T00:00:00Z`)
  const b = Date.parse(`${toIso}T00:00:00Z`)
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0
  return Math.round((b - a) / 86400000)
}

// ── Pillar 2A: Décret exécutif n° 19-158 — Dossier d'Inspection & Affichages Obligatoires ──

export const DECREE_19158_DOCS = [
  {
    code: 'authorization',
    fr: "Arrêté d'autorisation d'exploitation",
    en: 'Operating Authorization Decree',
    ar: 'قرار رخصة الاستغلال',
    authorityFr: 'Wilaya / Direction du Tourisme (DTA)',
    periodic: false,
  },
  {
    code: 'classification',
    fr: 'Décision de classement hôtelier',
    en: 'Hotel Star Classification Decision',
    ar: 'قرار التصنيف الفندقي',
    authorityFr: 'Commission de classement (Tourisme)',
    periodic: true,
  },
  {
    code: 'managerApproval',
    fr: 'Agrément du gérant / directeur',
    en: 'Hotel Manager Accreditation',
    ar: 'اعتماد مسير المؤسسة الفندقية',
    authorityFr: 'Direction du Tourisme (DTA)',
    periodic: false,
  },
  {
    code: 'civilProtection',
    fr: 'Certificat Protection Civile (sécurité incendie)',
    en: 'Civil Protection Fire Safety Certificate',
    ar: 'شهادة مطابقة الحماية المدنية (الوقاية من الحريق)',
    authorityFr: 'Protection Civile de Wilaya',
    periodic: true,
  },
  {
    code: 'hygieneWater',
    fr: "Attestation d'hygiène & analyse d'eau",
    en: 'Water Quality & Hygiene Certificate',
    ar: 'شهادة النظافة وتحليل المياه',
    authorityFr: 'DSP / Bureau communal d’hygiène',
    periodic: true,
  },
  {
    code: 'hygieneKitchen',
    fr: 'Contrôle sanitaire cuisines & stockage',
    en: 'Kitchen & Food Storage Hygiene Inspection',
    ar: 'شهادة المراقبة الصحية للمطبخ والتخزين',
    authorityFr: 'DCP / Services vétérinaires & hygiène',
    periodic: true,
  },
  {
    code: 'internalSecurityPlan',
    fr: 'Plan de Sûreté Interne (PSI) approuvé',
    en: 'Approved Internal Security Plan (PSI)',
    ar: 'مخطط الأمن الداخلي المصادق عليه',
    authorityFr: 'Sûreté Nationale / Gendarmerie Nationale',
    periodic: true,
  },
]

const DECREE_BY_CODE = new Map(DECREE_19158_DOCS.map((d) => [d.code, d]))

export function decreeDocLabel(code, lang = 'fr') {
  const row = DECREE_BY_CODE.get(code)
  if (!row) return String(code || '')
  return lang === 'ar' ? row.ar : lang === 'en' ? row.en : row.fr
}

export function normalizeComplianceDocs(raw) {
  const incoming = Array.isArray(raw) ? raw.filter((x) => x && typeof x === 'object') : []
  const byCode = new Map()
  for (const item of incoming) {
    const code = String(item.code || '').trim()
    if (!code) continue
    byCode.set(code, {
      id: String(item.id || `doc_${code}`),
      code,
      title: String(item.title || '').trim(),
      refNumber: String(item.refNumber || '').trim(),
      authority: String(item.authority || DECREE_BY_CODE.get(code)?.authorityFr || '').trim(),
      issueDate: isValidISODate(item.issueDate) ? item.issueDate : '',
      expiryDate: isValidISODate(item.expiryDate) ? item.expiryDate : '',
      notes: String(item.notes || '').trim(),
      updatedAt: Number(item.updatedAt) || 0,
    })
  }
  const out = DECREE_19158_DOCS.map((spec) => {
    const existing = byCode.get(spec.code)
    if (existing) return existing
    return {
      id: `doc_${spec.code}`,
      code: spec.code,
      title: '',
      refNumber: '',
      authority: spec.authorityFr,
      issueDate: '',
      expiryDate: '',
      notes: '',
      updatedAt: 0,
    }
  })
  // Preserve any custom additional compliance docs
  for (const [code, doc] of byCode.entries()) {
    if (!DECREE_BY_CODE.has(code)) out.push(doc)
  }
  return out
}

export function evaluateComplianceDossier(rawDocs, todayIso = todayISO(), warnDays = 30) {
  const today = isValidISODate(todayIso) ? todayIso : todayISO()
  const docs = normalizeComplianceDocs(rawDocs)
  const items = docs.map((doc) => {
    const spec = DECREE_BY_CODE.get(doc.code)
    const hasRef = Boolean(doc.refNumber || doc.issueDate)
    let status = 'missing'
    let daysLeft = null
    if (hasRef) {
      if (doc.expiryDate) {
        daysLeft = diffIsoDays(today, doc.expiryDate)
        if (daysLeft < 0) status = 'expired'
        else if (daysLeft <= warnDays) status = 'expiring_soon'
        else status = 'valid'
      } else {
        status = 'valid'
      }
    }
    return {
      ...doc,
      periodic: Boolean(spec?.periodic),
      status,
      daysLeft,
    }
  })

  const total = items.length
  const validCount = items.filter((d) => d.status === 'valid').length
  const expiringCount = items.filter((d) => d.status === 'expiring_soon').length
  const expiredCount = items.filter((d) => d.status === 'expired').length
  const missingCount = items.filter((d) => d.status === 'missing').length
  // Ready docs include valid + expiring_soon (still legally valid until expiry)
  const readyCount = validCount + expiringCount
  const readinessPct = total > 0 ? Math.round((readyCount / total) * 100) : 0
  const alerts = items.filter((d) => d.status === 'expired' || d.status === 'expiring_soon')

  return {
    today,
    items,
    totals: {
      total,
      validCount,
      expiringCount,
      expiredCount,
      missingCount,
      readyCount,
      readinessPct,
    },
    alerts,
  }
}

function noticeFrame(title, subtitle, bodyHtml, lang = 'fr') {
  const dir = lang === 'ar' ? 'rtl' : 'ltr'
  return `<!DOCTYPE html><html lang="${htmlEsc(lang)}" dir="${dir}"><head><meta charset="utf-8"><title>${htmlEsc(title)}</title>
<style>
  @page { size: A4; margin: 14mm; }
  body { font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; color: #0f172a; margin: 0; padding: 18px; line-height: 1.5; }
  .sheet { border: 2px solid #0f766e; border-radius: 10px; padding: 24px 28px; max-width: 780px; margin: 0 auto; }
  .head { border-bottom: 2px solid #e2e8f0; padding-bottom: 14px; margin-bottom: 18px; text-align: center; }
  .head h1 { margin: 0 0 6px; font-size: 22px; letter-spacing: 0.03em; color: #0f172a; text-transform: uppercase; }
  .head .sub { font-size: 13px; color: #475569; }
  .badge { display: inline-block; padding: 3px 10px; border-radius: 999px; background: #f0fdfa; border: 1px solid #99f6e4; color: #0f766e; font-size: 11px; font-weight: 700; margin-bottom: 8px; }
  table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 13px; }
  th, td { border: 1px solid #cbd5e1; padding: 9px 12px; text-align: start; }
  th { background: #f8fafc; font-weight: 700; text-transform: uppercase; font-size: 11px; letter-spacing: 0.05em; color: #334155; }
  .num { text-align: end; font-variant-numeric: tabular-nums; font-weight: 700; }
  .box { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px 16px; margin: 12px 0; font-size: 13px; }
  .danger-box { background: #fef2f2; border: 2px solid #dc2626; border-radius: 8px; padding: 14px 18px; margin: 14px 0; }
  .danger-box h2 { margin: 0 0 8px; color: #b91c1c; font-size: 16px; }
  .nums-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin: 14px 0; }
  .num-card { border: 2px solid #dc2626; border-radius: 8px; padding: 10px; text-align: center; background: #fff; }
  .num-card .n { font-size: 24px; font-weight: 800; color: #b91c1c; }
  .num-card .l { font-size: 12px; font-weight: 700; color: #0f172a; }
  ol, ul { margin: 8px 0; padding-inline-start: 22px; font-size: 13px; }
  li { margin-bottom: 6px; }
  .foot { margin-top: 20px; padding-top: 12px; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; font-size: 11px; color: #64748b; }
</style></head><body><div class="sheet">
  <div class="head">
    <div class="badge">${htmlEsc(subtitle)}</div>
    <h1>${htmlEsc(title)}</h1>
  </div>
  ${bodyHtml}
</div></body></html>`
}

export function buildApprovedRatesNoticeHtml(state, lang = 'fr') {
  const s = state?.settings || {}
  const hotel = lang === 'ar' ? (s.hotelNameAr || s.hotelNameFr || 'HELYS') : (s.hotelNameFr || 'HELYS')
  const stars = Number(s.stars) ? '★'.repeat(Math.min(5, Math.max(1, Number(s.stars)))) : ''
  const types = (state?.roomTypes || []).filter((rt) => !rt.staffOnly)
  const mealRates = s.mealRates || {}
  const vatRate = s.taxEnabled === false ? 0 : (Number(s.taxRate) || 0)
  const stayTax = s.stayTaxEnabled === false ? 0 : (Number(s.stayTax) || 0)
  const title = lang === 'ar'
    ? 'التعريفات المصادق عليها — الإقامة والخدمات'
    : lang === 'en'
      ? 'Official Approved Room Rates & Tariffs'
      : 'Tableau des tarifs homologués'
  const subtitle = lang === 'ar'
    ? `${hotel} ${stars} · مرسوم تنفيذي رقم 19-158`
    : `${hotel} ${stars} · Affichage obligatoire (Décret exécutif n° 19-158)`

  const rows = types.map((rt) => {
    const name = lang === 'ar' ? (rt.nameAr || rt.nameFr) : (rt.nameFr || rt.id)
    const cap = Number(rt.capacity) || 2
    const price = Number(rt.price) || 0
    return `<tr>
      <td><b>${htmlEsc(name)}</b></td>
      <td class="num">${cap} ${lang === 'ar' ? 'أشخاص' : 'pers.'}</td>
      <td class="num">${htmlEsc(money(price, lang))}</td>
    </tr>`
  }).join('') || `<tr><td colspan="3">—</td></tr>`

  const mealsHtml = [
    ['Petit-déjeuner (BB)', mealRates.bb],
    ['Demi-pension (HB)', mealRates.hb],
    ['Pension complète (FB)', mealRates.fb],
  ]
    .filter(([, v]) => Number(v) > 0)
    .map(([lbl, v]) => `<li><b>${htmlEsc(lbl)} :</b> ${htmlEsc(money(Number(v), lang))} / pers. / nuit</li>`)
    .join('')

  const body = `
    <p style="font-size:13px;color:#334155;margin:0 0 12px">
      ${htmlEsc(s.address || '')}${s.city ? ` · ${htmlEsc(s.city)}` : ''}${s.phone ? ` · Tél. ${htmlEsc(s.phone)}` : ''}
      ${s.rc ? ` · RC ${htmlEsc(s.rc)}` : ''}${s.nif ? ` · NIF ${htmlEsc(s.nif)}` : ''}
    </p>
    <table>
      <thead><tr>
        <th>${lang === 'ar' ? 'فئة الغرفة' : lang === 'en' ? 'Room Category' : 'Catégorie de chambre'}</th>
        <th class="num">${lang === 'ar' ? 'السعة' : lang === 'en' ? 'Capacity' : 'Capacité max.'}</th>
        <th class="num">${lang === 'ar' ? 'السعر لليلة (TTC)' : lang === 'en' ? 'Nightly Rate (TTC)' : 'Tarif nuitée (TTC)'}</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table>
    ${mealsHtml ? `<div class="box"><b>${lang === 'ar' ? 'صيغ الإطعام' : 'Suppléments formules repas'} :</b><ul>${mealsHtml}</ul></div>` : ''}
    <div class="box">
      <div><b>TVA applicable :</b> ${vatRate} % ${s.taxIncluded !== false ? '(incluse dans les tarifs affichés)' : '(en sus)'}</div>
      <div><b>Taxe de séjour (exonérée de TVA) :</b> ${htmlEsc(money(stayTax, lang))} / personne / nuitée</div>
      <div><b>Horaires :</b> Check-in à partir de ${htmlEsc(s.checkInTime || '14:00')} · Check-out au plus tard à ${htmlEsc(s.checkOutTime || '12:00')}</div>
    </div>
    <div class="foot">
      <span>${htmlEsc(hotel)}</span>
      <span>Édité le ${htmlEsc(formatDate(state?.today || todayISO(), lang))}</span>
    </div>`

  return noticeFrame(title, subtitle, body, lang)
}

export function buildHouseRulesNoticeHtml(state, lang = 'fr') {
  const s = state?.settings || {}
  const hotel = lang === 'ar' ? (s.hotelNameAr || s.hotelNameFr || 'HELYS') : (s.hotelNameFr || 'HELYS')
  const title = lang === 'ar' ? 'النظام الداخلي للمؤسسة الفندقية' : lang === 'en' ? 'Official Hotel House Rules' : 'Règlement intérieur de l’établissement'
  const subtitle = `${hotel} · Affichage réglementaire (Décret n° 19-158 & Loi n° 08-11)`

  const body = `
    <p style="font-size:13px;color:#334155;margin:0 0 12px">
      <b>${htmlEsc(hotel)}</b>${s.address ? ` — ${htmlEsc(s.address)}` : ''}${s.city ? `, ${htmlEsc(s.city)}` : ''}
    </p>
    <ol>
      <li><b>Identification obligatoire (Loi n° 08-11) :</b> Tout client majeur doit présenter à l’arrivée une pièce d’identité officielle en cours de validité (CNI, passeport ou permis de conduire) et signer la fiche individuelle de police. Tout ressortissant étranger ou binational entré avec un passeport étranger fait l’objet d’une déclaration réglementaire sous 24 heures.</li>
      <li><b>Arrivée et départ :</b> Les chambres sont disponibles à partir de <b>${htmlEsc(s.checkInTime || '14:00')}</b> et doivent être libérées avant <b>${htmlEsc(s.checkOutTime || '12:00')}</b>. Tout départ tardif non autorisé peut entraîner la facturation d’un supplément.</li>
      <li><b>Règlement du séjour :</b> Les prestations sont payables selon les tarifs homologués affichés à la réception. Une facture conforme (TVA & taxe de séjour distinctes) est délivrée sur demande ou au départ.</li>
      <li><b>Tranquillité et respect des lieux :</b> Les clients sont priés de respecter la quiétude de l’établissement, notamment entre 22h00 et 07h00. Les visiteurs extérieurs ne sont admis dans les chambres qu’après déclaration à la réception.</li>
      <li><b>Sécurité et interdiction de fumer :</b> Il est strictement interdit de fumer dans les chambres non-fumeurs et d’utiliser des appareils de cuisson ou de chauffage non fournis par l’hôtel.</li>
      <li><b>Objets de valeur & réclamations :</b> La direction décline toute responsabilité pour les objets non déposés au coffre de la réception. Un registre officiel des réclamations est tenu à disposition à l’accueil.</li>
    </ol>
    <div class="foot">
      <span>La Direction — ${htmlEsc(hotel)}</span>
      <span>${htmlEsc(formatDate(state?.today || todayISO(), lang))}</span>
    </div>`

  return noticeFrame(title, subtitle, body, lang)
}

export function buildFireSafetyNoticeHtml(state, lang = 'fr') {
  const s = state?.settings || {}
  const hotel = lang === 'ar' ? (s.hotelNameAr || s.hotelNameFr || 'HELYS') : (s.hotelNameFr || 'HELYS')
  const title = lang === 'ar' ? 'تعليمات السلامة والإخلاء في حالة حريق' : lang === 'en' ? 'Fire Safety & Emergency Evacuation Instructions' : 'Consignes de sécurité et d’évacuation incendie'
  const subtitle = `${hotel} · Protection Civile — Affichage chambres & couloirs`

  const body = `
    <div class="nums-grid">
      <div class="num-card"><div class="n">14 / 1021</div><div class="l">Protection Civile</div></div>
      <div class="num-card"><div class="n">1548</div><div class="l">Sûreté Nationale</div></div>
      <div class="num-card"><div class="n">1055</div><div class="l">Gendarmerie Nationale</div></div>
    </div>
    <div class="danger-box">
      <h2>EN CAS D’INCENDIE OU D’ALARME SONORE :</h2>
      <ol>
        <li><b>Gardez votre calme</b> et prévenez immédiatement la réception${s.phone ? ` (Tél. ${htmlEsc(s.phone)})` : ''} ou déclenchez le boîtier d’alarme le plus proche.</li>
        <li><b>Ne prenez JAMAIS l’ascenseur.</b> Empruntez uniquement les escaliers de secours signalés en vert vers la sortie la plus proche.</li>
        <li><b>Avant d’ouvrir la porte de votre chambre</b>, vérifiez sa température avec le dos de la main. Si elle est chaude ou si le couloir est enfumé, restez dans la chambre, fermez la porte, calfeutrez les interstices avec des serviettes humides et signalez votre présence à la fenêtre.</li>
        <li><b>En cas de fumée</b>, baissez-vous près du sol où l’air reste respirable et couvrez-vous le nez et la bouche avec un linge humide.</li>
        <li><b>Rejoignez le point de rassemblement</b> à l’extérieur de l’établissement et attendez l’appel du personnel de sécurité. Ne revenez jamais chercher vos effets personnels.</li>
      </ol>
    </div>
    <div class="box">
      <b>Établissement :</b> ${htmlEsc(hotel)}${s.address ? ` · ${htmlEsc(s.address)}` : ''}${s.city ? ` (${htmlEsc(s.city)})` : ''}
      · <b>Réception 24h/24 :</b> ${htmlEsc(s.phone || 'Poste accueil')}
    </div>
    <div class="foot">
      <span>Plan de sûreté interne & Protection Civile</span>
      <span>${htmlEsc(formatDate(state?.today || todayISO(), lang))}</span>
    </div>`

  return noticeFrame(title, subtitle, body, lang)
}

// ── Pillar 2B: Économat F&B, Fiches Techniques & Détection du Coulage ─────

export const STOCK_UNITS = ['kg', 'g', 'L', 'cl', 'pcs', 'btl']

export function normalizeStockItems(raw) {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((x) => x && typeof x === 'object' && String(x.name || '').trim())
    .map((x) => ({
      id: String(x.id || ''),
      name: String(x.name || '').trim(),
      category: String(x.category || 'kitchen').trim(),
      unit: STOCK_UNITS.includes(x.unit) ? x.unit : 'kg',
      qty: Number.isFinite(Number(x.qty)) ? Math.round(Number(x.qty) * 1000) / 1000 : 0,
      minQty: Number.isFinite(Number(x.minQty)) && Number(x.minQty) >= 0 ? Number(x.minQty) : 0,
      unitCost: Number.isFinite(Number(x.unitCost)) && Number(x.unitCost) >= 0 ? Math.round(Number(x.unitCost) * 100) / 100 : 0,
      supplier: String(x.supplier || '').trim(),
      updatedAt: Number(x.updatedAt) || 0,
    }))
    .filter((x) => x.id)
}

export function normalizeRecipes(raw) {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((x) => x && typeof x === 'object' && String(x.serviceId || '').trim())
    .map((x) => ({
      id: String(x.id || `rcp_${x.serviceId}`),
      serviceId: String(x.serviceId).trim(),
      serviceName: String(x.serviceName || '').trim(),
      ingredients: Array.isArray(x.ingredients)
        ? x.ingredients
            .filter((i) => i && typeof i === 'object' && String(i.stockItemId || '').trim() && Number(i.qty) > 0)
            .map((i) => ({
              stockItemId: String(i.stockItemId).trim(),
              qty: Math.round(Number(i.qty) * 1000) / 1000,
            }))
        : [],
      updatedAt: Number(x.updatedAt) || 0,
    }))
}

export function normalizeStockMoves(raw) {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((x) => x && typeof x === 'object' && String(x.stockItemId || '').trim())
    .slice(0, 500)
    .map((x) => ({
      id: String(x.id || ''),
      at: Number(x.at) || 0,
      date: isValidISODate(x.date) ? x.date : todayISO(),
      stockItemId: String(x.stockItemId).trim(),
      itemName: String(x.itemName || '').trim(),
      type: ['purchase', 'sale_deduct', 'waste', 'inventory_adjust'].includes(x.type) ? x.type : 'inventory_adjust',
      qtyDelta: Number.isFinite(Number(x.qtyDelta)) ? Math.round(Number(x.qtyDelta) * 1000) / 1000 : 0,
      unitCost: Number.isFinite(Number(x.unitCost)) && Number(x.unitCost) >= 0 ? Number(x.unitCost) : 0,
      valueDelta: Number.isFinite(Number(x.valueDelta)) ? Math.round(Number(x.valueDelta)) : 0,
      ref: String(x.ref || '').trim(),
      note: String(x.note || '').trim(),
      userName: String(x.userName || '').trim(),
    }))
}

export function computeRecipeCost(recipe, stockItems = [], sellingPrice = 0) {
  const byId = new Map((stockItems || []).map((i) => [i.id, i]))
  let materialCost = 0
  const lines = (recipe?.ingredients || []).map((ing) => {
    const item = byId.get(ing.stockItemId)
    const unitCost = Number(item?.unitCost) || 0
    const lineCost = Math.round(unitCost * (Number(ing.qty) || 0) * 100) / 100
    materialCost += lineCost
    return {
      stockItemId: ing.stockItemId,
      name: item?.name || ing.stockItemId,
      unit: item?.unit || '',
      qty: Number(ing.qty) || 0,
      unitCost,
      lineCost,
    }
  })
  materialCost = Math.round(materialCost * 100) / 100
  const price = Math.max(0, Number(sellingPrice) || 0)
  const foodCostPct = price > 0 ? Math.round((materialCost / price) * 1000) / 10 : 0
  const grossMargin = Math.round((price - materialCost) * 100) / 100
  const marginPct = price > 0 ? Math.round((grossMargin / price) * 1000) / 10 : 0
  return {
    lines,
    materialCost,
    sellingPrice: price,
    foodCostPct,
    grossMargin,
    marginPct,
    highFoodCost: foodCostPct > 35,
  }
}

function normName(s) {
  return String(s || '').trim().toLowerCase()
}

export function computeStockDeductionsForTicket(ticket, recipes = [], stockItems = []) {
  if (!ticket || ticket.stockDeducted) return []
  const byServiceId = new Map()
  const byName = new Map()
  for (const r of recipes || []) {
    if (r.serviceId) byServiceId.set(r.serviceId, r)
    if (r.serviceName) byName.set(normName(r.serviceName), r)
  }
  const stockById = new Map((stockItems || []).map((i) => [i.id, i]))
  const totalsByStock = new Map()

  for (const line of ticket.lines || []) {
    const qtySold = Math.max(0, Number(line.qty) || 1)
    if (!qtySold) continue
    const recipe = (line.serviceId && byServiceId.get(line.serviceId))
      || byName.get(normName(line.desc))
    if (!recipe) continue
    for (const ing of recipe.ingredients || []) {
      if (!stockById.has(ing.stockItemId)) continue
      const need = (Number(ing.qty) || 0) * qtySold
      if (need <= 0) continue
      totalsByStock.set(ing.stockItemId, (totalsByStock.get(ing.stockItemId) || 0) + need)
    }
  }

  return Array.from(totalsByStock.entries()).map(([stockItemId, qty]) => {
    const item = stockById.get(stockItemId)
    const rounded = Math.round(qty * 1000) / 1000
    return {
      stockItemId,
      itemName: item?.name || stockItemId,
      qtyUsed: rounded,
      unitCost: Number(item?.unitCost) || 0,
      valueUsed: Math.round(rounded * (Number(item?.unitCost) || 0)),
    }
  })
}

export function computeWeightedAvgCost(currentQty, currentUnitCost, addedQty, purchaseUnitCost) {
  const q0 = Math.max(0, Number(currentQty) || 0)
  const c0 = Math.max(0, Number(currentUnitCost) || 0)
  const q1 = Math.max(0, Number(addedQty) || 0)
  const c1 = Math.max(0, Number(purchaseUnitCost) || 0)
  if (q0 + q1 <= 0) return c1 || c0
  return Math.round(((q0 * c0 + q1 * c1) / (q0 + q1)) * 100) / 100
}

export function computeInventoryAudit(stockItems = [], countedMap = {}) {
  let totalTheoreticalValue = 0
  let totalRealValue = 0
  let totalShrinkageValue = 0
  let totalSurplusValue = 0
  let anomalyCount = 0

  const rows = (stockItems || []).map((item) => {
    const theoreticalQty = Number(item.qty) || 0
    const rawCounted = countedMap[item.id]
    const hasCount = rawCounted !== undefined && rawCounted !== '' && Number.isFinite(Number(rawCounted))
    const realQty = hasCount ? Math.max(0, Number(rawCounted)) : theoreticalQty
    const varianceQty = Math.round((realQty - theoreticalQty) * 1000) / 1000
    const unitCost = Number(item.unitCost) || 0
    const theoreticalValue = Math.round(theoreticalQty * unitCost)
    const realValue = Math.round(realQty * unitCost)
    const varianceValue = Math.round(varianceQty * unitCost)
    const variancePct = theoreticalQty > 0
      ? Math.round((varianceQty / theoreticalQty) * 1000) / 10
      : (varianceQty < 0 ? -100 : 0)
    // Shrinkage anomaly: negative variance exceeding 3% of theoretical stock (or > 0 loss when theoretical > 0)
    const anomaly = hasCount && varianceQty < 0 && Math.abs(variancePct) > 3

    totalTheoreticalValue += theoreticalValue
    totalRealValue += realValue
    if (varianceValue < 0) totalShrinkageValue += Math.abs(varianceValue)
    if (varianceValue > 0) totalSurplusValue += varianceValue
    if (anomaly) anomalyCount += 1

    return {
      stockItemId: item.id,
      name: item.name,
      unit: item.unit,
      unitCost,
      theoreticalQty,
      realQty,
      hasCount,
      varianceQty,
      variancePct,
      theoreticalValue,
      realValue,
      varianceValue,
      anomaly,
    }
  })

  return {
    rows,
    totals: {
      totalTheoreticalValue,
      totalRealValue,
      totalShrinkageValue,
      totalSurplusValue,
      netVarianceValue: totalRealValue - totalTheoreticalValue,
      anomalyCount,
    },
  }
}

export function exportStockAuditCsv(audit, lang = 'fr') {
  const head = [
    lang === 'en' ? 'Ingredient' : 'Article',
    lang === 'en' ? 'Unit' : 'Unité',
    lang === 'en' ? 'Unit Cost (DA)' : 'Coût unit. (DA)',
    lang === 'en' ? 'Theoretical Qty' : 'Stock théorique',
    lang === 'en' ? 'Physical Qty' : 'Stock physique',
    lang === 'en' ? 'Variance Qty' : 'Écart qté',
    lang === 'en' ? 'Variance %' : 'Écart %',
    lang === 'en' ? 'Variance Value (DA)' : 'Écart valeur (DA)',
    lang === 'en' ? 'Status' : 'Statut',
  ].map((c) => csvCell(c)).join(';')

  const lines = (audit?.rows || []).map((r) => [
    r.name,
    r.unit,
    r.unitCost,
    r.theoreticalQty,
    r.realQty,
    r.varianceQty,
    `${r.variancePct}%`,
    r.varianceValue,
    r.anomaly ? 'COULAGE' : (r.varianceQty === 0 ? 'OK' : 'ECART'),
  ].map((c) => csvCell(c)).join(';'))

  return `\uFEFF${head}\n${lines.join('\n')}`
}

// ── Pillar 2C: Rapprochement Monétique TPE (CIB / Edahabia / SATIM) ───────

export function normalizeTpeReconciliations(raw) {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((x) => x && typeof x === 'object' && isValidISODate(x.date))
    .slice(0, 365)
    .map((x) => {
      const cibTotal = Math.max(0, Number(x.cibTotal) || 0)
      const edahabiaTotal = Math.max(0, Number(x.edahabiaTotal) || 0)
      const batchTotal = Math.round(cibTotal + edahabiaTotal)
      const systemTotal = Math.max(0, Number(x.systemTotal) || 0)
      const variance = Math.round(batchTotal - systemTotal)
      return {
        id: String(x.id || `tpe_${x.date}`),
        date: x.date,
        terminalId: String(x.terminalId || '').trim(),
        batchRef: String(x.batchRef || '').trim(),
        cibTotal,
        edahabiaTotal,
        batchTotal,
        txCount: Math.max(0, Math.round(Number(x.txCount) || 0)),
        systemTotal,
        variance,
        status: variance === 0 ? 'balanced' : 'mismatch',
        note: String(x.note || '').trim(),
        at: Number(x.at) || 0,
        userName: String(x.userName || '').trim(),
      }
    })
}

export function computeTpeDaySummary(state, dateIso = state?.today || todayISO()) {
  const day = isValidISODate(dateIso) ? dateIso : todayISO()
  const cashRep = cashReport(state, day, day)
  const roomsById = new Map((state?.rooms || []).map((r) => [r.id, r]))
  const guestsById = new Map((state?.guests || []).map((g) => [g.id, g]))
  const isCard = (m) => ['card', 'tpe', 'tpc'].includes(String(m || '').toLowerCase())

  const cardLines = []
  let staysCard = 0
  let restoCard = 0
  let manualCard = 0

  for (const p of cashRep.payments || []) {
    if (!isCard(p.method)) continue
    const amt = Number(p.amount) || 0
    if (p.source === 'folio') {
      staysCard += amt
      const g = guestsById.get(p.guestId)
      const rm = roomsById.get(p.roomId)
      const gName = g ? `${g.lastName || ''} ${g.firstName || ''}`.trim() : (p.resId || 'Séjour')
      cardLines.push({
        id: p.id,
        date: p.date,
        source: 'folio',
        label: gName,
        sub: rm?.number ? `Chambre ${rm.number}` : 'Hébergement',
        amount: amt,
      })
    } else if (p.source === 'restaurant') {
      restoCard += amt
      cardLines.push({
        id: p.id,
        date: p.date,
        source: 'restaurant',
        label: `Restaurant (${p.ticketId || 'POS'})`,
        sub: p.userName || 'POS Restaurant',
        amount: amt,
      })
    }
  }

  for (const m of cashRep.moves || []) {
    if (m.type !== 'in' || !isCard(m.method)) continue
    const amt = Number(m.amount) || 0
    manualCard += amt
    cardLines.push({
      id: m.id,
      date: m.date,
      source: 'manual',
      label: m.note || m.cat || 'Recette carte',
      sub: m.userName || 'Caisse',
      amount: amt,
    })
  }

  const systemCardTotal = Math.round(staysCard + restoCard + manualCard)
  const existing = (state?.tpeReconciliations || []).find((r) => r.date === day) || null
  const batchTotal = existing ? existing.batchTotal : 0
  const variance = existing ? Math.round(batchTotal - systemCardTotal) : (systemCardTotal === 0 ? 0 : -systemCardTotal)
  const status = existing
    ? (variance === 0 ? 'balanced' : 'mismatch')
    : (systemCardTotal === 0 ? 'no_card_tx' : 'pending')

  return {
    date: day,
    systemCardTotal,
    systemTxCount: cardLines.length,
    breakdown: { stays: staysCard, restaurant: restoCard, manual: manualCard },
    items: cardLines,
    reconciliation: existing,
    batchTotal,
    variance,
    status,
  }
}

export function exportTpeReconciliationCsv(history = [], lang = 'fr') {
  const head = [
    lang === 'en' ? 'Date' : 'Date',
    lang === 'en' ? 'Terminal ID' : 'N° TPE',
    lang === 'en' ? 'Batch Ref' : 'N° Lot / Remise',
    'CIB (DA)',
    'Edahabia (DA)',
    lang === 'en' ? 'TPE Batch Total' : 'Total Lot TPE',
    lang === 'en' ? 'HELYS Card Total' : 'Total Carte HELYS',
    lang === 'en' ? 'Variance' : 'Écart',
    lang === 'en' ? 'Status' : 'Statut',
    lang === 'en' ? 'Operator' : 'Opérateur',
  ].map((c) => csvCell(c)).join(';')

  const lines = (history || []).map((r) => [
    r.date,
    r.terminalId,
    r.batchRef,
    r.cibTotal,
    r.edahabiaTotal,
    r.batchTotal,
    r.systemTotal,
    r.variance,
    r.status === 'balanced' ? 'EQUILIBRE' : 'ECART',
    r.userName,
  ].map((c) => csvCell(c)).join(';'))

  return `\uFEFF${head}\n${lines.join('\n')}`
}

export function buildTpeReconciliationHtml(state, summary, lang = 'fr') {
  const s = state?.settings || {}
  const hotel = lang === 'ar' ? (s.hotelNameAr || s.hotelNameFr || 'HELYS') : (s.hotelNameFr || 'HELYS')
  const rec = summary?.reconciliation
  const title = lang === 'en' ? 'Daily TPE Reconciliation (CIB / Edahabia)' : 'Fiche de rapprochement TPE (CIB / Edahabia)'
  const subtitle = `${hotel} · ${formatDate(summary?.date || todayISO(), lang)}`

  const rows = (summary?.items || []).map((l) => `<tr>
    <td>${htmlEsc(l.label || '')}</td>
    <td>${htmlEsc(l.sub || l.source || '')}</td>
    <td class="num">${htmlEsc(money(l.amount, lang))}</td>
  </tr>`).join('') || `<tr><td colspan="3">Aucune transaction carte enregistrée</td></tr>`

  const body = `
    <div class="box">
      <div><b>Total Carte HELYS (${summary?.systemTxCount || 0} op.) :</b> ${htmlEsc(money(summary?.systemCardTotal || 0, lang))}
        (Chambres : ${htmlEsc(money(summary?.breakdown?.stays || 0, lang))} · Restaurant : ${htmlEsc(money(summary?.breakdown?.restaurant || 0, lang))})</div>
      <div><b>Ticket Z TPE — CIB :</b> ${htmlEsc(money(rec?.cibTotal || 0, lang))} · <b>Edahabia :</b> ${htmlEsc(money(rec?.edahabiaTotal || 0, lang))} · <b>Total Lot :</b> ${htmlEsc(money(rec?.batchTotal || 0, lang))}</div>
      <div><b>Terminal :</b> ${htmlEsc(rec?.terminalId || '—')} · <b>Lot / Remise :</b> ${htmlEsc(rec?.batchRef || '—')} · <b>Écart :</b> ${htmlEsc(money(summary?.variance || 0, lang))}</div>
      ${rec?.note ? `<div><b>Observation :</b> ${htmlEsc(rec.note)}</div>` : ''}
    </div>
    <table>
      <thead><tr><th>Opération</th><th>Origine</th><th class="num">Montant</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <div class="foot">
      <span>Opérateur : ${htmlEsc(rec?.userName || state?.user?.name || '—')}</span>
      <span>Visa Direction / Comptabilité</span>
    </div>`

  return noticeFrame(title, subtitle, body, lang)
}

import { makeSyncCode } from './sync.js'

export function defaultSettings() {
  return {
    hotelNameFr: '',
    hotelNameAr: '',
    addressFr: '',
    addressAr: '',
    phone: '',
    email: '',
    rc: '',
    nif: '',
    nis: '',
    ai: '',
    logo: '',
    colorTheme: 'lagoon',
    taxRate: 0,
    taxEnabled: true,
    taxIncluded: true,
    stayTax: 100,
    stayTaxEnabled: true,
    stampDutyEnabled: false,
    stampDutyMode: 'dz2026',
    stampDutyRate: 0,
    stampDutyAmount: 0,
    invoicePrefix: 'FAC',
    receiptPrefix: 'REC',
    checkInTime: '14:00',
    checkOutTime: '12:00',
    mealRates: { ro: 0, bb: 0, hb: 2800, fb: 4500 },
    stars: 3,
    setupComplete: false,
    profile: 'pending',
    autoBackup: true,
    autoDownload: true,
    weekendPct: 0,
    seasonPct: 0,
    seasonFrom: '',
    seasonTo: '',
    earlyCheckInFee: 0,
    lateCheckOutFee: 0,
    cancelFeePct: 0,
    noShowFeePct: 100,
    remises: [],
    tableCount: 12,
  }
}

const STAR_RATES = [0, 4000, 5500, 7500, 12000, 22000]

export function typesForStars(stars) {
  const s = Math.min(5, Math.max(1, Number(stars) || 3))
  const base = STAR_RATES[s]
  const types = [
    { id: 'std', nameFr: 'Standard', nameAr: 'عادية', capacity: 2, baseRate: base, singleRate: Math.round(base * 0.8), color: '#3d6b54' },
  ]
  if (s >= 2) types.push({ id: 'twin', nameFr: 'Lits jumeaux', nameAr: 'سريران', capacity: 2, baseRate: base, color: '#2c5282' })
  if (s >= 3) {
    types.push({ id: 'trp', nameFr: 'Triple', nameAr: 'ثلاثية', capacity: 3, baseRate: Math.round(base * 1.15), color: '#5a4a3a' })
    types.push({ id: 'fam', nameFr: 'Familiale', nameAr: 'عائلية', capacity: 4, baseRate: Math.round(base * 1.45), color: '#7c4a1a' })
  }
  if (s >= 4) {
    types.push({ id: 'dlx', nameFr: 'Deluxe', nameAr: 'ديلوكس', capacity: 2, baseRate: Math.round(base * 1.35), color: '#1e4d8c' })
    types.push({ id: 'sui', nameFr: 'Suite', nameAr: 'جناح', capacity: 4, baseRate: Math.round(base * 1.8), color: '#8a6a2a' })
  }
  if (s >= 5) {
    types.push({ id: 'pres', nameFr: 'Suite présidentielle', nameAr: 'جناح رئاسي', capacity: 4, baseRate: Math.round(base * 2.6), color: '#c4a35a' })
  }
  types.push({ id: 'staff', nameFr: 'Personnel', nameAr: 'العمال', capacity: 2, baseRate: 0, color: '#6b6358' })
  return types
}

function pickType(stars, index, perFloor) {
  if (stars >= 5 && index === perFloor) return 'pres'
  if (stars >= 4 && index === perFloor) return 'sui'
  if (stars >= 4 && index === perFloor - 1) return 'dlx'
  if (stars >= 3 && index === perFloor) return 'fam'
  if (stars >= 3 && index % 5 === 0) return 'trp'
  if (stars >= 2 && index % 3 === 0) return 'twin'
  return 'std'
}

export function generateHotel(cfg) {
  const stars = Math.min(5, Math.max(1, Number(cfg.stars) || 3))
  const floors = Math.max(1, Math.min(10, Number(cfg.floors) || 1))
  const per = Math.max(1, Math.min(40, Number(cfg.roomsPerFloor) || 10))
  const roomTypes = typesForStars(stars)
  const rooms = []
  for (let f = 1; f <= floors; f++) {
    for (let i = 1; i <= per; i++) {
      const number = `${f}${String(i).padStart(2, '0')}`
      const typeId = pickType(stars, i, per)
      const tp = roomTypes.find((x) => x.id === typeId) || roomTypes[0]
      const twin = typeId === 'twin'
      rooms.push({
        id: `r${number}`,
        number,
        floor: f,
        typeId,
        capacity: tp.capacity,
        condition: 'ready',
        notes: '',
        bedsFr: tp.capacity >= 4 ? '1 grand lit + lits séparés' : twin ? '2 lits séparés' : '1 grand lit',
        bedsAr: twin ? 'سريران منفصلان' : tp.capacity >= 4 ? 'سرير كبير + أسرة' : 'سرير كبير',
        extraFr: '',
        extraAr: '',
      })
    }
  }
  const city = cfg.city || ''
  return {
    settings: {
      ...defaultSettings(),
      hotelNameFr: cfg.hotelNameFr.trim(),
      hotelNameAr: (cfg.hotelNameAr || cfg.hotelNameFr).trim(),
      addressFr: cfg.addressFr || city,
      addressAr: cfg.addressAr || cfg.addressFr || city,
      phone: cfg.phone || '',
      email: cfg.email || '',
      rc: cfg.rc || '',
      nif: cfg.nif || '',
      nis: cfg.nis || '',
      ai: cfg.ai || '',
      logo: cfg.logo || '',
      stars,
      floors,
      roomsPerFloor: per,
      setupComplete: true,
      profile: 'custom',
      checkInTime: cfg.checkInTime || '14:00',
      checkOutTime: cfg.checkOutTime || '12:00',
      taxRate: cfg.taxRate != null ? Number(cfg.taxRate) : 0,
      taxEnabled: cfg.taxEnabled !== false && Number(cfg.taxRate || 0) > 0,
      stayTax: cfg.stayTax != null ? Number(cfg.stayTax) : 100,
      stayTaxEnabled: cfg.stayTaxEnabled !== false && Number(cfg.stayTax ?? 100) > 0,
      taxIncluded: true,
      stampDutyEnabled: cfg.stampDutyEnabled === true,
      stampDutyMode: cfg.stampDutyMode === 'custom' ? 'custom' : 'dz2026',
      stampDutyRate: Number(cfg.stampDutyRate) || 0,
      stampDutyAmount: Number(cfg.stampDutyAmount) || 0,
      syncCode: makeSyncCode(),
      syncMode: '',
      syncHost: '',
    },
    roomTypes,
    services: defaultServices(),
    users: defaultUsers(),
    rooms,
    guests: [],
    reservations: [],
    cashMoves: [],
    groups: [],
    handovers: [],
    dayCloses: [],
    housekeepingTasks: [],
    maintenanceRequests: [],
    audit: [],
  }
}

export function defaultServices() {
  return [
    { id: 's_bf', group: 'fb', nameFr: 'Petit déjeuner', nameAr: 'فطور', price: 1200 },
    { id: 's_lunch', group: 'fb', nameFr: 'Déjeuner restaurant', nameAr: 'غداء', price: 1800 },
    { id: 's_dinner', group: 'fb', nameFr: 'Dîner restaurant', nameAr: 'عشاء', price: 2200 },
    { id: 's_rest', group: 'fb', nameFr: 'Restaurant', nameAr: 'مطعم', price: 2000 },
    { id: 's_drink', group: 'fb', nameFr: 'Boisson', nameAr: 'مشروب', price: 300 },
    { id: 's_coffee', group: 'fb', nameFr: 'Café / thé', nameAr: 'قهوة / شاي', price: 250 },
    { id: 's_juice', group: 'fb', nameFr: 'Jus', nameAr: 'عصير', price: 400 },
    { id: 's_water', group: 'fb', nameFr: 'Eau minérale', nameAr: 'ماء معدني', price: 150 },
    { id: 's_minibar', group: 'fb', nameFr: 'Minibar', nameAr: 'ميني بار', price: 800 },
    { id: 's_extra', group: 'service', nameFr: 'Lit d’appoint', nameAr: 'سرير إضافي', price: 1500 },
    { id: 's_baby', group: 'service', nameFr: 'Lit bébé', nameAr: 'سرير طفل', price: 0 },
    { id: 's_laundry', group: 'service', nameFr: 'Blanchisserie', nameAr: 'غسيل ملابس', price: 600 },
    { id: 's_late', group: 'service', nameFr: 'Late check-out', nameAr: 'مغادرة متأخرة', price: 2500 },
    { id: 's_tr', group: 'service', nameFr: 'Transfert aéroport', nameAr: 'نقل المطار', price: 4500 },
  ]
}

export function mergeServices(list) {
  const cur = Array.isArray(list) ? list.map((s) => ({
    group: s.group || (['s_bf', 's_lunch', 's_dinner', 's_rest', 's_drink', 's_coffee', 's_juice', 's_water', 's_minibar'].includes(s.id) ? 'fb' : 'service'),
    ...s,
  })) : []
  const ids = new Set(cur.map((s) => s.id))
  return [...cur, ...defaultServices().filter((s) => !ids.has(s.id))]
}

const DEMO_STAFF_NAMES = {
  'Amina Ziani': 'Propriétaire',
  Direction: 'Propriétaire',
  'Karim Bensalah': 'Réception',
  'Nadir Mebarki': 'Comptable',
  'Fatima Cherif': 'Gouvernante',
}

export function defaultUsers() {
  return [
    { id: 'u_admin', username: 'admin', password: 'admin123', name: 'Propriétaire', role: 'admin' },
    { id: 'u_rec', username: 'reception', password: 'reception', name: 'Réception', role: 'reception' },
    { id: 'u_acc', username: 'comptable', password: 'comptable', name: 'Comptable', role: 'accountant' },
    { id: 'u_rest', username: 'restaurant', password: 'restaurant', name: 'Restaurant', role: 'restaurant' },
  ]
}

const KEEP_ROLES = new Set(['admin', 'reception', 'accountant', 'restaurant', 'housekeeping', 'maintenance'])

export function mergeUsers(list) {
  const cur = (Array.isArray(list) ? list : [])
    .filter((u) => KEEP_ROLES.has(u.role) && u.username !== 'gerant' && u.username !== 'menage')
    .map((u) => ({
      ...u,
      name: DEMO_STAFF_NAMES[u.name] || u.name,
    }))
  const ids = new Set(cur.map((u) => u.id))
  const names = new Set(cur.map((u) => u.username))
  const roles = new Set(cur.map((u) => u.role))
  for (const u of defaultUsers()) {
    if (!roles.has(u.role) && !ids.has(u.id) && !names.has(u.username)) cur.push(u)
  }
  return cur
}

export function emptyHotel() {
  return {
    settings: defaultSettings(),
    roomTypes: typesForStars(3),
    services: defaultServices(),
    users: defaultUsers(),
    rooms: [],
    guests: [],
    reservations: [],
    cashMoves: [],
    groups: [],
    handovers: [],
    dayCloses: [],
    housekeepingTasks: [],
    maintenanceRequests: [],
    audit: [],
  }
}

export function buildSeed(_today) {
  return emptyHotel()
}

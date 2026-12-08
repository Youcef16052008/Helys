import { addDays, uid } from './utils.js'
import { makeSyncCode } from './sync.js'

export function defaultSettings() {
  return {
    hotelNameFr: '',
    hotelNameAr: '',
    addressFr: '',
    addressAr: '',
    phone: '',
    email: '',
    logo: '',
    colorTheme: 'lagoon',
    taxRate: 0,
    taxEnabled: true,
    taxIncluded: true,
    stayTax: 100,
    stayTaxEnabled: true,
    stampDutyEnabled: false,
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

export function defaultRoomTypes() {
  return [
    { id: 'ihssen', nameFr: 'Ihssen — احسان', nameAr: 'إحسان', capacity: 2, baseRate: 7500, singleRate: 6000, color: '#3d6b54' },
    { id: 'twem', nameFr: 'Twem — توام', nameAr: 'توام', capacity: 2, baseRate: 7500, color: '#2c5282' },
    { id: 'ahbab', nameFr: 'Ahbab — أحباب', nameAr: 'أحباب', capacity: 3, baseRate: 8500, color: '#5a4a3a' },
    { id: 'ayla', nameFr: 'Ayla — عايلة', nameAr: 'عايلة', capacity: 4, baseRate: 11000, color: '#7c4a1a' },
    { id: 'zawya', nameFr: 'Zawya — زاوية', nameAr: 'زاوية', capacity: 4, baseRate: 11500, color: '#8a6a2a' },
    { id: 'staff', nameFr: 'Personnel', nameAr: 'العمال', capacity: 2, baseRate: 0, color: '#6b6358' },
    { id: 'depot', nameFr: 'Dépôt', nameAr: 'مخزن', capacity: 0, baseRate: 0, color: '#57534e' },
  ]
}

/** 1er étage — literie réelle + types officiels gbhotel.dz */
const FLOOR1 = {
  '101': { floor: 1, typeId: 'ihssen', capacity: 2, bedsFr: '1 grand lit', bedsAr: 'سرير كبير', extraFr: '22 m² · vue parc Grand Bassin', extraAr: '22 م² · إطلالة على حديقة الحوض الكبير' },
  '102': { floor: 1, typeId: 'ihssen', capacity: 2, bedsFr: '1 grand lit', bedsAr: 'سرير كبير', extraFr: '22 m² · vue parc Grand Bassin', extraAr: '22 م² · إطلالة على حديقة الحوض الكبير' },
  '103': { floor: 1, typeId: 'ihssen', capacity: 2, bedsFr: '1 grand lit', bedsAr: 'سرير كبير', extraFr: '22 m² · vue parc Grand Bassin', extraAr: '22 م² · إطلالة على حديقة الحوض الكبير' },
  '105': { floor: 1, typeId: 'ihssen', capacity: 2, bedsFr: '1 grand lit', bedsAr: 'سرير كبير', extraFr: '22 m² · vue parc Grand Bassin', extraAr: '22 م² · إطلالة على حديقة الحوض الكبير' },
  '106': { floor: 1, typeId: 'ihssen', capacity: 2, bedsFr: '1 grand lit', bedsAr: 'سرير كبير', extraFr: '22 m² · vue parc Grand Bassin', extraAr: '22 م² · إطلالة على حديقة الحوض الكبير' },
  '104': { floor: 1, typeId: 'twem', capacity: 2, bedsFr: '2 lits séparés', bedsAr: 'سريران منفصلان', extraFr: '22 m² · vue cour ou rue', extraAr: '22 م² · إطلالة على الفناء أو الشارع' },
  '110': { floor: 1, typeId: 'twem', capacity: 2, bedsFr: '2 lits séparés', bedsAr: 'سريران منفصلان', extraFr: '22 m² · vue cour ou rue', extraAr: '22 م² · إطلالة على الفناء أو الشارع' },
  '107': { floor: 1, typeId: 'ahbab', capacity: 3, bedsFr: '3 lits séparés', bedsAr: '3 أسرة منفصلة', extraFr: '22 m² · vue cour', extraAr: '22 م² · إطلالة على الفناء' },
  '108': { floor: 1, typeId: 'staff', capacity: 2, bedsFr: 'Chambre personnel', bedsAr: 'غرفة العمال', extraFr: 'Réservée aux travailleurs — non vendue', extraAr: 'مخصصة للعمال — غير معروضة للبيع' },
  '109': { floor: 1, typeId: 'twem', capacity: 2, bedsFr: '2 lits séparés', bedsAr: 'سريران منفصلان', extraFr: '22 m² · vue cour ou rue', extraAr: '22 م² · إطلالة على الفناء أو الشارع' },
  '111': { floor: 1, typeId: 'depot', capacity: 0, bedsFr: 'Dépôt — lits bébé', bedsAr: 'مخزن أسرة الأطفال', extraFr: 'Non louée · stockage des lits bébé de l’étage', extraAr: 'غير معروضة للإيجار · تخزين أسرة الأطفال' },
  '112': { floor: 1, typeId: 'ihssen', capacity: 3, nightlyRate: 9000, bedsFr: '1 grand lit + 1 lit supplémentaire', bedsAr: 'سرير كبير + سرير إضافي', extraFr: '22 m² · 3 personnes (lit d’appoint inclus)', extraAr: '22 م² · 3 أشخاص (سرير إضافي مشمول)' },
  S11: {
    floor: 1, typeId: 'ayla', capacity: 5,
    bedsFr: '1 grand lit + 3 lits séparés',
    bedsAr: 'سرير كبير + 3 أسرة منفصلة',
    extraFr: '28 m² · familiale · vue rue',
    extraAr: '28 م² · عائلية · إطلالة على الشارع',
  },
  S12: {
    floor: 1, typeId: 'zawya', capacity: 2,
    bedsFr: 'Chambre couple (grand lit)',
    bedsAr: 'غرفة زوجية (سرير كبير)',
    extraFr: '32 m² · salon 2 canapés · balcon · vue Grand Bassin',
    extraAr: '32 م² · صالون بكنبتين · شرفة · إطلالة على الحوض الكبير',
  },
}

function copyFloor(specs, toFloor) {
  const out = {}
  Object.entries(specs).forEach(([num, spec]) => {
    const newNum = num.startsWith('S') ? `S${toFloor}${num.slice(2)}` : `${toFloor}${num.slice(1)}`
    out[newNum] = { ...spec, floor: toFloor }
  })
  return out
}

export const ROOM_SPECS = { ...FLOOR1, ...copyFloor(FLOOR1, 2), ...copyFloor(FLOOR1, 3) }

export function applyRoomDetails(rooms) {
  const byNum = Object.fromEntries((rooms || []).map((r) => [r.number, r]))
  return Object.entries(ROOM_SPECS).map(([number, spec]) => {
    const prev = byNum[number] || {}
    return {
      id: prev.id || `r${number}`,
      number,
      condition: prev.condition || 'ready',
      notes: prev.notes || (spec.typeId === 'staff' ? 'Chambre personnel / travailleurs' : ''),
      extraFr: '',
      extraAr: '',
      ...prev,
      ...spec,
    }
  })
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

function buildRooms() {
  const rooms = []
  const add = (nums, typeId, floor) => {
    nums.forEach((n) => {
      rooms.push({
        id: `r${n}`,
        number: String(n),
        floor,
        typeId,
        condition: 'ready',
        notes: '',
      })
    })
  }
  add([101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 112], 'ihssen', 1)
  add(['S11', 'S12'], 'zawya', 1)
  return applyRoomDetails(rooms)
}

function guests() {
  return [
    { id: 'g1', firstName: 'Karim', lastName: 'Benali', phone: '0551 23 44 10', email: 'k.benali@mail.dz', idType: 'cin', idNumber: '16 93 12 45 67 89', nationality: 'Algérienne', city: 'Tlemcen', country: 'Algérie', notes: '' },
    { id: 'g2', firstName: 'Fatima', lastName: 'Amrani', phone: '0662 18 90 22', email: 'f.amrani@mail.dz', idType: 'cin', idNumber: '16 88 04 11 22 33', nationality: 'Algérienne', city: 'Oran', country: 'Algérie', notes: '' },
    { id: 'g3', firstName: 'Marie', lastName: 'Dupont', phone: '+33 6 12 34 56 78', email: 'marie.dupont@mail.fr', idType: 'passport', idNumber: '12AB88990', nationality: 'Française', city: 'Lyon', country: 'France', notes: 'Étage calme de préférence' },
    { id: 'g4', firstName: 'Omar', lastName: 'Al-Farsi', phone: '+971 50 123 4567', email: 'o.alfarsi@mail.ae', idType: 'passport', idNumber: 'UAE339201', nationality: 'Émiratie', city: 'Dubaï', country: 'EAU', notes: '' },
    { id: 'g5', firstName: 'Youcef', lastName: 'Mansouri', phone: '0770 44 12 98', email: 'y.mansouri@mail.dz', idType: 'cin', idNumber: '13 91 08 77 12 01', nationality: 'Algérienne', city: 'Tlemcen', country: 'Algérie', notes: '' },
    { id: 'g6', firstName: 'Hassan', lastName: 'El Idrissi', phone: '+212 661 22 33 44', email: 'h.elidrissi@mail.ma', idType: 'passport', idNumber: 'MA102938', nationality: 'Marocaine', city: 'Fès', country: 'Maroc', notes: '' },
    { id: 'g7', firstName: 'Nadia', lastName: 'Khelifi', phone: '0549 77 01 23', email: 'n.khelifi@mail.dz', idType: 'cin', idNumber: '16 95 02 19 88 44', nationality: 'Algérienne', city: 'Alger', country: 'Algérie', notes: '' },
    { id: 'g8', firstName: 'Sofia', lastName: 'Bianchi', phone: '+39 347 111 2233', email: 's.bianchi@mail.it', idType: 'passport', idNumber: 'YA4455667', nationality: 'Italienne', city: 'Milan', country: 'Italie', notes: '' },
    { id: 'g9', firstName: 'Ahmed', lastName: 'Taleb', phone: '0560 12 45 78', email: 'a.taleb@mail.dz', idType: 'cin', idNumber: '09 87 11 00 22 55', nationality: 'Algérienne', city: 'Blida', country: 'Algérie', notes: '' },
    { id: 'g10', firstName: 'Claire', lastName: 'Moreau', phone: '+33 7 88 90 11 22', email: 'c.moreau@mail.fr', idType: 'passport', idNumber: 'FR7788123', nationality: 'Française', city: 'Paris', country: 'France', notes: '' },
    { id: 'g11', firstName: 'Rachid', lastName: 'Ziani', phone: '0555 90 34 12', email: 'r.ziani@mail.dz', idType: 'cin', idNumber: '16 80 06 14 77 02', nationality: 'Algérienne', city: 'Tlemcen', country: 'Algérie', notes: 'Client régulier' },
    { id: 'g12', firstName: 'Leila', lastName: 'Hamdani', phone: '0671 23 88 09', email: 'l.hamdani@mail.dz', idType: 'cin', idNumber: '31 94 03 66 11 90', nationality: 'Algérienne', city: 'Oran', country: 'Algérie', notes: '' },
    { id: 'g13', firstName: 'Abdellah', lastName: 'Toumi', phone: '0771 45 67 89', email: 'a.toumi@mail.dz', idType: 'cin', idNumber: '16 92 12 33 44 01', nationality: 'Algérienne', city: 'Maghnia', country: 'Algérie', notes: '' },
    { id: 'g14', firstName: 'Yasmine', lastName: 'Benkhaled', phone: '0558 11 22 33', email: 'y.benkhaled@mail.dz', idType: 'cin', idNumber: '16 97 01 55 66 77', nationality: 'Algérienne', city: 'Tlemcen', country: 'Algérie', notes: '' },
    { id: 'g15', firstName: 'Pierre', lastName: 'Lefèvre', phone: '+33 6 98 76 54 32', email: 'p.lefevre@mail.fr', idType: 'passport', idNumber: 'FR1200456', nationality: 'Française', city: 'Marseille', country: 'France', notes: '' },
    { id: 'g16', firstName: 'Samir', lastName: 'Bouazza', phone: '0661 09 18 27', email: 's.bouazza@mail.dz', idType: 'cin', idNumber: '02 90 07 12 34 56', nationality: 'Algérienne', city: 'Chlef', country: 'Algérie', notes: '' },
  ]
}

function pay(amount, date, method = 'cash') {
  return { id: uid('pay'), amount, date, method, note: '' }
}

function charge(desc, amount, qty, date) {
  return { id: uid('ch'), desc, amount, qty, date }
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

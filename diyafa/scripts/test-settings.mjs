import { applySaveHotel } from '../src/settingsSave.js'

let n = 0
function ok(cond, msg) {
  if (!cond) {
    console.error('FAIL', msg)
    process.exitCode = 1
    return
  }
  n += 1
  console.log('ok', msg)
}

const base = {
  user: { id: 'u_admin', role: 'admin', username: 'admin', name: 'Direction' },
  settings: { hotelNameFr: 'Ancien', hotelNameAr: '', setupComplete: true, phone: '' },
  roomTypes: [{ id: 't1', nameFr: 'Double', baseRate: 5000 }],
  services: [{ id: 's1', nameFr: 'PDJ', price: 1000 }],
  users: [
    { id: 'u_admin', name: 'Direction', username: 'admin', password: 'admin123', role: 'admin' },
    { id: 'u_rec', name: 'Réception', username: 'reception', password: 'reception', role: 'reception' },
  ],
  toast: null,
}

const saved = applySaveHotel(base, {
  settings: { ...base.settings, hotelNameFr: 'Marriott Tlemcen', phone: '043 41 49 89' },
  roomTypes: [{ id: 't1', nameFr: 'Double', baseRate: 9000 }],
  services: [{ id: 's1', nameFr: 'PDJ', price: 1500 }],
  users: [
    { id: 'u_admin', name: 'Ilyes', username: 'ilyes', password: 'azerty', role: 'admin' },
    { id: 'u_rec', name: 'Karim', username: 'karim', password: '1234', role: 'reception' },
  ],
})

ok(saved.settings.hotelNameFr === 'Marriott Tlemcen', 'nom hôtel enregistré')
ok(saved.settings.phone === '043 41 49 89', 'téléphone enregistré')
ok(saved.roomTypes[0].baseRate === 9000, 'prix chambre enregistré')
ok(saved.services[0].price === 1500, 'prix service enregistré')
ok(saved.users[0].name === 'Ilyes', 'nom utilisateur enregistré')
ok(saved.users[0].username === 'ilyes', 'identifiant enregistré')
ok(saved.users[0].password === 'azerty', 'mot de passe enregistré')
ok(saved.users[1].password === '1234', 'mot de passe 2e utilisateur')
ok(saved.toast === 'settingsSaved', 'message enregistré')

const silent = applySaveHotel(base, {
  settings: { ...base.settings, hotelNameFr: 'Auto' },
  silent: true,
})
ok(silent.settings.hotelNameFr === 'Auto', 'auto-save écrit le nom')
ok(silent.toast !== 'settingsSaved', 'auto-save sans toast')

const rec = applySaveHotel(
  { ...base, user: { id: 'u_rec', role: 'reception' } },
  { settings: { hotelNameFr: 'Hack' }, users: [] },
)
ok(rec.settings.hotelNameFr === 'Ancien', 'réception ne peut pas écrire')
ok(rec.toast === 'noAccess', 'accès refusé')
ok(Array.isArray(rec.users) && rec.users.length === 2, 'users inchangés si refus')

const keepUsers = applySaveHotel(
  { ...base, user: { id: 'u_admin', role: 'admin' } },
  { settings: { hotelNameFr: 'X' } },
)
ok(keepUsers.users[0].name === 'Direction', 'users gardés si non envoyés')

const disk = JSON.parse(JSON.stringify({
  settings: saved.settings,
  roomTypes: saved.roomTypes,
  services: saved.services,
  users: saved.users,
}))
ok(disk.settings.hotelNameFr === 'Marriott Tlemcen', 'disque : nom hôtel')
ok(disk.roomTypes[0].baseRate === 9000, 'disque : prix chambre')
ok(disk.users[0].name === 'Ilyes', 'disque : nom utilisateur')
ok(disk.users[0].password === 'azerty', 'disque : mot de passe')

const reloaded = applySaveHotel(base, disk)
ok(reloaded.settings.hotelNameFr === 'Marriott Tlemcen', 'rechargement : nom hôtel')
ok(reloaded.users[0].password === 'azerty', 'rechargement : mot de passe')

console.log(`\n${n} tests OK`)
if (process.exitCode) process.exit(1)

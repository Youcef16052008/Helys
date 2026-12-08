import { readFileSync } from 'node:fs'
import { dict } from '../src/i18n.js'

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

const reservation = readFileSync(new URL('../src/ReservationModal.jsx', import.meta.url), 'utf8')
const publicBook = readFileSync(new URL('../src/pages/Book.jsx', import.meta.url), 'utf8')
const policeForm = readFileSync(new URL('../src/PoliceFormModal.jsx', import.meta.url), 'utf8')
const guestEntry = reservation.split('{creatingGuest ? (')[1]?.split(') : (')[0] || ''

for (const field of ["t(lang, 'lastName')", "t(lang, 'firstName')", "t(lang, 'phone')", "t(lang, 'email')"]) {
  ok(guestEntry.includes(field), `nouvelle réservation : champ ${field}`)
}
for (const policeField of ['idType', 'idNumber', 'nationality', 'birthDate', 'birthPlace', 'gender']) {
  ok(!guestEntry.includes(policeField), `nouvelle réservation sans champ police ${policeField}`)
  ok(policeForm.includes(policeField), `formulaire police séparé : ${policeField}`)
}
ok(!reservation.includes("t(lang, 'idNumber')") && !reservation.includes("t(lang, 'nationality')"), 'aucun renseignement de fiche police dans la réservation')
ok(reservation.includes("t(lang, 'totalPersons')"), 'total affiché dans la réservation')
ok(reservation.includes('Number(adults)') && reservation.includes('Number(children)'), 'total réservation calculé avec adultes et enfants')
ok(reservation.includes("setPoliceOpen(true)"), 'formulaire police ouvert séparément depuis le séjour')
ok(policeForm.includes("api.patchRes(res.id, { occupants: people })"), 'personnes de la fiche enregistrées sur le séjour')
ok(policeForm.includes('api.upsertGuest({'), 'identité du client principal enregistrée dans son dossier')

ok(publicBook.includes("t(lang, 'email')"), 'réservation publique demande l’e-mail')
ok(publicBook.includes('email: email.trim()'), 'e-mail public enregistré')
ok(publicBook.includes("t(lang, 'totalPersons')"), 'total affiché sur la réservation publique')
ok(publicBook.includes('Number(adults)') && publicBook.includes('Number(children)'), 'total public calculé avec adultes et enfants')
ok(!publicBook.includes("t(lang, 'idNumber')") && !publicBook.includes("t(lang, 'nationality')"), 'réservation publique sans champs police')

for (const lang of ['fr', 'ar', 'en']) {
  ok(Boolean(dict[lang].totalPersons), `${lang} : traduction du total des personnes`)
  ok(Boolean(dict[lang].policeForm), `${lang} : traduction de la fiche police séparée`)
  ok(Boolean(dict[lang].policeFormHint), `${lang} : traduction de l’aide fiche police`)
}

console.log(`\n${n} tests OK`)
if (process.exitCode) process.exit(1)

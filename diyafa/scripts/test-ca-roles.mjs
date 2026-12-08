import { can, canSeeCa, canPage, roleLabelKey } from '../src/roles.js'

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

ok(canSeeCa('admin'), 'propriétaire voit le CA')
ok(canSeeCa('manager'), 'gérant voit le CA')
ok(canSeeCa('accountant'), 'comptable voit le CA')
ok(!canSeeCa('reception'), 'réception ne voit pas le CA')
ok(!canSeeCa('housekeeping'), 'gouvernante ne voit pas le CA')
ok(canPage('reception', 'cash'), 'réception a la caisse (sans CA)')
ok(!canPage('reception', 'owner'), 'réception sans vue globale')
ok(canPage('manager', 'cash'), 'gérant a la caisse')
ok(canPage('manager', 'dashboard'), 'gérant a le tableau de bord')
ok(can('manager', 'settingsWrite'), 'gérant peut enregistrer les paramètres')
ok(!can('manager', 'users'), 'gérant ne gère pas les comptes')
ok(!can('reception', 'seeCa'), 'réception sans seeCa')
ok(roleLabelKey('admin') === 'roleAdmin', 'libellé propriétaire')
ok(roleLabelKey('manager') === 'roleManager', 'libellé gérant')

console.log(`\n${n} tests OK`)
if (process.exitCode) process.exit(1)

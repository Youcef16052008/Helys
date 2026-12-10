import test from 'node:test'
import assert from 'node:assert/strict'
import { createHubServer } from '../v2/hub/server.js'
import { createV2Session, normalizeHubUrl } from '../src/v2Client.js'

test('Frontend v2Client <-> V2 SQLite LAN Hub: URL guard, strict CORS, state sync, live SSE, conflict 409 & logout', async () => {
  // 1. Strict URL sanitizer blocks unsafe schemes
  assert.equal(normalizeHubUrl('javascript:alert(1)'), '')
  assert.equal(normalizeHubUrl('file:///etc/passwd'), '')
  assert.equal(normalizeHubUrl('http://192.168.1.25:17432/extra/path'), 'http://192.168.1.25:17432')

  // 2. Start live V2 Hub on ephemeral port
  const hub = await createHubServer({ dbPath: ':memory:', host: '127.0.0.1', port: 0 })
  const { url } = await hub.start()

  let unsub = () => {}
  try {
    // 3. Strict CORS allowlist rejects external origins and allows localhost/LAN
    const badCors = await fetch(`${url}/api/v2/health`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example.com' },
    })
    assert.equal(badCors.status, 403)
    assert.equal(badCors.headers.get('access-control-allow-origin'), null)

    const okCors = await fetch(`${url}/api/v2/health`, {
      method: 'OPTIONS',
      headers: { Origin: 'http://192.168.1.42:3000' },
    })
    assert.equal(okCors.status, 204)
    assert.equal(okCors.headers.get('access-control-allow-origin'), 'http://192.168.1.42:3000')

    // 4. Desk 1 probes health, bootstraps hotel, and logs in
    const desk1 = createV2Session()
    const desk2 = createV2Session()

    const h0 = await desk1.health(url)
    assert.equal(h0.ok, true)
    assert.equal(h0.initialized, false)

    const boot = await desk1.bootstrap(url, {
      hotelNameFr: 'Hôtel El Aurassi LAN',
      adminUsername: 'admin',
      adminPassword: 'StrongPass2026!',
      floors: 1,
      roomsPerFloor: 3,
      baseRate: 9500,
    })
    assert.equal(boot.ok, true)
    assert.equal(boot.roomCount, 3)

    const login1 = await desk1.login(url, 'admin', 'StrongPass2026!')
    assert.equal(login1.ok, true)
    assert.equal(login1.user.role, 'admin')

    const login2 = await desk2.login(url, 'admin', 'StrongPass2026!')
    assert.equal(login2.ok, true)

    // 5. Pull synthesized V2 state and verify no password hashes are ever exposed
    const initial = await desk1.pullState()
    assert.equal(initial.ok, true)
    assert.equal(initial.version, 1)
    assert.equal(initial.data.settings.hotelNameFr, 'Hôtel El Aurassi LAN')
    assert.equal(initial.data.rooms.length, 3)
    for (const u of initial.data.users) {
      assert.equal(u.password, '')
      assert.equal(u.password_hash, undefined)
    }

    // 6. Desk 2 subscribes to live authenticated SSE stream (Bearer header, no URL token)
    const received = []
    let onlineSeen = false
    unsub = desk2.subscribeEvents({
      onEvent: (ev) => received.push(ev),
      onStatus: ({ online }) => { if (online) onlineSeen = true },
    })

    // Wait briefly for SSE handshake
    for (let i = 0; i < 20 && !onlineSeen; i += 1) {
      await new Promise((r) => setTimeout(r, 40))
    }
    assert.equal(onlineSeen, true, 'Desk 2 SSE stream should connect cleanly')

    // 7. Desk 1 adds a guest + reservation and pushes state v2
    const nextState = structuredClone(initial.data)
    nextState.guests.push({
      id: 'g_lan_1',
      firstName: 'Yasmine',
      lastName: 'Khelifi',
      phone: '0551234567',
      nationality: 'Algérienne',
      idType: 'cin',
      idNumber: '109283746',
    })
    nextState.reservations.push({
      id: 'res_lan_1',
      guestId: 'g_lan_1',
      roomId: nextState.rooms[0].id,
      checkIn: '2026-12-10',
      checkOut: '2026-12-13',
      status: 'confirmed',
      adults: 2,
      children: 0,
      mealPlan: 'bb',
      rate: 9500,
      charges: [],
      payments: [],
    })

    const push1 = await desk1.pushState(nextState, { expectedVersion: initial.version })
    assert.equal(push1.ok, true, `push1 failed: ${JSON.stringify(push1)}`)
    assert.equal(push1.version, 2)

    // Wait for Desk 2 to receive live state.updated SSE event
    for (let i = 0; i < 25 && !received.some((e) => e.type === 'state.updated'); i += 1) {
      await new Promise((r) => setTimeout(r, 40))
    }
    const updateEv = received.find((e) => e.type === 'state.updated')
    assert.ok(updateEv, 'Desk 2 should receive state.updated SSE event from Desk 1 push')
    assert.equal(updateEv.data.version, 2)

    // 8. Desk 2 pulls updated state and verifies guest & booking synced
    const pulled2 = await desk2.pullState()
    assert.equal(pulled2.ok, true)
    assert.equal(pulled2.version, 2)
    assert.equal(pulled2.data.reservations.length, 1)
    assert.equal(pulled2.data.guests[0].lastName, 'Khelifi')

    // 9. Optimistic concurrency: stale expectedVersion=1 must return 409 VERSION_CONFLICT
    const stalePush = await desk2.pushState(pulled2.data, { expectedVersion: 1 })
    assert.equal(stalePush.ok, false)
    assert.equal(stalePush.conflict, true)
    assert.equal(stalePush.status, 409)
    assert.equal(stalePush.current.version, 2)

    // 10. Server password hash must remain intact after state sync (login still works!)
    const reLogin = await createV2Session().login(url, 'admin', 'StrongPass2026!')
    assert.equal(reLogin.ok, true)

    // 11. Test logout revokes token
    await desk1.logout()
    assert.equal(desk1.isConnected(), false)
    const afterLogout = await desk1.pullState()
    assert.equal(afterLogout.ok, false)
  } finally {
    unsub()
    await hub.stop()
  }
})

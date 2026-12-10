import test from 'node:test'
import assert from 'node:assert/strict'
import { createHubServer } from '../v2/hub/server.js'
import { createV2Session } from '../src/v2Client.js'
import {
  assertSafeExternalUrl,
  buildHubRoomIcal,
  getPublicSatimStatus,
  isPrivateOrReservedIp,
  signIcalToken,
  verifyIcalToken,
} from '../v2/hub/satim.js'

async function reqJson(baseUrl, path, { method = 'GET', token = '', body = null } = {}) {
  const headers = {}
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== null) headers['Content-Type'] = 'application/json'
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  let json = null
  try { json = JSON.parse(text) } catch { /* plain text */ }
  return { status: res.status, headers: res.headers, text, json }
}

test('Phase 4A: HMAC-signed live .ics OTA feeds (zero guest PII) & SSRF-hardened iCal proxy', async () => {
  // Pure IP/SSRF checks
  assert.equal(isPrivateOrReservedIp('127.0.0.1'), true)
  assert.equal(isPrivateOrReservedIp('10.0.0.5'), true)
  assert.equal(isPrivateOrReservedIp('172.16.4.2'), true)
  assert.equal(isPrivateOrReservedIp('192.168.1.50'), true)
  assert.equal(isPrivateOrReservedIp('169.254.169.254'), true)
  assert.equal(isPrivateOrReservedIp('::1'), true)
  assert.equal(isPrivateOrReservedIp('::ffff:127.0.0.1'), true)
  assert.equal(isPrivateOrReservedIp('8.8.8.8'), false)

  await assert.rejects(() => assertSafeExternalUrl('http://127.0.0.1:17432/secret'), /blocked/i)
  await assert.rejects(() => assertSafeExternalUrl('http://169.254.169.254/latest/meta-data/'), /blocked/i)
  await assert.rejects(() => assertSafeExternalUrl('file:///etc/passwd'), /HTTP\/HTTPS/i)
  await assert.rejects(() => assertSafeExternalUrl('https://evil.example/cal.ics', async () => [{ address: '10.0.0.2' }]), /private|reserved/i)

  const fakeRemoteIcs = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'BEGIN:VEVENT',
    'UID:booking-123@booking.com',
    'DTSTART;VALUE=DATE:20261220',
    'DTEND;VALUE=DATE:20261223',
    'SUMMARY:CLOSED - Not available',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n')

  const mockFetch = async (url) => {
    if (String(url).includes('oversized.example')) {
      return { ok: true, status: 200, text: async () => 'BEGIN:VCALENDAR\n' + 'X'.repeat(1_200_000) }
    }
    if (String(url).includes('redirect.example')) {
      return { ok: false, status: 302, text: async () => '' }
    }
    return { ok: true, status: 200, text: async () => fakeRemoteIcs }
  }
  const mockDns = async () => [{ address: '93.184.216.34' }]

  const hub = await createHubServer({
    dbPath: ':memory:',
    port: 0,
    fetchImpl: mockFetch,
    dnsLookup: mockDns,
  })
  const { url: baseUrl } = await hub.start()

  try {
    // Bootstrap & login
    const boot = await reqJson(baseUrl, '/api/v2/bootstrap', {
      method: 'POST',
      body: {
        hotelNameFr: 'Hôtel El Djazaïr',
        adminUsername: 'admin',
        adminPassword: 'secret123',
        floors: 1,
        roomsPerFloor: 2,
        users: [{ username: 'hk1', password: 'hkpassword', role: 'housekeeping', fullName: 'Nadia' }],
      },
    })
    assert.equal(boot.status, 201)

    const login = await reqJson(baseUrl, '/api/v2/auth/login', {
      method: 'POST',
      body: { username: 'admin', password: 'secret123' },
    })
    assert.equal(login.status, 200)
    const adminToken = login.json.token

    const hkLogin = await reqJson(baseUrl, '/api/v2/auth/login', {
      method: 'POST',
      body: { username: 'hk1', password: 'hkpassword' },
    })
    const hkToken = hkLogin.json.token

    // Create a guest with sensitive PII and a reservation on room r101
    const gRes = await reqJson(baseUrl, '/api/v2/guests', {
      method: 'POST',
      token: adminToken,
      body: {
        firstName: 'Karim',
        lastName: 'Bensalah',
        phone: '+213555998877',
        idNumber: 'CIN-99887766',
      },
    })
    assert.equal(gRes.status, 201)

    const rRes = await reqJson(baseUrl, '/api/v2/reservations', {
      method: 'POST',
      token: adminToken,
      body: {
        guestId: gRes.json.guest.id,
        roomId: 'r101',
        checkIn: '2026-12-15',
        checkOut: '2026-12-18',
        nightlyRate: 9000,
      },
    })
    assert.equal(rRes.status, 201)

    // Housekeeping cannot list feeds or call iCal proxy
    const hkFeeds = await reqJson(baseUrl, '/api/v2/ical/feeds', { token: hkToken })
    assert.equal(hkFeeds.status, 403)

    // Admin fetches signed feed URLs
    const feedsRes = await reqJson(baseUrl, '/api/v2/ical/feeds', { token: adminToken })
    assert.equal(feedsRes.status, 200)
    assert.equal(feedsRes.json.feeds.length, 2)
    const feed101 = feedsRes.json.feeds.find((f) => f.roomId === 'r101')
    assert.ok(feed101?.path.includes('token='))

    // Reject missing or tampered feed token
    const noTok = await reqJson(baseUrl, '/api/v2/ical/rooms/r101.ics')
    assert.equal(noTok.status, 403)
    const badTok = await reqJson(baseUrl, '/api/v2/ical/rooms/r101.ics?token=forged-token')
    assert.equal(badTok.status, 403)

    // Fetch live .ics feed without staff Bearer token using signed feed token
    const liveIcs = await reqJson(baseUrl, feed101.path)
    assert.equal(liveIcs.status, 200)
    assert.match(liveIcs.headers.get('content-type') || '', /text\/calendar/i)
    assert.match(liveIcs.text, /BEGIN:VCALENDAR/)
    assert.match(liveIcs.text, /DTSTART;VALUE=DATE:20261215/)
    assert.match(liveIcs.text, /DTEND;VALUE=DATE:20261218/)
    // Strictly ZERO guest PII leaked
    assert.equal(liveIcs.text.includes('Karim'), false)
    assert.equal(liveIcs.text.includes('Bensalah'), false)
    assert.equal(liveIcs.text.includes('555998877'), false)
    assert.equal(liveIcs.text.includes('CIN-99887766'), false)

    // Token verification helper sanity check
    const tok = signIcalToken('test-secret-1234', 'htl_1', 'r101')
    assert.equal(verifyIcalToken('test-secret-1234', 'htl_1', 'r101', tok), true)
    assert.equal(verifyIcalToken('test-secret-1234', 'htl_1', 'r102', tok), false)
    assert.match(buildHubRoomIcal({ id: 'r102', number: '102', condition: 'ooo' }, [], 'Test'), /Maintenance/)

    // SSRF proxy blocks internal targets, redirects, and oversized payloads
    const ssrf1 = await reqJson(baseUrl, '/api/v2/ical/fetch', {
      method: 'POST',
      token: adminToken,
      body: { url: 'http://127.0.0.1:17432/api/v2/health' },
    })
    assert.equal(ssrf1.status, 400)

    const ssrfRedir = await reqJson(baseUrl, '/api/v2/ical/fetch', {
      method: 'POST',
      token: adminToken,
      body: { url: 'https://redirect.example/cal.ics' },
    })
    assert.equal(ssrfRedir.status, 400)

    const ssrfBig = await reqJson(baseUrl, '/api/v2/ical/fetch', {
      method: 'POST',
      token: adminToken,
      body: { url: 'https://oversized.example/cal.ics' },
    })
    assert.equal(ssrfBig.status, 413)

    // Valid external iCal fetch via Hub proxy succeeds
    const okProxy = await reqJson(baseUrl, '/api/v2/ical/fetch', {
      method: 'POST',
      token: adminToken,
      body: { url: 'https://admin.booking.com/hotel/cal.ics' },
    })
    assert.equal(okProxy.status, 200)
    assert.match(okProxy.json.text, /booking-123@booking\.com/)
  } finally {
    await hub.stop()
  }
})

test('Phase 4B: Server-side SATIM gateway proxy (credentials never leaked, idempotent settlement, production & sandbox)', async () => {
  // Verify public status never exposes credentials
  const pubStatus = getPublicSatimStatus({
    SATIM_API_BASE: 'https://test.satim.dz/payment/rest',
    SATIM_USER: 'secret_merchant_user',
    SATIM_PASSWORD: 'super_secret_password_999',
    SATIM_TERMINAL_ID: 'E0100099',
  })
  assert.equal(pubStatus.configured, true)
  assert.equal(pubStatus.mode, 'production')
  assert.equal(pubStatus.terminalId, 'E0100099')
  const serializedStatus = JSON.stringify(pubStatus)
  assert.equal(serializedStatus.includes('secret_merchant_user'), false)
  assert.equal(serializedStatus.includes('super_secret_password_999'), false)

  const satimCalls = []
  const mockSatimFetch = async (url, init) => {
    satimCalls.push({ url: String(url), body: String(init?.body || '') })
    if (String(url).endsWith('/register.do')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          errorCode: '0',
          orderId: 'SATIM-LIVE-ORDER-777',
          formUrl: 'https://test.satim.dz/payment/merchants/pay?mdOrder=SATIM-LIVE-ORDER-777',
        }),
      }
    }
    if (String(url).endsWith('/confirmOrder.do')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          errorCode: '0',
          orderStatus: 2,
          approvalCode: 'AUTH445566',
          params: { respCode: '00' },
        }),
      }
    }
    return { ok: false, status: 404, json: async () => ({}) }
  }

  const hub = await createHubServer({
    dbPath: ':memory:',
    port: 0,
    satimEnv: {
      SATIM_API_BASE: 'https://test.satim.dz/payment/rest',
      SATIM_USER: 'merchant_live_user',
      SATIM_PASSWORD: 'merchant_live_password',
      SATIM_TERMINAL_ID: 'E0100099',
      SATIM_RETURN_URL: 'https://hotel.dz/satim/ok',
    },
    fetchImpl: mockSatimFetch,
  })
  const { url: baseUrl } = await hub.start()

  try {
    await reqJson(baseUrl, '/api/v2/bootstrap', {
      method: 'POST',
      body: {
        hotelNameFr: 'Hôtel Aurassi Test',
        adminUsername: 'admin',
        adminPassword: 'secret123',
        floors: 1,
        roomsPerFloor: 2,
        users: [{ username: 'hk1', password: 'hkpassword', role: 'housekeeping', fullName: 'Nadia' }],
      },
    })

    // Use the real v2Client bridge to verify client <-> hub contract
    const session = createV2Session()
    const logged = await session.login(baseUrl, 'admin', 'secret123')
    assert.equal(logged.ok, true)

    const st = await session.satimStatus()
    assert.equal(st.ok, true)
    assert.equal(st.satim.configured, true)
    assert.equal(st.satim.mode, 'production')
    assert.equal(JSON.stringify(st).includes('merchant_live_password'), false)

    // Create guest & Option reservation
    const adminLogin = await reqJson(baseUrl, '/api/v2/auth/login', {
      method: 'POST',
      body: { username: 'admin', password: 'secret123' },
    })
    const adminToken = adminLogin.json.token
    const g = await reqJson(baseUrl, '/api/v2/guests', {
      method: 'POST',
      token: adminToken,
      body: { firstName: 'Amine', lastName: 'Haddad' },
    })
    const r = await reqJson(baseUrl, '/api/v2/reservations', {
      method: 'POST',
      token: adminToken,
      body: {
        guestId: g.json.guest.id,
        roomId: 'r101',
        checkIn: '2026-12-20',
        checkOut: '2026-12-22',
        status: 'option',
        nightlyRate: 10000,
      },
    })
    assert.equal(r.status, 201)
    assert.equal(r.json.reservation.status, 'option')

    // Housekeeping cannot register SATIM order
    const hkLogin = await reqJson(baseUrl, '/api/v2/auth/login', {
      method: 'POST',
      body: { username: 'hk1', password: 'hkpassword' },
    })
    const hkDenied = await reqJson(baseUrl, '/api/v2/satim/register', {
      method: 'POST',
      token: hkLogin.json.token,
      body: { reservationId: r.json.reservation.id, amountDzd: 6000 },
    })
    assert.equal(hkDenied.status, 403)

    // Register SATIM order via v2Client (6 000 DA -> 600000 centimes, currency 012)
    const reg = await session.satimRegister({
      reservationId: r.json.reservation.id,
      amountDzd: 6000,
      cardNetwork: 'EDAHABIA',
      language: 'fr',
    })
    assert.equal(reg.ok, true)
    assert.equal(reg.order.mode, 'production')
    assert.equal(reg.order.gateway_order_id, 'SATIM-LIVE-ORDER-777')
    assert.match(reg.formUrl, /SATIM-LIVE-ORDER-777/)
    assert.match(satimCalls[0].body, /amount=600000/)
    assert.match(satimCalls[0].body, /currency=012/)
    assert.match(satimCalls[0].body, /force_terminal_id/)

    // Confirm SATIM order -> posts idempotent card payment + auto-confirms Option -> Confirmed
    const conf1 = await session.satimConfirm({ id: reg.order.id })
    assert.equal(conf1.ok, true)
    assert.equal(conf1.paid, true)
    assert.equal(conf1.replayed, false)
    assert.equal(conf1.order.auth_code, 'AUTH445566')
    assert.equal(conf1.payment.amount, 6000)
    assert.equal(conf1.payment.method, 'card')

    // Replay confirm -> idempotent, does NOT double-post payment
    const conf2 = await session.satimConfirm({ id: reg.order.id })
    assert.equal(conf2.ok, true)
    assert.equal(conf2.replayed, true)

    // Verify folio has exactly 1 payment of 6000 DA and reservation auto-confirmed
    const folioRes = await reqJson(baseUrl, `/api/v2/reservations/${r.json.reservation.id}/folio`, { token: adminToken })
    assert.equal(folioRes.status, 200)
    assert.equal(folioRes.json.payments.length, 1)
    assert.equal(folioRes.json.payments[0].amount, 6000)

    const listRes = await session.satimOrders()
    assert.equal(listRes.ok, true)
    assert.equal(listRes.orders.length, 1)
    assert.equal(listRes.orders[0].status, 'paid')

    const resAfter = await reqJson(baseUrl, '/api/v2/reservations', { token: adminToken })
    const updatedStay = resAfter.json.reservations.find((x) => x.id === r.json.reservation.id)
    assert.equal(updatedStay.status, 'confirmed')

    // Audit log contains satim events and zero leaked passwords
    const auditRes = await reqJson(baseUrl, '/api/v2/audit', { token: adminToken })
    assert.equal(JSON.stringify(auditRes.json.audit).includes('merchant_live_password'), false)
    assert.ok(auditRes.json.audit.some((a) => a.action === 'satim_paid'))
  } finally {
    await hub.stop()
  }
})

export function syncTables(tables, count) {
  const n = Math.max(1, Math.min(80, Number(count) || 12))
  const cur = Array.isArray(tables) ? tables : []
  const byNum = new Map(cur.map((t) => [Number(t.number), t]))
  const out = []
  for (let i = 1; i <= n; i++) {
    out.push(byNum.get(i) || {
      id: `tbl_${i}`,
      number: i,
      status: 'free',
      covers: 0,
      ticketId: '',
      service: '',
    })
  }
  for (const t of cur) {
    if (Number(t.number) > n && t.status && t.status !== 'free') out.push(t)
  }
  return out
}

export function guessService() {
  const h = new Date().getHours()
  if (h < 11) return 'breakfast'
  if (h < 16) return 'lunch'
  return 'dinner'
}

export function ticketGross(ticket) {
  return (ticket?.lines || []).reduce((s, l) => s + Number(l.amount) * (Number(l.qty) || 1), 0)
}

export function ticketPaid(ticket) {
  return (ticket?.payments || []).reduce((s, p) => s + Number(p.amount || 0), 0)
}

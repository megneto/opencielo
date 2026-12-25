// Local safety margins, not billing data. One counter per service, shared across chains.
export function budget(db, service, limit, clock = Date.now) {
  if (!Number.isSafeInteger(limit) || limit <= 0) throw Error('每日额度须为正整数')
  const today = () => new Date(clock()).toISOString().slice(0, 10)
  const info = () => ({ used: db.usage(service, today()), limit })
  return {
    info,
    full: () => info().used >= limit,
    charge(units) {
      const day = today()
      if (db.usage(service, day) >= limit) return false
      db.spend(service, day, Math.ceil(units))
      return true
    },
  }
}
export function repairSeconds(count, indexed = false, custom = 0) {
  // Aim for <= 400k monthly repair credits before pagination. WS runs independently.
  return custom > 0
    ? Math.max(10, custom)
    : Math.max(300, Math.ceil(7 * count * (indexed ? 10 : 1)))
}

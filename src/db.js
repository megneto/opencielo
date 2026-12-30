import { DatabaseSync } from 'node:sqlite'
import {
  chainType,
  addressOf,
  matches,
  networks,
  actions,
  transferActions,
  isAllowance,
  normalizeWalletChains,
  normalizeWalletPrefs,
  matchesWalletPrefs,
  matchChainRule,
  blockedByChainRule,
  primaryTokenId,
  isSpamEvent,
  isSpoofToken,
} from '../web/shared.js'
import { randomUUID } from 'node:crypto'
import { eligible } from './prices.js'

// Keep the original transaction hash in detail and the existing unique index.
// A direct approval can also move funds in the same transaction.
const eventKey = (e) => (isAllowance(e) ? e.hash + ':approval' : e.hash)

export function check(ok, message = '参数不正确') {
  if (!ok) throw Object.assign(Error(message), { status: 400 })
}
function str(x, n = 60) {
  check(
    x == null || (typeof x === 'string' && x.length <= n && !/[\p{C}]/u.test(x)),
    '内容过长或包含控制字符',
  )
  return x?.trim() || ''
}
export function open(file, notify = () => {}, tg = false, pricing = false) {
  const sql = new DatabaseSync(file)
  sql.exec(`PRAGMA journal_mode=WAL;
    PRAGMA foreign_keys=ON;
    PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS wallets(address TEXT PRIMARY KEY,label TEXT,grp TEXT,paused INTEGER,since INTEGER,chains TEXT DEFAULT '',prefs TEXT DEFAULT '{}');
    CREATE TABLE IF NOT EXISTS cursors(key TEXT PRIMARY KEY,value TEXT);
    CREATE TABLE IF NOT EXISTS rules(id TEXT PRIMARY KEY,config TEXT);
    CREATE TABLE IF NOT EXISTS profiles(id TEXT PRIMARY KEY,config TEXT);
    CREATE TABLE IF NOT EXISTS events(
      id INTEGER PRIMARY KEY AUTOINCREMENT, address TEXT REFERENCES wallets ON DELETE CASCADE,
      chain TEXT,hash TEXT,height INTEGER,time INTEGER,kind TEXT,usd REAL,detail TEXT,
      token_id TEXT DEFAULT '',mc REAL,token_created INTEGER,spam INTEGER DEFAULT 0,first_buy INTEGER DEFAULT 0,
      UNIQUE(address,chain,hash));
    CREATE INDEX IF NOT EXISTS recent ON events(time DESC,id DESC);
    CREATE INDEX IF NOT EXISTS wallet_time ON events(address,time DESC);
    CREATE INDEX IF NOT EXISTS network_height ON events(chain,height);
    CREATE TABLE IF NOT EXISTS meter(service TEXT PRIMARY KEY,day TEXT,used INTEGER);
    CREATE TABLE IF NOT EXISTS incoming(chain TEXT,hash TEXT,attempt INTEGER,due INTEGER,PRIMARY KEY(chain,hash));
    CREATE TABLE IF NOT EXISTS price_jobs(id INTEGER PRIMARY KEY REFERENCES events ON DELETE CASCADE,due INTEGER,attempt INTEGER,alert INTEGER);
    CREATE INDEX IF NOT EXISTS price_due ON price_jobs(due,id);
    CREATE INDEX IF NOT EXISTS incoming_due ON incoming(chain,due);
    CREATE TABLE IF NOT EXISTS jobs(id INTEGER PRIMARY KEY REFERENCES events ON DELETE CASCADE,attempt INTEGER,due INTEGER);`)
  // Safe additive migrations for existing databases
  const walletCols = new Set(sql.prepare('PRAGMA table_info(wallets)').all().map((c) => c.name))
  if (!walletCols.has('chains')) sql.exec("ALTER TABLE wallets ADD COLUMN chains TEXT DEFAULT ''")
  if (!walletCols.has('prefs')) sql.exec("ALTER TABLE wallets ADD COLUMN prefs TEXT DEFAULT '{}'")
  const eventCols = new Set(sql.prepare('PRAGMA table_info(events)').all().map((c) => c.name))
  let needBackfill = false
  if (!eventCols.has('token_id')) {
    sql.exec("ALTER TABLE events ADD COLUMN token_id TEXT DEFAULT ''")
    needBackfill = true
  }
  if (!eventCols.has('mc')) sql.exec('ALTER TABLE events ADD COLUMN mc REAL')
  if (!eventCols.has('token_created')) sql.exec('ALTER TABLE events ADD COLUMN token_created INTEGER')
  if (!eventCols.has('spam')) {
    sql.exec('ALTER TABLE events ADD COLUMN spam INTEGER DEFAULT 0')
    needBackfill = true
  }
  if (!eventCols.has('first_buy')) {
    sql.exec('ALTER TABLE events ADD COLUMN first_buy INTEGER DEFAULT 0')
    needBackfill = true
  }
  sql.exec(`CREATE INDEX IF NOT EXISTS events_buy_token ON events(kind,chain,token_id,time DESC);
    CREATE INDEX IF NOT EXISTS events_wallet_token ON events(address,kind,chain,token_id,time ASC);`)
  function eventFields(e, pricePending = false) {
    const tokenId = primaryTokenId(e)
    const mc = e.tokenMeta?.mc ?? e.pricePool?.mc ?? null
    const tokenCreated = e.tokenMeta?.created ?? e.pricePool?.created ?? null
    const spam = isSpamEvent(e, pricePending) ? 1 : 0
    return { tokenId, mc, tokenCreated, spam }
  }
  if (needBackfill) {
    sql.exec('BEGIN IMMEDIATE')
    try {
      const seenBuys = new Set()
      const upd = sql.prepare(
        'UPDATE events SET token_id=?,mc=?,token_created=?,spam=?,first_buy=? WHERE id=?',
      )
      for (const row of sql
        .prepare('SELECT id,address,chain,kind,detail FROM events ORDER BY time ASC,id ASC')
        .all()) {
        try {
          const d = JSON.parse(row.detail)
          const f = eventFields(d, false)
          let firstBuy = 0
          if (row.kind === 'buy' && f.tokenId) {
            const bk = row.address + ':' + row.chain + ':' + f.tokenId
            if (!seenBuys.has(bk)) {
              seenBuys.add(bk)
              firstBuy = 1
            }
          }
          upd.run(f.tokenId, f.mc, f.tokenCreated, f.spam, firstBuy, row.id)
        } catch {
          /* skip malformed row */
        }
      }
      sql.exec('COMMIT')
    } catch (e) {
      sql.exec('ROLLBACK')
      throw e
    }
  }
  const statements = new Map()
  function q(s) {
    if (!statements.has(s)) statements.set(s, sql.prepare(s))
    return statements.get(s)
  }
  function atomic(fn) {
    sql.exec('BEGIN IMMEDIATE')
    try {
      const r = fn()
      sql.exec('COMMIT')
      return r
    } catch (e) {
      sql.exec('ROLLBACK')
      throw e
    }
  }
  const now = () => Math.floor(Date.now() / 1000)
  let wallets, rules, profiles
  function parsePrefs(raw, addr = '') {
    try {
      return normalizeWalletPrefs(typeof raw === 'string' ? JSON.parse(raw || '{}') : raw, addr)
    } catch {
      return normalizeWalletPrefs(null, addr)
    }
  }
  function refresh() {
    wallets = new Map(
      q(
        'SELECT address,label,grp AS "group",paused,since,COALESCE(chains,\'\') AS chains,COALESCE(prefs,\'{}\') AS prefs FROM wallets ORDER BY rowid DESC',
      )
        .all()
        .map((w) => [
          w.address,
          {
            ...w,
            chains: w.chains ? w.chains.split(',').filter(Boolean) : [],
            prefs: parsePrefs(w.prefs, w.address),
          },
        ]),
    )
    rules = q('SELECT config FROM rules ORDER BY rowid DESC')
      .all()
      .map((x) => JSON.parse(x.config))
    profiles = q('SELECT config FROM profiles ORDER BY rowid DESC')
      .all()
      .map((x) => JSON.parse(x.config))
  }
  refresh()
  function update(op, b) {
    let count = 0
    atomic(() => {
      if (op === 'add' || op === 'edit') {
        check(
          Array.isArray(b.rows) && b.rows.length > 0 && b.rows.length <= 2000,
          '一次可提交 1–2000 行',
        )
        for (const row of b.rows) {
          const a = addressOf(str(row.address))
          check(chainType(a), '无效的钱包地址')
          const label = str(row.label, 64),
            g = str(row.group, 40)
          const hasChains = row.chains !== undefined
          const chains = hasChains ? normalizeWalletChains(a, row.chains) : []
          check(chains !== null, '无效的监控网络')
          const hasPrefs = row.prefs !== undefined
          const prefs = hasPrefs
            ? normalizeWalletPrefs(row.prefs, a)
            : normalizeWalletPrefs(null, a)
          if (op === 'edit') {
            check(wallets.has(a), '钱包已不存在')
            const cur = wallets.get(a)
            const nextChains = hasChains ? chains.join(',') : (cur.chains || []).join(',')
            const nextPrefs = JSON.stringify(hasPrefs ? prefs : cur.prefs || {})
            count += q('UPDATE wallets SET label=?,grp=?,chains=?,prefs=? WHERE address=?').run(
              label,
              g,
              nextChains,
              nextPrefs,
              a,
            ).changes
          } else
            count += q(
              'INSERT OR IGNORE INTO wallets(address,label,grp,paused,since,chains,prefs) VALUES(?,?,?,0,?,?,?)',
            ).run(a, label, g, now(), chains.join(','), JSON.stringify(prefs)).changes
        }
      } else if (['delete', 'pause', 'resume', 'group', 'chains', 'applyProfile'].includes(op)) {
        check(Array.isArray(b.addresses) && b.addresses.length)
        const targetProfile =
          op === 'applyProfile' ? profiles.find((p) => p.id === str(b.profileId)) : null
        if (op === 'applyProfile') check(targetProfile, '监控模板不存在')
        for (const a of b.addresses) {
          if (!wallets.has(a)) continue
          if (op === 'delete') q('DELETE FROM wallets WHERE address=?').run(a)
          else if (op === 'group')
            q('UPDATE wallets SET grp=? WHERE address=?').run(str(b.group, 40), a)
          else if (op === 'chains') {
            const chains = normalizeWalletChains(a, b.chains)
            check(chains !== null, '无效的监控网络')
            q('UPDATE wallets SET chains=? WHERE address=?').run(chains.join(','), a)
          } else if (op === 'applyProfile') {
            const chains =
              chainType(a) === 'evm' ? normalizeWalletChains(a, targetProfile.chains) || [] : []
            const prefs = normalizeWalletPrefs({ ...targetProfile, profileId: targetProfile.id }, a)
            q('UPDATE wallets SET chains=?,prefs=? WHERE address=?').run(
              chains.join(','),
              JSON.stringify(prefs),
              a,
            )
          } else if (op === 'pause') q('UPDATE wallets SET paused=1 WHERE address=?').run(a)
          else q('UPDATE wallets SET paused=0,since=? WHERE address=? AND paused=1').run(now(), a)
          if (op === 'delete' || op === 'pause')
            q('DELETE FROM cursors WHERE key=?').run('sol:' + a)
          count++
        }
      } else if (op === 'profile') {
        const name = str(b.name, 40)
        check(name, '请填写模板名称')
        const rawChains = Array.isArray(b.chains)
          ? b.chains
          : typeof b.chains === 'string'
            ? b.chains.split(',').map((s) => s.trim()).filter(Boolean)
            : []
        const chains = normalizeWalletChains('0x' + '11'.repeat(20), rawChains)
        check(chains !== null, '无效的监控网络')
        const id = str(b.id) || randomUUID()
        const prefs = normalizeWalletPrefs({ ...b, profileId: '' })
        const p = { id, name, chains, ...prefs }
        delete p.profileId
        q('INSERT OR REPLACE INTO profiles VALUES(?,?)').run(p.id, JSON.stringify(p))
        count = 1
      } else if (op === 'removeProfile') {
        const id = str(b.id)
        q('DELETE FROM profiles WHERE id=?').run(id)
        for (const w of wallets.values()) {
          if (w.prefs?.profileId === id) {
            const next = { ...w.prefs, profileId: '' }
            q('UPDATE wallets SET prefs=? WHERE address=?').run(JSON.stringify(next), w.address)
          }
        }
        count = 1
      } else if (op === 'rule') {
        const r = {
          id: str(b.id) || randomUUID(),
          name: str(b.name),
          chain: str(b.chain),
          kind: str(b.kind),
          group: str(b.group, 40),
          address: addressOf(str(b.address)),
          token: str(b.token),
          min: Number(b.min || 0),
          enabled: b.enabled !== false,
        }
        check(
          r.name &&
            (!r.chain || Object.hasOwn(networks, r.chain)) &&
            (!r.kind || Object.hasOwn(transferActions, r.kind)) &&
            (!r.address || wallets.has(r.address)) &&
            Number.isFinite(r.min) &&
            r.min >= 0,
          '请检查规则名称、地址及金额',
        )
        q('INSERT OR REPLACE INTO rules VALUES(?,?)').run(r.id, JSON.stringify(r))
      } else if (op === 'removeRule') q('DELETE FROM rules WHERE id=?').run(str(b.id))
      else check(false)
      if (!q("SELECT 1 FROM wallets WHERE address LIKE '0x%' AND paused=0 LIMIT 1").get())
        q("DELETE FROM cursors WHERE key NOT LIKE 'sol:%'").run()
    })
    refresh()
    notify('config')
    return { count }
  }
  function scheduleAlert(id, e) {
    const w = wallets.get(e.address)
    if (
      !tg ||
      !w ||
      w.paused ||
      w.prefs?.tg === false ||
      e.historical ||
      isAllowance(e) ||
      e.legs?.some((l) => isSpoofToken(e.chain, l.id, l.symbol)) ||
      !matchesWalletPrefs(e, w.prefs)
    )
      return false
    const hit = matchChainRule(e, w.prefs)
    const ev = { ...e, group: w.group, bypassMinUsd: !!hit?.bypassMinUsd }
    if (!rules.some((r) => r.enabled && matches(ev, r))) return false
    q('INSERT OR IGNORE INTO jobs VALUES(?,0,?)').run(id, now())
    return true
  }
  function schedulePrice(id, e, alert) {
    if (pricing && eligible(e)) {
      q('INSERT OR REPLACE INTO price_jobs VALUES(?,?,0,?)').run(id, now(), Number(alert && tg))
    } else if (alert) scheduleAlert(id, e)
  }
  function priceJobs() {
    return q(
      'SELECT p.*,e.detail,e.first_buy FROM price_jobs p JOIN events e ON e.id=p.id WHERE due<=? ORDER BY due,p.id LIMIT 15',
    )
      .all(now())
      .map((row) => ({ ...row, event: { ...JSON.parse(row.detail), firstBuy: !!row.first_buy } }))
  }
  function completePrices(jobs) {
    let changed = 0
    atomic(() => {
      for (const job of jobs) {
        const { id, event: e, attempt } = job
        // Never overwrite a confirmation, reorg, deletion or a newer worker result.
        if (
          !q(
            'SELECT 1 FROM events e JOIN price_jobs p ON p.id=e.id WHERE e.id=? AND e.detail=? AND p.attempt=?',
          ).get(id, job.detail, attempt)
        )
          continue
        const alert = job.alert && !scheduleAlert(id, e)
        const delay = [12, 24][attempt]
        if (delay && e.usd == null && now() + delay <= e.time + 58 && eligible(e)) {
          q('UPDATE price_jobs SET due=?,attempt=attempt+1,alert=? WHERE id=?').run(
            now() + delay,
            Number(alert),
            id,
          )
          continue
        }
        const ef = eventFields(e, false)
        const w = wallets.get(e.address)
        if (w && matchChainRule(e, w.prefs)) ef.spam = 0
        q(
          'UPDATE events SET usd=?,detail=?,token_id=?,mc=?,token_created=?,spam=? WHERE id=?',
        ).run(e.usd, JSON.stringify(e), ef.tokenId, ef.mc, ef.tokenCreated, ef.spam, id)
        q('DELETE FROM price_jobs WHERE id=?').run(id)
        changed++
      }
    })
    if (changed) notify('feed')
    return changed
  }
  function commit(key, cursor, events) {
    let changed = 0
    atomic(() => {
      // Early subscription hits are provisional until the independent scan reaches them.
      if (cursor?.first != null) {
        const canonical = new Set(events.map((e) => e.address + ':' + eventKey(e)))
        for (const item of q(
          "SELECT id,address,hash FROM events WHERE chain=? AND height BETWEEN ? AND ? AND json_extract(detail,'$.early')=1",
        ).all(key, cursor.first, cursor.n)) {
          if (!canonical.has(item.address + ':' + item.hash)) {
            q('DELETE FROM events WHERE id=?').run(item.id)
            changed++
          }
        }
      }
      for (const e of events) {
        const w = wallets.get(e.address)
        if (!w || w.paused || w.since > e.time) continue
        const hasChainRule = w.prefs?.chainRules?.some((r) => r.chain === e.chain)
        if (w.chains?.length && !w.chains.includes(e.chain) && !hasChainRule) continue
        if (blockedByChainRule(e, w.prefs)) continue
        const stored = JSON.stringify({
          ...e,
          firstSeen: Date.now(),
          firstSource: e.historical
            ? '历史回补'
            : e.early
              ? '订阅快讯'
              : e.chain === 'sol'
                ? 'Solana 采集'
                : '区块扫描',
        })
        const willPrice = pricing && eligible(e)
        const ef = eventFields(e, willPrice)
        if (matchChainRule(e, w.prefs)) ef.spam = 0
        const firstBuy =
          e.kind === 'buy' &&
          ef.tokenId &&
          !q(
            "SELECT 1 FROM events WHERE address=? AND kind='buy' AND chain=? AND token_id=? AND time<=? LIMIT 1",
          ).get(e.address, e.chain, ef.tokenId, e.time)
            ? 1
            : 0
        const result = q(
          'INSERT OR IGNORE INTO events(address,chain,hash,height,time,kind,usd,detail,token_id,mc,token_created,spam,first_buy) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',
        ).run(
          e.address,
          e.chain,
          eventKey(e),
          e.height,
          e.time,
          e.kind,
          e.usd,
          stored,
          ef.tokenId,
          ef.mc,
          ef.tokenCreated,
          ef.spam,
          firstBuy,
        )
        if (!result.changes) {
          if (e.early) continue
          const prev = q(
            "SELECT id,detail,first_buy FROM events WHERE address=? AND chain=? AND hash=? AND json_extract(detail,'$.early')=1",
          ).get(e.address, e.chain, eventKey(e))
          if (!prev) continue
          const old = JSON.parse(prev.detail)
          const same =
            old.time === e.time &&
            old.height === e.height &&
            old.kind === e.kind &&
            old.legs.length === e.legs.length &&
            old.legs.every((l, i) => l.id === e.legs[i].id && l.amount === e.legs[i].amount)
          const confirmed = { ...e, firstSeen: old.firstSeen, firstSource: old.firstSource }
          if (same && old.usd != null && e.usd == null) {
            for (const k of [
              'usd',
              'pricedId',
              'priceTime',
              'priceSource',
              'unitPrice',
              'pricePool',
              'tokenMeta',
            ])
              if (old[k] !== undefined) confirmed[k] = old[k]
          }
          const cef = eventFields(confirmed, pricing && eligible(confirmed))
          if (matchChainRule(confirmed, w.prefs)) cef.spam = 0
          q(
            'UPDATE events SET height=?,time=?,kind=?,usd=?,detail=?,token_id=?,mc=?,token_created=?,spam=? WHERE id=?',
          ).run(
            e.height,
            e.time,
            e.kind,
            confirmed.usd,
            JSON.stringify(confirmed),
            cef.tokenId,
            cef.mc,
            cef.tokenCreated,
            cef.spam,
            prev.id,
          )
          if (!same || e.usd != null) {
            const alert = q('DELETE FROM price_jobs WHERE id=? RETURNING alert').get(prev.id)?.alert
            schedulePrice(prev.id, confirmed, !!alert)
          }
          changed++
          continue
        }
        changed++
        schedulePrice(result.lastInsertRowid, { ...e, firstBuy: !!firstBuy }, true)
      }
      if (key) q('INSERT OR REPLACE INTO cursors VALUES(?,?)').run(key, JSON.stringify(cursor))
    })
    if (changed) notify('feed')
    return changed
  }
  function feed(f = {}) {
    const where = [],
      params = []
    function add(condition, ...args) {
      where.push(condition)
      params.push(...args)
    }
    if (f.chain) add('e.chain=?', f.chain)
    if (f.kind) {
      const kinds = String(f.kind)
        .split(',')
        .map((s) => s.trim())
        .filter((s) => Object.hasOwn(actions, s))
      if (kinds.length === 1) add('e.kind=?', kinds[0])
      else if (kinds.length > 1)
        add('e.kind IN (' + kinds.map(() => '?').join(',') + ')', ...kinds)
    }
    if (f.group) add('w.grp=?', f.group)
    if (f.address) add('e.address=?', f.address)
    if (f.newTrades === '1') add('e.first_buy=1')
    if (f.multiBuys === '1')
      add(
        "e.kind='buy' AND e.token_id!='' AND (SELECT COUNT(DISTINCT m.address) FROM events m WHERE m.kind='buy' AND m.chain=e.chain AND m.token_id=e.token_id AND m.time BETWEEN e.time-86400 AND e.time+86400)>=2",
      )
    function targetsMatchSql(targets, outParams) {
      const idTokens = targets.map((t) => addressOf(t))
      const symTokens = targets.filter((t) => !chainType(t) && t.length < 32).map((t) => t.toUpperCase())
      const parts = []
      if (idTokens.length) {
        const ph = idTokens.map(() => '?').join(',')
        parts.push(`json_extract(e.detail,'$.peer') IN (${ph})`)
        outParams.push(...idTokens)
        parts.push(`json_extract(e.detail,'$.to') IN (${ph})`)
        outParams.push(...idTokens)
      }
      const legSub = []
      if (idTokens.length) {
        legSub.push(`json_extract(l.value,'$.id') IN (${idTokens.map(() => '?').join(',')})`)
        outParams.push(...idTokens)
      }
      if (symTokens.length) {
        legSub.push(`UPPER(json_extract(l.value,'$.symbol')) IN (${symTokens.map(() => '?').join(',')})`)
        outParams.push(...symTokens)
      }
      if (legSub.length)
        parts.push(`EXISTS (SELECT 1 FROM json_each(e.detail,'$.legs') l WHERE ${legSub.join(' OR ')})`)
      return parts.length ? '(' + parts.join(' OR ') + ')' : '0'
    }
    function buildChainRulesUnion(filterFn, outParams) {
      const clauses = []
      for (const w of wallets.values()) {
        const rules = (w.prefs?.chainRules || []).filter(filterFn)
        if (!rules.length) continue
        const byChain = new Map()
        for (const r of rules) {
          if (!byChain.has(r.chain)) byChain.set(r.chain, [])
          byChain.get(r.chain).push(...r.targets)
        }
        for (const [c, targets] of byChain) {
          const uniq = [...new Set(targets)]
          const subParams = []
          const tSql = targetsMatchSql(uniq, subParams)
          clauses.push(`(e.address=? AND e.chain=? AND ${tSql})`)
          outParams.push(w.address, c, ...subParams)
        }
      }
      return clauses.length ? '(' + clauses.join(' OR ') + ')' : ''
    }
    if (f.hideSpam === '1') {
      const spParams = []
      const exemptSql = buildChainRulesUnion(() => true, spParams)
      if (exemptSql) add(`(e.spam=0 OR ${exemptSql})`, ...spParams)
      else add('e.spam=0')
    }
    if (+f.min > 0 || +f.max > 0) {
      const range = []
      const rParams = []
      if (+f.min > 0) {
        range.push('e.usd>=?')
        rParams.push(+f.min)
      }
      if (+f.max > 0) {
        range.push('e.usd<=?')
        rParams.push(+f.max)
      }
      const conditions = ['(' + range.join(' AND ') + ')']
      if (f.unknown === '1')
        conditions.push("(e.usd IS NULL AND e.kind NOT IN ('approve','revoke'))")
      if (f.keepAuth === '1') conditions.push("e.kind IN ('approve','revoke')")
      if (+f.min > 0 && !(+f.max > 0)) {
        const bpParams = []
        const bypassSql = buildChainRulesUnion((r) => r.bypassMinUsd !== false, bpParams)
        if (bypassSql) {
          conditions.push(bypassSql)
          rParams.push(...bpParams)
        }
      }
      add('(' + conditions.join(' OR ') + ')', ...rParams)
    }
    if (+f.minMc > 0) add('e.mc>=?', +f.minMc)
    if (+f.maxMc > 0) add('e.mc<=?', +f.maxMc)
    if (+f.maxAge > 0) add('e.token_created IS NOT NULL AND (e.time-e.token_created)<=?', +f.maxAge * 3600)
    if (f.q) {
      const needle = '%' + f.q.replace(/[!%_]/g, '!$&') + '%'
      add(
        `(w.label LIKE ? ESCAPE '!' OR w.address LIKE ? ESCAPE '!' OR e.hash LIKE ? ESCAPE '!' OR
        COALESCE(json_extract(e.detail,'$.protocol'),'') LIKE ? ESCAPE '!' OR
        COALESCE(json_extract(e.detail,'$.peerLabel'),'') LIKE ? ESCAPE '!' OR
        EXISTS (SELECT 1 FROM json_each(e.detail,'$.legs') l WHERE json_extract(l.value,'$.symbol') LIKE ? ESCAPE '!'
        OR json_extract(l.value,'$.id')=?) OR json_extract(e.detail,'$.peer')=?)`,
        needle,
        needle,
        needle,
        needle,
        needle,
        needle,
        addressOf(f.q),
        addressOf(f.q),
      )
    }
    if (f.before) {
      const [time, id] = f.before.split(',').map(Number)
      check(Number.isInteger(time) && Number.isInteger(id))
      add('(e.time,e.id)<(?,?)', time, id)
    }
    // Enforce per-wallet scoped chainRules (only: true excludes non-target events on that chain)
    for (const w of wallets.values()) {
      const cRules = w.prefs?.chainRules || []
      if (!cRules.length) continue
      const byChain = new Map()
      for (const r of cRules) {
        if (!byChain.has(r.chain)) byChain.set(r.chain, { only: false, targets: [] })
        const entry = byChain.get(r.chain)
        if (r.only !== false) entry.only = true
        entry.targets.push(...r.targets)
      }
      for (const [c, info] of byChain) {
        if (!info.only) continue
        const tp = []
        const tSql = targetsMatchSql([...new Set(info.targets)], tp)
        add(`(e.address!=? OR e.chain!=? OR ${tSql})`, w.address, c, ...tp)
      }
    }
    // Enforce per-wallet Feed filtering for wallets with filterFeed enabled
    for (const w of wallets.values()) {
      const p = w.prefs
      if (!p?.filterFeed) continue
      const pass = []
      const wp = []
      if (p.kinds?.length) {
        pass.push('e.kind IN (' + p.kinds.map(() => '?').join(',') + ')')
        wp.push(...p.kinds)
      }
      if (p.newTradeOnly) pass.push('e.first_buy=1')
      if (p.minUsd > 0) {
        const allowAuth = p.kinds?.some((k) => k === 'approve' || k === 'revoke')
        pass.push(allowAuth ? "(e.usd>=? OR e.kind IN ('approve','revoke'))" : 'e.usd>=?')
        wp.push(p.minUsd)
      }
      if (p.tokenFilter && p.tokens?.length) {
        const tp = []
        pass.push(targetsMatchSql(p.tokens, tp))
        wp.push(...tp)
      }
      if (pass.length) {
        const bypassClauses = []
        const bp = []
        for (const r of p.chainRules || []) {
          if (!r.bypassMinUsd) continue
          const rp = []
          bypassClauses.push(`(e.chain=? AND ${targetsMatchSql(r.targets, rp)})`)
          bp.push(r.chain, ...rp)
        }
        const okExpr = bypassClauses.length
          ? `((${pass.join(' AND ')}) OR ${bypassClauses.join(' OR ')})`
          : `(${pass.join(' AND ')})`
        add(`(e.address!=? OR ${okExpr})`, w.address, ...wp, ...bp)
      }
    }
    const lim = Math.max(1, Math.min(60, Number(f.limit) || 60))
    const rows =
      q(`SELECT e.id,e.address,e.chain,e.time,e.kind,e.detail,e.token_id,e.mc,e.token_created,e.spam,e.first_buy,w.label,w.grp AS grp,EXISTS(SELECT 1 FROM price_jobs p WHERE p.id=e.id) AS pricing FROM events e JOIN wallets w ON e.address=w.address
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY e.time DESC,e.id DESC LIMIT ?`).all(
        ...params,
        lim + 1,
      )
    const multiStmt = q(
      "SELECT COUNT(DISTINCT address) AS n FROM events WHERE kind='buy' AND chain=? AND token_id=? AND time BETWEEN ? AND ?",
    )
    const multiCache = new Map()
    const items = rows.slice(0, lim).map((r) => {
      const d = JSON.parse(r.detail)
      let multiBuys = 0
      if (r.kind === 'buy' && r.token_id) {
        const mk = r.chain + ':' + r.token_id + ':' + Math.floor(r.time / 3600)
        if (!multiCache.has(mk)) {
          multiCache.set(mk, multiStmt.get(r.chain, r.token_id, r.time - 86400, r.time + 86400).n)
        }
        multiBuys = multiCache.get(mk)
      }
      const w = wallets.get(r.address)
      const item = {
        ...d,
        id: r.id,
        label: r.label,
        group: r.grp,
        firstBuy: !!r.first_buy,
        multiBuys,
        spam: !!r.spam,
        mc: r.mc ?? d.tokenMeta?.mc ?? d.pricePool?.mc ?? null,
        tokenCreated: r.token_created ?? d.tokenMeta?.created ?? d.pricePool?.created ?? null,
        pricePending: pricing && !!r.pricing,
      }
      item.watchHit = Boolean(w && matchChainRule(item, w.prefs))
      item.walletAlert = Boolean(w && w.prefs?.inApp !== false && matchesWalletPrefs(item, w.prefs))
      return item
    })
    return { items, more: rows.length > lim }
  }
  return {
    usage(service, day) {
      return q('SELECT used FROM meter WHERE service=? AND day=?').get(service, day)?.used || 0
    },
    spend(service, day, amount) {
      q(
        'INSERT INTO meter VALUES(?,?,?) ON CONFLICT(service) DO UPDATE SET used=CASE WHEN day=excluded.day THEN used+excluded.used ELSE excluded.used END,day=excluded.day',
      ).run(service, day, amount)
    },
    enqueue(chain, hash) {
      if (
        q('SELECT 1 FROM events WHERE chain=? AND hash IN (?,?) LIMIT 1').get(
          chain,
          hash,
          hash + ':approval',
        )
      )
        return
      q('INSERT OR IGNORE INTO incoming VALUES(?,?,0,?)').run(chain, hash, now())
    },
    queued(chain) {
      return q('SELECT count(*) AS n FROM incoming WHERE chain=?').get(chain).n
    },
    next(chain) {
      return q('SELECT * FROM incoming WHERE chain=? AND due<=? ORDER BY due LIMIT 1').get(
        chain,
        now(),
      )
    },
    complete(chain, hash, delay = 0) {
      if (delay)
        q('UPDATE incoming SET attempt=attempt+1,due=? WHERE chain=? AND hash=?').run(
          now() + delay,
          chain,
          hash,
        )
      else q('DELETE FROM incoming WHERE chain=? AND hash=?').run(chain, hash)
    },
    removeEarly(chain, hash) {
      q('DELETE FROM incoming WHERE chain=? AND hash=?').run(chain, hash)
      if (
        q(
          "DELETE FROM events WHERE chain=? AND hash IN (?,?) AND json_extract(detail,'$.early')=1",
        ).run(chain, hash, hash + ':approval').changes
      )
        notify('feed')
    },
    update,
    commit,
    priceJobs,
    completePrices,
    priceCount: () => q('SELECT count(*) AS n FROM price_jobs').get().n,
    feed,
    close: () => sql.close(),
    watch: (chain) =>
      new Set(
        [...wallets.values()]
          .filter(
            (w) =>
              !w.paused &&
              (chain === 'sol') === !w.address.startsWith('0x') &&
              (!w.chains?.length ||
                w.chains.includes(chain) ||
                w.prefs?.chainRules?.some((r) => r.chain === chain)),
          )
          .map((w) => w.address),
      ),
    since: (a) => wallets.get(a)?.since,
    config: () => ({ wallets: [...wallets.values()], rules, profiles }),
    cursor: (key) =>
      JSON.parse(q('SELECT value FROM cursors WHERE key=?').get(key)?.value || 'null'),
    rewind: (chain, n) => {
      atomic(() => {
        q('DELETE FROM events WHERE chain=? AND height>=?').run(chain, n)
        q('INSERT OR REPLACE INTO cursors VALUES(?,?)').run(chain, JSON.stringify({ n: n - 1 }))
      })
      notify('feed')
    },
    stats: () =>
      q(
        `SELECT address,COUNT(*) AS n,MAX(time) AS last FROM events WHERE time>=? GROUP BY address ORDER BY n DESC`,
      ).all(now() - 86400),
    prune: (days) => {
      const result = q('DELETE FROM events WHERE time<?').run(now() - days * 86400)
      if (result.changes) notify('feed')
      return result
    },
    pending: () => q('SELECT COUNT(*) AS n FROM jobs').get().n,
    job: () => {
      const j = q(
        'SELECT jobs.*,events.detail,events.first_buy FROM jobs JOIN events ON jobs.id=events.id WHERE due<=? ORDER BY jobs.id LIMIT 1',
      ).get(now())
      if (j) {
        const event = { ...JSON.parse(j.detail), firstBuy: !!j.first_buy },
          w = wallets.get(event.address)
        const hit = w ? matchChainRule(event, w.prefs) : null
        return {
          ...j,
          event: { ...w, ...event },
          send:
            !w.paused &&
            w.prefs?.tg !== false &&
            matchesWalletPrefs(event, w.prefs) &&
            rules.some(
              (r) => r.enabled && matches({ ...w, ...event, bypassMinUsd: !!hit?.bypassMinUsd }, r),
            ),
        }
      }
    },
    finish: (id, delay) =>
      delay
        ? q('UPDATE jobs SET attempt=attempt+1,due=? WHERE id=?').run(now() + delay, id)
        : q('DELETE FROM jobs WHERE id=?').run(id),
  }
}

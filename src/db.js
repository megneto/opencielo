import { DatabaseSync } from 'node:sqlite'
import {
  chainType,
  addressOf,
  matches,
  networks,
  transferActions,
  isAllowance,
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
    CREATE TABLE IF NOT EXISTS wallets(address TEXT PRIMARY KEY,label TEXT,grp TEXT,paused INTEGER,since INTEGER);
    CREATE TABLE IF NOT EXISTS cursors(key TEXT PRIMARY KEY,value TEXT);
    CREATE TABLE IF NOT EXISTS rules(id TEXT PRIMARY KEY,config TEXT);
    CREATE TABLE IF NOT EXISTS events(
      id INTEGER PRIMARY KEY AUTOINCREMENT, address TEXT REFERENCES wallets ON DELETE CASCADE,
      chain TEXT,hash TEXT,height INTEGER,time INTEGER,kind TEXT,usd REAL,detail TEXT,UNIQUE(address,chain,hash));
    CREATE INDEX IF NOT EXISTS recent ON events(time DESC,id DESC);
    CREATE INDEX IF NOT EXISTS wallet_time ON events(address,time DESC);
    CREATE INDEX IF NOT EXISTS network_height ON events(chain,height);
    CREATE TABLE IF NOT EXISTS meter(service TEXT PRIMARY KEY,day TEXT,used INTEGER);
    CREATE TABLE IF NOT EXISTS incoming(chain TEXT,hash TEXT,attempt INTEGER,due INTEGER,PRIMARY KEY(chain,hash));
    CREATE TABLE IF NOT EXISTS price_jobs(id INTEGER PRIMARY KEY REFERENCES events ON DELETE CASCADE,due INTEGER,attempt INTEGER,alert INTEGER);
    CREATE INDEX IF NOT EXISTS price_due ON price_jobs(due,id);
    CREATE INDEX IF NOT EXISTS incoming_due ON incoming(chain,due);
    CREATE TABLE IF NOT EXISTS jobs(id INTEGER PRIMARY KEY REFERENCES events ON DELETE CASCADE,attempt INTEGER,due INTEGER);`)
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
  let wallets, rules
  function refresh() {
    wallets = new Map(
      q('SELECT address,label,grp AS "group",paused,since FROM wallets ORDER BY rowid DESC')
        .all()
        .map((w) => [w.address, w]),
    )
    rules = q('SELECT config FROM rules ORDER BY rowid DESC')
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
          if (op === 'edit') {
            check(wallets.has(a), '钱包已不存在')
            count += q('UPDATE wallets SET label=?,grp=? WHERE address=?').run(label, g, a).changes
          } else
            count += q('INSERT OR IGNORE INTO wallets VALUES(?,?,?,0,?)').run(
              a,
              label,
              g,
              now(),
            ).changes
        }
      } else if (['delete', 'pause', 'resume', 'group'].includes(op)) {
        check(Array.isArray(b.addresses) && b.addresses.length)
        for (const a of b.addresses) {
          if (!wallets.has(a)) continue
          if (op === 'delete') q('DELETE FROM wallets WHERE address=?').run(a)
          else if (op === 'group')
            q('UPDATE wallets SET grp=? WHERE address=?').run(str(b.group, 40), a)
          else if (op === 'pause') q('UPDATE wallets SET paused=1 WHERE address=?').run(a)
          else q('UPDATE wallets SET paused=0,since=? WHERE address=? AND paused=1').run(now(), a)
          if (op === 'delete' || op === 'pause')
            q('DELETE FROM cursors WHERE key=?').run('sol:' + a)
          count++
        }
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
      e.historical ||
      isAllowance(e) ||
      !rules.some((r) => r.enabled && matches({ ...e, group: w.group }, r))
    )
      return false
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
      'SELECT p.*,e.detail FROM price_jobs p JOIN events e ON e.id=p.id WHERE due<=? ORDER BY due,p.id LIMIT 15',
    )
      .all(now())
      .map((row) => ({ ...row, event: JSON.parse(row.detail) }))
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
        q('UPDATE events SET usd=?,detail=? WHERE id=?').run(e.usd, JSON.stringify(e), id)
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
        const result = q(
          'INSERT OR IGNORE INTO events(address,chain,hash,height,time,kind,usd,detail) VALUES(?,?,?,?,?,?,?,?)',
        ).run(e.address, e.chain, eventKey(e), e.height, e.time, e.kind, e.usd, stored)
        if (!result.changes) {
          if (e.early) continue
          const prev = q(
            "SELECT id,detail FROM events WHERE address=? AND chain=? AND hash=? AND json_extract(detail,'$.early')=1",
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
            ])
              confirmed[k] = old[k]
          }
          q('UPDATE events SET height=?,time=?,kind=?,usd=?,detail=? WHERE id=?').run(
            e.height,
            e.time,
            e.kind,
            confirmed.usd,
            JSON.stringify(confirmed),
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
        schedulePrice(result.lastInsertRowid, e, true)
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
    if (f.kind) add('e.kind=?', f.kind)
    if (f.group) add('w.grp=?', f.group)
    if (f.address) add('e.address=?', f.address)
    if (+f.min > 0) {
      const conditions = ['e.usd>=?']
      if (f.unknown === '1')
        conditions.push("(e.usd IS NULL AND e.kind NOT IN ('approve','revoke'))")
      if (f.keepAuth === '1') conditions.push("e.kind IN ('approve','revoke')")
      add('(' + conditions.join(' OR ') + ')', +f.min)
    }
    if (f.q) {
      const needle = '%' + f.q.replace(/[!%_]/g, '!$&') + '%'
      add(
        `(w.label LIKE ? ESCAPE '!' OR w.address LIKE ? ESCAPE '!' OR e.hash LIKE ? ESCAPE '!' OR
        EXISTS (SELECT 1 FROM json_each(e.detail,'$.legs') l WHERE json_extract(l.value,'$.symbol') LIKE ? ESCAPE '!'
        OR json_extract(l.value,'$.id')=?) OR json_extract(e.detail,'$.peer')=?)`,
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
    const rows =
      q(`SELECT e.id,e.detail,w.label,w.grp AS grp,EXISTS(SELECT 1 FROM price_jobs p WHERE p.id=e.id) AS pricing FROM events e JOIN wallets w ON e.address=w.address
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY e.time DESC,e.id DESC LIMIT 61`).all(
        ...params,
      )
    const items = rows
      .slice(0, 60)
      .map((r) => ({
        ...JSON.parse(r.detail),
        id: r.id,
        label: r.label,
        group: r.grp,
        pricePending: pricing && !!r.pricing,
      }))
    return { items, more: rows.length > 60 }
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
          .filter((w) => !w.paused && (chain === 'sol') === !w.address.startsWith('0x'))
          .map((w) => w.address),
      ),
    since: (a) => wallets.get(a)?.since,
    config: () => ({ wallets: [...wallets.values()], rules }),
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
        'SELECT jobs.*,events.detail FROM jobs JOIN events ON jobs.id=events.id WHERE due<=? ORDER BY jobs.id LIMIT 1',
      ).get(now())
      if (j) {
        const event = JSON.parse(j.detail),
          w = wallets.get(event.address)
        return {
          ...j,
          event: { ...w, ...event },
          send: !w.paused && rules.some((r) => r.enabled && matches({ ...w, ...event }, r)),
        }
      }
    },
    finish: (id, delay) =>
      delay
        ? q('UPDATE jobs SET attempt=attempt+1,due=? WHERE id=?').run(now() + delay, id)
        : q('DELETE FROM jobs WHERE id=?').run(id),
  }
}

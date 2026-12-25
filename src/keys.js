import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const vault = fileURLToPath(new URL('../.opencielo.dpapi', import.meta.url))
export const keys = [
  'ALCHEMY_API_KEY',
  'HELIUS_API_KEY',
  'TG_BOT_TOKEN',
  'TG_CHAT_ID',
  ...['ETH', 'BSC', 'BASE', 'ARB'].map((k) => 'ALCHEMY_SIGNING_' + k),
]
export function valid(k, v) {
  if (k === 'TG_CHAT_ID') return /^-[1-9]\d{1,19}$/.test(v)
  if (k === 'TG_BOT_TOKEN') return /^\d{5,20}:[\w-]{20,150}$/.test(v)
  return /^[A-Za-z0-9_-]{8,200}$/.test(v)
}
// Only extract a key from a recognized provider URL. Never connect to pasted URLs.
export function normalize(k, input) {
  const value = input.trim()
  if (valid(k, value) || value === '-') return value
  let url
  try {
    url = new URL(value)
  } catch {
    return ''
  }
  if (
    !['https:', 'wss:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.port ||
    url.hash
  )
    return ''
  if (k === 'HELIUS_API_KEY' && url.hostname === 'mainnet.helius-rpc.com' && url.pathname === '/') {
    const tokens = url.searchParams.getAll('api-key')
    if (tokens.length === 1 && valid(k, tokens[0])) return tokens[0]
  }
  if (
    k === 'ALCHEMY_API_KEY' &&
    /^(eth|arb|base|bnb)-mainnet\.g\.alchemy\.com$/.test(url.hostname)
  ) {
    return url.pathname.match(/^\/v2\/([A-Za-z0-9_-]{8,200})\/?$/)?.[1] || ''
  }
  return ''
}
export function encrypted(file = vault) {
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
}
// Encrypted records only on disk. Never put a plaintext secret in argv.
function powershell(command, input, interactive = false) {
  if (process.platform !== 'win32') throw Error('Windows only')
  const result = spawnSync(
    join(
      process.env.SystemRoot || process.env.SYSTEMROOT,
      'System32',
      'WindowsPowerShell',
      'v1.0',
      'powershell.exe',
    ),
    [
      '-NoLogo',
      '-NoProfile',
      ...(interactive ? [] : ['-NonInteractive']),
      '-Command',
      "$ErrorActionPreference='Stop'; $env:PSModulePath=$PSHOME+'\\Modules'; " + command,
    ],
    {
      input,
      encoding: 'utf8',
      windowsHide: !interactive,
      stdio: interactive ? 'inherit' : ['pipe', 'pipe', 'pipe'],
    },
  )
  if (result.status !== 0) throw Error('本机凭据处理失败，请在同一 Windows 用户下操作。')
  return result.stdout?.trim()
}
export function decrypt(data) {
  if (!Object.keys(data).length) return {}
  const json = powershell(
    `
    $records = [Console]::In.ReadToEnd() | ConvertFrom-Json
    $result = @{}
    foreach ($p in $records.PSObject.Properties) {
      $s = ConvertTo-SecureString -String $p.Value
      $result[$p.Name] = (New-Object System.Net.NetworkCredential('', $s)).Password
    }
    [Console]::Write(($result | ConvertTo-Json -Compress))
  `,
    JSON.stringify(data),
  )
  return JSON.parse(json)
}
export function loadKeys() {
  if (
    process.platform !== 'win32' ||
    !existsSync(vault) ||
    process.env.OPENCIELO_IGNORE_VAULT === '1'
  )
    return
  try {
    const data = decrypt(encrypted())
    for (const k of keys)
      if (data[k] && !process.env[k]) {
        if (!valid(k, data[k])) throw Error()
        process.env[k] = data[k]
      }
  } catch {
    throw Error('无法读取本机密钥，请用原 Windows 账户运行或重新配置。')
  }
}
export function setup(fields) {
  if (!process.stdin.isTTY || process.platform !== 'win32')
    throw Error('请在 Windows 本机终端运行。')
  // A single interactive console session. Only ciphertext is written to the staging file.
  if (!fields.length || !fields.every((k) => keys.includes(k))) throw Error('字段无效')
  const temp = '.opencielo.dpapi.' + process.pid
  powershell(
    `
    $map = @{}
    foreach ($name in '${fields.join(',')}'.Split(',')) {
      $sec = Read-Host -Prompt $name -AsSecureString
      if ($sec.Length -gt 0) { $map[$name] = ConvertFrom-SecureString $sec }
    }
    [IO.File]::WriteAllText((Join-Path (Get-Location) '${temp}'),($map|ConvertTo-Json -Compress))
  `,
    undefined,
    true,
  )
  saveEncryptedInput(temp, fields)
}
export function saveEncryptedInput(temp, fields) {
  const data = encrypted()
  const updates = encrypted(temp)
  const expected = {}
  for (const [k, raw] of Object.entries(decrypt(updates))) {
    if (!keys.includes(k) || !fields.includes(k)) throw Error('无效配置项')
    const v = normalize(k, raw)
    if (v === '-') delete data[k]
    else if (valid(k, v)) {
      expected[k] = v
      data[k] =
        v === raw
          ? updates[k]
          : powershell(
              '[Console]::In.ReadToEnd() | ConvertTo-SecureString -AsPlainText -Force | ConvertFrom-SecureString',
              v,
            )
    } else throw Error(k + ' 格式不正确。请粘贴密钥本身，不带引号或空格。没有修改旧配置。')
  }
  const checked = decrypt(data)
  if (Object.keys(expected).some((k) => checked[k] !== expected[k])) throw Error('配置校验失败')
  writeFileSync(temp, JSON.stringify(data), { mode: 0o600 })
  renameSync(temp, vault)
}

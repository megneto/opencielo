// Keep decrypted credentials inside the worker. A saved Windows vault restarts
// the worker once, so a running desktop instance doesn't need to be located/killed.
import { Worker } from 'node:worker_threads'
import { watchFile } from 'node:fs'
import { vault } from './keys.js'
if (process.platform !== 'win32') {
  await import('./server.js')
} else {
  let current
  function launch(first = false) {
    const worker = new Worker(new URL('./server.js', import.meta.url), {
      argv: first && process.argv.includes('--open') ? ['--open'] : [],
    })
    current = worker
    worker.on('error', () => console.error('服务启动失败，请检查 Windows 凭据、端口及本机配置。'))
    worker.on('exit', (code) => {
      if (current === worker) process.exit(code)
    })
  }
  launch(true)
  let rebooting = false
  watchFile(vault, { interval: 1200 }, async (now, old) => {
    if (rebooting || (now.mtimeMs === old.mtimeMs && now.size === old.size)) return
    rebooting = true
    const previous = current
    current = null
    await previous.terminate()
    console.log('本机配置已变化，重新连接订阅。')
    launch()
    rebooting = false
  })
}

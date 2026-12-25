import { keys, setup } from '../src/keys.js'
import { fileURLToPath } from 'node:url'
process.chdir(fileURLToPath(new URL('../', import.meta.url)))
console.log('opencielo · 当前 Windows 用户加密保存。直接回车保留或跳过，输入单个 - 删除该项。')
console.log('可输入 API Key 或对应服务商的官方主网 RPC 网址。请勿输入钱包私钥或助记词。')
console.log('网页模式只需前两个服务商密钥。启动后会向所选节点发送订阅地址。')
try {
  setup(
    process.argv.includes('--hooks')
      ? keys.slice(4)
      : process.argv.includes('--telegram')
        ? keys.slice(2, 4)
        : keys.slice(0, 2),
  )
  console.log(
    '已保存。新版 Windows 桌面启动器会自动重载，其他方式请重启。可双击 Check-opencielo.cmd 检查连接。',
  )
} catch (e) {
  console.error(
    /^(TG_|HELIUS_|ALCHEMY_|请在 Windows)/.test(e.message)
      ? e.message
      : '未保存。请在 Windows 本机双击 Setup-opencielo.cmd。',
  )
  process.exitCode = 1
}

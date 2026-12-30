const email = document.getElementById('email')
const go = document.getElementById('go')
const statusText = document.getElementById('status')
const link = document.getElementById('link')
const alternative = document.getElementById('alternative')
const params = new URLSearchParams(location.search)
const code = params.get('mode') === 'signIn' && params.get('oobCode')
history.replaceState(null, '', '/')
if (code) {
  alternative.hidden = true
  go.textContent = '确认登录'
  document.getElementById('hint').textContent = '请确认收件邮箱。仅使用你本人申请的链接。'
  try { email.value = localStorage.getItem('oc-login-email') || '' } catch {}
}
link.oninput = () => { go.textContent = link.value.trim() ? '确认登录' : '发送登录链接' }
document.querySelector('form').onsubmit = async (event) => {
  event.preventDefault()
  const address = email.value.trim()
  let verification = code
  if (!code && link.value.trim()) {
    try {
      const url = new URL(link.value.trim())
      const validOrigin =
        url.origin === location.origin ||
        (url.protocol === 'https:' && /^[a-z0-9-]+\.firebaseapp\.com$/i.test(url.hostname))
      if (!validOrigin
        || url.searchParams.get('mode') !== 'signIn'
        || !url.searchParams.get('oobCode')) throw Error()
      verification = url.searchParams.get('oobCode')
    } catch {
      statusText.textContent = '请粘贴 opencielo 登录邮件里的完整链接。'
      return
    }
  }
  go.disabled = true
  statusText.textContent = verification ? '正在验证…' : '正在请求登录链接…'
  try {
    const res = await fetch(verification ? '/auth/verify' : '/auth/send', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: address, code: verification || undefined }),
    })
    if (!res.ok) {
      statusText.textContent = res.status === 429 ? '请求过于频繁，请稍后重试。'
        : verification ? '邮箱或链接无效。请核对邮箱，或刷新页面重新申请。' : '暂时无法发送，请稍后重试。'
    } else if (verification) {
      try { localStorage.removeItem('oc-login-email') } catch {}
      location.replace('/')
    } else {
      try { localStorage.setItem('oc-login-email', address) } catch {}
      statusText.textContent = '如果邮箱已获授权，请查收登录邮件。未收到时可查看垃圾邮件箱，或一分钟后重试。'
    }
  } catch {
    statusText.textContent = '网络连接失败，请重试。'
  } finally {
    go.disabled = false
  }
}

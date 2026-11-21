import { chromium } from 'playwright'
const b = await chromium.launch({
    executablePath: '/usr/local/bin/chromium',
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
})
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } })
const errs = []
p.on('console', (m) => {
    if (m.type() === 'error') errs.push(m.text().slice(0, 200))
})
p.on('pageerror', (e) => errs.push('PE:' + e.message.slice(0, 200)))
await p.goto('http://127.0.0.1:5202/demo/index.html', { waitUntil: 'domcontentloaded' })
await p.waitForTimeout(6000)
await p
    .locator('#app a[href="/lab"]')
    .first()
    .click({ timeout: 8000 })
    .catch((e) => console.log('click fail', e.message.slice(0, 60)))
await p.waitForTimeout(3500)
await p.screenshot({ path: '/home/user/Doubao/chats/38455281801085186/shots-ui/verify_lab.png' })
console.log('errs', JSON.stringify(errs.slice(0, 6), null, 1))
console.log('body', (await p.innerText('body')).replace(/\s+/g, ' ').slice(0, 200))
await b.close()

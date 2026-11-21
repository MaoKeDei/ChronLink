import { chromium } from 'playwright'
const b = await chromium.launch({
    executablePath: '/usr/local/bin/chromium',
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
})
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } })
const errs = []
p.on('console', (m) => {
    if (m.type() === 'error') errs.push(m.text().slice(0, 140))
})
p.on('pageerror', (e) => errs.push('PE:' + e.message.slice(0, 140)))
await p.goto('http://127.0.0.1:5202/demo/index.html', { waitUntil: 'domcontentloaded' })
await p.waitForTimeout(6000)
await p.screenshot({ path: '/home/user/Doubao/chats/38455281801085186/shots-ui/verify_home.png' })
console.log('errs', JSON.stringify(errs, null, 1))
console.log(
    'anchors',
    await p.evaluate(() => document.querySelectorAll('#app a').length),
    'links',
    await p.evaluate(() =>
        [...document.querySelectorAll('#app a')].map((a) => a.getAttribute('href')).slice(0, 15),
    ),
)
await b.close()

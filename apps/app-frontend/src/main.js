import 'overlayscrollbars/overlayscrollbars.css'
import '@modrinth/ui/directives/tooltip-styles.ts'

import { tooltipDirective } from '@modrinth/ui/directives/tooltip.ts'
import { VueQueryPlugin } from '@tanstack/vue-query'
import { createPinia } from 'pinia'
import { createApp } from 'vue'

import App from '@/App.vue'
import { overlayScrollbarsDirective } from '@/directives/overlayScrollbars'
import { initObservability, recordError, recordNavigation } from '@/helpers/observability'
import { installTelemetryHandlers } from '@/helpers/telemetry'
import { initializeLocale } from '@/i18n.config'
import i18nPlugin from '@/plugins/i18n'
import i18nDebugPlugin from '@/plugins/i18n-debug'
import router from '@/routes'
import { handleSevereError } from '@/store/error.js'

performance.mark('chronlink:entry-evaluated')

const pinia = createPinia()

const app = createApp(App)

installTelemetryHandlers()
void initObservability()

// 没人接住的异常是真正「报错」的情况：除了计数，直接把错误弹窗打开，
// 弹窗里会带上日志、分享链接和二维码。同一个错误只弹一次，避免 Promise
// 链一次失败把窗口刷满。
let lastAutoErrorAt = 0
function showAutoErrorPanel(error) {
    const now = Date.now()
    if (now - lastAutoErrorAt < 15_000) return
    lastAutoErrorAt = now
    try {
        handleSevereError(error instanceof Error ? error : new Error(String(error)))
    } catch (panelError) {
        console.error(panelError)
    }
}

app.config.errorHandler = (error) => {
    recordError('vue_error')
    console.error(error)
    showAutoErrorPanel(error)
}

window.addEventListener('error', (event) => {
    recordError('window_error')
    if (event.error) showAutoErrorPanel(event.error)
})

window.addEventListener('unhandledrejection', (event) => {
    recordError('unhandled_rejection')
    const reason = event.reason
    if (reason instanceof Error) showAutoErrorPanel(reason)
})

router.afterEach((to, _from, failure) => {
    if (failure) {
        recordError('router_error', 'router')
        return
    }
    recordNavigation(to.name)
})

app.use(VueQueryPlugin)
// Pinia must install before the router: route guards use useNavigationReturnStore().
app.use(pinia)
app.use(router)
app.use(i18nPlugin)
app.use(i18nDebugPlugin)
app.directive('overlay-scrollbars', overlayScrollbarsDirective)
app.directive('tooltip', tooltipDirective)

performance.mark('chronlink:mount-started')
app.mount('#app')
performance.mark('chronlink:mount-finished')
void initializeLocale().catch(console.error)

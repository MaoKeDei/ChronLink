import type { ConfigEnv } from 'vite'
import base from './vite.config'

export default (env: ConfigEnv) => {
    const config = (base as (env: ConfigEnv) => any)(env)
    config.server = { ...(config.server ?? {}), watch: { ignored: ['**'] } }
    return config
}

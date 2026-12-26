import { invoke } from '@/helpers/invoke'

export interface Ipv6LocalInfo {
    available: boolean
    address: string | null
    share_address: string | null
    port: number
    port_free: boolean
}

export interface Ipv6ProbeResult {
    ok: boolean
    host: string
    port: number
    detail: string
}

const command = (name: string) => `plugin:ipv6_direct|${name}`

export const ipv6Direct = {
    local: (port?: number) => invoke<Ipv6LocalInfo>(command('ipv6_direct_local'), { port }),
    probe: (address: string) => invoke<Ipv6ProbeResult>(command('ipv6_direct_probe'), { address }),
}

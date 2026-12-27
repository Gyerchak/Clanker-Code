// Prefer an ordinary private LAN over a virtual bridge or tunnel when
// network interfaces are returned in adapter-dependent order.
const virtual = /^(docker|br-|veth|virbr|vmnet|vbox|podman|cni|tailscale|tun|tap|wg\d|utun|zt\w|wsl|vethernet)/i
const privateIp = /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/

export function lanInterfaces(interfaces) {
  const addresses = new Map()
  for (const [name,items] of Object.entries(interfaces)) {
    for (const row of items ?? []) {
      if (row.internal || !["IPv4",4].includes(row.family) || !privateIp.test(row.address)) continue
      const priority = virtual.test(name) ? 2 : /^(eth|en|wl|wi-fi|ethernet)/i.test(name) ? 0 : 1
      if (!addresses.has(row.address) || priority < addresses.get(row.address).priority)
        addresses.set(row.address,{name,address:row.address,priority})
    }
  }
  return [...addresses.values()].sort((a,b)=>a.priority-b.priority)
}

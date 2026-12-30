// Loaded before the hub's build and its server: they may talk to this computer, and to nothing else. What they
// tried is written down, and the check reads it.
const net = require('node:net')
const { appendFileSync } = require('node:fs')

const HERE = /^(localhost|127\.\d+\.\d+\.\d+|::1|::ffff:127\.\d+\.\d+\.\d+)$/
const connect = net.Socket.prototype.connect
net.Socket.prototype.connect = function (...args) {
  const to = Array.isArray(args[0]) ? args[0][0] : args[0]
  const host = typeof to === 'object' && to ? (to.path ? 'localhost' : to.host ?? 'localhost') : typeof to === 'string' ? 'localhost' : typeof args[1] === 'string' ? args[1] : 'localhost'
  if (HERE.test(host)) return connect.apply(this, args)
  appendFileSync(process.env.HUB_REFUSED, `${host}\n`)
  process.nextTick(() => this.destroy(new Error(`this hub may not call ${host}`)))
  return this
}

'use strict'
const { spawn } = require('node:child_process')
const { EventEmitter } = require('node:events')
const net = require('node:net')
const os = require('node:os')
const path = require('node:path')
const crypto = require('node:crypto')

/** Un processus mpv piloté par son canal JSON. Émet "message" pour chaque évènement, puis "exit". */
class Mpv extends EventEmitter {
  constructor(binary, args) {
    super()
    const name = `iptv-player-${crypto.randomBytes(8).toString('hex')}`
    this.pipe = process.platform === 'win32' ? `\\\\.\\pipe\\${name}` : path.join(os.tmpdir(), name)
    this.pending = new Map()
    this.nextId = 1
    this.alive = true
    this.process = spawn(binary, [...args, `--input-ipc-server=${this.pipe}`], { stdio: 'ignore' })
    this.process.once('error', e => this.end(e))
    this.process.once('exit', () => this.end())
    this.ready = this.connect()
    this.ready.catch(() => {})
  }

  end(error) {
    if (!this.alive) return
    this.alive = false
    this.socket?.destroy()
    for (const p of this.pending.values()) p.reject(new Error('mpv fermé'))
    this.pending.clear()
    if (process.platform !== 'win32') require('node:fs').rm(this.pipe, { force: true }, () => {})
    this.emit('exit', error)
  }

  async connect() {
    const deadline = Date.now() + 20_000
    while (this.alive && Date.now() < deadline) {
      const socket = await new Promise(resolve => {
        const s = net.connect(this.pipe)
        s.once('connect', () => resolve(s))
        s.once('error', () => resolve(null))
      })
      if (socket) return this.attach(socket)
      await new Promise(r => setTimeout(r, 100))
    }
    this.kill()
    throw new Error('Le lecteur vidéo ne démarre pas.')
  }

  attach(socket) {
    this.socket = socket
    let buffer = ''
    socket.setEncoding('utf8')
    socket.on('error', () => {})
    socket.on('data', chunk => {
      const lines = (buffer + chunk).split('\n')
      buffer = lines.pop()
      for (const line of lines) {
        let message
        try { message = JSON.parse(line) } catch { continue }
        const p = !message.event && this.pending.get(message.request_id)
        if (p) {
          this.pending.delete(message.request_id)
          message.error === 'success' ? p.resolve(message.data) : p.reject(new Error(message.error))
        } else if (message.event) this.emit('message', message)
      }
    })
  }

  async command(...command) {
    await this.ready
    if (!this.alive) throw new Error('mpv fermé')
    const request_id = this.nextId++
    return new Promise((resolve, reject) => {
      this.pending.set(request_id, { resolve, reject })
      this.socket.write(JSON.stringify({ command, request_id }) + '\n')
    })
  }

  /** Commande dont l'échec est sans conséquence. */
  send(...command) { this.command(...command).catch(() => {}) }

  kill() { this.process.kill() }
}

module.exports = { Mpv }

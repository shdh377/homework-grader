// 开发模式启动器：先起 Vite 开发服务器，端口就绪后再启动 Electron
import { spawn } from 'node:child_process'
import http from 'node:http'

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const PORT = 5173

function waitForServer(retries = 120) {
  return new Promise((resolve, reject) => {
    const probe = () => {
      const req = http.get({ host: '127.0.0.1', port: PORT, path: '/', timeout: 1200 }, res => {
        res.resume()
        resolve()
      })
      req.on('error', () => {
        if (retries-- <= 0) reject(new Error('Vite dev server 启动超时'))
        else setTimeout(probe, 500)
      })
    }
    probe()
  })
}

const vite = spawn('npm', ['run', 'build:web', '--', '--watch', '--mode', 'development'], {
  cwd: ROOT, shell: true, stdio: 'inherit', env: { ...process.env }
})
vite.on('exit', code => { if (code) process.exit(code) })

// 等首次构建产物出现（主进程加载 dist/index.html，无需 dev server）
import { existsSync, watch as fsWatch } from 'node:fs'
const distIndex = ROOT + 'dist\\index.html'
if (!existsSync(distIndex)) {
  await new Promise(resolve => {
    const timer = setInterval(() => { if (existsSync(distIndex)) { clearInterval(timer); resolve() } }, 300)
  })
}

const electron = spawn('npx', ['electron', '.'], {
  cwd: ROOT, shell: true, stdio: 'inherit',
  env: { ...process.env, ELECTRON_DISABLE_SECURITY_WARNINGS: 'true' }
})
electron.on('exit', () => { vite.kill(); process.exit(0) })

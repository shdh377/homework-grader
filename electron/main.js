const { app, BrowserWindow, Menu, protocol } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const { registerIpc } = require('./ipc')

const isDev = !app.isPackaged

// 自定义协议需在 app ready 前注册权限
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'res',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true }
  }
])

let mainWindow = null

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1160,
    minHeight: 720,
    show: false,
    backgroundColor: '#f4f6fb',
    autoHideMenuBar: true,
    title: '智能作业批改助手',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false
    }
  })

  if (isDev) {
    mainWindow.webContents.openDevTools({ mode: 'detach' })
  }

  mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
  mainWindow.once('ready-to-show', () => mainWindow.show())
  mainWindow.on('closed', () => { mainWindow = null })
}

// 将 userData 下的文件以 res://files/<相对路径> 暴露给渲染层 <img>/fetch
const MIME = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.gif': 'image/gif', '.bmp': 'image/bmp', '.txt': 'text/plain', '.json': 'application/json'
}

function serveFiles(userDataPath) {
  protocol.handle('res', (request) => {
    try {
      const url = new URL(request.url)
      const rel = decodeURIComponent(url.pathname).replace(/^\/+/, '')
      const base = path.join(userDataPath, url.host === 'files' ? '' : url.host)
      const filePath = path.resolve(base, rel)
      if (!filePath.startsWith(path.resolve(userDataPath))) {
        return new Response('forbidden', { status: 403 })
      }
      if (!fs.existsSync(filePath)) return new Response('not found', { status: 404 })
      const buf = fs.readFileSync(filePath)
      const type = MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream'
      return new Response(buf, {
        headers: {
          'Content-Type': type,
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'no-cache'
        }
      })
    } catch (e) {
      return new Response('bad request: ' + e.message, { status: 400 })
    }
  })
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.focus() }
  })

  app.whenReady().then(() => {
    const userDataPath = app.getPath('userData')
    serveFiles(userDataPath)
    registerIpc()
    if (app.isPackaged) Menu.setApplicationMenu(null)
    createWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}

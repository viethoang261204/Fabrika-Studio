// Cầu nối an toàn giữa giao diện (renderer) và tiến trình chính.
const { contextBridge, ipcRenderer } = require('electron')

function on(channel) {
  return (cb) => {
    const handler = (_e, ...args) => cb(...args)
    ipcRenderer.on(channel, handler)
    return () => ipcRenderer.removeListener(channel, handler)
  }
}

contextBridge.exposeInMainWorld('fabrika', {
  serial: {
    list: () => ipcRenderer.invoke('serial:list'),
    open: (path, baud) => ipcRenderer.invoke('serial:open', path, baud),
    write: (data) => ipcRenderer.invoke('serial:write', data),
    close: () => ipcRenderer.invoke('serial:close'),
    reset: () => ipcRenderer.invoke('serial:reset'),
    onData: on('serial:data'),
    onClosed: on('serial:closed'),
    onError: on('serial:error'),
  },
  ble: {
    onDevices: on('ble:devices'),
    choose: (id) => ipcRenderer.send('ble:choose', id),
  },
  tools: {
    status: () => ipcRenderer.invoke('tools:status'),
    buildC: (opts) => ipcRenderer.invoke('arduino:build', opts),
    flashMicroPython: (opts) => ipcRenderer.invoke('micropython:flash', opts),
    identifyBoard: (opts) => ipcRenderer.invoke('board:identify', opts),
    cancel: () => ipcRenderer.invoke('task:cancel'),
    onLog: on('task:log'),
  },
  file: {
    save: (opts) => ipcRenderer.invoke('file:save', opts),
    open: (opts) => ipcRenderer.invoke('file:open', opts),
    pending: () => ipcRenderer.invoke('file:pending'),
    onOpened: on('file:opened'),
  },
})

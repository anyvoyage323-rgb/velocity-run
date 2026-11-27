const { app, BrowserWindow } = require('electron');
const { startServer } = require('./server');

let mainWindow;
let httpServer;
const PORT = 3000;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 760,
    title: 'Asphalt Velocity Ultra',
    backgroundColor: '#050814',
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true
    }
  });
  mainWindow.loadURL(`http://localhost:${PORT}`);
  mainWindow.on('closed', () => { mainWindow = null; });
}

app.whenReady().then(() => {
  httpServer = startServer(PORT);
  createWindow();
});

app.on('window-all-closed', () => {
  if (httpServer) httpServer.close();
  if (process.platform !== 'darwin') app.quit();
});

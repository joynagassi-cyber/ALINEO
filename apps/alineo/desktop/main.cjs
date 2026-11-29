const { app, BrowserWindow, shell } = require("electron");
const path = require("node:path");

const DEFAULT_WEB_URL = "https://alineo-web.onrender.com";
const commandLineUrl = process.argv.find((argument) => argument.startsWith("--alineo-url="));
const configuredUrl = process.env.ALINEO_WEB_URL || commandLineUrl?.slice("--alineo-url=".length);
const webUrl = new URL(configuredUrl || DEFAULT_WEB_URL);

if (webUrl.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(webUrl.hostname)) {
  throw new Error("Alineo Desktop only accepts HTTPS website URLs outside local development");
}

const appOrigin = webUrl.origin;
let window;

function openExternal(value) {
  try {
    const url = new URL(value);
    if (url.protocol === "https:" || url.protocol === "mailto:") {
      void shell.openExternal(url.href).catch(() => {});
    }
  } catch {
    // Ignore malformed or non-web links from remote page content.
  }
}

function createWindow() {
  window = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 900,
    minHeight: 640,
    title: "Alineo",
    icon: path.join(__dirname, "alineo.ico"),
    backgroundColor: "#101318",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  window.webContents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: "deny" };
  });
  window.webContents.on("will-navigate", (event, target) => {
    try {
      if (new URL(target).origin === appOrigin) return;
    } catch {
      // Invalid navigation targets are blocked below.
    }
    event.preventDefault();
    openExternal(target);
  });
  window.loadURL(webUrl.href);

  window.on("closed", () => {
    window = undefined;
  });
}

app.setAppUserModelId("app.alineo.desktop");
app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

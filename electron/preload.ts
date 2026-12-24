import { contextBridge } from 'electron';

contextBridge.exposeInMainWorld('scorebridgeDesktop', {
  isElectron: true,
  platform: process.platform,
});

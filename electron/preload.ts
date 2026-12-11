import { contextBridge } from 'electron';

contextBridge.exposeInMainWorld('lineGym', {
  platform: process.platform,
  isElectron: true,
});

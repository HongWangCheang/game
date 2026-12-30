// 开发启动和打包都从同一份网站素材同步，应用离线时也能使用。
const fs = require('node:fs');
const path = require('node:path');
for (const name of ['pet-frames.js', 'reminder-ui.js', 'reminder.css', 'assets/pets']) {
  fs.cpSync(path.join(__dirname, '../dist', name), path.join(__dirname, name), { recursive: true });
}

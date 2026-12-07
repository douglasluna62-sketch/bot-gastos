const { Client, LocalAuth } = require('whatsapp-web.js');

const client = new Client({
  authStrategy: new LocalAuth(),
  puppeteer: {
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
  }
});

client.on('ready', () => {
  console.log('BOT CONECTADO!');
});

client.on('message', async (msg) => {
  if (msg.body.toLowerCase() === '!ping') {
    msg.reply('pong! Bot online!');
  }
});

client.initialize();

setTimeout(async () => {
  try {
    const code = await client.requestPairingCode('5511949443050');
    console.log('PAIRING_CODE:' + code);
  } catch (e) {
    console.log('Erro:', e.message);
  }
}, 10000);

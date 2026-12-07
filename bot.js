const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = require('@whiskeysockets/baileys');
const pino = require('pino');
const http = require('http');
http.createServer((req,res)=>res.end('Bot online')).listen(process.env.PORT || 10000);

let jaPediu = false;

async function start() {
  const { state, saveCreds } = await useMultiFileAuthState('auth2');
  
  const sock = makeWASocket({
    logger: pino({ level: 'silent' }),
    auth: state,
    printQRInTerminal: false,
    browser: ['Bot', 'Chrome', '1.0']
  });

  sock.ev.on('creds.update', saveCreds);

  if (!sock.authState.creds.registered && !jaPediu) {
    jaPediu = true;
    setTimeout(async () => {
      try {
        const code = await sock.requestPairingCode('5511949443050');
        console.log('PAIRING_CODE:' + code);
        console.log('!!! DIGITE AGORA, VALE POR 30 SEGUNDOS !!!');
      } catch (e) {
        console.log('Erro pairing:', e.message);
        jaPediu = false;
      }
    }, 3000);
  }

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect } = update;
    if (connection === 'open') {
      console.log('BOT CONECTADO!');
      jaPediu = false;
    }
    if (connection === 'close') {
      const status = lastDisconnect?.error?.output?.statusCode;
      console.log('Desconectou, codigo:', status);
      // Se foi porque não digitou a tempo, espera 10s e tenta de novo com código novo
      if (status !== DisconnectReason.loggedOut) {
        setTimeout(start, 10000);
      }
    }
  });

  sock.ev.on('messages.upsert', async ({ messages }) => {
    const msg = messages[0];
    if (!msg.message || msg.key.fromMe) return;
    const texto = msg.message.conversation || msg.message.extendedTextMessage?.text || '';
    if (texto.toLowerCase() === '!ping') {
      await sock.sendMessage(msg.key.remoteJid, { text: 'pong! Bot online!' });
    }
  });
}

start();

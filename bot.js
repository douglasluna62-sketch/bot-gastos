const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = require('@whiskeysockets/baileys');
const pino = require('pino');
const QRCode = require('qrcode');
const http = require('http');

let qrAtual = '';

http.createServer(async (req, res) => {
  if (!qrAtual) return res.end('Aguarde, gerando QR... atualize a pagina');
  const img = await QRCode.toDataURL(qrAtual);
  res.end(`<html><body style="text-align:center;font-family:sans-serif"><h1>Escaneie o QR</h1><img src="${img}" style="width:350px"><p>Atualize a pagina se expirar</p><script>setTimeout(()=>location.reload(),20000)</script></body></html>`);
}).listen(process.env.PORT || 10000);

async function start() {
  const { state, saveCreds } = await useMultiFileAuthState('auth3');
  const sock = makeWASocket({
    logger: pino({ level: 'silent' }),
    auth: state,
    browser: ['Bot', 'Chrome', '1.0']
  });
  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect, qr } = update;
    if (qr) { qrAtual = qr; console.log('NOVO QR GERADO, abra o link do bot'); }
    if (connection === 'open') { console.log('BOT CONECTADO!'); qrAtual = ''; }
    if (connection === 'close') {
      const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;
      if (shouldReconnect) setTimeout(start, 3000);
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

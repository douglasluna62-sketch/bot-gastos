const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');
const pino = require('pino');
const QRCode = require('qrcode');
const http = require('http');

let qrAtual = '';
console.log('=== BOT INICIANDO ===');

http.createServer(async (req, res) => {
  if (!qrAtual) return res.end('Aguarde, gerando QR... atualize a pagina');
  const img = await QRCode.toDataURL(qrAtual);
  res.end(`<html><body style="text-align:center"><h1>Escaneie o QR</h1><img src="${img}" style="width:350px"><script>setTimeout(()=>location.reload(),20000)</script></body></html>`);
}).listen(process.env.PORT || 10000, () => console.log('Servidor QR no ar'));

async function start() {
  console.log('Conectando no WhatsApp...');
  const { version } = await fetchLatestBaileysVersion();
  const { state, saveCreds } = await useMultiFileAuthState('auth6');
  const sock = makeWASocket({ version, logger: pino({ level: 'silent' }), auth: state, browser: ['Bot', 'Chrome', '1.0'] });
  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('connection.update', (update) => {
    console.log('CONNECTION:', update.connection, update.qr ? 'TEM QR' : 'SEM QR');
    const { connection, lastDisconnect, qr } = update;
    if (qr) { qrAtual = qr; console.log('NOVO QR GERADO'); }
    if (connection === 'open') { console.log('BOT CONECTADO!'); qrAtual = ''; }
    if (connection === 'close') {
      if (lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut) setTimeout(start, 3000);
    }
  });
  sock.ev.on('messages.upsert', async ({ messages }) => {
    const msg = messages[0];
    if (!msg.message || msg.key.fromMe) return;
    const texto = msg.message.conversation || msg.message.extendedTextMessage?.text || '';
    if (texto.toLowerCase() === '!ping') await sock.sendMessage(msg.key.remoteJid, { text: 'pong! Bot online!' });
  });
}
start();

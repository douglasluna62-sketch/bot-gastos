const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');
const pino = require('pino');
const QRCode = require('qrcode');
const http = require('http');

let qrAtual = '';
let gastos = [];

http.createServer(async (req, res) => {
  if (!qrAtual) return res.end('Bot online - sem QR, ja conectado');
  const img = await QRCode.toDataURL(qrAtual);
  res.end(`<html><body style="text-align:center"><h1>Escaneie o QR</h1><img src="${img}" style="width:350px"></body></html>`);
}).listen(process.env.PORT || 10000);

async function start() {
  const { version } = await fetchLatestBaileysVersion();
  const { state, saveCreds } = await useMultiFileAuthState('auth6');
  const sock = makeWASocket({ version, logger: pino({ level: 'silent' }), auth: state, browser: ['Bot', 'Chrome', '1.0'] });
  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect, qr } = update;
    if (qr) qrAtual = qr;
    if (connection === 'open') { console.log('BOT CONECTADO!'); qrAtual = ''; }
    if (connection === 'close' && lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut) setTimeout(start, 3000);
  });

  sock.ev.on('messages.upsert', async ({ messages }) => {
    const msg = messages[0];
    if (!msg.message || msg.key.fromMe) return;
    const textoOriginal = (msg.message.conversation || msg.message.extendedTextMessage?.text || '').trim();
    const jid = msg.key.remoteJid;
    const texto = textoOriginal.toLowerCase();
    const fmt = (v) => `R$ ${v.toFixed(2).replace('.', ',')}`;

    // EXTRATO - mostra lista 1 por 1
    if (texto === 'extrato') {
      if (gastos.length === 0) {
        await sock.sendMessage(jid, { text: 'Nenhum gasto ainda!' });
        return;
      }
      let lista = '';
      gastos.forEach((g) => {
        lista += `${g.descricao} ${fmt(g.valor)}\n`;
      });
      const total = gastos.reduce((s, g) => s + g.valor, 0);
      lista += `Total: ${fmt(total)}`;
      await sock.sendMessage(jid, { text: lista });
      return;
    }

    // SALDO
    if (texto === 'saldo') {
      const total = gastos.reduce((s, g) => s + g.valor, 0);
      await sock.sendMessage(jid, { text: `Você está devendo: ${fmt(total)}` });
      return;
    }

    // RESETAR
    if (texto === 'resetar' || texto === 'limpar') {
      gastos = [];
      await sock.sendMessage(jid, { text: 'Resetado! Saldo zerado!' });
      return;
    }

    if (texto.includes('ping')) {
      await sock.sendMessage(jid, { text: 'pong! Bot online!' });
      return;
    }

    // GASTO COM $ - Ex: $45,00 Mercado  ou  -$80,00
    let limpo = textoOriginal.replace(/r\$/gi, '').replace(/\$/g, '').trim();
    if (/^-?\d/.test(limpo)) {
      const partes = limpo.split(' ');
      let numeroStr = partes[0];
      if (numeroStr.includes(',') && numeroStr.includes('.')) numeroStr = numeroStr.replace(/\./g, '').replace(',', '.');
      else if (numeroStr.includes(',')) numeroStr = numeroStr.replace(',', '.');
      const valor = parseFloat(numeroStr);
      if (!isNaN(valor)) {
        const descricao = partes.slice(1).join(' ') || 'gasto';
        gastos.push({ valor, descricao });
        const total = gastos.reduce((s, g) => s + g.valor, 0);
        await sock.sendMessage(jid, { text: `✅ Anotado novo gasto: ${fmt(valor)} - ${descricao}\nVocê está devendo agora: ${fmt(total)}` });
        return;
      }
    }
  });
}
start();

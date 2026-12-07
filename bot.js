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
    if (!msg.message) return;
    const texto = (msg.message.conversation || msg.message.extendedTextMessage?.text || '').trim();
    const jid = msg.key.remoteJid;

    // Aceita ! ou @
    if (!texto.startsWith('!') && !texto.startsWith('@')) return;
    let comando = texto.replace(/^[@!]/, '!');
    comando = comando.trim();

    // @gasto 50 lanche  ou  !gasto 50 lanche
    if (comando.toLowerCase().startsWith('!gasto')) {
      const partes = comando.split(' ');
      const valor = parseFloat(partes[1]?.replace(',', '.'));
      const descricao = partes.slice(2).join(' ') || 'sem descricao';
      if (!valor) {
        await sock.sendMessage(jid, { text: 'Use assim: @gasto 50 lanche' });
        return;
      }
      gastos.push({ valor, descricao, data: new Date().toLocaleDateString('pt-BR') });
      const total = gastos.reduce((s, g) => s + g.valor, 0);
      await sock.sendMessage(jid, { text: `✅ Anotado! R$ ${valor.toFixed(2)} - ${descricao}\nTotal até agora: R$ ${total.toFixed(2)}` });
      return;
    }

    // @saldo  ou  !saldo
    if (comando.toLowerCase() === '!saldo') {
      const total = gastos.reduce((s, g) => s + g.valor, 0);
      await sock.sendMessage(jid, { text: `💰 Total gasto: R$ ${total.toFixed(2)}\n${gastos.length} gastos anotados` });
      return;
    }

    // @relatorio  ou  !relatorio
    if (comando.toLowerCase() === '!relatorio') {
      if (gastos.length === 0) {
        await sock.sendMessage(jid, { text: 'Nenhum gasto ainda!' });
        return;
      }
      let lista = '📋 *RELATÓRIO DE GASTOS*\n\n';
      gastos.forEach((g, i) => { lista += `${i+1}. R$ ${g.valor.toFixed(2)} - ${g.descricao} (${g.data})\n`; });
      const total = gastos.reduce((s, g) => s + g.valor, 0);
      lista += `\n*Total: R$ ${total.toFixed(2)}*`;
      await sock.sendMessage(jid, { text: lista });
      return;
    }

    // @ping  ou  !ping
    if (comando.toLowerCase() === '!ping') {
      await sock.sendMessage(jid, { text: 'pong! Bot online!' });
      return;
    }
  });
}
start();

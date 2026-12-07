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
    const textoOriginal = (msg.message.conversation || msg.message.extendedTextMessage?.text || '').trim();
    const jid = msg.key.remoteJid;
    const texto = textoOriginal.toLowerCase();

    // SALDO - quanto to devendo?
    if (texto === 'saldo' || texto === '!saldo' || texto === '@saldo') {
      const total = gastos.reduce((s, g) => s + g.valor, 0);
      await sock.sendMessage(jid, { text: `💰 Você está devendo: R$ ${total.toFixed(2).replace('.', ',')}\n${gastos.length} lançamentos` });
      return;
    }

    // RESETAR - limpar tudo
    if (texto === 'resetar' || texto === '!resetar' || texto === '@resetar' || texto === 'limpar') {
      gastos = [];
      await sock.sendMessage(jid, { text: '🔄 Resetado! Saldo zerado, tudo limpo!' });
      return;
    }

    // RELATORIO
    if (texto === 'relatorio' || texto === '!relatorio' || texto === '@relatorio') {
      if (gastos.length === 0) {
        await sock.sendMessage(jid, { text: 'Nenhum gasto ainda!' });
        return;
      }
      let lista = '📋 *RELATÓRIO*\n\n';
      gastos.forEach((g, i) => { lista += `${i+1}. R$ ${g.valor.toFixed(2).replace('.', ',')} - ${g.descricao}\n`; });
      const total = gastos.reduce((s, g) => s + g.valor, 0);
      lista += `\n*Total devendo: R$ ${total.toFixed(2).replace('.', ',')}*`;
      await sock.sendMessage(jid, { text: lista });
      return;
    }

    // PING
    if (texto.includes('ping')) {
      await sock.sendMessage(jid, { text: 'pong! Bot online!' });
      return;
    }

    // GASTO COM $ - Ex: $80,00  ou  -$80,00  ou  $80  ou  R$ 80,00
    // Tira R$, espaços, deixa só número
    let limpo = textoOriginal.replace(/r\$/gi, '').replace(/\$/g, '').trim();
    // Se começa com - ou número, é gasto
    if (/^-?\d/.test(limpo)) {
      // Pega a primeira parte como valor, resto como descricao
      const partes = limpo.split(' ');
      let numeroStr = partes[0];
      // Trata 1.200,00 -> 1200.00 e 80,00 -> 80.00
      if (numeroStr.includes(',') && numeroStr.includes('.')) numeroStr = numeroStr.replace(/\./g, '').replace(',', '.');
      else if (numeroStr.includes(',')) numeroStr = numeroStr.replace(',', '.');
      const valor = parseFloat(numeroStr);
      if (!isNaN(valor)) {
        const descricao = partes.slice(1).join(' ') || (valor < 0 ? 'removido' : 'gasto');
        gastos.push({ valor, descricao });
        const total = gastos.reduce((s, g) => s + g.valor, 0);
        if (valor < 0) {
          await sock.sendMessage(jid, { text: `✅ Anotado novo gasto: R$ ${valor.toFixed(2).replace('.', ',')}\nTirou R$ ${Math.abs(valor).toFixed(2).replace('.', ',')}\nVocê está devendo agora: R$ ${total.toFixed(2).replace('.', ',')}` });
        } else {
          await sock.sendMessage(jid, { text: `✅ Anotado novo gasto: R$ ${valor.toFixed(2).replace('.', ',')} - ${descricao}\nVocê está devendo agora: R$ ${total.toFixed(2).replace('.', ',')}` });
        }
        return;
      }
    }

    // !gasto 50 lanche (ainda funciona)
    if (texto.startsWith('!gasto') || texto.startsWith('@gasto')) {
      const partes = textoOriginal.replace(/^[@!]/, '').split(' ');
      const valor = parseFloat(partes[1]?.replace(',', '.'));
      if (valor) {
        gastos.push({ valor, descricao: partes.slice(2).join(' ') || 'gasto' });
        const total = gastos.reduce((s, g) => s + g.valor, 0);
        await sock.sendMessage(jid, { text: `✅ Anotado novo gasto: R$ ${valor.toFixed(2).replace('.', ',')}\nVocê está devendo agora: R$ ${total.toFixed(2).replace('.', ',')}` });
      }
      return;
    }
  });
}
start();

const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');
const express = require('express');
const qrcode = require('qrcode');
const app = express();
let qrCodeAtual = '';
let statusBot = 'Iniciando...';
let gastosPorChat = {};
let jaIniciou = false;

async function startBot() {
  if (jaIniciou) return;
  jaIniciou = true;
  const { version } = await fetchLatestBaileysVersion();
  const { state, saveCreds } = await useMultiFileAuthState('auth8');
  const sock = makeWASocket({ version, auth: state, printQRInTerminal: false });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update;
    if (qr) {
      qrCodeAtual = await qrcode.toDataURL(qr);
      statusBot = 'Escaneie o QR!';
      console.log('QR GERADO!');
    }
    if (connection === 'open') {
      statusBot = 'CONECTADO!';
      qrCodeAtual = '';
      console.log('BOT CONECTADO!');
    }
    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode;
      console.log('Desconectou, codigo:', code);
      jaIniciou = false;
      if (code !== DisconnectReason.loggedOut) {
        statusBot = 'Reconectando em 3s...';
        setTimeout(() => startBot(), 3000);
      } else {
        statusBot = 'Sessão expirada, gere novo QR';
      }
    }
  });

  sock.ev.on('messages.upsert', async ({ messages }) => {
    const msg = messages[0];
    if (!msg.message || msg.key.fromMe) return;
    const idConversa = msg.key.remoteJid;
    if (!gastosPorChat[idConversa]) gastosPorChat[idConversa] = [];
    const gastos = gastosPorChat[idConversa];
    let textoOriginal = msg.message.conversation || msg.message.extendedTextMessage?.text || '';
    let texto = textoOriginal.trim().toLowerCase();
    const remoteJid = msg.key.remoteJid;

    if (texto === 'extrato') {
      if (gastos.length === 0) {
        await sock.sendMessage(remoteJid, { text: 'Nenhum gasto aqui ainda!' });
        return;
      }
      let total = gastos.reduce((s, g) => s + g.valor, 0);
      let lista = gastos.map(g => `${g.descricao}: R$ ${g.valor.toFixed(2).replace('.', ',')}`).join('\n');
      await sock.sendMessage(remoteJid, { text: `📊 *Extrato*\n\n${lista}\n\n*Total: R$ ${total.toFixed(2).replace('.', ',')}*` });
      return;
    }
    let match = textoOriginal.match(/(-?)\$?\s?(\d+[.,]?\d*)/);
    if (match) {
      let valor = parseFloat(match[2].replace(',', '.'));
      if (match[1] === '-') valor = -valor;
      let descricao = textoOriginal.replace(match[0], '').trim() || 'Gasto';
      gastos.push({ valor, descricao });
      let total = gastos.reduce((s, g) => s + g.valor, 0);
      await sock.sendMessage(remoteJid, { text: `✅ Anotado: ${descricao} R$ ${valor.toFixed(2).replace('.', ',')}\n*Total aqui: R$ ${total.toFixed(2).replace('.', ',')}*` });
    }
  });
}
startBot();

app.get('/', (req, res) => {
  if (qrCodeAtual) res.send(`<h2>Escaneie o QR:</h2><img src="${qrCodeAtual}" style="width:300px"><script>setTimeout(()=>location.reload(), 8000)</script>`);
  else res.send(`<h2>${statusBot}</h2><script>setTimeout(()=>location.reload(), 5000)</script>`);
});
app.listen(3000, () => console.log('Rodando'));

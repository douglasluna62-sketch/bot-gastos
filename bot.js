const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = require('@whiskeysockets/baileys');
const express = require('express');
const qrcode = require('qrcode');
const app = express();
let qrCodeAtual = '';

let gastosPorChat = {}; // AGORA CADA CONVERSA TEM SUA LISTA!

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState('auth6');
  const sock = makeWASocket({ auth: state, printQRInTerminal: false });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update;
    if (qr) qrCodeAtual = await qrcode.toDataURL(qr);
    if (connection === 'close') {
      const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;
      if (shouldReconnect) startBot();
    }
  });

  sock.ev.on('messages.upsert', async ({ messages }) => {
    const msg = messages[0];
    if (!msg.message || msg.key.fromMe) return;

    const idConversa = msg.key.remoteJid; // ID do PV ou do Grupo
    if (!gastosPorChat[idConversa]) gastosPorChat[idConversa] = [];
    const gastos = gastosPorChat[idConversa];

    let textoOriginal = msg.message.conversation || msg.message.extendedTextMessage?.text || '';
    let texto = textoOriginal.trim().toLowerCase();
    const remoteJid = msg.key.remoteJid;

    // EXTRATO - só dessa conversa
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

    // ADICIONAR OU REMOVER VALOR
    // Ex: 50,00 Mercado | -20,00 | -$20,00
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
  if (qrCodeAtual) res.send(`<img src="${qrCodeAtual}" style="width:300px">`);
  else res.send('Bot conectado!');
});
app.listen(3000, () => console.log('Rodando'));

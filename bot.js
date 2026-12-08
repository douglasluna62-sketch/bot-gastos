const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');
const express = require('express');
const qrcode = require('qrcode');
const PDFDocument = require('pdfkit');
const fs = require('fs');
const app = express();
let qrCodeAtual = '';
let statusBot = 'Iniciando...';
let jaIniciou = false;

// --- SALVAR ---
let gastosPorChat = {};
if (fs.existsSync('gastos.json')) {
  try { gastosPorChat = JSON.parse(fs.readFileSync('gastos.json')); } catch(e) {}
}
function salvarGastos() {
  fs.writeFileSync('gastos.json', JSON.stringify(gastosPorChat));
}

function gerarPDF(idConversa, gastos) {
  return new Promise((resolve) => {
    const doc = new PDFDocument();
    const caminho = `extrato-${Date.now()}.pdf`;
    const stream = fs.createWriteStream(caminho);
    doc.pipe(stream);
    doc.fontSize(20).text('Extrato de Gastos', { align: 'center' });
    doc.moveDown();
    let total = 0;
    gastos.forEach(g => {
      total += g.valor;
      const data = g.data ? ` - ${g.data}` : '';
      doc.fontSize(12).text(`${g.descricao}: R$ ${g.valor.toFixed(2).replace('.', ',')}${data}`);
    });
    doc.moveDown();
    doc.fontSize(14).text(`Total: R$ ${total.toFixed(2).replace('.', ',')}`, { bold: true });
    doc.end();
    stream.on('finish', () => resolve(caminho));
  });
}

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
    }
    if (connection === 'open') {
      statusBot = 'CONECTADO!';
      qrCodeAtual = '';
      console.log('BOT CONECTADO!');
    }
    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode;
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

    // --- RESETAR ---
    if (texto === 'resetar' || texto === 'zerar' || texto === 'limpar') {
      gastosPorChat[idConversa] = [];
      salvarGastos();
      await sock.sendMessage(remoteJid, { text: '🧹 Zerado! Começando do zero agora!\nSaldo: R$ 0,00' });
      return;
    }

    // --- PDF ---
    if (texto === 'pdf') {
      if (gastos.length === 0) {
        await sock.sendMessage(remoteJid, { text: 'Nenhum gasto aqui ainda!' });
        return;
      }
      await sock.sendMessage(remoteJid, { text: 'Gerando seu PDF... 📄' });
      const caminho = await gerarPDF(idConversa, gastos);
      await sock.sendMessage(remoteJid, { document: fs.readFileSync(caminho), mimetype: 'application/pdf', fileName: 'extrato.pdf' });
      fs.unlinkSync(caminho);
      return;
    }

    if (texto === 'extrato') {
      if (gastos.length === 0) {
        await sock.sendMessage(remoteJid, { text: 'Nenhum gasto aqui ainda!' });
        return;
      }
      let total = gastos.reduce((s, g) => s + g.valor, 0);
      let lista = gastos.map(g => `${g.descricao}: R$ ${g.valor.toFixed(2).replace('.', ',')}`).join('\n');
      await sock.sendMessage(remoteJid, { text: `📊 *Extrato*\n\n${lista}\n\n*Total: R$ ${total.toFixed(2).replace('.', ',')}*\n\nDigite *PDF* para receber em arquivo!` });
      return;
    }

    let match = textoOriginal.match(/(-?)\$?\s?(\d+[.,]?\d*)/);
    if (match) {
      let valor = parseFloat(match[2].replace(',', '.'));
      if (match[1] === '-') valor = -valor;
      let descricao = textoOriginal.replace(match[0], '').trim() || 'Gasto';
      const data = new Date().toLocaleDateString('pt-BR');
      gastos.push({ valor, descricao, data });
      salvarGastos();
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

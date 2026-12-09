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

// --- PDF ZINO ---
function gerarPDF(idConversa, gastos) {
  return new Promise((resolve) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const caminho = `extrato-${Date.now()}.pdf`;
    const stream = fs.createWriteStream(caminho);
    doc.pipe(stream);

    // MARGEM VERDE BEM ESCURO + DOURADO
    doc.rect(15, 15, doc.page.width - 30, doc.page.height - 30).strokeColor('#0B3D2E').lineWidth(4).stroke();
    doc.rect(21, 21, doc.page.width - 42, doc.page.height - 42).strokeColor('#C9A227').lineWidth(1).stroke();

    // CORUJINHA NO CANTO
    if (fs.existsSync('logo.png')) {
      try { doc.image('logo.png', 42, 32, { width: 60, height: 60 }); } catch(e) {}
    }

    // CABEÇALHO ZINO
    doc.fontSize(30).fillColor('#0B3D2E').text('ZINO', 115, 38);
    doc.fontSize(9).fillColor('#C9A227').text('SEU CONTROLE FINANCEIRO', 115, 68);
    doc.fontSize(10).fillColor('#666').text('Extrato de Gastos', 115, 82);

    doc.moveDown(2);
    const dataHoje = new Date().toLocaleDateString('pt-BR');
    const horaHoje = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    doc.fontSize(9).fillColor('#888').text(`Gerado em: ${dataHoje} as ${horaHoje}`, { align: 'right' });
    doc.moveDown(0.5);
    doc.moveTo(40, doc.y).lineTo(doc.page.width - 40, doc.y).strokeColor('#0B3D2E').lineWidth(1.5).stroke();
    doc.moveDown();

    // CABEÇALHO TABELA - SIMPLES
    doc.fontSize(10).fillColor('#0B3D2E');
    let y = doc.y;
    doc.text('DATA', 45, y, { width: 80 });
    doc.text('HORA', 125, y, { width: 60 });
    doc.text('DESCRICAO', 185, y, { width: 200 });
    doc.text('VALOR', 410, y, { width: 100, align: 'right' });
    doc.moveDown(0.5);
    doc.moveTo(40, doc.y).lineTo(doc.page.width - 40, doc.y).strokeColor('#C9A227').stroke();
    doc.moveDown(0.5);

    // LINHAS - SIMPLES
    let total = 0;
    gastos.forEach((g, i) => {
      total += g.valor;
      const desc = g.descricao && g.descricao !== 'Gasto' ? g.descricao : 'Nao especificado';
      const data = g.data || '-';
      const hora = g.hora || '-';
      if (i % 2 === 0) {
        doc.rect(40, doc.y - 2, doc.page.width - 80, 16).fillColor('#F0F7F2').fill();
      }
      doc.fillColor('#000').fontSize(10);
      let yy = doc.y;
      doc.text(data, 45, yy, { width: 80 });
      doc.text(hora, 125, yy, { width: 60 });
      doc.text(desc, 185, yy, { width: 200 });
      doc.text(`R$ ${g.valor.toFixed(2).replace('.', ',')}`, 410, yy, { width: 100, align: 'right' });
      doc.moveDown(0.6);
    });

    doc.moveDown();
    doc.moveTo(40, doc.y).lineTo(doc.page.width - 40, doc.y).strokeColor('#0B3D2E').lineWidth(1.5).stroke();
    doc.moveDown();
    doc.fontSize(16).fillColor('#0B3D2E').text(`TOTAL: R$ ${total.toFixed(2).replace('.', ',')}`, { align: 'right' });
    doc.moveDown(2);
    doc.fontSize(8).fillColor('#999').text('Obrigado por usar ZINO - Seu controle de gastos automatico', { align: 'center' });
    doc.fontSize(8).fillColor('#999').text('Este extrato e apenas para controle pessoal.', { align: 'center' });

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

    // --- BOAS VINDAS ZINO ---
    if (['oi', 'ola', 'olá', 'bom dia', 'boa tarde', 'boa noite', 'opa', 'eai', 'e aí', 'hello', 'hi'].includes(texto)) {
      await sock.sendMessage(remoteJid, { text: `🦉 *Bem-vindo ao ZINO, seu controle de gastos automático!* 💰\n\nSou o Zino, sua corujinha financeira! Anoto seus gastos e organizo tudo pra você.\n\nÉ só mandar por exemplo: *50,00 mercado*\n\nDigite *Comandos* para ver tudo o que eu faço!` });
      return;
    }

    // --- COMANDOS ---
    if (texto === 'comandos' || texto === 'comando' || texto === 'ajuda' || texto === 'menu') {
      await sock.sendMessage(remoteJid, { text: `🦉 *ZINO - O que eu faço:*\n\n📝 *Anotar gasto*\nMande: *50,00 mercado*\nOu: *100,00* (sem descrição vai como Não especificado)\n\n📊 *Extrato* - Gera um extrato dos seus gastos\n📄 *PDF* - Gera o extrato em PDF estilo banco\n💵 *Saldo* - Valor total do mês\n🧹 *Zerar* - Zera todo o saldo e começa do zero\n🔄 *Resetar* - Mesmo que Zerar\n\nExemplo: *20,00 farmacia*` });
      return;
    }

    // --- SALDO ---
    if (texto === 'saldo') {
      let total = gastos.reduce((s, g) => s + g.valor, 0);
      await sock.sendMessage(remoteJid, { text: `🦉 *ZINO - Saldo*\n\nSeu total até agora: *R$ ${total.toFixed(2).replace('.', ',')}*\n\n${gastos.length} lançamentos registrados.\nDigite *Extrato* para ver detalhes!` });
      return;
    }

    // --- RESETAR ---
    if (texto === 'resetar' || texto === 'zerar' || texto === 'limpar') {
      gastosPorChat[idConversa] = [];
      salvarGastos();
      await sock.sendMessage(remoteJid, { text: '🧹 *ZINO Zerado!* Começando do zero agora!\nSaldo: R$ 0,00' });
      return;
    }

    // --- PDF ---
    if (texto === 'pdf') {
      if (gastos.length === 0) {
        await sock.sendMessage(remoteJid, { text: 'Nenhum gasto aqui ainda! Mande *50,00 mercado* para começar.' });
        return;
      }
      await sock.sendMessage(remoteJid, { text: 'Gerando seu extrato ZINO... 📄🦉' });
      const caminho = await gerarPDF(idConversa, gastos);
      await sock.sendMessage(remoteJid, { document: fs.readFileSync(caminho), mimetype: 'application/pdf', fileName: 'extrato-zino.pdf' });
      fs.unlinkSync(caminho);
      return;
    }

    // --- EXTRATO ---
    if (texto === 'extrato') {
      if (gastos.length === 0) {
        await sock.sendMessage(remoteJid, { text: 'Nenhum gasto aqui ainda!' });
        return;
      }
      let total = gastos.reduce((s, g) => s + g.valor, 0);
      let lista = gastos.map(g => {
        const desc = g.descricao && g.descricao !== 'Gasto' ? g.descricao : 'Não especificado';
        const d = g.data ? ` - ${g.data}` : '';
        const h = g.hora ? ` ${g.hora}` : '';
        return `${desc}: R$ ${g.valor.toFixed(2).replace('.', ',')}${d}${h}`;
      }).join('\n');
      await sock.sendMessage(remoteJid, { text: `🦉 *ZINO - Extrato*\n\n${lista}\n\n*Total: R$ ${total.toFixed(2).replace('.', ',')}*\n\nDigite *PDF* para receber em arquivo estilo banco!` });
      return;
    }

    // --- ANOTAR GASTO ---
    let match = textoOriginal.match(/(-?)\$?\s?(\d+[.,]?\d*)/);
    if (match) {
      let valor = parseFloat(match[2].replace(',', '.'));
      if (match[1] === '-') valor = -valor;
      let descricao = textoOriginal.replace(match[0], '').trim() || 'Não especificado';
      const agora = new Date();
      const data = agora.toLocaleDateString('pt-BR');
      const hora = agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      gastos.push({ valor, descricao, data, hora });
      salvarGastos();
      let total = gastos.reduce((s, g) => s + g.valor, 0);
      await sock.sendMessage(remoteJid, { text: `✅ *ZINO* Anotado: ${descricao} - R$ ${valor.toFixed(2).replace('.', ',')}\n*Total aqui: R$ ${total.toFixed(2).replace('.', ',')}*` });
    }
  });
}
startBot();

app.get('/', (req, res) => {
  if (qrCodeAtual) res.send(`<h2>Escaneie o QR:</h2><img src="${qrCodeAtual}" style="width:300px"><script>setTimeout(()=>location.reload(), 8000)</script>`);
  else res.send(`<h2>${statusBot}</h2><script>setTimeout(()=>location.reload(), 5000)</script>`);
});
app.listen(3000, () => console.log('Rodando'));

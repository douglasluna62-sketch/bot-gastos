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

// --- PDF ESTILO BANCO KASHO ---
function gerarPDF(idConversa, gastos) {
  return new Promise((resolve) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const caminho = `extrato-${Date.now()}.pdf`;
    const stream = fs.createWriteStream(caminho);
    doc.pipe(stream);

    // MARGEM VERDE + DOURADO - dupla borda
    doc.rect(15, 15, doc.page.width - 30, doc.page.height - 30).strokeColor('#0A8A4A').lineWidth(3).stroke();
    doc.rect(20, 20, doc.page.width - 40, doc.page.height - 40).strokeColor('#C9A227').lineWidth(1).stroke();

    // LOGO NO CANTINHO - estilo banco
    if (fs.existsSync('logo.png')) {
      try { doc.image('logo.png', 45, 35, { width: 55, height: 55 }); } catch(e) {}
    }

    // CABEÇALHO KASHO
    doc.fontSize(28).fillColor('#0A8A4A').text('KASHO', 115, 40);
    doc.fontSize(9).fillColor('#C9A227').text('SEU CONTROLE FINANCEIRO', 115, 68);
    doc.fontSize(10).fillColor('#666').text('Extrato de Gastos', 115, 82);

    doc.moveDown(2);
    const dataHoje = new Date().toLocaleDateString('pt-BR');
    doc.fontSize(9).fillColor('#888').text(`Gerado em: ${dataHoje}  |  www.kasho.com.br`, { align: 'right' });
    doc.moveDown(0.5);
    doc.moveTo(40, doc.y).lineTo(doc.page.width - 40, doc.y).strokeColor('#0A8A4A').lineWidth(1.5).stroke();
    doc.moveDown();

    // CABEÇALHO TABELA
    doc.fontSize(10).fillColor('#0A8A4A');
    let y = doc.y;
    doc.text('DATA', 45, y, { width: 80 });
    doc.text('HORA', 125, y, { width: 60 });
    doc.text('DESCRICAO', 185, y, { width: 200 });
    doc.text('VALOR', 430, y, { width: 100, align: 'right' });
    doc.moveDown(0.5);
    doc.moveTo(40, doc.y).lineTo(doc.page.width - 40, doc.y).strokeColor('#C9A227').stroke();
    doc.moveDown(0.5);

    // LINHAS
    let total = 0;
    gastos.forEach((g, i) => {
      total += g.valor;
      const desc = g.descricao && g.descricao !== 'Gasto' ? g.descricao : 'Nao especificado';
      const data = g.data || '-';
      const hora = g.hora || '-';
      // fundo zebrado
      if (i % 2 === 0) {
        doc.rect(40, doc.y - 2, doc.page.width - 80, 16).fillColor('#F2F9F4').fill();
      }
      doc.fillColor('#000').fontSize(10);
      let yy = doc.y;
      doc.text(data, 45, yy, { width: 80 });
      doc.text(hora, 125, yy, { width: 60 });
      doc.text(desc, 185, yy, { width: 200 });
      doc.fillColor(g.valor < 0 ? '#0A8A4A' : '#000');
      doc.text(`R$ ${g.valor.toFixed(2).replace('.', ',')}`, 430, yy, { width: 100, align: 'right' });
      doc.moveDown(0.6);
    });

    doc.moveDown();
    doc.moveTo(40, doc.y).lineTo(doc.page.width - 40, doc.y).strokeColor('#0A8A4A').lineWidth(1.5).stroke();
    doc.moveDown();
    doc.fontSize(16).fillColor('#0A8A4A').text(`TOTAL: R$ ${total.toFixed(2).replace('.', ',')}`, { align: 'right' });
    doc.moveDown(2);
    doc.fontSize(8).fillColor('#999').text('Obrigado por usar KASHO - Seu controle de gastos automatico', { align: 'center' });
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

    // --- BOAS VINDAS KASHO ---
    if (['oi', 'ola', 'olá', 'bom dia', 'boa tarde', 'boa noite', 'opa', 'eai', 'e aí', 'hello', 'hi'].includes(texto)) {
      await sock.sendMessage(remoteJid, { text: `👋 *Bem-vindo a KASHO, seu controle de gastos automático!* 💰\n\nAqui você anota seus gastos e eu organizo tudo pra você.\n\nÉ só mandar por exemplo: *50,00 mercado*\n\nDigite *Comandos* para ver tudo o que eu faço!` });
      return;
    }

    // --- COMANDOS ---
    if (texto === 'comandos' || texto === 'comando' || texto === 'ajuda' || texto === 'menu') {
      await sock.sendMessage(remoteJid, { text: `💰 *KASHO - O que eu faço:*\n\n📝 *Anotar gasto*\nMande: *50,00 mercado*\nOu: *100,00* (sem descrição vai como Não especificado)\n\n📊 *Extrato* - Gera um extrato dos seus gastos\n📄 *PDF* - Gera o extrato em PDF estilo banco\n💵 *Saldo* - Valor total do mês\n🧹 *Zerar* - Zera todo o saldo e começa do zero\n🔄 *Resetar* - Mesmo que Zerar\n\nExemplo: *20,00 farmacia*\n\nQualquer dúvida, digite *Comandos*!` });
      return;
    }

    // --- SALDO ---
    if (texto === 'saldo') {
      let total = gastos.reduce((s, g) => s + g.valor, 0);
      await sock.sendMessage(remoteJid, { text: `💰 *KASHO - Saldo*\n\nSeu total até agora: *R$ ${total.toFixed(2).replace('.', ',')}*\n\n${gastos.length} lançamentos registrados.\nDigite *Extrato* para ver detalhes!` });
      return;
    }

    // --- RESETAR ---
    if (texto === 'resetar' || texto === 'zerar' || texto === 'limpar') {
      gastosPorChat[idConversa] = [];
      salvarGastos();
      await sock.sendMessage(remoteJid, { text: '🧹 *KASHO Zerado!* Começando do zero agora!\nSaldo: R$ 0,00' });
      return;
    }

    // --- PDF ---
    if (texto === 'pdf') {
      if (gastos.length === 0) {
        await sock.sendMessage(remoteJid, { text: 'Nenhum gasto aqui ainda! Mande *50,00 mercado* para começar.' });
        return;
      }
      await sock.sendMessage(remoteJid, { text: 'Gerando seu extrato KASHO... 📄' });
      const caminho = await gerarPDF(idConversa, gastos);
      await sock.sendMessage(remoteJid, { document: fs.readFileSync(caminho), mimetype: 'application/pdf', fileName: 'extrato-kasho.pdf' });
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
      await sock.sendMessage(remoteJid, { text: `💰 *KASHO - Extrato*\n\n${lista}\n\n*Total: R$ ${total.toFixed(2).replace('.', ',')}*\n\nDigite *PDF* para receber em arquivo estilo banco!` });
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
      await sock.sendMessage(remoteJid, { text: `✅ *KASHO* Anotado: ${descricao} - R$ ${valor.toFixed(2).replace('.', ',')}\n*Total aqui: R$ ${total.toFixed(2).replace('.', ',')}*` });
    }
  });
}
startBot();

app.get('/', (req, res) => {
  if (qrCodeAtual) res.send(`<h2>Escaneie o QR:</h2><img src="${qrCodeAtual}" style="width:300px"><script>setTimeout(()=>location.reload(), 8000)</script>`);
  else res.send(`<h2>${statusBot}</h2><script>setTimeout(()=>location.reload(), 5000)</script>`);
});
app.listen(3000, () => console.log('Rodando'));

const puppeteer = require('puppeteer');
const client = new Client({
    authStrategy: new LocalAuth(),
    puppeteer: {
        headless: true,
        executablePath: puppeteer.executablePath(),
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
    }
});
let gastos = [];
let total = 0;
client.on('qr', (qr) => { console.log('QR_CODE:' + qr); });
client.on('ready', () => console.log('Bot pronto! ✅'));
client.on('message', async (msg) => {
  let texto = msg.body.trim();
  if (texto.startsWith('+')) {
    let partes = texto.substring(1).trim().split(' ');
    let valor = parseFloat(partes[0].replace(',', '.'));
    let descricao = partes.slice(1).join(' ') || 'gasto';
    if (!isNaN(valor)) {
      gastos.push({ valor, descricao });
      total += valor;
      msg.reply(`Anotado ✅ ${descricao} - R$ ${valor.toFixed(2)}\n💰 Total: R$ ${total.toFixed(2)}`);
    }
    return;
  }
  if (texto === '/total') {
    if (gastos.length === 0) return msg.reply('Nenhum gasto ainda! 😊');
    let lista = gastos.map(g => `- ${g.descricao}: R$ ${g.valor.toFixed(2)}`).join('\n');
    msg.reply(`🧾 *TOTAL*\n\n${lista}\n\n💰 *TOTAL: R$ ${total.toFixed(2)}*`);
    return;
  }
  if (texto === '/zerar') { gastos = []; total = 0; msg.reply('Zerado! ✅'); return; }
  if (texto === '/ajuda') { msg.reply(`🤖 *BOT GASTOS*\n\nPara adicionar: + 50 mercado\nPara ver total: /total\nPara zerar: /zerar`); }
});
client.initialize();

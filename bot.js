const { Client, LocalAuth } = require('whatsapp-web.js');
const puppeteer = require('puppeteer');
const qrcode = require('qrcode-terminal');
const fs = require('fs');

let gastos = [];
try {
    if (fs.existsSync('gastos.json')) {
        gastos = JSON.parse(fs.readFileSync('gastos.json'));
    }
} catch (e) { gastos = []; }

function salvar() {
    fs.writeFileSync('gastos.json', JSON.stringify(gastos));
}

const client = new Client({
    authStrategy: new LocalAuth(),
    puppeteer: {
        headless: true,
        executablePath: puppeteer.executablePath(),
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--no-zygote', '--single-process']
    }
});

client.on('qr', (qr) => {
    console.log('QR_CODE:' + qr);
    qrcode.generate(qr, { small: true });
});

client.on('ready', () => {
    console.log('BOT PRONTO! Pode mandar mensagem!');
});

client.on('message', async msg => {
    const texto = msg.body.trim();
    const textoLower = texto.toLowerCase();

    if (textoLower === 'saldo' || textoLower === 'total') {
        let total = gastos.reduce((s, g) => s + g.valor, 0);
        let resposta = `💰 *Seu Saldo de Gastos*\n\nTotal: R$ ${total.toFixed(2)}\n\n`;
        gastos.forEach(g => {
            resposta += `• ${g.desc} - R$ ${g.valor.toFixed(2)}\n`;
        });
        msg.reply(resposta);
        return;
    }

    if (textoLower === 'limpar') {
        gastos = [];
        salvar();
        msg.reply('✅ Gastos limpos!');
        return;
    }

    let match = texto.match(/^(.+?)\s+(\d+([.,]\d+)?)$/);
    if (match) {
        let desc = match[1];
        let valor = parseFloat(match[2].replace(',', '.'));
        gastos.push({ desc, valor });
        salvar();
        msg.reply(`✅ Anotado! ${desc} - R$ ${valor.toFixed(2)}`);
        return;
    }

    if (textoLower === 'ajuda' || textoLower === 'oi' || textoLower === 'menu') {
        msg.reply(`🤖 *Bot de Gastos*\n\nPra anotar: mande assim:\n*Ex: mercado 50*\n\nPra ver total: mande *saldo*\nPra limpar: mande *limpar*`);
    }
});

client.initialize();

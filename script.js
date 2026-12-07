// ======================= CONFIGURAÇÃO =======================
// Cole aqui a URL do App da Web (a mesma do EA, termina em /exec)
const URL_PLANILHA = 'https://script.google.com/macros/s/AKfycbx99-xjImJGoPIuwlPOJTiiM9JsS2hhfYXWM1MsH7ZNgoLAdjKuQH3fo7v22kOq_52t/exec';
const INTERVALO_MS = 10000;   // atualização automática (10 s)
const MAX_LOG = 60;           // linhas mantidas no terminal
// ============================================================

const tabela = document.getElementById('sinais-tabela');
const terminal = document.getElementById('terminal-log');
let ultimaLinha = 0;
let primeiraCarga = true;
let ultimosDados = [];

// Repassa os sinais lidos da planilha para o Console de Trade (iframe da aba 3),
// que desenha as entradas e fechamentos do EA no gráfico dele.
function enviarSinaisConsole() {
  const frame = document.getElementById('console-frame');
  if (frame && frame.contentWindow) frame.contentWindow.postMessage({ tipo: 'sinais-ea', dados: ultimosDados }, '*');
}
window.addEventListener('message', e => {
  const frame = document.getElementById('console-frame');
  if (frame && e.source === frame.contentWindow && e.data && e.data.tipo === 'console-pronto') enviarSinaisConsole();
});

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

function num(v, casas = 2) {
  const n = Number(String(v).replace(',', '.'));
  return (v === '' || v === null || isNaN(n)) ? '—' : n.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
}

function preco(v) {
  const n = Number(String(v).replace(',', '.'));
  if (v === '' || isNaN(n)) return '—';
  return n === 0 ? '—' : n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 5 });
}

// Lê o resultado em dinheiro do Status ("... | USD +0.73")
function resultado(status) {
  const m = String(status).match(/USD\s*([+-]?\d+(?:[.,]\d+)?)/i);
  return m ? parseFloat(m[1].replace(',', '.')) : null;
}

function classeAcao(acao) {
  const a = String(acao).toUpperCase();
  if (a === 'COMPRA') return 'acao-compra';
  if (a === 'VENDA') return 'acao-venda';
  if (a === 'FECHAMENTO') return 'acao-fecha';
  return '';
}

function linhaTabela(r) {
  const acao = String(r['Acao'] ?? '');
  let cls = '';
  if (acao.toUpperCase() === 'FECHAMENTO') {
    const res = resultado(r['Status']);
    cls = res === null ? '' : (res >= 0 ? 'res-pos' : 'res-neg');
  }
  return `<tr class="${cls}">
    <td>${esc(r['Horario'])}</td>
    <td>${esc(r['Ativo'])}</td>
    <td><span class="badge ${classeAcao(acao)}">${esc(acao)}</span></td>
    <td>${esc(r['Origem'])}</td>
    <td>${preco(r['Preco'])}</td>
    <td>${preco(r['TP'])}</td>
    <td>${preco(r['SL'])}</td>
    <td class="status">${esc(r['Status'])}</td>
    <td>${num(r['Capital Inicial'])}</td>
  </tr>`;
}

function logar(texto, cls = '') {
  const p = document.createElement('p');
  p.className = 'log-item ' + cls;
  const h = new Date().toLocaleTimeString('pt-BR');
  p.textContent = `[${h}] ${texto}`;
  terminal.appendChild(p);
  while (terminal.children.length > MAX_LOG) terminal.removeChild(terminal.firstChild);
  terminal.scrollTop = terminal.scrollHeight;
}

function textoLog(r) {
  const acao = String(r['Acao'] ?? '').toUpperCase();
  const base = `${r['Ativo']} ${acao} @ ${preco(r['Preco'])}`;
  if (acao === 'FECHAMENTO') {
    const res = resultado(r['Status']);
    return `${base} | ${r['Status']}`;
  }
  return `${base} | ${r['Status'] ?? ''}`;
}

async function atualizar() {
  if (URL_PLANILHA.indexOf('http') !== 0) {
    tabela.innerHTML = '<tr><td colspan="9" class="loading">Configure a URL_PLANILHA no arquivo script.js.</td></tr>';
    return;
  }
  try {
    const resp = await fetch(URL_PLANILHA, { cache: 'no-store' });
    const dados = await resp.json();
    if (!Array.isArray(dados)) throw new Error(dados && dados.erro ? dados.erro : 'resposta inválida');
    ultimosDados = dados;
    enviarSinaisConsole();

    if (dados.length === 0) {
      tabela.innerHTML = '<tr><td colspan="9" class="loading">Aguardando novos sinais da conta demo...</td></tr>';
      return;
    }

    // mais recentes primeiro
    const ordenado = dados.slice().sort((a, b) => (b._linhaPlanilha || 0) - (a._linhaPlanilha || 0));
    tabela.innerHTML = ordenado.map(linhaTabela).join('');

    // log: só linhas novas (na primeira carga, mostra as 5 últimas)
    const novas = dados.filter(r => (r._linhaPlanilha || 0) > ultimaLinha)
                       .sort((a, b) => a._linhaPlanilha - b._linhaPlanilha);
    const paraLog = primeiraCarga ? novas.slice(-5) : novas;
    paraLog.forEach(r => {
      const res = String(r['Acao']).toUpperCase() === 'FECHAMENTO' ? resultado(r['Status']) : null;
      logar(textoLog(r), res === null ? '' : (res >= 0 ? 'log-pos' : 'log-neg'));
    });
    ultimaLinha = Math.max(ultimaLinha, ...dados.map(r => r._linhaPlanilha || 0));
    if (primeiraCarga) { logar('Painel sincronizado com a planilha.'); primeiraCarga = false; }
  } catch (e) {
    logar('Falha ao ler a planilha: ' + e.message, 'log-neg');
  }
}

atualizar();
setInterval(atualizar, INTERVALO_MS);


// ======================= CARTÃO DE STATUS DA CONTA =======================
const cartoes = document.getElementById('status-cards');
const infoStatus = document.getElementById('status-info');
const LIMITE_SEM_SINAL_MS = 12 * 60 * 1000; // EA envia a cada 5 min; 12 min sem mudar = sem sinal de vida
let ultimoCarimbo = null;
let carimboMudouEm = Date.now();

function sinal(n) { return n > 0 ? 'pos' : (n < 0 ? 'neg' : ''); }
function sgn(n, c = 2) { const v = Number(n); return (v > 0 ? '+' : '') + num(v, c); }

function cartao(rotulo, valor, sub = '', cls = '') {
  return `<div class="card"><div class="rot">${esc(rotulo)}</div><div class="val ${cls}">${valor}</div>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}</div>`;
}

async function atualizarStatus() {
  if (URL_PLANILHA.indexOf('http') !== 0) return;
  try {
    const url = URL_PLANILHA + (URL_PLANILHA.includes('?') ? '&' : '?') + 'tipo=status';
    const s = await (await fetch(url, { cache: 'no-store' })).json();
    if (!s || !s['Saldo'] && s['Saldo'] !== 0) return;

    const flut = Number(s['Flutuante']), res = Number(s['Resultado (saldo - capital)']);
    const nivel = Number(s['Nivel de margem %']);
    cartoes.innerHTML =
      cartao('Saldo', num(s['Saldo'])) +
      cartao('Equity', num(s['Equity'])) +
      cartao('Flutuante', sgn(flut), '', sinal(flut)) +
      cartao('Resultado', sgn(res), 'desde o capital inicial ' + num(s['Capital inicial']), sinal(res)) +
      cartao('Cestas abertas', esc(s['Cestas abertas']), esc(s['Ordens abertas']) + ' ordens') +
      cartao('Hedges ativos', esc(s['Hedges ativos'])) +
      cartao('Margem livre', num(s['Margem livre']), nivel > 0 ? 'nível ' + num(nivel, 0) + '%' : 'sem posições') +
      cartao('Ativo', esc(s['Ativo']), esc(s['Tempo grafico']) + ' | spread ' + num(s['Spread (pts)'], 0) + ' pts');

    // sem relógio compartilhado entre o servidor da corretora e o navegador:
    // considera "sem sinal" quando o carimbo do EA para de mudar
    const carimbo = s['Atualizado em'];
    if (carimbo !== ultimoCarimbo) { ultimoCarimbo = carimbo; carimboMudouEm = Date.now(); }
    const parado = (Date.now() - carimboMudouEm) > LIMITE_SEM_SINAL_MS;
    infoStatus.innerHTML = (parado ? '<span class="off">● EA sem sinal de vida</span>' : '<span class="on">● EA online</span>') +
      ' · última atualização do EA: ' + esc(carimbo) + (s['Versao do EA'] ? ' · v' + esc(s['Versao do EA']) : '');
  } catch (e) {
    infoStatus.innerHTML = '<span class="off">● Falha ao ler o status</span>';
  }
}

atualizarStatus();
setInterval(atualizarStatus, INTERVALO_MS);

// Controle de clientes e cobranças (área do dono): quem pegou, quanto, quando vence,
// quem está em atraso e a mensagem de cobrança pronta no WhatsApp do cliente.
// Os dados ficam no Supabase (tabela "emprestimos"); só o dono logado vê.
(() => {
const MSG = Object.assign({
  lembrete: 'Olá, {nome}! Passando para lembrar que o seu pagamento de {valor} vence {quando}. Qualquer dúvida, é só me chamar. {empresa}',
  atraso: 'Olá, {nome}. O pagamento de {valor}, com vencimento em {vencimento}, ainda não aparece aqui. Consegue me dizer quando vai pagar? Se já pagou, desconsidere e me mande o comprovante, por favor. {empresa}'
}, C.mensagens || {});
const HORA_PADRAO = C.horaVencimento || '18:00';   // hora do vencimento quando o dono não muda
const ESPERA_MIN = 60;                               // a cobrança fica pronta 1 hora depois de vencer

let lista = [], filtro = 'Todos', editando = null, relogio = null, pendentesAntes = -1;

// ---------- Datas ----------
const inicioDia = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const diasEntre = (a, b) => Math.round((inicioDia(b) - inicioDia(a)) / 864e5);
const dataBR = d => new Date(d).toLocaleDateString('pt-BR');
const horaBR = d => new Date(d).toLocaleTimeString('pt-BR', {hour: '2-digit', minute: '2-digit'});
const paraInput = d => { const z = new Date(d.getTime() - d.getTimezoneOffset() * 6e4); return z.toISOString().slice(0, 16); };
const hojeInput = () => paraInput(new Date()).slice(0, 10);

// ---------- Situação de cada empréstimo ----------
const falta = e => Math.max(Number(e.total) - Number(e.pago), 0);
function situacao(e, agora = new Date()){
  if (e.quitado_em || falta(e) <= 0) return {k: 'pago', txt: 'Pago'};
  const v = new Date(e.vencimento);
  if (agora > v) { const d = diasEntre(v, agora); return {k: 'atraso', txt: d < 1 ? 'Venceu hoje' : `Atrasado ${d} ${d === 1 ? 'dia' : 'dias'}`}; }
  const d = diasEntre(agora, v);
  if (d === 0) return {k: 'hoje', txt: 'Vence hoje às ' + horaBR(v)};
  if (d === 1) return {k: 'dia', txt: 'Vence amanhã', amanha: true};
  return {k: 'dia', txt: `Em dia · vence em ${d} dias`};
}
const cobradoHoje = e => e.ultima_cobranca && new Date(e.ultima_cobranca) >= inicioDia(new Date());
// Pronto para mandar: atraso há 1 hora ou mais (uma mensagem por dia, no máximo) ou lembrete no dia/véspera
function tipoEnvio(e){
  const s = situacao(e), agora = new Date();
  if (cobradoHoje(e)) return null;
  if (s.k === 'atraso' && agora - new Date(e.vencimento) >= ESPERA_MIN * 6e4) return 'atraso';
  if (s.k === 'hoje' || s.amanha) return 'lembrete';
  return null;
}
function mensagem(e, tipo){
  const v = new Date(e.vencimento), d = diasEntre(new Date(), v);
  const quando = d === 0 ? 'hoje, às ' + horaBR(v) : d === 1 ? 'amanhã, ' + dataBR(v) : 'em ' + dataBR(v);
  const trocas = {nome: e.nome.trim().split(/\s+/)[0], valor: brl(falta(e)), vencimento: dataBR(v), quando, empresa: C.nome};
  return MSG[tipo].replace(/\{(\w+)\}/g, (m, k) => trocas[k] ?? m);
}
const linkZap = (e, tipo) => zapUrl('55' + so(e.telefone), mensagem(e, tipo));

// ---------- Login (o mesmo da loja) ----------
const msgLogin = t => { $('cbLoginMsg').textContent = t; $('cbLoginMsg').style.display = t ? 'block' : 'none'; };
window.abrirCobranca = async () => {
  if (!window.CF) return;
  await CF.esperar();
  if (await CF.ehDono()) return entrar();
  $('cbLogin').hidden = false; $('cbPainel').hidden = true;
};
window.pararCobranca = () => { clearInterval(relogio); relogio = null; };
$('cbEntrar').addEventListener('click', async () => {
  msgLogin('');
  const u = $('cbUser').value.trim(), s = $('cbSenha').value;
  if (!u || !s) return msgLogin('Preencha o usuário e a senha.');
  $('cbEntrar').disabled = true; $('cbEntrar').textContent = 'Entrando...';
  const erro = await CF.entrar(u, s);
  $('cbEntrar').disabled = false; $('cbEntrar').textContent = 'Entrar';
  if (erro) return msgLogin(erro);
  $('cbSenha').value = ''; entrar();
});
$('cbSenha').addEventListener('keydown', e => { if (e.key === 'Enter') $('cbEntrar').click(); });
$('cbSair').addEventListener('click', async () => { await CF.sair(); window.pararCobranca(); $('cbLogin').hidden = false; $('cbPainel').hidden = true; });
function entrar(){
  $('cbLogin').hidden = true; $('cbPainel').hidden = false;
  limparForm(); carregar();
  window.pararCobranca();
  relogio = setInterval(desenhar, 60000);   // a cada minuto confere quem passou a precisar de cobrança
}

// ---------- Banco ----------
async function carregar(){
  $('cbLista').innerHTML = '<p class="hint">Carregando...</p>';
  const {data, error} = await CF.sb().from('emprestimos').select('*').order('vencimento', {ascending: true});
  if (error) { $('cbLista').innerHTML = `<p class="msg" style="display:block">Erro ao carregar: ${esc(error.message)}</p>`; return; }
  lista = data; desenhar();
}
async function mudar(id, dados){
  const {error} = await CF.sb().from('emprestimos').update(dados).eq('id', id);
  if (error) { alert('Não foi possível salvar: ' + error.message); return false; }
  Object.assign(lista.find(x => x.id === id), dados); desenhar(); return true;
}

// ---------- Tela ----------
const ORDEM = {atraso: 0, hoje: 1, dia: 2, pago: 3};
function desenhar(){
  const agora = new Date(), abertos = lista.filter(e => situacao(e).k !== 'pago');
  const atrasados = abertos.filter(e => situacao(e).k === 'atraso');
  const mes = agora.getMonth(), ano = agora.getFullYear();
  const recebidoMes = lista.flatMap(e => e.pagamentos || []).filter(p => { const d = new Date(p.data); return d.getMonth() === mes && d.getFullYear() === ano; }).reduce((s, p) => s + Number(p.valor), 0);
  const soma = arr => arr.reduce((s, e) => s + falta(e), 0);
  $('cbNums').innerHTML = [
    ['A receber', brl(soma(abertos)), `${abertos.length} ${abertos.length === 1 ? 'cliente' : 'clientes'}`],
    ['Em atraso', brl(soma(atrasados)), `${atrasados.length} ${atrasados.length === 1 ? 'cliente' : 'clientes'}`, atrasados.length ? 'ruim' : ''],
    ['Vencem hoje', String(abertos.filter(e => situacao(e).k === 'hoje').length), 'clientes'],
    ['Recebido no mês', brl(recebidoMes), agora.toLocaleDateString('pt-BR', {month: 'long'})]
  ].map(([t, v, s, c]) => `<div class="cb-num ${c || ''}"><small>${t}</small><b>${v}</b><span>${s}</span></div>`).join('');

  // Fila de mensagens prontas
  const fila = lista.map(e => ({e, tipo: tipoEnvio(e)})).filter(x => x.tipo).sort((a, b) => (a.tipo === 'atraso' ? 0 : 1) - (b.tipo === 'atraso' ? 0 : 1));
  $('cbFila').innerHTML = `<h2>🔔 Mensagens para enviar agora ${fila.length ? `<span class="tag">${fila.length}</span>` : ''}</h2>` + (fila.length
    ? `<p class="hint">Cobrança: 1 hora depois de vencer, no máximo 1 por dia. Lembrete: na véspera e no dia. Toque em "Enviar" para abrir o WhatsApp do cliente com a mensagem pronta.</p>` +
      fila.map(({e, tipo}) => `<div class="cb-envio ${tipo}">
        <div><b>${esc(e.nome)}</b><small>${tipo === 'atraso' ? '⚠️ Cobrança · ' + situacao(e).txt : '⏰ Lembrete · ' + situacao(e).txt} · ${brl(falta(e))}</small></div>
        <a class="btn btn-sm" href="${esc(linkZap(e, tipo))}" target="_blank" rel="noopener" data-enviou="${e.id}">Enviar</a>
      </div>`).join('') +
      (('Notification' in window) && Notification.permission === 'default' ? '<button type="button" class="lnk" id="cbAvisar">Avisar neste aparelho quando surgir cobrança nova</button>' : '')
    : '<p class="hint" style="margin:0">Nenhuma mensagem pendente agora. ✔</p>');
  if ($('cbAvisar')) $('cbAvisar').onclick = () => Notification.requestPermission().then(desenhar);
  if (pendentesAntes >= 0 && fila.length > pendentesAntes && ('Notification' in window) && Notification.permission === 'granted') {
    try { new Notification(C.nome + ': cobrança para enviar', {body: fila.map(x => x.e.nome).slice(0, 3).join(', ')}); } catch (_) {}
  }
  pendentesAntes = fila.length;

  // Filtros e lista
  const cont = {Todos: lista.length, Atrasados: atrasados.length, 'Vencem hoje': abertos.filter(e => situacao(e).k === 'hoje').length, 'Em dia': abertos.filter(e => situacao(e).k === 'dia').length, Pagos: lista.length - abertos.length};
  $('cbFiltros').innerHTML = Object.entries(cont).map(([f, n]) => `<button type="button" class="chip${f === filtro ? ' on' : ''}" data-f="${f}">${f} (${n})</button>`).join('');
  const busca = $('cbBusca').value.trim().toLowerCase();
  const pega = {Todos: () => true, Atrasados: s => s.k === 'atraso', 'Vencem hoje': s => s.k === 'hoje', 'Em dia': s => s.k === 'dia', Pagos: s => s.k === 'pago'}[filtro];
  const mostrar = lista.filter(e => pega(situacao(e)) && (!busca || e.nome.toLowerCase().includes(busca) || so(e.telefone).includes(so(busca) || '#')))
    .sort((a, b) => ORDEM[situacao(a).k] - ORDEM[situacao(b).k] || new Date(a.vencimento) - new Date(b.vencimento));
  $('cbLista').innerHTML = !lista.length ? '<p class="hint">Nenhum cliente ainda. Cadastre o primeiro empréstimo acima.</p>'
    : !mostrar.length ? '<p class="hint">Ninguém neste filtro.</p>'
    : mostrar.map(e => {
      const s = situacao(e), pagos = (e.pagamentos || []);
      return `<div class="cb-item ${s.k}">
        <div class="cb-topo"><b>${esc(e.nome)}</b><span class="cb-st">${s.txt}</span></div>
        <small>${fone(e.telefone)}${e.plano ? ' · ' + esc(e.plano) : ''} · ${pct(Number(e.taxa))} · pegou ${brl(Number(e.valor))} em ${dataBR(e.data_emprestimo + 'T12:00')}</small>
        <div class="cb-valores">
          <span>Vencimento<b>${dataBR(e.vencimento)} ${horaBR(e.vencimento)}</b></span>
          <span>Total<b>${brl(Number(e.total))}</b></span>
          <span>${s.k === 'pago' ? 'Quitado em' : 'Falta pagar'}<b>${s.k === 'pago' ? dataBR(e.quitado_em || e.criado) : brl(falta(e))}</b></span>
        </div>
        ${e.obs ? `<small>📝 ${esc(e.obs)}</small>` : ''}
        ${pagos.length ? `<details><summary>${pagos.length} ${pagos.length === 1 ? 'pagamento' : 'pagamentos'}</summary>${pagos.map(p => `<small>${dataBR(p.data)} · ${brl(Number(p.valor))}${p.tipo === 'juros' ? ' (juros, renovou)' : ''}</small>`).join('')}</details>` : ''}
        <div class="cb-acoes">
          ${s.k !== 'pago' ? `<a class="btn btn-sm" href="${esc(linkZap(e, s.k === 'atraso' ? 'atraso' : 'lembrete'))}" target="_blank" rel="noopener" data-enviou="${e.id}">${s.k === 'atraso' ? 'Cobrar no WhatsApp' : 'Lembrar no WhatsApp'}</a>
          <button type="button" class="lnk" data-pagou="${e.id}">Recebi pagamento</button>
          <button type="button" class="lnk" data-renovar="${e.id}">Renovar</button>` : ''}
          <button type="button" class="lnk" data-editar="${e.id}">Editar</button>
          <button type="button" class="lnk err" data-apagar="${e.id}">Excluir</button>
        </div>
      </div>`;
    }).join('');
}
$('cbFiltros').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (!b) return; filtro = b.dataset.f; desenhar(); });
$('cbBusca').addEventListener('input', desenhar);

// Enviou a mensagem: marca a data, para não cobrar de novo no mesmo dia
document.addEventListener('click', e => {
  const a = e.target.closest('[data-enviou]'); if (!a || $('cobranca').hidden) return;
  setTimeout(() => mudar(a.dataset.enviou, {ultima_cobranca: new Date().toISOString()}), 300);
});

$('cbLista').addEventListener('click', async ev => {
  const b = ev.target.closest('button'); if (!b) return;
  const id = b.dataset.pagou || b.dataset.renovar || b.dataset.editar || b.dataset.apagar; const e = lista.find(x => x.id === id); if (!e) return;
  if (b.dataset.editar) return editar(e);
  if (b.dataset.apagar) {
    if (!confirm(`Excluir ${e.nome} e o histórico de pagamentos? Não dá para desfazer.`)) return;
    const {error} = await CF.sb().from('emprestimos').delete().eq('id', id);
    if (error) return alert('Não foi possível excluir: ' + error.message);
    lista = lista.filter(x => x.id !== id); return desenhar();
  }
  if (b.dataset.pagou) {
    const r = prompt(`Quanto ${e.nome.split(' ')[0]} pagou? (falta ${brl(falta(e))})`, falta(e).toLocaleString('pt-BR', {minimumFractionDigits: 2}));
    if (r === null) return;
    const v = num(r); if (v <= 0) return alert('Valor inválido.');
    const pago = Math.round((Number(e.pago) + v) * 100) / 100;
    const dados = {pago, pagamentos: [...(e.pagamentos || []), {valor: v, data: new Date().toISOString(), tipo: 'pagamento'}]};
    if (pago >= Number(e.total)) dados.quitado_em = new Date().toISOString();
    return mudar(id, dados);
  }
  if (b.dataset.renovar) {
    const juros = Math.max(Number(e.total) - Number(e.valor), 0), dias = e.dias || 30;
    const novo = new Date(e.vencimento); novo.setDate(novo.getDate() + dias);
    if (!confirm(`${e.nome.split(' ')[0]} pagou os juros de ${brl(juros)} e vai renovar?\n\nO novo vencimento fica ${dataBR(novo)} e o total continua ${brl(Number(e.total))}.`)) return;
    return mudar(id, {pago: 0, vencimento: novo.toISOString(), ultima_cobranca: null,
      pagamentos: [...(e.pagamentos || []), {valor: juros, data: new Date().toISOString(), tipo: 'juros'}]});
  }
});

// ---------- Formulário ----------
const planoSel = () => (typeof planos !== 'undefined' ? planos : C.planos);
function preencherPlanos(){
  $('ePlano').innerHTML = planoSel().map((p, i) => `<option value="${i}">${esc(p.nome)} · ${pct(Number(p.taxa))} · ${p.dias} dias</option>`).join('') + '<option value="outro">Outro (digito a taxa e o prazo)</option>';
}
function vencimentoAuto(){
  const d = $('eData').value || hojeInput(), dias = parseInt($('eDias').value, 10) || 0;
  const v = new Date(d + 'T' + HORA_PADRAO); v.setDate(v.getDate() + dias);
  $('eVenc').value = paraInput(v);
}
function calcTotal(){
  const valor = num($('eValor').value), taxa = num($('eTaxa').value);
  const total = Math.round(valor * (100 + taxa)) / 100;
  $('cbTotal').innerHTML = valor ? `<div class="linha"><span>Valor emprestado</span><b>${brl(valor)}</b></div><div class="linha"><span>Juros (${pct(taxa)})</span><b>${brl(total - valor)}</b></div><div class="tot">Total a receber: ${brl(total)}</div>` : '<span class="hint">Digite o valor para ver o total.</span>';
  return {valor, taxa, total};
}
$('ePlano').addEventListener('change', () => {
  const p = planoSel()[$('ePlano').value];
  if (p) { $('eTaxa').value = String(p.taxa).replace('.', ','); $('eDias').value = p.dias; vencimentoAuto(); }
  calcTotal();
});
['eValor', 'eTaxa'].forEach(id => $(id).addEventListener('input', () => { if (id === 'eTaxa') $('ePlano').value = 'outro'; calcTotal(); }));
$('eDias').addEventListener('input', () => { $('eDias').value = so($('eDias').value).slice(0, 3); $('ePlano').value = 'outro'; vencimentoAuto(); });
$('eData').addEventListener('change', vencimentoAuto);
$('eTel').addEventListener('input', ev => { ev.target.value = fone(ev.target.value); });
$('eCpf').addEventListener('input', ev => { const d = so(ev.target.value).slice(0, 11); ev.target.value = d.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2'); });

const msgForm = (t, ok) => { $('cbMsg').textContent = t; $('cbMsg').style.display = t ? 'block' : 'none'; $('cbMsg').style.color = ok ? 'var(--brand)' : ''; };
function limparForm(){
  editando = null; preencherPlanos();
  ['eNome', 'eTel', 'eCpf', 'eValor', 'eObs'].forEach(id => { $(id).value = ''; $(id).closest('.field')?.classList.remove('invalid'); });
  $('ePlano').value = '0'; $('eData').value = hojeInput();
  const p = planoSel()[0]; $('eTaxa').value = p ? String(p.taxa).replace('.', ',') : ''; $('eDias').value = p ? p.dias : 30;
  vencimentoAuto(); calcTotal(); msgForm('');
  $('cbFormTit').textContent = 'Novo empréstimo'; $('cbSalvar').textContent = 'Salvar empréstimo'; $('cbCancelar').hidden = true;
}
function editar(e){
  limparForm(); editando = e;
  $('eNome').value = e.nome; $('eTel').value = fone(e.telefone); $('eCpf').value = e.cpf || '';
  $('eValor').value = Number(e.valor).toLocaleString('pt-BR', {minimumFractionDigits: 2});
  const i = planoSel().findIndex(p => p.nome === e.plano && Number(p.taxa) === Number(e.taxa));
  $('ePlano').value = i >= 0 ? String(i) : 'outro';
  $('eTaxa').value = String(Number(e.taxa)).replace('.', ','); $('eDias').value = e.dias || '';
  $('eData').value = e.data_emprestimo; $('eVenc').value = paraInput(new Date(e.vencimento)); $('eObs').value = e.obs || '';
  calcTotal();
  $('cbFormTit').textContent = 'Editar empréstimo'; $('cbSalvar').textContent = 'Salvar alterações'; $('cbCancelar').hidden = false;
  $('cbFormTit').scrollIntoView({behavior: 'smooth'});
}
$('cbCancelar').addEventListener('click', limparForm);
$('cbSalvar').addEventListener('click', async () => {
  msgForm('');
  const {valor, taxa, total} = calcTotal(), nome = $('eNome').value.trim();
  const ruim = {eNome: !nome, eTel: so($('eTel').value).length < 10, eValor: valor <= 0, eVenc: !$('eVenc').value};
  Object.entries(ruim).forEach(([id, r]) => $(id).closest('.field').classList.toggle('invalid', r));
  if (Object.values(ruim).some(Boolean)) return msgForm('Confira os campos em vermelho.');
  const p = planoSel()[$('ePlano').value];
  const dados = {nome, telefone: so($('eTel').value), cpf: $('eCpf').value || null, valor, taxa, total,
    plano: p ? p.nome : 'Personalizado', dias: parseInt($('eDias').value, 10) || null,
    data_emprestimo: $('eData').value || hojeInput(), vencimento: new Date($('eVenc').value).toISOString(), obs: $('eObs').value.trim() || null};
  if (editando) { dados.quitado_em = Number(editando.pago) >= total ? (editando.quitado_em || new Date().toISOString()) : null; }
  $('cbSalvar').disabled = true; $('cbSalvar').textContent = 'Salvando...';
  const {error} = editando ? await CF.sb().from('emprestimos').update(dados).eq('id', editando.id) : await CF.sb().from('emprestimos').insert(dados);
  $('cbSalvar').disabled = false;
  if (error) { $('cbSalvar').textContent = editando ? 'Salvar alterações' : 'Salvar empréstimo'; return msgForm('Não foi possível salvar: ' + error.message); }
  limparForm(); msgForm('✔ Empréstimo salvo.', true); setTimeout(() => msgForm(''), 2500);
  carregar();
});

// ---------- Cópia de segurança ----------
const msgBk = (t, ok) => { $('bkMsg').textContent = t; $('bkMsg').style.display = t ? 'block' : 'none'; $('bkMsg').style.color = ok ? 'var(--brand)' : ''; };
const hojeArq = () => hojeInput();
function baixar(nome, conteudo, tipo){
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([conteudo], {type: tipo})); a.download = nome;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
function marcarBackup(){ localStorage.setItem(chave('ultimoBackup'), new Date().toISOString()); mostrarUltimo(); }
function mostrarUltimo(){
  const u = localStorage.getItem(chave('ultimoBackup'));
  const d = u ? diasEntre(new Date(u), new Date()) : null;
  $('bkUltimo').innerHTML = u ? `Última cópia baixada neste aparelho: ${dataBR(u)}${d >= 7 ? ' · <b style="color:var(--err)">já passou de 7 dias, baixe uma nova</b>' : ''}` : '<b style="color:var(--err)">Nenhuma cópia baixada neste aparelho ainda.</b>';
}
async function lerTudo(){
  const [e, p] = await Promise.all([CF.sb().from('emprestimos').select('*'), CF.sb().from('produtos').select('*')]);
  if (e.error) throw new Error(e.error.message);
  return {emprestimos: e.data, produtos: p.error ? [] : p.data};
}
$('bkPlanilha').addEventListener('click', async () => {
  msgBk('');
  try {
    const {emprestimos} = await lerTudo();
    const cel = v => { const t = v == null ? '' : String(v); return /[;"\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
    const n = v => Number(v || 0).toFixed(2).replace('.', ',');
    const linhas = [['Nome', 'WhatsApp', 'CPF', 'Valor emprestado', 'Juros %', 'Total', 'Já pago', 'Falta pagar', 'Plano', 'Data do empréstimo', 'Vencimento', 'Situação', 'Quitado em', 'Observação']]
      .concat(emprestimos.map(e => [e.nome, fone(e.telefone), e.cpf, n(e.valor), n(e.taxa), n(e.total), n(e.pago), n(falta(e)), e.plano, dataBR(e.data_emprestimo + 'T12:00'), dataBR(e.vencimento) + ' ' + horaBR(e.vencimento), situacao(e).txt, e.quitado_em ? dataBR(e.quitado_em) : '', e.obs]));
    baixar(`clientes-${C.id}-${hojeArq()}.csv`, '\ufeff' + linhas.map(l => l.map(cel).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
    msgBk(`✔ Planilha baixada com ${emprestimos.length} ${emprestimos.length === 1 ? 'cliente' : 'clientes'}.`, true);
  } catch (e) { msgBk('Não foi possível baixar: ' + e.message); }
});
$('bkCompleta').addEventListener('click', async () => {
  msgBk('');
  try {
    const dados = await lerTudo();
    baixar(`copia-${C.id}-${hojeArq()}.json`, JSON.stringify({sistema: 'credito', empresa: C.nome, id: C.id, gerado: new Date().toISOString(), ...dados}, null, 1), 'application/json');
    marcarBackup();
    msgBk(`✔ Cópia completa baixada: ${dados.emprestimos.length} ${dados.emprestimos.length === 1 ? 'cliente' : 'clientes'} e ${dados.produtos.length} ${dados.produtos.length === 1 ? 'produto' : 'produtos'}. Guarde este arquivo no Google Drive ou no e-mail.`, true);
  } catch (e) { msgBk('Não foi possível baixar: ' + e.message); }
});
$('bkRestaurar').addEventListener('change', async ev => {
  msgBk(''); const f = ev.target.files[0]; ev.target.value = ''; if (!f) return;
  let c;
  try { c = JSON.parse(await f.text()); } catch (_) { return msgBk('Este arquivo não é uma cópia do sistema.'); }
  if (c.sistema !== 'credito' || !Array.isArray(c.emprestimos)) return msgBk('Este arquivo não é uma cópia do sistema.');
  if (c.id && c.id !== C.id && !confirm(`Esta cópia é de outra empresa (${c.empresa}). Restaurar mesmo assim?`)) return;
  const prods = Array.isArray(c.produtos) ? c.produtos : [];
  if (!confirm(`Restaurar a cópia de ${dataBR(c.gerado)}?\n\n${c.emprestimos.length} clientes e ${prods.length} produtos.\n\nQuem está na cópia volta como estava naquele dia. Quem foi cadastrado depois continua aqui, nada é apagado.`)) return;
  try {
    if (c.emprestimos.length) { const {error} = await CF.sb().from('emprestimos').upsert(c.emprestimos); if (error) throw new Error(error.message); }
    if (prods.length) { const {error} = await CF.sb().from('produtos').upsert(prods); if (error) throw new Error('produtos: ' + error.message); }
    await carregar();
    msgBk(`✔ Cópia restaurada: ${c.emprestimos.length} ${c.emprestimos.length === 1 ? 'cliente' : 'clientes'} e ${prods.length} ${prods.length === 1 ? 'produto' : 'produtos'}.`, true);
  } catch (e) { msgBk('Não foi possível restaurar: ' + e.message); }
});
mostrarUltimo();
})();

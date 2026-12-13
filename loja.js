// Loja (opção Venda): vitrine com estoque e sacola para o cliente, e cadastro de produtos para o dono.
// Os produtos ficam no Supabase (tabela "produtos" e pasta "loja"). Só os e-mails da tabela "donos" cadastram.
(() => {
const CATS = ['Celulares', 'Veículos', 'Outros'];
const ICO = {Celulares: '📱', 'Veículos': '🚗', Outros: '📦'};
const temBanco = !!(C.supabaseUrl && C.supabaseChave);
let produtos = [], catAtual = 'Todos', qtdTela = {};
let sacola = {};
try { sacola = JSON.parse(localStorage.getItem(chave('sacola')) || '{}'); } catch (_) { sacola = {}; }
const salvarSacola = () => localStorage.setItem(chave('sacola'), JSON.stringify(sacola));

// ---------- Banco ----------
let cliente = null;
const sb = () => {
  if (!cliente) {
    if (!window.supabase) throw new Error('A conexão com o banco ainda não carregou. Tente de novo em alguns segundos.');
    cliente = window.supabase.createClient(C.supabaseUrl, C.supabaseChave, {auth: {persistSession: true, storageKey: chave('sessao')}});
  }
  return cliente;
};
// Login do dono, usado também pela tela de clientes e cobranças
window.CF = {
  sb,
  esperar: async () => { if (!window.supabase && document.readyState === 'loading') await new Promise(r => document.addEventListener('DOMContentLoaded', r, {once: true})); },
  async ehDono(){ try { const {data} = await sb().auth.getSession(); if (!data.session) return false; const r = await sb().rpc('is_dono'); return !!r.data; } catch (_) { return false; } },
  async entrar(usuario, senha){
    usuario = usuario.trim().toLowerCase();
    const email = usuario.includes('@') ? usuario : `${usuario.replace(/[^a-z0-9._-]/g, '')}@${C.id}.example.com`;
    try {
      const {error} = await sb().auth.signInWithPassword({email, password: senha});
      if (error) return /invalid/i.test(error.message) ? 'Usuário ou senha errados.' : 'Não foi possível entrar: ' + error.message;
      if (!(await this.ehDono())) { await sb().auth.signOut(); return 'Este usuário não tem acesso de dono.'; }
      return '';
    } catch (e) { return e.message; }
  },
  sair: () => sb().auth.signOut()
};
async function buscarProdutos(){
  const r = await fetch(`${C.supabaseUrl}/rest/v1/produtos?select=*&ativo=eq.true&order=criado.desc`, {headers: {apikey: C.supabaseChave}});
  if (!r.ok) throw new Error('Erro ' + r.status);
  return r.json();
}

// ---------- Vitrine do cliente ----------
async function abrirVenda(){
  desenharSacola();
  if (!temBanco) { $('vLista').innerHTML = '<p class="hint">A loja ainda não está ligada ao banco de dados.</p>'; return; }
  $('vLista').innerHTML = '<p class="hint">Carregando produtos...</p>';
  try { produtos = await buscarProdutos(); }
  catch (_) { $('vLista').innerHTML = '<p class="hint">Não foi possível carregar a loja agora. <button type="button" class="lnk" id="vDeNovo">Tentar de novo</button></p>'; $('vDeNovo').onclick = abrirVenda; return; }
  // tira da sacola o que saiu da loja e limita ao estoque
  Object.keys(sacola).forEach(id => { const p = produtos.find(x => x.id === id); if (!p || p.estoque < 1) delete sacola[id]; else sacola[id] = Math.min(sacola[id], p.estoque); });
  salvarSacola();
  desenharCats(); desenharVitrine(); desenharSacola();
}
function desenharCats(){
  const usadas = ['Todos', ...CATS.filter(c => produtos.some(p => p.categoria === c)), ...[...new Set(produtos.map(p => p.categoria))].filter(c => !CATS.includes(c))];
  if (!usadas.includes(catAtual)) catAtual = 'Todos';
  $('vCats').innerHTML = usadas.map(c => `<button type="button" class="chip${c === catAtual ? ' on' : ''}" data-cat="${esc(c)}">${c === 'Todos' ? 'Todos' : (ICO[c] || '📦') + ' ' + esc(c)}</button>`).join('');
  $('vCats').hidden = usadas.length < 3;
}
$('vCats').addEventListener('click', e => { const b = e.target.closest('[data-cat]'); if (!b) return; catAtual = b.dataset.cat; desenharCats(); desenharVitrine(); });
function desenharVitrine(){
  const lista = produtos.filter(p => catAtual === 'Todos' || p.categoria === catAtual);
  if (!lista.length) { $('vLista').innerHTML = '<p class="hint">Nenhum produto disponível no momento.</p>'; return; }
  $('vLista').innerHTML = lista.map(p => {
    const naSacola = sacola[p.id] || 0, livre = p.estoque - naSacola;
    const q = Math.min(Math.max(qtdTela[p.id] || 1, 1), Math.max(livre, 1));
    return `<div class="prod">
      <div class="foto">${p.foto ? `<img src="${esc(p.foto)}" alt="${esc(p.nome)}" loading="lazy">` : (ICO[p.categoria] || '📦')}</div>
      <div class="info">
        <span class="cat">${esc(p.categoria)}</span>
        <b>${esc(p.nome)}</b>
        ${p.descricao ? `<p class="desc">${esc(p.descricao)}</p>` : ''}
        <span class="preco">${brl(Number(p.preco))}</span>
        <span class="estq${p.estoque < 1 ? ' zero' : ''}">${p.estoque < 1 ? 'Esgotado' : `Em estoque: ${p.estoque} ${p.estoque === 1 ? 'unidade' : 'unidades'}`}${naSacola ? ` · ${naSacola} na sacola` : ''}</span>
        <div class="acoes">
          <div class="passo-q"><button type="button" data-menos="${p.id}" ${q <= 1 || livre < 1 ? 'disabled' : ''} aria-label="Menos">−</button><span>${livre < 1 ? 0 : q}</span><button type="button" data-mais="${p.id}" ${q >= livre ? 'disabled' : ''} aria-label="Mais">+</button></div>
          <button type="button" class="btn btn-sm" data-por="${p.id}" ${livre < 1 ? 'disabled' : ''}>${p.estoque < 1 ? 'Esgotado' : livre < 1 ? 'Tudo na sacola' : 'Colocar na sacola'}</button>
        </div>
      </div>
    </div>`;
  }).join('');
}
$('vLista').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const id = b.dataset.menos || b.dataset.mais || b.dataset.por; const p = produtos.find(x => x.id === id); if (!p) return;
  const livre = p.estoque - (sacola[id] || 0);
  if (b.dataset.menos) qtdTela[id] = Math.max((qtdTela[id] || 1) - 1, 1);
  if (b.dataset.mais) qtdTela[id] = Math.min((qtdTela[id] || 1) + 1, livre);
  if (b.dataset.por) {
    const q = Math.min(qtdTela[id] || 1, livre); if (q < 1) return;
    sacola[id] = (sacola[id] || 0) + q; qtdTela[id] = 1; salvarSacola(); desenharSacola();
    b.textContent = '✔ Na sacola';
    setTimeout(desenharVitrine, 700); return;
  }
  desenharVitrine();
});

// ---------- Sacola ----------
const itensSacola = () => Object.entries(sacola).map(([id, q]) => ({p: produtos.find(x => x.id === id), q})).filter(i => i.p && i.q > 0);
function desenharSacola(){
  const itens = itensSacola();
  const qtd = itens.reduce((s, i) => s + i.q, 0), total = itens.reduce((s, i) => s + i.q * Number(i.p.preco), 0);
  $('sacQtd').textContent = qtd; $('sacTot').textContent = brl(total);
  $('sacolaBtn').hidden = !(qtd && !$('venda').hidden);
  $('sacTotal').textContent = brl(total);
  $('sacItens').innerHTML = itens.length ? itens.map(({p, q}) => `<div class="sac-item">
      <div class="nm">${esc(p.nome)}<small>${brl(Number(p.preco))} cada · estoque ${p.estoque}</small></div>
      <div class="passo-q"><button type="button" data-smenos="${p.id}" ${q <= 1 ? 'disabled' : ''}>−</button><span>${q}</span><button type="button" data-smais="${p.id}" ${q >= p.estoque ? 'disabled' : ''}>+</button></div>
      <button type="button" class="x" data-stira="${p.id}" aria-label="Tirar da sacola">✕</button>
    </div>`).join('') : '<p class="hint" style="margin-top:12px">Sua sacola está vazia.</p>';
  atualizarZapSacola();
}
$('sacItens').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const id = b.dataset.smenos || b.dataset.smais || b.dataset.stira; const p = produtos.find(x => x.id === id); if (!p) return;
  if (b.dataset.smenos) sacola[id] = Math.max(sacola[id] - 1, 1);
  if (b.dataset.smais) sacola[id] = Math.min(sacola[id] + 1, p.estoque);
  if (b.dataset.stira) delete sacola[id];
  salvarSacola(); desenharSacola(); desenharVitrine();
  if (!itensSacola().length) $('modalSacola').hidden = true;
});
$('sacolaBtn').addEventListener('click', () => { desenharSacola(); $('modalSacola').hidden = false; });
$('sacFechar').addEventListener('click', () => { $('modalSacola').hidden = true; });
$('modalSacola').addEventListener('click', e => { if (e.target === $('modalSacola')) $('modalSacola').hidden = true; });
function textoSacola(){
  const itens = itensSacola(); const total = itens.reduce((s, i) => s + i.q * Number(i.p.preco), 0);
  return `*Novo pedido da loja · ${C.nome}*\n\n` + itens.map(({p, q}) => `• ${q}x ${p.nome} · ${brl(Number(p.preco))} cada = ${brl(q * Number(p.preco))}`).join('\n') +
    `\n\n*Total:* ${brl(total)}\n*Nome:* ${$('sNome').value.trim()}\n*WhatsApp:* ${$('sTel').value}`;
}
function atualizarZapSacola(){ $('sacFinalizar').href = zapUrl(zapDono ? '55' + zapDono : '', textoSacola()); }
['sNome', 'sTel'].forEach(id => $(id).addEventListener('input', atualizarZapSacola));
$('sacFinalizar').addEventListener('click', e => {
  const semNome = !$('sNome').value.trim(), telRuim = $('sTel').value.length < 14;
  $('sNome').closest('.field').classList.toggle('invalid', semNome); $('sTel').closest('.field').classList.toggle('invalid', telRuim);
  if (semNome || telRuim || !itensSacola().length) { e.preventDefault(); return; }
  atualizarZapSacola();
});

// ---------- Cadastro do dono ----------
let editando = null, fotoNova = null;
async function abrirLoja(){
  if (!temBanco) { $('admLoginMsg').textContent = 'A loja ainda não está ligada ao banco de dados.'; $('admLoginMsg').style.display = 'block'; return; }
  if (!window.supabase && document.readyState === 'loading') await new Promise(r => document.addEventListener('DOMContentLoaded', r, {once: true}));
  try {
    const {data} = await sb().auth.getSession();
    if (data.session) return entrarPainel();
  } catch (_) { /* biblioteca ainda carregando: mostra o login */ }
  $('admLogin').hidden = false; $('admPainel').hidden = true;
}
const msgLogin = t => { $('admLoginMsg').textContent = t; $('admLoginMsg').style.display = t ? 'block' : 'none'; };
$('admEntrar').addEventListener('click', async () => {
  msgLogin('');
  const usuario = $('admEmail').value.trim().toLowerCase(), senha = $('admSenha').value;
  if (!usuario || !senha) return msgLogin('Preencha o usuário e a senha.');
  // Usuário sem e-mail: vira um endereço reservado (example.com não recebe e-mail de ninguém)
  const email = usuario.includes('@') ? usuario : `${usuario.replace(/[^a-z0-9._-]/g, '')}@${C.id}.example.com`;
  $('admEntrar').disabled = true; $('admEntrar').textContent = 'Entrando...';
  try {
    const {error} = await sb().auth.signInWithPassword({email, password: senha});
    if (error) msgLogin(/invalid/i.test(error.message) ? 'Usuário ou senha errados.' : 'Não foi possível entrar: ' + error.message);
    else { $('admSenha').value = ''; await entrarPainel(); }
  } catch (e) { msgLogin(e.message); }
  $('admEntrar').disabled = false; $('admEntrar').textContent = 'Entrar';
});
async function entrarPainel(){
  const {data: dono, error} = await sb().rpc('is_dono');
  if (error || !dono) { await sb().auth.signOut(); $('admLogin').hidden = false; $('admPainel').hidden = true; return msgLogin('Este usuário não tem acesso de dono desta loja.'); }
  $('admLogin').hidden = true; $('admPainel').hidden = false; limparForm(); carregarAdm();
}
$('admSair').addEventListener('click', async () => { await sb().auth.signOut(); $('admLogin').hidden = false; $('admPainel').hidden = true; msgLogin(''); });
async function carregarAdm(){
  const {data, error} = await sb().from('produtos').select('*').order('criado', {ascending: false});
  if (error) { $('admLista').innerHTML = `<p class="msg" style="display:block">Erro ao carregar: ${esc(error.message)}</p>`; return; }
  produtosAdm = data;
  $('admLista').innerHTML = data.length ? data.map(p => `<div class="adm-item">
      ${p.foto ? `<img src="${esc(p.foto)}" alt="">` : `<span class="semfoto">${ICO[p.categoria] || '📦'}</span>`}
      <div class="nm"><b>${esc(p.nome)}</b><small>${esc(p.categoria)} · ${brl(Number(p.preco))}${p.ativo ? '' : ' · <b>oculto</b>'}</small></div>
      <div class="passo-q"><button type="button" data-emenos="${p.id}" ${p.estoque < 1 ? 'disabled' : ''}>−</button><span>${p.estoque}</span><button type="button" data-emais="${p.id}">+</button></div>
      <button type="button" class="lnk" data-editar="${p.id}">Editar</button>
      <button type="button" class="lnk err" data-apagar="${p.id}">Excluir</button>
    </div>`).join('') : '<p class="hint">Nenhum produto ainda. Cadastre o primeiro acima.</p>';
}
let produtosAdm = [];
$('admLista').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  const id = b.dataset.emenos || b.dataset.emais || b.dataset.editar || b.dataset.apagar; const p = produtosAdm.find(x => x.id === id); if (!p) return;
  if (b.dataset.editar) return editar(p);
  if (b.dataset.apagar) {
    if (!confirm(`Excluir "${p.nome}" da loja? Não dá para desfazer.`)) return;
    const {error} = await sb().from('produtos').delete().eq('id', id);
    if (error) return alert('Não foi possível excluir: ' + error.message);
    return carregarAdm();
  }
  const novo = Math.max(p.estoque + (b.dataset.emais ? 1 : -1), 0);
  b.disabled = true;
  const {error} = await sb().from('produtos').update({estoque: novo}).eq('id', id);
  if (error) alert('Não foi possível mudar o estoque: ' + error.message);
  carregarAdm();
});
function limparForm(){
  editando = null; fotoNova = null;
  ['pNome', 'pPreco', 'pEstoque', 'pDesc'].forEach(id => { $(id).value = ''; $(id).closest('.field')?.classList.remove('invalid'); });
  $('pCat').value = 'Celulares'; $('pVisivel').value = '1'; $('pFoto').value = '';
  fotoPrevia(null);
  $('admFormTit').textContent = 'Novo produto'; $('admSalvar').textContent = 'Salvar produto'; $('admCancelar').hidden = true; msgAdm('');
}
function editar(p){
  limparForm(); editando = p;
  $('pNome').value = p.nome; $('pCat').value = CATS.includes(p.categoria) ? p.categoria : 'Outros';
  $('pPreco').value = Number(p.preco).toLocaleString('pt-BR', {minimumFractionDigits: 2}); $('pEstoque').value = p.estoque;
  $('pDesc').value = p.descricao || ''; $('pVisivel').value = p.ativo ? '1' : '0'; fotoPrevia(p.foto);
  $('admFormTit').textContent = 'Editar produto'; $('admSalvar').textContent = 'Salvar alterações'; $('admCancelar').hidden = false;
  window.scrollTo({top: 0, behavior: 'smooth'});
}
$('admCancelar').addEventListener('click', limparForm);
function fotoPrevia(url){
  const d = $('pFotoDrop'); d.querySelector('img')?.remove(); d.classList.toggle('has', !!url);
  d.querySelector('.ico').hidden = !!url;
  if (url) { const i = document.createElement('img'); i.src = url; i.alt = ''; d.insertBefore(i, d.querySelector('strong')); }
}
$('pFoto').addEventListener('change', () => {
  const f = $('pFoto').files[0]; if (!f) return;
  if (f.size > 10 * 1048576) { msgAdm('A foto passa de 10 MB. Escolha uma menor.'); $('pFoto').value = ''; return; }
  fotoNova = f; fotoPrevia(URL.createObjectURL(f)); msgAdm('');
});
$('pEstoque').addEventListener('input', e => { e.target.value = so(e.target.value).slice(0, 5); });
const msgAdm = t => { $('admMsg').textContent = t; $('admMsg').style.display = t ? 'block' : 'none'; };
$('admSalvar').addEventListener('click', async () => {
  msgAdm('');
  const nome = $('pNome').value.trim(), preco = num($('pPreco').value), estoque = parseInt($('pEstoque').value, 10);
  const falta = {pNome: !nome, pPreco: !$('pPreco').value.trim() || preco < 0, pEstoque: isNaN(estoque)};
  Object.entries(falta).forEach(([id, ruim]) => $(id).closest('.field').classList.toggle('invalid', ruim));
  if (Object.values(falta).some(Boolean)) return;
  $('admSalvar').disabled = true; $('admSalvar').textContent = 'Salvando...';
  try {
    let foto = editando ? editando.foto : null;
    if (fotoNova) {
      const ext = ({'image/png': 'png', 'image/webp': 'webp'})[fotoNova.type] || 'jpg';
      const caminho = `produtos/${crypto.randomUUID()}.${ext}`;
      const {error} = await sb().storage.from('loja').upload(caminho, fotoNova, {contentType: fotoNova.type || 'image/jpeg'});
      if (error) throw new Error('a foto não subiu (' + error.message + ')');
      foto = sb().storage.from('loja').getPublicUrl(caminho).data.publicUrl;
    }
    const dados = {nome, categoria: $('pCat').value, preco, estoque, descricao: $('pDesc').value.trim() || null, foto, ativo: $('pVisivel').value === '1'};
    const {error} = editando ? await sb().from('produtos').update(dados).eq('id', editando.id) : await sb().from('produtos').insert(dados);
    if (error) throw new Error(error.message);
    limparForm(); msgAdm(''); await carregarAdm();
    $('admMsg').textContent = '✔ Produto salvo.'; $('admMsg').style.display = 'block'; $('admMsg').style.color = 'var(--brand)';
    setTimeout(() => { $('admMsg').style.color = ''; msgAdm(''); }, 2500);
  } catch (e) { msgAdm('Não foi possível salvar: ' + e.message); }
  $('admSalvar').disabled = false; $('admSalvar').textContent = editando ? 'Salvar alterações' : 'Salvar produto';
});

// ---------- Ligação com as telas ----------
window.aoMostrar = t => {
  $('menuLista').hidden = true;
  if (t === 'venda') abrirVenda(); else $('sacolaBtn').hidden = true;
  if (t === 'loja') abrirLoja();
  if (t === 'clientes') window.abrirCobranca?.(); else window.pararCobranca?.();
};
rota();
})();

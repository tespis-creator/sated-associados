/* SATED/PR · Associados — app estático sobre Supabase (RLS faz a proteção). */
const C = window.SATED_CONFIG;
const sb = supabase.createClient(C.url, C.key, { auth: { flowType: 'implicit', detectSessionInUrl: true } });
const $app = document.getElementById('app');
const $nav = document.getElementById('nav');
if (C.emTeste) document.getElementById('aviso-teste').hidden = false;

const S = { user: null, papel: null, pessoa: null };

// ---------- utilidades ----------
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dataBR = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '—');
const moeda = (v) => (v == null ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
const selo = (s) => `<span class="selo s-${esc(String(s || '').replace(/ /g, '-'))}">${esc(s || '—')}</span>`;
const ROTULO_SIT = { 'Em dia': 'Associado(a)', Inadimplente: 'Associação vencida', Inativo: 'Associação vencida' };
const seloSit = (s, amigo) => `<span class="selo s-${esc(String(s || '').replace(/ /g, '-'))}">${esc(s === 'Em dia' && amigo ? 'Amigo do SATED' : ROTULO_SIT[s] || s || '—')}</span>`;
const iniciais = (n) => String(n || '').trim().split(/\s+/).filter((x) => x.length > 2 || /^[A-ZÀ-Ú]/.test(x)).map((x) => x[0].toUpperCase()).filter((_, i, a) => i === 0 || i === a.length - 1).join('');
// Na carteirinha aparece um nome só: o artístico; sem ele, o nome social; sem os dois, o nome completo.
const nomeCarteirinha = (p) => p.nome_artistico || p.nome_social || p.nome || '';
const mesAno = (d) => (d ? String(d).slice(0, 7).split('-').reverse().join('/') : '—');
const diasAte = (d) => Math.round((new Date(String(d).slice(0, 10) + 'T12:00:00') - new Date(hoje() + 'T12:00:00')) / 864e5);
const msg = (tipo, t) => `<div class="msg ${tipo}">${esc(t)}</div>`;
function cpfValido(c) {
  c = c.replace(/\D/g, '');
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
  const dv = (n) => { let s = 0; for (let i = 0; i < n; i++) s += +c[i] * (n + 1 - i); const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return dv(9) === +c[9] && dv(10) === +c[10];
};
const hoje = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }; // data local (Brasília), não UTC
const ehEquipe = () => ['admin', 'secretaria', 'tesouraria', 'diretoria'].includes(S.papel);
const podeVerTodos = () => ['admin', 'secretaria', 'tesouraria'].includes(S.papel);
const ehTesouraria = () => ['admin', 'tesouraria'].includes(S.papel);
function render(html) { $app.innerHTML = (S.user && ['secretaria', 'diretoria'].includes(S.papel) && !/^#\/(minha|v\/)/.test(location.hash) ? '<div class="msg info">Acesso de consulta: este login só vê, não altera.</div>' : '') + html; }
function erro(e) { console.error(e); return msg('erro', 'Algo deu errado: ' + (e?.message || e)); }

// ---------- produtos de pagamento (links PagBank da conta SATED PR) ----------
const PRODUTOS = [
  { id: 'mensal', nome: 'Mensalidade', desc: '30 dias de associação', valor: 29.90, link: 'https://pag.ae/82qfLmtYG', linhas: [['Mensalidade', 29.90]], para: ['Em dia', 'Inadimplente'] },
  { id: 'anual', nome: 'Anuidade', desc: '365 dias de associação', valor: 299.90, link: 'https://pag.ae/7_sFqNZTH', linhas: [['Anuidade', 299.90]], para: ['Em dia', 'Inadimplente'] },
  { id: 'amensal', nome: 'Mensalidade automática', desc: 'Cobrada todo mês no cartão de crédito, sem precisar lembrar', valor: 29.90, link: 'https://pag.ae/82qfZJA2G', linhas: [['Mensalidade', 29.90]], para: ['Em dia', 'Inadimplente'], recorrente: true },
  { id: 'aanual', nome: 'Anuidade automática', desc: 'Cobrada uma vez por ano no cartão de crédito, sem precisar lembrar', valor: 299.90, link: 'https://pag.ae/82qf-6shP', linhas: [['Anuidade', 299.90]], para: ['Em dia', 'Inadimplente'], recorrente: true },
  { id: 'rmensal', nome: 'Reassociação + Mensalidade', desc: 'Para quem está há mais de 90 dias sem pagar', valor: 89.90, link: 'https://pag.ae/82qfLGgg1', linhas: [['Reassociação', 60.00], ['Mensalidade', 29.90]], para: ['Inativo', 'Nunca associado'] },
  { id: 'ranual', nome: 'Reassociação + Anuidade', desc: 'Para quem está há mais de 90 dias sem pagar', valor: 359.90, link: 'https://pag.ae/82qfLZ-jm', linhas: [['Reassociação', 60.00], ['Anuidade', 299.90]], para: ['Inativo', 'Nunca associado'] },
];
// Pix "copia e cola" estático (padrão EMV do Banco Central), com valor
function pixPayload(chave, valor, txid = '***', nome = 'SATED PR', cidade = 'CURITIBA') {
  const f = (id, v) => id + String(v.length).padStart(2, '0') + v;
  const conta = f('00', 'br.gov.bcb.pix') + f('01', chave);
  let s = f('00', '01') + f('26', conta) + f('52', '0000') + f('53', '986') + f('54', valor.toFixed(2)) + f('58', 'BR') + f('59', nome.slice(0, 25)) + f('60', cidade.slice(0, 15)) + f('62', f('05', String(txid).replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || '***')) + '6304';
  let crc = 0xffff;
  for (let i = 0; i < s.length; i++) { crc ^= s.charCodeAt(i) << 8; for (let j = 0; j < 8; j++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff; }
  return s + crc.toString(16).toUpperCase().padStart(4, '0');
}

// ---------- pagamento em fases: plano → pagar → avisar que pagou (decisão 09/12/2026) ----------
const AVISO_TEMP = 'Esta é uma carteirinha temporária. Ela vale até a tesouraria confirmar o crédito do seu pagamento e, depois disso, passa a normal sozinha.';
const AVISO_VOTO = 'Para votar em assembleia, o pagamento precisa estar confirmado. A situação de todos os associados é conferida antes do início de cada assembleia. Como a confirmação depende do sistema bancário, que é externo ao SATED, pague com antecedência.';
const BLOQUEIO_TXT = 'A tesouraria não conseguiu confirmar o seu último pagamento, e a carteirinha está suspensa. Para resolver, escreva para tesouraria@satedpr.org.br.';
const pagEstado = (k) => { try { return JSON.parse(localStorage.getItem('sated_pag_' + k) || 'null'); } catch { return null; } };
const pagSalvar = (k, v) => (v ? localStorage.setItem('sated_pag_' + k, JSON.stringify(v)) : localStorage.removeItem('sated_pag_' + k));

// ---------- escolha do plano: Mensalidade ou Anuidade, com renovação automática no cartão ----------
// taxa = true quando a pessoa precisa pagar a reassociação (vencida há mais de 90 dias).
// Pela regra da assembleia, até C.isencaoRecorrenciaAte quem volta pela renovação automática não paga a taxa; depois dessa data, a automática some para quem deve a taxa.
const PLANO_ID = { mensal: { unico: 'mensal', auto: 'amensal', taxa: 'rmensal' }, anual: { unico: 'anual', auto: 'aanual', taxa: 'ranual' } };
function seletorPlano(box, o) {
  const prod = (id) => PRODUTOS.find((x) => x.id === id);
  const isencao = !!(C.isencaoRecorrenciaAte && hoje() <= C.isencaoRecorrenciaAte);
  const podeAuto = !o.taxa || isencao;
  const atual = Object.entries(PLANO_ID).find(([, v]) => Object.values(v).includes(o.inicial));
  let per = atual ? atual[0] : null;
  let auto = atual ? ['amensal', 'aanual'].includes(o.inicial) : podeAuto;
  const id = () => (per ? (auto && podeAuto ? PLANO_ID[per].auto : o.taxa ? PLANO_ID[per].taxa : PLANO_ID[per].unico) : null);
  const desenhar = () => {
    const x = id() && prod(id());
    box.innerHTML = `<div class="produtos">${[['mensal', 'Mensalidade', '30 dias de associação', 29.90], ['anual', 'Anuidade', '365 dias de associação', 299.90]].map(([k, nome, desc, v]) => `<button type="button" class="produto escolha${per === k ? ' indicado' : ''}" data-per="${k}" aria-pressed="${per === k}">
        ${k === 'anual' ? '<span class="tag">Mais econômica</span>' : ''}
        <div class="pnome">${nome}</div><div class="suave">${desc}</div><div class="preco">${moeda(v)}</div></button>`).join('')}</div>
      ${podeAuto ? `<label class="opcao auto"><input type="checkbox" id="sp_auto"${auto ? ' checked' : ''}> <span><b>Renovar automaticamente no cartão de crédito</b><br><span class="suave">Cobrança pelo PagBank a cada ${per === 'anual' ? 'ano' : 'mês'}, sem precisar lembrar. Dá para cancelar quando quiser.${o.taxa ? ` Até ${dataBR(C.isencaoRecorrenciaAte)}, quem volta pela renovação automática não paga a taxa de reassociação.` : ''}</span></span></label>` : ''}
      ${x ? `<div class="resumo-plano">${x.linhas.map(([n, v]) => `<div><span>${esc(n)}${x.recorrente ? ' automática' : ''}</span><b>${moeda(v)}</b></div>`).join('')}${x.linhas.length > 1 ? `<div class="total"><span>Total</span><b>${moeda(x.valor)}</b></div>` : ''}
        ${o.taxa && !x.recorrente ? '<p class="suave">A taxa de reassociação vale para quem ficou mais de 90 dias sem pagar.</p>' : ''}</div>` : '<p class="suave">Escolha mensalidade ou anuidade para continuar.</p>'}`;
    box.querySelectorAll('[data-per]').forEach((b) => (b.onclick = () => { per = b.dataset.per; desenhar(); o.mudou?.(id()); }));
    const ca = box.querySelector('#sp_auto'); if (ca) ca.onchange = () => { auto = ca.checked; desenhar(); o.mudou?.(id()); };
  };
  desenhar();
  return id;
}

// ---------- anexo: tira foto ou escolhe arquivo, reduz a imagem e envia na hora ----------
const LIMITE_ANEXO = 10 * 1024 * 1024;
async function reduzirImagem(f, lado = 1600) {
  if (!/^image\/(jpeg|png|webp)$/.test(f.type)) return f; // PDF e HEIC seguem como estão
  try {
    const bmp = await createImageBitmap(f);
    const k = Math.min(1, lado / Math.max(bmp.width, bmp.height));
    if (k === 1 && f.size < 1.5 * 1024 * 1024) return f;
    const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
    cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
    const blob = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.82));
    return blob && blob.size < f.size ? new File([blob], f.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' }) : f;
  } catch { return f; }
}
function campoAnexo(box, o) {
  const celular = window.matchMedia('(pointer: coarse)').matches;
  let atual = o.atual || null; let previa = null;
  const desenhar = (estado, texto) => {
    box.innerHTML = estado === 'enviando' ? `<div class="anexo-st"><span class="gira"></span> Enviando ${esc(texto)}…</div>`
      : atual ? `<div class="anexo-st ok">${previa ? `<img src="${previa}" alt="">` : `<span class="anexo-pdf${/\.pdf$/i.test(atual.nome) ? '' : ' img'}">${/\.pdf$/i.test(atual.nome) ? 'PDF' : '✓'}</span>`}
          <div><b>Comprovante recebido</b><div class="suave">${esc(atual.nome)}</div></div>
          <button type="button" class="btn sec" data-a="trocar">Trocar arquivo</button></div>`
      : `<div class="anexo-acoes">${celular ? '<button type="button" class="btn sec" data-a="foto">Tirar foto</button>' : ''}
          <button type="button" class="btn sec" data-a="arq">${celular ? 'Escolher arquivo' : 'Escolher arquivo ou arrastar para cá'}</button></div>
          <div class="suave">Foto, imagem ou PDF, até 10 MB.</div>${estado === 'erro' ? msg('erro', texto) : ''}`;
    box.querySelectorAll('button[data-a]').forEach((b) => (b.onclick = () => {
      if (b.dataset.a === 'trocar') { atual = null; previa = null; o.mudou(null); return desenhar(); }
      const inp = document.createElement('input'); inp.type = 'file';
      inp.accept = b.dataset.a === 'foto' ? 'image/*' : 'image/*,application/pdf,.pdf,.heic,.heif';
      if (b.dataset.a === 'foto') inp.capture = 'environment';
      inp.style.display = 'none'; document.body.appendChild(inp); // o iPhone só avisa a escolha se o campo estiver na página
      inp.onchange = () => { const f = inp.files[0]; inp.remove(); if (f) enviar(f); };
      inp.click();
    }));
  };
  const enviar = async (arq) => {
    if (!/^image\//.test(arq.type) && arq.type !== 'application/pdf' && !/\.(pdf|heic|heif|jpe?g|png|webp)$/i.test(arq.name)) return desenhar('erro', 'Este tipo de arquivo não serve. Envie uma foto, imagem ou PDF.');
    box.dataset.enviando = '1'; desenhar('enviando', arq.name);
    try {
      const f = await reduzirImagem(arq);
      if (f.size > LIMITE_ANEXO) throw new Error('O arquivo tem mais de 10 MB. Tire uma foto do comprovante ou envie um arquivo menor.');
      const ext = (f.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
      const path = `${o.pasta}/${Date.now()}.${ext}`;
      const up = await sb.storage.from('comprovantes').upload(path, f, { contentType: f.type || 'application/octet-stream' });
      if (up.error) throw up.error;
      atual = { path, nome: arq.name }; previa = /^image\/(jpeg|png|webp)$/.test(f.type) ? URL.createObjectURL(f) : null;
      delete box.dataset.enviando; o.mudou(atual); desenhar();
    } catch (e) {
      delete box.dataset.enviando; console.error(e);
      desenhar('erro', `Não foi possível enviar o arquivo (${e?.message || e}). Confira a conexão e tente de novo.`);
    }
  };
  box.ondragover = (e) => { e.preventDefault(); box.classList.add('sobre'); };
  box.ondragleave = () => box.classList.remove('sobre');
  box.ondrop = (e) => { e.preventDefault(); box.classList.remove('sobre'); const f = e.dataTransfer?.files?.[0]; if (f && !atual) enviar(f); };
  desenhar();
}

function fluxoPagamento(el, o) {
  const st = pagEstado(o.chave) || { passo: o.inicial ? 'pagar' : 'plano', produto: o.inicial || o.indicados[0] || o.produtos[0].id };
  const salvar = () => pagSalvar(o.chave, st);
  const prod = () => PRODUTOS.find((x) => x.id === st.produto) || o.produtos[0];
  const ORDEM = ['plano', 'pagar', 'confirmar'];
  const trilha = () => `<ol class="passos">${['Escolher o plano', 'Pagar', 'Avisar que pagou'].map((t, i) => {
    const k = ORDEM.indexOf(st.passo); return `<li class="${k > i ? 'feito' : k === i ? 'atual' : ''}"><span>${i + 1}</span>${t}</li>`; }).join('')}</ol>`;
  const desenhar = () => {
    const x = prod();
    if (st.passo === 'plano') {
      el.innerHTML = trilha() + `<div id="fp_sel"></div><div style="margin-top:12px"><button class="btn ok" id="fp_seguir">Continuar</button></div><div id="fp_rp"></div>`;
      const escolhido = seletorPlano(el.querySelector('#fp_sel'), { taxa: !!o.taxa, inicial: st.escolheu ? st.produto : o.inicial || null, mudou: () => { el.querySelector('#fp_rp').innerHTML = ''; } });
      el.querySelector('#fp_seguir').onclick = () => {
        if (!escolhido()) return (el.querySelector('#fp_rp').innerHTML = msg('info', 'Escolha mensalidade ou anuidade para continuar.'));
        st.produto = escolhido(); st.escolheu = true; st.passo = 'pagar'; st.aberto = false; st.forma = null; salvar(); desenhar();
      };
      return;
    }
    if (st.passo === 'pagar') {
      const temPix = C.pixChave && !x.recorrente;
      const pix = temPix && st.qr ? pixPayload(C.pixChave, x.valor, o.txid) : null;
      let qrsvg = '';
      if (pix) { const q = qrcode(0, 'M'); q.addData(pix); q.make(); qrsvg = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); }
      el.innerHTML = trilha() + `<div class="cartao">
        <div class="linha"><div><div class="suave">Plano</div><b>${esc(x.nome)}</b> · ${moeda(x.valor)}</div>
          <div style="text-align:right"><button class="btn sec" id="fp_trocar">Trocar de plano</button></div></div>
        ${st.aberto ? msg('info', `Aguardando pagamento${st.forma === 'pix' ? ' pelo Pix' : ' no PagBank'}. Quando terminar, volte aqui e toque em "Já paguei".`) : '<p>O PagBank abre em outra aba e esta página fica esperando você voltar.</p>'}
        <div class="drtacoes">
          <a class="btn ${st.aberto ? 'sec' : 'ok'}" id="fp_pagbank" href="${x.link}" target="_blank" rel="noopener">${x.recorrente ? 'Assinar no PagBank' : 'Pagar no PagBank'}</a>
        </div>
        <p class="suave">${x.recorrente ? 'A renovação automática é só no cartão de crédito e pode ser cancelada quando quiser.' : 'No PagBank dá para pagar com cartão (em até 18x), Pix, débito ou boleto.'}</p>
        ${temPix ? `<div class="pixtexto"><b>Prefere Pix direto?</b> Chave ${esc(C.pixChaveExibir || C.pixChave)} (SATED/PR) · valor ${moeda(x.valor)}.
          <span class="pixacoes"><button type="button" class="link" id="fp_chave">Copiar chave</button> · <button type="button" class="link" id="fp_qr">${st.qr ? 'Esconder QR code' : 'Mostrar QR code'}</button></span>
          <div class="suave">Pagando por Pix, envie o comprovante no próximo passo.</div></div>` : ''}
        ${pix ? `<div class="pixcard" style="margin-top:12px"><div class="qrpix">${qrsvg}</div><div>
          <p class="suave">Leia o QR code no app do seu banco ou copie o código, que já vem com o valor.</p>
          <textarea readonly rows="3">${esc(pix)}</textarea><button class="btn sec" id="fp_copia">Copiar código Pix</button></div></div>` : ''}
        <div class="paguei"><button class="btn ${st.aberto ? 'ok' : 'sec'}" id="fp_paguei">Já paguei</button></div></div>`;
      el.querySelector('#fp_trocar').onclick = () => { st.passo = 'plano'; salvar(); desenhar(); };
      el.querySelector('#fp_pagbank').onclick = () => { st.aberto = true; st.forma = 'pagbank'; salvar(); setTimeout(desenhar, 400); };
      const usouPix = () => { st.aberto = true; st.forma = 'pix'; salvar(); };
      const bk = el.querySelector('#fp_chave'); if (bk) bk.onclick = async () => { await navigator.clipboard.writeText(C.pixChave).catch(() => {}); usouPix(); desenhar(); el.querySelector('#fp_chave').textContent = 'Chave copiada!'; };
      const bq = el.querySelector('#fp_qr'); if (bq) bq.onclick = () => { st.qr = !st.qr; if (st.qr) usouPix(); else salvar(); desenhar(); };
      const bc = el.querySelector('#fp_copia'); if (bc) bc.onclick = async () => { await navigator.clipboard.writeText(pix).catch(() => {}); bc.textContent = 'Copiado!'; };
      el.querySelector('#fp_paguei').onclick = () => { st.passo = 'confirmar'; st.forma = st.forma || 'pagbank'; salvar(); desenhar(); };
      return;
    }
    el.innerHTML = trilha() + `<div class="cartao"><form id="fp_form" novalidate>
      <p><b>${esc(x.nome)}</b> · ${moeda(x.valor)} · ${st.forma === 'pix' ? 'Pix' : 'PagBank'}</p>
      <div class="opcoes" role="radiogroup">
        <label class="opcao"><input type="radio" name="fp_quem" value="eu" checked> Eu mesmo(a) paguei</label>
        <label class="opcao"><input type="radio" name="fp_quem" value="outra"> Outra pessoa pagou por mim</label>
      </div>
      <div id="fp_outra" hidden><label for="fp_nome">Nome de quem pagou *</label><input id="fp_nome" maxlength="150"></div>
      <div class="linha"><div><label for="fp_data">Data do pagamento</label><input id="fp_data" type="date" max="${hoje()}" value="${hoje()}"></div></div>
      <label>Comprovante (foto, imagem ou PDF) <span id="fp_obr" class="suave">· opcional</span></label>
      <div id="fp_comp" class="anexo"></div>
      <div class="drtacoes" style="margin-top:12px"><button class="btn ok" type="submit">Confirmar pagamento</button><button class="btn sec" type="button" id="fp_voltar">Voltar</button></div>
      <div id="fp_r"></div></form></div>`;
    const quem = () => el.querySelector('input[name=fp_quem]:checked').value;
    el.querySelectorAll('input[name=fp_quem]').forEach((r) => (r.onchange = () => {
      el.querySelector('#fp_outra').hidden = quem() !== 'outra';
      el.querySelector('#fp_obr').textContent = quem() === 'outra' ? '· obrigatório' : '· opcional';
    }));
    el.querySelector('#fp_voltar').onclick = () => { st.passo = 'pagar'; salvar(); desenhar(); };
    campoAnexo(el.querySelector('#fp_comp'), { pasta: o.pasta, atual: st.comp, mudou: (c) => { st.comp = c; salvar(); } });
    el.querySelector('#fp_form').onsubmit = async (e) => {
      e.preventDefault();
      const out = el.querySelector('#fp_r'); const btn = e.target.querySelector('button[type=submit]');
      const f = st.comp; const nome = el.querySelector('#fp_nome').value.trim(); const data = el.querySelector('#fp_data').value;
      if (quem() === 'outra' && (!nome || !f)) return (out.innerHTML = msg('erro', 'Quando outra pessoa paga, informe o nome dela e envie o comprovante.'));
      if (!data) return (out.innerHTML = msg('erro', 'Informe a data do pagamento.'));
      if (el.querySelector('#fp_comp').dataset.enviando) return (out.innerHTML = msg('info', 'O comprovante ainda está sendo enviado. Aguarde um instante e confirme de novo.'));
      btn.disabled = true; out.innerHTML = '';
      try {
        const path = f?.path || null;
        const { error } = await o.informar({ produto: x.id, forma: st.forma, quem_pagou: quem(), pagador_nome: nome || null, data, comprovante_path: path });
        if (error) throw error;
        pagSalvar(o.chave, null);
        o.feito();
      } catch (err) { btn.disabled = false; out.innerHTML = msg('erro', err?.message || String(err)); }
    };
  };
  desenhar();
}

function montarNav() {
  const l = [];
  if (S.user) {
    if (S.pessoa) l.push('<a href="#/minha">Minha associação</a>');
    if (podeVerTodos()) l.push('<a href="#/equipe">Pessoas</a>', '<a href="#/inscricoes">Inscrições</a>', '<a href="#/drt">Conferir DRT</a>', '<a href="#/trocas">Trocar e-mail</a>');
    if (ehTesouraria()) l.push('<a href="#/pagamentos">Pagamentos</a>');
    if (ehEquipe()) l.push('<a href="#/diretoria">Lista da diretoria</a>');
    l.push('<button id="sair">Sair</button>');
  }
  $nav.innerHTML = l.join('');
  const b = document.getElementById('sair');
  if (b) b.onclick = async () => { await sb.auth.signOut(); location.hash = '#/'; location.reload(); };
}

async function carregarSessao() {
  const { data } = await sb.auth.getSession();
  S.user = data.session?.user || null;
  S.papel = null; S.pessoa = null;
  if (!S.user) return;
  await sb.rpc('ativar_convite_equipe').then(() => {}, () => {});
  await sb.rpc('vincular_minha_conta').then(({ data }) => { S.vinculo = data; });
  const [{ data: papel }, { data: pes }] = await Promise.all([
    sb.rpc('meu_papel'),
    sb.from('pessoas').select('*').eq('user_id', S.user.id).maybeSingle(),
  ]);
  S.papel = papel; S.pessoa = pes;
}

// ---------- telas ----------
function telaLogin() {
  render(`
  <div class="entrar">
    <div class="lado">
      <h1>Sua associação ao SATED/PR, na palma da mão.</h1>
      <p>Artistas e técnicos do Paraná acompanham a associação e mostram a carteirinha digital pelo celular.</p>
      <ul><li>Carteirinha digital com QR code</li><li>Situação sempre atualizada</li><li>Um cartão para cada DRT</li></ul>
    </div>
    <div class="form">
      <h2>Entrar</h2>
      <p class="suave">Digite o e-mail cadastrado no SATED. Enviaremos um link de acesso, sem senha.</p>
      <form id="f"><label for="em">E-mail</label><input id="em" type="email" required autocomplete="email" placeholder="seu@email.com">
      <button class="btn" type="submit" style="width:100%">Enviar link de acesso</button></form>
      <div id="r"></div>
      <p style="margin-top:14px"><a class="btn sec" style="width:100%;margin-top:0" href="#/nao-sei-email">Não sei qual e-mail está no meu cadastro</a></p>
      <div class="novo"><b>Ainda não é associado(a)?</b>
        <span class="suave">Preencha a ficha, pague e receba na hora a carteirinha temporária.</span>
        <a class="btn ok" href="#/associe-se">Quero me associar</a></div>
    </div>
  </div>`);
  if (S.erroLink) { document.getElementById('r').innerHTML = msg('info', S.erroLink); S.erroLink = null; }
  document.getElementById('f').onsubmit = async (e) => {
    e.preventDefault();
    const email = document.getElementById('em').value.trim();
    const btn = e.target.querySelector('button'); btn.disabled = true;
    const r = document.getElementById('r');
    const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname } });
    const espera = (seg, texto) => {
      let n = seg;
      const tic = () => {
        if (n <= 0) { btn.disabled = false; btn.textContent = 'Enviar link de acesso'; return; }
        btn.textContent = `Pedir outro link em ${n} s`; n -= 1; setTimeout(tic, 1000);
      };
      r.innerHTML = texto; tic();
    };
    if (!error) return espera(60, msg('ok', `Pronto! Enviamos o link para ${email}. Abra o e-mail e clique no link. Pode abrir no celular ou no computador. Se pedir mais de uma vez, use sempre o e-mail mais recente.`));
    const t = `${error.code || ''} ${error.status || ''} ${error.message || ''}`;
    if (/429|rate|seconds|segundos/i.test(t)) {
      const seg = Number((error.message || '').match(/(\d+)\s*sec/)?.[1]) || 60;
      return espera(seg, msg('info', 'Já enviamos um link há pouco. Confira sua caixa de entrada (e o spam) e use o e-mail mais recente. Se não chegar, peça outro quando o botão liberar.'));
    }
    btn.disabled = false;
    r.innerHTML = erro(error);
  };
}

function telaSemCadastro() {
  const t = {
    nao_encontrado: 'Não encontramos um cadastro com este e-mail.',
    mais_de_um: 'Este e-mail aparece em mais de um cadastro.',
    ocupado: 'O cadastro com este e-mail já está ligado a outro acesso.',
  }[S.vinculo] || 'Seu acesso ainda não está ligado a um cadastro.';
  render(`<div class="cartao"><h1>Quase lá</h1>${msg('info', t)}
    <p>Você entrou com o e-mail <b>${esc(S.user.email)}</b>. O que quer fazer?</p>
    <div class="drtacoes"><a class="btn" href="#/nao-sei-email">Já sou associado(a): achar meu cadastro</a>
      <a class="btn sec" href="#/associe-se">Quero me associar</a></div>
    <p class="suave" style="margin-top:14px">Se preferir, fale com a secretaria: secretaria@satedpr.org.br.</p></div>`);
}

async function telaMinha() {
  if (!S.pessoa) return telaSemCadastro();
  const p = S.pessoa;
  const [{ data: sit }, { data: drt }, { data: pags }, { data: ped }, { data: interesse }] = await Promise.all([
    sb.from('situacao_associado').select('*').eq('pessoa_id', p.id).maybeSingle(),
    sb.from('drt_numero').select('*').eq('pessoa_id', p.id).order('data_emissao', { ascending: false, nullsFirst: false }),
    sb.from('pagamentos').select('*').eq('pessoa_id', p.id).order('data', { ascending: false }),
    sb.from('pedidos_carteirinha').select('*').eq('pessoa_id', p.id).order('criado_em', { ascending: false }),
    sb.from('interesse_carteirinha').select('*').eq('pessoa_id', p.id).maybeSingle(),
  ]);
  const { data: pedDrt } = await sb.from('drt_correcao').select('*').eq('pessoa_id', p.id).order('criado_em', { ascending: false });
  const { data: amigo } = await sb.from('amigos_sated').select('*').eq('pessoa_id', p.id).maybeSingle();
  const [{ data: est }, { data: infs }] = await Promise.all([
    sb.rpc('estado_temporaria', { pid: p.id }),
    sb.from('v_pagamento_informado').select('*').eq('pessoa_id', p.id).eq('estado', 'aberto').order('criado_em', { ascending: false }).limit(1),
  ]);
  const drtOk = drtsConferidos(drt);
  const drtCart = (i) => (amigo ? { amigo: true } : drtOk[i] || (drt?.length || pedDrt?.some((x) => x.status === 'aguardando') ? DRT_CONFERINDO : undefined));
  const emDia = sit?.situacao === 'Em dia';
  const temp = !emDia && est === 'temporaria';
  const bloq = !emDia && est === 'bloqueado';
  const ativo = emDia || temp;
  const sitCart = temp ? { ...sit, situacao: 'Temporária', temporaria: true } : sit;
  const inf = infs?.[0];
  let foto = null; // endereço (data URL) da foto, ou null para mostrar as iniciais
  const temDrt = !amigo && (drt || []).some((d) => d.numero);
  const voto = C.assembleia && hoje() <= C.assembleia && emDia && temDrt ? C.assembleia : null;
  const falta = emDia && !sit?.isento && sit?.valido_ate ? diasAte(sit.valido_ate) : null;
  const vencida = !ativo && !bloq && ['Inadimplente', 'Inativo'].includes(sit?.situacao);
  render(`
  <h1>Olá, ${esc(p.nome_social || p.nome_artistico || p.nome)}</h1>
  ${ativo ? '' : `<div class="cartao situacao"><div class="linha">
    <div><div class="suave">Situação</div>${bloq ? selo('Suspensa') : seloSit(sit?.situacao || 'Nunca associado')}</div>
    ${sit?.valido_ate ? `<div><div class="suave">Valeu até</div><b>${mesAno(sit.valido_ate)}</b></div>` : ''}
    ${vencida || !sit?.situacao || sit.situacao === 'Nunca associado' ? '<div style="text-align:right"><button class="btn ok" id="irpagar" style="margin-top:0">Renovar agora</button></div>' : ''}
  </div>
  ${sit?.situacao === 'Inadimplente' ? msg('info', 'Sua associação venceu há menos de 90 dias. Para voltar, basta pagar a mensalidade ou a anuidade.') : ''}
  ${sit?.situacao === 'Inativo' ? msg('info', 'Sua associação venceu há mais de 90 dias. Para voltar, é preciso pagar a reassociação e a mensalidade ou anuidade.') : ''}
  ${bloq ? msg('erro', BLOQUEIO_TXT) : ''}
  </div>`}
  ${temp ? msg('ok', 'Recebemos o aviso do seu pagamento. Você já tem uma carteirinha temporária, que vale até a tesouraria confirmar o crédito.') : ''}
  ${falta != null && falta <= 30 ? msg('info', `Sua associação vale até ${dataBR(sit.valido_ate)}. Renove até essa data para continuar com a carteirinha${C.assembleia && hoje() <= C.assembleia ? ' e o direito a voto' : ''}.`) + '<p style="text-align:center;margin-top:-4px"><button class="btn ok" id="irpagar" style="margin-top:0">Renovar agora</button></p>' : ''}
  ${ativo && !amigo && !drtOk.length && drt?.length ? msg('info', 'Seu DRT está em conferência pela secretaria. O número aparece na carteirinha assim que for conferido.') : ''}
  ${ativo && !amigo && drtOk.length > 1 ? `<div style="text-align:center;margin-bottom:12px"><label for="seldrt">Qual DRT mostrar?</label>
     <select id="seldrt" style="max-width:420px">${drtOk.map((d, i) => `<option value="${i}">${esc(d.numero || 'sem número')} · ${esc(d.tipo || '')} · ${esc((d.funcoes || '').slice(0, 50))}</option>`).join('')}</select></div>` : ''}
  <div id="cart">${ativo ? carteirinhaHTML(p, sitCart, drtCart(0), { voto, foto }) : bloq ? msg('erro', 'Carteirinha suspensa até a conferência com a tesouraria.') : msg('info', 'A carteirinha digital fica disponível enquanto a associação estiver em dia. Pague abaixo e receba na hora uma carteirinha temporária.')}</div>
  ${temp ? `<p class="suave" style="text-align:center">${esc(AVISO_TEMP)}</p>` : ''}
  ${ativo ? '<div id="fotoctl" class="fotoctl"></div>' : ''}
  ${voto ? '<p class="suave" style="text-align:center">A situação de quem vota é conferida antes do início da assembleia.</p>' : ''}
  ${ativo ? `<p class="suave" style="text-align:center">Quem ler o QR code vê só seu nome, o DRT mostrado, as funções e a situação do dia.</p>
     <div style="text-align:center;display:flex;gap:10px;justify-content:center;flex-wrap:wrap"><button class="btn ok" id="cheia">Ver em tela cheia</button><button class="btn sec" id="pdfcel">Baixar carteirinha</button><button class="btn sec" id="compart" hidden>Compartilhar</button>${C.carteirinhaFisica ? '<button class="btn sec" id="pedir">Pedir carteirinha física</button>' : ''}</div>` : ''}
  ${ativo ? '<p class="suave" style="text-align:center">A carteirinha baixada tem frente e verso, abre no celular e pode ser enviada por WhatsApp ou e-mail. <a href="#" id="pdf">Versão para imprimir (frente e verso numa folha)</a></p>' : ''}
  <div id="rped"></div>
  ${ped?.length ? `<p class="suave">Pedidos de carteirinha: ${ped.map((x) => `${esc(x.tipo)} · ${esc(x.status)} · ${dataBR(x.criado_em)}`).join('; ')}</p>` : ''}

  <div id="meudrt">${drtHTML(drt, pedDrt)}</div>

  <h2>Carteirinha física com foto</h2>
  <div class="cartao" id="interesse">${interesseHTML(interesse)}</div>

  <h2 id="pagar">${ativo ? 'Pagar' : 'Renovar'}</h2>
  ${temp ? `<div class="cartao">${msg('info', inf ? `Você avisou o pagamento de ${PRODUTOS.find((x) => x.id === inf.produto)?.nome || 'associação'} em ${dataBR(inf.criado_em)}. Ele está em conferência pela tesouraria.` : 'Você avisou um pagamento, que está em conferência pela tesouraria.')}<p class="suave">${esc(AVISO_VOTO)}</p></div>`
    : bloq ? `<div class="cartao">${msg('erro', BLOQUEIO_TXT)}<p><a class="btn" href="mailto:tesouraria@satedpr.org.br?subject=${encodeURIComponent('Pagamento não confirmado – ' + p.id)}">Escrever para a tesouraria</a></p></div>`
    : '<div id="fluxo"></div>'}

  <h2>Meus pagamentos</h2>
  <div class="cartao">${tabelaPagamentos(pags, false)}</div>

  <h2>Meus dados</h2>
  <div class="cartao"><div class="linha">
    <div><div class="suave">Nome</div>${esc(p.nome)}</div><div><div class="suave">Nome artístico</div>${esc(p.nome_artistico || '—')}</div>
  </div><div class="linha" style="margin-top:10px">
    <div><div class="suave">E-mail</div>${esc(p.email || '—')}</div><div><div class="suave">Celular</div>${esc(p.celular || '—')}</div>
    <div><div class="suave">Cidade</div>${esc([p.cidade, p.uf].filter(Boolean).join('/') || '—')}</div>
  </div><p class="suave">Para corrigir algum dado, fale com a secretaria.</p></div>`);

  const sel = document.getElementById('seldrt');
  const redesenharCart = () => { if (ativo) document.getElementById('cart').innerHTML = carteirinhaHTML(p, sitCart, drtCart(sel ? +sel.value : 0), { voto, foto }); };
  if (sel) sel.onchange = redesenharCart;
  if (ativo) ligarFoto(p, document.getElementById('fotoctl'), (f) => { foto = f; redesenharCart(); });
  const ir = document.getElementById('irpagar');
  if (ir) ir.onclick = () => document.getElementById('pagar').scrollIntoView({ behavior: 'smooth' });
  const bpdf = document.getElementById('pdf');
  if (bpdf) bpdf.onclick = async (ev) => {
    ev.preventDefault();
    try { await baixarPDF(p, sitCart, drtCart(sel ? +sel.value : 0), foto); } catch (e) { document.getElementById('rped').innerHTML = erro(e); }
  };
  const bcel = document.getElementById('pdfcel'), bcomp = document.getElementById('compart');
  const bch = document.getElementById('cheia');
  if (bch) bch.onclick = async () => { bch.disabled = true; try { await carteirinhaTelaCheia(p, sitCart, drtCart(sel ? +sel.value : 0), foto); } catch (e) { document.getElementById('rped').innerHTML = erro(e); } bch.disabled = false; };
  const gerarCel = () => carteirinhaCelularPDF(p, sitCart, drtCart(sel ? +sel.value : 0), foto);
  if (bcel) bcel.onclick = async () => {
    bcel.disabled = true;
    try { const { doc, nome } = await gerarCel(); doc.save(nome); } catch (e) { document.getElementById('rped').innerHTML = erro(e); }
    bcel.disabled = false;
  };
  // Compartilhar: abre a lista de aplicativos do celular (WhatsApp, e-mail…) já com a carteirinha anexada
  if (bcomp && navigator.canShare && navigator.canShare({ files: [new File([''], 'a.pdf', { type: 'application/pdf' })] })) {
    bcomp.hidden = false;
    bcomp.onclick = async () => {
      bcomp.disabled = true;
      try {
        const { doc, nome } = await gerarCel();
        await navigator.share({ files: [new File([doc.output('blob')], nome, { type: 'application/pdf' })], title: 'Carteirinha SATED/PR' });
      } catch (e) { if (e?.name !== 'AbortError') document.getElementById('rped').innerHTML = erro(e); }
      bcomp.disabled = false;
    };
  }
  const bp = document.getElementById('pedir');
  if (bp) bp.onclick = async () => {
    bp.disabled = true;
    const { error } = await sb.from('pedidos_carteirinha').insert({ pessoa_id: p.id, tipo: 'física' });
    document.getElementById('rped').innerHTML = error ? erro(error) : msg('ok', 'Pedido registrado. A secretaria avisa quando estiver pronta.');
  };
  ligarInteresse(p);
  ligarDrt(p, drt);
  const fl = document.getElementById('fluxo');
  if (fl) {
    const situ = sit?.situacao || 'Nunca associado';
    fluxoPagamento(fl, {
      chave: p.id, produtos: PRODUTOS, indicados: PRODUTOS.filter((x) => x.para.includes(situ)).map((x) => x.id), txid: p.id, pasta: p.id,
      taxa: ['Inativo', 'Nunca associado'].includes(situ),
      informar: (d) => sb.rpc('informar_pagamento', { d }),
      feito: () => telaMinha(),
    });
  }
}

// ---------- conferência de DRT pelo associado (pend. 13) ----------
const tipoPorNumero = (n) => { const x = parseInt(String(n || '').replace(/\D/g, ''), 10); return x >= 18000 && x <= 19999 ? 'Técnico' : 'Artista'; };
function drtHTML(drt, pedidos) {
  drt = drt || []; pedidos = pedidos || [];
  const aberto = (id) => pedidos.find((x) => x.status === 'aguardando' && (x.drt_numero_id || 0) === (id || 0));
  const aValidar = drt.filter((d) => !d.validado && !aberto(d.id));
  const recusados = pedidos.filter((x) => x.status === 'recusado' && x.resposta).slice(0, 2);
  const linha = (d) => {
    const pd = aberto(d.id);
    return `<div class="drtlinha"><div><b>${esc(d.numero || 'sem número')}</b> <span class="suave">${esc(d.tipo || '')}</span>
      <div class="suave">${esc(d.funcoes || 'funções não registradas')} · emissão ${dataBR(d.data_emissao)}</div></div>
      <div class="drtacoes">${d.validado ? '<span class="tag ok">Conferido</span>'
        : pd ? `<span class="tag">Enviado em ${dataBR(pd.criado_em)} · aguardando a secretaria</span>`
        : `<button class="btn ok drtok" data-id="${d.id}">Está certo</button><button class="btn sec drtfix" data-id="${d.id}">Corrigir</button>`}</div></div>`;
  };
  const novoAberto = aberto(null);
  return `<div class="cartao${aValidar.length ? ' alerta' : ''}">
    <h3 style="margin:0 0 6px">Seu DRT</h3>
    ${aValidar.length ? '<p><b>Confira seu DRT.</b> Alguns dados vieram incompletos dos cadastros antigos. Confirme ou corrija para a secretaria validar.</p>' : ''}
    ${drt.length ? drt.map(linha).join('') : '<p class="suave">Nenhum DRT registrado no seu cadastro.</p>'}
    ${recusados.map((x) => msg('info', 'Resposta da secretaria: ' + x.resposta)).join('')}
    <p style="margin:10px 0 0">${novoAberto ? `<span class="tag">Novo DRT enviado em ${dataBR(novoAberto.criado_em)} · aguardando a secretaria</span>`
      : `<a href="#" id="drtnovo">${drt.length ? 'Tenho outro DRT que não aparece aqui' : 'Tenho DRT e quero informar'}</a>`}</p>
    <div id="drtform"></div><div id="drtres"></div></div>`;
}
function ligarDrt(p, drt) {
  const box = document.getElementById('meudrt'); if (!box) return;
  const recarregar = async () => {
    const [{ data: d2 }, { data: pd }] = await Promise.all([
      sb.from('drt_numero').select('*').eq('pessoa_id', p.id).order('data_emissao', { ascending: false, nullsFirst: false }),
      sb.from('drt_correcao').select('*').eq('pessoa_id', p.id).order('criado_em', { ascending: false }),
    ]);
    box.innerHTML = drtHTML(d2, pd); ligarDrt(p, d2);
  };
  const enviar = async (reg) => {
    const { error } = await sb.from('drt_correcao').insert({ pessoa_id: p.id, ...reg });
    if (error) { document.getElementById('drtres').innerHTML = /duplicate|um_aberto/.test(error.message) ? msg('info', 'Já existe um pedido aguardando a secretaria.') : erro(error); return false; }
    await recarregar();
    document.getElementById('drtres').innerHTML = msg('ok', 'Enviado. A secretaria vai conferir no registro do SATED.');
    return true;
  };
  const formulario = (d) => {
    const f = document.getElementById('drtform');
    f.innerHTML = `<form id="fdrt" class="drtform">
      <div class="linha"><div><label>Número do DRT</label><input id="dn" inputmode="numeric" maxlength="12" value="${esc(d?.numero || '')}" required></div>
      <div><label>Data de emissão (se souber)</label><input id="dd" type="date" max="${hoje()}" value="${esc(d?.data_emissao || '')}"></div></div>
      <label>Funções que constam no DRT</label><input id="df" maxlength="300" placeholder="Ex.: Ator, Iluminador" value="${esc(d?.funcoes || '')}">
      <label>Algo mais? (opcional)</label><textarea id="dm" rows="2" maxlength="1000"></textarea>
      <div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn" type="submit">Enviar para a secretaria</button><button class="btn sec" type="button" id="dcanc">Cancelar</button></div></form>`;
    document.getElementById('dcanc').onclick = () => { f.innerHTML = ''; };
    document.getElementById('fdrt').onsubmit = async (e) => {
      e.preventDefault(); const b = e.target.querySelector('button[type=submit]'); b.disabled = true;
      const ok = await enviar({ drt_numero_id: d?.id || null, pedido: d ? 'corrigir' : 'novo',
        numero_informado: v('dn') || null, funcoes_informadas: v('df') || null, data_informada: v('dd') || null, mensagem: v('dm') || null });
      if (!ok) b.disabled = false;
    };
    f.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  box.querySelectorAll('button.drtok').forEach((b) => (b.onclick = async () => {
    b.disabled = true; const d = drt.find((x) => String(x.id) === b.dataset.id);
    if (!(await enviar({ drt_numero_id: d.id, pedido: 'confirmar', numero_informado: d.numero, funcoes_informadas: d.funcoes, data_informada: d.data_emissao }))) b.disabled = false;
  }));
  box.querySelectorAll('button.drtfix').forEach((b) => (b.onclick = () => formulario(drt.find((x) => String(x.id) === b.dataset.id))));
  const ln = document.getElementById('drtnovo');
  if (ln) ln.onclick = (e) => { e.preventDefault(); formulario(null); };
}

async function telaDrt() {
  if (!podeVerTodos()) return render(msg('erro', 'Acesso restrito à secretaria e à tesouraria.'));
  const { data, error } = await sb.from('drt_correcao').select('*, pessoas(nome), drt_numero(numero,tipo,funcoes,data_emissao)').eq('status', 'aguardando').order('criado_em');
  if (error) return render(erro(error));
  const nomePedido = { confirmar: 'Confirmou que está certo', corrigir: 'Pediu correção', novo: 'Informou DRT novo' };
  render(`<h1>DRT enviados pelos associados</h1>
  <p class="suave">Confira no registro (planilha REGISTROS PROFISSIONAIS) antes de aplicar. Ao aplicar, o DRT fica marcado como conferido e aparece assim na carteirinha.</p>
  ${data.length ? data.map((g) => { const a = g.drt_numero || {}; const n = g.numero_informado || a.numero || '';
    return `<div class="cartao" data-id="${g.id}">
    <div class="linha"><div><b><a href="#/pessoa/${esc(g.pessoa_id)}">${esc(g.pessoas?.nome || g.pessoa_id)}</a></b> <span class="suave">${esc(g.pessoa_id)}</span><div class="suave">${esc(nomePedido[g.pedido])} em ${dataBR(g.criado_em)}</div></div>
    <div><div class="suave">Como está hoje</div>${g.drt_numero_id ? `${esc(a.numero || 'sem número')} · ${esc(a.tipo || '')}<div class="suave">${esc(a.funcoes || '—')} · ${dataBR(a.data_emissao)}</div>` : '<span class="suave">(DRT novo)</span>'}</div></div>
    ${g.mensagem ? msg('info', 'Mensagem: ' + g.mensagem) : ''}
    <div class="linha"><div><label>Número</label><input class="n" value="${esc(n)}"></div>
      <div><label>Tipo</label><select class="t">${['Artista', 'Técnico'].map((t) => `<option${t === (g.numero_informado ? tipoPorNumero(n) : a.tipo || tipoPorNumero(n)) ? ' selected' : ''}>${t}</option>`).join('')}</select></div>
      <div><label>Emissão</label><input class="d" type="date" value="${esc(g.data_informada || a.data_emissao || '')}"></div></div>
    <label>Funções</label><input class="f" value="${esc(g.funcoes_informadas || a.funcoes || '')}">
    ${ehTesouraria() ? `<label>Resposta ao associado (aparece para a pessoa se recusar)</label><input class="r2">
    <button class="btn ok">Aplicar e marcar como conferido</button> <button class="btn sec no">Recusar</button>` : ''}<div class="r"></div></div>`; }).join('') : msg('info', 'Nenhum pedido aguardando.')}`);
  if (!ehTesouraria()) { $app.querySelectorAll('.cartao[data-id] input, .cartao[data-id] select').forEach((x) => (x.disabled = true)); return; }
  $app.querySelectorAll('.cartao[data-id]').forEach((c) => {
    const g = data.find((x) => String(x.id) === c.dataset.id);
    const val = (sel) => c.querySelector(sel).value.trim() || null;
    const fechar = async (status) => {
      const { error } = await sb.from('drt_correcao').update({ status, resposta: val('.r2'), resolvido_em: new Date().toISOString(), resolvido_por: S.user.id }).eq('id', g.id);
      return error;
    };
    c.querySelector('button.ok').onclick = async () => {
      if (!val('.n')) { c.querySelector('.r').innerHTML = msg('erro', 'Informe o número do DRT antes de marcar como conferido.'); return; }
      c.querySelectorAll('button').forEach((b) => (b.disabled = true));
      const reg = { numero: val('.n'), tipo: val('.t'), funcoes: val('.f'), data_emissao: val('.d'), validado: true };
      const nota = `conferido pela secretaria em ${dataBR(hoje())} (pedido ${g.id})`;
      let r;
      if (g.drt_numero_id) r = await sb.from('drt_numero').update({ ...reg, observacao: nota }).eq('id', g.drt_numero_id);
      else r = await sb.from('drt_numero').insert({ ...reg, pessoa_id: g.pessoa_id, fonte: 'App (associado)', observacao: nota });
      const e2 = r.error || (await fechar('aplicado'));
      c.querySelector('.r').innerHTML = e2 ? erro(e2) : msg('ok', 'Aplicado. DRT conferido.');
      if (e2) c.querySelectorAll('button').forEach((b) => (b.disabled = false));
    };
    c.querySelector('button.no').onclick = async () => {
      if (!val('.r2')) { c.querySelector('.r').innerHTML = msg('erro', 'Escreva uma resposta para a pessoa antes de recusar.'); return; }
      c.querySelectorAll('button').forEach((b) => (b.disabled = true));
      const e2 = await fechar('recusado');
      c.querySelector('.r').innerHTML = e2 ? erro(e2) : msg('ok', 'Recusado. A pessoa vê sua resposta.');
    };
  });
}

// Carteirinha na tela: frente e verso desenhados em canvas; toque vira o cartão.
let seqCart = 0;
function carteirinhaHTML(p, sit, drt, extra = {}) {
  const id = 'cart' + ++seqCart;
  setTimeout(async () => {
    const box = document.getElementById(id); if (!box) return;
    try {
      const { f, v } = await carteirinhaPNG(p, sit, drt, extra.foto || null, { url: extra.url, rodape: extra.rodape });
      if (!document.getElementById(id)) return;
      box.querySelector('.cv-f').src = f.cv.toDataURL('image/png');
      box.querySelector('.cv-v').src = v.cv.toDataURL('image/png');
      box.querySelector('.cv-v').alt = `Verso da carteirinha: ${v.palavra}`;
      box.classList.add('pronta');
    } catch (e) { console.error(e); box.outerHTML = msg('erro', 'Não foi possível desenhar a carteirinha. Recarregue a página.'); return; }
    const dica = box.nextElementSibling;
    const virar = () => { const v = box.classList.toggle('virada'); if (dica?.classList.contains('cv-dica')) dica.textContent = v ? 'Toque na carteirinha para ver a frente' : 'Toque na carteirinha para ver o verso'; };
    box.onclick = virar;
    box.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); virar(); } };
  });
  const desc = `Carteirinha de ${nomeCarteirinha(p)}${drt?.amigo ? ', Amigo do SATED' : drt?.numero ? `, DRT ${drt.numero}` : ''}, ${sit?.temporaria ? 'temporária, aguardando confirmação' : `em dia até ${mesAno(sit?.valido_ate)}`}`;
  return `<div class="cartvira" id="${id}" role="button" tabindex="0" aria-label="${esc(desc)}. Toque para virar.">
    <div class="cv-in"><img class="cv-f" alt="${esc(desc)}"><img class="cv-v" alt="Verso da carteirinha"></div></div>
    <p class="cv-dica">Toque na carteirinha para ver o verso</p>
    ${extra.voto ? `<p style="text-align:center;margin:4px 0 0"><span class="voto">Apto(a) a votar · assembleia de ${dataBR(extra.voto).slice(0, 5)}</span></p>` : ''}`;
}

// ---------- PDFs da carteirinha (jsPDF carregado sob demanda) ----------
function carregarScript(src) {
  return new Promise((ok, falha) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => falha(new Error('Não foi possível carregar o gerador de PDF.')); document.head.appendChild(s); });
}
// ---------- foto da carteirinha: selfie ou arquivo, recorte quadrado no centro, guardada na pasta da própria pessoa ----------
const caminhoFoto = (p) => `${p.id}/foto.jpg`;
const blobParaDataURL = (b) => new Promise((ok, falha) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = falha; r.readAsDataURL(b); });
async function recortarFoto(arq, lado = 600) {
  const bmp = await createImageBitmap(arq, { imageOrientation: 'from-image' });
  const q = Math.min(bmp.width, bmp.height), sx = (bmp.width - q) / 2, sy = Math.max(0, (bmp.height - q) / 2 - (bmp.height > bmp.width ? q * 0.08 : 0)); // em foto em pé, sobe um pouco para pegar o rosto
  const cv = document.createElement('canvas'); cv.width = cv.height = lado;
  cv.getContext('2d').drawImage(bmp, sx, sy, q, q, 0, 0, lado, lado);
  return new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.85));
}
async function ligarFoto(p, box, mudou) {
  if (!box) return;
  const celular = window.matchMedia('(pointer: coarse)').matches;
  let tem = false;
  const desenhar = (aviso = '') => {
    box.innerHTML = `<div class="drtacoes" style="justify-content:center">
      ${celular ? `<button type="button" class="btn sec" data-a="selfie">${tem ? 'Tirar outra selfie' : 'Tirar selfie'}</button>` : ''}
      <button type="button" class="btn sec" data-a="arq">${tem ? 'Trocar foto' : celular ? 'Escolher da galeria' : 'Adicionar foto'}</button>
      ${tem ? '<button type="button" class="btn sec no" data-a="tirar">Remover foto</button>' : ''}</div>${aviso}`;
    box.querySelectorAll('button[data-a]').forEach((b) => (b.onclick = async () => {
      if (b.dataset.a === 'tirar') {
        const { error } = await sb.storage.from('fotos').remove([caminhoFoto(p)]);
        if (error) return desenhar(erro(error));
        tem = false; mudou(null); return desenhar();
      }
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
      if (b.dataset.a === 'selfie') inp.capture = 'user';
      inp.style.display = 'none'; document.body.appendChild(inp);
      inp.onchange = async () => {
        const f = inp.files[0]; inp.remove(); if (!f) return;
        box.innerHTML = '<div class="anexo-st" style="justify-content:center"><span class="gira"></span> Enviando a foto…</div>';
        try {
          const blob = await recortarFoto(f);
          const up = await sb.storage.from('fotos').upload(caminhoFoto(p), blob, { contentType: 'image/jpeg', upsert: true, cacheControl: '0' });
          if (up.error) throw up.error;
          tem = true; mudou(await blobParaDataURL(blob)); desenhar();
        } catch (e) { console.error(e); desenhar(msg('erro', `Não foi possível usar esta foto (${e?.message || e}). Tente outra foto ou tire uma selfie.`)); }
      };
      inp.click();
    }));
  };
  desenhar();
  const { data } = await sb.storage.from('fotos').download(caminhoFoto(p)).catch(() => ({}));
  if (data && data.size) { tem = true; mudou(await blobParaDataURL(data)); desenhar(); }
}

// ---------- carteirinha: frente (roxo limpo) e verso (letreiro), desenhadas em canvas 1712 × 1080 (proporção de cartão, 85,6 × 54 mm) ----------
function carregarImagem(src) { return new Promise((ok, falha) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => falha(new Error('Não foi possível ler a foto.')); im.src = src; }); }
const nomeBonito = (t) => String(t || '').toLowerCase().replace(/(^|[\s/·,(-])([a-zà-ú])(?=[a-zà-ú]{2})/g, (m, a, b) => a + b.toUpperCase());
// Funções no formato de frase: "CONTRA REGRA / CENOTECNICO" vira "Contra regra, cenotecnico".
const funcoesFrase = (t) => { const x = String(t || '').split(/\s*[\/,·|]\s*/).filter(Boolean).map((f) => f.toLowerCase()).join(', '); return x.charAt(0).toUpperCase() + x.slice(1); };
const CART = { W: 1712, H: 1080, F: '"Plus Jakarta Sans", system-ui, sans-serif', ROXO_ESC: '#2e0c45', AMARELO: '#f5be33', LILAS: '#d9c8ea',
  SIND: 'Sindicato dos Artistas e Técnicos em Espetáculos de Diversões do Paraná' };
const urlCarteirinha = (p, drt) => `${location.origin}${location.pathname}#/v/${p.carteirinha_token}${drt?.id ? '/' + drt.id : ''}`;
// palavra do verso: segue o DRT mostrado
// A carteirinha só mostra DRT que a secretaria conferiu. O que a pessoa digitou e ainda não foi conferido nunca aparece.
const DRT_CONFERINDO = { numero: 'em conferência' };
const drtsConferidos = (lista) => (lista || []).filter((d) => d.validado && d.numero);
const palavraVerso = (drt) => drt?.amigo ? 'AMIGO(A)' : drt?.tipo === 'Técnico' ? 'TÉCNICO(A)' : drt?.tipo === 'Artista' ? 'ARTISTA' : 'ASSOCIADO(A)';
async function fontesCarteirinha() { await Promise.all(['500 30px', '600 30px', '700 30px', '800 30px'].map((f) => document.fonts.load(`${f} "Plus Jakarta Sans"`))).catch(() => {}); }
function telaCart(quadrado) {
  const { W, H, F } = CART, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d');
  const u = { c, cv,
    caixa: (x, y, w, h, r) => { c.beginPath(); c.roundRect(x, y, w, h, r); },
    texto: (t, x, y, fonte, cor, al = 'left', esp = 0) => { c.font = fonte; c.fillStyle = cor; c.textAlign = al; c.letterSpacing = esp + 'px'; c.fillText(t, x, y); c.letterSpacing = '0px'; },
    quebrar: (t, fonte, larg, max) => { c.font = fonte; const L = []; let a = '';
      for (const p of String(t || '').split(/\s+/)) { const x = a ? a + ' ' + p : p; if (c.measureText(x).width <= larg || !a) a = x; else { L.push(a); a = p; } }
      if (a) L.push(a); if (L.length > max) { L.length = max; let z = L[max - 1]; while (z.length > 1 && c.measureText(z + '…').width > larg) z = z.slice(0, -1); L[max - 1] = z + '…'; } return L; },
    ajustar: (t, peso, max, min, larg) => { let s = max; c.font = `${peso} ${s}px ${F}`; while (s > min && c.measureText(t).width > larg) { s -= 2; c.font = `${peso} ${s}px ${F}`; } return s; },
  };
  u.caixa(0, 0, W, H, quadrado ? 0 : 56); c.clip(); // na versão para imprimir, cantos retos (o corte arredonda)
  return u;
}
// Frente: fundo roxo, selo amarelo com a validade, foto redonda, nome, DRT e QR code.
async function desenharCarteirinha(p, sit, drt, foto, extra = {}) {
  const { W, H, F, ROXO_ESC, AMARELO, LILAS } = CART;
  await fontesCarteirinha();
  const u = telaCart(extra.quadrado), c = u.c;
  const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#6a2287'); g.addColorStop(1, ROXO_ESC); c.fillStyle = g; c.fillRect(0, 0, W, H);
  c.fillStyle = 'rgba(255,255,255,.05)'; c.beginPath(); c.arc(W - 120, -60, 420, 0, 7); c.fill();
  try { const lg = await carregarImagem('logo-branco.png?v=1'); c.drawImage(lg, 74, 66, 104 * lg.width / lg.height, 104); }
  catch { u.texto('SATED/PR', 76, 150, `800 60px ${F}`, '#fff'); }
  // selo de situação
  const selo = sit?.temporaria ? 'TEMPORÁRIA · AGUARDANDO CONFIRMAÇÃO' : `EM DIA ATÉ ${mesAno(sit?.valido_ate)}`;
  c.font = `800 30px ${F}`; c.letterSpacing = '2px'; const sw = c.measureText(selo).width + 64; c.letterSpacing = '0px';
  c.fillStyle = AMARELO; u.caixa(W - 76 - sw, 82, sw, 68, 34); c.fill();
  u.texto(selo, W - 76 - sw / 2, 128, `800 30px ${F}`, ROXO_ESC, 'center', 2);
  // foto redonda (ou iniciais) com aro amarelo
  const FX = 76, FY = 330, FL = 400;
  c.save(); c.beginPath(); c.arc(FX + FL / 2, FY + FL / 2, FL / 2, 0, 7); c.clip();
  if (foto) { const im = await carregarImagem(foto); const s = Math.min(im.width, im.height); c.drawImage(im, (im.width - s) / 2, (im.height - s) / 2, s, s, FX, FY, FL, FL); }
  else { c.fillStyle = 'rgba(255,255,255,.1)'; c.fillRect(FX, FY, FL, FL); u.texto(iniciais(nomeCarteirinha(p)), FX + FL / 2, FY + FL / 2 + 38, `800 110px ${F}`, LILAS, 'center'); }
  c.restore(); c.strokeStyle = AMARELO; c.lineWidth = 8; c.beginPath(); c.arc(FX + FL / 2, FY + FL / 2, FL / 2 + 4, 0, 7); c.stroke();
  // nome, DRT e funções
  const QL = 360, QX = W - 76 - QL - 30, X = FX + FL + 64, LARG = QX - X - 60;
  const nome = nomeCarteirinha(p), tn = u.ajustar(nome, 800, 76, 50, LARG);
  const LN = u.quebrar(nome, `800 ${tn}px ${F}`, LARG, 2); let y = FY + 90 + tn * 0.5;
  LN.forEach((l, k) => u.texto(l, X - 3, y + k * (tn + 4), `800 ${tn}px ${F}`, '#fff')); y += (LN.length - 1) * (tn + 4);
  if (drt?.amigo) { y += 72; u.texto('Amigo do SATED', X, y, `700 44px ${F}`, AMARELO); }
  else {
    y += 76; u.texto(`DRT ${drt?.numero || '—'}`, X, y, `800 50px ${F}`, AMARELO);
    if (drt?.tipo) { c.font = `800 50px ${F}`; const w = c.measureText(`DRT ${drt?.numero || '—'}`).width; u.texto('· ' + drt.tipo, X + w + 18, y, `600 34px ${F}`, LILAS); }
    if (drt?.funcoes) u.quebrar(funcoesFrase(drt.funcoes), `500 33px ${F}`, LARG, 2).forEach((l) => { y += 48; u.texto(l, X, y, `500 33px ${F}`, LILAS); });
  }
  // QR code
  const url = extra.url || urlCarteirinha(p, drt);
  const QY = 345, qb = { x: QX - 30, y: QY - 30, l: QL + 60 };
  c.fillStyle = '#fff'; u.caixa(qb.x, qb.y, qb.l, qb.l, 34); c.fill();
  const q = qrcode(0, 'M'); q.addData(url); q.make();
  const n = q.getModuleCount(), m = Math.floor(QL / n), lq = m * n, ox = QX + (QL - lq) / 2, oy = QY + (QL - lq) / 2;
  c.fillStyle = ROXO_ESC; for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) c.fillRect(ox + k * m, oy + r * m, m, m);
  // rodapé
  c.fillStyle = 'rgba(255,255,255,.14)'; c.fillRect(76, H - 170, W - 152, 2);
  u.texto(extra.rodape || `Matrícula ${p.id}`, 76, H - 98, `700 30px ${F}`, '#fff');
  u.texto(CART.SIND, 76, H - 56, `500 24px ${F}`, 'rgba(217,200,234,.7)');
  u.texto('Leia o QR para conferir a situação de hoje', W - 76, H - 98, `600 26px ${F}`, LILAS, 'right');
  return { cv: u.cv, qr: qb, url, W, H };
}
// Verso: letreiro de teatro. Fundo roxo, ARTISTA / TÉCNICO(A) / AMIGO(A) aceso em amarelo, repetido em contorno acima e abaixo.
async function desenharVerso(drt, extra = {}) {
  const { W, H, F, ROXO_ESC, AMARELO } = CART;
  await fontesCarteirinha();
  const u = telaCart(extra.quadrado), c = u.c;
  c.fillStyle = ROXO_ESC; c.fillRect(0, 0, W, H);
  const t = palavraVerso(drt);
  c.font = `800 400px ${F}`; c.letterSpacing = '-4px'; const s = 400 * (W * 0.86) / c.measureText(t).width, passo = s * 0.86;
  c.font = `800 ${s}px ${F}`; c.textAlign = 'center';
  const meio = H / 2 + s * 0.34;
  for (let k = -3; k <= 3; k++) {
    const y = meio + k * passo, x = W / 2 + (k % 2 ? s * 0.5 : 0);
    if (k === 0) { c.fillStyle = AMARELO; c.fillText(t, W / 2, y); }
    else { c.strokeStyle = 'rgba(245,190,51,.45)'; c.lineWidth = 3; c.strokeText(t + '  ' + t, x, y); }
  }
  c.letterSpacing = '0px';
  c.fillStyle = ROXO_ESC; c.fillRect(0, H - 140, W, 140);
  u.texto('SATED/PR · ' + CART.SIND, W / 2, H - 80, `600 28px ${F}`, AMARELO, 'center');
  return { cv: u.cv, W, H, palavra: t };
}
async function carteirinhaPNG(p, sit, drt, foto, extra = {}) {
  const [f, v] = await Promise.all([desenharCarteirinha(p, sit, drt, foto, extra), desenharVerso(drt, extra)]);
  return { f, v };
}
// PDF para o celular: cartão do tamanho real, página 1 = frente, página 2 = verso
async function carteirinhaCelularPDF(p, sit, drt, foto, extra = {}) {
  if (!window.jspdf) await carregarScript('https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js');
  const { f, v } = await carteirinhaPNG(p, sit, drt, foto, extra);
  const LP = 85.6, AP = LP * f.H / f.W, k = LP / f.W;
  const doc = new window.jspdf.jsPDF({ unit: 'mm', format: [AP, LP], orientation: 'landscape' });
  const jpg = (cv) => { const br = document.createElement('canvas'); br.width = cv.width; br.height = cv.height; // cantos sobre fundo branco
    const cb = br.getContext('2d'); cb.fillStyle = '#fff'; cb.fillRect(0, 0, br.width, br.height); cb.drawImage(cv, 0, 0); return br.toDataURL('image/jpeg', 0.93); };
  doc.addImage(jpg(f.cv), 'JPEG', 0, 0, LP, AP);
  doc.link(f.qr.x * k, f.qr.y * k, f.qr.l * k, f.qr.l * k, { url: f.url });
  doc.addPage([AP, LP], 'landscape'); doc.addImage(jpg(v.cv), 'JPEG', 0, 0, LP, AP);
  return { doc, nome: `carteirinha-sated-${(drt?.numero || p.id || 'temporaria')}.pdf` };
}
// PDF para imprimir: frente e verso lado a lado, tamanho real, numa folha A4; recorta o contorno, dobra no meio e plastifica
async function baixarPDF(p, sit, drt, foto, extra = {}) {
  if (!window.jspdf) await carregarScript('https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js');
  const { f, v } = await carteirinhaPNG(p, sit, drt, foto, { ...extra, quadrado: true });
  const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
  const W = 85.6, H = 54, x = (210 - 2 * W) / 2, y = 40, k = W / f.W;
  doc.addImage(f.cv.toDataURL('image/jpeg', 0.93), 'JPEG', x, y, W, H);
  doc.addImage(v.cv.toDataURL('image/jpeg', 0.93), 'JPEG', x + W, y, W, H);
  doc.link(x + f.qr.x * k, y + f.qr.y * k, f.qr.l * k, f.qr.l * k, { url: f.url });
  // marcas de corte nos 4 cantos e na dobra
  doc.setDrawColor(150); doc.setLineWidth(0.2);
  const X2 = x + 2 * W, Y2 = y + H;
  [[x, y], [X2, y], [x, Y2], [X2, Y2]].forEach(([a, b]) => { const sx = a === x ? -1 : 1, sy = b === y ? -1 : 1;
    doc.line(a + sx * 2, b, a + sx * 8, b); doc.line(a, b + sy * 2, a, b + sy * 8); });
  doc.setLineDashPattern([1.2, 1.2], 0);
  doc.line(x + W, y - 8, x + W, y - 2); doc.line(x + W, Y2 + 2, x + W, Y2 + 8); // dobra
  doc.setLineDashPattern([], 0);
  doc.setTextColor(120); doc.setFont('helvetica', 'normal'); doc.setFontSize(7);
  doc.text('dobre aqui', x + W, y - 10, { align: 'center' });
  doc.setTextColor(90); doc.setFontSize(9);
  doc.text(['Carteirinha do SATED/PR · frente e verso em tamanho real.',
    'Imprima em 100% (sem "ajustar à página"). Recorte pelas marcas externas, dobre na linha do meio',
    'com a impressão para fora, cole e, se quiser, plastifique.',
    'A situação vale no momento em que o QR code for lido.', `Gerado em ${dataBR(hoje())}.`], 105, Y2 + 20, { align: 'center' });
  doc.save(`carteirinha-sated-${(drt?.numero || p.id || 'temporaria')}-imprimir.pdf`);
}
// carteirinha em tela cheia: deitada, ocupando a tela do celular; toque vira, ✕ fecha
async function carteirinhaTelaCheia(p, sit, drt, foto, extra = {}) {
  const { f, v } = await carteirinhaPNG(p, sit, drt, foto, extra);
  const fundo = document.createElement('div'); fundo.className = 'telacheia';
  fundo.innerHTML = `<div class="tc-cart cartvira" role="button" tabindex="0" aria-label="Carteirinha. Toque para virar."><div class="cv-in">
      <img class="cv-f" alt="Frente da carteirinha" src="${f.cv.toDataURL('image/png')}"><img class="cv-v" alt="Verso da carteirinha: ${esc(v.palavra)}" src="${v.cv.toDataURL('image/png')}"></div></div>
    <button type="button" class="tc-fechar" aria-label="Fechar">✕</button><span>Toque na carteirinha para virar</span>`;
  const cart = fundo.querySelector('.tc-cart');
  const ajustar = () => { const em_pe = innerHeight > innerWidth;
    const larg = em_pe ? Math.min(innerHeight * 0.9, innerWidth * 0.96 * f.W / f.H) : Math.min(innerWidth * 0.96, innerHeight * 0.88 * f.W / f.H);
    cart.style.width = larg + 'px'; cart.style.transform = `translate(-50%, -50%)${em_pe ? ' rotate(90deg)' : ''}`; };
  const fechar = () => { removeEventListener('resize', ajustar); removeEventListener('keydown', tecla); fundo.remove(); };
  const tecla = (e) => { if (e.key === 'Escape') fechar(); else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cart.classList.toggle('virada'); } };
  ajustar(); addEventListener('resize', ajustar); addEventListener('keydown', tecla);
  cart.onclick = () => cart.classList.toggle('virada');
  fundo.querySelector('.tc-fechar').onclick = fechar;
  fundo.onclick = (e) => { if (e.target === fundo) fechar(); };
  document.body.appendChild(fundo);
  fundo.querySelector('.tc-fechar').focus();
}

// ---------- interesse na carteirinha física (pesquisa de demanda) ----------
const OPC_PRECO = ['só grátis', 'até R$ 30', 'até R$ 50', 'mais de R$ 50'];
function interesseHTML(i) {
  const chip = (campo, v, rot) => `<button type="button" class="chip${i && i[campo] === v ? ' on' : ''}" data-c="${campo}" data-v="${esc(String(v))}">${esc(rot)}</button>`;
  if (!i) return `<p>O SATED/PR tem o projeto de voltar a emitir a <b>carteirinha física em PVC, com foto</b>, além da digital. Antes, queremos saber quantas pessoas têm interesse.</p>
    <button class="btn ok" id="querocart">Tenho interesse</button>
    <p class="suave">Não é compra nem compromisso: só entra na lista de interessados.</p>`;
  return `${msg('ok', 'Você está na lista de interesse da carteirinha física. Obrigado!')}
    <p style="margin-bottom:6px">Se quiser, ajude com mais duas respostas (opcional):</p>
    <label>Quanto você pagaria pela carteirinha física?</label>
    <div class="chips">${OPC_PRECO.map((v) => chip('quanto_pagaria', v, v)).join('')}</div>
    <label>Você assinaria a mensalidade ou a anuidade automática para receber a carteirinha sem custo?</label>
    <div class="chips">${chip('topa_anuidade', true, 'Sim')}${chip('topa_anuidade', false, 'Não')}</div>
    <p class="suave" style="margin-top:14px"><a href="#" id="saircart">Sair da lista de interesse</a></p>`;
}
function ligarInteresse(p) {
  const box = document.getElementById('interesse');
  if (!box) return;
  const redesenhar = (i) => { box.innerHTML = interesseHTML(i); ligarInteresse(p); };
  const b = document.getElementById('querocart');
  if (b) b.onclick = async () => {
    b.disabled = true;
    const { data, error } = await sb.from('interesse_carteirinha').upsert({ pessoa_id: p.id }).select().maybeSingle();
    if (error) { box.insertAdjacentHTML('beforeend', erro(error)); b.disabled = false; return; }
    redesenhar(data || { pessoa_id: p.id });
  };
  box.querySelectorAll('.chip').forEach((c) => { c.onclick = async () => {
    const campo = c.dataset.c, v = campo === 'topa_anuidade' ? c.dataset.v === 'true' : c.dataset.v;
    const { data, error } = await sb.from('interesse_carteirinha').update({ [campo]: v, atualizado_em: new Date().toISOString() }).eq('pessoa_id', p.id).select().maybeSingle();
    if (error) return box.insertAdjacentHTML('beforeend', erro(error));
    redesenhar(data);
  }; });
  const s = document.getElementById('saircart');
  if (s) s.onclick = async (e) => {
    e.preventDefault();
    const { error } = await sb.from('interesse_carteirinha').delete().eq('pessoa_id', p.id);
    if (error) return box.insertAdjacentHTML('beforeend', erro(error));
    redesenhar(null);
  };
}

function quadroVerificacao(r) {
  const extra = r.situacao === 'Temporária' ? msg('info', 'Pagamento informado e em confirmação pela tesouraria do SATED/PR. Carteirinha temporária.')
    : r.situacao === 'Suspensa' ? msg('erro', 'Carteirinha suspensa: o pagamento não foi confirmado pela tesouraria.') : '';
  return `<div class="cartao" style="max-width:460px;margin:0 auto;text-align:center">
    <div class="suave">Verificação de carteirinha · SATED/PR</div>
    <h1 style="margin-top:8px">${esc(r.nome_artistico || r.nome)}</h1>
    ${r.nome_artistico ? `<div class="suave">${esc(r.nome)}</div>` : ''}
    ${r.amigo ? '' : `<p>DRT <b>${esc(r.drt || '—')}</b>${r.tipo ? ` · ${esc(r.tipo)}` : ''}</p>${r.funcoes ? `<p class="suave">${esc(r.funcoes)}</p>` : ''}`}
    <p style="font-size:20px">${seloSit(r.situacao, r.amigo)}</p>${extra}
    <p class="suave">${r.valido_ate ? `Válido até ${dataBR(r.valido_ate)} · ` : ''}consultado em ${dataBR(r.data_referencia)}</p></div>`;
}
async function telaVerificar(token, drtId) {
  render('<p class="carregando">Conferindo…</p>');
  const ok = /^[0-9a-f-]{36}$/i.test(token);
  const { data, error } = ok ? await sb.rpc('verificar_carteirinha_v3', { t: token, d: /^\d+$/.test(drtId || '') ? +drtId : null }) : { data: [] };
  if (error) return render(erro(error));
  const r = data?.[0];
  if (!r) return render(`<div class="cartao">${msg('erro', 'Carteirinha não encontrada.')}</div>`);
  render(quadroVerificacao(r));
}
async function telaVerificarInscricao(q) {
  render('<p class="carregando">Conferindo…</p>');
  const { data, error } = /^[0-9a-f-]{36}$/i.test(q) ? await sb.rpc('verificar_inscricao', { q }) : { data: [] };
  if (error) return render(erro(error));
  const r = data?.[0];
  if (!r) return render(`<div class="cartao">${msg('erro', 'Carteirinha não encontrada.')}</div>`);
  render(quadroVerificacao({ ...r, tipo: null, amigo: !r.drt }));
}

function tabelaPagamentos(pags, comPessoa) {
  if (!pags?.length) return '<p class="suave">Nenhum pagamento registrado.</p>';
  return `<table><thead><tr>${comPessoa ? '<th>Pessoa</th>' : ''}<th>Data</th><th>Tipo</th><th>Valor</th><th>Situação</th><th>Fonte</th></tr></thead><tbody>
  ${pags.map((g) => `<tr>${comPessoa ? `<td>${esc(g.pessoas?.nome || g.pessoa_id)}</td>` : ''}<td>${dataBR(g.data)}</td><td>${esc(g.tipo)}${g.qtd > 1 ? ' ×' + g.qtd : ''}</td>
    <td>${moeda(g.valor)}</td><td>${esc(g.status)}</td><td class="suave">${esc(g.fonte || '')}</td></tr>`).join('')}</tbody></table>`;
}

// ---------- equipe ----------
async function telaEquipe() {
  if (!podeVerTodos()) return render(msg('erro', 'Acesso restrito à secretaria e à tesouraria.'));
  render(`<h1>Pessoas</h1>
  ${ehTesouraria() ? '<p><a class="btn sec" href="#/novo">+ Novo cadastro</a></p>' : ''}
  <div class="cartao"><form id="fb" class="linha">
    <div style="flex:3"><label>Buscar por nome, nome artístico, CPF, e-mail ou matrícula</label><input id="q" autofocus></div>
    <div style="flex:0 0 auto;align-self:flex-end"><button class="btn" type="submit">Buscar</button></div></form></div>
  <div id="res"></div>`);
  document.getElementById('fb').onsubmit = async (e) => {
    e.preventDefault();
    const q = document.getElementById('q').value.trim().replace(/[%,()]/g, ' ');
    if (q.length < 3) return;
    const dig = q.replace(/\D/g, '');
    let qry = sb.from('pessoas').select('id,nome,nome_artistico,cpf,email,cidade,falecido').limit(50).order('nome');
    if (/^P\d+$/i.test(q)) qry = qry.eq('id', q.toUpperCase());
    else if (dig.length >= 6 && dig.length === q.replace(/[.\-\s]/g, '').length) qry = qry.ilike('cpf', `%${dig.slice(0, 3)}%`);
    else qry = qry.or(`nome.ilike.%${q}%,nome_artistico.ilike.%${q}%,email.ilike.%${q}%`);
    const { data, error } = await qry;
    const el = document.getElementById('res');
    if (error) return (el.innerHTML = erro(error));
    let rows = data;
    if (dig.length >= 6 && !/^P\d+$/i.test(q)) rows = rows.filter((r) => (r.cpf || '').replace(/\D/g, '').includes(dig));
    el.innerHTML = rows.length ? `<div class="cartao"><table><thead><tr><th>Matrícula</th><th>Nome</th><th>CPF</th><th>Cidade</th></tr></thead><tbody>
      ${rows.map((r) => `<tr class="clicavel" data-id="${esc(r.id)}"><td>${esc(r.id)}</td><td>${esc(r.nome)}${r.nome_artistico ? ` <span class="suave">(${esc(r.nome_artistico)})</span>` : ''}${r.falecido ? ' ' + selo('Falecido') : ''}</td>
      <td>${esc(r.cpf || '—')}</td><td>${esc(r.cidade || '')}</td></tr>`).join('')}</tbody></table></div>` : msg('info', 'Ninguém encontrado.');
    el.querySelectorAll('tr.clicavel').forEach((tr) => (tr.onclick = () => (location.hash = '#/pessoa/' + tr.dataset.id)));
  };
}

async function telaPessoa(id) {
  if (!podeVerTodos()) return render(msg('erro', 'Acesso restrito.'));
  const [{ data: p }, { data: sit }, { data: drt }, { data: pags }, { data: isen }, { data: herd }] = await Promise.all([
    sb.from('pessoas').select('*').eq('id', id).maybeSingle(),
    sb.from('situacao_associado').select('*').eq('pessoa_id', id).maybeSingle(),
    sb.from('drt_numero').select('*').eq('pessoa_id', id),
    sb.from('pagamentos').select('*').eq('pessoa_id', id).order('data', { ascending: false }),
    sb.from('isencoes').select('*').eq('pessoa_id', id),
    sb.from('validade_herdada').select('*').eq('pessoa_id', id),
  ]);
  const { data: amigo } = await sb.from('amigos_sated').select('*').eq('pessoa_id', id).maybeSingle();
  const temDrt = (drt || []).some((d) => d.numero);
  if (!p) return render(msg('erro', 'Pessoa não encontrada.'));
  render(`<p><a href="#/equipe">← voltar à busca</a></p>
  <h1>${esc(p.nome)} <span class="suave">${esc(p.id)}</span></h1>
  <div class="cartao"><div class="linha">
    <div><div class="suave">Situação</div>${selo(sit?.situacao)}${sit?.isento ? ' <span class="suave">isento</span>' : ''}</div>
    <div><div class="suave">Válido até</div><b>${dataBR(sit?.valido_ate)}</b></div>
    <div><div class="suave">Login ligado</div>${p.user_id ? 'Sim' : 'Não'}</div></div></div>
  <div class="cartao"><div class="linha">
    <div><div class="suave">Nome artístico</div>${esc(p.nome_artistico || '—')}</div><div><div class="suave">Nome social</div>${esc(p.nome_social || '—')}</div>
    <div><div class="suave">CPF</div>${esc(p.cpf || '—')}</div></div>
    <div class="linha" style="margin-top:10px"><div><div class="suave">E-mail</div>${esc(p.email || '—')}${p.email_alternativo ? '<br>' + esc(p.email_alternativo) : ''}</div>
    <div><div class="suave">Celular</div>${esc(p.celular || '—')}</div><div><div class="suave">Cidade</div>${esc([p.cidade, p.uf].filter(Boolean).join('/') || '—')}</div></div>
    ${p.alertas ? msg('info', 'Alertas: ' + p.alertas) : ''}
    <p class="suave">Origem: ${esc(p.ids_origem || '—')} · categoria de origem: ${esc(p.categoria_origem || '—')}${p.isencao_historica ? ' · isenção histórica: ' + esc(p.isencao_historica) : ''}</p></div>
  <h2>Categoria</h2><div class="cartao" id="amigobox">${amigo
    ? `<p><b>Amigo do SATED</b> desde ${dataBR(amigo.desde)} · associado sem direito a voto${amigo.observacao ? ` <span class="suave">(${esc(amigo.observacao)})</span>` : ''}</p>${ehTesouraria() ? '<button class="btn sec" id="amigodesf">Desfazer (a pessoa tem DRT)</button>' : ''}`
    : temDrt ? '<p class="suave">Associado(a) com DRT.</p>'
    : !ehTesouraria() ? '<p class="suave">Sem DRT no sistema.</p>'
    : `<p>Sem DRT no sistema. Se a secretaria confirmar que a pessoa <b>não tem DRT</b>, ela passa a <b>Amigo do SATED</b> (sem direito a voto).</p>
       <label>Como foi confirmado</label><input id="amigoobs" placeholder="Ex.: falei com a pessoa por telefone em 07/12">
       <button class="btn" id="amigomarca">Confirmar: não tem DRT, marcar como Amigo do SATED</button>`}<div id="ramigo"></div></div>
  <h2>DRT</h2><div class="cartao">${drt?.length ? `<table><tr><th>Número</th><th>Tipo</th><th>Funções</th><th>Emissão</th><th>Fonte</th></tr>${drt.map((d) => `<tr><td>${esc(d.numero || '—')}${d.validado ? '' : ' <span class="suave">(validar)</span>'}</td><td>${esc(d.tipo || '')}</td><td>${esc(d.funcoes || '')}</td><td>${dataBR(d.data_emissao)}</td><td class="suave">${esc(d.fonte || '')}</td></tr>`).join('')}</table>` : '<p class="suave">Sem DRT.</p>'}</div>
  <h2>Isenções e validades herdadas</h2><div class="cartao">
    ${isen?.length ? isen.map((i) => `<div>Isenção <b>${esc(i.tipo)}</b> até ${dataBR(i.valida_ate)} <span class="suave">${esc(i.observacao || '')}</span></div>`).join('') : ''}
    ${herd?.length ? herd.map((h) => `<div>Validade herdada até ${dataBR(h.valida_ate)} <span class="suave">${esc(h.fonte || '')}</span></div>`).join('') : ''}
    ${!isen?.length && !herd?.length ? '<p class="suave">Nenhuma.</p>' : ''}</div>
  <h2>Pagamentos</h2><div class="cartao">${tabelaPagamentos(pags, false)}</div>
  ${ehTesouraria() ? `<h2>Registrar pagamento</h2><div class="cartao"><form id="fp">
    <div class="linha"><div><label>Tipo</label><select id="pt"><option>Mensalidade</option><option>Anuidade</option><option>Reassociação</option></select></div>
    <div><label>Quantidade</label><input id="pq" type="number" min="1" value="1"></div>
    <div><label>Data</label><input id="pd" type="date" required max="${hoje()}"></div>
    <div><label>Valor (R$)</label><input id="pv" type="number" step="0.01" min="0" required></div></div>
    <div class="linha"><div><label>Nº do lançamento (tesouraria)</label><input id="pl"></div><div><label>Fonte</label><input id="pf" value="Tesouraria (app)"></div></div>
    <label>Observação</label><input id="po">
    <button class="btn" type="submit">Registrar como confirmado</button></form><div id="rp"></div></div>` : ''}`);
  const am = document.getElementById('amigomarca');
  if (am) am.onclick = async () => {
    if (!v('amigoobs')) { document.getElementById('ramigo').innerHTML = msg('erro', 'Anote como foi confirmado antes de marcar.'); return; }
    am.disabled = true;
    const { error } = await sb.from('amigos_sated').insert({ pessoa_id: id, observacao: v('amigoobs') });
    if (error) { document.getElementById('ramigo').innerHTML = erro(error); am.disabled = false; return; }
    telaPessoa(id);
  };
  const ad = document.getElementById('amigodesf');
  if (ad) ad.onclick = async () => {
    ad.disabled = true;
    const { error } = await sb.from('amigos_sated').delete().eq('pessoa_id', id);
    if (error) { document.getElementById('ramigo').innerHTML = erro(error); ad.disabled = false; return; }
    telaPessoa(id);
  };
  const fp = document.getElementById('fp');
  if (fp) fp.onsubmit = async (e) => {
    e.preventDefault();
    const btn = fp.querySelector('button'); btn.disabled = true;
    const rp = document.getElementById('rp');
    const lc = v('pl').toUpperCase();
    if (lc) {
      const { data: jl } = await sb.from('pagamentos').select('id,pessoa_id,status').eq('lc', lc).neq('status', 'recusado');
      if (jl && jl.length) { rp.innerHTML = msg('erro', `O lançamento ${lc} já está no sistema (pagamento ${jl[0].id}, ${jl[0].pessoa_id}, ${jl[0].status}). Não registre de novo.`); btn.disabled = false; return; }
    }
    if (!fp.dataset.confirmaRepetido) {
      const { data: jr } = await sb.from('pagamentos').select('id,status,lc').eq('pessoa_id', id).eq('data', v('pd')).eq('valor', v('pv')).neq('status', 'recusado');
      if (jr && jr.length) { fp.dataset.confirmaRepetido = '1'; rp.innerHTML = msg('erro', `Já existe pagamento desta pessoa com a mesma data e valor (pagamento ${jr[0].id}${jr[0].lc ? ', ' + jr[0].lc : ''}, ${jr[0].status}). Se for mesmo outro pagamento, clique de novo em Registrar.`); btn.disabled = false; return; }
    }
    const { error } = await sb.from('pagamentos').insert({
      pessoa_id: id, tipo: v('pt'), qtd: +v('pq') || 1, data: v('pd'), valor: v('pv'), lc: lc || null, fonte: v('pf') || null,
      observacao: v('po') || null, status: 'confirmado', confirmado_em: new Date().toISOString(), confirmado_por: S.user.id,
    });
    if (error) { document.getElementById('rp').innerHTML = erro(error); btn.disabled = false; return; }
    telaPessoa(id);
  };
}
const v = (id) => document.getElementById(id).value.trim();

async function telaNovoCadastro() {
  if (!ehTesouraria()) return render(msg('erro', 'Acesso restrito à tesouraria.'));
  render(`<h1>Novo cadastro</h1>
  <p class="suave">Para quem se associa no balcão ou chega por outro caminho. Antes de criar, o sistema procura o CPF e o e-mail para não duplicar. A situação só muda quando houver pagamento confirmado ou isenção.</p>
  <div class="cartao"><form id="fn">
    <label>Nome completo *</label><input id="n_nome" required>
    <div class="linha"><div><label>Nome artístico</label><input id="n_art"></div><div><label>Nome social</label><input id="n_soc"></div></div>
    <div class="linha"><div><label>CPF *</label><input id="n_cpf" inputmode="numeric" placeholder="000.000.000-00" required></div>
      <div><label>Celular com DDD</label><input id="n_cel" inputmode="tel"></div></div>
    <label>E-mail (é o login da carteirinha)</label><input id="n_email" type="email">
    <div class="linha"><div style="flex:3"><label>Cidade</label><input id="n_cid"></div>
      <div style="flex:1"><label>UF</label><select id="n_uf">${UFS.map((u) => `<option${u === 'PR' ? ' selected' : ''}>${u}</option>`).join('')}</select></div></div>
    <label>Como chegou (origem)</label><input id="n_orig" value="Cadastro no balcão (app)">
    <button class="btn" type="submit">Criar cadastro</button></form><div id="rn"></div></div>`);
  const mascCpf = (x) => x.replace(/\D/g, '').slice(0, 11).replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
  document.getElementById('n_cpf').oninput = (e) => (e.target.value = mascCpf(e.target.value));
  const out = document.getElementById('rn');
  document.getElementById('fn').onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button'); btn.disabled = true;
    const fim = (html) => { out.innerHTML = html; btn.disabled = false; };
    const nome = v('n_nome'), cpf = mascCpf(v('n_cpf')), email = v('n_email').toLowerCase();
    if (nome.split(/\s+/).length < 2) return fim(msg('erro', 'Escreva o nome completo.'));
    if (!cpfValido(cpf)) return fim(msg('erro', 'CPF inválido.'));
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fim(msg('erro', 'E-mail inválido.'));
    const { data: ja } = await sb.from('pessoas').select('id,nome').eq('cpf', cpf).limit(1);
    if (ja && ja.length) return fim(msg('info', `Já existe cadastro com este CPF: ${ja[0].id} · ${ja[0].nome}. Use esse cadastro.`) + `<p><a class="btn sec" href="#/pessoa/${esc(ja[0].id)}">Abrir ${esc(ja[0].id)}</a></p>`);
    let emailLivre = true;
    if (email) {
      const { data: je } = await sb.from('pessoas').select('id,nome').or(`email.ilike.${email},email_alternativo.ilike.${email}`).limit(1);
      if (je && je.length) emailLivre = false;
    }
    const { data: ult, error: eu } = await sb.from('pessoas').select('id').like('id', 'P%').order('id', { ascending: false }).limit(1);
    if (eu) return fim(erro(eu));
    const pid = 'P' + String(parseInt((ult[0]?.id || 'P0').slice(1), 10) + 1).padStart(5, '0');
    const { error } = await sb.from('pessoas').insert({
      id: pid, nome, nome_artistico: v('n_art') || null, nome_social: v('n_soc') || null, cpf,
      email: email && emailLivre ? email : null, celular: v('n_cel') || null, cidade: v('n_cid') || null, uf: v('n_uf') || null,
      ids_origem: v('n_orig') || 'Cadastro no balcão (app)',
      alertas: email && !emailLivre ? `E-mail informado no balcão já usado em outro cadastro: ${email}` : null,
    });
    if (error) return fim(erro(error));
    location.hash = '#/pessoa/' + pid;
  };
}

async function telaPagamentos() {
  if (!ehTesouraria()) return render(msg('erro', 'Acesso restrito à tesouraria.'));
  const [{ data, error }, { data: tmp }] = await Promise.all([
    sb.from('pagamentos').select('*, pessoas(nome)').eq('status', 'aguardando').order('criado_em'),
    sb.from('v_pagamento_informado').select('*').eq('estado', 'aberto').neq('situacao_pag', 'confirmado').order('prazo_ate'),
  ]);
  if (error) return render(erro(error));
  const pids = [...new Set((tmp || []).map((t) => t.pessoa_id).filter(Boolean))];
  const { data: nomes } = pids.length ? await sb.from('pessoas').select('id,nome').in('id', pids) : { data: [] };
  const nomeDe = Object.fromEntries((nomes || []).map((x) => [x.id, x.nome]));
  const vencido = (t) => t.situacao_pag === 'recusado' || t.prazo_ate < hoje();
  render(`<h1>Carteirinhas temporárias</h1>
  <p class="suave">Quem avisou pelo site que pagou recebe na hora uma carteirinha temporária. O prazo interno para conferir é de 10 dias úteis (a pessoa não vê o prazo). Passado o prazo sem confirmação, ou se o pagamento for recusado, a carteirinha fica suspensa até a pessoa falar com a tesouraria. Para confirmar, use a lista de comprovantes logo abaixo.</p>
  ${(tmp || []).length ? `<div class="cartao"><table><thead><tr><th>Quem</th><th>Plano</th><th>Como pagou</th><th>Conferir até</th><th>Situação</th><th></th></tr></thead><tbody>
    ${tmp.map((t) => `<tr data-tid="${t.id}" data-prazo="${t.prazo_ate}"><td>${t.pessoa_id ? `<a href="#/pessoa/${esc(t.pessoa_id)}">${esc(nomeDe[t.pessoa_id] || t.pessoa_id)}</a>` : `Inscrição nº ${t.inscricao_id} <span class="suave">(aprovar em Inscrições)</span>`}</td>
      <td>${esc(PRODUTOS.find((x) => x.id === t.produto)?.nome || t.produto)} · ${moeda(t.valor)}</td>
      <td>${t.forma === 'pix' ? 'Pix' : 'PagBank'} · ${dataBR(t.data)}${t.quem_pagou === 'outra' ? `<div class="suave">pago por ${esc(t.pagador_nome)}</div>` : ''}</td>
      <td>${dataBR(t.prazo_ate)}</td>
      <td>${vencido(t) ? `<span class="selo s-Suspensa">${t.situacao_pag === 'recusado' ? 'Recusado' : 'Prazo vencido'} · suspensa</span>` : '<span class="selo s-Temporária">Temporária</span>'}</td>
      <td style="white-space:nowrap"><button class="btn sec estender">+10 dias úteis</button> <button class="btn sec encerrar" title="Tira a marca de temporária ou de suspensa. Use depois de resolver com a pessoa.">Encerrar</button><div class="r"></div></td></tr>`).join('')}</tbody></table></div>` : msg('info', 'Nenhuma carteirinha temporária em aberto.')}
  <h1>Comprovantes aguardando conferência</h1>
  ${data.length ? data.map((g) => `<div class="cartao" data-id="${g.id}">
    <div class="linha"><div><b><a href="#/pessoa/${esc(g.pessoa_id)}">${esc(g.pessoas?.nome || g.pessoa_id)}</a></b><div class="suave">enviado em ${dataBR(g.criado_em)}</div></div>
    <div>${esc(g.tipo)} · ${moeda(g.valor)}<div class="suave">pago em ${dataBR(g.data)}</div>${g.fonte ? `<div class="suave">${esc(g.fonte)}</div>` : ''}</div>
    <div>${g.comprovante_path ? `<button class="btn sec ver" data-path="${esc(g.comprovante_path)}">Ver comprovante</button>` : '<span class="suave">sem arquivo</span>'}</div></div>
    <div class="linha"><div><label>Nº do lançamento (tesouraria)</label><input class="lc" value="${esc(g.lc || '')}"></div></div>
    <button class="btn ok">Confirmar</button> <button class="btn sec no">Recusar</button><div class="r"></div></div>`).join('') : msg('info', 'Nenhum comprovante aguardando.')}`);
  $app.querySelectorAll('button.ver').forEach((b) => (b.onclick = async () => {
    const { data, error } = await sb.storage.from('comprovantes').createSignedUrl(b.dataset.path, 300);
    if (error) return alert(error.message);
    window.open(data.signedUrl, '_blank', 'noopener');
  }));
  const diasUteis = (d, n) => { const x = new Date(d + 'T12:00:00'); while (n > 0) { x.setDate(x.getDate() + 1); if (x.getDay() % 6) n--; } return x.toISOString().slice(0, 10); };
  $app.querySelectorAll('tr[data-tid]').forEach((tr) => {
    const id = +tr.dataset.tid; const out = tr.querySelector('.r');
    tr.querySelector('.estender').onclick = async (ev) => {
      ev.target.disabled = true;
      const base = tr.dataset.prazo > hoje() ? tr.dataset.prazo : hoje();
      const { error } = await sb.from('pagamento_informado').update({ prazo_ate: diasUteis(base, 10) }).eq('id', id);
      if (error) { ev.target.disabled = false; return (out.innerHTML = erro(error)); }
      telaPagamentos();
    };
    tr.querySelector('.encerrar').onclick = async (ev) => {
      const obs = prompt('Por que encerrar? (fica no registro interno)');
      if (obs === null) return;
      ev.target.disabled = true;
      const { error } = await sb.from('pagamento_informado').update({ estado: 'encerrado', observacao: obs || null, resolvido_em: new Date().toISOString(), resolvido_por: S.user.id }).eq('id', id);
      if (error) { ev.target.disabled = false; return (out.innerHTML = erro(error)); }
      telaPagamentos();
    };
  });
  $app.querySelectorAll('.cartao[data-id]').forEach((c) => {
    const id = c.dataset.id;
    const atualizar = async (status) => {
      const upd = { status, lc: c.querySelector('.lc').value.trim() || null };
      if (status === 'confirmado') Object.assign(upd, { confirmado_em: new Date().toISOString(), confirmado_por: S.user.id });
      const { error } = await sb.from('pagamentos').update(upd).eq('id', id);
      c.querySelector('.r').innerHTML = error ? erro(error) : msg('ok', status === 'confirmado' ? 'Confirmado.' : 'Recusado.');
      if (!error) c.querySelectorAll('button.ok,button.no').forEach((b) => (b.disabled = true));
    };
    c.querySelector('button.ok').onclick = () => atualizar('confirmado');
    c.querySelector('button.no').onclick = () => atualizar('recusado');
  });
}

async function telaDiretoria() {
  if (!ehEquipe()) return render(msg('erro', 'Acesso restrito à equipe.'));
  const [{ data: R, error }, { data: lista, error: e2 }, { data: intc }] = await Promise.all([
    sb.rpc('resumo_diretoria'),
    sb.rpc('lista_diretoria_ativos_v2'),
    sb.from('interesse_carteirinha').select('quanto_pagaria, topa_anuidade'),
  ]);
  if (error || e2) return render(erro(error || e2));
  if (!R) return render(msg('erro', 'Acesso restrito à equipe.'));
  const n = (v) => Number(v || 0).toLocaleString('pt-BR');
  const quadro = (sit, num, txt) => `<div class="quadro"><div>${selo(sit)}</div><div class="num">${n(num)}</div><div class="suave">${txt}</div></div>`;
  const ic = (f) => (intc || []).filter(f).length;
  const ass = lista || [];
  render(`<h1>Lista da diretoria</h1>
  <p class="suave">Retrato da associação em <b>${dataBR(R.data_referencia)}</b>, calculado na hora a partir dos pagamentos e isenções registrados. Sem CPF e sem contatos.</p>
  <div class="cartao"><h2 style="margin-top:0">Quantas pessoas em cada situação</h2>
  <div class="quadros">
    ${quadro('Em dia', R.em_dia, `Pagamento ou isenção valendo hoje. Inclui ${n(R.isentos_em_dia)} isentos (Diretoria, +60, Parceiros).`)}
    ${quadro('Inadimplente', R.inadimplente, 'Venceu há até 90 dias. Volta a ficar em dia pagando a mensalidade.')}
    ${quadro('Inativo', R.inativo, 'Já foi associado, mas venceu há mais de 90 dias. Para voltar, paga a reassociação.')}
    ${quadro('Nunca associado', R.nunca, 'Está no cadastro (geralmente tem DRT), mas nunca pagou associação.')}
  </div></div>
  <div class="cartao destaque"><h2 style="margin-top:0">Aptos a votar: ${n(R.aptos_votar)}</h2>
  <p>Vota quem está <b>em dia</b> e tem <b>DRT</b> (registro profissional).</p>
  <p class="suave">Dos ${n(R.em_dia)} em dia, não votam: ${n(R.amigos_em_dia)} Amigos do SATED (associados sem DRT)${Number(R.em_dia_sem_drt) ? ` e ${n(R.em_dia_sem_drt)} que ainda não têm DRT conferido no sistema` : ''}.</p></div>
  <h2>Interesse na carteirinha física (${(intc || []).length})</h2>
  <div class="cartao"><div class="linha">${OPC_PRECO.map((v) => `<div><div class="suave">Pagaria ${esc(v)}</div><div style="font-size:22px;font-weight:700">${ic((x) => x.quanto_pagaria === v)}</div></div>`).join('')}
    <div><div class="suave">Assinaria a automática</div><div style="font-size:22px;font-weight:700">${ic((x) => x.topa_anuidade === true)}</div></div></div>
  <p class="suave">Pesquisa de demanda feita pelo site. As duas perguntas são opcionais.</p></div>
  <h2>Associados em dia e inadimplentes (${n(ass.length)})</h2>
  <div class="cartao">
    <div class="filtros">
      <div class="chips" id="ld_f">${[['todos', 'Todos'], ['vota', 'Aptos a votar'], ['naovota', 'Não votam'], ['emdia', 'Em dia'], ['inad', 'Inadimplentes']].map(([k, t]) => `<button type="button" class="chip${k === 'todos' ? ' on' : ''}" data-f="${k}">${t}</button>`).join('')}</div>
      <div class="linha">
        <div><label for="ld_q">Buscar</label><input id="ld_q" type="search" placeholder="Nome, nome artístico ou DRT"></div>
        <div><label for="ld_d">Situação na data</label><select id="ld_d"><option value="${hoje()}">Hoje (${dataBR(hoje())})</option>${C.assembleia && C.assembleia > hoje() ? `<option value="${C.assembleia}">Dia da assembleia (${dataBR(C.assembleia)})</option>` : ''}</select></div>
      </div>
      <div class="linha" style="align-items:center"><div id="ld_n" class="suave"></div>
        ${S.papel === 'admin' ? '<div style="text-align:right"><button class="btn ok" id="ld_pdf" style="margin-top:0">Exportar PDF desta lista</button></div>' : ''}</div>
    </div>
    <table><thead><tr><th>Nome</th><th>Nome artístico</th><th>DRT e função</th><th>Situação</th><th>Válido até</th><th>Vota</th></tr></thead><tbody id="ld_t"></tbody></table>
    <p class="suave">Vota quem está em dia na data escolhida e tem DRT. Quem vence antes da assembleia precisa renovar para votar.</p>
  </div>`);

  const F = { f: 'todos', q: '', d: hoje() };
  const TIT = { todos: 'Associados em dia e inadimplentes', vota: 'Associados aptos a votar', naovota: 'Associados que não votam', emdia: 'Associados em dia', inad: 'Associados inadimplentes' };
  const semAcento = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const emDiaEm = (r) => r.situacao === 'Em dia' && r.valido_ate && String(r.valido_ate).slice(0, 10) >= F.d;
  const votaEm = (r) => r.vota && emDiaEm(r);
  const filtrar = () => ass.filter((r) => (F.f === 'todos' || (F.f === 'vota' && votaEm(r)) || (F.f === 'naovota' && !votaEm(r)) || (F.f === 'emdia' && emDiaEm(r)) || (F.f === 'inad' && !emDiaEm(r)))
    && (!F.q || semAcento(r.nome + ' ' + (r.nome_artistico || '') + ' ' + (r.drt || '')).includes(semAcento(F.q))));
  const sitEm = (r) => (emDiaEm(r) ? 'Em dia' : 'Inadimplente');
  const desenharLista = () => {
    const L = filtrar();
    document.getElementById('ld_n').textContent = `${n(L.length)} ${L.length === 1 ? 'pessoa' : 'pessoas'} · ${TIT[F.f]} em ${dataBR(F.d)}`;
    document.getElementById('ld_t').innerHTML = L.map((r) => `<tr><td>${esc(r.nome)}</td><td>${esc(r.nome_artistico || '')}</td><td>${r.amigo ? '<span class="suave">Amigo do SATED</span>' : `<b>${esc(r.drt || '—')}</b>${r.funcoes ? `<div class="suave" style="font-size:13px">${esc(r.funcoes)}</div>` : ''}`}</td><td>${selo(sitEm(r))}${[r.isento && 'isento', r.amigo && 'Amigo do SATED'].filter(Boolean).map((t) => ` <span class="suave">· ${t}</span>`).join('')}</td><td>${dataBR(r.valido_ate)}</td><td>${votaEm(r) ? 'Sim' : '<span class="suave">Não</span>'}</td></tr>`).join('')
      || '<tr><td colspan="6" class="suave">Ninguém nesta seleção.</td></tr>';
  };
  document.querySelectorAll('#ld_f .chip').forEach((c) => (c.onclick = () => {
    F.f = c.dataset.f; document.querySelectorAll('#ld_f .chip').forEach((x) => x.classList.toggle('on', x === c)); desenharLista();
  }));
  document.getElementById('ld_q').oninput = (e) => { F.q = e.target.value.trim(); desenharLista(); };
  document.getElementById('ld_d').onchange = (e) => { F.d = e.target.value; desenharLista(); };
  const bp = document.getElementById('ld_pdf');
  if (bp) bp.onclick = async () => {
    bp.disabled = true;
    try { await pdfLista(filtrar(), { titulo: TIT[F.f], data: F.d, busca: F.q, sit: sitEm, vota: votaEm }); } catch (e) { alert(e?.message || e); }
    bp.disabled = false;
  };
  desenharLista();
}

// PDF da lista (A4, sem CPF e sem contatos)
async function pdfLista(L, o) {
  if (!window.jspdf) await carregarScript('https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js');
  const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' });
  const ME = 14, LARG = 297 - 2 * ME, COL = [ME, ME + 10, ME + 82, ME + 127, ME + 157, ME + 223, ME + 247], ALT = 6.4;
  const agora = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
  let y = 0, pag = 0;
  const cabecalho = () => {
    pag += 1; y = 16;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(42, 15, 74); doc.text('SATED/PR', ME, y);
    doc.setFontSize(12); doc.text(o.titulo, ME, y + 7);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(90);
    doc.text(`Situação em ${dataBR(o.data)} · ${L.length} ${L.length === 1 ? 'pessoa' : 'pessoas'}${o.busca ? ` · busca: "${o.busca}"` : ''} · gerado em ${agora}`, ME, y + 12.5);
    y += 19;
    doc.setFillColor(239, 231, 250); doc.rect(ME, y - 4.4, LARG, ALT, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(79, 29, 135);
    ['Nº', 'NOME', 'NOME ARTÍSTICO', 'DRT', 'FUNÇÃO', 'VÁLIDO ATÉ', 'VOTA'].forEach((t, i) => doc.text(t, COL[i] + 1.5, y));
    y += ALT;
  };
  const corta = (t, larg) => { t = String(t || ''); if (doc.getTextWidth(t) <= larg) return t; while (t.length > 1 && doc.getTextWidth(t + '…') > larg) t = t.slice(0, -1); return t + '…'; };
  cabecalho();
  L.forEach((r, i) => {
    if (y > 192) { doc.addPage(); cabecalho(); }
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(34, 24, 58);
    doc.text(String(i + 1), COL[0] + 1.5, y);
    doc.text(corta(r.nome, 69), COL[1] + 1.5, y);
    doc.text(corta(r.nome_artistico, 42), COL[2] + 1.5, y);
    doc.text(corta(r.amigo ? '—' : r.drt || '—', 27), COL[3] + 1.5, y);
    doc.text(corta(r.amigo ? 'Amigo do SATED' : r.funcoes, 63), COL[4] + 1.5, y);
    doc.text(dataBR(r.valido_ate), COL[5] + 1.5, y);
    doc.text(o.vota(r) ? 'Sim' : `Não${r.amigo ? ' (Amigo)' : o.sit(r) !== 'Em dia' ? ' (vencido)' : ' (sem DRT)'}`, COL[6] + 1.5, y);
    doc.setDrawColor(230, 222, 243); doc.setLineWidth(0.15); doc.line(ME, y + 2, ME + LARG, y + 2);
    y += ALT;
  });
  for (let k = 1; k <= pag; k++) { doc.setPage(k); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(120); doc.text(`Vota quem está em dia na data indicada e tem DRT. Sem CPF e sem contatos. Página ${k} de ${pag}`, ME, 203); }
  doc.save(`sated-${o.titulo.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-')}-${o.data}.pdf`);
}

// ---------- roteador ----------
// ---------- Associe-se: ficha pública (pend. 4; substitui a inscrição online do HiGestor) ----------
const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
const PLANOS_NOVOS = ['mensal', 'anual', 'amensal', 'aanual'];
const TERMOS_HTML = `
  <p><b>Quem cuida dos seus dados:</b> SATED/PR – Sindicato dos Artistas e Técnicos em Espetáculos de Diversões do Paraná.</p>
  <p><b>Para que usamos:</b> registrar e manter sua associação, conferir pagamentos, emitir a carteirinha, conferir o seu registro profissional (DRT) e falar com você sobre a associação.</p>
  <p><b>Quem vê:</b> a secretaria e a tesouraria do sindicato. A diretoria vê só nome, cidade e situação, sem CPF e sem contatos. Quem ler o QR code da sua carteirinha vê só nome, DRT mostrado, funções e situação. Não vendemos nem repassamos seus dados.</p>
  <p><b>Seus direitos:</b> você pode pedir para ver, corrigir ou apagar seus dados, e pode deixar de receber comunicados a qualquer momento, pelo e-mail secretaria@satedpr.org.br.</p>
  <p><b>Associação:</b> a associação vale pelo período pago (mensalidade: 30 dias; anuidade: 365 dias) e conta a partir da data do pagamento, depois que a tesouraria confirma que ele entrou. Só vota nas assembleias quem está em dia e tem DRT.</p>
  <p><b>Avisos por e-mail:</b> mandamos e-mails sobre a sua ficha, o seu pagamento e a sua carteirinha. Eles fazem parte do atendimento e não são propaganda.</p>`;

// Resposta para CPF que já está em dia. Qualquer um pode digitar um CPF: não dizer nome, situação nem validade.
const JA_ASSOCIADO_HTML = `<div class="msg info"><b>Você já é associado(a)?</b><br>
  Não abrimos uma ficha nova para este CPF. Quem já é associado(a) não precisa se associar de novo: é só entrar com o seu e-mail para ver a carteirinha ou renovar.
  <p><a class="btn" href="#/">Entrar no sistema</a></p>
  Não sabe qual e-mail está no cadastro ou precisa de ajuda? Escreva para <a href="mailto:tesouraria@satedpr.org.br">tesouraria@satedpr.org.br</a>.</div>`;

function telaAssociese() {
  montarNav();
  const tok = localStorage.getItem('sated_insc');
  if (tok) return telaAssociseEnviada(tok);
  const planos = PRODUTOS.filter((x) => PLANOS_NOVOS.includes(x.id));
  render(`
  <div class="associe">
  <h1>Associe-se ao SATED/PR</h1>
  <p class="suave">Preencha a ficha, escolha o plano e pague. Quando você avisar que pagou, a carteirinha temporária aparece na hora. Cada etapa é confirmada por e-mail.</p>
  <form id="fa" novalidate>
  <div class="cartao">
    <h2 style="margin-top:0">Seus dados</h2>
    <label for="a_nome">Nome completo *</label><input id="a_nome" required maxlength="150" autocomplete="name">
    <label for="a_art">Nome artístico <span class="suave">· opcional, é o que aparece em destaque na carteirinha</span></label><input id="a_art" maxlength="150">
    <details class="termos" style="margin-top:12px"><summary>Uso nome social</summary><label for="a_social">Nome social</label><input id="a_social" maxlength="150"></details>
    <div class="linha">
      <div><label for="a_cpf">CPF *</label><input id="a_cpf" required inputmode="numeric" maxlength="14" placeholder="000.000.000-00"></div>
      <div><label for="a_cel">Celular com DDD *</label><input id="a_cel" required inputmode="tel" maxlength="16" placeholder="(41) 99999-9999" autocomplete="tel"></div>
    </div>
    <label for="a_email">E-mail *</label><input id="a_email" type="email" required maxlength="200" autocomplete="email" placeholder="seu@email.com">
    <div class="linha">
      <div style="flex:3"><label for="a_cid">Cidade *</label><input id="a_cid" required maxlength="100" autocomplete="address-level2"></div>
      <div style="flex:1;min-width:110px"><label for="a_uf">UF *</label><select id="a_uf">${UFS.map((u) => `<option${u === 'PR' ? ' selected' : ''}>${u}</option>`).join('')}</select></div>
    </div>
  </div>

  <div class="cartao">
    <h2 style="margin-top:0">Registro profissional (DRT)</h2>
    <p class="suave">DRT é o registro profissional de artista ou técnico no Ministério do Trabalho. <b>Não é obrigatório para se associar.</b></p>
    <div class="opcoes" role="radiogroup">
      <label class="opcao"><input type="radio" name="a_drt" value="sim"> Tenho DRT e sei o número</label>
      <label class="opcao"><input type="radio" name="a_drt" value="nao_sei"> Tenho DRT, mas não sei o número</label>
      <label class="opcao"><input type="radio" name="a_drt" value="em_andamento"> Meu DRT está em andamento</label>
      <label class="opcao"><input type="radio" name="a_drt" value="nao"> Não tenho DRT</label>
    </div>
    <div id="a_drtpesq" class="drtform" hidden>
      <label class="opcao"><input type="checkbox" id="a_pesq"> <span><b>Quero que o SATED/PR pesquise meu registro no Ministério do Trabalho</b> · ${moeda(C.pesquisaDrtValor)}<br>
        <span class="suave">Serviço opcional, pago uma vez só e separado da associação. O pagamento por Pix aparece na próxima tela.</span></span></label>
      <p class="suave">Sem a pesquisa, você se associa do mesmo jeito e informa o número quando encontrar.</p>
    </div>
    <div id="a_drtamigo" class="drtform" hidden><p class="suave" style="margin:0">Você entra como <b>Amigo do SATED</b>: paga o mesmo valor e tem os mesmos benefícios, menos o voto nas assembleias e a representação em causas trabalhistas. Se tirar o DRT depois, é só informar.</p></div>
    <div id="a_drtcampos" class="drtform" hidden>
      <div class="linha">
        <div><label for="a_drtn">Número do DRT *</label><input id="a_drtn" maxlength="20" placeholder="ex.: 35585"></div>
        <div><label for="a_drtd">Data de emissão</label><input id="a_drtd" type="date" max="${hoje()}"></div>
      </div>
      <label for="a_drtf">Função(ões)</label><input id="a_drtf" maxlength="300" placeholder="ex.: Ator, Iluminador">
      <p class="suave">A secretaria confere o número antes de ele aparecer na carteirinha. Até lá, ela mostra "DRT em conferência".</p>
    </div>
  </div>

  <div class="cartao">
    <h2 style="margin-top:0">Escolha o plano</h2>
    <div id="a_sel"></div>
    <p class="suave">O pagamento é feito na próxima tela, pelo PagBank ou por Pix.</p>
  </div>

  <div class="cartao">
    <h2 style="margin-top:0">Termos e privacidade</h2>
    <details class="termos"><summary>Ler os termos de uso e a política de privacidade</summary>${TERMOS_HTML}</details>
    <label class="opcao"><input type="checkbox" id="a_aceite"> Li e aceito os termos de uso e a política de privacidade. *</label>
    <label class="opcao"><input type="checkbox" id="a_com"> Quero receber novidades e comunicados do SATED/PR por e-mail e WhatsApp (dá para sair quando quiser).</label>
  </div>
  <button class="btn" type="submit" style="width:100%">Enviar ficha e ir para o pagamento</button>
  <div id="ra"></div>
  </form>
  <p class="suave" style="text-align:center">Já é associado(a)? <a href="#/">Entre aqui</a>.</p>
  </div>`);

  const $ = (id) => document.getElementById(id);
  const mascCpf = (v) => v.replace(/\D/g, '').slice(0, 11).replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
  const mascCel = (v) => { const d = v.replace(/\D/g, '').slice(0, 11); return d.length < 3 ? d : `(${d.slice(0, 2)}) ${d.length > 10 ? d.slice(2, 7) + '-' + d.slice(7) : d.slice(2, 6) + (d.length > 6 ? '-' + d.slice(6) : '')}`; };
  $('a_cpf').oninput = (e) => (e.target.value = mascCpf(e.target.value));
  $('a_cel').oninput = (e) => (e.target.value = mascCel(e.target.value));
  document.querySelectorAll('input[name=a_drt]').forEach((r) => (r.onchange = () => {
    $('a_drtcampos').hidden = r.value !== 'sim'; $('a_drtpesq').hidden = r.value !== 'nao_sei'; $('a_drtamigo').hidden = r.value !== 'nao';
  }));
  const planoEscolhido = seletorPlano($('a_sel'), { taxa: false, inicial: null });

  $('fa').onsubmit = async (e) => {
    e.preventDefault();
    const out = $('ra');
    const drt = document.querySelector('input[name=a_drt]:checked')?.value;
    const d = {
      nome: $('a_nome').value.trim(), nome_social: $('a_social').value.trim(), nome_artistico: $('a_art').value.trim(),
      cpf: $('a_cpf').value, celular: $('a_cel').value, email: $('a_email').value.trim(), cidade: $('a_cid').value.trim(), uf: $('a_uf').value,
      tem_drt: drt === 'nao_sei' ? 'sim' : drt, pesquisa_drt: drt === 'nao_sei' && $('a_pesq').checked,
      ...(drt === 'sim' ? { drt_numero: $('a_drtn').value.trim(), drt_funcoes: $('a_drtf').value.trim(), drt_data: $('a_drtd').value } : {}),
      plano: planoEscolhido(), aceite_termos: $('a_aceite').checked, aceita_comunicacoes: $('a_com').checked,
    };
    const falta = [];
    if (d.nome.split(/\s+/).length < 2) falta.push('nome completo');
    if (!cpfValido(d.cpf)) falta.push('CPF válido');
    if (d.celular.replace(/\D/g, '').length < 10) falta.push('celular com DDD');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email)) falta.push('e-mail válido');
    if (d.cidade.length < 2) falta.push('cidade');
    if (!drt) falta.push('uma opção sobre o DRT (inclusive "Não tenho")');
    if (drt === 'sim' && !d.drt_numero) falta.push('número do DRT (se não souber, marque "Tenho DRT, mas não sei o número")');
    if (!d.plano) falta.push('mensalidade ou anuidade');
    if (!d.aceite_termos) falta.push('aceite dos termos');
    if (falta.length) return (out.innerHTML = msg('erro', 'Falta preencher: ' + falta.join(', ') + '.'));
    const btn = e.target.querySelector('button[type=submit]'); btn.disabled = true;
    out.innerHTML = '';
    const { data: novo, error } = await sb.rpc('nova_inscricao_v2', { d });
    btn.disabled = false;
    if (error?.hint === 'ja_associado') return (out.innerHTML = JA_ASSOCIADO_HTML);
    if (error) return (out.innerHTML = msg('erro', error.message || String(error)));
    localStorage.setItem('sated_insc', novo.token);
    telaAssociseEnviada(novo.token);
  };
}

async function telaAssociseEnviada(token) {
  render('<p class="carregando">Carregando…</p>');
  const { data: r, error } = await sb.rpc('minha_inscricao', { t: token });
  if (error) return render(erro(error));
  if (!r) { localStorage.removeItem('sated_insc'); return telaAssociese(); }
  const novaFicha = `<p class="suave" style="margin-top:18px">Esta página fica salva neste aparelho. <a href="#/associe-se" id="outra">Fazer a ficha de outra pessoa</a></p>`;
  const ligarNova = () => { const a = document.getElementById('outra'); if (a) a.onclick = (e) => { e.preventDefault(); localStorage.removeItem('sated_insc'); telaAssociese(); }; };
  const drt = r.tem_drt === 'nao' ? { amigo: true } : r.tem_drt === 'sim' ? DRT_CONFERINDO : { numero: 'em andamento' };
  if (Number(r.informado) > 0) {
    const p = { nome: r.nome, nome_social: r.nome_social, nome_artistico: r.nome_artistico };
    const url = `${location.origin}${location.pathname}#/vi/${r.token_qr}`;
    const corpo = r.estado === 'temporaria'
      ? `${msg('ok', 'Pagamento avisado! Sua carteirinha temporária já está liberada.')}
         <div id="cart">${carteirinhaHTML(p, { temporaria: true }, drt, { url, rodape: `Inscrição nº ${r.id}` })}</div>
         <p class="suave" style="text-align:center">${esc(AVISO_TEMP)}</p>
         <p>Quando a tesouraria confirmar o pagamento e a secretaria conferir seus dados, sua carteirinha definitiva aparece ao entrar no sistema com o seu e-mail.</p>
         <p class="suave">${esc(AVISO_VOTO)}</p>`
      : r.estado === 'bloqueado' ? msg('erro', BLOQUEIO_TXT)
      : `${msg('ok', 'Seu pagamento foi confirmado.')}<p>Entre no sistema com o e-mail da sua ficha para ver sua carteirinha. <a class="btn" href="#/">Entrar</a></p>`;
    render(`<div class="associe"><h1>Sua associação ao SATED/PR</h1><div class="cartao">${corpo}</div><div id="pesq"></div>${novaFicha}</div>`);
    pesquisaDrt(document.getElementById('pesq'), r, token);
    return ligarNova();
  }
  render(`<div class="associe">
  <div class="cartao"><h1 style="margin-top:0">Ficha recebida!</h1>
    ${msg('ok', `Protocolo nº ${r.id}. Agora é só pagar.`)}
    <p>Assim que você avisar que pagou, sua carteirinha temporária é liberada aqui mesmo.</p></div>
  <h2>Pagamento da associação</h2>
  <div id="fluxo"></div><div id="pesq"></div>${novaFicha}</div>`);
  ligarNova(); pesquisaDrt(document.getElementById('pesq'), r, token);
  fluxoPagamento(document.getElementById('fluxo'), {
    chave: 'insc' + r.id, produtos: PRODUTOS.filter((x) => PLANOS_NOVOS.includes(x.id)), indicados: [r.plano].filter(Boolean), inicial: r.plano,
    txid: 'INSC' + r.id, pasta: `inscricoes/${token}`,
    informar: (d) => sb.rpc('informar_pagamento_inscricao', { t: token, d }),
    feito: () => telaAssociseEnviada(token),
  });
}

// Pesquisa do DRT no Ministério do Trabalho: serviço à parte, pago por Pix e conferido pela equipe
function pesquisaDrt(el, r, token) {
  if (!el || !r.pesquisa_drt) return;
  const titulo = '<h2>Pesquisa do DRT no Ministério do Trabalho</h2>';
  if (r.pesquisa_drt !== 'pedida') {
    el.innerHTML = `${titulo}<div class="cartao">${msg('ok', { avisada: 'Recebemos o aviso do pagamento da pesquisa. A equipe vai conferir.', paga: 'Pagamento da pesquisa confirmado. A equipe está procurando o seu registro.', concluida: 'Pesquisa concluída. A secretaria enviou a resposta para você.' }[r.pesquisa_drt] || '')}</div>`;
    return;
  }
  const valor = Number(r.pesquisa_valor); const pix = pixPayload(C.pixChave, valor, 'PESQ' + r.id);
  const q = qrcode(0, 'M'); q.addData(pix); q.make();
  let comp = null;
  el.innerHTML = `${titulo}<div class="cartao">
    <p>Este pagamento é separado da associação: <b>${moeda(valor)}</b> por Pix, uma vez só. A pesquisa começa quando a equipe confirmar o pagamento, e a resposta chega pelo seu e-mail.</p>
    <div class="pixcard"><div class="qrpix">${q.createSvgTag({ cellSize: 4, margin: 2, scalable: true })}</div><div>
      <p class="suave">Leia o QR code no app do seu banco ou copie o código, que já vem com o valor.</p>
      <textarea readonly rows="3">${esc(pix)}</textarea><button type="button" class="btn sec" id="pq_copia">Copiar código Pix</button></div></div>
    <label>Comprovante (foto, imagem ou PDF) *</label><div id="pq_comp" class="anexo"></div>
    <button type="button" class="btn ok" id="pq_paguei" style="margin-top:12px">Já paguei a pesquisa</button><div id="pq_r"></div></div>`;
  const $ = (x) => el.querySelector(x);
  $('#pq_copia').onclick = async () => { await navigator.clipboard.writeText(pix).catch(() => {}); $('#pq_copia').textContent = 'Copiado!'; };
  campoAnexo($('#pq_comp'), { pasta: `inscricoes/${token}`, mudou: (c) => { comp = c; } });
  $('#pq_paguei').onclick = async () => {
    if (!comp) return ($('#pq_r').innerHTML = msg('erro', 'Envie o comprovante do Pix da pesquisa.'));
    $('#pq_paguei').disabled = true;
    const { error } = await sb.rpc('avisar_pesquisa_paga', { t: token, caminho: comp.path });
    if (error) { $('#pq_paguei').disabled = false; return ($('#pq_r').innerHTML = msg('erro', error.message)); }
    pesquisaDrt(el, { ...r, pesquisa_drt: 'avisada' }, token);
  };
}

// ---------- fila de inscrições (equipe) ----------
const PESQ = { pedida: 'aguardando pagamento', avisada: 'pagamento avisado, conferir', paga: 'paga, pesquisar', concluida: 'concluída' };
function filaPesquisas(data) {
  const l = data.filter((r) => r.pesquisa_drt && r.pesquisa_drt !== 'concluida' && !['recusada', 'duplicada'].includes(r.status));
  if (!l.length) return '';
  return `<h2>Pesquisas de DRT no Ministério do Trabalho</h2><div class="cartao">${l.map((r) => `<div class="drtlinha" data-pesq="${r.id}"><div><b>${esc(r.nome)}</b> <span class="suave">${esc(r.cpf)}</span>
    <div class="suave">${esc(PESQ[r.pesquisa_drt] || r.pesquisa_drt)} · ${moeda(r.pesquisa_valor)} · Pix com identificação PESQ${r.id}</div><div class="rp"></div></div>
    <div class="drtacoes">${r.pesquisa_comprovante ? `<button class="btn sec ver" data-path="${esc(r.pesquisa_comprovante)}">Ver comprovante</button>` : ''}
    ${ehTesouraria() ? (r.pesquisa_drt === 'paga' ? '<button class="btn ok pq" data-para="concluida">Marcar como concluída</button>' : '<button class="btn ok pq" data-para="paga">Confirmar pagamento</button>') : ''}</div></div>`).join('')}</div>`;
}
// Situação do cadastro no momento em que a ficha foi enviada (inscricoes.situacao_na_ficha)
const ETIQUETA_FICHA = { Inativo: 'Reassociação', Inadimplente: 'Volta de inadimplente (sem taxa)', Falecido: 'Conferir: cadastro marcado como falecido' };
const etiquetaFicha = (r) => (ETIQUETA_FICHA[r.situacao_na_ficha] ? `<span class="tag">${ETIQUETA_FICHA[r.situacao_na_ficha]}</span>` : '');
const TEM_DRT = { sim: 'Tem DRT', em_andamento: 'DRT em andamento', nao: 'Sem DRT (Amigo do SATED)' };
async function telaInscricoes() {
  if (!podeVerTodos()) return render(msg('erro', 'Acesso restrito à secretaria e à tesouraria.'));
  const { data, error } = await sb.from('inscricoes').select('*').order('criado_em', { ascending: false }).limit(200);
  if (error) return render(erro(error));
  const novas = data.filter((r) => r.status === 'nova');
  const cpfs = [...new Set(novas.map((r) => r.cpf))];
  const { data: ja } = cpfs.length ? await sb.from('pessoas').select('id,nome,cpf').in('cpf', cpfs) : { data: [] };
  const porCpf = Object.fromEntries((ja || []).map((p) => [p.cpf, p]));
  const { data: sits } = (ja || []).length ? await sb.from('situacao_associado').select('pessoa_id,situacao,valido_ate').in('pessoa_id', ja.map((p) => p.id)) : { data: [] };
  const sitDe = Object.fromEntries((sits || []).map((x) => [x.pessoa_id, x]));
  const avisoSit = (pid) => { const x = sitDe[pid]; if (!x) return ''; const v = x.valido_ate ? ` (validade ${dataBR(x.valido_ate)})` : ''; if (x.situacao === 'Inativo') return ` Situação atual: Inativo${v}. Pela regra, volta pagando a reassociação (R$ 60) junto com a mensalidade ou anuidade: confira se a taxa foi paga antes de confirmar.`; if (x.situacao === 'Inadimplente') return ` Situação atual: Inadimplente${v}. Volta pagando só a mensalidade ou anuidade.`; return ` Situação atual: ${x.situacao}${v}.`; };
  const { data: infs } = novas.length ? await sb.from('pagamento_informado').select('*').in('inscricao_id', novas.map((r) => r.id)) : { data: [] };
  const infDe = Object.fromEntries((infs || []).map((x) => [x.inscricao_id, x]));
  const infHTML = (x) => (x ? msg('ok', `Pagamento avisado: ${PRODUTOS.find((y) => y.id === x.produto)?.nome || x.produto} · ${moeda(x.valor)} · ${x.forma === 'pix' ? 'Pix' : 'PagBank'} · pago em ${dataBR(x.data)}${x.quem_pagou === 'outra' ? ` · pago por ${x.pagador_nome}` : ''}. Já tem carteirinha temporária.`)
    + (x.comprovante_path ? `<button class="btn sec ver" data-path="${esc(x.comprovante_path)}">Ver comprovante</button>` : '')
    : msg('info', 'Ainda não avisou o pagamento.'));
  const plano = (id) => PRODUTOS.find((x) => x.id === id)?.nome || '—';
  render(`<h1>Inscrições online</h1>
  <p class="suave">Fichas enviadas pela página Associe-se. Ao aprovar, a pessoa entra na base (ou é ligada ao cadastro com o mesmo CPF) e o DRT informado vai para a tela Conferir DRT. A situação só muda quando a tesouraria confirmar o pagamento.</p>
  ${novas.length ? '' : msg('info', 'Nenhuma inscrição nova.')}
  ${novas.map((r) => `<div class="cartao" data-id="${r.id}">
    <div class="linha"><div><b>${esc(r.nome)}</b>${r.nome_artistico ? ` <span class="suave">(${esc(r.nome_artistico)})</span>` : ''}${r.nome_social ? `<div class="suave">Nome social: ${esc(r.nome_social)}</div>` : ''}${etiquetaFicha(r) ? `<div style="margin-top:6px">${etiquetaFicha(r)}</div>` : ''}</div>
      <div class="suave" style="text-align:right">Protocolo ${r.id} · ${dataBR(r.criado_em)}</div></div>
    <div class="linha" style="margin-top:8px">
      <div><div class="suave">CPF</div>${esc(r.cpf)}</div><div><div class="suave">E-mail</div>${esc(r.email)}</div>
      <div><div class="suave">Celular</div>${esc(r.celular)}</div><div><div class="suave">Cidade</div>${esc(r.cidade)}/${esc(r.uf)}</div></div>
    <div class="linha" style="margin-top:8px">
      <div><div class="suave">DRT</div>${esc(TEM_DRT[r.tem_drt] || r.tem_drt)}${r.drt_numero ? ` · nº ${esc(r.drt_numero)} <span class="suave">(digitado pela pessoa, conferir)</span>` : r.tem_drt === 'sim' ? ' · não sabe o número' : ''}${r.drt_funcoes ? ` · ${esc(r.drt_funcoes)}` : ''}${r.drt_data ? ` · ${dataBR(r.drt_data)}` : ''}</div>
      <div><div class="suave">Plano escolhido</div>${esc(plano(r.plano))} · Pix com identificação INSC${r.id}</div>
      <div><div class="suave">Comunicados</div>${r.aceita_comunicacoes ? 'aceita' : 'não aceita'}</div></div>
    <div style="margin-top:8px">${infHTML(infDe[r.id])}</div>
    ${porCpf[r.cpf] ? msg('info', `Já existe cadastro com este CPF: ${porCpf[r.cpf].id} · ${porCpf[r.cpf].nome}. Ao aprovar, a ficha é ligada a ele (os dados atuais não são trocados).${avisoSit(porCpf[r.cpf].id)}`) : ''}
    ${ehTesouraria() ? `<div class="drtacoes" style="margin-top:10px"><button class="btn ok aprovar">Aprovar</button>
      <button class="btn sec recusar">Recusar</button><button class="btn sec duplicada">Marcar como duplicada</button></div>` : ''}
    <div class="r"></div></div>`).join('')}
  ${filaPesquisas(data)}
  ${data.length > novas.length ? `<h2>Já resolvidas</h2><div class="cartao"><table><thead><tr><th>Protocolo</th><th>Nome</th><th>Situação</th><th>Cadastro</th><th>Data</th></tr></thead><tbody>
    ${data.filter((r) => r.status !== 'nova').map((r) => `<tr><td>${r.id}</td><td>${esc(r.nome)}</td><td>${esc(r.status)}</td>
      <td>${r.pessoa_id ? `<a href="#/pessoa/${esc(r.pessoa_id)}">${esc(r.pessoa_id)}</a>` : '—'}</td><td>${dataBR(r.resolvido_em || r.criado_em)}</td></tr>`).join('')}</tbody></table></div>` : ''}`);
  $app.querySelectorAll('button.ver').forEach((b) => (b.onclick = async () => {
    const { data: u, error: e } = await sb.storage.from('comprovantes').createSignedUrl(b.dataset.path, 300);
    if (e) return alert(e.message);
    window.open(u.signedUrl, '_blank', 'noopener');
  }));
  if (!ehTesouraria()) return;
  $app.querySelectorAll('button.pq').forEach((b) => (b.onclick = async () => {
    b.disabled = true; const lin = b.closest('[data-pesq]');
    const { error } = await sb.from('inscricoes').update({ pesquisa_drt: b.dataset.para }).eq('id', +lin.dataset.pesq);
    if (error) { b.disabled = false; return (lin.querySelector('.rp').innerHTML = erro(error)); }
    telaInscricoes();
  }));
  document.querySelectorAll('.cartao[data-id]').forEach((el) => {
    const id = +el.dataset.id; const out = el.querySelector('.r');
    el.querySelector('.aprovar').onclick = async (ev) => {
      ev.target.disabled = true;
      const { data: pid, error } = await sb.rpc('aprovar_inscricao', { i: id });
      if (error) { ev.target.disabled = false; return (out.innerHTML = erro(error)); }
      out.innerHTML = msg('ok', `Aprovada. Cadastro ${pid}.`) + `<p><a class="btn sec" href="#/pessoa/${esc(pid)}">Abrir cadastro</a></p>`;
      el.querySelectorAll('button').forEach((b) => (b.disabled = true));
    };
    const resolver = (status, pergunta) => async (ev) => {
      const obs = prompt(pergunta);
      if (obs === null) return;
      ev.target.disabled = true;
      const { error } = await sb.from('inscricoes').update({ status, observacao: obs || null, resolvido_em: new Date().toISOString(), resolvido_por: S.user.id }).eq('id', id).eq('status', 'nova');
      if (error) { ev.target.disabled = false; return (out.innerHTML = erro(error)); }
      out.innerHTML = msg('ok', status === 'recusada' ? 'Inscrição recusada.' : 'Marcada como duplicada.');
      el.querySelectorAll('button').forEach((b) => (b.disabled = true));
    };
    el.querySelector('.recusar').onclick = resolver('recusada', 'Motivo da recusa (fica só no registro interno):');
    el.querySelector('.duplicada').onclick = resolver('duplicada', 'De qual cadastro ou protocolo é duplicada?');
  });
}

function telaNaoSeiEmail() {
  montarNav();
  render(`<div class="cartao" style="max-width:560px;margin:0 auto">
    <h1 style="margin-top:0">Não sei qual e-mail está no meu cadastro</h1>
    <p class="suave">Informe seu CPF, sua data de nascimento e o e-mail que você quer usar. A equipe do SATED/PR confere os dados e, se estiver tudo certo, troca o e-mail do cadastro e manda o link de acesso para o e-mail novo.</p>
    <form id="fn" novalidate>
      <label for="n_cpf">CPF</label><input id="n_cpf" inputmode="numeric" maxlength="14" placeholder="000.000.000-00" required>
      <label for="n_nasc">Data de nascimento</label><input id="n_nasc" type="date" max="${hoje()}" required>
      <label for="n_em">E-mail novo</label><input id="n_em" type="email" autocomplete="email" placeholder="seu@email.com" required>
      <label for="n_em2">Repita o e-mail novo</label><input id="n_em2" type="email" autocomplete="off" required>
      <button class="btn" type="submit" style="width:100%;margin-top:12px">Enviar pedido</button>
    </form><div id="nr"></div>
    <p class="suave" style="margin-top:14px"><a href="#/">Voltar para a entrada</a></p></div>`);
  document.getElementById('fn').onsubmit = async (e) => {
    e.preventDefault();
    const v = (id) => document.getElementById(id).value.trim();
    const out = document.getElementById('nr');
    if (!cpfValido(v('n_cpf'))) return (out.innerHTML = msg('erro', 'Confira o CPF.'));
    if (!v('n_nasc')) return (out.innerHTML = msg('erro', 'Informe a data de nascimento.'));
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v('n_em'))) return (out.innerHTML = msg('erro', 'Confira o e-mail novo.'));
    if (v('n_em').toLowerCase() !== v('n_em2').toLowerCase()) return (out.innerHTML = msg('erro', 'Os dois e-mails estão diferentes.'));
    const btn = e.target.querySelector('button'); btn.disabled = true;
    const { error } = await sb.rpc('pedir_troca_email', { cpf: v('n_cpf'), nascimento: v('n_nasc'), email: v('n_em') });
    if (error && /inválido/i.test(error.message || '')) { btn.disabled = false; return (out.innerHTML = msg('erro', error.message)); }
    e.target.hidden = true;
    out.innerHTML = msg('ok', 'Pedido recebido. Se os dados conferirem com o cadastro, a equipe troca o e-mail e você recebe o link de acesso no e-mail novo. Isso pode levar alguns dias úteis. Dúvidas: secretaria@satedpr.org.br.');
  };
}

// ---------- fila "Trocar e-mail" (equipe) ----------
const CONFERE = { sim: 'Sim, confere', nao: 'Não confere', sem_data: 'Sem data no sistema' };
async function telaTrocas() {
  if (!podeVerTodos()) return render(msg('erro', 'Acesso restrito à secretaria e à tesouraria.'));
  const { data, error } = await sb.rpc('fila_troca_email');
  if (error) return render(erro(error));
  const novos = data.filter((r) => r.status === 'novo');
  render(`<h1>Trocar e-mail</h1>
  <p class="suave">Pedidos de quem não sabe o e-mail do cadastro. A pessoa informou CPF e data de nascimento; a tela mostra só se a data confere, sem mostrar a data. Na dúvida, confirme com a pessoa (por exemplo, pelo WhatsApp) antes de aprovar. Ao aprovar, o e-mail do cadastro é trocado, o acesso antigo é desligado e o link de acesso vai para o e-mail novo.</p>
  ${novos.length ? '' : msg('info', 'Nenhum pedido novo.')}
  ${novos.map((r) => `<div class="cartao" data-id="${r.id}">
    <div class="linha"><div><b><a href="#/pessoa/${esc(r.pessoa_id)}">${esc(r.nome)}</a></b> <span class="suave">${esc(r.pessoa_id)}</span><div>${selo(r.situacao)}</div></div>
      <div class="suave" style="text-align:right">Pedido em ${dataBR(r.criado_em)}</div></div>
    <div class="linha" style="margin-top:8px"><div><div class="suave">E-mail atual</div>${esc(r.email_atual || '—')}</div>
      <div><div class="suave">E-mail novo</div><b>${esc(r.email_novo)}</b></div>
      <div><div class="suave">Data de nascimento</div><span class="conf-${r.confere}">${esc(CONFERE[r.confere] || r.confere)}</span></div></div>
    ${ehTesouraria() ? '<div class="drtacoes" style="margin-top:10px"><button class="btn ok aprovar">Aprovar e enviar link</button><button class="btn sec recusar">Recusar</button></div>' : ''}
    <div class="r"></div></div>`).join('')}
  ${data.length > novos.length ? `<h2>Já resolvidos</h2><div class="cartao"><table><thead><tr><th>Nome</th><th>E-mail novo</th><th>Situação</th><th>Data</th></tr></thead><tbody>
    ${data.filter((r) => r.status !== 'novo').map((r) => `<tr><td>${esc(r.nome)}</td><td>${esc(r.email_novo)}</td><td>${esc(r.status)}</td><td>${dataBR(r.criado_em)}</td></tr>`).join('')}</tbody></table></div>` : ''}`);
  if (!ehTesouraria()) return;
  $app.querySelectorAll('.cartao[data-id]').forEach((el) => {
    const id = +el.dataset.id; const out = el.querySelector('.r');
    el.querySelector('.aprovar').onclick = async (ev) => {
      ev.target.disabled = true;
      const { data: email, error } = await sb.rpc('resolver_troca_email', { i: id, aprovar: true });
      if (error) { ev.target.disabled = false; return (out.innerHTML = erro(error)); }
      const env = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname } });
      out.innerHTML = env.error ? msg('info', `E-mail trocado. O link não saiu agora (${env.error.message}); peça para a pessoa entrar com ${email}.`) : msg('ok', `E-mail trocado. Link de acesso enviado para ${email}.`);
      el.querySelectorAll('button').forEach((b) => (b.disabled = true));
    };
    el.querySelector('.recusar').onclick = async (ev) => {
      const obs = prompt('Motivo da recusa (fica só no registro interno):');
      if (obs === null) return;
      ev.target.disabled = true;
      const { error } = await sb.rpc('resolver_troca_email', { i: id, aprovar: false, obs: obs || null });
      if (error) { ev.target.disabled = false; return (out.innerHTML = erro(error)); }
      out.innerHTML = msg('ok', 'Pedido recusado.');
      el.querySelectorAll('button').forEach((b) => (b.disabled = true));
    };
  });
}

async function rotear() {
  let h = location.hash.replace(/^#/, '') || '/';
  if (/error_description|error_code/.test(h)) {
    S.erroLink = /expired|expirado|invalid/i.test(decodeURIComponent(h))
      ? 'Este link já foi usado ou é de um e-mail antigo. Cada link funciona uma vez só. Se você já pediu um link novo, abra o e-mail mais recente (no Gmail, é a última mensagem da conversa, no fim da tela). Se não pediu, peça um novo abaixo.'
      : 'Não foi possível entrar com este link. Peça um novo abaixo.';
    history.replaceState(null, '', location.pathname); h = '/';
  }
  if (/access_token/.test(h)) h = '/';
  const m = h.match(/^\/v\/([^/]+)(?:\/(\d+))?$/);
  if (m) { montarNav(); return telaVerificar(decodeURIComponent(m[1]), m[2]); }
  if (h === '/associe-se') return telaAssociese();
  const mi = h.match(/^\/vi\/([0-9a-f-]{36})$/i);
  if (mi) { montarNav(); return telaVerificarInscricao(mi[1]); }
  if (h === '/nao-sei-email' && !S.pessoa) return telaNaoSeiEmail();
  if (!S.user) { montarNav(); return telaLogin(); }
  montarNav();
  render('<p class="carregando">Carregando…</p>');
  try {
    if (h === '/' || h === '') {
      if (S.pessoa) return telaMinha();
      if (podeVerTodos()) return telaEquipe();
      if (ehEquipe()) return telaDiretoria();
      return telaSemCadastro();
    }
    if (h === '/minha') return telaMinha();
    if (h === '/equipe') return telaEquipe();
    if (h.startsWith('/pessoa/')) return telaPessoa(decodeURIComponent(h.slice(8)));
    if (h === '/novo') return telaNovoCadastro();
    if (h === '/pagamentos') return telaPagamentos();
    if (h === '/drt') return telaDrt();
    if (h === '/inscricoes') return telaInscricoes();
    if (h === '/trocas') return telaTrocas();
    if (h === '/diretoria') return telaDiretoria();
    render(msg('erro', 'Página não encontrada.'));
  } catch (e) { render(erro(e)); }
}

window.addEventListener('hashchange', rotear);
// O Supabase repete o aviso SIGNED_IN toda vez que a aba volta ao foco (por exemplo, ao fechar a janela de
// escolher arquivo ou a câmera). Redesenhar a tela nessa hora apagava o que a pessoa estava preenchendo.
// Só recarrega quando o usuário realmente muda.
sb.auth.onAuthStateChange(async (ev, sessao) => {
  if (ev !== 'SIGNED_IN' && ev !== 'SIGNED_OUT') return;
  if ((sessao?.user?.id || null) === (S.user?.id || null)) return;
  await carregarSessao(); rotear();
});
(async () => { await carregarSessao(); rotear(); })();

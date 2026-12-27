// Textos dos e-mails automáticos. Curtos, sem CPF e sem número de DRT.
const SITE = 'https://tespis-creator.github.io/sated-associados/';
const TES = 'tesouraria@satedpr.org.br', SEC = 'secretaria@satedpr.org.br';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const reais = (v) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const TEXTOS = {
  ficha: (d) => ({ assunto: `Recebemos sua ficha (protocolo ${d.protocolo})`, linhas: [`Sua ficha de associação chegou. O protocolo é ${d.protocolo}.`, 'Se ainda não pagou, volte à página da ficha no mesmo aparelho em que a preencheu. Depois de pagar, toque em "Já paguei" para receber a carteirinha temporária.'], botao: ['Voltar à minha ficha', SITE + '#/associe-se'], ajuda: SEC }),
  informado: (d) => ({ assunto: 'Recebemos o aviso do seu pagamento', linhas: [`Você avisou o pagamento de ${reais(d.valor)}. A tesouraria vai conferir se o valor entrou.`, 'Sua carteirinha temporária já está liberada. Avisamos por aqui quando o pagamento for confirmado.'], ajuda: TES }),
  aprovada: () => ({ assunto: 'Seu cadastro foi conferido', linhas: ['A equipe conferiu a sua ficha e seu cadastro no SATED/PR está pronto.', 'Entre no sistema com este e-mail para acompanhar o pagamento e a carteirinha. Não precisa de senha.'], botao: ['Entrar no sistema', SITE], ajuda: SEC }),
  confirmado: () => ({ assunto: 'Pagamento confirmado', linhas: ['A tesouraria confirmou o seu pagamento. Obrigado por fortalecer o sindicato.', 'Sua carteirinha está no sistema. Entre com este e-mail, sem senha.'], botao: ['Ver minha carteirinha', SITE], ajuda: TES }),
  pesquisa: () => ({ assunto: 'Vamos pesquisar o seu DRT', linhas: ['O pagamento da pesquisa foi confirmado.', 'A equipe vai procurar o seu registro no Ministério do Trabalho e responde por e-mail.'], ajuda: SEC }),
  drt_aplicado: () => ({ assunto: 'Seu DRT foi conferido', linhas: ['A secretaria conferiu o seu DRT, e ele já aparece no seu cadastro.'], botao: ['Entrar no sistema', SITE], ajuda: SEC }),
  drt_recusado: (d) => ({ assunto: 'Sobre o DRT que você enviou', linhas: ['A secretaria não conseguiu validar o DRT que você enviou.', ...(d.resposta ? [`Resposta da secretaria: ${d.resposta}`] : [])], ajuda: SEC }),
};
export function montar(tipo, d) {
  const t = TEXTOS[tipo]?.(d); if (!t) return null;
  const nome = String(d.nome || '').trim().split(/\s+/)[0]; const oi = nome ? `Olá, ${nome[0].toUpperCase() + nome.slice(1).toLowerCase()}!` : 'Olá!';
  const fim = `Precisa de ajuda? Escreva para ${t.ajuda}.`; const pq = 'Este é um aviso automático sobre a sua associação ao SATED/PR.';
  const p = (x) => `<p style="margin:0 0 14px">${esc(x)}</p>`;
  return { assunto: `SATED/PR: ${t.assunto[0].toLowerCase() + t.assunto.slice(1)}`, responder: t.ajuda,
    texto: [oi, ...t.linhas, ...(t.botao ? [`${t.botao[0]}: ${t.botao[1]}`] : []), fim, pq].join('\n\n'),
    html: `<div style="background:#f5f3fb;padding:24px 12px;font-family:Arial,Helvetica,sans-serif;color:#1e1b2e;font-size:16px;line-height:1.5"><div style="max-width:520px;margin:0 auto;background:#fff;border-radius:14px;overflow:hidden"><div style="background:#3b1566;border-bottom:4px solid #ffc81e;padding:18px 24px;color:#fff;font-weight:bold;font-size:18px">SATED/PR</div><div style="padding:24px"><p style="margin:0 0 14px;font-size:18px;font-weight:bold">${esc(oi)}</p>${t.linhas.map(p).join('')}${t.botao ? `<p style="margin:22px 0"><a href="${t.botao[1]}" style="background:#4f1d87;color:#fff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:10px;display:inline-block">${esc(t.botao[0])}</a></p>` : ''}${p(fim)}<p style="margin:20px 0 0;font-size:12px;color:#6b6680">${pq}</p></div></div></div>` };
}

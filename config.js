// Chave pública (publishable): pode ficar no código. A proteção dos dados vem das regras (RLS) do banco.
window.SATED_CONFIG = {
  url: 'https://ffbgurvomivajpijqqoe.supabase.co',
  key: 'sb_publishable_87sjT59YKh6lpHToyY6zgw_ZLLowmit',
  emTeste: false,
  // Data da próxima assembleia (AAAA-MM-DD). Até esse dia, a carteirinha de quem está regular e tem DRT mostra "Apto(a) a votar". Deixe '' fora de época.
  assembleia: '',
  // Até esta data (AAAA-MM-DD), quem está vencido há mais de 90 dias e volta pela renovação automática no cartão não paga a reassociação. Deixe '' para desligar.
  isencaoRecorrenciaAte: '',
  // Pesquisa do DRT no Ministério do Trabalho (só para mostrar no formulário; o valor cobrado vem do banco, função valor_pesquisa_drt)
  pesquisaDrtValor: 200,
  // Chave Pix da conta do SATED/PR (CNPJ, só números) e como mostrar na tela
  pixChave: '77374619000190',
  pixChaveExibir: 'CNPJ 77.374.619/0001-90'
};

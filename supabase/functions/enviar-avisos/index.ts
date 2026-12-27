// Manda os e-mails da fila avisos_email pelo Brevo. Não recebe dados: chamar de fora só esvazia a fila que já existe.
import { montar } from './textos.js';
const URL_ = Deno.env.get('SUPABASE_URL')!, SR = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, BREVO = Deno.env.get('BREVO_API_KEY');
const cab = { apikey: SR, Authorization: `Bearer ${SR}`, 'Content-Type': 'application/json' };
Deno.serve(async () => {
  if (!BREVO) return new Response('falta BREVO_API_KEY', { status: 503 }); // nada sai da fila sem a chave
  const r = await fetch(`${URL_}/rest/v1/rpc/pegar_avisos`, { method: 'POST', headers: cab, body: '{}' });
  if (!r.ok) return new Response('fila indisponível', { status: 500 });
  let enviados = 0;
  for (const a of await r.json()) {
    let erro: string | null = null;
    try {
      const m = montar(a.tipo, a.dados);
      if (!m) erro = 'tipo desconhecido';
      else {
        const e = await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'api-key': BREVO, 'Content-Type': 'application/json' },
          body: JSON.stringify({ sender: { name: 'SATED/PR', email: 'tespis@satedpr.org.br' }, replyTo: { email: m.responder }, to: [{ email: a.email }], subject: m.assunto, htmlContent: m.html, textContent: m.texto }) });
        if (!e.ok) erro = `Brevo ${e.status}: ${(await e.text()).slice(0, 300)}`;
      }
    } catch (x) { erro = String(x).slice(0, 300); }
    if (!erro) enviados++;
    await fetch(`${URL_}/rest/v1/avisos_email?id=eq.${a.id}`, { method: 'PATCH', headers: cab, body: JSON.stringify(erro ? { status: 'erro', erro } : { status: 'enviado', erro: null, enviado_em: new Date().toISOString() }) });
  }
  return new Response(JSON.stringify({ enviados }), { headers: { 'Content-Type': 'application/json' } });
});

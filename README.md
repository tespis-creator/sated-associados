# SATED/PR · Associados (telas)

App estático (HTML + JS) sobre o Supabase `sated-associados`. Não contém dados: tudo fica no banco, protegido por RLS.

- `#/` entrar por link no e-mail (sem senha); o login se liga sozinho à pessoa com o mesmo e-mail
- `#/minha` situação, carteirinha digital com QR, envio de comprovante, pedido de carteirinha física
- `#/v/<token>` verificação pública da carteirinha (só nome, DRT e situação)
- `#/equipe`, `#/pessoa/<id>` busca e ficha (secretaria/tesouraria/admin)
- `#/pagamentos` conferência de comprovantes (tesouraria/admin)
- `#/diretoria` lista sem CPF e sem contatos
- A Busca de Comprovantes da tesouraria fica no repositório `tesouraria-sated`.

Publicação: GitHub Pages, servindo a raiz do branch `main`.

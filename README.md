# RotaZap

Painel de pedidos e entregas com WhatsApp conectado o tempo todo via **QR Code** ou **código numérico**, disparando mensagens automáticas ao mudar o status de um pedido (por exemplo, **Saindo para entrega**).

## Por que o site ficou em branco no GitHub Pages?

O GitHub Pages não compila arquivos `.tsx` sozinho e também não executa servidores Node.js. Sem um workflow de build, ele tenta abrir o `index.html` bruto e a tela fica branca.

### Como corrigir no GitHub Pages

1. Neste repositório, já foi incluído o arquivo `.github/workflows/deploy-pages.yml` e `base: './'` no `vite.config.ts`.
2. No GitHub, acesse **Settings → Pages → Build and deployment → Source** e selecione **GitHub Actions**.
3. Faça um push para a branch `main` (ou execute manualmente em **Actions → Publicar no GitHub Pages → Run workflow**).

## Importante: WhatsApp conectado 24h

O **GitHub Pages** hospeda apenas a interface estática (HTML/JS/CSS) — ele **não** consegue manter o processo Node.js (`server.ts`) conectado ao WhatsApp em segundo plano.

- **No GitHub Pages**, o app funciona em **modo navegador** (salvo em `localStorage`), permitindo gerenciar pedidos, personalizar botões/mensagens e enviar a mensagem formatada com um clique via **Abrir no WhatsApp**.
- **Para envio automático real e WhatsApp conectado o tempo todo**, execute o projeto em um servidor Node.js (como Railway, Render, Fly.io ou VPS):

```bash
npm install
npm run build
NODE_ENV=production npm start
```

Depois, você pode abrir o app direto pelo endereço do seu servidor ou informar a URL do servidor na aba **Conexão WhatsApp** do site publicado no GitHub Pages.

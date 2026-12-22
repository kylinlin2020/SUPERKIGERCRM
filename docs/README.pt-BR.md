<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="images/nococrm-logo-dark.svg">
    <img src="images/nococrm-logo.svg" width="240" alt="NocoCRM">
  </picture>
</h1>

<p align="center"><strong>Suas vendas ganharam uma equipe de agentes 24/7.</strong></p>

<p align="center">CRM de código aberto para vendas B2B · Construído sobre o NocoBase</p>

<p align="center">
  <a href="../LICENSE.txt"><img src="https://img.shields.io/badge/license-NocoBase-blue" alt="NocoBase License"></a>
  <a href="https://github.com/nocobase/NocoCRM/tags"><img src="https://img.shields.io/github/v/tag/nocobase/NocoCRM?label=version&sort=semver&include_prereleases" alt="version"></a>
  <a href="https://www.nocobase.com"><img src="https://img.shields.io/badge/built%20on-NocoBase-1f6feb" alt="Built on NocoBase"></a>
</p>

<p align="center">
  <a href="https://solutions.nocobase.com/crm/"><strong>Experimente online</strong></a> · <a href="https://www.nocobase.com/pt-BR/solution-crm/">Site</a>
</p>

<p align="center">
  <a href="../README.MD">English</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja-JP.md">日本語</a> · <a href="README.ko-KR.md">한국어</a> · <a href="README.de-DE.md">Deutsch</a> · <a href="README.fr-FR.md">Français</a> · <a href="README.es-ES.md">Español</a> · <strong>Português</strong> · <a href="README.ru-RU.md">Русский</a> · <a href="README.id-ID.md">Bahasa Indonesia</a> · <a href="README.vi-VN.md">Tiếng Việt</a>
</p>

O NocoCRM é um CRM de código aberto para vendas B2B, construído sobre o [NocoBase](https://www.nocobase.com). Ele vem com 7 agentes de vendas e se integra ao seu e-mail e ao WhatsApp: acompanha leads e oportunidades, responde mensagens na hora e revisa aprovações com você. Os agentes sugerem; você decide.

https://github.com/user-attachments/assets/5fea8e15-692a-45ff-b73f-83df648f8fca

## Funcionalidades

- **Acompanhamento automático.** Um novo lead ou negócio, a resposta de um cliente, uma tarefa concluída, a verificação da manhã: um agente lê todo o contexto e coloca o próximo passo na sua caixa de entrada, com a recomendação, a confiança e os motivos. Os registros só mudam quando você aceita.
- **Todos os canais em uma só linha do tempo.** Cada pessoa conecta a própria caixa de e-mail (Gmail, Microsoft 365 ou qualquer servidor IMAP/SMTP), e a empresa o seu número do WhatsApp Business. As mensagens são associadas a leads e contatos, e as respostas são redigidas para sair da sua própria conta.
- **7 agentes de vendas.** O Sales Expert para conversar em qualquer página, além de seis que trabalham em segundo plano: acompanhamento de leads, acompanhamento de oportunidades, revisão de aprovações, preparação de tarefas, sinais de empresas e preenchimento de formulários, cada um com seus gatilhos, habilidades e um registro das execuções.
- **Cadastro inteligente.** Cole um e-mail, uma conversa ou um cartão de visita: a IA compara com os registros existentes e transforma em leads ou em uma oportunidade, que você revisa antes de salvar. Para uma empresa nova, basta o nome: a IA completa os dados dela pela web. Leads duplicados são encontrados e mesclados.
- **Sinais de empresas.** Toda manhã, o agente de sinais de empresas busca na web notícias das empresas com oportunidades em aberto ou que você acompanha: captações, contratações, mudanças na liderança, movimentos do negócio e riscos, com as fontes. Um sinal importante dispara o acompanhamento das oportunidades em aberto.
- **As aprovações não travam mais.** O agente de aprovações confronta um desconto ou uma condição com as suas regras e decisões anteriores, e redige uma recomendação e um comentário para quem aprova.
- **O ciclo de vendas completo.** Leads, empresas, contatos, oportunidades, tarefas, aprovações e relatórios, com quadro de oportunidades, calendário de tarefas, busca em todos os registros (⌘K / Ctrl+K) e papéis aplicados pelo servidor registro a registro.
- **Personalizável.** Escreva seus preços, limites de desconto e ritmo de acompanhamento em texto simples nas orientações de negócio, e todo agente segue; o método de cada agente é uma habilidade que você pode editar. O código é aberto, então um agente de programação pode mudar o resto.
- **Auto-hospedado.** Seus dados ficam nos seus servidores, com os modelos que você escolher: DeepSeek, OpenAI, Claude, Gemini, Qwen e outros.

## Início rápido

Só quer dar uma olhada? [Experimente online](https://solutions.nocobase.com/crm/): você entra com uma conta de demonstração, e todos os dados são fictícios.

### 1. Instalar

**Com Docker.** Um só comando, no Linux, macOS ou Windows (no WSL) com o Docker instalado. Ele roda o NocoCRM com PostgreSQL e guarda tudo em `~/.nococrm`:

```bash
curl -fsSL https://raw.githubusercontent.com/nocobase/NocoCRM/main/scripts/get-nococrm/install.sh | sh
```

Para experimentar com os dados de exemplo:

```bash
curl -fsSL https://raw.githubusercontent.com/nocobase/NocoCRM/main/scripts/get-nococrm/install.sh | sh -s -- --sample-data
```

As outras opções também vão depois de `sh -s --`. Rodar o comando de novo atualiza para a versão mais recente, fazendo antes um backup dos dados; `--help` lista as outras opções. O instalador fala inglês (ou chinês simplificado com `--lang zh-CN`) e o NocoCRM começa nesse idioma; cada pessoa pode mudar para o português no menu da conta.

**Com um agente de programação.** O jeito mais fácil de obter o código-fonte. Abra o Claude Code, o Codex ou o Cursor na pasta onde o NocoCRM vai ficar e diga uma destas instruções.

Para experimentar com os dados de exemplo:

```text
Instale o NocoCRM a partir de https://github.com/nocobase/NocoCRM e inicie-o com os dados de exemplo, seguindo o AGENTS.md e o README dele. Os dados de exemplo não existem em português: mantenha o inglês como idioma padrão.
```

Para usar de verdade, em um banco de dados novo sem dados de exemplo:

```text
Instale o NocoCRM a partir de https://github.com/nocobase/NocoCRM, defina o português como idioma padrão e inicie-o sem os dados de exemplo, seguindo o AGENTS.md e o README dele.
```

**Manualmente.** Você precisa do Node.js 24 ou mais recente e do pnpm 11 (`corepack enable`). Os dados ficam por padrão em um arquivo SQLite; PostgreSQL e MySQL também funcionam.

```bash
git clone https://github.com/nocobase/NocoCRM.git
cd NocoCRM
pnpm install
pnpm nocobase config init --dialect sqlite
APP_DEFAULT_LOCALE=pt-BR APP_SAMPLE_DATA=true pnpm dev
```

`APP_DEFAULT_LOCALE=pt-BR` define o português como idioma padrão, e `APP_SAMPLE_DATA=true` adiciona os dados de exemplo na primeira inicialização: uma equipe de vendas com clientes, negócios, tarefas, aprovações, e-mails e conversas. Eles ficam em chinês simplificado quando o idioma padrão é o chinês e em inglês nos demais casos. São adicionados uma única vez, e as inicializações seguintes não os alteram; quando for usar de verdade, use um banco de dados novo e não inclua `APP_SAMPLE_DATA`.

Sem essa configuração, o idioma padrão é o inglês. `APP_DEFAULT_LOCALE` vale apenas para essa inicialização; para manter o português como idioma padrão, defina `i18n.defaultLocale: pt-BR` no `config.yml`. Cada pessoa também pode trocar o próprio idioma no menu da conta.

### 2. Entrar

Com Docker, abra o endereço que o instalador exibe ao terminar e entre com a conta e a senha que ele mostra. Caso contrário, abra o endereço `Local:` que o `pnpm dev` exibe, normalmente `http://127.0.0.1:13000/main/`, e entre como `nocobase` com a senha `admin123`.

### 3. Configurar um modelo de IA

Adicione um serviço de modelo com a chave em **Configurações → AI → Modelos**, como DeepSeek, OpenAI, Claude, Gemini ou Qwen. O assistente e os agentes precisam dele; todo o resto funciona sem.

A [documentação do NocoCRM](https://docs.nocobase.com/apps/crm/) (em inglês) cobre os primeiros passos, os dados de demonstração, os papéis, os agentes, o e-mail, o WhatsApp e as configurações.

Para produção, veja [Implantar em um servidor](https://docs.nocobase.com/apps/crm/get-started#install); para alterar o código ou passar para uma nova versão, veja [Desenvolvimento](https://docs.nocobase.com/apps/crm/development) e [Atualização](https://docs.nocobase.com/apps/crm/upgrading).

## Licença

O NocoCRM é construído sobre o NocoBase e publicado sob a [Licença NocoBase](../LICENSE.txt).

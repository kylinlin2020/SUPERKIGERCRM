<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="images/nococrm-logo-dark.svg">
    <img src="images/nococrm-logo.svg" width="240" alt="NocoCRM">
  </picture>
</h1>

<p align="center"><strong>Pour vos commerciaux, une équipe d’agents 24/7.</strong></p>

<p align="center">CRM open source pour la vente B2B · Construit sur NocoBase</p>

<p align="center">
  <a href="../LICENSE.txt"><img src="https://img.shields.io/badge/license-NocoBase-blue" alt="NocoBase License"></a>
  <a href="https://github.com/nocobase/NocoCRM/tags"><img src="https://img.shields.io/github/v/tag/nocobase/NocoCRM?label=version&sort=semver&include_prereleases" alt="version"></a>
  <a href="https://www.nocobase.com"><img src="https://img.shields.io/badge/built%20on-NocoBase-1f6feb" alt="Built on NocoBase"></a>
</p>

<p align="center">
  <a href="https://solutions.nocobase.com/crm/"><strong>Essayer en ligne</strong></a> · <a href="https://www.nocobase.com/fr-FR/solution-crm/">Site web</a>
</p>

<p align="center">
  <a href="../README.MD">English</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja-JP.md">日本語</a> · <a href="README.ko-KR.md">한국어</a> · <a href="README.de-DE.md">Deutsch</a> · <strong>Français</strong> · <a href="README.es-ES.md">Español</a> · <a href="README.pt-BR.md">Português</a> · <a href="README.ru-RU.md">Русский</a> · <a href="README.id-ID.md">Bahasa Indonesia</a> · <a href="README.vi-VN.md">Tiếng Việt</a>
</p>

NocoCRM est un CRM open source pour la vente B2B, construit sur [NocoBase](https://www.nocobase.com). Il intègre 7 agents commerciaux et se connecte à votre messagerie et à WhatsApp : ils relancent leads et opportunités, répondent aux messages sans attendre et examinent les validations avec vous. Les agents proposent, vous décidez.

https://github.com/user-attachments/assets/8d637ac6-4bed-4286-83d6-27856ae10bce

## Fonctionnalités

- **Relances automatiques.** Un nouveau lead ou une nouvelle affaire, la réponse d’un client, une tâche terminée, la revue du matin : un agent lit tout le contexte et dépose la prochaine étape dans votre boîte de réception, avec sa recommandation, son degré de confiance et ses raisons. Les fiches ne changent que lorsque vous acceptez.
- **Tous les canaux sur une même chronologie.** Chacun connecte sa propre boîte mail (Gmail, Microsoft 365 ou tout serveur IMAP/SMTP), l’entreprise son numéro WhatsApp Business. Les messages sont rattachés aux leads et aux contacts, et les réponses rédigées partent de votre propre compte.
- **7 agents commerciaux.** Sales Expert pour échanger depuis n’importe quelle page, plus six agents qui travaillent en arrière-plan : le suivi des prospects, le suivi des opportunités, la revue des approbations, la préparation des tâches, les signaux d’entreprise et la saisie de formulaires, chacun avec ses déclencheurs, ses compétences et l’historique de ses exécutions.
- **Saisie intelligente.** Collez un e-mail, une conversation ou une carte de visite : l’IA le compare aux fiches existantes et en fait des leads ou une opportunité, que vous vérifiez avant d’enregistrer. Pour une nouvelle entreprise, le nom suffit : l’IA complète sa fiche à partir du web. Les leads en double sont repérés et fusionnés.
- **Signaux d’entreprise.** Chaque matin, l’agent des signaux d’entreprise cherche sur le web l’actualité des entreprises qui ont des opportunités en cours ou que vous suivez : levées de fonds, recrutements, changements de dirigeants, évolutions de l’activité et risques, avec leurs sources. Un signal important relance le suivi de leurs opportunités en cours.
- **Les validations ne bloquent plus.** L’agent de validation confronte une remise ou une condition à vos règles et aux décisions passées, puis rédige une recommandation et un commentaire pour la personne qui valide.
- **Tout le cycle de vente.** Leads, entreprises, contacts, opportunités, tâches, validations et rapports, avec un tableau des opportunités, un calendrier des tâches, une recherche dans toutes les fiches (⌘K / Ctrl+K) et des rôles appliqués fiche par fiche par le serveur.
- **Personnalisable.** Écrivez vos prix, vos plafonds de remise et votre rythme de relance en texte simple dans les consignes métier, et chaque agent les suit ; la méthode de chaque agent est une compétence modifiable. Le code source est ouvert : un agent de code peut changer le reste.
- **Auto-hébergé.** Vos données restent sur vos serveurs, avec les modèles de votre choix : DeepSeek, OpenAI, Claude, Gemini, Qwen et d’autres.

## Démarrage rapide

Envie de jeter un œil ? [Essayer en ligne](https://solutions.nocobase.com/crm/) : vous êtes connecté à un compte de démonstration, et toutes les données sont fictives.

### 1. Installer

**Avec Docker.** Une seule commande, sous Linux, macOS ou Windows (dans WSL) avec Docker installé. Elle lance NocoCRM avec PostgreSQL et range tout dans `~/.nococrm` :

```bash
curl -fsSL https://raw.githubusercontent.com/nocobase/NocoCRM/main/scripts/get-nococrm/install.sh | sh
```

Pour l’essayer avec les données d’exemple :

```bash
curl -fsSL https://raw.githubusercontent.com/nocobase/NocoCRM/main/scripts/get-nococrm/install.sh | sh -s -- --sample-data
```

Les autres options se placent aussi après `sh -s --`. Relancer la commande passe à la dernière version, après une sauvegarde des données ; `--help` liste les autres options. L’installateur parle anglais (ou chinois simplifié avec `--lang zh-CN`) et NocoCRM démarre dans cette langue ; chacun peut passer au français dans le menu de son compte.

**Avec un agent de code.** Le plus simple pour obtenir le code source. Ouvrez Claude Code, Codex ou Cursor dans le dossier qui doit accueillir NocoCRM, et donnez-lui l’une de ces consignes.

Pour l’essayer avec les données d’exemple :

```text
Installe NocoCRM depuis https://github.com/nocobase/NocoCRM et démarre-le avec les données d’exemple, en suivant son AGENTS.md et son README. Les données d’exemple n’existent pas en français : garde l’anglais comme langue par défaut.
```

Pour l’utiliser pour de vrai, sur une nouvelle base de données sans données d’exemple :

```text
Installe NocoCRM depuis https://github.com/nocobase/NocoCRM, mets le français comme langue par défaut et démarre-le sans les données d’exemple, en suivant son AGENTS.md et son README.
```

**À la main.** Il vous faut Node.js 24 ou plus récent et pnpm 11 (`corepack enable`). Les données vont par défaut dans un fichier SQLite ; PostgreSQL et MySQL fonctionnent aussi.

```bash
git clone https://github.com/nocobase/NocoCRM.git
cd NocoCRM
pnpm install
pnpm nocobase config init --dialect sqlite
APP_DEFAULT_LOCALE=fr-FR APP_SAMPLE_DATA=true pnpm dev
```

`APP_DEFAULT_LOCALE=fr-FR` définit le français comme langue par défaut, et `APP_SAMPLE_DATA=true` ajoute les données d’exemple au premier démarrage : une équipe commerciale avec ses clients, affaires, tâches, validations, e-mails et conversations. Elles sont en chinois simplifié quand la langue par défaut est le chinois, et en anglais sinon. Elles ne sont ajoutées qu’une fois, et les démarrages suivants n’y touchent pas ; quand vous démarrez pour de bon, utilisez une nouvelle base de données et retirez `APP_SAMPLE_DATA`.

Sans ce réglage, la langue par défaut est l’anglais. `APP_DEFAULT_LOCALE` ne vaut que pour ce démarrage ; pour garder le français comme langue par défaut, définissez `i18n.defaultLocale: fr-FR` dans `config.yml`. Chacun peut aussi changer sa propre langue dans le menu du compte.

### 2. Se connecter

Avec Docker, ouvrez l’adresse qu’affiche l’installateur à la fin et connectez-vous avec le compte et le mot de passe indiqués. Sinon, ouvrez l’adresse `Local:` qu’affiche `pnpm dev`, en général `http://127.0.0.1:13000/main/`, et connectez-vous avec `nocobase` et le mot de passe `admin123`.

### 3. Configurer un modèle d’IA

Ajoutez un service de modèle avec sa clé dans **Paramètres → AI → Modèles**, par exemple DeepSeek, OpenAI, Claude, Gemini ou Qwen. L’assistant et les agents en ont besoin ; tout le reste fonctionne sans.

La [documentation de NocoCRM](https://docs.nocobase.com/apps/crm/) (en anglais) couvre les premières étapes, les données de démonstration, les rôles, les agents, l'e-mail, WhatsApp et les paramètres.

Pour la mise en production, voir [Déployer sur un serveur](https://docs.nocobase.com/apps/crm/get-started#install) ; pour modifier le code ou passer à une nouvelle version, voir [Développement](https://docs.nocobase.com/apps/crm/development) et [Mise à niveau](https://docs.nocobase.com/apps/crm/upgrading).

## Licence

NocoCRM est construit sur NocoBase et publié sous la [licence NocoBase](../LICENSE.txt).

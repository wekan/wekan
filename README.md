# WeKan ® - Open Source kanban

## Downloads

https://wekan.fi/install/

## Screenshot

![Screenshot of WeKan Swimlanes view](https://wekan.fi/wekan-board-views.png)

## About WeKan ®

WeKan ® is a FLOSS collaborative kanban board application with MIT license.

Whether you’re maintaining a personal todo list, planning your holidays with some friends,
or working in a team on your next revolutionary idea, Kanban boards are an unbeatable tool
to keep your things organized. They give you a visual overview of the current state of your project,
and make you productive by allowing you to focus on the few items that matter the most.

Since WeKan ® is a free software, you don’t have to trust us with your data and can
install Wekan on your own computer or server. In fact we encourage you to do
that by providing one-click installation on various platforms.

- WeKan ® is used in [most countries of the world](https://snapcraft.io/wekan).
- WeKan ® largest user has 30k users using WeKan ® in their company.
- The language menu offers 245 choices across 172 languages, including regional variants.
- WeKan ® has been [translated](https://app.transifex.com/wekan/) into 234 locale catalogs;
  234 have non-English text for over 90% of source keys. This measures text coverage,
  not translation quality; language review and remaining translations are ongoing.
- [Databases](https://wekan.fi/docs/Databases/Supported/):
  - FerretDB v1 with SQLite, the default on every platform - bundle, Docker,
    Snap and Kubernetes - so no database server is needed.
  - Direct connections require **MongoDB 4.4 or newer** for both the application
    and the oplog, if enabled. Use older versions only as migration sources.
    Migrate to a newer MongoDB server or to a supported database through FerretDB.
  - FerretDB v1 versions that passed the WeKan database checks on December 9, 2026:
    - SQLite: 3.54.1 (embedded).
    - PostgreSQL: 14, 15, 16, 17, 18, 19.0.
    - pgrust: 0.4 beta.
    - YugabyteDB YSQL: 2025.2.6.0-b111, 2026.1.3.2-b1.
    - MySQL: 8.0, 8.4, 9.7.4, 26.10.0.
    - MariaDB: 10.11, 11.4, 11.8, 12.3.4, 13.1.2.
    - Percona Server for MySQL: 8.0, 8.4.
    - TiDB: 7.5.1.
    - Dolt SQL Server: 2.8.0.
    - Firebird: 3.0, 4.0, 5.0.
    - Oracle Database: 21c XE (21.3), 26ai Free.
    - Microsoft SQL Server: 2017, 2019, 2022, 2025.
    - SAP HANA Express: 2.0 SPS 08 (revision 88, image `2.00.088.00.20251110.1`).
    - Turso Database: Go bindings `v0.8.4`, local database file.
    - DuckDB: Go driver `v2.20001.0`, local database file.
    - libSQL Server: `sqld 0.24.33`, official Docker image.
  - [Amazon DocumentDB 8.0 via FerretDB v1](https://wekan.fi/docs/Databases/Supported/#amazon-documentdb-80)
    is an external proxy option. Live WeKan validation remains open.
  - [Azure Cosmos DB for MongoDB (RU)](https://wekan.fi/docs/Databases/Supported/#azure-cosmos-db-for-mongodb-ru)
    has a direct connection example with polling. Live WeKan validation is pending.
  - Direct MongoDB 6, 7, 8 and 9 pass database checks. MongoDB refuses to start
    on some Linux kernels from 6.19 to 7.0.13. See the [database matrix](https://wekan.fi/docs/Databases/Supported/).
- [Features](https://wekan.fi/docs/Features/):
  - Real-time user interface
  - [Large boards](https://wekan.fi/docs/Features/Admin-Panel/Problems/Large-Boards/)
    (upcoming release). By default, boards with more than 500 active cards load
    cards on demand. On desktop, scroll across columns or down swimlanes to
    load nearby lists. Each regular list shows a moving window of up to 30
    cards, prefetches ahead and releases old cards as you scroll.
    In a local Chromium test with MongoDB, a single list of 100,000 cards
    opened in 2.66 seconds. [Test and measurements](https://wekan.fi/docs/Features/Admin-Panel/Problems/Large-Boards/#scrolling-through-one-long-list).
  - [Recent features by release](https://wekan.fi/docs/Features/Newest-Features/)
  - [Help button](https://wekan.fi/docs/Features/Help-Button/): a ? at every feature place - board views, sidebar, Board and Member Settings,
    card sections, Admin Panel panes - shows What is it? and How it works? in your own language
  - All Boards page, Drag drop reorder with one or Multi-Selection:
    - Board icons at Remaining, (Sub)Workspaces, Archive
    - Shared Templates: Boards, Lists, Cards
    - Add Board / Import ([all import and export formats](https://wekan.fi/docs/Features/Board-Sidebar/Board-Settings/Import-Export/External-Tools/)):
      the tools are under the same headings as on the import page, a company's or a platform's products under its name
      - WeKan JSON and .zip
      - Choose a workspace for a batch of boards. Import multiple [GitHub repositories](https://wekan.fi/docs/Features/Board-Sidebar/Board-Settings/Import-Export/GitHub/)
        and rerun the import to fill gaps while keeping local edits.
      - Import [Hacker News](https://wekan.fi/docs/Features/Board-Sidebar/Board-Settings/Import-Export/Hacker-News/) discussions with nested replies and
        [Confluence Cloud](https://wekan.fi/docs/Features/Board-Sidebar/Board-Settings/Import-Export/Confluence/) pages or database entries as cards. Sync page text with List Sync.
      - Import [News.Lunduke.com](https://wekan.fi/docs/Features/Board-Sidebar/Board-Settings/Import-Export/Website/)
        stories from all categories or one topic such as Retro. Choose a sync interval to keep the board updated.
      - Turn [RSS and Atom](https://wekan.fi/docs/Features/Board-Sidebar/Board-Settings/Import-Export/Website/#rss-and-atom-feeds) entries into cards, download podcast episodes and
        export lists as RSS.
      - 37signals: Fizzy, Basecamp
      - Atlassian: Trello (JSON, and a .zip of many boards with their files), Jira
      - Google: Takeout (Tasks, Keep, Mail, Calendar, Chat), Tasks, Keep
      - Microsoft: Excel, GitHub, Planner, Azure DevOps Boards, Lists, Project (XML), Outlook (.msg), To Do, OneNote, Teams
      - Sandstorm grain backups: WeKan, Prioritize, Yet Another TODO list, μTodo, SandChat, EtherCalc,
        Radicale calendar and address book, Davros, Hacker CMS, Gogs, WordPress
      - Kanban and project tools: Kanboard, Nextcloud Deck, OpenProject, Asana, Zenkit, Focalboard, MeisterTask, Obsidian Kanban,
        ClickUp, Nullboard, Kanri, monday.com, Taiga, Wrike, Teamwork.com, Businessmap, Quire, Notion, Plane
      - Issue trackers and version control: GitLab, Gitea, Forgejo, Linear, Pivotal Tracker, Redmine
      - Task and to-do apps: todo.txt, Taskwarrior, Todoist, TickTick, Tasks.org, Super Productivity, Vikunja
      - Spreadsheets and tables: CSV / TSV
      - Text and outlines: Markdown, Leo, OPML, Org mode
      - Mail, calendars, chats and notes, each into the view it fits: Mail (mbox, .eml), iCalendar, Slack, Mattermost,
        Telegram, WhatsApp, Discord, Rocket.Chat, Evernote
      - [Website](https://wekan.fi/docs/Features/Board-Sidebar/Board-Settings/Import-Export/Website/): WordPress (.xml, and Squarespace, Wix and others that write it),
        WordPress REST API, Ghost, Blogger, Hugo / Jekyll / Eleventy / Astro (.zip of Markdown), HTML website and Medium (.zip), Substack
      - Fetched from the service's API with your credentials: Planka, KanbanFlow, Basecamp, Microsoft To Do, OneNote and Teams,
        Google Tasks and Keep
      - Large files are streamed to disk, within its free space or the Admin Panel limit
      - Import many boards at once: several export files, or a .zip of them, each its own board;
        One board per project splits an export of a whole app into a board per project
  - Colors and backgrounds for boards, swimlanes, lists, cards and labels
    - Overrides: 1 Admin Panel, 2 Board Settings, 3 Member Settings
  - Professional services (PSA), from the user menu:
    - [Workload and capacity](https://wekan.fi/docs/Features/Workload/): each person's hours against their working time across boards,
      absences, public holidays, allocations, placeholders for roles, billable utilization against a target, skills and who could do the work
    - [Budget and billing](https://wekan.fi/docs/Features/Billing/): rates and cost rates, budget against cost and forecast, margin and unbilled work,
      time by day and its approval, expenses, fixed fees and monthly retainers, quotes, invoices of a period
      with VAT, payments and credit notes, as PDF, SVG, Excel, CSV and Peppol e-invoice, with the payment QR codes and
      bank barcodes of many countries, in each currency's own decimals
  - Drag drop reorder with one or Multi-Selection:
    - Board icons to Workspaces at All Boards page
    - Swimlane, List, Minicard
 - Board
   - Top header: Mobile/Desktop view, Show/Hide Drag Handles, Starred Boards Bookmarks, Sort Boards, Filter, Search, Notifications, Member Settings
   - Member Settings:
     - Show My Dependencies, Show Board Dependencies, Import/Export JSON/SVG
       - Dependencies are for SAFe PI Plannings, drawing colored lines between cards, like Kendis or Scaled Agile Framework. Import Export as JSON and SVG.
     - My Cards, Due Cards, My Attachments, Search All Boards, Date Settings,
       Change color - override theme, Notifications Settings (Tray, Email, etc),
       Font change and Font size change, Change Avatar,
       Change Language (234 locale catalogs)
     - Change Settings: Show desktop drag handles, Submit editors with Enter,
       Open many cards at once, Play a sound when a checklist item is completed,
       Show cards count if list contains more than ... cards,
       Show rescue dialogue before closing for unsaved card descriptions
   - Board Views:
    - Swimlanes, Lists
      - Minicard: At list there is card, that has not been not opened yet
      - Card: Opened card popup of minicard
        - Attachments viewer for PDF and Office documents, and a slideshow that reads only what is on the screen -
          also of text, CSV, code, ZIP and tar listings, calendars, Outlook .msg and OpenDocument
        - [Search inside attachments](https://wekan.fi/docs/Features/Cards/Attachments/Attachment-Search-And-Integrity/) with Filter,
          Search and Search All Boards; every attachment's SHA-256 is checked when it is read, with a warning in
          Admin Panel / Problems when a file changed behind WeKan's back
        - The [card details width](https://wekan.fi/docs/Features/Cards/Card-Details-Width/) is remembered per user, and an admin
          sets the default as a percentage of the browser window
        - [Whiteboards](https://wekan.fi/docs/Features/Cards/Whiteboard/) import single-page PDFs and SVG files, including PDFs from Apple Freeform and Confluence.
          Move regions, replace text and draw together. Download the result as PDF or SVG, or save a PNG on the card.
        - Drag locations on a card to reorder the stops on its route.
        - Kanban and Scrum flow fields: Blocked, Class of service, MoSCoW priority, WSJF score
      - List policies, Definition of Ready, commitment point, WIP limit per person,
        lists split into Doing and Done
      - Drag drop reorder one or Multi-Selection: Swimlanes, Lists, Minicards, Checklists, Checklist Items
      - Collapse/Uncollapse: Menus, Swimlanes, Lists, Cards
    - The Board View menu, under its headings; each view shown, hidden and ordered per board:
      - Board: Swimlanes, Lists, Table, Group by Assignee, Bigboard, Map, Column sets
      - Calendar and time: Calendar, Calendar Mode, Multi Board Calendar, Time, Timeline,
        Gantt, Frappe Gantt, DHTMLX Gantt, Roadmap
      - Scrum: Product Backlog, Sprints, Sprint Report, Velocity, Burndown, Burnup, Release Burndown, Epic Progress
      - Kanban flow: Cumulative Flow, Control, Cycle Time, Flow Efficiency, Lead Time, Throughput Histogram,
        WIP Run, Aging WIP, Blocker Analysis, Monte Carlo Forecasts, Process Behavior (XmR),
        Work Item Size vs. Cycle Time, Created vs. Resolved, Net Flow, Time in List, Average Age,
        Throughput Run Chart, Due Date Performance
      - Overview: Statistics, Dashboard, Pulse, Workload, Distribution, Dependency Map, Activity Heatmap
      - Communication and code: Email, Chat, Version Control,
        [Website](https://wekan.fi/docs/Features/Board-Sidebar/Board-Settings/Import-Export/Website/): the board as a website, which a public board can show at its own address instead of the kanban,
        [Shop](https://wekan.fi/docs/Features/Board-Header/Board-Views/Shop/): the products on the cards as a web shop - cart, checkout, orders as cards, Budget and billing's payment methods - which a public board can show instead of the kanban
      - [Table](https://wekan.fi/docs/Features/Board-Header/Board-Views/Table-View/) fits columns to the page. Board and site admins can save column widths and row heights for everyone.
      - [Calendar](https://wekan.fi/docs/Features/Board-Header/Board-Views/Calendar/) includes a year view, file exports and private calendar subscriptions.
      - History displays Markdown links and emoji. Version Control history includes custom field names and values.
      - The charts and reports each have PDF and Excel export
   - Right Sidebar / Board Settings:
    - Rules: like IFTTT like Trello Butler
      - Lists, Bots and History views for Rules
      - Workflow view: like Jira Workflows
      - Blocks: like Scratch or Jira AutoBlocks, shows same IFTTT Rules
      - Import / Export IFTTT Rules; import n8n, Node-RED and Trello Butler; import / export Wrike workflows
     - Export board :
       - Select what to include: Card details, Board, Activities, Labels, People (Creator, Owner, Members, Assignees), Board Info (Board, List, Swimlane), Dates (Created, Received, Start, Due, End), Description, Custom Fields, Checklists, Subtasks, Comments, Attachments, Voting, Planning Poker, Stickers, Location (link to map based on coordinates), Dependencies, Sort, Scrum Settings
      - Export to ([all formats](https://wekan.fi/docs/Features/Board-Sidebar/Board-Settings/Import-Export/External-Tools/)):
        under the same headings as Import
       - WeKan: JSON with or without attachments, .zip with attachments; PDF, Excel, HTML, Calendar feed (iCal),
         Dependencies JSON/SVG, CSV , ; TSV
       - 37signals: Fizzy
       - Atlassian: Trello (JSON, .zip with attachments, or straight into Trello through its API), Jira
       - Microsoft: Planner, Azure DevOps Boards, Lists, Project (XML), Outlook (.eml), Teams, OneNote, GitHub
       - Sandstorm grain backups that Sandstorm restores: Prioritize, Yet Another TODO list, μTodo, SandChat, EtherCalc,
         Radicale calendar and address book, Davros, Hacker CMS
       - Kanban and project tools: Kanboard, Focalboard, MeisterTask, Obsidian Kanban, ClickUp, Nullboard, Kanri, monday.com,
         Wrike (Excel and workflow), Teamwork.com, Businessmap, Quire, Notion, Nextcloud Deck, OpenProject, Asana, Zenkit, Taiga
       - Issue trackers and version control: Linear, Pivotal Tracker, Redmine, GitLab, Gitea, Forgejo
       - Task and to-do apps: todo.txt, Taskwarrior, Todoist, TickTick, Tasks.org, Super Productivity, Vikunja
       - Text and outlines: Markdown, Leo, OPML, Org mode
       - Mail, chats and notes: mbox, Evernote, Mattermost, Rocket.Chat
       - Website: WordPress (.xml and REST API .json), Ghost, Blogger, Hugo / Jekyll / Eleventy / Astro (.zip of Markdown),
         HTML website (.zip, the published site ready for any web server)
       - Every export is written a page of cards at a time, so a large board exports without running out of memory
     - Export all boards at once (All Boards sidebar, or Multi-Selection): Excel as one workbook
       with a sheet per board, every other format as a .zip with a file per board
    - Scrum Settings: Definition of Ready and Done, Daily standup timer, Retrospective board
    - Change color theme, Change Background Image, Date settings
    - Settings:
      - Board View: Show/Hide and drag drop reorder what is shown at Public Board and Private Board
      - Swimlane: Scrum settings, Lock resize swimlane height, WIP Limit Groups
      - Board View: Show/Hide and drag drop reorder what is shown at Minicard and Card
  - Admin Panel
    - Settings
      - Version
      - Features: which features this WeKan offers, Card fields, Feature profiles,
        [Turn off all webhooks](https://wekan.fi/docs/Features/Admin-Panel/Settings/Turn-Off-All-Webhooks/) at once: every webhook screen hidden,
        nothing sent and no webhook added or changed on the server, the saved ones kept
      - Appearance: What is shown/hidden, Whitelabeling
      - Announcement
      - Accessibility
      - Translation: Add custom translation strings
      - PWA
      - Global Webhooks
      - Privacy and security: [Allowed addresses](https://wekan.fi/docs/Features/Admin-Panel/Admin-Panel-Allowed-Addresses/), the IPv4 and IPv6
        addresses and ranges the Admin Panel and the admin REST API can be used from
  - People
    - Email, Notifications, Domains, Organizations, Teams, People
    - Locked Users, Roles, Shared Templates
    - Login, SAML, LDAP, OAuth2 login providers, Passwordless login
  - Cloud, only in a container started with the environment variable `CLOUD=<its domain>`: the
    [Cloud Panel](https://wekan.fi/docs/Features/Admin-Panel/Cloud-Panel/). Its site administrators are the Cloud Admins - the first
    registered user is one - and keep the customer domains, each with its own WeKan and MongoDB or sharing this WeKan,
    merge many WeKans into one, with CloudFlare DNS, Caddy routes, invoices, support tickets and chat on a support board per
    domain, and the addresses a Cloud Admin may sign in from. A customer signs in there with the password of their own
    WeKan, checked against its database, and sees their invoices, tickets and chat. No REST API at that address
  - Attachments
    - Scheduled Backups, Continuous realtime backups, Move Attachments, Default Save Storage, Limits
    - Storage: MongoDB GridFS, Filesystem, S3/MinIO, Azure Blob, Google Cloud
    - Database migration
  - Problems
    - [Schedule maintenance jobs](https://wekan.fi/docs/Features/Admin-Panel/Problems/Scheduled-Jobs/), pause individual jobs and review incidents and backups by date.
    - Summary
    - Security
    - Delete: Optional enable permanent delete.
      - History Undo/Redo available at Board, List, Card, etc menus at Swimlanes and List views
    - Notifications
    - Reports
      - Security: shows any attempted attacks based on names from https://wekan.fi/hall-of-fame/ like built-in SIEM with country flag and city based of location of IP address based on location headers like CloudFlare etc
      - Impersonation
      - Performance, Speed, Tests, CPU usage, Instrumentation, Broken Cards, Files, Rules, Boards, Recovery, Offices, API, Database problems, Filesystem integrity
      - [Webhooks](https://wekan.fi/docs/Features/Admin-Panel/Problems/Webhooks/): every webhook, its board or Global, the user who added it and what it sends, tokens hidden
- [Platforms](https://wekan.fi/install/):
  - Windows/Mac/Linux bundle .zip
    - Open WeKanDesktop in the extracted folder to choose a language,
      locate stored data and check launch errors and exit codes in the logs.
  - Linux [Snap](https://snapcraft.io/wekan): Automatic updates
  - Linux AppImage
  - Docker, Kubernetes
  - [SaaS](https://wekan.fi/saas/): Free with App or Paid with Admin Panel
    - [Commercial Support](https://wekan.fi/commercial-support/)

## Portable installation and writable data

Set `WRITABLE_PATH` to the **files directory itself**, for example
`/srv/wekan_14.32/files` or `C:\WeKan\files`. A portable release has this layout
(the actual folder name follows the archive name).

```text
wekan_VERSION/
  WeKanDesktop            (WeKanDesktop.exe on Windows)
  README.txt
  scripts/                command-line launchers
  bundle/                 application and runtime
  files/                  WRITABLE_PATH
    db/                   local FerretDB SQLite database
    attachments/          card files
    avatars/              profile pictures
    private/              import recovery key
    backup/               local snapshots
    logs/                 application logs
    run/                  process state
    cache/                reusable runtime files
    tmp/                  temporary uploads and exports
```

Only create data under `WRITABLE_PATH`. Keep the program and scripts usable
on a read-only volume. Create subdirectories as needed. Standalone binaries
can embed the program and scripts. They use the same data layout and may
also create `bin/`, `versions/` and `wekan.env` inside `files/`.

Snap uses `$SNAP_COMMON/files` and Sandstorm uses `/var/files`. Older
configurations that specify a parent such as `/data` use `/data/files`.
Portable launchers reuse an existing `wekan-files/` beside the program
unless you set `WRITABLE_PATH` explicitly. Stop WeKan before moving data.
Keep the entire data directory together, including private keys. Never
append another `files/` to a path that already ends in `files`.

## Docker Containers

- [GitHub](https://ghcr.io/wekan/wekan)
```
image: ghcr.io/wekan/wekan:latest
```
- [Docker Hub](https://hub.docker.com/r/wekanteam/wekan)
```
image: wekanteam/wekan:latest
```
- [RedHat Quay.io](https://quay.io/wekan/wekan)
```
image: quay.io/wekan/wekan:latest
```

docker-compose.yml at https://github.com/wekan/wekan/blob/main/docker-compose.yml

## Standards

- [WeKan and Standard for Public Code](https://wekan.fi/standard-for-public-code/) assessment was made at 2023-11. At 2026 WeKan became full FLOSS with [FerretDB v1 Fork](https://github.com/wekan/FerretDB), also see 2026 talk WeKan 10 years at https://wekan.fi/docs for more details.
  Currently Wekan meets 9 out of 16 criteria out of the box.
  Some others could be met with small changes.

## Code stats

- [CII Best Practices](https://bestpractices.coreinfrastructure.org/projects/4619)
- [Code Climate](https://codeclimate.com/github/wekan/wekan)
- [Open Hub](https://www.openhub.net/p/wekan)
- [OSS Insight](https://ossinsight.io/analyze/wekan/wekan)

## Translate WeKan ® at Transifex

Translations to non-English languages are accepted only at [Transifex](https://app.transifex.com/wekan/wekan) using webbrowser.
New English strings of new features can be added as PRs to master branch file wekan/imports/i18n/data/en.i18n.json .

## WeKan ® feature requests and bugs

Please add most of your questions as GitHub issue: [WeKan ® Feature Requests and Bugs](https://github.com/wekan/wekan/issues).
It's better than at chat where details get lost when chat scrolls up.

## Discussions

[IRC](https://wekan.fi/docs/FAQ/IRC-FAQ/)

## FAQ

**NOTE**:

- Please read the [FAQ](https://wekan.fi/docs/FAQ/FAQ/) first
- Please don't feed the [trolls](https://wekan.fi/docs/FAQ/FAQ/#why-am-i-called-a-troll) and [spammers](https://wekan.fi/docs/FAQ/FAQ/#why-am-i-called-a-spammer) that are mentioned in the FAQ :)

## Requirements

- 1 GB RAM minimum free for WeKan ®. Production server should have minimum total 4 GB RAM.
  For thousands of users, for example with [Docker](https://github.com/wekan/wekan/blob/main/docker-compose.yml): 3 frontend servers,
  each having 2 CPU and 2 wekan-app containers. One backend wekan-db server with many CPUs.
- Enough disk space and alerts about low disk space. If you run out of disk space, MongoDB database gets corrupted.
- SECURITY: Updating to newest WeKan ® version very often. Please check you do not have automatic updates of Sandstorm or Snap turned off.
  Old versions have security issues because of old versions Node.js etc. Only newest WeKan ® is supported.
  WeKan ® on Sandstorm is not usually affected by any Standalone WeKan ® (Snap/Docker/Source) security issues.
- [Reporting all new bugs immediately](https://github.com/wekan/wekan/issues).
  New features and fixes are added to WeKan ® [many times a day](https://github.com/wekan/wekan/blob/main/CHANGELOG.md).
- [Backups](https://wekan.fi/docs/Backup/Backup/) of WeKan ® database once a day minimum.
  Bugs, updates, users deleting list or card, harddrive full, harddrive crash etc can eat your data. Use the [Undo / Redo](https://wekan.fi/docs/Features/Undo/) controls for changes that have a history record.
  Some bugs can cause WeKan ® board to not load at all, requiring manual fixing of database content.

## Roadmap and Demo

[Roadmap](https://boards.wekan.team/b/D2SzJKZDS4Z48yeQH/wekan-r-open-source-kanban-board-with-mit-license) - Public read-only board at WeKan ® demo.

[Developer Documentation](https://wekan.fi/docs/DeveloperDocs/Developer-Documentation/)

- There are many companies and individuals contributing code to WeKan ®, to add features and bugfixes
  [many times a day](https://github.com/wekan/wekan/blob/main/CHANGELOG.md).
- [Please add Add new Feature Requests and Bug Reports immediately](https://github.com/wekan/wekan/issues).
- [Commercial Support](https://wekan.fi/commercial-support/).

We also welcome sponsors for features and bugfixes.
By working directly with WeKan ® you get the benefit of active maintenance and new features added by growing WeKan ® developer community.

## Getting Started with Development

The main branch uses Meteor 3.x with Node.js 26.x.
See [CHANGELOG.md](https://github.com/wekan/wekan/blob/main/CHANGELOG.md) for the latest runtime updates.

To contribute, [create a fork](https://wekan.fi/docs/DeveloperDocs/Build-and-Create-Pull-Request/#2-click-create-fork-at-httpsgithubcomwekanwekan-webpage) and run `./build.sh` (or `./build.bat` on Windows) as detailed [here](https://wekan.fi/docs/DeveloperDocs/Build-and-Create-Pull-Request/#3-install-dependencies-build-wekan-and-run-the-dev-server). Once you're ready, please test your code and [submit a pull request (PR)](https://wekan.fi/docs/DeveloperDocs/Build-and-Create-Pull-Request/#5-if-it-works-create-pull-request).

Please refer to the [developer documentation](https://wekan.fi/docs/DeveloperDocs/Developer-Documentation/) for more information.

## First-Time Setup for Development

### Prerequisites

Before building WeKan from source, ensure you have:

- **Git** - for cloning the repository
- **Node.js 26.x** - WeKan requires Node.js 26.x
- **Meteor** - the JavaScript framework WeKan is built with

### Building WeKan

The `build.sh` script shows a two-level menu. The top level groups options into categories:

```
1) Setup   2) Dev server   3) Tests   4) Docker   5) Tools   6) Quit
```

You pick a category number, then the item number inside it (each submenu also has a `Back` entry). Building from source is a three-stage process:

1. **Setup -> Install dependencies** - Downloads all required Meteor packages and npm modules
2. **Setup -> Build WeKan** - Compiles the application
3. **Dev server -> localhost:3000** - Starts the development server at http://localhost:3000

```bash
# Clone your fork
git clone git@github.com:YOUR_USERNAME/wekan.git
cd wekan

# Make the script executable
chmod +x build.sh

# Step 1: Install dependencies (Setup -> Install dependencies)
./build.sh
# Press 1 (Setup) and Enter, then 1 (Install dependencies) and Enter

# Step 2: Build WeKan (Setup -> Build WeKan, after dependencies complete)
./build.sh
# Press 1 (Setup) and Enter, then 2 (Build WeKan) and Enter

# Step 3: Run WeKan in development mode (Dev server -> localhost:3000)
./build.sh
# Press 2 (Dev server) and Enter, then 1 (localhost:3000) and Enter
```

If a dev server is already running on that port, the **Dev server** options stop it automatically and start a fresh server on the same port.

### WSL Users

WSL users can use Snap. See [install docs](https://wekan.fi/install/).

## License

WeKan ® is released under the very permissive [MIT license](https://github.com/wekan/wekan/blob/main/LICENSE), and made
with [Meteor](https://www.meteor.com).

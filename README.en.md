# peertube-plugin-ldap-storage-stats

PeerTube plugin for **storage statistics grouped by LDAP department**.

No payments or premium accounts — only reporting: how much disk space and how many videos each department uses.

Requires **PeerTube ≥ 8.0** and **[peertube-plugin-auth-ldap](https://framagit.org/framasoft/peertube/peertube-plugin-auth-ldap)** (LDAP connection settings are taken from there).

Русский: [README.md](./README.md)

## Features

- Sync departments from Active Directory on demand (**Update from AD**)
- Statistics table on the plugin settings page (by department)
- Expandable rows with per-user breakdown (username, email, videos, storage)
- CSV export: summary by department and detailed by user
- **AD disabled** flag for LDAP users (after sync)
- Logging: sync summary, users not found in AD, users found among disabled accounts

LDAP connection (URL, bind DN, search base, filter) is read from **peertube-plugin-auth-ldap** — not duplicated in this plugin.

## Install

The built client (`dist/admin-settings.js`) is committed to the repository — no build step is required.

From the PeerTube instance directory:

```bash
cd /var/www/peertube/peertube-latest
sudo -u peertube NODE_CONFIG_DIR=/var/www/peertube/config NODE_ENV=production \
  npm run plugin:install -- --plugin-path /path/to/peertube-plugin-ldap-storage-stats/
```

Or from a git clone:

```bash
git clone <your-repo-url> peertube-plugin-ldap-storage-stats
# then plugin:install with --plugin-path as above
```

Restart PeerTube after install or upgrade.

## Configuration

Open **Administration → Plugins → ldap-storage-stats → Settings**:

| Setting | Description |
|---------|-------------|
| **Department LDAP attribute** | AD attribute for grouping (usually `department`) |
| **LDAP connection** | Info: configure auth-ldap plugin separately |

On the same page:

1. Click **Update from AD** to sync departments.
2. View the statistics table and export CSV if needed.

## How it works

1. **Users** — all non-blocked PeerTube users; storage is calculated from the database.
2. **Department** — for LDAP users (`pluginAuth = peertube-plugin-auth-ldap`), loaded from AD on sync and cached in plugin storage.
3. **Blocked in PeerTube** — excluded from sync and statistics.
4. **Disabled in AD** — found on a second LDAP pass; marked **AD disabled** in UI/CSV; still counted in stats until blocked in PeerTube.

Users without a department → `(not set)`.

## API (admin only)

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/plugins/ldap-storage-stats/router/stats` | Full report |
| `POST` | `/plugins/ldap-storage-stats/router/sync` | Sync from AD |
| `GET` | `/plugins/ldap-storage-stats/router/departments/:userId` | One user's department record |

## Logs

```bash
journalctl -u peertube -f | grep ldap-storage-stats
```

Examples:

```
[ldap-storage-stats] Sync done: processed=1180, notFound=1, withDepartment=1095, foundDisabled=60, errors=0
[ldap-storage-stats] LDAP user not found in AD: username=... userId=... lastLogin=...
[ldap-storage-stats] LDAP user found (AD disabled): username=... department=...
```

## Development

```bash
npm install
npm run build   # client/admin-settings.js → dist/admin-settings.js
```

After editing `client/`, rebuild `dist/` and commit it — PeerTube loads the built file.

Layout:

```
main.js
api/              HTTP routes
client/           Admin UI source
dist/             Built client (shipped with plugin)
config/           Plugin settings
services/         LDAP sync, stats, storage
utils/
languages/        en.json, ru.json
```

## Code layout

| File | Role |
|------|------|
| **`main.js`** | Entry point: settings + API routes on PeerTube startup |
| **`config/settings.js`** | Admin settings fields (department-attribute, LDAP hint) |
| **`api/routes.js`** | `GET /stats`, `POST /sync`, `GET /departments/:userId` |
| **`api/middleware/auth.js`** | Admin check for API |
| **`services/ldap-config.js`** | Reads **auth-ldap** settings from PeerTube DB |
| **`services/ldap-client.js`** | LDAP user lookup, department, ldapjs 3 |
| **`services/ldap-sync.js`** | Sync: LDAP users → AD → storage + logs |
| **`services/department-store.js`** | Cache `user-departments`, sync meta, `(not set)` |
| **`services/storage-stats.js`** | SQL for storage/videos, group by department |
| **`utils/ldap-filter.js`** | LDAP filters, username variants, two-pass search |
| **`utils/format-bytes.js`** | Byte formatting (server) |
| **`client/admin-settings.js`** | UI: table, expand rows, CSV, sync |
| **`dist/admin-settings.js`** | Built client (esbuild) |
| **`languages/*.json`** | Translations ru/en |

### Data flow

```
Update from AD → ldap-sync → ldap-client → department-store
Table / CSV    → storage-stats → department-store + SQL user/video
```

## License

MIT

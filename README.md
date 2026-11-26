# peertube-plugin-ldap-storage-stats

Плагин PeerTube для **статистики занятого места по подразделениям LDAP**.

Без оплат и premium — только отчётность: сколько места и видео у каждого подразделения.

Требуется **PeerTube ≥ 8.0** и **[peertube-plugin-auth-ldap](https://framagit.org/framasoft/peertube/peertube-plugin-auth-ldap)** (настройки подключения к LDAP берутся оттуда).

English: [README.en.md](./README.en.md)

## Возможности

- Синхронизация подразделений из Active Directory по кнопке **«Обновить из AD»**
- Таблица статистики на странице настроек плагина (по подразделениям)
- Раскрытие строки department — список пользователей (логин, email, видео, место)
- Выгрузка CSV: сводка по подразделениям и детально по пользователям
- Метка **«Отключён в AD»** для LDAP-пользователей (после синхронизации)
- Логи: итог sync, не найденные в AD, найденные среди отключённых учёток

Параметры LDAP (URL, bind DN, search base, filter) читаются из **peertube-plugin-auth-ldap** — в этом плагине не дублируются.

## Установка

Собранный клиент (`dist/admin-settings.js`) уже включён в репозиторий — сборка при установке не требуется.

Из каталога PeerTube:

```bash
cd /var/www/peertube/peertube-latest
sudo -u peertube NODE_CONFIG_DIR=/var/www/peertube/config NODE_ENV=production \
  npm run plugin:install -- --plugin-path /path/to/peertube-plugin-ldap-storage-stats/
```

Или из git:

```bash
git clone <url-репозитория> peertube-plugin-ldap-storage-stats
# затем plugin:install с --plugin-path как выше
```

После установки или обновления перезапустите PeerTube.

## Настройка

**Администрирование → Плагины → ldap-storage-stats → Настройки**:

| Параметр | Описание |
|----------|----------|
| **Атрибут department в LDAP** | Атрибут AD для группировки (обычно `department`) |
| **Подключение LDAP** | Подсказка: LDAP настраивается в плагине auth-ldap |

На той же странице:

1. **«Обновить из AD»** — синхронизация подразделений.
2. Таблица статистики и кнопки CSV.

## Как считается

1. **Пользователи** — все незаблокированные в PeerTube; место считается из БД.
2. **Подразделение** — для LDAP (`pluginAuth = peertube-plugin-auth-ldap`) берётся из AD при sync и кэшируется.
3. **Заблокированные в PeerTube** — не участвуют в sync и статистике.
4. **Отключённые в AD** — второй проход LDAP; в UI/CSV «Отключён в AD»; в статистике до блокировки в PeerTube.

Без подразделения → `(not set)`.

## API (только admin)

| Метод | Путь | Описание |
|-------|------|----------|
| `GET` | `/plugins/ldap-storage-stats/router/stats` | Полный отчёт |
| `POST` | `/plugins/ldap-storage-stats/router/sync` | Sync из AD |
| `GET` | `/plugins/ldap-storage-stats/router/departments/:userId` | Запись пользователя |

## Логи

```bash
journalctl -u peertube -f | grep ldap-storage-stats
```

Примеры:

```
[ldap-storage-stats] Sync done: processed=1180, notFound=1, withDepartment=1095, foundDisabled=60, errors=0
[ldap-storage-stats] LDAP user not found in AD: username=... userId=... lastLogin=...
[ldap-storage-stats] LDAP user found (AD disabled): username=... department=...
```

## Разработка

```bash
npm install
npm run build   # client/admin-settings.js → dist/admin-settings.js
```

После правок в `client/` пересоберите `dist/` и закоммитьте его — PeerTube грузит именно собранный файл.

Структура:

```
main.js
api/              HTTP-маршруты
client/           исходник админ-UI
dist/             собранный клиент (в поставке)
config/           настройки плагина
services/         LDAP sync, статистика
utils/
languages/        en.json, ru.json
```

## Структура кода

| Файл | Роль |
|------|------|
| **`main.js`** | Точка входа: настройки + API-роуты при старте PeerTube |
| **`config/settings.js`** | Поля в админке (department-attribute, подсказка про LDAP) |
| **`api/routes.js`** | `GET /stats`, `POST /sync`, `GET /departments/:userId` |
| **`api/middleware/auth.js`** | Проверка admin для API |
| **`services/ldap-config.js`** | Читает настройки из **auth-ldap** в БД PeerTube |
| **`services/ldap-client.js`** | LDAP-поиск пользователя, department, ldapjs 3 |
| **`services/ldap-sync.js`** | Sync: список LDAP-users → AD → storage + логи |
| **`services/department-store.js`** | Кэш `user-departments`, meta sync, `(not set)` |
| **`services/storage-stats.js`** | SQL по месту/видео, группировка по department |
| **`utils/ldap-filter.js`** | Фильтры LDAP, варианты username, 2 прохода |
| **`utils/format-bytes.js`** | Форматирование размера (server) |
| **`client/admin-settings.js`** | UI: таблица, раскрытие, CSV, sync |
| **`dist/admin-settings.js`** | Сборка client (esbuild) |
| **`languages/*.json`** | Переводы ru/en |

### Поток данных

```
«Обновить из AD» → ldap-sync → ldap-client → department-store
Таблица / CSV    → storage-stats → department-store + SQL user/video
```

## Лицензия

MIT

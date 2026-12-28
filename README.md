# AnixiEmail

Регистрация адресов `имя@anixi.lol` по приглашению, вход и чтение входящих на `https://mail.anixi.lol`. Интерфейс на Nuxt 4, API на Next.js и SMTP-приёмник в одном процессе Node.js. Пароли хранятся как хеши scrypt. Ящики, письма и вложения хранятся в SQLite в томе `anixiemail_mail-data`.

## Код приглашения и Ledger

При переносе на сервер добавьте две строки из локального `.env` в файл `.env` рядом с `compose.yaml`. Git исключает этот файл. Сохраните остальные серверные настройки и ограничьте доступ к файлу командой `chmod 600 .env`.

| Переменная | Назначение |
| --- | --- |
| `REGISTRATION_CODE` | Общий многоразовый код для регистрации через сайт. Пустое значение закрывает регистрацию. Для входа в существующий ящик нужен только пароль. |
| `LEDGER_API_TOKEN` | Секрет серверов AnixiEmail и Ledger. Даёт доступ к ящикам, созданным через API Ledger. При пустом значении или совпадении с кодом приглашения API отключается. |

Для новой установки можно сгенерировать два разных значения командой `openssl rand -hex 32`, запустив её отдельно для каждой переменной. После изменения `.env` примените настройки командой `docker compose up -d --wait`. При смене токена обновите его на обоих серверах.

Файл `LEDGER_API.private.md` содержит выданный токен и предназначен для владельца интеграции. При ротации вручную обновите или удалите его локальную копию. Версия с заполнителем подходит для Git. [Документация API Ledger](LEDGER_API.md)

## Запуск на сервере

Установите Docker с актуальным Compose. В каталоге с `compose.yaml` запустите оба контейнера и проверьте их состояние.

```sh
docker compose up -d --build --wait
docker compose ps
```

- **Веб** доступен на `127.0.0.1:3080`. Контейнер фронтенда отдаёт Nuxt и передаёт `/api/` бэкенду.
- **Входящая почта** поступает напрямую на TCP-порт 25. Порт должен быть свободен и доступен извне у хостера и в сетевом экране.
- **Регистрация** доступна по коду из `REGISTRATION_CODE`. Новые ящики Ledger создаются с токеном через `/api/v1/mailboxes`.

### Caddy

Если Caddy работает на самом сервере, добавьте блок в существующий Caddyfile и перезагрузите конфигурацию Caddy. [Документация reverse_proxy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy)

```caddyfile
mail.anixi.lol {
    reverse_proxy 127.0.0.1:3080
}
```

Если Caddy запущен в Docker, подключите его к сети `anixiemail_default` и используйте `reverse_proxy frontend:8080`.

### DNS

Сначала сверьте текущий MX домена с адресом сервера. Cloudflare может показывать в ответе DNS имя вида `_dc-mx.…`. Проверьте, на какой IP оно указывает. Если этот IP принадлежит серверу AnixiEmail, существующий маршрут уже ведёт на него. [Cloudflare об именах _dc-mx](https://developers.cloudflare.com/dns/manage-dns-records/troubleshooting/unexpected-dns-records/)

```sh
dig +short MX anixi.lol
dig +short A mail.anixi.lol
```

Для прямой настройки в Cloudflare подойдут следующие записи. Учитывайте, что изменение MX переключает входящую почту всех адресов `@anixi.lol`. [Настройка почтовых записей в Cloudflare](https://developers.cloudflare.com/dns/manage-dns-records/how-to/email-records/)

| Тип | Имя | Значение | Настройка |
| --- | --- | --- | --- |
| A | mail | Публичный IPv4 сервера | DNS only |
| MX | @ | mail.anixi.lol | Приоритет 10 |

### STARTTLS

Для SMTP при старте автоматически создаётся самоподписанный сертификат. Отправители со строгой проверкой TLS могут отклонить его. Для доверенного STARTTLS поместите цепочку сертификата почтового хоста в `certs/fullchain.pem` и закрытый ключ в `certs/privkey.pem`. Процессу с UID 1000 нужен доступ на чтение. После установки или обновления файлов выполните `docker compose restart backend`. HTTPS сайта обслуживает Caddy.

### Проверка доставки

Откройте `https://mail.anixi.lol`, создайте ящик и отправьте на его полный адрес письмо из внешнего сервиса. Входящие обновляются каждые 12 секунд. Получатель должен существовать к моменту отправки. Лимит SMTP на письмо с учётом кодирования вложений составляет 15 МиБ. HTML-письма отображаются в виде текста со ссылками.

Для проверки состояния сервисов выполните `docker compose logs --tail 50 backend frontend`. При обновлении используйте `docker compose up -d --build --wait`. Команда `docker compose down -v` удаляет том со всей почтой.

## Локальный запуск

```sh
SMTP_BIND=127.0.0.1:2525 docker compose up -d --build --wait
```

Для проверки создайте ящик `test` и отправьте письмо локальному SMTP-приёмнику. [Открыть локальную почту](http://127.0.0.1:3080)

```sh
curl --url smtp://127.0.0.1:2525 --mail-from sender@example.org --mail-rcpt test@anixi.lol --crlf --upload-file - <<'MAIL'
From: sender@example.org
To: test@anixi.lol
Subject: Hello, AnixiEmail

Local delivery works.
MAIL
```

<details>
<summary>Фоновая иллюстрация и запрос для воспроизведения</summary>

Файл [frontend/public/coast.webp](frontend/public/coast.webp) создан встроенным ImageGen и сохранён в WebP.

Wide 16:9 full-bleed wallpaper illustration for a mail app. Hand-painted coastal landscape, luminous pale sky blue summer sky, airy white billowing clouds on the edges, calm turquoise sea, tiny white sails. On the LEFT edge a prominent beautiful white lighthouse with vermilion red roof and one red stripe on a rocky green headland, a little white cottage with a red roof, paths, lush trees and wild grasses. On the RIGHT a distant hazy coastal village, layers of soft blue mountains jutting into the sea, one distinct sailboat with a white sail in the blue water. A few gracefully gliding seagulls in the sky on the right. Sunlit glints on sea. Composition for a centered user interface: the middle 40 percent of the picture is open quiet pale sky and water, put lighthouse at 15 percent from left, its lantern at 42 percent from top. Low horizon about 73 percent from the top. Immersive, idyllic, serene, beautifully art-directed, detailed painterly background art from a hand-drawn animated feature, gentle gouache brushwork with subtle paper grain. Airy daylight, vivid sky blue, white, lush leaf greens and cobalt blue shadows. No UI, no lettering or text, no humans, no logos or borders.

</details>

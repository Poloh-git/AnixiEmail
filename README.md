# AnixiEmail

Регистрация адресов `имя@anixi.lol` по приглашению, приём и отправка писем на `https://mail.anixi.lol`. Интерфейс на Nuxt 4, API на Next.js, SMTP-приёмник и очередь доставки в одном процессе Node.js. Пароли хранятся как хеши scrypt. Ящики, письма, вложения и ключ DKIM хранятся в томе `anixiemail_mail-data`.

## Код приглашения и Ledger

Если на сайте появилось сообщение «Регистрация сейчас закрыта», у запущенного бэкенда пустое значение `REGISTRATION_CODE`. Откройте на сервере `.env` в папке AnixiEmail рядом с `compose.yaml`. Скопируйте туда строку `REGISTRATION_CODE=…` из локального `.env` или задайте собственный длинный случайный код. Переменная должна встречаться один раз. После изменения выполните в этом каталоге следующие команды.

```sh
docker compose up -d --build --wait
curl -fsS http://127.0.0.1:3080/api/auth/session
```

В ответе обновлённого сервера должно быть `"registrationOpen":true`. Обновите страницу, выберите «Регистрация», введите имя ящика, пароль и значение кода после знака `=`. Для личной регистрации можно затем очистить значение `REGISTRATION_CODE=` и повторно выполнить `docker compose up -d --wait`. Созданный ящик останется доступен по паролю.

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

## Отправка писем

Нажмите «Написать» или «Ответить», укажите один адрес и текст, затем нажмите «Отправить». Тема необязательна. Поддерживаются текстовые письма до 100 000 символов, до 30 отправок в минуту с ящика. Доставка между адресами AnixiEmail проходит внутри сервиса.

Статус внешнего письма отображается в «Отправленных». «Отправлено» означает, что почтовый сервер принял письмо. При временной ошибке очередь повторяет попытку через 1, 5, 15, 60, 120, 240, 360 и 600 минут. В случае окончательного отказа откройте письмо, чтобы увидеть причину. Используйте один экземпляр backend для тома с SQLite.

### Прямая доставка с VPS

По умолчанию AnixiEmail находит MX получателя и подключается к нему по TCP 25 с STARTTLS. Проверьте у хостера разрешение на **исходящие** соединения по порту 25. Уточните внешний IP, с которого уходят письма. Пример ниже рассчитан на IPv4 `31.76.240.188`.

1. После запуска новой версии на VPS получите публичную запись DKIM командой ниже. Ключи создаются индивидуально для каждого тома. Скопируйте всю строку, начинающуюся с `v=DKIM1;`. Приватный `dkim.pem` храните только на сервере.

   ```sh
   docker compose exec -T backend cat /app/data/dkim.txt
   ```

2. В Cloudflare → DNS → Records настройте записи для исходящей почты.

   | Тип | Имя | Значение | Режим |
   | --- | --- | --- | --- |
   | A | `smtp` | `31.76.240.188` | DNS only |
   | TXT | `@` | `v=spf1 ip4:31.76.240.188 ~all` | Auto |
   | TXT | `anixi._domainkey` | Полная строка из `dkim.txt` на VPS | Auto |
   | TXT | `_dmarc` | `v=DMARC1; p=none` | Auto |

   Если для домена уже есть SPF, добавьте `ip4:31.76.240.188` в существующую запись перед `all`. При действующей политике DMARC сохраните её. Для работающего IPv6 добавьте соответствующие AAAA, SPF и обратную запись.

3. В панели хостинга задайте обратную DNS-запись PTR для `31.76.240.188` со значением `smtp.anixi.lol`. Именно это имя почтовый сервер сообщает при отправке. [Требования Gmail к отправителям](https://support.google.com/mail/answer/81126?hl=ru)

4. Отправьте письмо на свой внешний ящик и проверьте статус в «Отправленных», затем проверьте письмо на принимающей стороне. В Gmail откройте «Показать оригинал» и проверьте SPF, DKIM и DMARC.

### Отправка через SMTP-провайдера

Если хостинг блокирует исходящий порт 25 или ограничивает настройку PTR, подключите провайдера с подтверждённым доменом `anixi.lol`. Используйте рекомендованные им настройки DNS. Укажите выданные параметры в серверном `.env` и выполните `docker compose up -d --wait`.

```dotenv
SMTP_RELAY_HOST=smtp.provider.example
SMTP_RELAY_PORT=587
SMTP_RELAY_USER=логин_провайдера
SMTP_RELAY_PASSWORD=пароль_провайдера
```

Порт 587 использует STARTTLS, порт 465 — TLS с начала соединения. Сертификат проверяется в обоих режимах. Для возврата к прямой доставке очистите все четыре настройки провайдера.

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

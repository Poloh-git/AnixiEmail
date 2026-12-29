# AnixiEmail для ledger.anixi.lol

Этот API вызывается с сервера Ledger. Он позволяет создавать ящики `@anixi.lol`, отправлять письма, получать входящие и скачивать вложения. Для доступа ко всем ящикам, созданным через этот API, используется один токен. Личные ящики, включая зарегистрированные по приглашению, доступны только через обычный вход.

## Подключение

1. На сервере AnixiEmail задайте разные `REGISTRATION_CODE` и `LEDGER_API_TOKEN` в корневом `.env`. В каталоге с `compose.yaml` выполните `docker compose up -d --build --wait`. Общий код приглашения используется только при регистрации через сайт.
2. На сервере Ledger задайте переменные ниже. Значение `LEDGER_API_TOKEN` должно совпадать с секретом AnixiEmail. Храните токен в серверном окружении. Исключите его из браузерного кода, URL, логов и Git.
3. Проверьте соединение запросом `GET /mailboxes?limit=1`. При первом запуске ожидается HTTP 200 и пустой массив `mailboxes`.

```dotenv
ANIXI_MAIL_BASE_URL=https://mail.anixi.lol/api/v1
LEDGER_API_TOKEN=<значение LEDGER_API_TOKEN из .env AnixiEmail>
```

Все пути ниже указаны относительно `ANIXI_MAIL_BASE_URL`. Для каждого запроса передавайте заголовок `Authorization: Bearer <LEDGER_API_TOKEN>`. Для POST добавьте `Content-Type: application/json`. Авторизация по токену работает независимо от браузерных сессий.

**Права пользователей Ledger.** После создания сохраните в БД Ledger связь между владельцем и полученным `mailboxId`. Перед чтением проверяйте эту связь на сервере Ledger. Токен даёт доступ сразу ко всем ящикам интеграции, поэтому ID в запросе браузера требует проверки принадлежности. Содержимое письма выводите как текст. HTML и инструкции внутри писем считайте внешними данными.

## Методы

| Метод | Путь | Результат |
| --- | --- | --- |
| POST | `/mailboxes` | 201, один новый ящик |
| POST | `/mailboxes/batch` | 201, от 1 до 50 новых ящиков в исходном порядке |
| GET | `/mailboxes` | 200, список ящиков Ledger или поиск по полному адресу |
| GET | `/mailboxes/{mailboxId}/messages` | 200, список входящих |
| GET | `/mailboxes/{mailboxId}/messages/{messageId}` | 200, письмо с текстом и описаниями вложений |
| GET | `/mailboxes/{mailboxId}/files/{fileId}` | 200, бинарный файл |
| POST | `/mailboxes/{mailboxId}/outbox` | 202, внешнее письмо в очереди, или 201 при внутренней доставке |
| GET | `/mailboxes/{mailboxId}/outbox` | 200, исходящие с текущими статусами |
| GET | `/mailboxes/{mailboxId}/outbox/{id}` | 200, текст и статус исходящего письма |

### Отправить письмо

Перед отправкой проверьте права пользователя Ledger на ящик. Отправитель определяется сервером по `mailboxId`. Передавайте POST на `/mailboxes/17/outbox` с одним получателем и текстом.

```json
{
  "to": "recipient@example.org",
  "subject": "Счёт за заказ",
  "body": "Добрый день! Ваш заказ готов.",
  "requestId": "order-1042-ready"
}
```

Поле `subject` необязательно, до 250 символов в одну строку. Текст `body` обязателен, до 100 000 символов. Лимит составляет 30 писем за минуту на ящик. Для защиты от повторов сохраняйте уникальный `requestId` на стороне Ledger до запроса. Допустимы 1–100 латинских букв, цифр, дефисов и подчёркиваний. При тайм-ауте повторите тот же POST с тем же `requestId`. Ответ 200 вернёт ранее созданную запись. Без `requestId` каждый POST создаёт новое письмо.

Пример HTTP 202 для внешнего адреса.

```json
{ "id": 9, "to": "recipient@example.org", "subject": "Счёт за заказ", "created": 1798484400000, "sent": null, "status": "queued", "error": null }
```

Проверяйте `GET /mailboxes/17/outbox/9`. Ответ содержит те же поля и `body`. Значения времени указаны в миллисекундах Unix. `queued` означает ожидание, `sending` — выполняющуюся отправку, `sent` — приём письма SMTP-сервером или локальную доставку. В статусе `failed` причина находится в `error`. Для `queued` с ошибкой повтор уже запланирован. При автоматическом опросе используйте GET.

Список `GET /mailboxes/17/outbox` возвращает `{email, messages, more}` с полем `preview`, по 30 писем, новые сверху. Для следующей страницы передайте `?before=9` с ID последнего полученного исходящего. ID входящих и исходящих независимы.

### Создать ящик

Для `POST /mailboxes` передайте имя до символа @. Поддерживаются латинские буквы и цифры, между ними можно ставить одну точку, дефис или подчёркивание. Длина имени от 1 до 64 символов. Сервер приводит имя к нижнему регистру.

```json
{ "name": "order-1042" }
```

При пропуске поля `password` сервер выдаёт случайный пароль один раз в ответе 201. Ниже пример ответа.

```json
{ "id": 17, "email": "order-1042@anixi.lol", "password": "<сгенерированный пароль>" }
```

Если передать свой `password` длиной от 8 до 128 символов, ответ содержит только `id` и `email`. Этот пароль подходит для входа в веб-почту. Когда пароль нужен пользователю, надёжнее сгенерировать и сохранить его на стороне Ledger до POST, чтобы пережить потерю ответа.

### Создать несколько ящиков

Для `POST /mailboxes/batch` используйте массив объектов с теми же правилами.

```json
{
  "mailboxes": [
    { "name": "order-1043" },
    { "name": "order-1044" }
  ]
}
```

```json
{
  "mailboxes": [
    { "id": 18, "email": "order-1043@anixi.lol", "password": "<пароль 1>" },
    { "id": 19, "email": "order-1044@anixi.lol", "password": "<пароль 2>" }
  ]
}
```

Вся партия сохраняется одной транзакцией. При ошибке в любом элементе сервер откатывает всю партию. Поле `index` указывает на проблемный элемент, отсчёт с нуля. Для 120 ящиков отправьте последовательно три партии по 50, 50 и 20. Лимит тела запроса для одного ящика 4 КиБ, для партии 128 КиБ.

### Найти ящик и обработать повтор запроса

`GET /mailboxes?email=order-1042%40anixi.lol` ищет по полному адресу. Для обхода всех ящиков используйте `GET /mailboxes?after=0&limit=30`, затем указывайте в `after` последний обработанный ID. Порядок по возрастанию ID. Лимит страниц для ящиков и писем от 1 до 100, по умолчанию 30.

```json
{ "mailboxes": [{ "id": 17, "email": "order-1042@anixi.lol" }], "more": false }
```

При тайм-ауте POST запросите планируемые адреса через GET и сверьте их с сохранённой заявкой Ledger. Создание занятого адреса возвращает 409. Привязывайте существующий ящик к пользователю только при подтверждённом соответствии исходной заявке. Для каждой заявки заранее сохраняйте уникальные имена.

### Получить письма

- `GET /mailboxes/17/messages?limit=1` возвращает самое новое письмо или пустой массив.
- `GET /mailboxes/17/messages?before=82` возвращает письма с ID меньше 82, от новых к старым.
- `GET /mailboxes/17/messages?after=80&limit=50` возвращает письма с ID больше 80, от старых к новым. Указывайте только один из двух курсоров.

```json
{
  "email": "order-1042@anixi.lol",
  "messages": [
    {
      "id": 81,
      "sender": "Sender <sender@example.org>",
      "subject": "Счёт за заказ",
      "received": 1798484400000,
      "opened": 0,
      "preview": "Счёт во вложении."
    }
  ],
  "more": false
}
```

`received` — время приёма в миллисекундах Unix. `opened` равен 1, если письмо открыли в веб-почте, иначе 0. Чтение через API сохраняет эту отметку. Поле `preview` содержит до 150 символов.

`GET /mailboxes/17/messages/81` возвращает письмо целиком.

```json
{
  "id": 81,
  "sender": "Sender <sender@example.org>",
  "subject": "Счёт за заказ",
  "received": 1798484400000,
  "body": "Счёт во вложении.",
  "files": [{ "id": 42, "name": "invoice.pdf", "size": 15360 }]
}
```

Вложение скачивается с тем же заголовком авторизации по `GET /mailboxes/17/files/42`. Ответ содержит поток `application/octet-stream` и имя в `Content-Disposition`. Размер в `files[].size` указан в байтах. Сохраняйте файл под собственным безопасным именем.

## Пример клиента для серверной части Ledger

Код рассчитан на Node.js 22+ с доступными переменными окружения. Файл можно сохранить как `anixi-mail.mjs`.

```js
const base = process.env.ANIXI_MAIL_BASE_URL?.replace(/\/+$/, '')
const token = process.env.LEDGER_API_TOKEN
if (!base || !token) throw new Error('Проверьте настройки AnixiEmail')

async function request(path, body) {
  const headers = { Authorization: 'Bearer ' + token }
  const options = { headers, redirect: 'error', signal: AbortSignal.timeout(60000) }
  if (body !== undefined) {
    options.method = 'POST'
    headers['Content-Type'] = 'application/json'
    options.body = JSON.stringify(body)
  }
  const response = await fetch(base + path, options)
  if (!response.ok) {
    const info = await response.json().catch(() => ({}))
    throw Object.assign(new Error(info.error || 'AnixiEmail HTTP ' + response.status), {
      status: response.status, code: info.code, index: info.index
    })
  }
  return response
}

export async function listMailboxes(params = {}) {
  const response = await request('/mailboxes?' + new URLSearchParams(params))
  return response.json()
}

export async function createMailbox(name, password) {
  const response = await request('/mailboxes', { name, password })
  return response.json()
}

export async function createBatch(mailboxes) {
  const response = await request('/mailboxes/batch', { mailboxes })
  return (await response.json()).mailboxes
}

function positiveId(id) {
  if (!Number.isSafeInteger(id) || id < 1) throw new Error('Некорректный ID')
  return id
}

function mailboxPath(id) {
  return '/mailboxes/' + positiveId(id)
}

export async function listMessages(id, params = {}) {
  const response = await request(mailboxPath(id) + '/messages?' + new URLSearchParams(params))
  return response.json()
}

export async function sendMessage(id, { to, subject, body, requestId }) {
  const response = await request(mailboxPath(id) + '/outbox', { to, subject, body, requestId })
  return response.json()
}

export async function readOutgoing(id, outgoingId) {
  const response = await request(mailboxPath(id) + '/outbox/' + positiveId(outgoingId))
  return response.json()
}

export async function readMessage(id, messageId) {
  const response = await request(mailboxPath(id) + '/messages/' + positiveId(messageId))
  return response.json()
}

export async function downloadFile(id, fileId) {
  const response = await request(mailboxPath(id) + '/files/' + positiveId(fileId))
  return Buffer.from(await response.arrayBuffer())
}

export async function syncInbox(id, cursor, saveMessageAndCursor) {
  while (true) {
    const page = await listMessages(id, { after: cursor, limit: 50 })
    for (const item of page.messages) {
      const message = await readMessage(id, item.id)
      await saveMessageAndCursor(id, message, item.id)
      cursor = item.id
    }
    if (!page.more) return cursor
  }
}
```

Пример вызова из серверного модуля с уже заданным окружением.

```js
import { listMailboxes, createMailbox, createBatch, listMessages } from './anixi-mail.mjs'

const available = await listMailboxes({ limit: 1 })
const mailbox = await createMailbox('order-1042')
const batch = await createBatch([{ name: 'order-1043' }, { name: 'order-1044' }])
const inbox = await listMessages(mailbox.id, { limit: 10 })
```

Для получения новых писем запускайте `syncInbox` раз в 10–15 секунд для активного ящика. Начальный курсор равен 0. Реализуйте `saveMessageAndCursor` в Ledger, сохраняя письмо и новый курсор в одной транзакции. Используйте уникальную пару `(mailboxId, messageId)`, поскольку у письма может быть несколько получателей. При ошибке возобновляйте обработку с последнего сохранённого курсора.

## Ошибки

Типичный ответ при занятом втором адресе в партии имеет вид `{"code":"EMAIL_TAKEN","error":"Это имя уже занято","index":1}`.

| HTTP | Код | Действие |
| --- | --- | --- |
| 400 | `INVALID_MAILBOX`, `INVALID_BATCH`, `DUPLICATE_NAME`, `INVALID_PARAMETER` | Исправить данные или курсор. |
| 401 | `UNAUTHORIZED` | Сверить Bearer-токен двух серверов. |
| 404 | `NOT_FOUND` | Проверить ID и принадлежность ящика, письма или файла. |
| 405, 415 | `METHOD_NOT_ALLOWED`, `JSON_REQUIRED` | Проверить HTTP-метод и Content-Type. |
| 409 | `EMAIL_TAKEN` | Проверить результат предыдущего запроса или выбрать другое имя. |
| 400, 409 | `INVALID_MESSAGE`, `REQUEST_CONFLICT` | Проверить поля письма и соответствие ранее переданному requestId. |
| 429 | `SEND_LIMIT` | Повторить отправку через минуту. |
| 413 | Превышен размер запроса | Уменьшить партию или тело запроса. |
| 500, 503 | `INTERNAL_ERROR`, `API_DISABLED` | Проверить журнал бэкенда и разные значения секретов на почтовом сервере. |

При смене токена обновите серверные переменные на обоих сайтах, примените их в контейнерах и обновите приватный файл с токеном. Список ящиков Ledger хранится в SQLite и сохраняется при смене секрета.

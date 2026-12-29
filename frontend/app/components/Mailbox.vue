<script setup>
import {
  ArrowLeft, Check, ChevronLeft, ChevronRight, Copy, Inbox, LoaderCircle, LogOut, RefreshCw,
  Reply, Send, SquarePen
} from '@lucide/vue'

const props = defineProps({ email: { type: String, required: true } })
const emit = defineEmits(['session-change'])
const messages = ref(null)
const opened = ref(null)
const folder = ref('messages')
const composing = ref(false)
const reply = ref(null)
const outgoing = computed(() => folder.value === 'outbox')
const folderName = computed(() => outgoing.value ? 'Отправленные' : 'Входящие')
const replyTo = computed(() => {
  const sender = opened.value?.sender || ''
  return sender.match(/<([^<>\s]+@[^<>\s]+)>/)?.[1] || (/^[^<>\s]+@[^<>\s]+$/.test(sender) ? sender : '')
})
const loading = ref(false)
const copied = ref(false)
const error = ref('')
const cursors = ref([])
const more = ref(false)
let refreshTimer
let copiedTimer

useHead({ title: () => (composing.value ? 'Новое письмо' : opened.value?.subject || folderName.value) + ' · AnixiEmail' })

function formatTime(timestamp) {
  const date = new Date(timestamp)
  const today = new Date()
  const options = date.toDateString() === today.toDateString()
    ? { hour: '2-digit', minute: '2-digit' }
    : { day: 'numeric', month: 'short', year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric' }
  return date.toLocaleString('ru-RU', options)
}

async function request(action) {
  if (loading.value) return
  loading.value = true
  error.value = ''
  try {
    await action()
  } catch (e) {
    if (e.status === 401) emit('session-change')
    else error.value = 'Не удалось связаться с сервером. Попробуйте ещё раз.'
  } finally {
    loading.value = false
  }
}

function load(page = cursors.value) {
  return request(async () => {
    const data = await $fetch('/api/' + folder.value, { query: { before: page.at(-1) } })
    if (data.email !== props.email) return emit('session-change')
    messages.value = data.messages
    more.value = data.more
    cursors.value = page
  })
}

function selectFolder(value) {
  if (loading.value) return
  folder.value = value
  opened.value = null
  messages.value = null
  cursors.value = []
  load()
}

function compose(answer = false) {
  reply.value = null
  error.value = ''
  if (answer) {
    const subject = opened.value.subject || ''
    const prefix = /^re:/i.test(subject) ? '' : 'Re: '
    reply.value = { address: replyTo.value, subject: (prefix + subject).replace(/[\r\n]/g, ' ').slice(0, 250) }
  }
  composing.value = true
}

function submitted() {
  composing.value = false
  selectFolder('outbox')
}

function openMessage(id) {
  request(async () => {
    opened.value = await $fetch('/api/' + folder.value + '/' + id)
  })
}

function back() {
  opened.value = null
  load()
}

function logout() {
  request(async () => {
    await $fetch('/api/auth/logout', {
      method: 'POST', headers: { 'X-Anixi': '1' }, body: {}
    })
    emit('session-change')
  })
}

async function copyAddress() {
  try {
    await navigator.clipboard.writeText(props.email)
    copied.value = true
    clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => { copied.value = false }, 1600)
  } catch {
    error.value = 'Выделите адрес и скопируйте его вручную.'
  }
}

function refresh() {
  if (document.hidden || composing.value) return
  if (!opened.value && !cursors.value.length) load()
}

function refreshDelivery() {
  if (!outgoing.value || composing.value || document.hidden || loading.value) return
  const pending = item => ['queued', 'sending'].includes(item.status)
  if (opened.value && pending(opened.value)) openMessage(opened.value.id)
  else if (!opened.value && messages.value?.some(pending)) load()
}

let deliveryTimer
onMounted(() => {
  load()
  refreshTimer = setInterval(refresh, 12000)
  deliveryTimer = setInterval(refreshDelivery, 3000)
  document.addEventListener('visibilitychange', refresh)
})
onUnmounted(() => {
  clearInterval(refreshTimer)
  clearInterval(deliveryTimer)
  clearTimeout(copiedTimer)
  document.removeEventListener('visibilitychange', refresh)
})
</script>

<template>
  <section class="panel mailbox">
    <header>
      <Brand />
      <div class="account">
        <span>{{ email }}</span>
        <button class="icon" aria-label="Скопировать адрес" :title="copied ? 'Скопировано' : 'Скопировать адрес'" @click="copyAddress">
          <Check v-if="copied" class="accent" :size="17" />
          <Copy v-else :size="16" />
        </button>
      </div>
      <button v-if="!composing" class="action logout" :disabled="loading" @click="logout">
        <LogOut :size="17" /> Выйти
      </button>
    </header>

    <ComposeMessage v-if="composing" :email="email" :reply="reply"
      @close="composing = false" @submitted="submitted" />
    <template v-else>
      <div class="toolbar">
        <template v-if="opened">
          <button class="action" :disabled="loading" @click="back"><ArrowLeft :size="19" /> {{ folderName }}</button>
          <button v-if="replyTo" class="action" :disabled="loading" @click="compose(true)">
            <Reply :size="18" /> Ответить
          </button>
        </template>
        <template v-else>
          <div class="folders">
            <button :aria-pressed="!outgoing" :disabled="loading" @click="selectFolder('messages')">Входящие</button>
            <button :aria-pressed="outgoing" :disabled="loading" @click="selectFolder('outbox')">Отправленные</button>
          </div>
          <button class="icon" :disabled="loading" aria-label="Обновить" title="Обновить" @click="load()">
            <RefreshCw :size="19" :class="{ spin: loading }" />
          </button>
          <button class="primary compose" :disabled="loading" aria-label="Написать" @click="compose()">
            <SquarePen :size="18" /> <span>Написать</span>
          </button>
        </template>
      </div>
      <p v-if="error" class="error" role="alert">{{ error }}</p>

      <MessageView v-if="opened" :message="opened" />
      <div v-else-if="!messages" class="empty">
        <LoaderCircle v-if="loading" class="spin" aria-label="Загрузка" />
        <button v-else class="action" @click="load()">Повторить</button>
      </div>
      <div v-else-if="!messages.length" class="empty">
        <div><Send v-if="outgoing" :size="36" /><Inbox v-else :size="38" /></div>
        <h2>{{ outgoing ? 'Вы ещё не отправляли писем' : 'Писем пока нет' }}</h2>
        <p v-if="!outgoing">Новые письма появятся здесь автоматически.</p>
      </div>
      <template v-else>
        <div class="list">
          <button
            v-for="letter in messages" :key="letter.id" class="row"
            :class="{ unread: !outgoing && !letter.opened }" :disabled="loading" @click="openMessage(letter.id)"
          >
            <span class="sender">{{ outgoing ? 'Кому · ' + letter.to : letter.sender }}</span>
            <time>{{ formatTime(letter.received ?? letter.created) }}</time>
            <span class="subject">{{ letter.subject || 'Без темы' }}</span>
            <span class="preview">{{ letter.preview }}</span>
            <DeliveryStatus v-if="outgoing" :message="letter" />
          </button>
        </div>
        <nav v-if="cursors.length || more" aria-label="Страницы">
          <button class="action" :disabled="!cursors.length || loading" @click="load(cursors.slice(0, -1))">
            <ChevronLeft :size="18" /> Новее
          </button>
          <button class="action" :disabled="!more || loading" @click="load([...cursors, messages.at(-1).id])">
            Старее <ChevronRight :size="18" />
          </button>
        </nav>
      </template>
    </template>
  </section>
</template>

<style scoped>
.mailbox {
  width: min(940px, 100%);
  min-width: 0;
  height: min(80dvh, 770px);
  min-height: 420px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  --pad: 32px;
}

header, .account, .toolbar, nav { display: flex; align-items: center; }
header {
  padding: 22px var(--pad);
  gap: 20px;
  border-bottom: 1px solid var(--line);
}

.brand { font-size: 23px; letter-spacing: -1px; gap: 9px; }
.brand :deep(img) { width: 35px; height: 35px; }

.account {
  margin-left: auto;
  min-width: 0;
  color: #485e7b;
  font-size: 14px;
}
.account span { overflow-wrap: anywhere; }
.logout { border: 1px solid var(--line); }
.toolbar { padding: 18px var(--pad); gap: 12px; }
.folders { display: flex; gap: 20px; margin-right: auto; }
.folders button { font-size: 17px; font-weight: 580; color: var(--muted); min-height: 40px; }
.folders button[aria-pressed="true"] { color: var(--blue); box-shadow: inset 0 -2px var(--blue); }
.compose { font-size: 14px; padding: 0 16px; height: 42px; }
.toolbar .action + .action { margin-left: auto; }
.toolbar .action { margin-left: -10px; color: var(--blue); }
.error { margin: 0 var(--pad) 14px; }

.empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 0 var(--pad) 68px;
  font-size: 15px;
  line-height: 1.5;
  color: var(--muted);
}

.empty div {
  padding: 19px;
  line-height: 0;
  background: #e9f4ff;
  color: var(--blue);
  border-radius: 24px;
}
h2 { font-size: 21px; color: var(--ink); margin: 17px 0 4px; }

.list { overflow: auto; }
.row {
  display: grid;
  width: 100%;
  grid-template-columns: minmax(0, 1fr) auto;
  text-align: left;
  align-items: center;
  padding: 16px var(--pad);
  gap: 5px 16px;
  border-top: 1px solid var(--line);
  font-size: 15px;
  position: relative;
}
.row:hover { background: #f1f7ff; }
.row:focus-visible { outline-offset: -3px; }
.row span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.subject, .preview { grid-column: 1 / -1; }
.preview, time { font-size: 14px; color: var(--muted); }
time { font-size: 13px; }
.unread .sender, .unread .subject { font-weight: 630; }
.unread::before {
  content: '';
  position: absolute;
  top: 22px;
  left: calc(var(--pad) / 2 - 3px);
  height: 7px;
  width: 7px;
  border-radius: 50%;
  background: var(--blue);
}

nav { padding: 10px var(--pad); border-top: 1px solid var(--line); justify-content: space-between; }
nav button:disabled { opacity: .4; cursor: default; }

@media (max-width: 660px) {
  .mailbox { --pad: 19px; height: calc(100dvh - 32px); }
  header { flex-wrap: wrap; gap: 4px 8px; padding: 15px var(--pad) 7px; }
  .account { order: 1; width: 100%; margin-left: 0; }
  .logout { margin-left: auto; border: 0; padding: 0; }
  .toolbar { padding-block: 10px; gap: 5px; }
  .folders { gap: 12px; }
  .folders button { font-size: 14px; }
  .compose { width: 40px; height: 40px; padding: 0; }
  .compose span { display: none; }
  .brand { font-size: 20px; gap: 7px; }
  .brand :deep(img) { width: 30px; height: 30px; }
}
@media (max-width: 368px) {
  .toolbar { flex-wrap: wrap; }
  .folders { order: 2; width: 100%; }
  .compose { margin-right: auto; order: -1; width: auto; padding: 0 12px; }
  .compose span { display: inline; }
}
</style>

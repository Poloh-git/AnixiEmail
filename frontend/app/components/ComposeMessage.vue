<script setup>
import { LoaderCircle, Send, X } from '@lucide/vue'

const props = defineProps({
  email: { type: String, required: true },
  reply: { type: Object, default: null }
})
const emit = defineEmits(['close', 'submitted'])
const to = ref(props.reply?.address || '')
const subject = ref(props.reply?.subject || '')
const body = ref('')
const error = ref('')
const sending = ref(false)
let requestId

function edited() {
  error.value = ''
  requestId = undefined
}

async function submit() {
  if (sending.value) return
  sending.value = true
  error.value = ''
  try {
    requestId ||= Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')
    await $fetch('/api/outbox', {
      method: 'POST',
      headers: { 'X-Anixi': '1', 'X-Anixi-Account': props.email },
      body: { to: to.value, subject: subject.value, body: body.value, requestId }
    })
    emit('submitted')
  } catch (e) {
    error.value = e.data?.error || 'Нет ответа от сервера. Проверьте соединение и повторите отправку.'
  } finally {
    sending.value = false
  }
}
</script>

<template>
  <form @input="edited" @submit.prevent="submit">
    <div class="top">
      <h1>Новое письмо</h1>
      <button type="button" class="icon" aria-label="Закрыть" :disabled="sending" @click="emit('close')">
        <X :size="21" />
      </button>
    </div>
    <div class="fields">
      <label>
        Кому
        <input v-model.trim="to" type="email" placeholder="name@example.com" name="to" required
          :disabled="sending" maxlength="254" autocapitalize="off" :spellcheck="false" />
      </label>
      <label>
        Тема
        <input v-model="subject" name="subject" placeholder="Тема письма" maxlength="250" :disabled="sending" />
      </label>
      <textarea v-model="body" name="body" aria-label="Текст письма" placeholder="Напишите сообщение…"
        required maxlength="100000" :disabled="sending" />
    </div>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <div class="bottom">
      <button type="submit" class="primary" :disabled="sending">
        <LoaderCircle v-if="sending" class="spin" :size="18" />
        <Send v-else :size="18" /> Отправить
      </button>
      <button type="button" class="action" :disabled="sending" @click="emit('close')">Отмена</button>
    </div>
  </form>
</template>

<style scoped>
form {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  overflow: auto;
  padding: 18px var(--pad) 24px;
  gap: 16px;
}
.top, .bottom { display: flex; align-items: center; gap: 12px; }
.top { justify-content: space-between; }
h1 { font-size: 23px; letter-spacing: -.6px; }
.fields {
  display: flex;
  flex: 1;
  flex-direction: column;
  border-radius: 16px;
  border: 1px solid #d5deea;
  background: white;
}
label {
  display: grid;
  grid-template-columns: 55px minmax(0, 1fr);
  align-items: center;
  font-size: 14px;
  font-weight: 550;
  padding: 0 16px;
  border-bottom: 1px solid var(--line);
  color: var(--muted);
}
input, textarea {
  border: 0;
  outline: 0;
  background: transparent;
  padding: 14px 0;
  font: 400 16px/1.5 'Golos Text Variable', system-ui, sans-serif;
  color: var(--ink);
  min-width: 0;
}
label:focus-within { color: var(--blue); border-color: var(--blue); }
textarea { flex: 1; min-height: 130px; padding: 16px; resize: none; border-radius: 0 0 16px 16px; }
textarea:focus { box-shadow: inset 0 0 0 1px var(--blue); }
input::placeholder, textarea::placeholder { color: #8b99ae; }
.primary { padding: 0 22px; height: 46px; }
@media (max-width: 500px) {
  form { padding-block: 10px 18px; gap: 12px; }
  h1 { font-size: 21px; }
  label { padding: 0 12px; }
}
</style>

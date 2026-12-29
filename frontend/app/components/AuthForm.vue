<script setup>
import { ArrowRight, Eye, EyeOff, KeyRound, LoaderCircle, LockKeyhole, UserRound } from '@lucide/vue'

const props = defineProps({
  domain: { type: String, required: true },
  registrationOpen: { type: Boolean, required: true }
})
const emit = defineEmits(['success'])
const register = ref(false)
const name = ref('')
const password = ref('')
const code = ref('')
const visible = ref(false)
const busy = ref(false)
const error = ref('')

useHead({ title: () => (register.value ? 'Регистрация' : 'Вход') + ' · AnixiEmail' })

function changeMode(create) {
  if (create === register.value) return
  register.value = create
  visible.value = false
  password.value = ''
  code.value = ''
  error.value = ''
}

function normalizeName(event) {
  const value = event.target.value.trim()
  const suffix = '@' + props.domain
  name.value = value.toLowerCase().endsWith(suffix) ? value.slice(0, -suffix.length) : value
}

async function submit() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  const action = register.value ? 'register' : 'login'
  try {
    const session = await $fetch('/api/auth/' + action, {
      method: 'POST',
      headers: { 'X-Anixi': '1' },
      body: {
        name: name.value,
        password: password.value,
        code: register.value ? code.value.trim() : undefined
      }
    })
    emit('success', session.email)
  } catch (e) {
    error.value = e.status === 429
      ? 'Слишком много попыток. Попробуйте через минуту.'
      : e.data?.error || 'Не удалось подключиться. Попробуйте ещё раз.'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="panel auth" aria-label="AnixiEmail">
    <Brand />
    <div class="modes" role="group" aria-label="Доступ к почте">
      <button :disabled="busy" :aria-pressed="!register" @click="changeMode(false)">Вход</button>
      <button :disabled="busy" :aria-pressed="register" @click="changeMode(true)">Регистрация</button>
    </div>

    <p v-if="register && !registrationOpen" class="closed" role="status">
      Регистрация закрыта. Администратору нужно включить регистрацию по приглашению на сервере.
    </p>
    <form v-else @submit.prevent="submit" @input="error = ''">
      <div>
        <label for="name">Имя ящика</label>
        <div class="field">
          <UserRound :size="19" aria-hidden="true" />
          <input
            id="name" name="username" :value="name" placeholder="alex"
            autocomplete="username" autocapitalize="off" :spellcheck="false"
            aria-describedby="domain" required :disabled="busy" @input="normalizeName"
          />
          <span id="domain">@{{ domain }}</span>
        </div>
      </div>
      <div>
        <label for="password">Пароль</label>
        <div class="field">
          <LockKeyhole :size="19" aria-hidden="true" />
          <input
            id="password" v-model="password" name="password" :type="visible ? 'text' : 'password'"
            :placeholder="register ? 'Минимум 8 символов' : 'Введите пароль'"
            :autocomplete="register ? 'new-password' : 'current-password'"
            required minlength="8" maxlength="128" :disabled="busy"
          />
          <button type="button" class="icon" :aria-label="visible ? 'Скрыть пароль' : 'Показать пароль'" @click="visible = !visible">
            <EyeOff v-if="visible" :size="20" />
            <Eye v-else :size="20" />
          </button>
        </div>
      </div>
      <div v-if="register">
        <label for="code">Код приглашения</label>
        <div class="field">
          <KeyRound :size="19" aria-hidden="true" />
          <input
            id="code" v-model="code" name="code" placeholder="Введите код приглашения"
            autocomplete="off" autocapitalize="off" :spellcheck="false"
            required :disabled="busy"
          />
        </div>
      </div>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <button type="submit" class="primary" :disabled="busy">
        {{ register ? 'Создать ящик' : 'Войти' }}
        <LoaderCircle v-if="busy" :size="20" class="spin" />
        <ArrowRight v-else :size="20" />
      </button>
    </form>
  </section>
</template>

<style scoped>
.auth {
  width: min(100%, 436px);
  padding: 38px 36px 36px;
}

.modes {
  display: flex;
  padding: 4px;
  margin: 30px 0 26px;
  background: #edf2f8;
  border-radius: 14px;
}

.modes button {
  flex: 1;
  padding: 11px 5px;
  border-radius: 11px;
  font-size: 15px;
  font-weight: 550;
  color: #647289;
}

.modes button[aria-pressed="true"] {
  background: white;
  color: var(--blue);
  box-shadow: 0 1px 5px #28496a20, 0 1px 2px #28496a0d;
}

.modes button:hover { color: var(--blue); }
form { display: grid; gap: 20px; }
.closed { line-height: 1.55; color: var(--muted); }

label {
  display: block;
  font-size: 14px;
  font-weight: 550;
  margin: 0 0 8px 1px;
}

.field {
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 0 14px;
  height: 53px;
  color: #8696ab;
  border-radius: 13px;
  border: 1px solid #d5deea;
  background: white;
  transition: border-color .15s, box-shadow .15s;
}

.field:focus-within {
  border-color: #428bff;
  box-shadow: 0 0 0 3px #428bff20;
}

.field:focus-within > svg { color: var(--blue); }
.field button { margin-right: -9px; }

input {
  min-width: 0;
  width: 100%;
  height: 100%;
  padding: 0;
  background: transparent;
  border: 0;
  outline: 0;
  color: var(--ink);
  font: inherit;
}

input::placeholder { color: #8b99ae; opacity: 1; }

#domain {
  padding-left: 12px;
  border-left: 1px solid #dfe6f0;
  font-size: 15px;
  color: #4a5d77;
  white-space: nowrap;
}

.primary { margin-top: 6px; }

@media (max-width: 500px) {
  .auth { padding: 30px 22px 26px; }
  .modes { margin: 25px 0 21px; }
  .field { gap: 8px; padding: 0 11px; }
  #domain { font-size: 14px; padding-left: 8px; }
}
</style>

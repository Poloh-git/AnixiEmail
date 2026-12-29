<script setup>
import { LoaderCircle } from '@lucide/vue'

const address = ref('')
const domain = ref('')
const registrationOpen = ref(true)
const error = ref('')
const pending = ref(true)

async function getSession() {
  pending.value = true
  error.value = ''
  try {
    const session = await $fetch('/api/auth/session')
    address.value = session.email
    domain.value = session.domain
    registrationOpen.value = session.registrationOpen !== false
  } catch {
    error.value = 'Не удалось подключиться к почте'
  } finally {
    pending.value = false
  }
}

onMounted(getSession)
</script>

<template>
  <main>
    <div v-if="pending || error" class="panel status">
      <LoaderCircle v-if="pending" class="spin" aria-label="Загрузка" />
      <template v-else>
        <p>{{ error }}</p>
        <button class="primary" @click="getSession">Попробовать снова</button>
      </template>
    </div>
    <Mailbox v-else-if="address" :email="address" @session-change="getSession" />
    <AuthForm v-else :domain="domain" :registration-open="registrationOpen" @success="address = $event" />
  </main>
</template>

<script setup>
defineProps({ message: { type: Object, required: true } })
const labels = {
  queued: 'В очереди',
  sending: 'Отправляется',
  sent: 'Отправлено',
  failed: 'Не отправлено'
}
</script>

<template>
  <span class="delivery" :class="message.status">{{ labels[message.status] }}</span>
</template>

<style scoped>
.delivery { color: #1b65c9; font-size: 13px; font-weight: 550; }
.sent { color: #128060; }
.failed { color: #ba253e; }
</style>

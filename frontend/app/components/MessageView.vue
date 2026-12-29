<script setup>
import { Paperclip } from '@lucide/vue'

const props = defineProps({ message: { type: Object, required: true } })
const parts = computed(() => props.message.body.split(/(https?:\/\/[^\s<>"\]]+)/gi))
</script>

<template>
  <article>
    <h1>{{ message.subject || 'Без темы' }}</h1>
    <div class="meta">
      <span>{{ message.to ? 'Кому · ' + message.to : message.sender }}</span>
      <time>{{ new Date(message.received ?? message.created).toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' }) }}</time>
    </div>
    <div v-if="message.status" class="meta" role="status">
      <DeliveryStatus :message="message" />
      <span v-if="message.error">{{ message.error }}{{ message.status === 'queued' ? '. Повторим автоматически.' : '' }}</span>
    </div>
    <div v-if="message.files?.length" class="attachments">
      <a v-for="file in message.files" :key="file.id" :href="'/api/files/' + file.id" download>
        <Paperclip :size="16" />
        <span>{{ file.name }}</span>
        <small>{{ Math.ceil(file.size / 1024) }} КБ</small>
      </a>
    </div>
    <p>
      <template v-for="(part, index) in parts" :key="index">
        <a v-if="index % 2" :href="part" target="_blank" rel="noopener noreferrer">{{ part }}</a>
        <template v-else>{{ part }}</template>
      </template>
    </p>
  </article>
</template>

<style scoped>
article { overflow: auto; padding: 0 var(--pad) 30px; overflow-wrap: anywhere; }
h1 { font-size: clamp(20px, 4vw, 26px); letter-spacing: -.55px; }
.meta, .attachments { display: flex; flex-wrap: wrap; gap: 10px; }
.meta { margin: 15px 0 24px; font-size: 14px; justify-content: space-between; color: var(--muted); }
.meta span { font-weight: 550; color: var(--ink); }
.attachments { margin-bottom: 22px; }
.attachments a {
  display: flex;
  align-items: center;
  gap: 6px;
  background: #eef6ff;
  text-decoration: none;
  padding: 10px;
  border-radius: 10px;
  font-size: 14px;
}
small { white-space: nowrap; color: var(--muted); }
p { white-space: pre-wrap; line-height: 1.65; }
</style>

<script setup lang="ts">
withDefaults(
  defineProps<{
    title?: string;
    hint?: string;
  }>(),
  {
    title: '暂无相关记录',
    hint: '当前条件下还没有可展示的账目数据',
  },
);
</script>

<template>
  <section class="empty-box" role="status">
    <p class="empty-title">{{ title }}</p>
    <p class="empty-hint">{{ hint }}</p>
    <div v-if="$slots.action" class="empty-action">
      <slot name="action" />
    </div>
  </section>
</template>

<style scoped>
.empty-box {
  padding: var(--space-8) var(--space-4);
  text-align: center;
  background-color: var(--color-surface);
  border: var(--border-width) dashed var(--color-border);
  border-radius: var(--radius-lg);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
}

.empty-title {
  margin: 0;
  font-weight: 600;
  font-size: var(--text-base);
  color: var(--color-text);
}

.empty-hint {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--color-text-muted);
}

.empty-action {
  margin-top: var(--space-2);
}
</style>

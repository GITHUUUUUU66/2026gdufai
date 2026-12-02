<script setup lang="ts">
import { computed } from 'vue';
import type { BudgetLevel } from '../types/contract';

const props = defineProps<{
  level: BudgetLevel;
  usageRatio?: number;
}>();

const label = computed(() => {
  if (props.level === 'normal') return '正常';
  if (props.level === 'near') return '接近上限';
  if (typeof props.usageRatio === 'number' && props.usageRatio === 1) return '已用完';
  return '已超支';
});
</script>

<template>
  <span class="badge" :class="`level-${level}`">{{ label }}</span>
</template>

<style scoped>
.badge {
  display: inline-flex;
  align-items: center;
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius-pill);
  font-size: var(--text-xs);
  font-weight: 600;
  white-space: nowrap;
}

.level-normal {
  background-color: var(--color-success-bg);
  color: var(--color-success);
}

.level-near {
  background-color: var(--color-warning-bg);
  color: var(--color-warning);
}

.level-over {
  background-color: var(--color-danger-bg);
  color: var(--color-danger);
}
</style>

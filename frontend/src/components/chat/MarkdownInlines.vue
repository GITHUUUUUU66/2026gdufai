<script setup lang="ts">
import type { MdInline } from '../../utils/markdown';

defineProps<{ items: MdInline[] }>();
</script>

<template>
  <template v-for="(item, idx) in items" :key="idx">
    <br v-if="item.kind === 'br'" />
    <strong v-else-if="item.kind === 'strong'">{{ item.value }}</strong>
    <em v-else-if="item.kind === 'em'">{{ item.value }}</em>
    <code v-else-if="item.kind === 'code'" class="md-inline-code">{{ item.value }}</code>
    <a v-else-if="item.kind === 'link'" :href="item.href" target="_blank" rel="noopener noreferrer" class="md-link">{{ item.label }}</a>
    <template v-else>{{ item.value }}</template>
  </template>
</template>

<style scoped>
.md-inline-code { padding: 1px 5px; border-radius: var(--radius-sm); background: rgba(165, 180, 252, 0.14); color: var(--cosmos-ice); font-family: var(--font-mono); font-size: 0.9em; }
.md-link { color: var(--color-primary); text-decoration: underline; text-underline-offset: 2px; }
</style>

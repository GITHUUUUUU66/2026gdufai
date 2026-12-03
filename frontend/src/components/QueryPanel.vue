<script setup lang="ts">
import { inject, ref } from 'vue';
import { getCategories, getStats, listTransactions } from '../api';
import { isMockEnabled } from '../api/request';
import { DEMO_TODAY } from '../mock/data';
import { answerKeywordQuery, answerQuestion, planLedgerQuery } from '../query';
import { nowIso } from '../utils/datetime';

const openAccessPanel = inject<() => void>('openAccessPanel', () => {});
const question = ref('');
const result = ref('');
const busy = ref(false);

async function ask(): Promise<void> {
  if (busy.value || !question.value.trim()) return;
  busy.value = true;
  result.value = '';
  try {
    const plan = planLedgerQuery(question.value, await getCategories(), isMockEnabled() ? DEMO_TODAY : nowIso().slice(0, 10));
    result.value = plan.mode === 'stats'
      ? answerQuestion(plan, await getStats(plan.query))
      : answerKeywordQuery(plan, await listTransactions(plan.query));
  } catch (error) {
    if ((error as { code?: unknown })?.code === 'UNAUTHORIZED') openAccessPanel();
    result.value = error instanceof Error ? error.message : '查账失败，请重试。';
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <form class="query" @submit.prevent="ask">
    <label for="ledger-question">问问账本</label>
    <div class="query-row">
      <input
        id="ledger-question"
        v-model="question"
        placeholder="上个月吃饭花了多少？"
        maxlength="160"
        :disabled="busy"
      />
      <button type="submit" :disabled="busy || !question.trim()">{{ busy ? '查询中…' : '查账' }}</button>
    </div>
    <p v-if="result" role="status">{{ result }}</p>
  </form>
</template>

<style scoped>
.query { display: flex; flex-direction: column; gap: var(--space-2); }
label { font-size: var(--text-sm); font-weight: 600; }
.query-row { display: flex; flex-wrap: wrap; align-items: stretch; gap: var(--space-2); }
input { flex: 1 1 12rem; min-width: 0; min-height: var(--size-touch); padding: var(--space-2); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-sm); font-family: inherit; font-size: var(--text-base); }
button { min-height: var(--size-touch); padding: var(--space-2) var(--space-4); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface); font: inherit; font-size: var(--text-sm); cursor: pointer; }
button:disabled { opacity: 0.6; cursor: not-allowed; }
p { margin: 0; font-size: var(--text-sm); color: var(--color-text); }
</style>

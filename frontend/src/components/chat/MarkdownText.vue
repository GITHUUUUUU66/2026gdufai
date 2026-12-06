<script setup lang="ts">
import { computed } from 'vue';
import { parseMarkdown } from '../../utils/markdown';
import MarkdownInlines from './MarkdownInlines.vue';

const props = defineProps<{ text: string }>();
const blocks = computed(() => parseMarkdown(props.text));
</script>

<template>
  <div class="md-body">
    <template v-for="(block, idx) in blocks" :key="idx">
      <h4 v-if="block.kind === 'heading'" class="md-h" :class="`md-h-${block.level}`"><MarkdownInlines :items="block.inlines" /></h4>
      <component :is="block.ordered ? 'ol' : 'ul'" v-else-if="block.kind === 'list'" class="md-list">
        <li v-for="(item, liIdx) in block.items" :key="liIdx"><MarkdownInlines :items="item" /></li>
      </component>
      <blockquote v-else-if="block.kind === 'quote'" class="md-quote">
        <p v-for="(qLine, qIdx) in block.lines" :key="qIdx"><MarkdownInlines :items="qLine" /></p>
      </blockquote>
      <pre v-else-if="block.kind === 'code'" class="md-pre"><code>{{ block.text }}</code></pre>
      <div v-else-if="block.kind === 'table'" class="md-table-wrap">
        <table class="md-table">
          <thead><tr><th v-for="(cell, cIdx) in block.headers" :key="cIdx"><MarkdownInlines :items="cell" /></th></tr></thead>
          <tbody>
            <tr v-for="(row, rIdx) in block.rows" :key="rIdx">
              <td v-for="(cell, cIdx) in row" :key="cIdx"><MarkdownInlines :items="cell" /></td>
            </tr>
          </tbody>
        </table>
      </div>
      <hr v-else-if="block.kind === 'hr'" class="md-hr" />
      <p v-else class="md-p"><MarkdownInlines :items="block.inlines" /></p>
    </template>
  </div>
</template>

<style scoped>
.md-body { display: flex; flex-direction: column; gap: 6px; font-size: var(--text-sm); line-height: 1.6; overflow-wrap: anywhere; min-width: 0; }
.md-h { margin: 2px 0 0; font-weight: 700; color: var(--cosmos-lunar); font-size: var(--text-sm); }
.md-h-1, .md-h-2 { font-size: var(--text-base); }
.md-p, .md-quote p { margin: 0; }
.md-list { margin: 0; padding-left: 1.25rem; display: flex; flex-direction: column; gap: 2px; }
.md-quote { margin: 0; padding: 4px 10px; border-left: 2px solid rgba(165, 180, 252, 0.5); background: rgba(165, 180, 252, 0.06); border-radius: 0 var(--radius-sm) var(--radius-sm) 0; color: var(--cosmos-slate); }
.md-pre { margin: 0; padding: 8px 10px; border-radius: var(--radius-md); background: rgba(5, 3, 10, 0.72); border: var(--border-width) solid var(--color-border); font-family: var(--font-mono); font-size: var(--text-xs); overflow-x: auto; max-width: 100%; }
.md-table-wrap { overflow-x: auto; max-width: 100%; }
.md-table { width: 100%; border-collapse: collapse; font-size: var(--text-xs); }
.md-table th, .md-table td { padding: 4px 8px; border: var(--border-width) solid var(--color-border); text-align: left; }
.md-table th { background: rgba(165, 180, 252, 0.12); font-weight: 600; }
.md-hr { border: 0; border-top: var(--border-width) solid var(--color-border); margin: 4px 0; }
</style>

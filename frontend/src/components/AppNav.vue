<script setup lang="ts">
interface NavItem {
  path: string;
  label: string;
  shortLabel: string;
}

defineProps<{
  active: string;
}>();

const navItems: NavItem[] = [
  { path: '/', label: '首页', shortLabel: '首页' },
  { path: '/capture', label: '智能记账', shortLabel: '记账' },
  { path: '/transactions', label: '账单明细', shortLabel: '账单' },
  { path: '/stats', label: '消费统计', shortLabel: '统计' },
  { path: '/budget', label: '月度预算', shortLabel: '预算' },
];
</script>

<template>
  <header class="nav-bar">
    <nav class="nav-inner" aria-label="主导航">
      <RouterLink to="/" custom v-slot="{ href, navigate }">
        <a :href="href" class="brand" aria-label="其喵理财助手首页" @click="navigate">其喵理财助手</a>
      </RouterLink>
      <div class="links">
        <RouterLink
          v-for="item in navItems"
          :key="item.path"
          :to="item.path"
          class="nav-link"
          :class="{ 'is-active': active === item.path }"
          :aria-label="item.label"
          :aria-current="active === item.path ? 'page' : undefined"
        >
          <span class="label-full">{{ item.label }}</span>
          <span class="label-short" aria-hidden="true">{{ item.shortLabel }}</span>
        </RouterLink>
      </div>
      <RouterLink
        to="/assistant"
        class="assistant-link"
        :class="{ 'is-active': active === '/assistant' }"
        aria-label="AI 助手"
        :aria-current="active === '/assistant' ? 'page' : undefined"
      >
        问问其喵
      </RouterLink>
    </nav>
  </header>
</template>

<style scoped>
.nav-bar {
  background-color: var(--color-surface);
  border-bottom: var(--border-width) solid var(--color-border);
}

.nav-inner {
  max-width: var(--size-container);
  margin: 0 auto;
  padding: var(--space-2) var(--space-4);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.brand {
  font-weight: 700;
  font-size: var(--text-base);
  color: var(--color-text);
  text-decoration: none;
  white-space: nowrap;
}

.links {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.nav-link,
.assistant-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: var(--size-touch);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-md);
  text-decoration: none;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  white-space: nowrap;
  transition: background-color var(--motion-fast) ease, color var(--motion-fast) ease;
}

.assistant-link {
  border: var(--border-width) solid var(--color-border);
  background: var(--color-primary-soft);
  color: var(--color-primary);
  font-weight: 600;
}

.nav-link.is-active,
.assistant-link.is-active {
  background-color: var(--color-primary);
  color: var(--color-primary-contrast);
  border-color: var(--color-primary);
}

.label-short {
  display: none;
}

@media (max-width: 767px) {
  .nav-inner {
    padding: var(--space-2) var(--space-3);
  }

  .links {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 20;
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 0;
    padding: var(--space-1) var(--space-1) env(safe-area-inset-bottom, 0px);
    background-color: var(--color-surface);
    border-top: var(--border-width) solid var(--color-border);
    box-shadow: var(--shadow-sm);
  }

  .nav-link {
    width: 100%;
    min-width: 0;
    padding: var(--space-2) var(--space-1);
    font-size: var(--text-xs);
    border-radius: var(--radius-sm);
  }

  .label-full {
    display: none;
  }

  .label-short {
    display: inline;
  }
}
</style>

import { ref } from 'vue';
import type { CategoryItem } from '../types/contract';
import { getCategories } from '../api/index';

const cachedCategories = ref<CategoryItem[]>([]);
const loading = ref(false);
const error = ref<string | null>(null);
let inflight: Promise<void> | null = null;
let generation = 0;

/** 清空全局类别缓存（用于切换登录账号时避免读取前序会话缓存，同时丢弃过期在途响应）。 */
export function resetCategories(): void {
  generation += 1;
  cachedCategories.value = [];
  error.value = null;
  loading.value = false;
  inflight = null;
}

/**
 * 跨页面共享的类别字典缓存 composable，替代全局状态库。
 */
export function useCategories() {
  async function loadCategories(force = false): Promise<void> {
    if (!force && cachedCategories.value.length > 0) {
      return;
    }
    if (!force && inflight) {
      return inflight;
    }
    if (force) {
      generation += 1;
    }
    const reqGen = generation;
    loading.value = true;
    error.value = null;
    const req = getCategories()
      .then((list) => {
        if (reqGen === generation) cachedCategories.value = list;
      })
      .catch((err: unknown) => {
        if (reqGen === generation) error.value = err instanceof Error ? err.message : '加载类别失败';
      })
      .finally(() => {
        if (reqGen === generation) loading.value = false;
        if (inflight === req) inflight = null;
      });
    inflight = req;
    return req;
  }

  return {
    categories: cachedCategories,
    loading,
    error,
    loadCategories,
  };
}

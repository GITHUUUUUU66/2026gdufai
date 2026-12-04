import { nextTick, ref, type Ref } from 'vue';

/** 对话消息流自动滚底与悬浮小窗位置记忆（兼容无 DOM 的 Vitest TestNode）。 */
export function useChatAutoScroll(containerRef: Ref<HTMLElement | null>) {
  const isAtBottom = ref(true);
  const showScrollBottom = ref(false);
  let lastScrollTop = 0;
  let wasAtBottomBeforeHide = true;

  function updateFromEl(el: HTMLElement): void {
    if (typeof el.scrollHeight !== 'number' || typeof el.clientHeight !== 'number') return;
    const distance = el.scrollHeight - (el.scrollTop + el.clientHeight);
    const nearBottom = distance <= 48;
    isAtBottom.value = nearBottom;
    showScrollBottom.value = !nearBottom && el.scrollHeight > el.clientHeight + 60;
    lastScrollTop = el.scrollTop;
  }

  function onScroll(): void {
    const el = containerRef.value;
    if (el) updateFromEl(el);
  }

  async function scrollToBottom(force = false): Promise<void> {
    await nextTick();
    const el = containerRef.value;
    if (!el || typeof el.scrollHeight !== 'number') return;
    if (!force && !isAtBottom.value) {
      updateFromEl(el);
      return;
    }
    el.scrollTop = el.scrollHeight;
    isAtBottom.value = true;
    showScrollBottom.value = false;
    lastScrollTop = el.scrollTop;
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(() => {
        const cur = containerRef.value;
        if (cur && isAtBottom.value) { cur.scrollTop = cur.scrollHeight; lastScrollTop = cur.scrollTop; }
      });
    }
  }

  function captureScrollState(): void {
    const el = containerRef.value;
    if (!el || typeof el.scrollHeight !== 'number') return;
    updateFromEl(el);
    wasAtBottomBeforeHide = isAtBottom.value;
  }

  async function restoreScrollState(hasNewMessages: boolean): Promise<void> {
    await nextTick();
    const el = containerRef.value;
    if (!el || typeof el.scrollHeight !== 'number') return;
    if (wasAtBottomBeforeHide || hasNewMessages) {
      el.scrollTop = el.scrollHeight;
      isAtBottom.value = true;
      showScrollBottom.value = false;
      lastScrollTop = el.scrollTop;
    } else {
      el.scrollTop = lastScrollTop;
      updateFromEl(el);
    }
  }

  return {
    isAtBottom,
    showScrollBottom,
    onScroll,
    scrollToBottom,
    captureScrollState,
    restoreScrollState,
  };
}

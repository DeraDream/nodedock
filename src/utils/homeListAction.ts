export const HOME_LIST_TOP_THRESHOLD = 12;

export type HomeListAction = 'scrollToTop' | 'refresh';

export function getHomeListAction(scrollY: number): HomeListAction {
  'worklet';
  return scrollY > HOME_LIST_TOP_THRESHOLD ? 'scrollToTop' : 'refresh';
}

/** Both the floating button and home-tab retap operate on the active panel's own handlers. */
export function performHomeListAction(
  scrollY: number,
  handlers: { scrollToTop: (animated: boolean) => void; refresh: () => void },
): HomeListAction {
  const action = getHomeListAction(scrollY);
  handlers.scrollToTop(action === 'scrollToTop');
  if (action === 'refresh') handlers.refresh();
  return action;
}

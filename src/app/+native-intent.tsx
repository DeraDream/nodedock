import { resolveDeepLink } from '@/utils/deepLinks';

/**
 * Expo Router 的系统链接入口：分享扩展、快捷指令打开的 nodedock:// 地址在这里换成 App 内路由。
 * 不认识的地址原样返回（例如小组件的 nodedock://?checkin=1，由 autoCheckin 自己处理）。
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    return resolveDeepLink(path) ?? path;
  } catch {
    return path;
  }
}

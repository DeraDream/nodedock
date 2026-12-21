let lastUnreadMutationAt = 0;

export function noteUnreadStateMutated(): void {
  lastUnreadMutationAt = Date.now();
}

export function isWithinUnreadMutationCooldown(windowMs = 8_000): boolean {
  return Date.now() - lastUnreadMutationAt < windowMs;
}

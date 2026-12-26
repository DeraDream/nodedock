import type { Reply } from '@/api/types';
import {
  applyReplyReaction,
  restoreReplyReaction,
  runExclusiveReplyReaction,
} from '@/utils/replyReaction';

const base: Reply = {
  id: 7,
  content: 'before',
  created: 1,
  member: { username: 'alice' },
  thanks: 4,
  likeCount: 3,
  chickenLegCount: 1,
  isLiked: false,
  isChickenLegged: false,
};

test('rapid taps cannot submit twice for the same reply, and failures release the lock', async () => {
  const pending = new Set<number>();
  let finish!: () => void;
  const submit = jest.fn(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const first = runExclusiveReplyReaction(pending, 7, submit);
  expect(await runExclusiveReplyReaction(pending, 7, submit)).toBe(false);
  expect(submit).toHaveBeenCalledTimes(1);
  finish();
  expect(await first).toBe(true);
  await expect(
    runExclusiveReplyReaction(pending, 7, async () => {
      throw new Error('failed');
    }),
  ).rejects.toThrow('failed');
  expect(pending.has(7)).toBe(false);
});

test('feeding increments only the chicken-leg count and marks only chicken-leg state', () => {
  const updated = applyReplyReaction(base, 'chickenLeg', false, 5);
  expect(updated).toMatchObject({
    likeCount: 3,
    chickenLegCount: 2,
    isLiked: false,
    isChickenLegged: true,
    thanks: 5,
  });
});

test('free upvotes never increment or mark chicken legs', () => {
  const updated = applyReplyReaction(base, 'upvote', false, 5);
  expect(updated).toMatchObject({
    likeCount: 4,
    chickenLegCount: 1,
    isLiked: true,
    isChickenLegged: false,
  });
});

test('already applied and unknown counts are not invented; failed reactions roll back without discarding edits', () => {
  expect(applyReplyReaction(base, 'chickenLeg', true, 4).chickenLegCount).toBe(1);
  expect(
    applyReplyReaction({ ...base, chickenLegCount: undefined }, 'chickenLeg', false, 5)
      .chickenLegCount,
  ).toBeUndefined();
  const changed = { ...applyReplyReaction(base, 'chickenLeg', false, 5), content: 'edited' };
  expect(restoreReplyReaction(changed, base)).toMatchObject({
    content: 'edited',
    chickenLegCount: 1,
    isChickenLegged: false,
    thanks: 4,
  });
});

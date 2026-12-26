import { chickenLegDisplay } from '@/utils/chickenLegDisplay';

test('chicken-leg count and colour reflect only chicken-leg state', () => {
  expect(chickenLegDisplay(0, false)).toEqual({ label: '鸡腿', active: false });
  expect(chickenLegDisplay(2, false)).toEqual({ label: '2', active: false });
  expect(chickenLegDisplay(2, true)).toEqual({ label: '2', active: true });
  expect(chickenLegDisplay(undefined, true)).toEqual({ label: '', active: true });
});

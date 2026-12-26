import { homeActionDiameter, updateHomeActionMinimize } from '@/utils/homeActionMinimize';

describe('首页悬浮按钮跟随底部栏', () => {
  it('原生搜索圆钮的实测尺寸优先于滚动方向', () => {
    expect(homeActionDiameter(48, false)).toBe(48);
    expect(homeActionDiameter(62, true)).toBe(62);
    expect(homeActionDiameter(0, true)).toBe(48);
    expect(homeActionDiameter(55, false)).toBe(62);
  });

  it('向下滚动后收起，反向滚动后展开', () => {
    let state = { anchor: 0, minimized: false };
    state = updateHomeActionMinimize(state, 30);
    expect(state.minimized).toBe(true);
    state = updateHomeActionMinimize(state, 80);
    expect(state.minimized).toBe(true);
    state = updateHomeActionMinimize(state, 60);
    expect(state.minimized).toBe(false);
  });

  it('过滤细小抖动，回到顶部和下拉时恢复', () => {
    let state = { anchor: 0, minimized: false };
    state = updateHomeActionMinimize(state, 10);
    expect(state.minimized).toBe(false);
    state = updateHomeActionMinimize(state, 40);
    state = updateHomeActionMinimize(state, 34);
    expect(state.minimized).toBe(true);
    state = updateHomeActionMinimize(state, -30);
    expect(state.minimized).toBe(false);
  });

  it('切换到已有滚动位置的列表时不因位置本身缩小', () => {
    const state = { anchor: 500, minimized: false };
    expect(updateHomeActionMinimize(state, 504).minimized).toBe(false);
    expect(updateHomeActionMinimize(state, 520).minimized).toBe(true);
  });
});

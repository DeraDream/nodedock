import bundledNotes from '@/data/release-notes.generated.json';
import { parseReleaseNotes, releaseNotesForVersion } from '@/utils/releaseNotes';

it('parses explicit sections and preserves uncategorized history', () => {
  const notes = parseReleaseNotes(`# 更新日志
## 2.0.0
### 新增
- **搜索**：支持搜索用户。
### 修复
- 修复列表异常。
## 1.9.0
- **界面**：优化间距。
## 未发布
### 新增
- 不应显示。
`);
  expect(notes).toHaveLength(2);
  expect(notes[0].sections).toEqual([
    { title: '新增', items: [{ title: '搜索', description: '支持搜索用户。' }] },
    { title: '修复', items: [{ title: '', description: '修复列表异常。' }] },
  ]);
  expect(notes[1].sections[0].title).toBe('更新');
  expect(releaseNotesForVersion(notes, '1.9.0').map((item) => item.version)).toEqual(['1.9.0']);
  expect(releaseNotesForVersion(notes, 'unknown')).toEqual([]);
});

it('bundles the current changelog and never includes unpublished notes', () => {
  const entries = parseReleaseNotes(bundledNotes);
  expect(entries.length).toBeGreaterThan(0);
  expect(entries.some((entry) => entry.version === '未发布')).toBe(false);
});

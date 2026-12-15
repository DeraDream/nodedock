// 测试辅助：读取 src/__tests__/fixtures 下的样本文件。
// 项目没有引入 @types/node，这里只声明用到的最小 Node API。
declare const __dirname: string;

interface FsLike {
  readFileSync(path: string, encoding: 'utf8'): string;
}

interface PathLike {
  join(...parts: string[]): string;
}

const fs = jest.requireActual<FsLike>('fs');
const path = jest.requireActual<PathLike>('path');

export function loadFixture(name: string): string {
  return fs.readFileSync(path.join(__dirname, '..', 'fixtures', name), 'utf8');
}

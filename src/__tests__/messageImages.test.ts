import type { ImagePickerAsset } from 'expo-image-picker';

import { stripHtml } from '@/api/parsers';
import { prepareImageMessage, summarizeMessageImages } from '@/utils/messageImages';

const first = { uri: 'file:///one.jpg', width: 300, height: 400 };
const second = { uri: 'file:///two.jpg', width: 400, height: 300 };
const one = '![](https://example.org/one.jpg)';
const two = '![](https://example.org/two.jpg)';

describe('私信附件', () => {
  it('纯文本不触发上传，纯图和图文消息按选择顺序分段', async () => {
    const cache = new Map<ImagePickerAsset, string>();
    const upload = jest.fn(async (asset: ImagePickerAsset) => (asset === first ? one : two));
    expect(await prepareImageMessage([], ' 你好 ', cache, upload)).toBe('你好');
    expect(upload).not.toHaveBeenCalled();
    expect(await prepareImageMessage([first], ' ', cache, upload)).toBe(one);
    expect(await prepareImageMessage([second, first], ' 图示 ', cache, upload)).toBe(
      `${two}\n\n${one}\n\n图示`,
    );
    expect(upload).toHaveBeenCalledTimes(2);
  });

  it('中途失败后重试只上传剩余附件，发送失败重试也复用原图', async () => {
    const cache = new Map<ImagePickerAsset, string>();
    const upload = jest.fn().mockResolvedValueOnce(one).mockRejectedValueOnce(new Error('超时'));
    const prepare = () => prepareImageMessage([first, second], '图示', cache, upload);
    await expect(prepare()).rejects.toThrow('超时');
    expect(cache.has(second)).toBe(false);
    upload.mockResolvedValueOnce(two);
    await expect(prepare()).resolves.toBe(`${one}\n\n${two}\n\n图示`);
    await expect(prepare()).resolves.toBe(`${one}\n\n${two}\n\n图示`);
    expect(upload).toHaveBeenCalledTimes(3);
    expect(upload).toHaveBeenLastCalledWith(second, 1);
  });

  it.each([
    [one, '[图片]'],
    [`${one}\n\n${two}\n\n图示`, '[图片] 图示'],
    ['<p><a href="url"><img src="https://example.org/a.jpg"></a></p>', '[图片]'],
    ['[![图](https://example.org/a(1).png)](https://example.org)', '[图片]'],
    ['<p>收到，谢谢！</p>', '收到，谢谢！'],
  ])('会话摘要不显示图片地址：%s', (source, expected) => {
    expect(stripHtml(summarizeMessageImages(source)).replace(/\s+/g, ' ').trim()).toBe(expected);
  });
});

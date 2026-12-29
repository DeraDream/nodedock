import {
  createReplyEditorSession,
  getReplyEditorSession,
  startReplyEditorSession,
} from '@/store/replyEditorSession';

describe('reply editor session', () => {
  const callbacks = () => ({ onChange: jest.fn(), onSubmit: jest.fn(), onReturn: jest.fn() });

  it('shares the latest draft and keyboard state with the originating composer', () => {
    const handlers = callbacks();
    const session = createReplyEditorSession({
      mode: 'reply',
      text: '草稿',
      keyboardVisible: true,
      ...handlers,
    });
    session.update({ text: '更新的草稿', keyboardVisible: false });
    expect(handlers.onChange).toHaveBeenCalledWith('更新的草稿');
    session.finish();
    session.finish();
    expect(handlers.onReturn).toHaveBeenCalledTimes(1);
    expect(handlers.onReturn).toHaveBeenCalledWith({ text: '更新的草稿', keyboardVisible: false });
    session.update({ text: '不应写入', keyboardVisible: true });
    expect(handlers.onChange).toHaveBeenCalledTimes(1);
  });

  it('closes the reply instead of restoring the floating composer and carries the draft decision', () => {
    const handlers = callbacks();
    const onClose = jest.fn();
    const session = createReplyEditorSession({
      mode: 'reply',
      text: '草稿',
      keyboardVisible: true,
      ...handlers,
      onClose,
    });
    session.update({ text: '新草稿', keyboardVisible: false });
    session.close(false);
    session.finish();
    expect(onClose).toHaveBeenCalledWith({ text: '新草稿', keyboardVisible: false }, false);
    expect(handlers.onReturn).not.toHaveBeenCalled();
  });

  it('keeps keyboard-only changes without rewriting the draft', () => {
    const handlers = callbacks();
    const session = createReplyEditorSession({
      mode: 'edit',
      text: '原文',
      keyboardVisible: true,
      ...handlers,
    });
    session.update({ text: '原文', keyboardVisible: false });
    expect(handlers.onChange).not.toHaveBeenCalled();
    session.finish();
    expect(handlers.onReturn).toHaveBeenCalledWith({ text: '原文', keyboardVisible: false });
  });

  it('allows retry when submission throws synchronously', () => {
    const handlers = callbacks();
    handlers.onSubmit.mockImplementationOnce(() => {
      throw new Error('失败');
    });
    const session = createReplyEditorSession({
      mode: 'reply',
      text: '回复',
      keyboardVisible: false,
      ...handlers,
    });
    expect(() => session.submit()).toThrow('失败');
    expect(session.submit()).toBe(true);
  });

  it('rejects empty and duplicate submissions', () => {
    const handlers = callbacks();
    const session = createReplyEditorSession({
      mode: 'edit',
      text: '  ',
      keyboardVisible: false,
      ...handlers,
    });
    expect(session.submit()).toBe(false);
    session.update({ text: '回复', keyboardVisible: false });
    expect(session.submit()).toBe(true);
    expect(session.submit()).toBe(false);
    expect(handlers.onSubmit).toHaveBeenCalledTimes(1);
  });

  it('prevents two overlapping modal sessions and releases the active session on finish', () => {
    const options = { mode: 'reply' as const, text: 'x', keyboardVisible: true, ...callbacks() };
    const first = startReplyEditorSession(options)!;
    expect(getReplyEditorSession(first.id)).toBe(first);
    expect(startReplyEditorSession(options)).toBeNull();
    first.finish();
    expect(getReplyEditorSession(first.id)).toBeNull();
    const next = startReplyEditorSession(options)!;
    expect(next.id).not.toBe(first.id);
    next.finish();
  });
});

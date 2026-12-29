export interface ReplyEditorSnapshot {
  text: string;
  keyboardVisible: boolean;
}

export interface ReplyEditorSessionOptions extends ReplyEditorSnapshot {
  mode: 'reply' | 'edit';
  onChange: (text: string) => void;
  onSubmit: (text: string) => void;
  onReturn: (snapshot: ReplyEditorSnapshot) => void;
  onClose?: (snapshot: ReplyEditorSnapshot, discard: boolean) => void;
}

export interface ReplyEditorSession {
  readonly id: number;
  readonly mode: 'reply' | 'edit';
  getSnapshot: () => ReplyEditorSnapshot;
  update: (snapshot: ReplyEditorSnapshot) => void;
  submit: () => boolean;
  close: (discard: boolean) => void;
  finish: () => void;
}

let currentSession: ReplyEditorSession | null = null;
let nextId = 0;

/** A session owns the draft during a native modal transition. */
export function createReplyEditorSession(options: ReplyEditorSessionOptions): ReplyEditorSession {
  let snapshot: ReplyEditorSnapshot = {
    text: options.text,
    keyboardVisible: options.keyboardVisible,
  };
  let finished = false;
  let submitted = false;
  let closeDisposition: boolean | null = null;
  const session: ReplyEditorSession = {
    id: ++nextId,
    mode: options.mode,
    getSnapshot: () => ({ ...snapshot }),
    update: (next) => {
      if (finished) return;
      const changed = next.text !== snapshot.text;
      snapshot = { ...next };
      if (changed) options.onChange(snapshot.text);
    },
    submit: () => {
      if (finished || submitted || !snapshot.text.trim()) return false;
      submitted = true;
      try {
        options.onSubmit(snapshot.text);
        return true;
      } catch (error) {
        submitted = false;
        throw error;
      }
    },
    close: (discard) => {
      if (!finished) closeDisposition = discard;
    },
    finish: () => {
      if (finished) return;
      finished = true;
      if (currentSession === session) currentSession = null;
      if (closeDisposition !== null && options.onClose) {
        options.onClose({ ...snapshot }, closeDisposition);
      } else {
        options.onReturn({ ...snapshot });
      }
    },
  };
  return session;
}

/** Install one active transition; reject overlapping presentations rather than mixing drafts. */
export function startReplyEditorSession(
  options: ReplyEditorSessionOptions,
): ReplyEditorSession | null {
  if (currentSession) return null;
  currentSession = createReplyEditorSession(options);
  return currentSession;
}

export function hasActiveReplyEditorSession(): boolean {
  return currentSession !== null;
}

export function getReplyEditorSession(id: number): ReplyEditorSession | null {
  return currentSession?.id === id ? currentSession : null;
}

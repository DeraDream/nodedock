export type MarkdownFormatAction =
  | 'heading-1'
  | 'heading-2'
  | 'heading-3'
  | 'bold'
  | 'italic'
  | 'strikethrough'
  | 'code'
  | 'codeblock'
  | 'quote'
  | 'unordered-list'
  | 'ordered-list'
  | 'link';

export interface MarkdownToolbarProps {
  /** Inline toolbars are positioned by their containing editor, not the keyboard. */
  placement?: 'floating' | 'inline';
  /** Use a lighter surface within the full reply editor. */
  subtle?: boolean;
  onAction: (action: MarkdownFormatAction) => void;
  onUploadImage?: () => void;
  isUploadingImage?: boolean;
  showUploadImage?: boolean;
  onToggleStickerPanel?: () => void;
  stickerPanelOpen?: boolean;
  onOpenBase64: () => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onDismissKeyboard: () => void;
}

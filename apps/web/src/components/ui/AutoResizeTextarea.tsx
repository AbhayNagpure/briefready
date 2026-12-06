import { useLayoutEffect, useRef, type ComponentProps } from 'react';

import { Textarea } from './Textarea';

export function AutoResizeTextarea({
  className = '',
  onInput,
  style,
  value,
  ...props
}: ComponentProps<typeof Textarea>) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const resize = () => {
    const textarea = textareaRef.current;
    if (textarea === null) {
      return;
    }

    textarea.style.height = '0px';
    textarea.style.height = `${textarea.scrollHeight + 2}px`;
  };

  useLayoutEffect(resize, [value]);

  return (
    <Textarea
      {...props}
      ref={textareaRef}
      className={`min-h-10 resize-none overflow-hidden ${className}`}
      style={{ ...style, minHeight: '2.75rem' }}
      textareaSize="compact"
      value={value}
      onInput={(event) => {
        resize();
        onInput?.(event);
      }}
    />
  );
}

'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Bold, Link2, X, Check } from 'lucide-react';

/**
 * Small rich-text editor used by the compose boxes (inbox + webmail).
 * Supports bold + inserting a link on selected text — the two formatting
 * actions users need when writing an email. No extra dependency:
 * built on contentEditable + document.execCommand.
 *
 * The value is HTML. Plain-text mail bodies are converted with textToHtml
 * before being passed in, and htmlToPlainText before sending.
 */

export function textToHtml(text: string): string {
  const escaped = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return escaped.replace(/\n/g, '<br />');
}

export function htmlToPlainText(html: string): string {
  if (typeof document === 'undefined') return html.replace(/<[^>]*>/g, '');
  const tmp = document.createElement('div');
  tmp.innerHTML = html;
  tmp.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
  tmp.querySelectorAll('p, div').forEach((el) => {
    el.append(document.createTextNode('\n'));
  });
  return (tmp.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
}

interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  disabled?: boolean;
  /** Extra classes for the editable area (theme of the parent compose box). */
  className?: string;
}

export const RichTextEditor: React.FC<RichTextEditorProps> = ({
  value,
  onChange,
  placeholder = 'Write your email here...',
  disabled = false,
  className = ''
}) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const [isEmpty, setIsEmpty] = useState(true);
  const [boldActive, setBoldActive] = useState(false);
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');

  // Keep the editable area in sync when the parent sets a new value
  // (new mail, reply, forward, or opening a saved draft).
  useEffect(() => {
    const el = editorRef.current;
    if (el && el.innerHTML !== value) {
      el.innerHTML = value;
    }
    setIsEmpty(!value || htmlToPlainText(value).length === 0);
  }, [value]);

  const emitChange = () => {
    const el = editorRef.current;
    if (!el) return;
    onChange(el.innerHTML);
    setIsEmpty(!htmlToPlainText(el.innerHTML));
    refreshToolbarState();
  };

  const refreshToolbarState = () => {
    try {
      setBoldActive(document.queryCommandState('bold'));
    } catch {
      setBoldActive(false);
    }
  };

  const saveSelection = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
    }
  };

  const restoreSelection = () => {
    const sel = window.getSelection();
    const range = savedRangeRef.current;
    if (sel && range && editorRef.current?.contains(range.commonAncestorContainer)) {
      sel.removeAllRanges();
      sel.addRange(range);
    } else {
      editorRef.current?.focus();
    }
  };

  const handleBold = () => {
    if (disabled) return;
    editorRef.current?.focus();
    document.execCommand('bold');
    emitChange();
  };

  const openLinkInput = () => {
    if (disabled) return;
    saveSelection();
    setLinkUrl('');
    setShowLinkInput(true);
  };

  const insertLink = () => {
    let url = linkUrl.trim();
    if (!url) return;
    if (!/^https?:\/\//i.test(url) && !/^mailto:/i.test(url)) {
      url = `https://${url}`;
    }
    editorRef.current?.focus();
    restoreSelection();
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) {
      document.execCommand('createLink', false, url);
    } else {
      document.execCommand(
        'insertHTML',
        false,
        `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`
      );
    }
    setShowLinkInput(false);
    setLinkUrl('');
    emitChange();
  };

  return (
    <div className="w-full">
      {/* Formatting toolbar */}
      <div className="flex items-center gap-1 px-2 py-1.5 rounded-t-xl border border-b-0 border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0a0e17]">
        <button
          type="button"
          title="Bold"
          aria-label="Bold"
          onMouseDown={(e) => e.preventDefault()}
          onClick={handleBold}
          disabled={disabled}
          className={`p-1.5 rounded-md transition ${
            boldActive
              ? 'bg-indigo-600 text-white'
              : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Bold className="w-4 h-4" />
        </button>
        <button
          type="button"
          title="Insert link"
          aria-label="Insert link"
          onMouseDown={(e) => e.preventDefault()}
          onClick={openLinkInput}
          disabled={disabled}
          className="p-1.5 rounded-md transition text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
        >
          <Link2 className="w-4 h-4" />
        </button>
        <span className="ml-1 text-[11px] text-slate-400 dark:text-slate-500">
          Select text, then Bold or Link
        </span>
      </div>

      {/* Link URL row */}
      {showLinkInput && (
        <div className="flex items-center gap-2 px-2 py-2 border-x border-slate-200 dark:border-slate-800 bg-indigo-50/60 dark:bg-indigo-600/10">
          <Link2 className="w-3.5 h-3.5 shrink-0 text-indigo-500" />
          <input
            type="text"
            autoFocus
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                insertLink();
              }
              if (e.key === 'Escape') setShowLinkInput(false);
            }}
            placeholder="https://example.com"
            className="flex-1 min-w-0 bg-white dark:bg-[#090d16] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 placeholder-slate-400"
          />
          <button
            type="button"
            onClick={insertLink}
            disabled={!linkUrl.trim()}
            className="p-1.5 rounded-md bg-indigo-600 text-white disabled:opacity-50 transition"
            title="Insert link"
          >
            <Check className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setShowLinkInput(false)}
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-white transition"
            title="Cancel"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Editable area */}
      <div className="relative">
        <div
          ref={editorRef}
          contentEditable={!disabled}
          suppressContentEditableWarning
          onInput={emitChange}
          onKeyUp={refreshToolbarState}
          onMouseUp={refreshToolbarState}
          onClick={refreshToolbarState}
          onFocus={refreshToolbarState}
          className={`w-full min-h-[180px] p-4 text-xs leading-relaxed focus:outline-none resize-none font-sans overflow-y-auto max-h-[320px] rounded-b-xl border border-slate-200 dark:border-slate-800 [&_a]:text-indigo-500 [&_a]:underline ${className}`}
          style={{ wordBreak: 'break-word' }}
        />
        {isEmpty && (
          <span
            className="absolute top-4 left-4 text-xs text-slate-400 pointer-events-none select-none"
            aria-hidden
          >
            {placeholder}
          </span>
        )}
      </div>
    </div>
  );
};

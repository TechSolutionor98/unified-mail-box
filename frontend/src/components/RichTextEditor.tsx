'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Bold, Italic, Underline, Link2, Image as ImageIcon, Eye, EyeOff, ALargeSmall, X, Check } from 'lucide-react';
import { sanitizeHtml } from '@/lib/sanitize-html';

/**
 * Rich-text editor used by the compose boxes (inbox + webmail).
 * Hostinger-style toolbar: text formatting (the "A" menu, opens
 * downward), insert link, insert image (URL or file), and a preview
 * toggle. Built on contentEditable + document.execCommand — no extra
 * dependency and no backend change: everything here lands in the
 * HTML body that is already sent and rendered.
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
  tmp.innerHTML = sanitizeHtml(html);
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

const MAX_IMAGE_BYTES = 1024 * 1024; // 1 MB — bigger images stay out of the mail body

export const RichTextEditor: React.FC<RichTextEditorProps> = ({
  value,
  onChange,
  placeholder = 'Write your email here...',
  disabled = false,
  className = ''
}) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isEmpty, setIsEmpty] = useState(true);
  const [boldActive, setBoldActive] = useState(false);
  const [italicActive, setItalicActive] = useState(false);
  const [underlineActive, setUnderlineActive] = useState(false);
  const [showFormatMenu, setShowFormatMenu] = useState(false);
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [showImageInput, setShowImageInput] = useState(false);
  const [imageUrl, setImageUrl] = useState('');
  const [imageError, setImageError] = useState('');
  const [preview, setPreview] = useState(false);

  // Keep the editable area in sync when the parent sets a new value
  // (new mail, reply, forward, or opening a saved draft).
  useEffect(() => {
    const el = editorRef.current;
    const safeValue = sanitizeHtml(value);
    if (el && el.innerHTML !== safeValue) {
      el.innerHTML = safeValue;
    }
    setIsEmpty(!value || htmlToPlainText(value).length === 0);
  }, [value]);

  const emitChange = () => {
    const el = editorRef.current;
    if (!el) return;
    onChange(sanitizeHtml(el.innerHTML));
    setIsEmpty(!htmlToPlainText(el.innerHTML));
    refreshToolbarState();
  };

  const refreshToolbarState = () => {
    try {
      setBoldActive(document.queryCommandState('bold'));
      setItalicActive(document.queryCommandState('italic'));
      setUnderlineActive(document.queryCommandState('underline'));
    } catch {
      setBoldActive(false);
      setItalicActive(false);
      setUnderlineActive(false);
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

  const applyFormat = (cmd: 'bold' | 'italic' | 'underline') => {
    if (disabled) return;
    editorRef.current?.focus();
    document.execCommand(cmd);
    emitChange();
  };

  const applyFontSize = (size: string) => {
    if (disabled) return;
    editorRef.current?.focus();
    document.execCommand('fontSize', false, size);
    setShowFormatMenu(false);
    emitChange();
  };

  const openLinkInput = () => {
    if (disabled) return;
    saveSelection();
    setLinkUrl('');
    setShowLinkInput(true);
    setShowImageInput(false);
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
      const link = document.createElement('a');
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = url;
      document.execCommand('insertHTML', false, sanitizeHtml(link.outerHTML));
    }
    setShowLinkInput(false);
    setLinkUrl('');
    emitChange();
  };

  const openImageInput = () => {
    if (disabled) return;
    saveSelection();
    setImageUrl('');
    setImageError('');
    setShowImageInput(true);
    setShowLinkInput(false);
  };

  const insertImageUrl = () => {
    let url = imageUrl.trim();
    if (!url) return;
    if (!/^https?:\/\//i.test(url) && !/^data:image\//i.test(url)) {
      url = `https://${url}`;
    }
    const safeUrl = url.replace(/"/g, '%22');
    editorRef.current?.focus();
    restoreSelection();
    document.execCommand(
      'insertHTML',
      false,
      `<img src="${safeUrl}" alt="" style="max-width:100%;height:auto;" /><br />`
    );
    setShowImageInput(false);
    setImageUrl('');
    emitChange();
  };

  const handleImageFile = (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_IMAGE_BYTES) {
      setImageError('Image too large — max 1 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (!dataUrl) return;
      editorRef.current?.focus();
      restoreSelection();
      document.execCommand(
        'insertHTML',
        false,
        `<img src="${dataUrl}" alt="" style="max-width:100%;height:auto;" /><br />`
      );
      setShowImageInput(false);
      setImageUrl('');
      setImageError('');
      emitChange();
    };
    reader.readAsDataURL(file);
  };

  const toolbarBtn =
    'p-1.5 rounded-md transition text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white';
  const toolbarBtnActive = 'p-1.5 rounded-md transition bg-indigo-600 text-white';

  return (
    <div className="w-full">
      {/* Formatting toolbar */}
      <div className="flex items-center gap-1 px-2 py-1.5 rounded-t-xl border border-b-0 border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0a0e17]">
        {/* Text formatting menu ("A") — opens downward */}
        <div className="relative">
          <button
            type="button"
            title="Text formatting"
            aria-label="Text formatting"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setShowFormatMenu((v) => !v)}
            disabled={disabled || preview}
            className={showFormatMenu ? toolbarBtnActive : toolbarBtn}
          >
            <ALargeSmall className="w-4 h-4" />
          </button>
          {showFormatMenu && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setShowFormatMenu(false)} />
              <div className="absolute left-0 top-full mt-1 z-20 w-44 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c121e] shadow-lg p-1">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => applyFormat('bold')}
                  className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left transition ${
                    boldActive
                      ? 'bg-indigo-600 text-white font-bold'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Bold className="w-3.5 h-3.5" /> Bold
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => applyFormat('italic')}
                  className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left transition ${
                    italicActive
                      ? 'bg-indigo-600 text-white font-bold'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Italic className="w-3.5 h-3.5" /> Italic
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => applyFormat('underline')}
                  className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left transition ${
                    underlineActive
                      ? 'bg-indigo-600 text-white font-bold'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Underline className="w-3.5 h-3.5" /> Underline
                </button>
                <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => applyFontSize('2')}
                  className="w-full px-2.5 py-1.5 rounded-lg text-xs text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                >
                  <span className="text-[11px]">Small text</span>
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => applyFontSize('3')}
                  className="w-full px-2.5 py-1.5 rounded-lg text-xs text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                >
                  <span className="text-xs">Normal text</span>
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => applyFontSize('5')}
                  className="w-full px-2.5 py-1.5 rounded-lg text-xs text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                >
                  <span className="text-sm font-bold">Large text</span>
                </button>
              </div>
            </>
          )}
        </div>
        <button
          type="button"
          title="Insert link"
          aria-label="Insert link"
          onMouseDown={(e) => e.preventDefault()}
          onClick={openLinkInput}
          disabled={disabled || preview}
          className={toolbarBtn}
        >
          <Link2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          title="Insert image"
          aria-label="Insert image"
          onMouseDown={(e) => e.preventDefault()}
          onClick={openImageInput}
          disabled={disabled || preview}
          className={toolbarBtn}
        >
          <ImageIcon className="w-4 h-4" />
        </button>
        <span className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-700" />
        <button
          type="button"
          title={preview ? 'Back to editing' : 'Preview email'}
          aria-label={preview ? 'Back to editing' : 'Preview email'}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setPreview((v) => !v)}
          disabled={disabled}
          className={preview ? toolbarBtnActive : toolbarBtn}
        >
          {preview ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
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

      {/* Image row — URL or file upload */}
      {showImageInput && (
        <div className="px-2 py-2 border-x border-slate-200 dark:border-slate-800 bg-indigo-50/60 dark:bg-indigo-600/10">
          <div className="flex items-center gap-2">
            <ImageIcon className="w-3.5 h-3.5 shrink-0 text-indigo-500" />
            <input
              type="text"
              autoFocus
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  insertImageUrl();
                }
                if (e.key === 'Escape') setShowImageInput(false);
              }}
              placeholder="https://example.com/image.png"
              className="flex-1 min-w-0 bg-white dark:bg-[#090d16] border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 placeholder-slate-400"
            />
            <button
              type="button"
              onClick={insertImageUrl}
              disabled={!imageUrl.trim()}
              className="p-1.5 rounded-md bg-indigo-600 text-white disabled:opacity-50 transition"
              title="Insert image"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-2.5 py-1.5 rounded-md bg-white dark:bg-[#090d16] border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 transition"
              title="Upload image from your computer"
            >
              Upload
            </button>
            <button
              type="button"
              onClick={() => setShowImageInput(false)}
              className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-white transition"
              title="Cancel"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {imageError && (
            <p className="mt-1.5 text-[11px] font-semibold text-red-600 dark:text-red-400">{imageError}</p>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              handleImageFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>
      )}

      {/* Editable area / preview */}
      <div className="relative">
        {preview ? (
          <div
            className={`w-full min-h-[180px] p-4 text-xs leading-relaxed overflow-y-auto max-h-[320px] rounded-b-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090d16] [&_a]:text-indigo-500 [&_a]:underline [&_img]:max-w-full [&_img]:h-auto ${className}`}
            style={{ wordBreak: 'break-word' }}
            dangerouslySetInnerHTML={{ __html: sanitizeHtml(value || '<p class="text-slate-400">Nothing to preview yet.</p>') }}
          />
        ) : (
          <>
            <div
              ref={editorRef}
              contentEditable={!disabled}
              suppressContentEditableWarning
              onInput={emitChange}
              onPaste={(event) => {
                event.preventDefault();
                if (disabled) return;
                const html = event.clipboardData.getData('text/html') || textToHtml(event.clipboardData.getData('text/plain'));
                document.execCommand('insertHTML', false, sanitizeHtml(html));
                emitChange();
              }}
              onDrop={(event) => event.preventDefault()}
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
          </>
        )}
      </div>
    </div>
  );
};

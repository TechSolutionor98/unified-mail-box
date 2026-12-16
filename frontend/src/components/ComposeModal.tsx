'use client';

import React, { useState, useEffect } from 'react';
import { X, Send, Paperclip, ChevronDown, ChevronUp, AlertCircle, CheckCircle2, RefreshCw, Save } from 'lucide-react';
import { api } from '@/lib/api';
import { RichTextEditor, htmlToPlainText, textToHtml } from '@/components/RichTextEditor';
import { RecipientCheck } from '@/components/RecipientCheck';

interface ConnectedAccount {
  id: string;
  email: string;
  displayName?: string | null;
  provider: string;
}

interface ComposeModalProps {
  isOpen: boolean;
  onClose: () => void;
  accounts: ConnectedAccount[];
  defaultAccountId?: string | null;
  initialTo?: string;
  initialSubject?: string;
  initialBody?: string;
  /** True when initialBody is already HTML (e.g. reopening a saved draft). */
  initialBodyIsHtml?: boolean;
  /** Id of the draft being edited, if any — deleted once the mail is sent. */
  draftId?: string | null;
  onEmailSent?: () => void;
}

export const ComposeModal: React.FC<ComposeModalProps> = ({
  isOpen,
  onClose,
  accounts,
  defaultAccountId,
  initialTo = '',
  initialSubject = '',
  initialBody = '',
  initialBodyIsHtml = false,
  draftId = null,
  onEmailSent
}) => {
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [to, setTo] = useState(initialTo);
  const [cc, setCc] = useState('');
  const [bcc, setBcc] = useState('');
  const [showCcBcc, setShowCcBcc] = useState(false);
  const [subject, setSubject] = useState(initialSubject);
  const [body, setBody] = useState(initialBody);

  const [sending, setSending] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [successText, setSuccessText] = useState('Message queued and sent successfully!');

  useEffect(() => {
    if (defaultAccountId) {
      setSelectedAccountId(defaultAccountId);
    } else if (accounts.length > 0 && !selectedAccountId) {
      setSelectedAccountId(accounts[0].id);
    }
  }, [defaultAccountId, accounts]);

  useEffect(() => {
    setTo(initialTo);
    setSubject(initialSubject);
    // Body is stored as HTML: plain-text replies/forwards are converted,
    // a reopened draft is already HTML and is used as-is.
    setBody(initialBodyIsHtml ? initialBody : textToHtml(initialBody));
    if (initialTo || initialSubject) {
      setError(null);
      setSuccess(false);
    }
  }, [initialTo, initialSubject, initialBody, initialBodyIsHtml]);

  if (!isOpen) return null;

  // Parse comma-separated emails
  const parseRecipients = (value: string) =>
    value.split(',').map((s) => s.trim()).filter(Boolean);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAccountId) {
      setError('Please select an email account to send from.');
      return;
    }
    if (!to.trim()) {
      setError('Please provide at least one recipient email address.');
      return;
    }
    if (!htmlToPlainText(body)) {
      setError('Please write a message before sending.');
      return;
    }

    setSending(true);
    setError(null);

    const toRecipients = parseRecipients(to);
    const ccRecipients = parseRecipients(cc);
    const bccRecipients = parseRecipients(bcc);

    try {
      const res = await api.post('/emails/send', {
        accountId: selectedAccountId,
        to: toRecipients,
        cc: ccRecipients.length > 0 ? ccRecipients : undefined,
        bcc: bccRecipients.length > 0 ? bccRecipients : undefined,
        subject: subject || '(No subject)',
        bodyText: htmlToPlainText(body),
        bodyHtml: body
      });

      if (res.data?.success) {
        // A draft that has now been sent should not stay in Drafts.
        if (draftId) {
          try {
            await api.delete(`/emails/${draftId}`);
          } catch {
            // Non-fatal: the mail is sent, the old draft can be deleted manually.
          }
        }
        setSuccessText('Message queued and sent successfully!');
        setSuccess(true);
        setTimeout(() => {
          setSuccess(false);
          onEmailSent?.();
          onClose();
        }, 1000);
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to send email. Please check server logs.');
    } finally {
      setSending(false);
    }
  };

  const handleSaveDraft = async () => {
    if (!selectedAccountId) {
      setError('Please select an email account to save the draft under.');
      return;
    }
    setSavingDraft(true);
    setError(null);

    try {
      const res = await api.post('/emails/draft', {
        accountId: selectedAccountId,
        to: parseRecipients(to),
        cc: parseRecipients(cc),
        bcc: parseRecipients(bcc),
        subject: subject || '(No subject)',
        bodyText: htmlToPlainText(body),
        bodyHtml: body
      });

      if (res.data?.success) {
        setSuccessText('Draft saved — find it in the Drafts folder.');
        setSuccess(true);
        setTimeout(() => {
          setSuccess(false);
          onEmailSent?.();
          onClose();
        }, 1000);
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to save draft. Please try again.');
    } finally {
      setSavingDraft(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="w-full max-w-2xl bg-white dark:bg-[#0e1524] border border-slate-200 dark:border-slate-700/80 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] animate-in fade-in-50 zoom-in-95 duration-150">
        {/* Modal Header */}
        <div className="h-14 px-6 border-b border-slate-200 dark:border-slate-800/80 flex items-center justify-between shrink-0 bg-slate-50 dark:bg-[#0a0e17]">
          <div className="flex items-center gap-2">
            <span className="font-extrabold text-slate-900 dark:text-white text-sm">New Message</span>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-white p-1 rounded-lg transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Form */}
        <form onSubmit={handleSend} className="flex flex-col flex-1 overflow-hidden">
          <div className="p-5 space-y-3.5 overflow-y-auto flex-1">
            {error && (
              <div role="alert" className="fixed top-4 left-1/2 -translate-x-1/2 z-[100] w-[calc(100vw-2rem)] max-w-md shadow-2xl animate-pop p-3.5 rounded-2xl bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-500/40 text-red-700 dark:text-red-300 text-xs font-semibold flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="leading-relaxed">{error}</div>
              </div>
            )}

            {success && (
              <div role="alert" className="fixed top-4 left-1/2 -translate-x-1/2 z-[100] w-[calc(100vw-2rem)] max-w-md shadow-2xl animate-pop p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950 border border-emerald-200 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{successText}</span>
              </div>
            )}

            {/* From Account Selector */}
            <div className="flex items-center gap-3 text-xs">
              <span className="w-14 font-medium text-slate-400">From:</span>
              <select
                value={selectedAccountId}
                onChange={(e) => setSelectedAccountId(e.target.value)}
                className="flex-1 bg-[#090d16] border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500 transition"
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.displayName || acc.email} ({acc.email})
                  </option>
                ))}
              </select>
            </div>

            {/* To Recipient */}
            <div>
              <div className="flex items-center gap-3 text-xs">
                <span className="w-14 font-medium text-slate-400">To:</span>
                <input
                  type="text"
                  required
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                  placeholder="recipient@example.com"
                  className="flex-1 bg-[#090d16] border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500 placeholder-slate-600 transition"
                />
                <button
                  type="button"
                  onClick={() => setShowCcBcc(!showCcBcc)}
                  className="text-xs text-slate-400 hover:text-white px-2 py-1 rounded transition"
                >
                  {showCcBcc ? <ChevronUp className="w-3.5 h-3.5" /> : 'Cc/Bcc'}
                </button>
              </div>
              {/* Does this recipient email exist / can it receive mail? */}
              <div className="pl-[4.25rem]">
                <RecipientCheck emails={parseRecipients(to)} />
              </div>
            </div>

            {/* Optional Cc / Bcc */}
            {showCcBcc && (
              <div className="space-y-2.5 pt-1 border-t border-slate-800/60">
                <div className="flex items-center gap-3 text-xs">
                  <span className="w-14 font-medium text-slate-400">Cc:</span>
                  <input
                    type="text"
                    value={cc}
                    onChange={(e) => setCc(e.target.value)}
                    placeholder="cc@example.com"
                    className="flex-1 bg-[#090d16] border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500 placeholder-slate-600 transition"
                  />
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <span className="w-14 font-medium text-slate-400">Bcc:</span>
                  <input
                    type="text"
                    value={bcc}
                    onChange={(e) => setBcc(e.target.value)}
                    placeholder="bcc@example.com"
                    className="flex-1 bg-[#090d16] border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500 placeholder-slate-600 transition"
                  />
                </div>
              </div>
            )}

            {/* Subject */}
            <div className="flex items-center gap-3 text-xs">
              <span className="w-14 font-medium text-slate-400">Subject:</span>
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Subject of your message"
                className="flex-1 bg-[#090d16] border border-slate-800 rounded-lg px-3 py-2 text-xs text-white font-medium focus:outline-none focus:border-indigo-500 placeholder-slate-600 transition"
              />
            </div>

            {/* Body — rich text: bold + links */}
            <div>
              <RichTextEditor
                value={body}
                onChange={setBody}
                placeholder="Write your email here..."
                disabled={sending || savingDraft}
                className="bg-[#090d16] text-white"
              />
            </div>
          </div>

          {/* Footer Toolbar */}
          <div className="h-14 px-5 border-t border-slate-800/80 flex items-center justify-between shrink-0 bg-[#0a0e17]">
            <div className="text-[11px] text-slate-500">
              Encrypted delivery via verified provider
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleSaveDraft}
                disabled={savingDraft || sending || success || !selectedAccountId}
                className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-300 rounded-lg text-xs font-medium transition flex items-center gap-1.5"
              >
                {savingDraft ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <Save className="w-3.5 h-3.5" />
                    Save Draft
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-medium transition"
              >
                Discard
              </button>

              <button
                type="submit"
                disabled={sending || success || !to || !selectedAccountId}
                className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-lg text-xs font-semibold transition flex items-center gap-1.5 shadow-md shadow-indigo-600/20"
              >
                {sending ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    Sending...
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    Send Message
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

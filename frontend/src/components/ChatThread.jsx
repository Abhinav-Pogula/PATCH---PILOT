import { useEffect, useRef, useState } from 'react';
import MarkdownText from './MarkdownText.jsx';

/**
 * Open editorial ChatGPT-style engineering thread & floating glass composer
 * matching the developer workspace reference design.
 * @param {{
 *   title: any,
 *   badge?: string,
 *   messages: Array<{ role: string, text?: string, content?: string, files?: string[], codeBlock?: { code: string, path?: string }, [key: string]: any }>,
 *   prompts?: string[],
 *   inputValue: string,
 *   onInputChange: (val: string) => void,
 *   onSend: (text: string) => void,
 *   onRegenerate?: () => void,
 *   streaming?: boolean,
 *   onStop?: () => void,
 *   placeholder?: string,
 *   onOpenFile?: (path: string) => void,
 *   renderAttachment?: (message: any, index: number) => any,
 *   maxHeightClass?: string,
 * }} props
 */
export default function ChatThread({
  title,
  badge = '',
  messages,
  prompts = [],
  inputValue,
  onInputChange,
  onSend,
  onRegenerate = undefined,
  streaming = false,
  onStop = undefined,
  placeholder = "Message PatchPilot about files, root cause, or say 'Fix this issue'...",
  onOpenFile = undefined,
  renderAttachment = undefined,
  maxHeightClass = '',
}) {
  const [copiedIdx, setCopiedIdx] = useState(/** @type {number | null} */ (null));
  const inputRef = useRef(/** @type {HTMLInputElement | null} */ (null));
  const streamRef = useRef(/** @type {HTMLDivElement | null} */ (null));

  useEffect(() => {
    const el = streamRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  /** @param {number} idx @param {string} text */
  function handleCopy(idx, text) {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedIdx(idx);
    setTimeout(() => {
      setCopiedIdx((prev) => (prev === idx ? null : prev));
    }, 1000);
  }

  function handleEditLast() {
    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    if (!lastUser) return;
    onInputChange(lastUser.text ?? lastUser.content ?? '');
    inputRef.current?.focus();
  }

  /** @param {any} e */
  function handleSubmit(e) {
    e.preventDefault();
    const trimmed = inputValue.trim();
    if (!trimmed) return;
    onInputChange('');
    onSend(trimmed);
  }

  return (
    <section aria-label="Engineering Conversation" className="flex-1 min-h-0 flex flex-col justify-between gap-sm w-full">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-sm shrink-0">
        <div className="flex items-center gap-sm min-w-0">
          <h2 className="font-display text-headline-md text-dark-on-surface">{title}</h2>
          {badge && (
            <span className="px-sm py-0.5 rounded-full bg-white/[0.05] border border-white/[0.08] font-mono text-mono-xs text-dark-on-surface-variant">
              {badge}
            </span>
          )}
        </div>
        <div className="flex items-center gap-xs">
          {streaming && onStop && (
            <button
              type="button"
              onClick={onStop}
              className="h-7 px-sm rounded-full border border-white/[0.1] bg-white/[0.05] font-mono text-mono-xs text-dark-on-surface hover:border-dark-primary"
            >
              Stop
            </button>
          )}
          {onRegenerate && (
            <button
              type="button"
              onClick={onRegenerate}
              className="h-7 px-sm rounded-full border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.07] font-mono text-mono-xs text-dark-on-surface-variant hover:text-dark-on-surface transition-colors"
            >
              Regenerate
            </button>
          )}
          <button
            type="button"
            onClick={handleEditLast}
            className="h-7 px-sm rounded-full border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.07] font-mono text-mono-xs text-dark-on-surface-variant hover:text-dark-on-surface transition-colors"
          >
            Edit Last
          </button>
        </div>
      </div>

      {/* Open Editorial Message Stream */}
      <div
        ref={streamRef}
        className={`flex-1 min-h-0 overflow-y-auto pp-scrollbar pr-xs flex flex-col gap-md ${maxHeightClass}`}
      >
        {messages.map((m, idx) => {
          const msgText = m.text ?? m.content ?? '';
          if (m.role === 'user') {
            return (
              <div key={idx} className="flex justify-end w-full">
                <div className="max-w-[78%] rounded-2xl bg-white/[0.08] border border-white/[0.12] px-lg py-sm text-dark-on-surface shadow-sm">
                  <p className="font-body text-body-md text-pretty leading-relaxed whitespace-pre-line">
                    <MarkdownText text={msgText} />
                  </p>
                </div>
              </div>
            );
          }

          return (
            <article key={idx} className="flex flex-col gap-sm w-full">
              <div className="flex items-center justify-between gap-sm">
                <div className="flex items-center gap-xs">
                  <span className="w-5 h-5 rounded-full bg-white/[0.08] border border-white/[0.14] flex items-center justify-center">
                    <span className="w-1.5 h-1.5 rounded-full bg-dark-primary" />
                  </span>
                  <span className="font-display text-label-lg text-dark-on-surface">PatchPilot</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(idx, msgText)}
                  className="font-mono text-mono-xs text-dark-on-surface-variant hover:text-dark-on-surface transition-colors"
                >
                  {copiedIdx === idx ? 'Copied' : 'Copy'}
                </button>
              </div>

              <div className="flex flex-col gap-md text-dark-on-surface-variant pl-7">
                <p className="font-body text-body-md text-dark-on-surface/90 text-pretty leading-relaxed whitespace-pre-line">
                  <MarkdownText text={msgText} />
                </p>

                {renderAttachment?.(m, idx)}

                {m.codeBlock?.code && (
                  <pre className="p-md rounded-xl bg-white/[0.03] border border-white/[0.07] font-mono text-mono-xs text-dark-on-surface overflow-x-auto leading-relaxed">
                    {m.codeBlock.code}
                  </pre>
                )}

                {m.files && m.files.length > 0 && (
                  <div className="flex flex-wrap gap-xs pt-xs">
                    {m.files.map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => onOpenFile?.(f)}
                        className="max-w-full px-sm py-xs rounded-lg bg-white/[0.03] border border-white/[0.07] font-mono text-mono-xs text-sky-300/90 hover:border-white/[0.18] transition-colors break-all text-left"
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {/* Sleek Floating Glass Composer */}
      <div className="ws-glass rounded-2xl border border-white/[0.1] p-sm flex flex-col gap-xs shrink-0">
        {prompts.length > 0 && (
          <div className="flex flex-wrap gap-xs">
            {prompts.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => onSend(q)}
                className="px-sm py-xs rounded-full bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.08] font-mono text-mono-xs text-dark-on-surface-variant hover:text-dark-on-surface transition-colors"
              >
                {q}
              </button>
            ))}
          </div>
        )}
        <form onSubmit={handleSubmit} className="flex items-center gap-sm">
          <input
            ref={inputRef}
            type="text"
            value={inputValue}
            onChange={(e) => onInputChange(e.target.value)}
            placeholder={placeholder}
            className="flex-1 h-11 px-md rounded-xl bg-white/[0.04] border border-white/[0.08] text-dark-on-surface placeholder:text-dark-on-surface-variant font-body text-body-md focus:border-sky-400/60 focus:ring-0 focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-sm h-11 px-lg rounded-xl bg-dark-primary hover:bg-reach-green text-dark-on-primary hover:text-dark-on-surface font-label text-label-lg transition-colors shrink-0"
          >
            Send
          </button>
        </form>
      </div>
    </section>
  );
}


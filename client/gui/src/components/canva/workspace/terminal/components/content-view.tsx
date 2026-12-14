import { forwardRef, memo, useEffect, useRef, type HTMLAttributes } from 'react';
import { Virtuoso } from 'react-virtuoso';
import type { VirtuosoHandle } from 'react-virtuoso';
import { highlight, renderLines, isSeparator } from './logic';

type TypedOutput = { text: string; type: 'error' | 'success' };

interface TerminalOutputProps {
  output: any[];
  wordWrap?: boolean;
  scrollSeq?: number;
  searchQuery?: string;
  searchMatchIndex?: number;
  activeItemIndex?: number | null;
  activeOccurrenceInItem?: number;
}

const markPadding = 12;

const VirtuosoScroller = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(
  ({ style, ...props }, ref) => (
    <div {...props} ref={ref} style={{ ...style, overflowAnchor: 'none' }} />
  )
);
VirtuosoScroller.displayName = 'TerminalVirtuosoScroller';

const VirtuosoScrollerNoWrap = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(
  ({ style, ...props }, ref) => (
    <div {...props} ref={ref} style={{ ...style, overflowAnchor: 'none', overflowX: 'auto' }} />
  )
);
VirtuosoScrollerNoWrap.displayName = 'TerminalVirtuosoScrollerNoWrap';

const virtuosoComponentsWrap = { Scroller: VirtuosoScroller };
const virtuosoComponentsNoWrap = { Scroller: VirtuosoScrollerNoWrap };

const scrollActiveMark = (scroller: HTMLElement | null, root: HTMLElement | null) => {
  if (!scroller || !root) return;
  const mark = root.querySelector('[data-terminal-active-match]');
  if (!mark) return;
  const s = scroller.getBoundingClientRect();
  const m = mark.getBoundingClientRect();
  if (m.top < s.top + markPadding) scroller.scrollTop += m.top - s.top - markPadding;
  else if (m.bottom > s.bottom - markPadding) scroller.scrollTop += m.bottom - s.bottom + markPadding;
};

const isTypedOutput = (line: unknown): line is TypedOutput =>
  typeof line === 'object' && line !== null && 'text' in line && 'type' in line;

const outputTypeColor: Record<string, string> = {
  error: '#f85149',
  success: '#3fb950',
};

const TerminalLineItem = memo(function TerminalLineItem({
  line,
  wordWrap,
  searchQuery,
  activeOcc,
}: {
  line: any;
  wordWrap?: boolean;
  searchQuery?: string;
  activeOcc?: number;
}) {
  const wrapClass = wordWrap === false ? 'sT2hJ sT2hJ-nowrap' : 'sT2hJ';

  if (isSeparator(line)) {
    return <div className="tSep" data-terminal-line />;
  }

  if (typeof line === 'string' && line.startsWith('$')) {
    const rest = line.slice(2);
    const tsMatch = rest.match(/^(\[[\d:]+\]) (.*)$/s);
    return (
      <div className="qJ6xN cursor-text select-text" data-terminal-line>
        <span className="bZ5cQ">$</span>
        {tsMatch ? (
          <>
            <span style={{ color: '#6e7681', marginRight: 6 }}>{tsMatch[1]}</span>
            <span className={wrapClass}>
              {searchQuery ? highlight(tsMatch[2], searchQuery, activeOcc) : tsMatch[2]}
            </span>
          </>
        ) : (
          <span className={wrapClass}>
            {searchQuery ? highlight(rest, searchQuery, activeOcc) : rest}
          </span>
        )}
      </div>
    );
  }

  if (isTypedOutput(line)) {
    const color = outputTypeColor[line.type];
    const content = String(line.text ?? '');
    return (
      <div className="qJ6xN cursor-text select-text" data-terminal-line>
        <span className={wrapClass} style={color ? { color } : undefined}>
          {searchQuery ? renderLines(content, searchQuery, activeOcc) : renderLines(content)}
        </span>
      </div>
    );
  }

  return (
    <div className="qJ6xN cursor-text select-text" data-terminal-line>
      <span className={wrapClass}>
        {typeof line === 'object'
          ? searchQuery ? highlight(JSON.stringify(line), searchQuery, activeOcc) : JSON.stringify(line)
          : renderLines(String(line), searchQuery, activeOcc)}
      </span>
    </div>
  );
});

const TerminalOutputInner = forwardRef<VirtuosoHandle, TerminalOutputProps>(
  ({ output, wordWrap, scrollSeq, searchQuery, searchMatchIndex, activeItemIndex, activeOccurrenceInItem }, ref) => {
    const virtuosoRef = useRef<VirtuosoHandle>(null);
    const listRootRef = useRef<HTMLDivElement>(null);
    const scrollerRef = useRef<HTMLElement | null>(null);
    const prevSearchItemRef = useRef<number | null>(null);

    useEffect(() => {
      if (!searchQuery) prevSearchItemRef.current = null;
    }, [searchQuery]);

    useEffect(() => {
      if (scrollSeq && scrollSeq > 0 && output.length > 0) {
        requestAnimationFrame(() => {
          virtuosoRef.current?.scrollToIndex({
            index: output.length - 1,
            behavior: 'auto',
            align: 'end',
          });
        });
      }
    }, [scrollSeq]);

    useEffect(() => {
      if (searchMatchIndex == null || searchMatchIndex < 0 || activeItemIndex == null || activeItemIndex < 0) return;

      const itemChanged = prevSearchItemRef.current !== activeItemIndex;
      prevSearchItemRef.current = activeItemIndex;

      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        if (itemChanged) {
          virtuosoRef.current?.scrollToIndex({
            index: activeItemIndex,
            behavior: 'auto',
            align: 'start',
            offset: -markPadding,
          });
        }
        raf2 = requestAnimationFrame(() => scrollActiveMark(scrollerRef.current, listRootRef.current));
      });

      return () => {
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
      };
    }, [searchMatchIndex, activeItemIndex, activeOccurrenceInItem]);

    return (
      <div ref={listRootRef} className="flex min-h-0 flex-1 flex-col">
      <Virtuoso
        className="mb-3 min-h-0 cursor-default"
        ref={(instance) => {
          virtuosoRef.current = instance;
          if (typeof ref === 'function') ref(instance);
          else if (ref) ref.current = instance;
        }}
        style={{ flex: 1, minHeight: 0 }}
        alignToBottom={!searchQuery}
        followOutput={!searchQuery}
        increaseViewportBy={searchQuery ? { top: 80, bottom: 80 } : { top: 200, bottom: 200 }}
        scrollerRef={(el) => { scrollerRef.current = el as HTMLElement | null; }}
        components={wordWrap === false ? virtuosoComponentsNoWrap : virtuosoComponentsWrap}
        data={output}
        itemContent={(index, line) => (
          <TerminalLineItem
            line={line}
            wordWrap={wordWrap}
            searchQuery={searchQuery}
            activeOcc={
              (searchMatchIndex ?? -1) >= 0 && index === activeItemIndex ? activeOccurrenceInItem : undefined
            }
          />
        )}
      />
      </div>
    );
  }
);

TerminalOutputInner.displayName = 'TerminalOutput';

const TerminalOutput = memo(TerminalOutputInner);

export default TerminalOutput;

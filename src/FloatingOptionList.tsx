import { useLayoutEffect, useRef, type HTMLAttributes, type RefObject } from 'react';
import './floatingOptionList.css';

type FloatingOptionListProps = HTMLAttributes<HTMLDivElement> & {
  anchorRef: RefObject<HTMLElement>;
  listRef?: RefObject<HTMLDivElement>;
  maxHeight?: number;
  minWidth?: number;
};

/** A top-layer list stays inside the picker's DOM and focus boundaries, even in a dialog. */
export function FloatingOptionList({
  anchorRef, listRef, maxHeight = 240, minWidth = 0, className, role = 'listbox', ...props
}: FloatingOptionListProps) {
  const internalRef = useRef<HTMLDivElement>(null);
  const elementRef = listRef ?? internalRef;

  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    const list = elementRef.current;
    if (!anchor || !list) return;
    const doc = anchor.ownerDocument;
    const win = doc.defaultView;
    if (!win) return;

    let topLayer = false;
    if (typeof list.showPopover === 'function') {
      list.setAttribute('popover', 'manual');
      try {
        list.showPopover();
        topLayer = true;
      } catch {
        list.removeAttribute('popover');
      }
    }

    const edge = 6;
    const gap = 3;
    let previousWidth = -1;
    let previousSpace = -1;
    let frame = 0;
    let intersects = true;
    const position = () => {
      const rect = anchor.getBoundingClientRect();
      const viewport = win.visualViewport;
      const x = viewport?.offsetLeft ?? 0;
      const y = viewport?.offsetTop ?? 0;
      const right = x + (viewport?.width ?? doc.documentElement.clientWidth);
      const bottom = y + (viewport?.height ?? doc.documentElement.clientHeight);
      const visible = intersects && rect.width > 0 && rect.height > 0 &&
        rect.bottom > y && rect.top < bottom && rect.right > x && rect.left < right;
      list.toggleAttribute('data-positioned', visible);
      if (!visible) return;

      const width = Math.max(0, Math.min(Math.max(minWidth, rect.width), right - x - 2 * edge));
      const below = bottom - edge - rect.bottom - gap;
      const above = rect.top - gap - y - edge;
      const space = Math.max(0, above, below);
      if (width !== previousWidth) {
        list.style.width = `${width}px`;
        previousWidth = width;
      }
      if (space !== previousSpace) {
        list.style.maxHeight = `min(var(--floating-options-max-height, ${maxHeight}px), ${space}px)`;
        previousSpace = space;
      }

      const height = list.getBoundingClientRect().height;
      const left = Math.max(x + edge, Math.min(rect.left, right - width - edge));
      const top = height > below && above > below ? rect.top - gap - height : rect.bottom + gap;
      // Older browsers can give a fixed child a transformed containing block.
      const parent = !topLayer && list.offsetParent instanceof HTMLElement ? list.offsetParent : null;
      const originX = parent ? parent.getBoundingClientRect().left + parent.clientLeft - parent.scrollLeft : 0;
      const originY = parent ? parent.getBoundingClientRect().top + parent.clientTop - parent.scrollTop : 0;
      const cssLeft = `${left - originX}px`;
      const cssTop = `${top - originY}px`;
      if (list.style.left !== cssLeft) list.style.left = cssLeft;
      if (list.style.top !== cssTop) list.style.top = cssTop;
    };

    // Follow the anchor during panel dragging, viewport scrolling, and filtering until the picker closes.
    const follow = () => { position(); frame = win.requestAnimationFrame(follow); };
    const observer = typeof IntersectionObserver === 'function' ? new IntersectionObserver(([entry]) => {
      intersects = entry.isIntersecting;
    }) : undefined;
    observer?.observe(anchor);
    // The catalog's native wheel listener on cells would otherwise scroll an ancestor instead.
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.shiftKey && Math.abs(event.deltaY) > Math.abs(event.deltaX)) event.stopPropagation();
    };
    list.addEventListener('wheel', onWheel, { passive: true });
    follow();
    return () => {
      win.cancelAnimationFrame(frame);
      observer?.disconnect();
      list.removeEventListener('wheel', onWheel);
      if (topLayer && list.isConnected && list.matches(':popover-open')) list.hidePopover();
      list.removeAttribute('popover');
      list.removeAttribute('data-positioned');
    };
  }, [anchorRef, elementRef, maxHeight, minWidth]);

  return <div {...props} role={role} ref={elementRef} className={`floating-option-list ${className ?? ''}`.trim()} />;
}

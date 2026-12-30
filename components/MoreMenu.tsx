import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from './Icon';

export type MoreMenuAction =
  | { kind: 'button'; label: string; icon: string; onSelect: () => void; disabled?: boolean }
  | { kind: 'link'; label: string; icon: string; href: string; newTabLabel: string };

interface MoreMenuProps {
  label: string;
  actions: MoreMenuAction[];
  busy?: boolean;
  buttonClassName: string;
}

const ITEM_CLASS =
  'flex w-full items-center gap-3 min-h-11 px-4 text-sm text-start text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 focus:bg-slate-100 dark:focus:bg-slate-700 disabled:opacity-50';

// A "⋯" button that opens a short menu (WAI-ARIA menu button pattern). Arrow keys, Home and End move
// between the items; Esc closes the menu and returns focus to the button; Tab or a click outside
// closes it. The menu opens upwards when there is no room below it.
const MoreMenu: React.FC<MoreMenuProps> = ({ label, actions, busy = false, buttonClassName }) => {
  const [open, setOpen] = useState(false);
  const [above, setAbove] = useState(false);
  const focusOnOpen = useRef<'first' | 'last'>('first');
  const wrapperRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const menuItems = (): HTMLElement[] =>
    Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? []);

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) buttonRef.current?.focus();
  }, []);

  const openMenu = (focus: 'first' | 'last') => {
    focusOnOpen.current = focus;
    setOpen(true);
  };

  // Place the menu before it is painted, then focus an item without scrolling the page.
  useLayoutEffect(() => {
    if (!open) {
      setAbove(false);
      return;
    }
    const menu = menuRef.current;
    const button = buttonRef.current;
    if (menu && button) {
      const height = menu.getBoundingClientRect().height + 8;
      const { top, bottom } = button.getBoundingClientRect();
      // The sticky header sets scroll-padding-top to its own height.
      const headerBottom = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      setAbove(bottom + height > window.innerHeight && top - height >= headerBottom);
    }
    const items = menuItems();
    (focusOnOpen.current === 'last' ? items.at(-1) : items[0])?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) close(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open, close]);

  const onButtonKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      openMenu(event.key === 'ArrowDown' ? 'first' : 'last');
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      close(true);
    }
  };

  const onMenuKeyDown = (event: React.KeyboardEvent) => {
    const items = menuItems();
    const index = items.indexOf(document.activeElement as HTMLElement);
    const focusAt = (next: number) => items[(next + items.length) % items.length]?.focus();
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        focusAt(index + 1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        focusAt(index - 1);
        break;
      case 'Home':
        event.preventDefault();
        focusAt(0);
        break;
      case 'End':
        event.preventDefault();
        focusAt(-1);
        break;
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        close(true);
        break;
      case 'Tab':
        close(false);
        break;
      case ' ':
        // Space activates menu items that are links, like it does for buttons.
        if (document.activeElement instanceof HTMLAnchorElement) {
          event.preventDefault();
          document.activeElement.click();
        }
        break;
    }
  };

  return (
    <div
      ref={wrapperRef}
      className="relative"
      onBlur={(event) => {
        // A null relatedTarget (e.g. Safari not focusing clicked buttons) is handled by the pointer listener.
        if (open && event.relatedTarget && !wrapperRef.current?.contains(event.relatedTarget as Node)) close(false);
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        onClick={() => (open ? close(true) : openMenu('first'))}
        onKeyDown={onButtonKeyDown}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-busy={busy || undefined}
        aria-label={label}
        title={label}
        className={buttonClassName}
      >
        <Icon name="more-horiz" className="w-5 h-5" />
      </button>
      {open && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={label}
          onKeyDown={onMenuKeyDown}
          className={`absolute end-0 z-20 min-w-48 py-1 rounded-xl bg-white dark:bg-slate-800 shadow-lg ring-1 ring-slate-200 dark:ring-slate-700 ${
            above ? 'bottom-full mb-1' : 'top-full mt-1'
          }`}
        >
          {actions.map((action) =>
            action.kind === 'link' ? (
              <a
                key={action.label}
                role="menuitem"
                tabIndex={-1}
                href={action.href}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => close(true)}
                className={ITEM_CLASS}
              >
                <Icon name={action.icon} className="w-5 h-5 shrink-0 text-slate-500 dark:text-slate-400" />
                {action.label}
                <span className="sr-only">{action.newTabLabel}</span>
              </a>
            ) : (
              <button
                key={action.label}
                type="button"
                role="menuitem"
                tabIndex={-1}
                disabled={action.disabled}
                onClick={() => {
                  close(true);
                  action.onSelect();
                }}
                className={ITEM_CLASS}
              >
                <Icon name={action.icon} className="w-5 h-5 shrink-0 text-slate-500 dark:text-slate-400" />
                {action.label}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
};

export default MoreMenu;

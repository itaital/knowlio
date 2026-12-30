import React from 'react';
import { type View, isPlainClick, viewHref } from '../services/routes';

// A link to another app page that stays inside the app (new tab and modifier clicks still work).
const AppLink: React.FC<{
  view: View;
  onNavigate: (view: View) => void;
  className?: string;
  children: React.ReactNode;
}> = ({ view, onNavigate, className, children }) => (
  <a
    href={viewHref(view)}
    onClick={(event) => {
      if (!isPlainClick(event)) return;
      event.preventDefault();
      onNavigate(view);
    }}
    className={className}
  >
    {children}
  </a>
);

export default AppLink;

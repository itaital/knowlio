import React from 'react';
import { ICON_PATHS } from './iconPaths';

interface IconProps {
  name: string;
  className?: string;
}

export const Icon: React.FC<IconProps> = ({ name, className = 'w-6 h-6' }) => {
  const path = ICON_PATHS[name];
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      viewBox="0 0 24 24"
      fill="currentColor"
      stroke="none"
      aria-hidden="true"
      focusable="false"
    >
      {path ? (
        name === 'knowlio-logo' ? (
          <path d={path} fillRule="evenodd" clipRule="evenodd" />
        ) : (
          <path d={path} />
        )
      ) : (
        <circle cx="12" cy="12" r="10" />
      )}
    </svg>
  );
};

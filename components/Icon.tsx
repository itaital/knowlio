import React from 'react';
import { APP_ICON, ICON_PATHS } from './iconPaths';

interface IconProps {
  name: string;
  className?: string;
}

// The app icon (public/icon.svg): a white lightbulb on an indigo tile.
export const AppLogo: React.FC<{ className?: string }> = ({ className = 'h-9 w-9' }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    viewBox={`0 0 ${APP_ICON.size} ${APP_ICON.size}`}
    aria-hidden="true"
    focusable="false"
  >
    <rect width={APP_ICON.size} height={APP_ICON.size} rx={APP_ICON.radius} fill={APP_ICON.tile} />
    <path fill={APP_ICON.bulb} d={APP_ICON.bulbPath} />
    <path fill={APP_ICON.glint} d={APP_ICON.glintPath} />
  </svg>
);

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
      {path ? <path d={path} /> : <circle cx="12" cy="12" r="10" />}
    </svg>
  );
};

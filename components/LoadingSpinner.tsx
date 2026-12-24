
import React from 'react';
import { useI18n } from '../i18n/I18nProvider';

const LoadingSpinner: React.FC = () => {
  const { t } = useI18n();
  return (
    <div
      className="h-12 w-12 animate-spin rounded-full border-4 border-solid border-indigo-500 border-r-transparent"
      role="status"
    >
      <span className="sr-only">{t('common.loading')}</span>
    </div>
  );
};

export default LoadingSpinner;

import React from 'react';
import { splitBio } from '../services/contentItems';

// "Leo Tolstoy lived…" shows the name in bold inside the sentence; a bio that does not start with
// the name keeps the "Name:" label in front of it.
const PersonBio: React.FC<{ name: string; bio: string }> = ({ name, bio }) => {
  const { lead, rest } = splitBio(name, bio);
  return (
    <p className="text-read-base text-slate-600 dark:text-slate-300">
      {lead ? (
        <strong className="font-semibold text-slate-800 dark:text-slate-100">{lead}</strong>
      ) : (
        name && <strong className="font-bold text-read-lg text-slate-700 dark:text-slate-200">{name}: </strong>
      )}
      {rest}
    </p>
  );
};

export default PersonBio;

import { defineLocale } from '../types';

// English is the reference dictionary: every other locale must provide the same keys.
export const messages = {
  'app.name': 'Knowlio',
  'nav.today': 'Today',
  'nav.history': 'History',
  'header.selectLanguage': 'Select language',
  'header.toggleTheme': 'Toggle theme',
  'notifications.title': 'Daily Notifications',
  'notifications.description': 'Get a daily notification at 8 AM when your new knowledge is ready!',
  'notifications.enable': 'Enable',
  'notifications.unsupported': 'This browser does not support desktop notification',
  'notifications.ready': '✨ Your daily knowledge is ready!',
  'home.missing': 'No content found for today. Please try refreshing.',
  'home.failed': 'Failed to load data.',
  'home.refresh': 'Refresh',
  'home.noLanguageContent': 'No content available for the selected language.',
  'home.latestAvailable': "Today's content isn't published yet. Showing the latest available day ({date}).",
  'history.selectDate': 'Select a date',
  'history.empty': 'No history yet.',
  'history.noContent': 'No content available for the selected date and language.',
  'quotes.title': 'Quotes of the Day',
  'quotes.shareTitle': 'Daily Quotes',
  'quotes.share': 'Share quotes',
  'quotes.copied': 'Quotes copied to clipboard!',
  'quotes.unknownAuthor': 'Unknown',
  'knowledge.title': 'Interesting Knowledge',
  'people.title': 'Who Were They',
  'common.loading': 'Loading...',
  'footer.rights': '© {year} Knowlio. All rights reserved.',
  'update.available': 'A new version of Knowlio is available.',
  'update.reload': 'Update',
  'update.dismiss': 'Later',
};

export default defineLocale({
  code: 'en',
  nativeName: 'English',
  dir: 'ltr',
  dateLocale: 'en',
  messages,
  fallbackPeople: [
    { name: 'Marie Curie', bio: 'A pioneer in radioactivity research, the first woman to win a Nobel Prize, and the only person to win the Nobel Prize in two different scientific fields.' },
    { name: 'Leonardo da Vinci', bio: 'An Italian polymath of the High Renaissance who is widely considered one of the most diversely talented individuals ever to have lived, known for works like the Mona Lisa and The Last Supper.' },
    { name: 'Isaac Newton', bio: 'An English mathematician, physicist, astronomer, and author who is widely recognised as one of the most influential scientists of all time and as a key figure in the scientific revolution.' },
  ],
});

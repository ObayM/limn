import { createRoot } from 'react-dom/client';
import { compileLesson } from '@limn-lang/limn';
import { MiniPlayer, LocaleProvider } from '@limn-lang/limn/react';
import '@limn-lang/limn/styles.css';
import hello from './hello.limn?raw';
import helloAr from './hello-ar.limn?raw';

const lang = new URLSearchParams(location.search).get('lang') === 'ar' ? 'ar' : 'en';
document.documentElement.lang = lang;
document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
const lesson = compileLesson(lang === 'ar' ? helloAr : hello);

createRoot(document.getElementById('root')!).render(
  <LocaleProvider lang={lang}>
    <main style={{ maxWidth: 760, margin: '40px auto', padding: '0 16px' }}>
      <MiniPlayer lesson={lesson} />
    </main>
  </LocaleProvider>
);

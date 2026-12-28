import '../styles/main.css';
import { openChallengeFromOldLink, settleChallengeLink } from './student-challenge';
import { initApp } from './ui';

const root = document.querySelector<HTMLDivElement>('#app');

if (!root) {
  throw new Error('App root was not found.');
}

initApp(root);

openChallengeFromOldLink();
void settleChallengeLink();
window.addEventListener('hashchange', openChallengeFromOldLink);

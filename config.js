// Adresse des Party-Servers. Leer = Party-Modus ist ausgeblendet.
const SERVER = 'https://slowshot-party.stefansollich.workers.dev';
export const API = location.hostname === 'localhost' ? 'http://localhost:8787' : SERVER;

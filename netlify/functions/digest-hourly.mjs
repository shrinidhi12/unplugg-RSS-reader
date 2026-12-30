// Every hour, starts the run that sends the briefs due now. The sending itself can take minutes, so it runs in the background.
import { mailOn, runPass } from '../../lib/mail.js';
export default async () => { if (mailOn()) await fetch(process.env.URL + '/api/digest-run', { method: 'POST', headers: { authorization: 'Bearer ' + runPass() } }); };
export const config = { schedule: '0 * * * *' };

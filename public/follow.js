// Writers, beats and newsletters. Each publication has its own address pattern for these feeds, all checked by hand.
const slug = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’.]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const beats = (make, text) => text.split(', ').map(x => { const [name, id] = x.split('='); return { name, url: make(id || slug(name)) }; });
export const PUBS = [
  { id: 'nyt', name: 'The New York Times', page: /nytimes\.com\/(?:by|column)\/([\w-]+)/i, writer: s => `https://www.nytimes.com/svc/collections/v1/publish/www.nytimes.com/by/${s}/rss.xml`,
    beats: beats(s => `https://rss.nytimes.com/services/xml/rss/nyt/${s}.xml`, 'World=World, U.S.=US, Politics=Politics, New York=NYRegion, Business=Business, Technology=Technology, Climate=Climate, Science=Science, Health=Health, Well=Well, Arts=Arts, Books=Books, Movies=Movies, TV=Television, Music=Music, Food=DiningandWine, Travel=Travel, Style=FashionandStyle, Real estate=RealEstate, Education=Education, Opinion=Opinion, The Upshot=Upshot') },
  { id: 'guardian', name: 'The Guardian', page: /theguardian\.com\/profile\/([\w-]+)/i, writer: s => `https://www.theguardian.com/profile/${s.replace(/-/g, '')}/rss`,
    beats: beats(s => `https://www.theguardian.com/${s}/rss`, 'World, U.S. news=us-news, UK politics=politics, Environment, Science, Technology, Business, Books, Film, Music, Art=artanddesign, Food, Travel, Soccer=football, Sport, Society, Education, Media, Global development, Opinion=commentisfree') },
  { id: 'atlantic', name: 'The Atlantic', page: /theatlantic\.com\/author\/([\w-]+)/i, writer: s => `https://www.theatlantic.com/feed/author/${s}/`,
    beats: beats(s => `https://www.theatlantic.com/feed/channel/${s}/`, 'Politics, Ideas, Technology, Science, Health, Global=international, Family, Books, Culture') },
  { id: 'newyorker', name: 'The New Yorker', page: /newyorker\.com\/contributors\/([\w-]+)/i, writer: s => `https://www.newyorker.com/feed/contributors/${s}/rss`,
    beats: beats(s => `https://www.newyorker.com/feed/${s}`, 'News, Culture, Technology=tech, Humor, The magazine=magazine') },
  { id: 'wired', name: 'Wired', page: /wired\.com\/author\/([\w-]+)/i, writer: s => `https://www.wired.com/feed/author/${s}/rss`,
    beats: [...beats(s => `https://www.wired.com/feed/category/${s}/latest/rss`, 'Politics, Security, Science, Business, Culture, Gear'), { name: 'AI', url: 'https://www.wired.com/feed/tag/ai/latest/rss' }] },
  { id: 'vox', name: 'Vox', page: /vox\.com\/authors?\/([\w-]+)/i, writer: s => `https://www.vox.com/authors/${s}/rss`,
    beats: beats(s => `https://www.vox.com/rss/${s}/index.xml`, 'Politics, Policy, World=world-politics, Climate, Science, Technology, Culture, Future Perfect') },
  { id: 'npr', name: 'NPR', beats: beats(s => `https://feeds.npr.org/${s}/rss.xml`, 'Politics=1014, Business=1006, Science=1007, Health=1128, Education=1013, Arts=1008, Books=1032, Music=1039, Technology=1019') },
  { id: 'bbc', name: 'BBC News', beats: beats(s => `https://feeds.bbci.co.uk/news/${s}/rss.xml`, 'World=world, UK politics=politics, Business=business, Technology=technology, Science and environment=science_and_environment, Health=health, Entertainment and arts=entertainment_and_arts, Education=education') },
  { id: 'wapo', name: 'The Washington Post', beats: beats(s => `https://feeds.washingtonpost.com/rss/${s}`, 'Politics=politics, National=national, World=world, Business=business, Technology=business/technology, Sports=sports, Lifestyle=lifestyle, Entertainment=entertainment, Opinions=opinions') },
];
// Which feeds to try for what someone typed: a writer's name or page, or a newsletter's name or address.
export function writerFeed(pub, text) {
  const t = text.trim(), any = PUBS.find(p => p.page?.test(t)), p = any || pub;
  if (/^https?:|^www\.|\.\w+\//i.test(t) && !any) return null;
  const s = any ? any.page.exec(t)[1].toLowerCase() : slug(t.replace(/^by\s+/i, ''));
  return p.writer && s ? { url: p.writer(s), pub: p } : null;
}
export function newsletterFeed(text) {
  let t = text.trim().replace(/^https?:\/\//i, '').replace(/[?#].*$/, '');
  const at = /^(?:www\.)?substack\.com\/@([\w-]+)/i.exec(t) || /^@([\w-]+)$/.exec(t);
  if (at) return `https://${at[1].toLowerCase()}.substack.com/feed`;
  t = t.replace(/\/.*$/, '');
  if (/^([\w-]+\.)+[a-z]{2,}$/i.test(t)) return `https://${t.toLowerCase()}/feed`;
  const s = slug(t).replace(/-/g, ''); return s ? `https://${s}.substack.com/feed` : null;
}

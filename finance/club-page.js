import {api, $, kinds, date, eventState, card, el, story} from './api.js';

// Read-only archive drawn from existing club records. New entries always come from PostgreSQL.
const archive = [
  {id:'vittarang-26',type:'writeup',title:'Inside Vittarang ’26',author:'Club archive',dateLabel:'28 Mar 2026',
    photo:'stage',cover:'stage-800.webp',alt:'A student at the podium and guests on stage at Vittarang',
    summary:'The annual festival brought virtual trading, portfolio construction and startup pitches to IIT Patna.',
    body:'Profit Pursuit put participants in a live virtual market. In the NIFTY 50 Portfolio Challenge, the question was how to combine several companies into a portfolio and explain the choices.\n\nStartup Showdown moved the focus to founders. Teams pitched a business to investors, while the programme also featured the founders of Solnce Energy.\n\nThe festival line-up included a WorldQuant workshop and International Quant Championship launch, alongside Process Before Profit with StockEdge.'},
  {id:'quant-league',type:'report',title:'First place in the Open Quant League',author:'Club archive',dateLabel:'Q4 2024',
    cover:'league-cover.svg',summary:'IIT Patna finished first among 27 teams with a quarterly return of 50.63%.',
    body:'The October–December 2024 edition of QuantConnect’s Open Quant League brought student teams together to compare algorithmic strategies. The club’s strategy pulled ahead in November and finished the quarter 20.59 percentage points above the runner-up, RIT Tigers.\n\nThe closing number tells only part of the story. The club’s return approached 75% before falling back. The chart on the club homepage shows that path alongside the rest of the field.',
    link:'https://www.quantconnect.com/league/2024-q4/'},
  {id:'company-notes',type:'blog',title:'Your first company research note',author:'Investing roadmap',dateLabel:'Study guide',
    cover:'hall-1600.jpg',summary:'Start with a business you use. Turn its annual report into a one-page argument you can test.',
    body:'Pick a company and describe how it earns money in one sentence. Name its customers, what they buy and how often they buy it. Write down what you expect to see in the numbers before opening the annual report.\n\n## Follow the cash\n\nFind revenue, profit, debt and operating cash flow for two consecutive years. Put the years side by side. If profit grew while cash flow fell, look at what customers still owe and how much stock the company is holding.\n\n## Write down what could change your mind\n\nEnd the page with one claim and one number you can check in the next report. Share it with a friend and ask them to find the strongest objection.'}
];
const pastEvents=[
  ['ai-at-work','14 Nov 2026','AI at Work','Anshul Reddy on using AI in trading, consulting and decision-making.'],
  ['cfa-session','3 Nov 2026','CFA introductory session','The CFA Institute introduced the curriculum, examinations and career paths.'],
  ['brand-bandits','26 Oct 2026','Brand Bandits','A marketing and branding competition with Celesta.']
];
const eventArchive=pastEvents.map(([id,dateLabel,title,summary])=>({
  id, dateLabel, title, summary, type:'event', author:'Club archive', body:''
}));
const params = new URLSearchParams(location.search);
const id = params.get('id');
const type = Object.hasOwn(kinds, params.get('type')) ? params.get('type') : '';
const search = $('#search');
const loading = $('#loading');
let posts = [];

function renderList() {
  const query = search.value.trim().toLowerCase();
  const matches = p => (!type || p.type===type) &&
    [p.title,p.summary,p.author,p.venue,p.body].some(s => s?.toLowerCase().includes(query));
  const results = posts.filter(matches);
  if (type === 'event') {
    const now = Date.now();
    results.sort((a,b) => {
      const x=Date.parse(a.startsAt), y=Date.parse(b.startsAt);
      return x>=now && y>=now ? x-y : y-x;
    });
  }
  const past = (type==='event'?eventArchive:archive).filter(matches);
  $('#feed').replaceChildren(...results.map(card));
  $('#history').replaceChildren(...past.map(card));
  $('#archive').hidden = !past.length;
  $('#empty').hidden = !!(results.length || past.length);
  $('#empty').textContent = query ? 'No matches. Try another search.' : 'No entries in this category yet.';
  if (type==='event' && !query && !results.length && !$('#api-message').textContent) {
    const link = el('a','Explore past club events →');
    link.href='index.html#events';
    $('#empty').hidden=false;
    $('#empty').replaceChildren('No upcoming events are listed right now. ',link);
  }
}

function showPost(p) {
  document.title = p.title+' • Finance Club IIT Patna';
  $('#reader').replaceChildren(story(p));
  if (p.type !== 'event') return;
  $('.top').dataset.nav='events';
  $('#back').href = 'club.html?type=event';
  if (!p.startsAt) {
    const past=el('a','View the full autumn programme →','btn');
    past.href='index.html#events';
    $('#reader').append(past);
    return;
  }
  const form = $('#join');
  $('#booking').hidden=false;
  $('#status').textContent=eventState(p);
  $('#where').textContent=p.venue+' · '+date(p.startsAt,true);
  form.hidden = !p.registrationOpen || p.registrationCount>=p.capacity || Date.parse(p.startsAt)<=Date.now();
  form.onsubmit = async e => {
    e.preventDefault();
    const submit = form.querySelector('button');
    submit.disabled=true;
    $('#result').textContent='Saving your registration…';
    try {
      await api('posts/'+p.id+'/register',{method:'POST',data:Object.fromEntries(new FormData(form))});
      form.reset();
      form.hidden=true;
      $('#status').textContent='You’re registered';
      $('#result').textContent='Your name is on the attendance list. See you there!';
    } catch (err) {
      $('#result').textContent=err.message;
    } finally { submit.disabled=false; }
  };
}

if (id) {
  $('#detail').hidden=false;
  try {
    const saved = [...archive,...eventArchive].find(p=>p.id===id);
    if (!saved && !/^[a-f0-9-]{36}$/i.test(id)) throw Error('This entry is unavailable.');
    showPost(saved || (await api('posts/'+id)).post);
    loading.hidden=true;
  } catch(err) { loading.textContent=err.message; }
} else {
  $('#library').hidden=false;
  $('#library-title').textContent=type==='event'?'Events':'Publications & events';
  for (const [key,label] of Object.entries({'':'All',blog:'Blog',writeup:'Write-ups',report:'Reports',event:'Events'})) {
    const a=el('a',label);
    a.href=key?'club.html?type='+key:'club.html';
    if (key===type) a.setAttribute('aria-current','page');
    $('#filters').append(a);
  }
  search.oninput=renderList;
  renderList(); // Show the archive while the Render service starts.
  $('#empty').hidden=true;
  try { posts=(await api('posts')).posts; }
  catch (err) { $('#api-message').textContent=err.message; }
  loading.hidden=true;
  renderList();
}

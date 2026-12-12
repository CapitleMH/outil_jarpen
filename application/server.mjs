import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { extname } from 'node:path';

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.gif': 'image/gif',
  '.png': 'image/png',
  '.webp': 'image/webp'
};
const publicFiles = [
  'index.html', 'styles/jarpen.css',
  'scripts/application.js', 'scripts/myhordes.js', 'scripts/maisons.js', 'scripts/travaux.js', 'scripts/planification.js',
  'donnees/catalogue.js', 'donnees/objets.js',
  'images/sainte-table.gif', 'images/pa.gif', 'images/def.gif',
  'images/chantiers.png', 'images/objets.png', 'images/saintetable.webp'
];
const publicRoot = new URL('./public/', import.meta.url);
const pages = new Map(await Promise.all(publicFiles.map(async file => {
  const body = await readFile(new URL(file, publicRoot));
  const etag = '"' + createHash('sha256').update(body).digest('base64url') + '"';
  return ['/' + file, { body, headers: {
    'Content-Type': mimeTypes[extname(file)],
    'Cache-Control': 'no-cache',
    ETag: etag
  }}];
})));
pages.set('/', pages.get('/index.html'));

const port = Number(process.env.PORT ?? 8787);
const origin = new URL(process.env.JARPEN_ORIGIN ?? `http://127.0.0.1:${port}`).origin;
const bindAddress = process.env.JARPEN_HOST ?? '127.0.0.1';
const appkey = process.env.MYHORDES_APP_KEY?.trim();
const endpoint = 'https://myhordes.eu/api/x/';
const fields = [
  'id,date,days,season,phase,language,hei,wid,bonusPts,conspiracy,custom,guide,shaman,cata',
  'city.fields(name,water,x,y,door,chaos,hard,type,devast,buildings.fields(id,icon,name,desc,pa,paCurrent,life,maxLife,votes,breakable,def,hasUpgrade,rarity,rarityCurrent,difficulty,order,temporary,parent,resources,resourcesCurrent,actions,hasLevels),chantiers.fields(id,icon,name,desc,pa,paCurrent,life,maxLife,votes,breakable,def,hasUpgrade,rarity,rarityCurrent,difficulty,order,temporary,parent,resources,resourcesCurrent,actions,hasLevels),news.fields(z,def,content,water),defense,upgrades,estimations,estimationsNext,bank.fields(id,uid,img,name,count,broken))',
  'citizens.fields(id,name,job,out,dead,hero,baseDef),cadavers.fields(),expeditions,zones.fields(x,y,nvt,exc,tag,danger,details,items,building)'
].join(',');

const cookieName = 'jarpen_userkey';
const cookiePath = '/api/myhordes';
const secureCookie = origin.startsWith('https:') ? '; Secure' : '';

function sessionCookie(value, seconds) {
  return `${cookieName}=${encodeURIComponent(value)}; Path=${cookiePath}; HttpOnly; SameSite=Strict; Max-Age=${seconds}${secureCookie}`;
}

function savedKey(request) {
  const part = request.headers.cookie?.split(';').map(value => value.trim())
    .find(value => value.startsWith(cookieName + '='));
  try { return part ? decodeURIComponent(part.slice(cookieName.length + 1)) : ''; }
  catch { return ''; }
}

function json(response, status, data, setCookie) {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  if (setCookie) headers['Set-Cookie'] = setCookie;
  response.writeHead(status, headers);
  response.end(JSON.stringify(data));
}

createServer(async (request, response) => {
  const page = ['GET', 'HEAD'].includes(request.method) ? pages.get(request.url.split('?')[0]) : undefined;
  if (page) {
    const cached = request.headers['if-none-match']?.split(',').some(tag => {
      const validator = tag.trim().replace(/^W\//, '');
      return validator === '*' || validator === page.headers.ETag;
    });
    response.writeHead(cached ? 304 : 200, page.headers);
    response.end(cached || request.method === 'HEAD' ? undefined : page.body);
    return;
  }
  if (request.method === 'GET' && request.url === '/api/myhordes/session') {
    json(response, 200, { connected: Boolean(savedKey(request)) });
    return;
  }
  if (request.method !== 'POST' || !['/api/myhordes/ville', '/api/myhordes/session'].includes(request.url)) {
    json(response, 404, { error: 'Route introuvable.' });
    return;
  }
  if (request.headers.origin !== origin ||
      request.headers['content-type'] !== 'application/json') {
    json(response, 403, { error: 'Ouvre Järpen à ' + origin + ' pour utiliser cette fonction.' });
    return;
  }

  if (request.url === '/api/myhordes/session') {
    json(response, 200, { connected: false }, sessionCookie('', 0));
    return;
  }

  let payload = '';
  let input;
  try {
    for await (const chunk of request) {
      payload += chunk;
      if (payload.length > 4096) {
        json(response, 413, { error: 'Requête trop volumineuse.' });
        return;
      }
    }
    input = JSON.parse(payload);
  } catch {
    json(response, 400, { error: 'Requête illisible.' });
    return;
  }

  const enteredKey = typeof input?.userkey === 'string' ? input.userkey.trim() : '';
  const userkey = enteredKey || savedKey(request);
  if (!userkey || userkey.length > 256) {
    json(response, 401, { error: 'missing_key' });
    return;
  }

  try {
    const signal = AbortSignal.timeout(25000);
    if (!appkey) {
      const feed = await myhordes('v2/xml/town', { userkey }, signal);
      if (!/^(?:text|application)\/xml(?:\s*;|$)/i.test(feed.headers.get('content-type') ?? '')) {
        json(response, 502, { error: 'MyHordes n’a pas renvoyé le flux XML de la ville.' });
        return;
      }
      const townXml = await feed.text();
      // The public feed returns errors with HTTP 200. Only keep a credential after a city response.
      const hasCity = /<headers(?:\s[^>]*)?>[\s\S]*?<game(?:\s[^>]*)?\bid="\d+"/.test(townXml)
        && /<data(?:\s[^>]*)?>[\s\S]*?<city(?:\s|>)/.test(townXml);
      json(response, 200, { townXml }, hasCity ? sessionCookie(userkey, 30 * 24 * 3600) : undefined);
      return;
    }

    const playerResponse = await myhordes('json/me', { fields: 'id,name,mapId', userkey, appkey }, signal);
    const player = await playerResponse.json();
    if (player.error) {
      json(response, 200, player);
      return;
    }
    const mapId = String(player.mapId ?? '');
    if (!/^[1-9]\d{0,14}$/.test(mapId)) {
      json(response, 200, { error: 'no_active_town' });
      return;
    }
    const townResponse = await myhordes('json/map', { mapId, userkey, appkey, fields }, signal);
    const town = await townResponse.json();
    const valid = !town.error && town.city?.name;
    json(response, 200, town.error ? town : { player: { name: player.name }, town },
      valid ? sessionCookie(userkey, 30 * 24 * 3600) : undefined);
  } catch (error) {
    json(response, error.status ?? 502, {
      error: error.status ? error.message : error.name === 'TimeoutError'
        ? 'MyHordes a mis trop de temps à répondre. Réessaie dans quelques instants.'
        : 'Le serveur Järpen n’a pas pu obtenir une réponse lisible de MyHordes.'
    });
  }
}).listen(port, bindAddress, () => {
  console.log(`Järpen est disponible sur ${origin}`);
  if (process.argv.includes('--ouvrir') && process.platform === 'win32') {
    // The Windows launcher starts the loopback server and opens it after listen().
    const localAddress = `http://127.0.0.1:${port}/`;
    const browser = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', localAddress], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true
    });
    browser.on('error', () => console.log(`Ouvre manuellement ${localAddress} dans ton navigateur.`));
    browser.unref();
  }
});

async function myhordes(route, params, signal) {
  const response = await fetch(endpoint + route, {
    method: 'POST',
    body: new URLSearchParams({ ...params, lang: 'fr', languages: 'fr' }),
    redirect: 'error',
    signal
  });
  if (response.status === 429) {
    throw Object.assign(new Error('MyHordes limite les requêtes. Réessaie dans quelques instants.'), { status: 429 });
  }
  if (!response.ok) {
    throw Object.assign(new Error(`MyHordes a répondu avec le statut HTTP ${response.status}.`), { status: 502 });
  }
  return response;
}

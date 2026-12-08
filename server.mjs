import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const pages = new Map(await Promise.all([
  ['/', 'index.html', 'text/html; charset=utf-8'],
  ['/jarpen.css', 'jarpen.css', 'text/css; charset=utf-8'],
  ['/myhordes.js', 'myhordes.js', 'text/javascript; charset=utf-8'],
  ['/saintetable.webp', 'saintetable.webp', 'image/webp']
].map(async ([route, file, type]) => [route, { type, body: await readFile(new URL(file, import.meta.url)) }])));
const port = Number(process.env.PORT ?? 8787);
const origin = new URL(process.env.JARPEN_ORIGIN ?? `http://127.0.0.1:${port}`).origin;
const bindAddress = process.env.JARPEN_HOST ?? '127.0.0.1';
const appkey = process.env.MYHORDES_APP_KEY?.trim();
const endpoint = 'https://myhordes.eu/api/x/';
const fields = [
  'id,date,days,season,phase,language,hei,wid,bonusPts,conspiracy,custom,guide,shaman,cata',
  'city.fields(name,water,x,y,door,chaos,hard,type,devast,buildings.fields(id,icon,name,desc,pa,paCurrent,life,maxLife,votes,breakable,def,hasUpgrade,rarity,rarityCurrent,difficulty,order,temporary,parent,resources,resourcesCurrent,actions,hasLevels),chantiers.fields(id,icon,name,desc,pa,paCurrent,life,maxLife,votes,breakable,def,hasUpgrade,rarity,rarityCurrent,difficulty,order,temporary,parent,resources,resourcesCurrent,actions,hasLevels),news,defense,upgrades,estimations,estimationsNext,bank.fields(id,uid,img,name,count,broken))',
  'citizens.fields(id,name,job,out,dead,hero,baseDef),cadavers.fields(),expeditions,zones.fields(x,y,nvt,exc,tag,danger,details,items,building)'
].join(',');

function json(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(data));
}

createServer(async (request, response) => {
  const page = request.method === 'GET' ? pages.get(request.url.split('?')[0]) : undefined;
  if (page) {
    response.writeHead(200, { 'Content-Type': page.type, 'Cache-Control': 'no-store' });
    response.end(page.body);
    return;
  }
  if (request.method !== 'POST' || request.url !== '/api/myhordes/ville') {
    json(response, 404, { error: 'Route introuvable.' });
    return;
  }
  if (request.headers.origin !== origin ||
      request.headers['content-type'] !== 'application/json') {
    json(response, 403, { error: 'Ouvre Jarpen à ' + origin + ' pour utiliser cette fonction.' });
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

  const userkey = typeof input?.userkey === 'string' ? input.userkey.trim() : '';
  if (!userkey || userkey.length > 256) {
    json(response, 400, { error: 'Renseigne ta userkey MyHordes.' });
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
      json(response, 200, { townXml: await feed.text() });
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
    json(response, 200, town.error ? town : { player: { name: player.name }, town });
  } catch (error) {
    json(response, error.status ?? 502, {
      error: error.status ? error.message : error.name === 'TimeoutError'
        ? 'MyHordes a mis trop de temps à répondre. Réessaie dans quelques instants.'
        : 'Le serveur Jarpen n’a pas pu obtenir une réponse lisible de MyHordes.'
    });
  }
}).listen(port, bindAddress, () => console.log(`Jarpen est disponible sur ${origin}`));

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

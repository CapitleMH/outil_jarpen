import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('./index.html', import.meta.url));
const port = Number(process.env.PORT ?? 8787);
const origin = `http://127.0.0.1:${port}`;
const appkey = process.env.MYHORDES_APP_KEY?.trim();
const endpoint = 'https://myhordes.eu/api/x/json/map';
const fields = [
  'id,date,days,season,phase,language,hei,wid,bonusPts,conspiracy,custom,guide,shaman,cata',
  'city.fields(name,water,x,y,door,chaos,hard,type,devast,buildings.fields(id,icon,name,desc,pa,paCurrent,life,maxLife,votes,breakable,def,hasUpgrade,rarity,rarityCurrent,difficulty,order,temporary,parent,resources,resourcesCurrent,actions,hasLevels),chantiers.fields(id,icon,name,desc,pa,paCurrent,life,maxLife,votes,breakable,def,hasUpgrade,rarity,rarityCurrent,difficulty,order,temporary,parent,resources,resourcesCurrent,actions,hasLevels),news,defense,upgrades,estimations,estimationsNext,bank)',
  'citizens,cadavers.fields(),expeditions,zones.fields(x,y,nvt,exc,tag,danger,details,items,building)'
].join(',');

function json(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(data));
}

createServer(async (request, response) => {
  if (request.method === 'GET' && request.url === '/') {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(html);
    return;
  }
  if (request.method !== 'POST' || request.url !== '/api/myhordes/ville') {
    json(response, 404, { error: 'Route introuvable.' });
    return;
  }
  if (request.headers.origin !== origin || request.headers.host !== new URL(origin).host ||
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

  const mapId = input?.mapId;
  const userkey = typeof input?.userkey === 'string' ? input.userkey.trim() : '';
  if (typeof mapId !== 'string' || !/^[1-9]\d{0,14}$/.test(mapId) ||
      !userkey || userkey.length > 256) {
    json(response, 400, { error: 'Renseigne un identifiant numérique de ville et ton ID externe pour les apps.' });
    return;
  }

  if (!appkey) {
    json(response, 503, { error: 'Le serveur Jarpen doit être configuré avec MYHORDES_APP_KEY.' });
    return;
  }

  try {
    const upstream = await fetch(endpoint, {
      method: 'POST',
      body: new URLSearchParams({ mapId, userkey, appkey, fields, lang: 'fr', languages: 'fr' }),
      redirect: 'error',
      signal: AbortSignal.timeout(20000)
    });
    if (upstream.status === 429) {
      json(response, 429, { error: 'MyHordes limite les requêtes. Réessaie dans quelques instants.' });
      return;
    }
    if (!upstream.ok) {
      json(response, 502, { error: `MyHordes a répondu avec le statut HTTP ${upstream.status}.` });
      return;
    }
    json(response, 200, await upstream.json());
  } catch {
    json(response, 502, { error: 'Impossible de lire la réponse de MyHordes. Réessaie dans quelques instants.' });
  }
}).listen(port, '127.0.0.1', () => console.log(`Jarpen est disponible sur ${origin}`));
